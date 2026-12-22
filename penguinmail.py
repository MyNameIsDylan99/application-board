"""Read mails from the local Penguin Mail store (https://penguin-mail.com), without password and without export.

Penguin Mail keeps its mail in an SQLite file (mailrs.db): headers of every synced mail in `messages`, the text of
fetched mails (the last 30 days plus the inbox) in `bodies`. Read-only; Penguin Mail may keep running.
The entries have the same shape as thunderbird.index(), tokens start with "pm:".
"""
import json
import os
import shutil
import sqlite3
import subprocess
import sys
import threading
import urllib.parse
from contextlib import closing
from datetime import datetime, timedelta, timezone
from email.message import EmailMessage
from email.utils import format_datetime
from pathlib import Path

from thunderbird import DAYS, SKIP, TEXT_MAX, _fold, domains, html_text, no_links

ATTACHES = False
PREFIX = "pm:"
SKIP_ROLES = ("trash", "junk", "drafts")
_CACHE = {}  # "stamp": (mtimes of the db and its WAL), "mails": [...]
_LOCK = threading.Lock()


def store():
    """Path of mailrs.db or None. MAILRS_DATA_DIR is Penguin Mail's own override."""
    home = Path.home()
    c = [home / ".local/share/penguin-mail", home / ".var/app/io.github.c9dev.penguin-mail/data/penguin-mail",
         home / "snap/penguin-mail/current/.local/share/penguin-mail", home / "Library/Application Support/penguin-mail"]
    if os.environ.get("XDG_DATA_HOME"):
        c.insert(0, Path(os.environ["XDG_DATA_HOME"]) / "penguin-mail")
    if os.environ.get("APPDATA"):
        c.insert(0, Path(os.environ["APPDATA"]) / "penguin-mail")
    if os.environ.get("MAILRS_DATA_DIR"):
        c.insert(0, Path(os.environ["MAILRS_DATA_DIR"]))
    return next((d / "mailrs.db" for d in c if (d / "mailrs.db").is_file()), None)


def _connect(db):
    return sqlite3.connect(f"{db.resolve().as_uri()}?mode=ro", uri=True, timeout=5)


def _addr(name, mail):
    return f"{name} <{mail}>" if name and mail else (mail or name or "")


def _to(js):
    try:
        return ", ".join(_addr(a.get("name"), a.get("email")) for a in json.loads(js or "[]"))
    except (ValueError, AttributeError):
        return ""


def _stamp(db):
    return tuple(p.stat().st_mtime if p.is_file() else 0 for p in (db, db.with_name(db.name + "-wal")))


QUERY = """SELECT m.account_id, m.id, m.rfc822_msgid, m.from_name, m.from_addr, m.to_addrs, m.subject, m.date,
  COALESCE(NULLIF(b.text, ''), b.html, m.snippet, ''), COALESCE(b.text, '') = '' AND b.html IS NOT NULL,
  (SELECT x.name FROM message_mailboxes mm JOIN mailboxes x ON x.key = mm.mailbox
   WHERE mm.account_id = m.account_id AND mm.message_id = m.id
   ORDER BY CASE x.role WHEN 'inbox' THEN 0 WHEN 'sent' THEN 1 ELSE 2 END, x.kind IN ('system', 'tag'), x.name LIMIT 1)
FROM messages m LEFT JOIN bodies b ON b.account_id = m.account_id AND b.message_id = m.id
WHERE m.date >= ? AND NOT EXISTS (SELECT 1 FROM message_mailboxes mm JOIN mailboxes x ON x.key = mm.mailbox
  WHERE mm.account_id = m.account_id AND mm.message_id = m.id AND x.key IN (SELECT value FROM json_each(?)))
ORDER BY m.date DESC"""


def index(db=None):
    """All mails of the last DAYS, newest first. Read again only when the store changed."""
    db = db or store()
    if not db:
        raise FileNotFoundError("No Penguin Mail store found")
    with _LOCK:
        if _CACHE.get("db") == db and _CACHE.get("stamp") == _stamp(db):
            return _CACHE["mails"]
        stamp = _stamp(db)
        limit = (datetime.now(timezone.utc) - timedelta(days=DAYS)).timestamp() * 1000
        with closing(_connect(db)) as con:
            # trash, spam, drafts, outbox: by role, and by name like in Thunderbird (subfolders of the trash have no role)
            skip = [k for k, role, name in con.execute("SELECT key, role, name FROM mailboxes") if role in SKIP_ROLES or SKIP.search(name)]
            rows = con.execute(QUERY, (limit, json.dumps(skip))).fetchall()
        mails = []
        for acc, mid, msgid, fname, faddr, to, subject, ms, text, is_html, folder in rows:
            local = datetime.fromtimestamp(ms / 1000, timezone.utc).astimezone()
            sender, to = _addr(fname, faddr), _to(to)
            text = no_links(html_text(text) if is_html else text or "")
            mails.append({"token": f"pm:{acc}:{mid}", "ts": ms / 1000, "date": local.date().isoformat(), "time": local.strftime("%H:%M"),
                          "folder": folder or "Penguin Mail", "from": sender, "to": to, "subject": subject or "",
                          "mid": f"<{msgid.strip('<>')}>" if msgid else "", "domains": domains(sender, to),
                          "search": _fold(f"{subject} {sender} {to} {text[:TEXT_MAX]}")})
        _CACHE.update(db=db, stamp=stamp, mails=mails)
        return mails


def eml(sender, to, subject, ts, msgid, text, html=""):
    """.eml bytes from the parts of a mail, for programs that do not hand out the original."""
    one = lambda s: " ".join(str(s or "").split())  # no line breaks in headers
    msg = EmailMessage()
    msg["From"], msg["To"], msg["Subject"] = one(sender), one(to), one(subject)
    msg["Date"] = format_datetime(datetime.fromtimestamp(ts, timezone.utc))
    if msgid:
        msg["Message-ID"] = f"<{one(msgid).strip('<>')}>"
    if text or not html:
        msg.set_content(text or "")
    else:
        msg.set_content(html, subtype="html")
    return msg.as_bytes()


def raw(token, db=None):
    """The mail for a token as .eml bytes, built from the store (Penguin Mail does not keep the original)."""
    db = db or store()
    _, acc, mid = token.split(":", 2)
    with closing(_connect(db)) as con:
        r = con.execute("SELECT m.from_name, m.from_addr, m.to_addrs, m.subject, m.date, m.rfc822_msgid, b.text, b.html, m.snippet "
                        "FROM messages m LEFT JOIN bodies b ON b.account_id = m.account_id AND b.message_id = m.id "
                        "WHERE m.account_id = ? AND m.id = ?", (int(acc), mid)).fetchone()
    if not r:
        raise KeyError("Mail no longer in Penguin Mail, please search again")
    fname, faddr, to, subject, ms, msgid, text, html, snippet = r
    return eml(_addr(fname, faddr), _to(to), subject, ms / 1000, msgid, text or ("" if html else snippet), html)


def program():
    """Command that starts Penguin Mail, or None."""
    for c in ("penguin-mail", "penguin-mail.exe"):
        if shutil.which(c):
            return [shutil.which(c)]
    if shutil.which("flatpak") and (Path.home() / ".var/app/io.github.c9dev.penguin-mail").is_dir():
        return ["flatpak", "run", "io.github.c9dev.penguin-mail"]
    return None


def mailto(to, subject, body):
    q = urllib.parse.quote
    return f"mailto:{q(to, safe='@')}?subject={q(subject)}&body={q(body)}"


def compose(to, subject, body, files=()):
    """Opens a Penguin Mail compose window. Penguin Mail takes only a mailto: link, so files are ignored (ATTACHES); nothing is sent."""
    cmd = program()
    if not cmd:
        raise FileNotFoundError("Penguin Mail not found")
    subprocess.Popen([*cmd, mailto(to, subject, body)], stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL,
                     stderr=subprocess.DEVNULL, start_new_session=True)


def _self_test():
    import email
    import tempfile
    db = Path(tempfile.mkdtemp()) / "mailrs.db"
    con = sqlite3.connect(db)
    con.executescript("""
CREATE TABLE messages (account_id INTEGER, id TEXT, rfc822_msgid TEXT, from_name TEXT, from_addr TEXT, to_addrs TEXT,
  subject TEXT, date INTEGER, snippet TEXT);
CREATE TABLE bodies (account_id INTEGER, message_id TEXT, html TEXT, text TEXT);
CREATE TABLE mailboxes (key INTEGER PRIMARY KEY, account_id INTEGER, name TEXT, role TEXT, kind TEXT);
CREATE TABLE message_mailboxes (account_id INTEGER, message_id TEXT, mailbox INTEGER);
INSERT INTO mailboxes VALUES (1, 1, 'Inbox', 'inbox', 'system'), (2, 1, 'Trash', 'trash', 'system'),
  (3, 1, 'IMPORTANT', 'important', 'system'), (4, 1, 'Gelöschte Elemente/Jobs', NULL, 'folder');""")
    now = datetime.now(timezone.utc).timestamp() * 1000
    con.executemany("INSERT INTO messages VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?)", [
        ("a", "1@x", "Anna Écla", "anna@firma.ch", json.dumps([{"name": None, "email": "max@x.ch"}]), "Einladung", now, "snip"),
        ("b", None, None, "hr@other.ch", "[]", "Gelöscht", now - 1000, "weg"),
        ("c", "3@x", None, "old@x.ch", "[]", "Alt", now - (DAYS + 5) * 86400000, ""),
        ("d", "4@x", None, "x@y.ch", "[]", "Im Papierkorb-Unterordner", now, ""),
        ("e", "5@x", None, "hr@html.ch", "[]", "HTML", now - 2000, "snip")])
    con.execute("INSERT INTO bodies VALUES (1, 'a', NULL, 'Hallo Welt\nTermin am Montag'), (1, 'e', '<style>p{x}</style><p>M&uuml;ller</p>', '')")
    con.executemany("INSERT INTO message_mailboxes VALUES (1, ?, ?)", [("a", 3), ("a", 1), ("b", 2), ("d", 4), ("e", 1)])
    con.commit()
    con.close()
    m = index(db)
    assert [x["subject"] for x in m] == ["Einladung", "HTML"], m  # trash (also a subfolder without role) and older than DAYS are left out
    assert m[0]["folder"] == "Inbox" and m[0]["mid"] == "<1@x>" and m[0]["to"] == "max@x.ch" and "termin am montag" in m[0]["search"]
    assert "ecla" in m[0]["search"] and m[0]["token"] == "pm:1:a"
    assert m[1]["search"].split() == ["html", "hr@html.ch", "muller"] and m[1]["domains"] == ["html.ch"], m[1]
    e = email.message_from_bytes(raw("pm:1:a", db))
    assert "anna@firma.ch" in e["from"] and e["subject"] == "Einladung" and "Hallo Welt" in e.get_payload(decode=True).decode()
    assert mailto("a@b.ch", "Bewerbung & Co", "Zeile 1\nZeile 2") == "mailto:a@b.ch?subject=Bewerbung%20%26%20Co&body=Zeile%201%0AZeile%202"
    print("ok")


if __name__ == "__main__":
    sys.exit(_self_test())
