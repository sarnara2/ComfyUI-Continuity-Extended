"""Persistent, project-local work for one H3 joint-upscale span."""

from contextlib import contextmanager
import json
import os
from pathlib import Path
import re
import stat
import tempfile
import threading
import time

_SCHEMA = 1
_KEY = re.compile(r"[0-9a-f]{64}\Z")
_WRITE_BLOCK_BYTES = 32 * 1024 * 1024
_PUBLISH_LOCK = threading.Lock()


class CheckpointError(ValueError):
    pass


def _info(path):
    try:
        entry = path.lstat()
    except FileNotFoundError:
        return None
    attributes = getattr(entry, "st_file_attributes", 0)
    if stat.S_ISLNK(entry.st_mode) or attributes & getattr(stat, "FILE_ATTRIBUTE_REPARSE_POINT", 0):
        raise CheckpointError("The joint upscale checkpoint path contains a link.")
    return entry


def _directory_chain(path):
    for entry in [*reversed(path.parents), path]:
        info = _info(entry)
        if info is None:
            return False
        if not stat.S_ISDIR(info.st_mode):
            raise CheckpointError("The joint upscale checkpoint folder is unavailable.")
    return True


def _regular(path):
    info = _info(path)
    if info and (not stat.S_ISREG(info.st_mode) or info.st_nlink != 1):
        raise CheckpointError("The joint upscale checkpoint contains an invalid file.")
    return info


@contextmanager
def _open_file(path, flags, mode):
    _regular(path)
    fd = os.open(path, flags | getattr(os, "O_NOFOLLOW", 0) | getattr(os, "O_BINARY", 0), 0o600)
    try:
        info = _regular(path)
        if info is None or not os.path.samestat(info, os.fstat(fd)):
            raise CheckpointError("The joint upscale checkpoint file changed while opening.")
        with os.fdopen(fd, mode, closefd=False) as file:
            yield file
    finally:
        os.close(fd)


@contextmanager
def _exclusive_lock(path):
    with _open_file(path, os.O_CREAT | os.O_RDWR, "r+b") as file:
        if os.name == "nt":
            import msvcrt

            def acquire():
                msvcrt.locking(file.fileno(), msvcrt.LK_NBLCK, 1)

            def release():
                file.seek(0)
                msvcrt.locking(file.fileno(), msvcrt.LK_UNLCK, 1)
        else:
            import fcntl

            def acquire():
                fcntl.flock(file.fileno(), fcntl.LOCK_EX | fcntl.LOCK_NB)

            def release():
                fcntl.flock(file.fileno(), fcntl.LOCK_UN)
        try:
            acquire()
        except OSError as exc:
            raise CheckpointError("This joint upscale span is already running.") from exc
        try:
            yield
        finally:
            release()


class Checkpoint:
    """The manifest commits only data already flushed to disk."""

    def __init__(self, root, key, width, height, frames, fps=24):
        root = Path(root)
        if not root.is_absolute() or ".." in root.parts or not isinstance(key, str) or not _KEY.fullmatch(key):
            raise CheckpointError("The joint upscale checkpoint path is invalid.")
        if any(type(n) is not int or n <= 0 for n in (width, height, frames, fps)):
            raise CheckpointError("The joint upscale checkpoint dimensions are invalid.")
        self.directory = root / key
        self.video_path = self.directory / "video.safetensors"
        self.frames_path = self.directory / "frames.rgb"
        self.audio_path = self.directory / "audio.f32"
        self.manifest = self.directory / "manifest.json"
        self.identity = {"schema": _SCHEMA, "key": key, "width": width,
                         "height": height, "frames": frames, "fps": fps}
        self.frame_bytes = width * height * 3
        self._holder = None

    @contextmanager
    def locked(self):
        _directory_chain(self.directory)
        self.directory.mkdir(parents=True, exist_ok=True)
        _directory_chain(self.directory)
        with _exclusive_lock(self.directory / "write.lock"):
            self._holder = threading.get_ident()
            try:
                yield self
            finally:
                self._holder = None

    def _require_lock(self):
        if self._holder != threading.get_ident():
            raise CheckpointError("The joint upscale checkpoint is not locked.")

    def _read_state(self):
        if not _directory_chain(self.directory):
            return None
        try:
            with _PUBLISH_LOCK, _open_file(self.manifest, os.O_RDONLY, "rb") as stream:
                data = json.loads(stream.read(8193))
        except (json.JSONDecodeError, UnicodeDecodeError, FileNotFoundError, RecursionError):
            return None
        fields = {"latent_bytes", "latent_shape", "written", "complete", "audio"}
        if not isinstance(data, dict) or data.keys() != self.identity.keys() | fields:
            return None
        for key, value in self.identity.items():
            if type(data[key]) is not type(value) or data[key] != value:
                return None
        written, size, complete, audio = data["written"], data["latent_bytes"], data["complete"], data["audio"]
        if type(size) is not int or size <= 0 or type(written) is not int or not 0 <= written <= self.identity["frames"]:
            return None
        if not isinstance(data["latent_shape"], list) or not self._valid_shape(data["latent_shape"]):
            return None
        if type(complete) is not bool or (complete and written != self.identity["frames"]):
            return None
        if audio is not None and (not complete or not isinstance(audio, dict)
                                  or set(audio) != {"channels", "samples", "rate"}
                                  or any(type(n) is not int or n <= 0 for n in audio.values())):
            return None
        latent = _regular(self.video_path)
        if not latent or latent.st_size != size:
            return None
        return data

    def _publish(self, target, write):
        _regular(target)
        fd, name = tempfile.mkstemp(prefix=f".{target.name}-", dir=self.directory)
        os.close(fd)
        temporary = Path(name)
        try:
            write(temporary)
            with temporary.open("r+b") as stream:
                os.fsync(stream.fileno())
            # Windows can refuse a replacement while a manifest reader or an
            # antivirus scan has the destination open. Serialize local readers
            # and allow a short window for a different process to release it.
            for attempt in range(9):
                try:
                    with _PUBLISH_LOCK:
                        _regular(target)
                        os.replace(temporary, target)
                    break
                except PermissionError as exc:
                    if os.name != "nt" or getattr(exc, "winerror", 0) not in (5, 32, 33) or attempt == 8:
                        raise
                    time.sleep(0.01 * (attempt + 1))
        finally:
            temporary.unlink(missing_ok=True)

    def _write_state(self, state):
        self._publish(self.manifest, lambda path: path.write_text(
            json.dumps(state, ensure_ascii=True, separators=(",", ":")), encoding="utf-8"))

    def load_latent(self):
        from safetensors import SafetensorError
        from safetensors.torch import load_file

        self._require_lock()
        state = self._read_state()
        if state is None:
            return None
        try:
            values = load_file(self.video_path, device="cpu")
        except (SafetensorError, OSError, ValueError):
            values = {}
        video = values.get("video")
        if set(values) != {"video"} or video is None or not video.is_floating_point() or list(video.shape) != state["latent_shape"]:
            # Planning may already have decided it only needs the VAE. A
            # failed read must make the next queue plan the full sample again.
            self._write_state(self._empty_state())
            return None
        return video

    @staticmethod
    def _valid_shape(shape):
        return len(shape) == 5 and shape[0] == 1 and all(type(n) is int and n > 0 for n in shape)

    def _latent_header_valid(self, state):
        from safetensors import SafetensorError, safe_open

        try:
            with _PUBLISH_LOCK, safe_open(self.video_path, framework="pt", device="cpu") as file:
                if file.keys() != ["video"]:
                    return False
                video = file.get_slice("video")
                return video.get_dtype().startswith(("F", "BF")) and video.get_shape() == state["latent_shape"]
        except (SafetensorError, OSError, ValueError):
            return False

    def _empty_state(self):
        return {**self.identity, "latent_bytes": 0, "latent_shape": None, "written": 0, "complete": False, "audio": None}

    def save_latent(self, video):
        from safetensors.torch import save_file

        self._require_lock()
        if video is None or not video.is_floating_point() or not self._valid_shape(video.shape):
            raise CheckpointError("The joint upscale checkpoint needs one valid video latent.")
        state = self._empty_state()
        # The old frame watermark cannot describe a replacement video even if
        # the new safetensors file happens to have the same size.
        self._write_state(state)
        self._publish(self.video_path, lambda path: save_file(
            {"video": video.detach().cpu().contiguous()}, path))
        state["latent_bytes"] = self.video_path.stat().st_size
        state["latent_shape"] = list(video.shape)
        self._write_state(state)

    def _written(self, state):
        if not state or not state["written"]:
            return 0
        frames = _regular(self.frames_path)
        if not frames or frames.st_size < state["written"] * self.frame_bytes:
            return 0
        return state["written"]

    def frames_written(self):
        return self._written(self._read_state())

    def append_frames(self, start, images):
        import numpy as np
        import torch

        self._require_lock()
        state = self._read_state()
        if state is None or type(start) is not int or start != self._written(state):
            raise CheckpointError("The joint upscale decode position changed.")
        width, height, total = (self.identity[name] for name in ("width", "height", "frames"))
        if len(images.shape) != 4 or tuple(images.shape[1:]) != (height, width, 3):
            raise CheckpointError("The joint upscale decoder returned unexpected frame dimensions.")
        count = len(images)
        if not count or start + count > total:
            raise CheckpointError("The joint upscale decoder returned an unexpected frame count.")
        if isinstance(images, torch.Tensor):
            valid = images.dtype == torch.uint8 or images.is_floating_point()
        else:
            valid = images.dtype == np.uint8 or np.issubdtype(images.dtype, np.floating)
        if not valid:
            raise CheckpointError("The joint upscale decoder returned an unsupported image type.")
        with _open_file(self.frames_path, os.O_RDWR | os.O_CREAT, "r+b") as file:
            offset = start * self.frame_bytes
            # Bytes beyond the watermark were written before a crash, but were
            # never committed. Drop them before appending a replacement block.
            file.truncate(offset)
            file.seek(offset)
            block_frames = max(1, _WRITE_BLOCK_BYTES // self.frame_bytes)
            for index in range(0, count, block_frames):
                block = images[index:index + block_frames]
                if isinstance(block, torch.Tensor):
                    if block.dtype != torch.uint8:
                        block = (block.detach() * 255).clamp(0, 255).to(torch.uint8)
                    block = block.detach().cpu().numpy()
                elif block.dtype != np.uint8:
                    block = np.clip(block * 255, 0, 255).astype(np.uint8)
                np.ascontiguousarray(block).tofile(file)
            file.flush()
            os.fsync(file.fileno())
        self._write_state({**state, "written": start + count, "complete": False, "audio": None})

    def result(self):
        return self._completed_spec(self._read_state())

    def _completed_spec(self, state):
        if not state or not state["complete"]:
            return None
        frames = _regular(self.frames_path)
        if not frames or frames.st_size != state["frames"] * self.frame_bytes:
            return None
        spec = {name: state[name] for name in ("width", "height", "frames", "fps")}
        spec["frames_path"] = os.fspath(self.frames_path)
        metadata = state["audio"]
        if metadata is not None:
            audio = _regular(self.audio_path)
            if not audio or audio.st_size != metadata["channels"] * metadata["samples"] * 4:
                return None
            spec.update(metadata, audio_path=os.fspath(self.audio_path))
        return spec

    def status(self):
        state = self._read_state()
        if self._completed_spec(state) is not None:
            return "completed"
        return "decoding" if state and self._latent_header_valid(state) else "pending"

    def finish(self, audio=None):
        import numpy as np
        import torch

        self._require_lock()
        state = self._read_state()
        if not state or self._written(state) != state["frames"]:
            raise CheckpointError("The joint upscale frames have not finished decoding.")
        expected = state["frames"] * self.frame_bytes
        with _open_file(self.frames_path, os.O_RDWR, "r+b") as stream:
            if os.fstat(stream.fileno()).st_size != expected:
                stream.truncate(expected)
                stream.flush()
                os.fsync(stream.fileno())
        metadata = None
        if audio is not None and audio["waveform"].shape[-1]:
            wave, rate = audio["waveform"], int(audio["sample_rate"])
            if isinstance(wave, torch.Tensor):
                wave = wave.detach().to(device="cpu", dtype=torch.float32).numpy()
            else:
                wave = np.asarray(wave, dtype=np.float32)
            if wave.ndim == 3 and wave.shape[0] == 1:
                wave = wave[0]
            if wave.ndim != 2 or not all(wave.shape) or rate <= 0:
                raise CheckpointError("The joint upscale checkpoint received invalid audio.")
            channels, samples = wave.shape
            self._publish(self.audio_path, lambda path: np.ascontiguousarray(wave).tofile(path))
            metadata = {"channels": channels, "samples": samples, "rate": rate}
        self._write_state({**state, "complete": True, "audio": metadata})
        result = self.result()
        if result is None:
            raise CheckpointError("The joint upscale checkpoint output could not be verified.")
        return result
