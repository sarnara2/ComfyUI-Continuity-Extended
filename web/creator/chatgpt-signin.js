import { api } from "../../../scripts/api.js";
import { el } from "./dom.js";
import { t } from "./i18n.js";
import { localizeDiagnostic } from "./server-messages.js";

const ENDPOINT = "/continuity/refine/subscription/chatgpt";

async function request(path = "", method = "GET") {
  const options = method === "POST"
    ? { method, headers: { "Content-Type": "application/json" }, body: "{}" } : undefined;
  const response = await api.fetchApi(ENDPOINT + path, options);
  const value = await response.json().catch(() => null);
  if (!response.ok || !value) {
    throw new Error(localizeDiagnostic(value?.error || t("ChatGPT sign-in is unavailable on this connection.")));
  }
  return value;
}

function consentUrl(value) {
  try {
    const url = new URL(value);
    if (url.origin === "https://auth.openai.com" && !url.username && !url.password
        && url.pathname === "/api/accounts/authorize") return url.href;
  } catch { /* An invalid URL must not leave the node. */ }
  throw new Error(t("The ChatGPT sign-in link is invalid."));
}

export function mountChatgptSignIn(host, { current, model, selectModel, showModels }) {
  let closed = false, timer, busy = false, loading = true, sequence = 0;
  let status = {}, problem = "", link = "";
  const active = () => !closed && current();
  const cancelPoll = () => clearTimeout(timer);
  const button = (text, onclick, main = false) => el("button", {
    type: "button", class: main ? "mmc-refine-connect" : "mmc-ghost",
    text, onclick, disabled: busy,
  });

  function render() {
    if (!active()) return;
    const signedIn = status.connected === true;
    const pending = status.pending === true;
    const error = problem || localizeDiagnostic(status.error || "");
    const label = error || (loading ? t("Checking ChatGPT sign-in…") : signedIn ? t("Signed in to ChatGPT")
      : pending ? t("Finish signing in in your browser.") : t("Not connected"));
    const available = status.available !== false;
    const models = signedIn ? (status.models ?? []) : [];
    const actions = [];
    if (!loading && available) {
      if (signedIn) {
        if (!models.length) actions.push(button(t("Refresh models"), refreshModels));
        actions.push(button(t("Disconnect ChatGPT"), disconnect));
      } else if (pending) {
        if (link) actions.push(el("a", {
          class: "mmc-refine-connect", href: link, target: "_blank", rel: "noopener noreferrer",
          text: t("Open ChatGPT sign-in"),
        }));
        actions.push(button(t("Cancel sign-in"), disconnect));
      } else {
        actions.push(button(t("Continue in browser"), login, true));
      }
    }
    host.replaceChildren(el("div", { class: "mmc-refine-server mmc-refine-account" }, [
      el("div", { class: `mmc-refine-status ${error ? "bad" : signedIn ? "ok" : ""}`, role: "status" }, [
        el("span", { class: "mmc-dot" }), el("span", { class: "mmc-refine-status-text", text: label }),
      ]),
      ...(actions.length ? [el("div", { class: "mmc-refine-account-actions" }, actions)] : []),
    ]));
    if (models.length) host.append(showModels(models, model()));
  }

  async function loadModels(owns = active) {
    const result = await request("/models");
    if (!owns()) return;
    status = { ...status, models: Array.isArray(result.models) ? result.models : [] };
    if (status.models.length && !status.models.some(row => row.id === model())) {
      selectModel(status.models[0].id);
    }
  }

  async function update() {
    cancelPoll();
    if (!active() || busy) return;
    const now = ++sequence;
    const owns = () => active() && now === sequence;
    try {
      const next = await request();
      if (!owns()) return;
      status = next;
      problem = "";
      if (status.connected && !status.models?.length) await loadModels(owns);
      else if (status.connected && !status.models.some(row => row.id === model())) selectModel(status.models[0].id);
    } catch (error) {
      if (!owns()) return;
      problem = error.message;
      if (loading && status.connected === undefined && status.available === undefined) status = { available: false };
    } finally {
      if (owns()) {
        loading = false;
        render();
        if (status.pending && !busy) timer = setTimeout(update, 1500);
      }
    }
  }

  async function perform(action) {
    if (!active() || busy) return;
    cancelPoll();
    sequence += 1;
    busy = true;
    problem = "";
    render();
    try { await action(); }
    catch (error) { problem = error.message; }
    finally {
      busy = false;
      if (active()) {
        render();
        if (status.pending) timer = setTimeout(update, 1500);
      }
    }
  }

  function login() {
    if (busy || !active()) return;
    // Reserve the user-initiated tab before awaiting registration. A blocked
    // popup falls back to a direct link with the same verified URL.
    const popup = window.open("about:blank", "_blank");
    if (popup) popup.opener = null;
    void perform(async () => {
      try {
        const value = await request("/login", "POST");
        const destination = consentUrl(value.url);
        link = destination;
        status = { available: true, connected: false, pending: true };
        try { if (popup && !popup.closed) popup.location.replace(destination); }
        catch { /* Fall back to the explicit consent link. */ }
      } catch (error) {
        popup?.close();
        throw error;
      }
    });
  }

  function disconnect() {
    void perform(async () => {
      status = await request("/logout", "POST");
      link = "";
    });
  }

  function refreshModels() { void perform(loadModels); }

  render();
  void update();
  return () => { closed = true; cancelPoll(); };
}
