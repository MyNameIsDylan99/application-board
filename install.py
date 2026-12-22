#!/usr/bin/env python3
"""Install a shortcut that starts the board and opens it in the browser: python3 install.py [--uninstall]

Linux:   an entry "Application Board" in the app menu (~/.local/share/applications)
Windows: a shortcut in the start menu and on the desktop
macOS:   "Application Board.command" on the desktop

The server runs in the background without a terminal; "Quit the board" in the settings (or server.py --quit) ends it.
A second click while the board runs only opens the browser. The shortcut points at this folder and at the Python running this script: after moving the folder,
run the installer again.
"""
import os
import subprocess
import sys
from pathlib import Path

APP = Path(__file__).resolve().parent
SERVER = APP / "server.py"
NAME = "Application Board"


def desktop_entry():
    return (f"[Desktop Entry]\nType=Application\nName={NAME}\nComment=Job applications board\n"
            f'Exec="{sys.executable}" "{SERVER}" --open --background\nIcon={APP / "icon.svg"}\nTerminal=false\n'
            "Categories=Office;\n")


def mac_command():
    return f'#!/bin/sh\nexec "{sys.executable}" "{SERVER}" --open --background\n'


def windows_shortcut_script(lnk):
    q = lambda s: str(s).replace("'", "''")  # PowerShell single-quoted string
    windowless = Path(sys.executable).with_name("pythonw.exe")  # no console window
    return (f"$s = (New-Object -ComObject WScript.Shell).CreateShortcut('{q(lnk)}'); "
            f"$s.TargetPath = '{q(windowless if windowless.is_file() else sys.executable)}'; $s.Arguments = '\"{q(SERVER)}\" --open'; "
            f"$s.WorkingDirectory = '{q(APP)}'; $s.Save()")


def shortcut_paths():
    if sys.platform == "win32":
        appdata = Path(os.environ["APPDATA"])
        return [appdata / "Microsoft/Windows/Start Menu/Programs" / f"{NAME}.lnk",
                Path(os.environ["USERPROFILE"]) / "Desktop" / f"{NAME}.lnk"]
    if sys.platform == "darwin":
        return [Path.home() / "Desktop" / f"{NAME}.command"]
    data = Path(os.environ.get("XDG_DATA_HOME") or Path.home() / ".local/share")
    return [data / "applications/application-board.desktop"]


def install():
    for path in shortcut_paths():
        path.parent.mkdir(parents=True, exist_ok=True)
        if sys.platform == "win32":
            subprocess.run(["powershell", "-NoProfile", "-Command", windows_shortcut_script(path)], check=True)
        else:
            path.write_text(desktop_entry() if path.suffix == ".desktop" else mac_command())
            path.chmod(0o755)
        print(f"Installed: {path}")


def uninstall():
    for path in shortcut_paths():
        if path.exists():
            path.unlink()
            print(f"Removed: {path}")


def selftest():
    entry = desktop_entry()
    assert f'"{SERVER}" --open --background' in entry and "Terminal=false" in entry
    assert "''" in windows_shortcut_script("C:/it's/x.lnk")
    print("ok")


if __name__ == "__main__":
    {"--uninstall": uninstall, "--selftest": selftest}.get((sys.argv[1:] or [""])[0], install)()
