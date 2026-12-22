#!/usr/bin/env python3
"""Builds the installer for this system: python3 packaging/build.py [output folder]

Windows: Application-Board-<version>-Windows-Setup.exe (Inno Setup, for the current user, no admin rights)
macOS:   Application-Board-<version>-macOS-<Apple-Silicon|Intel>.dmg
Linux:   Application-Board-<version>-Linux-x86_64.AppImage

Each brings its own Python and the PDF tools (Xpdf) and shows no terminal window. LibreOffice is not included; the
board explains how to install it. Everything downloaded is pinned by its SHA-256. The result is started once
as a check. Standard library only; Windows also needs Inno Setup (preinstalled on the GitHub runners).
"""
import hashlib
import json
import os
import platform
import plistlib
import re
import shutil
import socket
import subprocess
import sys
import tarfile
import tempfile
import time
import urllib.request
import zipfile
from pathlib import Path

REPO = Path(__file__).resolve().parents[1]
HERE = REPO / "packaging"
VERSION = re.search(r'^VERSION = "([^"]+)"', (REPO / "server.py").read_text("utf-8"), re.M)[1]
NAME = "Application Board"

PY = "https://github.com/astral-sh/python-build-standalone/releases/download/20261215/cpython-3.13.18+20261215-{}-install_only_stripped.tar.gz"
XPDF = "https://dl.xpdfreader.com/xpdf-tools-{}"
XPDF_MAC = (XPDF.format("mac-4.06.tar.gz"), "c0a2992348c0407356cec39f2f4b2e73705fb77edc852a4e9196e222712451a8")
# target -> (Python url, sha256), (Xpdf url, sha256), folder of its programs
TARGETS = {
    "windows": ((PY.format("x86_64-pc-windows-msvc"), "8eeb270d51cc9cd544cb6c314719f170b251859b61016ec7915494d016ef5932"),
                (XPDF.format("win-4.06.zip"), "2b6ca45da794e7854a6468fd6c8063fde62701f001ce03fa4f603eab7e15a0b6"), "bin64"),
    "linux": ((PY.format("x86_64-unknown-linux-gnu"), "ff74eb4cbfedf13968cb04545b4626bbcd1c05bf976f7dbaa625cb5143ef44b7"),
              (XPDF.format("linux-4.06.tar.gz"), "940c137cbd1856e45813da1a25c12e8dd3dc8997b8ea735feb858684603031e3"), "bin64"),
    "macos-arm64": ((PY.format("aarch64-apple-darwin"), "d48c41b0e03bb060c3a87e18b00e4b1947671fb0286fa6c9066e1637f40c82c8"), XPDF_MAC, "binARM"),
    "macos-x86_64": ((PY.format("x86_64-apple-darwin"), "f42a1c210e73a27dcbecb5bafc0ef6733b5d9f2606c73fc714ecef3e3428cfc0"), XPDF_MAC, "bin64"),
}
APPIMAGETOOL = ("https://github.com/AppImage/appimagetool/releases/download/1.9.1/appimagetool-x86_64.AppImage",
                "ed4ce84f0d9caff66f50bcca6ff6f35aae54ce8135408b3fa33abfc3cb384eb0")
RUNTIME = ("https://github.com/AppImage/type2-runtime/releases/download/20251108/runtime-x86_64",
           "2fca8b443c92510f1483a883f60061ad09b46b978b2631c807cd873a47ec260d")
# parts of Python the board never uses (Windows ignores case: lib/thread* would also delete Lib/threading.py)
UNUSED = ["include", "libs", "share", "tcl", "DLLs/tcl*", "DLLs/tk*", "DLLs/_tkinter*", "lib/tcl*", "lib/tk*", "lib/itcl*", "lib/thread[0-9]*",
          "lib/libtcl*", "lib/libtk*", "lib/pkgconfig", "lib/python3*/lib-dynload/_tkinter*"] + [
          f"{lib}/{d}" for lib in ("Lib", "lib/python3*") for d in ("test", "idlelib", "tkinter", "turtledemo", "ensurepip", "site-packages/pip*")]

APPRUN = """#!/bin/sh
here=$(dirname "$(readlink -f "$0")")
export PYTHONDONTWRITEBYTECODE=1
# the bundled Python does not know where every distribution keeps its certificates
for f in /etc/ssl/certs/ca-certificates.crt /etc/pki/tls/certs/ca-bundle.crt /etc/ssl/ca-bundle.pem /etc/ssl/cert.pem; do
  [ -z "$SSL_CERT_FILE" ] && [ -f "$f" ] && export SSL_CERT_FILE="$f"
done
cd "$here/app" && exec "$here/python/bin/python3" server.py --open "$@"
"""
# Starts the server in its own session and ends, so a second click on the app starts this again and opens the browser.
MAC_LAUNCHER = """#!/bin/sh
cd "$(dirname "$0")/../Resources/app" || exit 1
export PYTHONDONTWRITEBYTECODE=1
log="$HOME/Library/Logs/Application Board.log"
mkdir -p "$HOME/Library/Logs"
exec ../python/bin/python3 -c 'import subprocess, sys; subprocess.Popen([sys.executable, "server.py", "--open", *sys.argv[1:]], start_new_session=True)' "$@" >>"$log" 2>&1 </dev/null
"""
DESKTOP = f"[Desktop Entry]\nType=Application\nName={NAME}\nComment=Write and track job applications\nExec=application-board\nIcon=application-board\nTerminal=false\nCategories=Office;\n"


def fetch(source, folder):
    url, sha = source
    p = folder / url.rsplit("/", 1)[1]
    with urllib.request.urlopen(url, timeout=120) as r:
        p.write_bytes(r.read())
    got = hashlib.sha256(p.read_bytes()).hexdigest()
    if got != sha:
        raise SystemExit(f"{url}: checksum is {got}, expected {sha}")
    return p


def stage(target, dest, tmp):
    """dest/python and dest/app (the board with app/tools), the same in every installer."""
    python, xpdf, bin_dir = TARGETS[target]
    with tarfile.open(fetch(python, tmp)) as tar:
        tar.extractall(dest, filter="tar")
    for pattern in UNUSED:
        for p in (dest / "python").glob(pattern):
            shutil.rmtree(p) if p.is_dir() and not p.is_symlink() else p.unlink()
    files = subprocess.run(["git", "ls-files", "-z"], cwd=REPO, capture_output=True, check=True).stdout.decode("utf-8").split("\0")
    for f in filter(None, files):
        if f.startswith((".", "tests/", "packaging/")) or f.startswith("docs/") and not f.endswith(".md"):
            continue
        (dest / "app" / f).parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(REPO / f, dest / "app" / f)
    (dest / "app" / "REPO").write_text(os.environ.get("GITHUB_REPOSITORY", "MyNameIsDylan99/application-board") + "\n", "utf-8")
    if target != "windows":  # read-only packages: the board offers the download instead of updating itself
        (dest / "app" / "PACKAGE").write_text(target + "\n", "utf-8")
    archive = fetch(xpdf, tmp)
    if archive.suffix == ".zip":
        zipfile.ZipFile(archive).extractall(tmp / "xpdf")
    else:
        with tarfile.open(archive) as tar:
            tar.extractall(tmp / "xpdf", filter="tar")
    src = next((tmp / "xpdf").glob("xpdf-tools-*"))
    tools, ext = dest / "app" / "tools", ".exe" if target == "windows" else ""
    tools.mkdir()
    for f in (f"{bin_dir}/pdftotext{ext}", f"{bin_dir}/pdfinfo{ext}", "COPYING", "COPYING3"):
        shutil.copy2(src / f, tools)
    (tools / "README.txt").write_text("pdftotext and pdfinfo are part of Xpdf 4.06, (c) Glyph & Cog, LLC, under the GPL (COPYING, COPYING3).\n"
                                      "Source code: https://www.xpdfreader.com/download.html\n", "utf-8")


def script(path, text):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text, "utf-8", newline="\n")
    path.chmod(0o755)


def linux(tmp, out):
    app = tmp / "AppDir"
    app.mkdir()
    stage("linux", app, tmp)
    script(app / "AppRun", APPRUN)
    (app / "application-board.desktop").write_text(DESKTOP, "utf-8")
    shutil.copy(REPO / "icon.svg", app / "application-board.svg")
    tool, runtime = fetch(APPIMAGETOOL, tmp), fetch(RUNTIME, tmp)
    tool.chmod(0o755)
    result = out / f"Application-Board-{VERSION}-Linux-x86_64.AppImage"
    env = {**os.environ, "ARCH": "x86_64", "APPIMAGE_EXTRACT_AND_RUN": "1"}  # the runners have no FUSE
    subprocess.run([str(tool), "--no-appstream", "--runtime-file", str(runtime), str(app), str(result)], check=True, env=env)
    os.environ["APPIMAGE_EXTRACT_AND_RUN"] = "1"
    smoke([str(result)], app)


def macos(tmp, out):
    arm = platform.machine() == "arm64"
    volume = tmp / "volume"
    contents = volume / f"{NAME}.app" / "Contents"
    (contents / "Resources").mkdir(parents=True)
    stage("macos-arm64" if arm else "macos-x86_64", contents / "Resources", tmp)
    script(contents / "MacOS" / "application-board", MAC_LAUNCHER)
    shutil.copy(HERE / "icon.icns", contents / "Resources" / "icon.icns")
    (contents / "Info.plist").write_bytes(plistlib.dumps({
        "CFBundleName": NAME, "CFBundleDisplayName": NAME, "CFBundleIdentifier": "io.github.mynameisdylan99.application-board",
        "CFBundleVersion": VERSION, "CFBundleShortVersionString": VERSION, "CFBundlePackageType": "APPL",
        "CFBundleExecutable": "application-board", "CFBundleIconFile": "icon", "LSMinimumSystemVersion": "11.0",
        "NSAppleEventsUsageDescription": "Opens your application mail as a draft in Apple Mail.",
        "LSUIElement": True}))  # no Dock icon: the board lives in the browser
    # shortcut: signed without an Apple certificate, so macOS asks on the first start; notarize when there is a developer account
    subprocess.run(["codesign", "--force", "--deep", "--sign", "-", str(contents.parent)], check=True)
    smoke([str(contents / "MacOS" / "application-board")], contents / "Resources")
    (volume / "Applications").symlink_to("/Applications")
    subprocess.run(["hdiutil", "create", "-volname", NAME, "-srcfolder", str(volume), "-ov", "-format", "UDZO",
                    str(out / f"Application-Board-{VERSION}-macOS-{'Apple-Silicon' if arm else 'Intel'}.dmg")], check=True)


def windows(tmp, out):
    files = tmp / "files"
    files.mkdir()
    stage("windows", files, tmp)
    iscc = os.environ.get("ISCC") or shutil.which("iscc") or r"C:\Program Files (x86)\Inno Setup 6\ISCC.exe"
    subprocess.run([iscc, "/Qp", f"/DVersion={VERSION}", f"/DFiles={files}", f"/DOut={out}", str(HERE / "windows.iss")], check=True)
    setup, target = out / f"Application-Board-{VERSION}-Windows-Setup.exe", tmp / "Installed Board"
    install, python = [str(setup), "/VERYSILENT", "/SUPPRESSMSGBOXES", "/NORESTART", f"/DIR={target}"], target / "python" / "python.exe"
    subprocess.run(install, check=True)
    with subprocess.Popen([str(python), "-c", "input()"], stdin=subprocess.PIPE) as claude:  # an update while Claude uses the MCP server
        refused = subprocess.run(install).returncode
        claude.communicate(b"\n")
    assert refused and python.is_file() and (target / "app" / "server.py").is_file(), f"setup ended with {refused} while python.exe was running"
    subprocess.run(install, check=True)
    smoke([str(python), str(target / "app" / "server.py")], target)
    subprocess.run([str(target / "unins000.exe"), "/VERYSILENT", "/SUPPRESSMSGBOXES", "/NORESTART"], check=True)
    for _ in range(60):  # the uninstaller goes on in a copy of itself
        if not (target / "app").exists():
            return
        time.sleep(0.5)
    raise SystemExit("the uninstaller left the app behind")


def smoke(cmd, root):
    """Starts the finished board on a free port with an empty config, looks at its answers and stops it."""
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        port = s.getsockname()[1]
    python = root / "python" / ("python.exe" if os.name == "nt" else "bin/python3")
    subprocess.run([str(python), "-c", "import urllib.request; urllib.request.urlopen('https://github.com', timeout=30)"], check=True)
    ext = ".exe" if os.name == "nt" else ""
    for tool in ("pdftotext", "pdfinfo"):
        r = subprocess.run([str(root / "app" / "tools" / (tool + ext)), "-v"], capture_output=True, text=True)
        assert "4.06" in r.stderr + r.stdout, (tool, r)
    with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as config:
        env = {**os.environ, "APPLICATION_BOARD_CONFIG": config, "BROWSER": "true"}  # opens no browser
        subprocess.Popen([*cmd, str(port)], env=env)
        for _ in range(120):
            try:
                with urllib.request.urlopen(f"http://127.0.0.1:{port}/api/settings", timeout=5) as r:
                    s = json.load(r)
                break
            except OSError:
                time.sleep(0.5)
        else:
            raise SystemExit("the board did not start")
        assert s["version"] == VERSION and s["tools"]["pdftotext"], s
        subprocess.run([*cmd, str(port), "--quit"], env=env, check=True)
        for _ in range(40):  # the macOS launcher does not wait
            try:
                socket.create_connection(("127.0.0.1", port), timeout=0.5).close()
                time.sleep(0.25)
            except OSError:
                break
        else:
            raise SystemExit("the board did not stop")
    print("smoke test ok")


if __name__ == "__main__":
    out = Path(sys.argv[1] if len(sys.argv) > 1 else REPO / "dist").resolve()
    out.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as t:
        {"win32": windows, "darwin": macos}.get(sys.platform, linux)(Path(t).resolve(), out)
    print(*sorted(p.name for p in out.iterdir()), sep="\n")
