"""Open the requested folder visibly, including an already minimized Explorer."""

import base64
import os
from pathlib import Path
import subprocess
import sys

from .assets import reveal_command


def reveal(path):
    """Called off the HTTP event loop; never changes files or starts a render."""
    if sys.platform != "win32":
        subprocess.Popen(reveal_command(path), stdin=subprocess.DEVNULL,
                         stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        return
    # Fixed package code and path-as-data, never a shell command containing a
    # folder name. Hide only the helper console, not the Explorer it opens.
    script = Path(__file__).with_name("folder_reveal.ps1").read_text(encoding="utf-8")
    encoded = base64.b64encode(script.encode("utf-16le")).decode("ascii")
    environment = os.environ.copy()
    environment["CONTINUITY_REVEAL_FOLDER"] = os.fspath(path)
    executable = os.path.join(os.environ.get("SystemRoot", r"C:\Windows"),
                              "System32", "WindowsPowerShell", "v1.0", "powershell.exe")
    try:
        result = subprocess.run(
            [executable, "-NoProfile", "-NonInteractive", "-STA", "-EncodedCommand", encoded],
            env=environment, stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL, creationflags=subprocess.CREATE_NO_WINDOW, timeout=15,
        )
    except subprocess.TimeoutExpired as exc:
        raise OSError("Explorer did not show the requested folder in time") from exc
    if result.returncode:
        raise OSError("Explorer could not show the requested folder")
