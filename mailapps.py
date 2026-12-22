"""Outlook (classic, Windows), Apple Mail and Evolution: read their mails locally and open a draft with attachments.
Gmail, Outlook on the web and Yahoo Mail: only open a draft in the browser.

Same interface as thunderbird.py and penguinmail.py: index(), raw(token), program(), compose(). Read-only, without
password, and nothing is ever sent: that stays a click in the mail program. Tokens start with PREFIX.
"""
import json
import os
import re
import shutil
import subprocess
import sys
import threading
import time
import urllib.parse
import webbrowser
from datetime import datetime, timedelta, timezone
from pathlib import Path

import penguinmail
from thunderbird import DAYS, SKIP, TEXT_MAX, _fold, _parse, domains, merge

MAIL_MAX = 4 * 1024 * 1024  # bytes read per mail for the index; the text comes before the attachments
REFRESH = 30  # seconds until the store is looked at again


class NotReadable(FileNotFoundError):
    """The mail program is there but its mails cannot be read; reason: "access" (macOS privacy) or "closed" (Outlook)."""
    def __init__(self, reason):
        super().__init__(f"Mails not readable: {reason}")
        self.reason = reason


class Store:
    """Index in memory, refreshed in a thread. shortcut: it is rebuilt after a restart, cache it like Thunderbird's when that takes too long."""
    ATTACHES = True

    def __init__(self):
        self.mails, self.at, self.error, self.thread = {}, 0, None, None  # mails: key -> entry (or None: not a mail of the last DAYS)
        self.lock = threading.Lock()

    def _run(self):
        try:
            self.mails, self.error = self.read(self.mails), None
        except Exception as e:  # shown by index(); mails read before stay searchable
            self.error = e
        self.at = time.monotonic()

    def _refresh(self):
        with self.lock:
            if not (self.thread and self.thread.is_alive()) and (not self.at or time.monotonic() - self.at > REFRESH):
                self.thread = threading.Thread(target=self._run, daemon=True)
                self.thread.start()
            return self.thread

    def ready(self):
        """True once the mails were read at least once (or there are none to read); never blocks."""
        if self.present() and not self.at:
            self._refresh()
            return False
        return True

    def index(self):
        if not self.present():
            raise FileNotFoundError(f"{type(self).__name__} not found")
        self._refresh().join(3 if self.at else None)  # a slow refresh goes on in the background, the old state answers
        if self.error and not self.mails:
            raise self.error
        return merge([m for m in list(self.mails.values()) if m])

    def _entry(self, token):
        m = next((m for m in list(self.mails.values()) if m and m["token"] == token), None)
        if not m:
            raise KeyError("Mail no longer in the index, please search again")
        return m


class FileStore(Store):
    """One file per mail."""
    def read(self, old):
        limit = datetime.now(timezone.utc) - timedelta(days=DAYS)
        out = {}
        for f, folder in self.files():
            try:
                st = f.stat()
                key = (str(f), st.st_mtime_ns)
                if st.st_mtime < limit.timestamp():  # written before the limit, so the mail is older too
                    continue
                out[key] = old[key] if key in old else self._mail(f, folder, limit)
            except OSError:  # deleted or moved meanwhile
                continue
        return out

    def _mail(self, f, folder, limit):
        m = _parse(self.content(f, MAIL_MAX), 0, 0, folder, limit)
        return m and {**m, "token": self.PREFIX + str(f), "file": str(f)}

    def content(self, f, limit=-1):
        with open(f, "rb") as h:
            return h.read(limit).replace(b"\r\n", b"\n")

    def raw(self, token):
        return self.content(self._entry(token)["file"])  # only files of the index, never a path from the browser


class Evolution(FileStore):
    """IMAP and Exchange: ~/.cache/evolution/mail/<account>/folders/<name>/cur/<xx>/<uid>, subfolders in "subfolders";
    "On This Computer": Maildir++ in ~/.local/share/evolution/mail/local/.<name>/{cur,new}."""
    PREFIX = "ev:"
    FLATPAK = ".var/app/org.gnome.Evolution"

    def roots(self):
        home = Path.home()
        cache = [Path(os.environ.get("XDG_CACHE_HOME") or home / ".cache"), home / self.FLATPAK / "cache"]
        data = [Path(os.environ.get("XDG_DATA_HOME") or home / ".local/share"), home / self.FLATPAK / "data"]
        return [d for d in [c / "evolution/mail" for c in cache] + [c / "evolution/mail/local" for c in data] if d.is_dir()]

    def present(self):
        return bool(self.program() and self.roots())

    def files(self):
        for root in self.roots():
            for d, _, names in os.walk(root):
                parts = Path(d).relative_to(root).parts
                i = next((i for i, p in enumerate(parts) if p in ("cur", "new")), None)
                if i is None:
                    continue
                folder = "/".join(p for p in parts[parts.index("folders") + 1 if "folders" in parts else 0:i] if p != "subfolders").lstrip(".") or "Inbox"
                if not SKIP.search(folder):
                    yield from ((Path(d) / n, folder) for n in names)

    def program(self):
        if shutil.which("evolution"):
            return [shutil.which("evolution")]
        if shutil.which("flatpak") and (Path.home() / self.FLATPAK).is_dir():
            return ["flatpak", "run", "org.gnome.Evolution"]
        return None

    @property
    def ATTACHES(self):
        return (self.program() or [""])[0].endswith("evolution")  # the Flatpak cannot see the data folder

    def compose(self, to, subject, body, files=()):
        url = penguinmail.mailto(to, subject, body) + "".join("&attach=" + urllib.parse.quote(str(Path(f).resolve())) for f in files)
        subprocess.Popen([*self.program(), url], stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, start_new_session=True)


# values come in as arguments, never as part of the script
APPLE_COMPOSE = """on run argv
  set {theTo, theSubject, theBody} to {item 1 of argv, item 2 of argv, item 3 of argv}
  set theFiles to {}
  repeat with i from 4 to count of argv
    set end of theFiles to (POSIX file (item i of argv)) as alias
  end repeat
  tell application "Mail"
    set m to make new outgoing message with properties {subject:theSubject, content:theBody & linefeed & linefeed, visible:true}
    tell m
      if theTo is not "" then make new to recipient at end of to recipients with properties {address:theTo}
      repeat with f in theFiles
        tell content to make new attachment with properties {file name:(contents of f)} at after the last paragraph
      end repeat
    end tell
    activate
  end tell
end run
"""


class AppleMail(FileStore):
    """~/Library/Mail/V10/<account>/<name>.mbox/.../Messages/<id>.emlx: a line with the length, the mail, a plist.
    macOS lets a program read it only with "Full Disk Access"."""
    PREFIX = "am:"

    def root(self):
        return Path.home() / "Library/Mail"

    def present(self):
        return sys.platform == "darwin" and self.root().is_dir()

    def files(self):
        try:
            versions = [d for d in self.root().iterdir() if re.fullmatch(r"V\d+", d.name)]
            newest = max(versions, key=lambda d: int(d.name[1:]), default=None)
            if newest:
                os.listdir(newest)
        except PermissionError:
            raise NotReadable("access") from None
        for d, _, names in os.walk(newest) if newest else []:
            if os.path.basename(d) != "Messages":
                continue
            folder = "/".join(p.removesuffix(".mbox") for p in Path(d).relative_to(newest).parts if p.endswith(".mbox"))
            if not SKIP.search(folder):
                yield from ((Path(d) / n, folder) for n in names if n.endswith(".emlx"))

    def content(self, f, limit=-1):
        with open(f, "rb") as h:
            try:
                n = int(h.readline())
            except ValueError:
                return b""
            return h.read(n if limit < 0 else min(n, limit)).replace(b"\r\n", b"\n")

    def program(self):
        return ["osascript"] if sys.platform == "darwin" else None

    def compose(self, to, subject, body, files=()):
        _checked(["osascript", "-", to, subject, body, *(str(Path(f).resolve()) for f in files)], APPLE_COMPOSE, "Apple Mail")


# PowerShell: input as ASCII JSON on stdin, no double quotes (they would have to survive the command line)
PS_HEAD = """$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = New-Object Text.UTF8Encoding $false
$in = [Console]::In.ReadToEnd() | ConvertFrom-Json
"""
OUTLOOK_COMPOSE = PS_HEAD + """$m = (New-Object -ComObject Outlook.Application).CreateItem(0)
$m.To = $in.to; $m.Subject = $in.subject; $m.Body = $in.body
foreach ($f in $in.files) { [void]$m.Attachments.Add($f) }
$m.Display()
"""
# only a running Outlook is read: starting it in the background would surprise
OUTLOOK_READ = PS_HEAD + """try { $app = [Runtime.InteropServices.Marshal]::GetActiveObject('Outlook.Application') } catch { 'closed'; exit }
function Prop($o, $tag) { try { $o.PropertyAccessor.GetProperty('http://schemas.microsoft.com/mapi/proptag/' + $tag) } catch { '' } }
function Walk($folder, $path) {
  if ($path -match $in.skip) { return }
  if ($folder.DefaultItemType -eq 0) {
    $items = $folder.Items; $items.Sort('[ReceivedTime]', $true); $n = 0
    for ($m = $items.GetFirst(); $m -and $n -lt $in.max; $m = $items.GetNext()) {
      if (43, 53 -notcontains $m.Class) { continue }  # mails and meeting requests
      try {
        $ts = ([DateTimeOffset]$m.ReceivedTime).ToUnixTimeMilliseconds()
        if ($ts -lt $in.since) { break }
        $n++
        $from = Prop $m '0x5D01001F'; if (-not $from) { $from = $m.SenderEmailAddress }
        $to = @(foreach ($r in $m.Recipients) { $a = Prop $r '0x39FE001F'; if (-not $a) { $a = $r.Address }; @{ name = $r.Name; email = $a } })
        $text = [string]$m.Body; if ($text.Length -gt $in.text) { $text = $text.Substring(0, $in.text) }
        @{ id = $m.EntryID; ts = $ts; folder = $path; name = $m.SenderName; from = $from; to = $to; subject = $m.Subject
           mid = (Prop $m '0x1035001F'); text = $text } | ConvertTo-Json -Compress -Depth 4
      } catch { continue }
    }
  }
  foreach ($f in $folder.Folders) { try { Walk $f ($path + '/' + $f.Name) } catch { continue } }
}
foreach ($s in $app.Session.Stores) {
  if ($s.ExchangeStoreType -eq 2) { continue }
  try { foreach ($f in $s.GetRootFolder().Folders) { Walk $f $f.Name } } catch { continue }
}
"""


class Outlook(Store):
    """Classic Outlook on Windows through its COM interface. The new Outlook has none: use "Outlook on the web"."""
    PREFIX = "ol:"
    FULL = 3600  # seconds until everything is read again: a mail can arrive days after its date (an account that syncs late)
    full = None  # when that was done last
    MAX = 3000  # shortcut: newest mails per folder, raise it when someone's year is bigger

    def present(self):
        return bool(self.program())

    def program(self):
        if os.name != "nt":
            return None
        import winreg
        try:
            winreg.CloseKey(winreg.OpenKey(winreg.HKEY_CLASSES_ROOT, r"Outlook.Application\CLSID"))
        except OSError:
            return None
        return ["powershell.exe", "-NoProfile", "-NonInteractive", "-Command"]

    def read(self, old):
        since = (datetime.now(timezone.utc) - timedelta(days=DAYS)).timestamp()
        kept = {k: m for k, m in old.items() if m["ts"] >= since}
        full = self.full is None or time.monotonic() - self.full > self.FULL
        newest = 0 if full else max((m["ts"] for m in kept.values()), default=0)
        ask = {"since": int(max(since, newest - 86400) * 1000), "skip": SKIP.pattern, "max": self.MAX, "text": TEXT_MAX}  # later: only the new ones
        out = _checked([*self.program(), OUTLOOK_READ], json.dumps(ask), "Outlook", 1800)
        if out.strip() == "closed":
            raise NotReadable("closed")
        if full:
            self.full = time.monotonic()
        return {**kept, **self.entries(out)}

    def entries(self, out):
        mails = {}
        for line in out.splitlines():
            if not line.startswith("{"):
                continue
            r = json.loads(line)
            local = datetime.fromtimestamp(r["ts"] / 1000, timezone.utc).astimezone()
            sender = penguinmail._addr(r["name"], r["from"])
            to = ", ".join(penguinmail._addr(a.get("name"), a.get("email")) for a in r["to"] or [])
            subject, text = r["subject"] or "", r["text"] or ""
            mails[r["id"]] = {"token": self.PREFIX + r["id"], "ts": r["ts"] / 1000, "date": local.date().isoformat(), "time": local.strftime("%H:%M"),
                              "folder": r["folder"], "from": sender, "to": to, "subject": subject, "mid": (r["mid"] or "").strip(), "domains": domains(sender, to),
                              "text": text, "search": _fold(f"{subject} {sender} {to} {text}")}
        return mails

    def raw(self, token):
        m = self._entry(token)
        return penguinmail.eml(m["from"], m["to"], m["subject"], m["ts"], m["mid"], m["text"])

    def compose(self, to, subject, body, files=()):
        _checked([*self.program(), OUTLOOK_COMPOSE],
                 json.dumps({"to": to, "subject": subject, "body": body.replace("\r\n", "\n").replace("\n", "\r\n"), "files": [str(Path(f).resolve()) for f in files]}), "Outlook")


def _checked(cmd, text, name, timeout=60):
    """Runs a script that talks to a mail program and returns its output; its error message becomes ours."""
    r = subprocess.run(cmd, input=text.encode(), capture_output=True, timeout=timeout, creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
    if r.returncode:
        raise OSError(f"{name}: {r.stderr.decode('utf-8', 'replace').strip()[:300] or 'did not answer'}")
    return r.stdout.decode("utf-8", "replace")


class WebMail:
    """A mail site: opens a filled-in draft in the browser. It cannot be read, and the address takes no attachments."""
    ATTACHES = False

    def __init__(self, url, to="to", subject="subject"):
        self.address, self.to, self.subject = url, to, subject

    def program(self):
        return ["browser"]

    def url(self, to, subject, body):
        return self.address + urllib.parse.urlencode({self.to: to, self.subject: subject, "body": body}, quote_via=urllib.parse.quote)  # Outlook shows a + as a plus

    def compose(self, to, subject, body, files=()):
        webbrowser.open(self.url(to, subject, body))


OUTLOOK, APPLE, EVOLUTION = Outlook(), AppleMail(), Evolution()
GMAIL = WebMail("https://mail.google.com/mail/?view=cm&fs=1&", subject="su")
OUTLOOK_COM = WebMail("https://outlook.live.com/mail/0/deeplink/compose?")
OUTLOOK_365 = WebMail("https://outlook.office.com/mail/deeplink/compose?")
YAHOO = WebMail("https://compose.mail.yahoo.com/?")


def _self_test():
    import email
    import tempfile
    from email.utils import format_datetime
    tmp = Path(tempfile.mkdtemp())
    now = datetime.now(timezone.utc)
    mail = lambda subject, days=0: (f"From: Anna <anna@firma.ch>\r\nTo: max@x.ch\r\nSubject: {subject}\r\nDate: {format_datetime(now - timedelta(days=days))}\r\n"
                                    f"Message-ID: <{subject}@x>\r\n\r\nHallo Zürich\r\n").encode()

    def put(f, data):
        f.parent.mkdir(parents=True, exist_ok=True)
        f.write_bytes(data)

    ev = Evolution()
    cache, local = tmp / "cache", tmp / "local"
    ev.roots, ev.present = lambda: [cache, local], lambda: True
    put(cache / "acc/folders/INBOX/cur/3d/655", mail("eins"))
    put(cache / "acc/folders/INBOX/subfolders/Jobs/cur/16/7", mail("zwei"))
    put(cache / "acc/folders/Trash/cur/16/8", mail("weg"))
    put(cache / "acc/folders/INBOX/cur/3d/9", mail("alt", DAYS + 5))
    put(cache / "acc/folders.db", b"SQLite")
    put(local / ".Sent/cur/1.2.host:2,S" if os.name != "nt" else local / ".Sent/cur/1", mail("drei"))
    put(local / ".Drafts/cur/2", mail("entwurf"))
    assert not ev.ready()  # starts reading
    m = {x["subject"]: x for x in ev.index()}
    assert {k: x["folder"] for k, x in m.items()} == {"eins": "INBOX", "zwei": "INBOX/Jobs", "drei": "Sent"}, m
    assert ev.ready() and "hallo zurich" in m["eins"]["search"] and m["eins"]["mid"] == "<eins@x>"
    assert email.message_from_bytes(ev.raw(m["zwei"]["token"]))["subject"] == "zwei"
    put(cache / "acc/folders/INBOX/cur/3d/656", mail("neu"))
    (cache / "acc/folders/INBOX/cur/3d/655").unlink()
    ev.at -= REFRESH + 1
    assert {x["subject"] for x in ev.index()} == {"neu", "zwei", "drei"}
    for bad in ("ev:/etc/passwd", m["eins"]["token"]):
        try:
            raise AssertionError(ev.raw(bad))
        except KeyError:
            pass

    am = AppleMail()
    am.root, am.present = lambda: tmp / "apple", lambda: True
    emlx = lambda data: str(len(data)).encode() + b"\n" + data + b"<?xml version='1.0'?><plist>geheim</plist>"
    put(tmp / "apple/V9/A/INBOX.mbox/U/Data/Messages/1.emlx", emlx(mail("alte Version")))
    put(tmp / "apple/V10/A/INBOX.mbox/U/Data/4/Messages/2.emlx", emlx(mail("apfel")))
    put(tmp / "apple/V10/A/Work.mbox/Jobs.mbox/U/Data/Messages/3.partial.emlx", emlx(mail("teil")))
    put(tmp / "apple/V10/A/Deleted Messages.mbox/U/Data/Messages/4.emlx", emlx(mail("weg")))
    put(tmp / "apple/V10/A/INBOX.mbox/U/Data/Messages/5.emlx", b"kaputt")
    m = {x["subject"]: x for x in am.index()}
    assert {k: x["folder"] for k, x in m.items()} == {"apfel": "INBOX", "teil": "Work/Jobs"}, m
    assert "geheim" not in m["apfel"]["search"] and am.raw(m["apfel"]["token"]).endswith("Zürich\n".encode())
    am = AppleMail()
    am.present, am.files = lambda: True, lambda: (_ for _ in ()).throw(NotReadable("access"))
    try:
        raise AssertionError(am.index())
    except NotReadable as e:
        assert e.reason == "access" and am.ready()

    ol, ts = Outlook(), int(now.timestamp() * 1000)
    ol.mails = ol.entries("noise\n" + json.dumps({"id": "AB", "ts": ts, "folder": "Inbox", "name": "Anna", "from": "anna@firma.ch", "to": [{"name": "Max", "email": "max@x.ch"}],
                                                  "subject": "Einladung", "mid": "<o@x>", "text": "Hallo\r\nWelt"}) + "\n")
    e = email.message_from_bytes(ol.raw("ol:AB"))
    assert (e["from"], e["to"], e["subject"], e["message-id"]) == ("Anna <anna@firma.ch>", "Max <max@x.ch>", "Einladung", "<o@x>") and "Welt" in e.get_payload()
    asked, answer = [], "closed\n"
    globals()["_checked"], real = (lambda cmd, text, *a: asked.append(json.loads(text)) or answer), _checked
    ol.program = lambda: ["ps"]
    try:
        raise AssertionError(ol.read(ol.mails))
    except NotReadable as e:
        assert e.reason == "closed"
    answer = ""
    for _ in range(2):
        assert "AB" in ol.read(ol.mails)
    ol.full -= ol.FULL + 1
    ol.read(ol.mails)
    old = ts - (DAYS - 1) * 86400000
    assert [a["since"] < old for a in asked] == [True, True, False, True] and asked[2]["since"] == ts - 86400000  # everything, then only what is new, later everything again
    globals()["_checked"] = real
    assert '"' not in OUTLOOK_READ + OUTLOOK_COMPOSE
    assert real([sys.executable, "-c", "import sys; print(sys.stdin.read())"], "ü", "x").strip() == "ü" or os.name == "nt"
    try:
        raise AssertionError(real([sys.executable, "-c", "raise SystemExit('kein Zugriff')"], "", "Outlook"))
    except OSError as e:
        assert str(e) == "Outlook: kein Zugriff"
    if os.name == "nt":  # at least the syntax: test machines have no Outlook and no mail account
        for script in (OUTLOOK_READ, OUTLOOK_COMPOSE):
            real(["powershell.exe", "-NoProfile", "-Command", "$ErrorActionPreference = 'Stop'; [void][scriptblock]::Create([Console]::In.ReadToEnd())"], script, "PowerShell")
    if sys.platform == "darwin":
        real(["osacompile", "-o", str(tmp / "x.scpt"), "-"], APPLE_COMPOSE, "AppleScript")
    assert GMAIL.url("a@b.ch", "A & B", "1\n2") == "https://mail.google.com/mail/?view=cm&fs=1&to=a%40b.ch&su=A%20%26%20B&body=1%0A2"
    print("ok")


if __name__ == "__main__":
    _self_test()
