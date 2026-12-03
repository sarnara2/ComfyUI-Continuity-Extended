"""ChatGPT plan access through OpenAI's public, local-host OAuth flow."""

import base64
from contextlib import contextmanager
from dataclasses import dataclass
from hashlib import sha256
from hmac import compare_digest
from http.server import BaseHTTPRequestHandler, HTTPServer
import json
import os
from pathlib import Path
import re
import secrets
import threading
import time
from urllib.error import HTTPError, URLError
from urllib.parse import parse_qs, urlencode, urlsplit
from urllib.request import HTTPRedirectHandler, Request, build_opener
from uuid import uuid4

from . import storage
from .families import refine

try:
    import jwt
    from cryptography.hazmat.primitives.asymmetric.rsa import RSAPublicKey
except ImportError:
    jwt = None


ISSUER = "https://auth.openai.com"
AUTH = f"{ISSUER}/api/accounts/authorize"
TOKEN = f"{ISSUER}/api/accounts/oauth/token"
REVOKE = f"{ISSUER}/api/accounts/oauth/revoke"
DISCOVERY = f"{ISSUER}/.well-known/openid-configuration"
JWKS = f"{ISSUER}/.well-known/jwks.json"
RESOURCE = "https://api.openai.com/v1"
REGISTER = "dynamic_agent_client"
CALLBACK = "/auth/callback"
SCOPES = "openid profile email offline_access resource.invoke chatgpt.tokens.use.direct"
PLAN = {"resource.invoke", "chatgpt.tokens.use.direct"}
FILE = "continuity.chatgpt-session.json"
LOGIN_SECONDS = 300
JSON_LIMIT = 1024 * 1024
_IDENTIFIER = re.compile(r"[a-zA-Z0-9_-]{2,160}\Z")
_LOCK = threading.RLock()
_PENDING = None
_ERROR = None
_MODELS = {}
_AUTH_CHANGE = 0


class ChatGPTError(refine.RefineError):
    def __init__(self, message, code="", status=None, request_id=""):
        super().__init__(message)
        self.code = code
        self.status = status
        self.request_id = request_id


class _NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


def _safe_code(value):
    return value if isinstance(value, str) and _IDENTIFIER.fullmatch(value) else ""


def _provider_error(code, status=None, request_id=""):
    if code == "subscription_sharing_user_not_eligible":
        message = "This ChatGPT account or workspace is not eligible for plan access."
    elif code == "subscription_sharing_usage_limit_exceeded" or status == 429:
        message = "ChatGPT plan usage limit reached. Check ChatGPT settings."
    elif code in {"chatpass_v2_scope_not_authorized", "chatpass_v2_invalid_authorization_context"}:
        message = "Allow ChatGPT plan usage in the browser to continue."
    elif status == 401:
        message = "ChatGPT did not accept this session. Sign in again."
    elif status == 403:
        message = "ChatGPT plan access was denied."
    elif (status and status >= 500) or code == "subscription_sharing_usage_unavailable":
        message = "ChatGPT plan access is temporarily unavailable."
    else:
        message = "ChatGPT could not complete this request."
    return ChatGPTError(message, code, status, request_id)


def _open(url, *, data=None, token=None, form=False, timeout=25):
    api = {f"{RESOURCE}/models", f"{RESOURCE}/responses"}
    if url not in {TOKEN, DISCOVERY, JWKS, REVOKE, *api} or (token and url not in api):
        raise ChatGPTError("ChatGPT returned an invalid service address.")
    headers = {"Accept": "application/json"}
    if token:
        headers["Authorization"] = f"Bearer {token}"
    if data is not None:
        headers["Content-Type"] = "application/x-www-form-urlencoded" if form else "application/json"
        data = (urlencode(data) if form else json.dumps(data, ensure_ascii=False)).encode("utf-8")
    if url.endswith("/responses"):
        headers["Accept"] = "text/event-stream"
    try:
        return build_opener(_NoRedirect()).open(Request(url, data=data, headers=headers), timeout=timeout)
    except HTTPError as error:
        try:
            with error:
                body = json.loads(error.read(8192))
            detail = body.get("error") if isinstance(body, dict) else {}
            code = _safe_code(detail.get("code") if isinstance(detail, dict) else detail)
        except (OSError, ValueError):
            code = ""
        raise _provider_error(code, error.code, _safe_code(error.headers.get("x-request-id"))) from None
    except (OSError, URLError, ValueError):
        raise ChatGPTError("Could not reach ChatGPT.") from None


def _json_response(url, **options):
    try:
        with _open(url, **options) as response:
            raw = response.read(JSON_LIMIT + 1)
        value = json.loads(raw) if len(raw) <= JSON_LIMIT else None
        if not isinstance(value, dict):
            raise ValueError
        return value
    except (OSError, ValueError):
        raise ChatGPTError("ChatGPT returned an invalid response.") from None


def _protect(value, *, decrypt=False):
    if os.name != "nt":
        return value
    import ctypes as c
    from ctypes import wintypes

    class Blob(c.Structure):
        _fields_ = [("size", wintypes.DWORD), ("data", c.c_void_p)]

    buffer = c.create_string_buffer(value)
    source, result = Blob(len(value), c.addressof(buffer)), Blob()
    library = c.WinDLL("crypt32", use_last_error=True)
    operation = library.CryptUnprotectData if decrypt else library.CryptProtectData
    operation.argtypes = [c.POINTER(Blob), c.c_void_p, c.c_void_p, c.c_void_p, c.c_void_p,
                          wintypes.DWORD, c.POINTER(Blob)]
    if not operation(c.byref(source), None, None, None, None, 1, c.byref(result)):
        raise ChatGPTError("Could not access protected ChatGPT credentials.")
    free = c.WinDLL("kernel32").LocalFree
    free.argtypes = [c.c_void_p]
    free.restype = c.c_void_p
    try:
        return c.string_at(result.data, result.size)
    finally:
        free(result.data)


def _path():
    return Path(storage.machine_path(FILE))


@contextmanager
def _credential_lock():
    lock_file = Path(storage.machine_path(f"{FILE}.lock"))
    lock_file.parent.mkdir(parents=True, exist_ok=True)
    descriptor = os.open(lock_file, os.O_CREAT | os.O_RDWR, 0o600)
    with os.fdopen(descriptor, "r+b") as handle:
        if os.name == "nt":
            import msvcrt
            # msvcrt locks a byte-range, including the first byte of an empty
            # file, so a second process cannot refresh the same rotating token.
            msvcrt.locking(handle.fileno(), msvcrt.LK_LOCK, 1)
            try:
                yield
            finally:
                msvcrt.locking(handle.fileno(), msvcrt.LK_UNLCK, 1)
        else:
            import fcntl
            fcntl.flock(handle.fileno(), fcntl.LOCK_EX)
            try:
                yield
            finally:
                fcntl.flock(handle.fileno(), fcntl.LOCK_UN)


def _read():
    try:
        with _path().open(encoding="utf-8") as handle:
            raw = handle.read(JSON_LIMIT + 1)
        if len(raw) > JSON_LIMIT:
            raise ValueError
        entry = json.loads(raw)
        expected = "dpapi-v1" if os.name == "nt" else "local-v1"
        if entry["format"] != expected:
            raise ValueError
        decoded = _protect(base64.b64decode(entry["data"], validate=True), decrypt=True)
        record = json.loads(decoded)
        if not isinstance(record.get("accounts"), dict):
            raise ValueError
        return record
    except FileNotFoundError:
        return {"accounts": {}}
    except (OSError, TypeError, KeyError, AttributeError, ValueError):
        raise ChatGPTError("Could not access protected ChatGPT credentials.") from None


def _write(record):
    raw = json.dumps(record, ensure_ascii=False).encode("utf-8")
    entry = {"format": "dpapi-v1" if os.name == "nt" else "local-v1",
             "data": base64.b64encode(_protect(raw)).decode("ascii")}
    storage._write_json(os.fspath(_path()), entry)


def _account(record):
    return record["accounts"].get(record.get("selected"), {})


def _enabled(account):
    return bool(account.get("access") and account.get("refresh") and PLAN.issubset(account.get("scopes", [])))


def status():
    if jwt is None:
        return {"available": False, "connected": False, "pending": False, "models": [],
                "error": "ChatGPT login needs PyJWT with cryptography."}
    with _LOCK:
        try:
            account = _account(_read())
        except ChatGPTError as error:
            return {"available": True, "connected": False, "pending": False, "models": [], "error": str(error)}
        connected = _enabled(account)
        return {"available": True, "connected": connected, "pending": _PENDING is not None, "error": _ERROR,
                "account": account.get("label") if connected else None,
                "models": [dict(row) for row in _MODELS.get(account.get("client_id"), ())] if connected else []}


def _identity(id_token, client, nonce):
    error = ChatGPTError("ChatGPT sign-in could not verify the account.")
    if not isinstance(id_token, str) or len(id_token) > 32768:
        raise error
    try:
        header = jwt.get_unverified_header(id_token)
        key_id = _safe_code(header.get("kid"))
        if not key_id or header.get("alg") != "RS256":
            raise error
        keys = _json_response(JWKS).get("keys", [])
        key = next(row for row in keys if row.get("kid") == key_id and row.get("kty") == "RSA"
                   and row.get("use", "sig") == "sig" and row.get("alg", "RS256") == "RS256")
        public = jwt.PyJWK.from_dict(key, algorithm="RS256").key
        if not isinstance(public, RSAPublicKey) or public.key_size < 2048:
            raise error
        identity = jwt.decode(id_token, public, algorithms=["RS256"], issuer=ISSUER, audience=client,
                              options={"require": ["sub", "iat", "exp", "nonce"]}, leeway=5)
        if identity.get("nonce") != nonce or not isinstance(identity.get("sub"), str) or not identity["sub"]:
            raise error
        audience = identity.get("aud", "")
        if (isinstance(audience, list) and len(audience) > 1 and not identity.get("azp")) or (
                identity.get("azp") is not None and identity["azp"] != client):
            raise error
        return identity
    except (jwt.PyJWTError, TypeError, ValueError, AttributeError, StopIteration):
        raise error from None


def _tokens(payload, account, *, initial=False):
    access, refresh = payload.get("access_token"), payload.get("refresh_token")
    expires = payload.get("expires_in")
    scope = payload.get("scope", "" if initial else " ".join(account.get("scopes", ())))
    if not isinstance(scope, str):
        raise ChatGPTError("ChatGPT returned invalid sign-in credentials.")
    grants = scope.split()
    if not PLAN.issubset(grants):
        # Identity can succeed without permission to use this plan.
        return {**_without_tokens(account), "id_token": account.get("id_token"), "scopes": grants}
    if (type(expires) not in (int, float) or not 0 < expires <= 86_400
            or any(not isinstance(value, str) or not value or len(value) > 32768
                   or not value.isascii() or not value.isprintable() or any(ch.isspace() for ch in value)
                   for value in (access, refresh))
            or str(payload.get("token_type", "")).lower() != "bearer"):
        raise ChatGPTError("ChatGPT returned invalid sign-in credentials.")
    return {**account, "access": access, "refresh": refresh, "scopes": grants, "expires": time.time() + expires}


@dataclass
class _Attempt:
    state: str
    nonce: str
    verifier: str
    redirect: str
    saved: dict
    deadline: float
    used: bool = False


def _consume(attempt, values):
    if len(values.get("state", ())) != 1:
        return 400, "Could not verify the sign-in request."
    received_state = values["state"][0]
    if not received_state.isascii() or not compare_digest(attempt.state, received_state):
        return 400, "Could not verify the sign-in request."
    with _LOCK:
        if _PENDING is not attempt or attempt.used or time.monotonic() > attempt.deadline:
            return 400, "This sign-in request has expired."
        attempt.used = True
    try:
        if values.get("error"):
            raise ChatGPTError("ChatGPT sign-in was canceled or declined.")
        auth_code = values.get("code", ())
        ids = values.get("client_id", ())
        saved_client = attempt.saved.get("client_id")
        if len(auth_code) != 1 or not auth_code[0] or len(auth_code[0]) > 8192 or len(ids) > 1:
            raise ChatGPTError("ChatGPT returned an invalid sign-in response.")
        client = ids[0] if ids else saved_client
        if not _safe_code(client) or client == REGISTER or (saved_client and client != saved_client):
            raise ChatGPTError("ChatGPT returned an invalid sign-in response.")
        payload = _json_response(TOKEN, form=True, data={"grant_type": "authorization_code", "client_id": client,
                                 "code": auth_code[0], "code_verifier": attempt.verifier,
                                 "redirect_uri": attempt.redirect, "resource": RESOURCE})
        id_token = payload.get("id_token")
        identity = _identity(id_token, client, attempt.nonce)
        subject = identity["sub"]
        if attempt.saved and (attempt.saved.get("subject") != subject or attempt.saved.get("client_id") != client):
            raise ChatGPTError("The signed-in ChatGPT account did not match the selected account.")
        label = identity.get("email", "") if identity.get("email_verified") is True else ""
        label = label[:160] if isinstance(label, str) and label.isprintable() else ""
        captured = _tokens(payload, {"client_id": client, "subject": subject, "label": label or "ChatGPT",
                                      "id_token": id_token}, initial=True)
        with _LOCK:
            if _PENDING is not attempt:
                return 409, "This sign-in attempt is no longer active."
            with _credential_lock():
                record = _read()
                previous = record["accounts"].get(client, {})
                if previous and previous.get("subject") != subject:
                    raise ChatGPTError("The signed-in ChatGPT account did not match the selected account.")
                if _enabled(captured) or not _enabled(previous):
                    record["accounts"][client] = captured
                if _enabled(captured) or not _enabled(_account(record)):
                    record["selected"] = client
                _write(record)
                _MODELS.pop(client, None)
        if not _enabled(captured):
            raise ChatGPTError("Allow ChatGPT plan usage in the browser to continue.")
    except (ChatGPTError, OSError) as error:
        message = str(error) if isinstance(error, ChatGPTError) else "Could not access protected ChatGPT credentials."
        _finish(attempt, message)
        return 400, message
    _finish(attempt, None)
    return 200, "ChatGPT is connected. You can close this tab and return to Continuity."


def _finish(attempt, error):
    global _PENDING, _ERROR
    with _LOCK:
        if _PENDING is attempt:
            _PENDING, _ERROR = None, error


def _listen(server, attempt):
    try:
        while _PENDING is attempt and time.monotonic() < attempt.deadline:
            server.handle_request()
        _finish(attempt, "ChatGPT sign-in timed out. Try again.")
    finally:
        server.server_close()


def start_login(*, new_account=False):
    global _PENDING, _ERROR, _AUTH_CHANGE
    if jwt is None:
        raise ChatGPTError("ChatGPT login needs PyJWT with cryptography.")
    with _LOCK:
        try:
            with _credential_lock():
                record = _read()
                if not record.get("host_id"):
                    record["host_id"] = f"urn:uuid:{uuid4()}"
                    _write(record)
                host_id = record["host_id"]
                saved = {} if new_account else _account(record)
        except OSError:
            raise ChatGPTError("Could not access protected ChatGPT credentials.") from None

        class Receive(BaseHTTPRequestHandler):
            def log_message(self, *_args):
                pass  # The callback URL contains a one-time authorization code.

            def setup(self):
                super().setup()
                self.connection.settimeout(3)

            def do_GET(self):
                parsed = urlsplit(self.path)
                host = urlsplit(attempt.redirect).netloc
                if self.headers.get("Host") != host or parsed.path != CALLBACK or parsed.netloc:
                    code, message = 404, "ChatGPT sign-in callback not found."
                else:
                    try:
                        code, message = _consume(attempt, parse_qs(parsed.query, max_num_fields=12))
                    except ValueError:
                        code, message = 400, "Could not verify the sign-in request."
                body = message.encode()
                self.send_response(code)
                self.send_header("Content-Type", "text/plain; charset=utf-8")
                self.send_header("Cache-Control", "no-store")
                self.send_header("Referrer-Policy", "no-referrer")
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                self.wfile.write(body)

        try:
            server = HTTPServer(("127.0.0.1", 0), Receive)
        except OSError:
            raise ChatGPTError("Could not open the local ChatGPT sign-in window.") from None
        server.timeout = 0.25
        redirect = f"http://127.0.0.1:{server.server_port}{CALLBACK}"
        attempt = _Attempt(secrets.token_urlsafe(32), secrets.token_urlsafe(32), secrets.token_urlsafe(64),
                           redirect, saved, time.monotonic() + LOGIN_SECONDS)
        challenge = base64.urlsafe_b64encode(sha256(attempt.verifier.encode()).digest()).rstrip(b"=").decode()
        query = {"client_id": saved.get("client_id", REGISTER), "ext_agent_host_id": host_id, "response_type": "code",
                 "redirect_uri": redirect, "scope": SCOPES, "resource": RESOURCE, "state": attempt.state,
                 "nonce": attempt.nonce, "code_challenge_method": "S256", "code_challenge": challenge}
        if not saved:
            query["agent_name_hint"] = "Continuity"
        elif not _enabled(saved) and saved.get("id_token"):
            query["prompt"] = "consent"
        _PENDING, _ERROR = attempt, None
        _AUTH_CHANGE += 1
        threading.Thread(target=_listen, args=(server, attempt), name="Continuity ChatGPT sign-in", daemon=True).start()
        return {"url": f"{AUTH}?{urlencode(query)}", "attempt_id": attempt.state}


def _without_tokens(account):
    return {name: account[name] for name in ("client_id", "subject", "label") if name in account}


def logout():
    global _PENDING, _ERROR, _AUTH_CHANGE
    with _LOCK:
        _PENDING, _ERROR = None, None
        _AUTH_CHANGE += 1
        change = _AUTH_CHANGE
        with _credential_lock():
            record = _read()
            account = _account(record)
            client, token = account.get("client_id"), account.get("refresh")
            if client:
                record["accounts"][client] = _without_tokens(account)
                _write(record)
                _MODELS.pop(client, None)
    if token:
        try:
            url = _json_response(DISCOVERY, timeout=8).get("revocation_endpoint")
            if url != REVOKE:
                raise ChatGPTError("ChatGPT returned an invalid service address.")
            with _open(url, form=True, data={"token": token, "client_id": client,
                                             "token_type_hint": "refresh_token"}, timeout=8):
                pass
        except ChatGPTError:
            with _LOCK:
                if _AUTH_CHANGE == change:
                    _ERROR = "Signed out locally. ChatGPT could not confirm remote sign-out."
    return status()


_TERMINAL_REFRESH = {"invalid_grant", "invalid_refresh_token", "token_expired", "refresh_token_expired",
                     "refresh_token_invalidated", "refresh_token_reused"}


def _access():
    with _credential_lock():
        record = _read()
        account = _account(record)
        if not _enabled(account):
            raise ChatGPTError("Sign in to ChatGPT in Model settings.")
        client = account["client_id"]
        if account["expires"] <= time.time() + 60:
            try:
                payload = _json_response(TOKEN, form=True, data={"grant_type": "refresh_token", "client_id": client,
                                         "refresh_token": account["refresh"], "resource": RESOURCE})
                account = _tokens(payload, account)
                record["accounts"][client] = account
                _write(record)
            except ChatGPTError as error:
                if error.code not in _TERMINAL_REFRESH:
                    raise
                record["accounts"][client] = _without_tokens(account)
                _write(record)
                raise ChatGPTError("ChatGPT did not accept this session. Sign in again.") from None
            if not _enabled(account):
                raise ChatGPTError("Allow ChatGPT plan usage in the browser to continue.")
        return client, account["access"]


def model_catalog():
    client, access = _access()
    response = _json_response(f"{RESOURCE}/models", token=access)
    listed = response.get("models")
    if not isinstance(listed, list):
        raise ChatGPTError("ChatGPT returned an invalid response.")
    result = []
    for item in listed:
        if isinstance(item, dict) and item.get("visibility") == "list":
            slug, label = item.get("slug"), item.get("display_name")
            if isinstance(slug, str) and slug and isinstance(label, str) and label:
                result.append({"id": slug, "name": label})
    with _LOCK:
        current = _account(_read())
        if current.get("client_id") != client or not _enabled(current):
            raise ChatGPTError("The active ChatGPT account changed. Try again.")
        _MODELS[client] = result
    return result


def models():
    return [row["id"] for row in model_catalog()]


def _stream(response, on_text):
    parts, size = [], 0
    for line in response:
        if not line.startswith(b"data:"):
            continue
        packet = line[5:].strip()
        if packet == b"[DONE]":
            break
        if len(packet) > JSON_LIMIT:
            raise ChatGPTError("ChatGPT returned an invalid response.")
        payload = json.loads(packet)
        kind = payload.get("type")
        if kind == "response.output_text.delta" and isinstance(payload.get("delta"), str):
            text = payload["delta"]
            parts.append(text)
            size += len(text)
            if size > JSON_LIMIT:
                raise ChatGPTError("ChatGPT returned an invalid response.")
            if on_text:
                on_text("".join(parts))
        elif kind == "response.completed":
            if not parts:
                raise ChatGPTError("ChatGPT returned no text.")
            return "".join(parts)
        elif kind in {"response.failed", "response.incomplete", "error"}:
            error = (payload.get("response") or {}).get("error") or payload
            raise _provider_error(_safe_code(error.get("code")))
    raise ChatGPTError("ChatGPT response ended before completion.")


def chat(model, system, prompt, images=(), *, schema=None, on_text=None, reasoning=False, **_settings):
    if not isinstance(model, str) or not model.strip() or len(model) > 300:
        raise ChatGPTError("Choose a ChatGPT model in Model settings.")
    _, access = _access()
    payload = {"model": model, "input": [{"role": "user", "content": prompt}], "instructions": system,
               "store": False, "stream": True}
    if images:
        payload["input"][0]["content"] = [
            {"type": "input_image", "image_url": image} for image in images
            if isinstance(image, str) and image.startswith("data:image/")]
        payload["input"][0]["content"].append({"type": "input_text", "text": prompt})
    if schema:
        # The refiner validates the returned result in the same way as API-key
        # providers. Its schemas are not uniformly compatible with strict
        # structured output, so pass the schema as instructions.
        payload["instructions"] = f"{system}\n\nReturn one JSON object matching this schema: {json.dumps(schema, ensure_ascii=False)}"
    try:
        with _open(f"{RESOURCE}/responses", token=access, data=payload, timeout=600) as response:
            return _stream(response, on_text)
    except (OSError, ValueError, TypeError, AttributeError):
        raise ChatGPTError("ChatGPT response ended before completion.") from None
