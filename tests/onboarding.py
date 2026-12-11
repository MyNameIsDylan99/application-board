#!/usr/bin/env python3
"""Try the onboarding as a new user: python3 tests/onboarding.py [--en] [--keep]

Starts a board with an empty temporary config folder and no data folder, on a free port, and opens the browser:
the welcome screen, then "First steps" in the Profile tab. The new data folder goes into the temporary folder too
(the suggested path points there). A new port is a new origin for the browser, so the remembered working state and
the ticks kept in the browser start empty as well. Your own data and settings are not touched; AI providers work
as usual (Claude Code keeps your login).

--en   English interface (default German, like a real first start)
--keep keep the temporary folder after Ctrl+C
"""
import json
import os
import shutil
import signal
import socket
import subprocess
import sys
import tempfile
from pathlib import Path

APP = Path(__file__).resolve().parents[1]

if __name__ == "__main__":
    tmp = Path(tempfile.mkdtemp(prefix="application-board-onboarding-"))
    (tmp / "config").mkdir()
    if "--en" in sys.argv:
        (tmp / "config" / "settings.json").write_text(json.dumps({"lang": "en"}))
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        port = s.getsockname()[1]
    env = {**os.environ, "APPLICATION_BOARD_CONFIG": str(tmp / "config"), "APPLICATION_BOARD_ROOT": str(tmp),
           "APPLICATION_BOARD_SETUP_HOME": str(tmp)}
    print(f"Onboarding test in {tmp} (Ctrl+C quits)", flush=True)
    for sig in (signal.SIGTERM, getattr(signal, "SIGHUP", signal.SIGTERM)):  # closing the terminal cleans up too
        signal.signal(sig, lambda *a: sys.exit())
    server = subprocess.Popen([sys.executable, "-u", str(APP / "server.py"), str(port), "--open"], env=env, cwd=tmp)
    try:
        server.wait()
    except KeyboardInterrupt:
        pass
    finally:
        server.terminate()
        server.wait()
        if "--keep" in sys.argv:
            print(f"Kept: {tmp}")
        else:
            shutil.rmtree(tmp, ignore_errors=True)
