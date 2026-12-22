"""Small file helpers shared by the modules: config folder, atomic writes, backups and versions of a file.

Settings and keys live outside the app folder so the app can be installed read only:
APPLICATION_BOARD_CONFIG, otherwise %APPDATA%\\application-board (Windows), ~/Library/Application Support/application-board
(macOS) or $XDG_CONFIG_HOME/application-board (default ~/.config/application-board). The folder of the old name
"bewerbungs-board" and files from the old place next to the code are moved there once.
"""
import json
import os
import re
import shutil
import sys
import threading
from datetime import datetime
from pathlib import Path

APP_DIR = Path(__file__).resolve().parent
BACKUP_NAME = re.compile(r"^(\d{8})_(\d{6})_\d+_(.+)$")


NAME, OLD_NAME = "application-board", "bewerbungs-board"  # the app was called Bewerbungs-Board up to 0.5.0
OLD_ENV = {"ROOT": "BEWERBUNGS_ROOT", "CONFIG": "BEWERBUNGS_BOARD_CONFIG"}  # others: BEWERBUNGS_<KEY>


def env(key):
    """APPLICATION_BOARD_<KEY>, or the variable of the old name (BEWERBUNGS_ROOT, BEWERBUNGS_BOARD_CONFIG, ...)."""
    return os.environ.get("APPLICATION_BOARD_" + key) or os.environ.get(OLD_ENV.get(key, "BEWERBUNGS_" + key)) or ""


def config_dir():
    if env("CONFIG"):
        d = Path(env("CONFIG")).expanduser()
    else:
        if sys.platform == "win32":
            base = Path(os.environ.get("APPDATA") or Path.home() / "AppData" / "Roaming")
        elif sys.platform == "darwin":
            base = Path.home() / "Library" / "Application Support"
        else:
            base = Path(os.environ.get("XDG_CONFIG_HOME") or Path.home() / ".config")
        d, old = base / NAME, base / OLD_NAME
        if old.is_dir() and not d.exists():  # settings, keys, usage and mail index of the old name come along
            shutil.move(str(old), str(d))
            print(f"Settings moved from {old} to {d}", file=sys.stderr)  # stderr: stdout is the protocol of the MCP server
    d.mkdir(parents=True, exist_ok=True)
    return d


def config_file(name):
    """Path of a config file; an old copy next to the code is moved over once (keeps its 0600 mode). Only into the
    default folder: with APPLICATION_BOARD_CONFIG (tests, a second setup) the files next to the code stay untouched."""
    p, old = config_dir() / name, APP_DIR / name
    if not env("CONFIG") and old.is_file() and not p.exists() and old.resolve() != p.resolve():
        shutil.move(str(old), str(p))
        print(f"{name} moved to {p}", file=sys.stderr)
    return p


TOOL_PLACES = {  # where installers put the tools when they are not on PATH (Windows and macOS)
    "soffice": ["C:/Program Files/LibreOffice/program/soffice.exe", "C:/Program Files (x86)/LibreOffice/program/soffice.exe",
                "/Applications/LibreOffice.app/Contents/MacOS/soffice"],
    "claude": [str(Path.home() / ".local/bin" / ("claude.exe" if sys.platform == "win32" else "claude")), "/opt/homebrew/bin/claude", "/usr/local/bin/claude"],  # started from the desktop, PATH is short
    "pdftotext": ["C:/Program Files/poppler/Library/bin/pdftotext.exe", "/opt/homebrew/bin/pdftotext", "/usr/local/bin/pdftotext"],
    "pdfinfo": ["C:/Program Files/poppler/Library/bin/pdfinfo.exe", "/opt/homebrew/bin/pdfinfo", "/usr/local/bin/pdfinfo"],
}


def tool(name):
    """Full path of a helper program (soffice, pdftotext, pdfinfo) or None. The env variable APPLICATION_BOARD_<NAME> wins."""
    own = env(name.upper())
    if own:
        return own
    bundled = APP_DIR / "tools" / (name + (".exe" if sys.platform == "win32" else ""))  # installers bring pdftotext and pdfinfo
    if bundled.is_file():
        return str(bundled)
    found = shutil.which(name) or (shutil.which("libreoffice") if name == "soffice" else None)
    if found and found.lower().endswith((".cmd", ".bat")):  # never run through cmd.exe: a posting in the arguments could inject commands
        found = None
    return found or next((p for p in TOOL_PLACES.get(name, []) if Path(p).is_file()), None)


def write_atomic(p, text):
    """Write text so that a crash leaves either the old or the new file, never a half one."""
    p = Path(p)
    tmp = p.with_name(f".{p.name}.{os.getpid()}-{threading.get_ident()}.tmp")  # own name per writer: two at once must not share one
    try:
        tmp.write_text(text, "utf-8")
        os.replace(tmp, p)
    finally:
        tmp.unlink(missing_ok=True)


def read_json(p, default=None):
    """JSON of a file, default when it does not exist. A broken file (merge conflict, half edited by hand) raises
    ValueError with file and line: taken as empty it would be overwritten by the next save."""
    try:
        return json.loads(Path(p).read_bytes())
    except FileNotFoundError:
        return default
    except json.JSONDecodeError as e:
        line, why = e.lineno, e.msg
    except UnicodeDecodeError as e:
        line, why = e.object[:e.start].count(b"\n") + 1, "not UTF-8"
    raise ValueError(f"{p}, line {line}: not valid JSON ({why}). Please repair the file, the board does not change it.")


def backup(backups, p, label=None):
    """Copy p to <backups>/<time>_<company>_<file> (backups: layout.backups); returns the backup path."""
    d = Path(backups)
    d.mkdir(parents=True, exist_ok=True)
    b = d / f"{datetime.now():%Y%m%d_%H%M%S_%f}_{label or Path(p).parent.name + '_' + Path(p).name}"
    shutil.copy2(p, b)
    return b


def versions(backups, p):
    """Backups of one letter, newest first: [{"name", "ts", "size"}]."""
    d = Path(backups)
    suffix = f"{Path(p).parent.name}_{Path(p).name}"
    out = []
    for f in d.glob("*.md") if d.is_dir() else []:
        m = BACKUP_NAME.match(f.name)
        if m and m.group(3) == suffix:
            ts = datetime.strptime(m.group(1) + m.group(2), "%Y%m%d%H%M%S").isoformat()
            out.append({"name": f.name, "ts": ts, "size": f.stat().st_size})
    return sorted(out, key=lambda v: v["name"], reverse=True)


def snapshot(root):
    """mtime of every file in the data folder (without .git and the review folder), to see what an agent changed."""
    root = Path(root)
    out = {}
    for dirpath, dirs, files in os.walk(root):
        dirs[:] = [d for d in dirs if d not in (".git", "_Review", "_review", "__pycache__", ".textcache")]
        for f in files:
            p = Path(dirpath) / f
            try:
                out[p.relative_to(root).as_posix()] = p.stat().st_mtime_ns
            except OSError:
                pass
    return out


def changed_since(root, before, allowed=()):
    """Files that were added, changed or deleted since snapshot(), except the allowed ones."""
    after = snapshot(root)
    return sorted(k for k in set(before) | set(after) if before.get(k) != after.get(k) and k not in allowed)


def version_text(backups, p, name):
    if name not in {v["name"] for v in versions(backups, p)}:
        raise ValueError("Unknown version")
    return (Path(backups) / name).read_text("utf-8")


if __name__ == "__main__":  # self-test in a temp folder
    import tempfile
    tmp = Path(tempfile.mkdtemp())
    os.environ["APPLICATION_BOARD_CONFIG"] = str(tmp / "cfg")
    assert config_dir() == tmp / "cfg" and config_dir().is_dir()
    letter = tmp / "applications" / "Firma AG" / "letter_X.md"
    letter.parent.mkdir(parents=True)
    bk = tmp / "applications" / "_review" / "backups"
    write_atomic(letter, "one")
    b = backup(bk, letter)
    write_atomic(letter, "two")
    assert letter.read_text("utf-8") == "two" and b.read_text("utf-8") == "one" and not list(letter.parent.glob(".*tmp"))
    v = versions(bk, letter)
    assert len(v) == 1 and version_text(bk, letter, v[0]["name"]) == "one"
    try:
        version_text(bk, letter, "../../x.md")
        raise AssertionError("the name should have been rejected")
    except ValueError:
        pass
    cfg = tmp / "x.json"
    assert read_json(cfg, {}) == {}
    for raw, line in ((b'{\n"a": 1,\n<<<<<<< HEAD\n}', 3), (b'{\n"a": "\xfc"}', 2), (b"", 1)):
        cfg.write_bytes(raw)
        try:
            read_json(cfg, {})
            raise AssertionError(raw)
        except ValueError as e:
            assert f"{cfg}, line {line}:" in str(e), e
    cfg.write_bytes(b'\xef\xbb\xbf{"a": 1}')  # Windows editors add a BOM
    assert read_json(cfg) == {"a": 1}
    snap = snapshot(tmp)
    (tmp / "applications" / "other.md").write_text("x", "utf-8")
    write_atomic(letter, "three")
    assert changed_since(tmp, snap, {"applications/Firma AG/letter_X.md"}) == ["applications/other.md"]
    os.environ["BEWERBUNGS_ROOT"] = "/old"  # variables of the old name still work, the new one wins
    assert env("ROOT") == "/old"
    os.environ["APPLICATION_BOARD_ROOT"] = "/new"
    assert env("ROOT") == "/new"
    if sys.platform not in ("win32", "darwin"):  # the config folder of the old name moves over once
        del os.environ["APPLICATION_BOARD_CONFIG"]
        os.environ["XDG_CONFIG_HOME"] = str(tmp / "xdg")
        (tmp / "xdg" / OLD_NAME).mkdir(parents=True)
        (tmp / "xdg" / OLD_NAME / "secrets.json").write_text("{}", "utf-8")
        assert config_dir() == tmp / "xdg" / NAME and (tmp / "xdg" / NAME / "secrets.json").is_file() and not (tmp / "xdg" / OLD_NAME).exists()
    print("ok")
