#!/usr/bin/env python3
"""All tests in one command: python3 tests/run.py [--ui] [--keep]

1. the self-test of every module (each prints "ok")
2. an API test against a real server on a free port, with a demo data folder built from example/ and a mock AI
   provider (a small script, no network, no costs)
3. the update test: the previous release (newest git tag before HEAD) is used, then updated to this version, once as a
   release zip and once as a git clone, by its own updater when it has one (else by this version's); its data and
   settings must still work
4. with --ui: a browser test (tests/ui_smoke.mjs, needs node and chromium)

Nothing touches your own data or settings: data folder and config folder are temporary (--keep leaves them).
"""
import base64
import io
import json
import os
import re
import shutil
import socket
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.parse
import urllib.request
import zipfile
from email.utils import formatdate
from pathlib import Path

APP = Path(__file__).resolve().parents[1]
# every process started by the tests gets its own config folder: never the real settings, keys or mail index
os.environ["APPLICATION_BOARD_CONFIG"] = tempfile.mkdtemp(prefix="application-board-test-config-")
os.environ.pop("BEWERBUNGS_BOARD_CONFIG", None)
MODULES = ["storage", "layout", "ai", "userprofile", "documents", "templates", "thunderbird", "penguinmail", "mailapps", "learnings", "pipeline", "finalizing", "sources", "jobsexpress", "jobsearch", "guide"]
FAILED = []

LETTER_DE = """# Infos zur Jobausschreibung
**Titel:** Junior Developer (80–100%)
**Firma:** Muster AG
**Kontakt:** Anna Beispiel, anna.beispiel@example.com
**Link:** [jobs.ch](https://www.jobs.ch/de/stellenangebote/detail/00000000-0000-0000-0000-000000000001/)

## Aufgaben
- Software entwickeln

# Requirements & Skills Mapping
**C#**
- Studienprojekte

# Bewerbungsschreiben

Vorname Nachname
Bern

Muster AG
Bern

Bern, 1. Januar 2026

Sehr geehrte Frau Beispiel

Ich bewerbe mich auf die Stelle als Junior Developer. alt

Ich freue mich auf ein Gespräch.

Freundliche Grüsse
Vorname Nachname
"""
LETTER_EN = LETTER_DE.replace("# Bewerbungsschreiben", "# Cover Letter").replace("Sehr geehrte Frau Beispiel", "Dear Ms Example") \
    .replace("Bern, 1. Januar 2026", "Bern, 1 January 2026").replace("**Titel:**", "**Title:**").replace("Muster AG", "Example Ltd")
RUN = """# Stellensuche 2026-01-02

**Quellen:** test

## A, passt direkt

### Junior Developer bei Muster AG, Bern `NEU`
- **Link:** https://www.jobs.ch/de/stellenangebote/detail/00000000-0000-0000-0000-000000000001/
- **Wertung:** 9/10
- **Dafuer:** <img src=x onerror="window.__xss=1">C#
- **Luecken:** keine wesentliche
"""
MOCK = r'''import sys, json, time
sys.stdout.reconfigure(encoding="utf-8")  # the board talks UTF-8 with every command, also on Windows
p = sys.stdin.buffer.read().decode("utf-8")
open(__file__ + ".log", "a", encoding="utf-8").write("=====\n" + p[:4000] + "\n")
if "SLOW" in p:
    time.sleep(30)
if "claim about the applicant" in p:
    print(json.dumps({"claims": ["Die Zahl 2031 steht nicht im Profil."]}))
elif "FEEDBACK ROUNDS" in p:
    print(json.dumps({"learnings": [{"file": "feedback_test.md", "name": "test", "title": "Test", "description": "d", "type": "feedback", "body": "Rule."}]}))
elif "final check" in p:
    print(json.dumps({"probleme": ["Betreff zu lang"]}))
elif "You rate a job posting" in p:
    print(json.dumps({"note": "B", "score": 6, "pros": "x", "gaps": "y", "pay": [60000, 70000]}))
elif "job interview" in p:
    print("### About\n- x")
elif "goes with the application" in p:
    print("SUBJECT: Bewerbung als Junior Developer\nGuten Tag Frau Beispiel\n\nAnbei meine Unterlagen.\n\nFreundliche Grüsse")
elif "setup guide" in p:
    print("Hallo! Wo suchst du?\n===ACTIONS===\n" + json.dumps([{"type": "details", "values": {"town": "Basel"}}, {"type": "search", "values": {"places": ["Bern"], "bogus": 1}}]) + "\n===END===")
elif "follow-up e-mail" in p:
    print("SUBJECT: Nachfrage\nGuten Tag\n\nWie ist der Stand?\n\nGruss")
elif "=== FILE " in p:
    letter = p.split("=== FILE ", 1)[1].split("===\n", 1)[1]
    print("===FILE===\n" + letter.replace(" alt\n", " neu, seit 2031 mit AWS\n" if "ERFINDE" in p else " neu\n") + "\n===END===\n===SUMMARY===\nalt durch neu ersetzt")
elif "Write a complete application file" in p:
    print("===FILE===\n# Infos zur Jobausschreibung\n**Titel:** Dev\n\n# Bewerbungsschreiben\n\nText\n===END===\n===SUMMARY===\nok")
else:
    print("===FILE===\n# Profil\n\nNeu\n===END===\n===SUMMARY===\nok")
'''


def check(name, ok, detail=""):
    print(("  ok   " if ok else "  FAIL ") + name + ("" if ok else f": {detail}"))
    if not ok:
        FAILED.append(name)


def self_tests():
    print("self-tests")
    for m in MODULES:
        r = subprocess.run([sys.executable, str(APP / f"{m}.py")], capture_output=True, text=True, cwd=APP,
                           env={**os.environ, "APPLICATION_BOARD_CONFIG": tempfile.mkdtemp()})
        check(m, r.returncode == 0 and r.stdout.strip().endswith("ok"), (r.stdout + r.stderr)[-400:])


UPDATE_TEST = r"""
import io, sys, tempfile, zipfile
from pathlib import Path
import server
def mk(files):
    b = io.BytesIO()
    with zipfile.ZipFile(b, "w") as z:
        for name, mode in files:
            i = zipfile.ZipInfo(name); i.external_attr = mode << 16; z.writestr(i, "new " + name)
    return b.getvalue()
d = Path(tempfile.mkdtemp())
(d / "server.py").write_text("old"); (d / "keep.txt").write_text("mine")
server.unpack_over(mk([("application-board/server.py", 0o644), ("application-board/application-board", 0o755), ("application-board/docs/a.md", 0o644)]), d)
assert (d / "server.py").read_text() == "new application-board/server.py" and (d / "docs/a.md").is_file() and (d / "keep.txt").read_text() == "mine"
assert sys.platform == "win32" or (d / "application-board").stat().st_mode & 0o111
for bad in (["application-board/../evil", 0o644], ["other/x", 0o644]):
    try:
        server.unpack_over(mk([tuple(bad)]), d); raise SystemExit("accepted " + bad[0])
    except ValueError:
        pass
assert not (d.parent / "evil").exists()
(d / "a.py").write_text("old a"); (d / "b.py").write_text("old b")  # the second copy fails (disk full, locked file): everything is as before
real, n = server.shutil.copyfile, []
def failing(a, b, **kw):
    n.append(b)
    if len(n) == 3:
        raise OSError("disk full")
    return real(a, b, **kw)
data = mk([("application-board/a.py", 0o644), ("application-board/new.py", 0o644), ("application-board/b.py", 0o644)])
server.shutil.copy2, copy2 = (lambda a, b: (b.write_bytes(a.read_bytes()), b)[1]), server.shutil.copy2
server.shutil.copyfile = failing
try:
    server.unpack_over(data, d); raise SystemExit("copying should have failed")
except OSError:
    pass
server.shutil.copyfile, server.shutil.copy2 = real, copy2
assert (d / "a.py").read_text() == "old a" and (d / "b.py").read_text() == "old b" and not (d / "new.py").exists()
print("ok")
"""


def update_tests():
    r = subprocess.run([sys.executable, "-c", UPDATE_TEST], capture_output=True, text=True, cwd=APP)
    check("update: release zip unpacked over the app folder, bad paths refused", r.returncode == 0 and r.stdout.strip().endswith("ok"), (r.stdout + r.stderr)[-400:])


JOB_TEST = r"""
import json, sys, tempfile, threading, time
from pathlib import Path
import ai, job_history, jobsearch, server
for link, want in json.loads(Path("tests/links.json").read_text("utf-8")):
    assert job_history.normalize(link) == want == job_history.normalize(want), (link, job_history.normalize(link))
root = tempfile.mkdtemp()
h = job_history.history_path(root)
h.parent.mkdir(parents=True)
h.write_text(json.dumps({"url": "https://acme.com/jobs/7"}) + "\n", "utf-8")  # as versions up to 0.8.2 wrote it
assert job_history.append(root, [{"url": "https://acme.com/jobs/7?utm_source=x", "note": "A"}, {"url": "https://acme.com/j?id=1", "note": "?"}], "2026-01-01") == 1
# a cancelled job leaves nothing behind for the next thread with its id
def fn():
    ai.cancel(threading.get_ident())
    ai.check_cancelled()
server.start_job("t", "", fn)
for _ in range(100):
    if server.job_state("t", "")["state"] != "running" and not ai._CANCELLED:
        break
    time.sleep(0.05)
assert server.job_state("t", "")["state"] == "cancelled" and not ai._CANCELLED, ai._CANCELLED
print("ok")
"""


def job_tests():
    r = subprocess.run([sys.executable, "-c", JOB_TEST], capture_output=True, text=True, cwd=APP)
    check("job search: links compared by job, a cancel ends with its job", r.returncode == 0 and r.stdout.strip().endswith("ok"), (r.stdout + r.stderr)[-400:])


def git(*args):
    return subprocess.run(["git", "-C", str(APP), *args], capture_output=True, text=True, encoding="utf-8").stdout


# Runs the board of an app folder with github_get replaced: the "newest release" is a local zip (sys.argv[2]), so the
# old version's own updater downloads, checks and unpacks it, then restarts the server, all without network.
OLD_UPDATER = r"""
import hashlib, json, os, sys
from pathlib import Path
sys.path.insert(0, os.getcwd())
import server
data = Path(sys.argv[2]).read_bytes()
files = {"zip": data, "sha": (hashlib.sha256(data).hexdigest() + "  application-board-vtest.zip\n").encode()}
def fake(url, timeout=60):
    if url.endswith("/releases/latest"):
        return json.dumps({"tag_name": "vtest", "assets": [{"name": "application-board-vtest.zip", "browser_download_url": "zip"},
                                                            {"name": "application-board-vtest.zip.sha256", "browser_download_url": "sha"}]}).encode()
    return files[url]
assert hasattr(server, "github_get"), "the old version downloads differently: adapt OLD_UPDATER"
server.github_get = fake
server.repo_slug = lambda *a: "test/application-board"
if sys.platform == "win32":  # shortcut: no exec on Windows (the PID changes and the test could not stop it), the test restarts instead
    server.restart = lambda: os._exit(0)
del sys.argv[2]
server.main()
"""


def upgrade_tests(tmp):
    """The previous release, used for a while, then updated to this version, once as a release zip and once as a git
    clone: its data and settings must still work and the new version must run. When the previous release has an
    updater, its own updater does the update (through /api/update/install, restart included); before that (v0.8.0)
    this version's code stands in."""
    print("Update from the previous release")
    tag = (git("tag", "--list", "v*", "--sort=-v:refname", "--no-contains", "HEAD").split() or [""])[0]
    if not tag:  # CI checks out with all tags (fetch-depth: 0), so there this is a failure, not a skip
        check("previous release found (git tags)", not os.environ.get("CI"), "no tag: fetch the tags")
        print("  skip (no git tags)")
        return
    tracked = [f for f in git("ls-files", "-z").split("\0") if f and (APP / f).is_file()]  # this version, uncommitted changes included
    zbuf = io.BytesIO()
    with zipfile.ZipFile(zbuf, "w") as z:
        for f in tracked:
            info = zipfile.ZipInfo("application-board/" + f)
            info.external_attr = ((APP / f).stat().st_mode & 0o777) << 16
            z.writestr(info, (APP / f).read_bytes())
    for mode in ("zip", "git"):
        upgrade_one(tmp / f"upgrade-{mode}", tag, mode, zbuf.getvalue(), tracked)


def upgrade_one(tmp, tag, mode, release_zip, tracked):
    tmp.mkdir()
    app = tmp / "application-board"
    old = zipfile.ZipFile(io.BytesIO(subprocess.run(["git", "-C", str(APP), "archive", "--format=zip", tag], capture_output=True).stdout))
    if mode == "zip":
        old.extractall(app)
    else:  # a clone of an "origin" whose next commit is this version, so git pull --ff-only brings it
        g = ["git", "-c", "user.name=t", "-c", "user.email=t@example.com", "-c", "core.autocrlf=false"]
        origin = tmp / "origin"
        old.extractall(origin)
        subprocess.run(g + ["init", "-q", str(origin)], check=True)
        subprocess.run(g + ["-C", str(origin), "add", "-A"], check=True)
        subprocess.run(g + ["-C", str(origin), "commit", "-qm", tag], check=True)
        subprocess.run(g + ["clone", "-q", str(origin), str(app)], check=True)
        subprocess.run(g + ["-C", str(origin), "rm", "-rq", "."], check=True)
        for f in tracked:
            (origin / f).parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(APP / f, origin / f)
        subprocess.run(g + ["-C", str(origin), "add", "-A"], check=True)
        subprocess.run(g + ["-C", str(origin), "commit", "-qm", "new"], check=True)
    (tmp / "release.zip").write_bytes(release_zip)
    data = demo_folder(tmp)
    cfg = tmp / "config"
    cfg.mkdir()
    (cfg / "settings.json").write_text(json.dumps({"root": str(data), "lang": "de"}), "utf-8")
    env = {**os.environ, "APPLICATION_BOARD_CONFIG": str(cfg), "HOME": str(tmp / "home")}
    de = "applications/Muster AG/letter_Muster.md"
    version = re.search(r'^VERSION = "(.+)"', (APP / "server.py").read_text("utf-8"), re.M).group(1)
    has_updater = "def install_update" in (app / "server.py").read_text("utf-8")
    name = f"{mode}, {tag}'s own updater" if has_updater else f"{mode}, this version's updater ({tag} has none)"
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        port = s.getsockname()[1]
    a = Api(port)

    def start(cmd, log):
        proc = subprocess.Popen(cmd, cwd=app, env=env, stdout=open(tmp / log, "a"), stderr=subprocess.STDOUT)
        wait_up()
        return proc

    def wait_up(want=None):
        for _ in range(120):
            try:
                st = a.call("/api/settings")
                if want is None or st.get("version") == want:
                    return st
            except (OSError, ValueError):
                pass
            time.sleep(0.25)
        return {}

    def stop(proc):
        proc.terminate()
        try:
            proc.wait(5)
        except subprocess.TimeoutExpired:
            proc.kill()

    cmd = [sys.executable, "-c", OLD_UPDATER, str(port), str(tmp / "release.zip")] if has_updater else [sys.executable, str(app / "server.py"), str(port)]
    proc = start(cmd, "old.log")
    try:  # use the old version: send a letter, log a mail, change settings
        a.call("/api/letter", {"path": de, "feedback": "kürzer"})
        a.call("/api/letter", {"path": de, "status": "sent"})
        a.call("/api/letter", {"path": de, "phase": "replied"})
        log = a.call("/api/log?path=" + urllib.parse.quote(de))
        log["events"].append({"date": "2026-01-05", "time": "09:30", "type": "mail_in", "title": "Einladung", "text": "From: a@muster.example\n\nHallo"})
        a.call("/api/log", {"path": de, "mtime": log["mtime"], "events": log["events"], "preparation": "Fragen", "notes": ""})
        a.call("/api/settings", {"theme": "dark"})
        before = {i["path"]: i for i in a.call("/api/letters")}
        check(f"{name}: old version used (letter sent, mail logged)", before.get(de, {}).get("status") == "sent", before.get(de))
        if has_updater:  # the real flow: the old server installs and restarts itself into the new version
            r = a.call("/api/update/install", {})
            if sys.platform == "win32":
                proc.wait(15)
                proc = start([sys.executable, str(app / "server.py"), str(port)], "new.log")
            ok = "_status" not in r and wait_up(version).get("version") == version
            check(f"{name}: installed and restarted into {version}", ok, (r, (tmp / "old.log").read_text("utf-8", "replace")[-600:]))
            if not ok:
                stop(proc)
                return
    finally:
        if not has_updater:
            stop(proc)
    try:
        if not has_updater:
            if mode == "zip":
                code = "import sys; from pathlib import Path; import server; server.unpack_over(sys.stdin.buffer.read(), Path(sys.argv[1]))"
            else:
                code = "import sys; from pathlib import Path; import server; server.install_update(Path(sys.argv[1]))"
            r = subprocess.run([sys.executable, "-c", code, str(app)], input=release_zip, capture_output=True, cwd=APP)
            check(f"{name}: installed", r.returncode == 0, r.stderr[-400:])
            proc = start([sys.executable, str(app / "server.py"), str(port)], "new.log")
        letters = {i["path"]: i for i in a.call("/api/letters")}
        check(f"{name}: letters, status and feedback kept", letters.get(de, {}).get("status") == "sent"
              and letters[de].get("feedback") == "kürzer" and len(letters) == len(before), letters.get(de))
        pipe = {i["path"]: i for i in a.call("/api/pipeline")}
        log = a.call("/api/log?path=" + urllib.parse.quote(de))
        check(f"{name}: pipeline phase and logged mail kept", pipe.get(de, {}).get("phase") == "replied"
              and any(e["title"] == "Einladung" for e in log.get("events", [])) and log.get("preparation") == "Fragen", (pipe.get(de), log))
        st = a.call("/api/settings")
        check(f"{name}: settings kept, new version running", st.get("theme") == "dark" and Path(st.get("root", "")) == data
              and st.get("version") == version, st)
        urls = ["/", "/api/setup", "/api/search/runs", "/api/search/config", "/api/update"] + ["/" + f for f in git("ls-files", "*.js", "*.css").split() if "/" not in f]
        bad = [u for u in urls if a.call(u, raw=True)[0] != 200]
        check(f"{name}: pages and endpoints answer", not bad, bad)
        res = a.call("/api/letter", {"path": de, "phase": "interview"})
        check(f"{name}: changes still saved", "_status" not in res and [i["phase"] for i in a.call("/api/pipeline") if i["path"] == de] == ["interview"], res)
        if mode == "git":
            check(f"{name}: clone at the new commit", git_in(app, "log", "-1", "--format=%s").strip() == "new", git_in(app, "status"))
    finally:
        stop(proc)
    logs = "".join((tmp / f).read_text("utf-8", "replace") for f in ("old.log", "new.log") if (tmp / f).exists())
    check(f"{name}: no errors in the server log", "Traceback" not in logs, logs[-600:])


def git_in(d, *args):
    return subprocess.run(["git", "-C", str(d), *args], capture_output=True, text=True, encoding="utf-8").stdout


def evolution_test(a, tmp):
    """Reading from and writing with a fake Evolution, and a mail site that takes no attachments."""
    evo = tmp / "bin" / "evolution"
    shutil.copy(tmp / "bin" / "thunderbird", evo)
    box = tmp / "home" / ".cache/evolution/mail/acc/folders/INBOX/cur/3d"
    box.mkdir(parents=True)
    (box / "7").write_bytes(f"From: Eva <eva@evofirma.ch>\r\nSubject: Einladung Evo\r\nDate: {formatdate()}\r\nMessage-ID: <evo@x>\r\n\r\nBis bald\r\n".encode())
    st = a.call("/api/settings", {"mail_app": "evolution"})
    check("Evolution found, others listed", st["mailapp"] == "Evolution" and st["mailattach"] and ["evolution", "Evolution", True] in st["mailapps"] and len(st["mailapps"]) == 9, st.get("mailapps"))
    hits = a.call("/api/thunderbird?q=evofirma")["hits"]
    check("Evolution mail found", [h["subject"] for h in hits] == ["Einladung Evo"], hits)
    ev = a.call("/api/eml", {"token": hits[0]["token"]}) if hits else {}
    check("Evolution mail read", ev.get("title") == "Einladung Evo" and "Bis bald" in ev.get("text", ""), ev)
    check("a path is not a mail token", a.call("/api/eml", {"token": "ev:/etc/hostname"}).get("_status", 200) >= 400)
    (tmp / "tb.json").unlink(missing_ok=True)
    rel = a.call("/api/letters")[0]["path"]
    a.call("/api/compose", {"path": rel, "to": "hr@example.com", "subject": "A & B", "body": "Hello"})
    for _ in range(40):
        if (tmp / "tb.json").is_file() and (tmp / "tb.json").read_text():
            break
        time.sleep(0.1)
    check("mail opens in Evolution", (tmp / "tb.json").is_file() and json.loads((tmp / "tb.json").read_text()) == ["mailto:hr@example.com?subject=A%20%26%20B&body=Hello"])
    (tmp / "tb.json").unlink(missing_ok=True)
    gm = a.call("/api/settings", {"mail_app": "gmail"})
    check("Gmail opens drafts without attachments and reads the local programs", (gm["mailapp"], gm["mailopen"], gm["mailattach"]) == ("Gmail", True, False)
          and a.call("/api/thunderbird?q=evofirma")["total"] == 1, gm["mailapp"])
    evo.unlink()
    a.call("/api/settings", {"mail_app": "thunderbird"})


def mail_tests(a, data, tmp):
    """Mails and logs of sent applications: "no reply" after a long silence, logs edited by hand, .eml files."""
    from concurrent.futures import ThreadPoolExecutor
    from datetime import date, timedelta
    day = lambda n: (date.today() - timedelta(days=n)).isoformat()
    names = {c: f"applications/{c} AG/letter_{c}.md" for c in ("Nordlicht", "Stille", "Handarbeit")}
    logs = {c: data / p.replace("letter_", "log_") for c, p in names.items()}
    for c, rel in names.items():
        (data / rel).parent.mkdir()
        (data / rel).write_text(LETTER_DE.replace("Muster AG", c + " AG").replace("anna.beispiel@example.com", ""), "utf-8")
        a.call("/api/letters")
        a.call("/api/letter", {"path": rel, "status": "sent"})
        logs[c].write_text(f"# Verlauf: {c}\n\n## Ereignisse\n\n### {day(35)} · Status · Abgeschickt\n", "utf-8")
    logs["Handarbeit"].write_text(f"# Verlauf: x\n\n## Ereignisse\n\nvon Hand\n\n### {day(35)} 9:30 · Anruf · Anna\nText\n", "utf-8")
    state = data / "applications" / "_review" / "state.json"

    def silent():  # sent 35 days ago
        s = json.loads(state.read_text("utf-8"))
        for rel in names.values():
            s[rel].update(since=day(35), phase="sent")
        state.write_text(json.dumps(s), "utf-8")
    silent()
    prof = tmp / "home" / ("Library/Thunderbird" if sys.platform == "darwin" else ".thunderbird")
    (prof / "p/ImapMail/x").mkdir(parents=True)
    (prof / "profiles.ini").write_text("[Profile0]\nPath=p\nIsRelative=1\nDefault=1\n")
    (prof / "p/ImapMail/x/jobs.ch").write_text(f"From - Thu Nov 12 10:00:00 2026\nFrom: hr@firma.example\nSubject: Einladung zum Interview\nDate: {formatdate(time.time() - 10 * 86400)}\n"
                                               "Message-ID: <n@x>\n\nNordlicht AG\n\n", "utf-8")
    code = "import json, sys; from pathlib import Path; import server; server.set_root(sys.argv[1]); server.thunderbird_mails = lambda: None; print(json.dumps(server.pipeline_list()))"
    r = subprocess.run([sys.executable, "-c", code, str(data)], cwd=APP, capture_output=True, text=True, env={**os.environ, "APPLICATION_BOARD_CONFIG": tempfile.mkdtemp(dir=tmp)})
    check("no \"no reply\" while the mails are still being read", r.returncode == 0 and {i["phase"] for i in json.loads(r.stdout) if i["path"] in names.values()} == {"sent"}
          and "30+" not in logs["Stille"].read_text("utf-8"), (r.stdout, r.stderr[-600:]))
    with ThreadPoolExecutor(8) as pool:
        lists = list(pool.map(lambda _: a.call("/api/pipeline"), range(8)))
    check("pipeline loads with a log edited by hand", all(isinstance(x, list) for x in lists), lists[0])
    pipe = {i["path"]: i for i in lists[0]} if isinstance(lists[0], list) else {}
    new = pipe.get(names["Nordlicht"], {})
    check("a new mail prevents \"no reply\"", new.get("phase") == "sent" and [m["phase"] for m in new["mails"]] == ["interview"] and "30+" not in logs["Nordlicht"].read_text("utf-8"), new)
    check("\"no reply\" is logged once, also with parallel requests", pipe.get(names["Stille"], {}).get("phase") == "no_reply"
          and [logs[c].read_text("utf-8").count("(30+)") for c in ("Stille", "Handarbeit")] == [1, 1], logs["Stille"].read_text("utf-8"))
    log = a.call("/api/log?path=" + urllib.parse.quote(names["Handarbeit"]))
    saved = a.call("/api/log", {"path": names["Handarbeit"], **{k: log[k] for k in ("mtime", "events", "preparation", "notes")}})
    text = logs["Handarbeit"].read_text("utf-8")
    check("a log edited by hand keeps its text when it is saved", "mtime" in saved and f"### {day(35)} 09:30 · Notiz · Anruf: Anna\nText" in text and "von Hand" in text, (saved, text))
    raw = "From: HR <hr@firma.example>\r\nSubject: Bewerbung\r\nContent-Type: text/plain; charset=iso-8859-1\r\nContent-Transfer-Encoding: 8bit\r\n\r\nGrüsse aus Zürich. Leider nein.\r\n".encode("latin-1")
    ev = a.call("/api/eml", {"data": base64.b64encode(raw).decode()})
    check("mail file read as bytes, with the phase it suggests", ev.get("text", "").endswith("\n\nGrüsse aus Zürich. Leider nein.") and ev.get("phase") == "rejected", ev)
    shutil.rmtree(prof)
    for rel in names.values():
        shutil.rmtree((data / rel).parent)


def demo_folder(tmp):
    data = tmp / "data"
    shutil.copytree(APP / "example" / "de", data)
    for folder, text in (("Muster AG", LETTER_DE), ("Example Ltd", LETTER_EN)):
        (data / "applications" / folder).mkdir(parents=True, exist_ok=True)
        (data / "applications" / folder / f"letter_{folder.split()[0]}.md").write_text(text, "utf-8")
    (data / "applications" / "_jobsearch").mkdir()
    (data / "applications" / "_jobsearch" / "jobsearch_2026-01-02.md").write_text(RUN, "utf-8")
    (data / "profile" / "documents" / "other").mkdir(parents=True)
    (data / "profile" / "documents" / "other" / "evil.html").write_text("<script>alert(1)</script>", "utf-8")
    prof = json.loads((data / "application-board.json").read_text("utf-8"))
    prof.update(name="Vorname Nachname", email="vorname@example.com", rule_check={"words_min": 300, "words_max": 350, "chars": ["ß"]})
    (data / "application-board.json").write_text(json.dumps(prof, ensure_ascii=False, indent=2), "utf-8")
    return data


class Api:
    def __init__(self, port):
        self.base = f"http://127.0.0.1:{port}"

    def call(self, path, body=None, headers=None, raw=False):
        req = urllib.request.Request(self.base + path, data=None if body is None else json.dumps(body).encode(),
                                     headers={"X-Bewerben": "1", "Content-Type": "application/json", **(headers or {})})
        try:
            with urllib.request.urlopen(req, timeout=60) as r:
                data = r.read()
                return (r.status, dict(r.headers), data) if raw else json.loads(data)
        except urllib.error.HTTPError as e:
            data = e.read()
            if raw:
                return e.code, dict(e.headers), data
            return {"_status": e.code, **json.loads(data or b"{}")}

    def wait(self, kind, key, limit=60):
        for _ in range(limit * 4):
            j = self.call(f"/api/job?kind={kind}&key=" + urllib.parse.quote(key))
            if j["state"] != "running":
                return j
            time.sleep(0.25)
        return j


def api_tests(tmp):
    print("API")
    data, cfg = demo_folder(tmp), tmp / "config"
    cfg.mkdir()
    (tmp / "mock.py").write_text(MOCK, "utf-8")
    prov = {"id": "mock", "name": "Mock", "type": "cli", "cmd": f'"{sys.executable}" "{tmp / "mock.py"}"'}
    (cfg / "settings.json").write_text(json.dumps({"root": str(data), "lang": "de", "providers": [prov],
                                                    "tasks": {t: "mock" for t in ("feedback", "rate", "draft", "prepare", "followup", "learnings", "profile", "check")}}))
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        port = s.getsockname()[1]
    (tmp / "bin").mkdir()  # a fake thunderbird that only writes down its arguments
    fake = tmp / "bin" / "thunderbird"
    fake.write_text(f"#!{sys.executable}\nimport sys, json\nopen({str(tmp / 'tb.json')!r}, 'w').write(json.dumps(sys.argv[1:]))\n")
    fake.chmod(0o755)
    opener = tmp / "bin" / ("open" if sys.platform == "darwin" else "xdg-open")  # and a fake file manager
    opener.write_text(f"#!{sys.executable}\nimport sys\nopen({str(tmp / 'opened.txt')!r}, 'w').write(sys.argv[1])\n")
    opener.chmod(0o755)
    env = {**os.environ, "APPLICATION_BOARD_CONFIG": str(cfg), "HOME": str(tmp / "home"),  # HOME: no real Claude memory, no Thunderbird
           "PATH": f"{tmp / 'bin'}{os.pathsep}{os.environ.get('PATH', '')}"}
    env = {k: v for k, v in env.items() if k not in ("XDG_CACHE_HOME", "XDG_DATA_HOME")}
    (tmp / "home").mkdir()
    server = subprocess.Popen([sys.executable, str(APP / "server.py"), str(port)], env=env, stdout=open(tmp / "server.log", "w"), stderr=subprocess.STDOUT)
    a = Api(port)
    try:
        for _ in range(40):
            try:
                a.call("/api/settings")
                break
            except OSError:
                time.sleep(0.25)
        run_api(a, data, tmp)
        quit_test(server, port, env)
    finally:
        server.terminate()
        server.wait(5)
    return port, data, cfg, env


def quit_test(server, port, env):
    """--quit stops the running board."""
    r = subprocess.run([sys.executable, str(APP / "server.py"), str(port), "--quit"], env=env, capture_output=True, text=True, timeout=20)
    try:
        code = server.wait(5)
    except subprocess.TimeoutExpired:
        code = "still running"
    check("--quit stops the board", r.returncode == 0 and code == 0, (r, code))
    cmd = [sys.executable, str(APP / "server.py"), str(port)]
    r = subprocess.run([*cmd, "--background"], env=env, stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=30)
    try:
        up = "version" in Api(port).call("/api/settings")
    except OSError:
        up = False
    again = subprocess.run([*cmd, "--background"], env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=30).returncode
    log = Path(env["APPLICATION_BOARD_CONFIG"]) / "board.log"
    check("--background starts the board and returns", r.returncode == 0 and up and again == 0 and f":{port}" in log.read_text("utf-8"), (r, up, again))
    old = Api(port).call("/api/settings")["started"]
    asked, new = Api(port).call("/api/restart", {}), old
    for _ in range(80):
        try:
            new = Api(port).call("/api/settings")["started"]
        except OSError:  # restarting right now
            pass
        if new != old:
            break
        time.sleep(0.1)
    check("restart starts the board again", asked.get("started") == old and new > old, (asked, old, new))
    check("--quit stops the board in the background", subprocess.run([*cmd, "--quit"], env=env, capture_output=True, timeout=20).returncode == 0)


def run_api(a, data, tmp):
    de, en = "applications/Muster AG/letter_Muster.md", "applications/Example Ltd/letter_Example.md"
    letters = {i["path"]: i for i in a.call("/api/letters")}
    check("letters listed with language and score", letters.get(de, {}).get("lang") == "de" and letters.get(en, {}).get("lang") == "en"
          and letters[de].get("score") == 9, letters)
    # security
    status, headers, _ = a.call("/", raw=True)
    check("CSP and nosniff on the page", "script-src 'self'" in headers.get("Content-Security-Policy", "") and headers.get("X-Content-Type-Options") == "nosniff", headers)
    status, headers, _ = a.call("/doc?path=" + urllib.parse.quote("profile/documents/other/evil.html"), raw=True)
    check("uploaded HTML is a download, not a page", status == 200 and headers.get("Content-Disposition", "").startswith("attachment"), headers)
    check("no path traversal out of vendor/", a.call("/vendor/../server.py", raw=True)[0] == 404)
    check("POST without header refused", a.call("/api/letter", {"path": de}, headers={"X-Bewerben": "0"}).get("_status") == 403)
    check("foreign host refused", a.call("/api/letters", headers={"Host": "evil.example:80"}).get("_status") == 403)
    check("unknown field gives 400, not a dropped connection", a.call("/api/letter", {}).get("_status") == 400)
    # feedback round, versions, undo
    a.call("/api/letter", {"path": de, "feedback": "alt ersetzen"})
    a.call("/api/apply", {"path": de})
    j = a.wait("feedback", de)
    check("feedback applied", j["state"] == "done" and j.get("changed") and " neu" in (data / de).read_text("utf-8"), j)
    v = a.call("/api/versions?path=" + urllib.parse.quote(de))
    check("version kept before the round", len(v) == 1 and " alt" in a.call(f"/api/version?path={urllib.parse.quote(de)}&name={urllib.parse.quote(v[0]['name'])}")["content"], v)
    letter = a.call("/api/letter?path=" + urllib.parse.quote(de))
    r = a.call("/api/letter", {"path": de, "content": j["before"], "mtime": letter["mtime"], "undo": True})
    rounds = a.call("/api/rounds?path=" + urllib.parse.quote(de))["rounds"]
    check("undo noted in the history", "mtime" in r and rounds[-1].get("kind") == "undo", rounds)
    stale = a.call("/api/letter", {"path": de, "content": "x", "mtime": "1"})
    check("stale save is a conflict", stale.get("_status") == 409, stale)
    # cancel
    a.call("/api/letter", {"path": en, "feedback": "SLOW"})
    a.call("/api/apply", {"path": en})
    time.sleep(1)
    a.call("/api/cancel", {"kind": "feedback", "key": en})
    j = a.wait("feedback", en, 10)
    check("running job cancelled", j["state"] == "cancelled" and "Dear Ms Example" in (data / en).read_text("utf-8"), j)
    # fact check: invented numbers and names are reported
    a.call("/api/letter", {"path": en, "feedback": "ERFINDE etwas"})
    a.call("/api/apply", {"path": en})
    j = a.wait("feedback", en)
    check("invented facts reported", j["state"] == "done" and {"2031", "AWS"} <= set(j.get("facts", [])) and "AWS" in j.get("text", ""), j)
    letter = a.call("/api/letter?path=" + urllib.parse.quote(en))
    a.call("/api/letter", {"path": en, "content": j["before"], "mtime": letter["mtime"], "feedback": "ERFINDE nochmals"})
    a.call("/api/settings", {"tasks": {"facts": "mock"}})
    a.call("/api/apply", {"path": en})
    j = a.wait("feedback", en)
    a.call("/api/settings", {"tasks": {"facts": ""}})
    check("AI fact check when chosen", j["state"] == "done" and "KI-Fakten-Check: Die Zahl 2031" in j.get("text", ""), j)
    usage = a.call("/api/usage")
    check("usage recorded per task", any(u["task"] == "feedback" and u["n"] >= 2 for u in usage) and any(u["task"] == "facts" for u in usage), usage)
    # rule check comes from the profile
    check("rule check from the profile", a.call("/api/settings")["rulecheck"]["words_min"] == 300)
    # status, pipeline, follow-up
    a.call("/api/letter", {"path": de, "status": "sent"})
    a.call("/api/letter", {"path": de, "phase": "interview"})
    log = a.call("/api/log?path=" + urllib.parse.quote(de))
    check("status events in the log", [e["title"] for e in log["events"]] == ["Gespräch", "Abgeschickt"], log["events"])
    pipe = a.call("/api/pipeline")
    check("pipeline lists the sent letter", [p["path"] for p in pipe] == [de] and pipe[0]["mails"] == [], pipe)
    a.call("/api/followup", {"path": de})
    f = a.wait("followup", de)
    check("follow-up drafted with contact", f["state"] == "done" and f.get("to") == "anna.beispiel@example.com" and f.get("subject") == "Nachfrage", f)
    log["events"].insert(0, {"date": "2099-01-05", "time": "09:30", "type": "appointment", "title": "Gespräch", "text": ""})
    a.call("/api/log", {"path": de, "mtime": log["mtime"], **{k: log[k] for k in ("events", "preparation", "notes")}})
    status, headers, cal = a.call("/calendar.ics", raw=True)
    check("calendar to subscribe", status == 200 and headers.get("Content-Type", "").startswith("text/calendar") and b"DTSTART:20990105T093000" in cal
          and "Bewerbung: Muster AG\\, Gespräch".encode() in cal, cal[:400])
    a.call("/api/appmail", {"path": de})
    am = a.wait("appmail", de)
    check("application mail drafted", am["state"] == "done" and am.get("to") == "anna.beispiel@example.com" and am.get("subject") == "Bewerbung als Junior Developer", am)
    check("compose refuses a bad recipient", a.call("/api/compose", {"path": de, "to": "x@y.ch,evil@z.ch"}).get("_status") == 400)
    a.call("/api/prepare", {"path": de})
    check("interview preparation", a.wait("prepare", de)["state"] == "done" and "### About" in a.call("/api/log?path=" + urllib.parse.quote(de))["preparation"])
    a.call("/api/letter", {"path": de, "status": "archived"})
    check("archive keeps the letter, leaves the pipeline", a.call("/api/pipeline") == [] and any(i["status"] == "archived" for i in a.call("/api/letters")))
    # learnings, draft from text, job search parse
    a.call("/api/learnings", {"all": True})
    lj = a.wait("learnings", "")
    check("learnings summarized", lj["state"] == "done" and lj["suggestions"][0]["file"] == "feedback_test.md", lj)
    d = a.call("/api/search/draft", {"job": {"text": "Wir suchen eine Person für C#.", "company": "Neu GmbH", "title": "Dev", "tone": "concise"}})
    dj = a.wait("draft", d.get("key", ""))
    check("application drafted from pasted text", dj["state"] == "done" and (data / dj.get("path", "x")).is_file() and "posting" not in dj, dj)
    d = a.call("/api/search/draft", {"job": {"text": "Wir suchen eine Person für Unity und C#.", "company": "Ohne KI AG", "title": "Unity Dev"}, "plain": True})
    dj = a.wait("draft", d.get("key", ""))
    body = (data / dj.get("path", "x")).read_text("utf-8") if dj["state"] == "done" else ""
    check("application without AI: letter frame with the posting", "# Bewerbungsschreiben" in body and "> Wir suchen eine Person für Unity und C#." in body
          and "**Bewerbung als Unity Dev**" in body and "Ohne KI AG" not in (tmp / "mock.py.log").read_text("utf-8"), dj)
    check("tone goes into the draft prompt", "Tone of the letter: short and direct" in (tmp / "mock.py.log").read_text("utf-8"))
    a.call("/api/guide", {"messages": [{"role": "user", "text": "Ich suche Unity-Stellen."}]})
    g = a.wait("guide", "")
    check("AI guide answers with checked proposals and writes nothing", g["state"] == "done" and g["text"] == "Hallo! Wo suchst du?"
          and [x["type"] for x in g["actions"]] == ["details", "search"] and g["actions"][1]["values"] == {"places": ["Bern"]}
          and a.call("/api/profile")["profile"]["town"] != "Basel", g)
    check("update check off by default", a.call("/api/update") == {"enabled": False})
    status, headers, z = a.call("/api/export", raw=True)
    import io
    import zipfile
    names = zipfile.ZipFile(io.BytesIO(z)).namelist() if status == 200 else []
    check("data folder exported as zip", any(n.endswith("letter_Muster.md") for n in names) and not any("/.git/" in n for n in names), names[:5])
    mcp_tests(data)
    run = a.call("/api/search/run?name=jobsearch_2026-01-02")
    check("job search run parsed", run["jobs"][0]["score"] == 9 and run["jobs"][0]["company"] == "Muster AG", run)
    jobs = a.call("/api/search/jobs")
    check("jobs of all runs for the global search", any(j["company"] == "Muster AG" and j["run"] == "jobsearch_2026-01-02" for j in jobs), jobs)
    check("model list: Claude Code aliases, bad base URL refused", a.call("/api/providers/models", {"type": "claude-code"}).get("models") == ["opus", "sonnet", "haiku"]
          and a.call("/api/providers/models", {"type": "anthropic", "base_url": "file:///etc"}).get("_status") == 400)
    check("model list: unreachable provider gives an error, not a failure", a.call("/api/providers/models", {"type": "openai-compatible", "base_url": "http://127.0.0.1:9/v1"}).get("error"))
    st = a.call("/api/settings")
    check("existing user keeps Vim and the advanced options", st["vim"] and st["advanced"], (st["vim"], st["advanced"]))
    new = subprocess.run([sys.executable, "-c", "import server; s = server.load_settings(); print(s['vim'], s['advanced'])"], cwd=APP, capture_output=True, text=True,
                         env={**os.environ, "APPLICATION_BOARD_CONFIG": tempfile.mkdtemp(dir=tmp)})
    check("new user starts without Vim and advanced options", new.stdout.split() == ["False", "False"], new)
    check("folder outside the applications is not opened", a.call("/api/folder", {"path": "../x/letter_x.md"}).get("_status") == 400)
    if os.name != "nt":
        penguin = tmp / "bin" / "penguin-mail"
        shutil.copy(tmp / "bin" / "thunderbird", penguin)
        only_penguin = a.call("/api/settings")["mailapp"]
        prof = tmp / "home" / ("Library/Thunderbird" if sys.platform == "darwin" else ".thunderbird")
        (prof / "p").mkdir(parents=True)
        (prof / "profiles.ini").write_text("[Profile0]\nPath=p\nIsRelative=1\nDefault=1\n")
        both = a.call("/api/settings")["mailapp"]
        shutil.rmtree(prof)
        penguin.unlink()
        check("automatic mail app: Thunderbird once it is set up, else Penguin Mail", (only_penguin, both) == ("Penguin Mail", "Thunderbird"), (only_penguin, both))
        a.call("/api/folder", {"path": en})
        for _ in range(40):
            if (tmp / "opened.txt").is_file() and (tmp / "opened.txt").read_text():
                break
            time.sleep(0.1)
        check("company folder opened", (tmp / "opened.txt").is_file() and Path((tmp / "opened.txt").read_text()) == (data / en).parent.resolve())
    check("mail app chosen, unknown one refused", a.call("/api/settings", {"mail_app": "thunderbird"})["mail_app"] == "thunderbird"
          and a.call("/api/settings", {"mail_app": "nonsense"}).get("_status") == 400)
    if os.name != "nt":
        evolution_test(a, tmp)
        mail_tests(a, data, tmp)
    gone = a.base + "/no-such-posting"  # the board itself answers 404: a posting that is gone
    (data / "applications" / "_jobsearch" / "jobsearch_2026-01-03.md").write_text(f"# Stellensuche\n\n## A, passt direkt\n\n### Dev bei Weg AG, Ort\n- **Link:** {gone}\n- **Wertung:** 9/10\n", "utf-8")
    a.call("/api/search/check", {"name": "jobsearch_2026-01-03"})
    cj = a.wait("jobcheck", "jobsearch_2026-01-03")
    run = a.call("/api/search/run?name=jobsearch_2026-01-03")
    (data / "applications" / "Weg AG").mkdir()
    (data / "applications" / "Weg AG" / "letter_Weg.md").write_text(f"**Titel:** Dev\n**Link:** [Anzeige]({gone})\n\n# Bewerbungsschreiben\n\nText\n", "utf-8")
    pc = a.call("/api/posting/check", {"path": "applications/Weg AG/letter_Weg.md"})
    check("posting of one application checked", pc.get("status") == "gone" and pc.get("reason") == "HTTP 404", pc)
    check("posting that is gone is marked", cj.get("gone") == 1 and run["jobs"][0]["check"]["status"] == "gone", (cj, run["jobs"]))
    source_tests(a)
    # moved folder keeps its state
    (data / "applications" / "Muster AG").rename(data / "applications" / "Muster AG neu")
    moved = {i["path"]: i for i in a.call("/api/letters")}.get("applications/Muster AG neu/letter_Muster.md", {})
    check("renamed folder keeps status", moved.get("status") == "archived", moved)
    check("history follows the rename", len(a.call("/api/rounds?path=" + urllib.parse.quote("applications/Muster AG neu/letter_Muster.md"))["rounds"]) >= 2)
    # finalize, only with LibreOffice
    sys.path.insert(0, str(APP))
    import storage
    if storage.tool("soffice"):
        g = a.call("/api/templates/generate", {"kind": "cover_letter", "layout": "classic"})
        a.call("/api/profile", {"templates": {"cover_letter": g["rel"], "cv": ""}})
        a.call("/api/finalize", {"path": en})
        fj = a.wait("finalize", en, 120)
        check("finalized as docx and pdf", fj["state"] == "done" and (data / fj["files"]["cl_pdf"]).is_file(), fj)
        if os.name != "nt":
            r = a.call("/api/compose", {"path": en, "to": "hr@example.com", "subject": "Application", "body": "Hello", "attach": True})
            for _ in range(40):
                if (tmp / "tb.json").is_file():
                    break
                time.sleep(0.1)
            arg = json.loads((tmp / "tb.json").read_text())
            check("mail opens in Thunderbird with the PDFs", r["attached"] and arg[0] == "-compose" and "to='hr@example.com'" in arg[1]
                  and Path(fj["files"]["cl_pdf"]).name.replace(" ", "%20") in arg[1], (r, arg))
        finalize_tests(a, data, en, g["rel"], fj)
    else:
        print("  skip finalize (LibreOffice not found)")


def finalize_tests(a, data, en, template, fj):
    """After the first finalizing: content of the PDF, status, and that Word files edited by the user survive."""
    import storage
    from datetime import date
    items = {i["path"]: i for i in a.call("/api/letters")}
    hints = " ".join(fj["hints"])
    check("finalizing sets the status and reports the date and the AI check", items[en]["status"] == "final" and "Datum im Brief auf heute" in hints
          and "KI: Betreff zu lang" in hints and "ersetzt" not in hints, (items[en], hints))
    if storage.tool("pdftotext"):
        text = " ".join(subprocess.run([storage.tool("pdftotext"), "-layout", str(data / fj["files"]["cl_pdf"]), "-"], capture_output=True).stdout.decode("utf-8").split())
        today = date.today()
        month = "January February March April May June July August September October November December".split()[today.month - 1]
        parts = ["Example Ltd", f"Bern, {today.day} {month} {today.year}", "Dear Ms Example", "Ich bewerbe mich auf die Stelle", "Ich freue mich auf ein Gespräch.", "Freundliche Grüsse"]
        at = [text.find(x) for x in parts]
        check("PDF has every part of the letter once and in order", -1 not in at and at == sorted(at) and all(text.count(x) == 1 for x in parts[1:]), (at, text))
    docx, backups = data / fj["files"]["cl_docx"], data / "applications" / "_review" / "backups"

    def again():
        a.call("/api/finalize", {"path": en})
        return " ".join(a.wait("finalize", en, 120).get("hints", []))
    hints = again()
    check("the board's own Word file is replaced without a backup", not list(backups.glob("*.docx")) and "ersetzt" not in hints, hints)
    edited = docx.read_bytes() + b"edited"
    docx.write_bytes(edited)
    hints, saved = again(), list(backups.glob("*.docx"))
    check("an edited Word file is kept as a backup, with a hint", len(saved) == 1 and saved[0].read_bytes() == edited and docx.read_bytes() != edited
          and saved[0].relative_to(data).as_posix() in hints, (saved, hints))
    listed = json.dumps([a.call("/api/templates")["list"], a.call("/api/documents"), [i.get("files") for i in a.call("/api/letters")]])
    check("the backup is no template, document or attachment", saved and saved[0].name not in listed, listed)
    (data / template).write_bytes(b"edited template")
    new = a.call("/api/templates/generate", {"kind": "cover_letter", "layout": "classic"})["rel"]
    check("generating a template keeps the existing one", new != template and (data / template).read_bytes() == b"edited template" and (data / new).is_file(), new)


def start_server(data, tmp, name, **extra):
    """A board on data with its own config folder; extra: more environment variables. Returns (Api, process)."""
    cfg = tmp / f"config-{name}"
    cfg.mkdir()
    (cfg / "settings.json").write_text(json.dumps({"root": str(data), "lang": "de"}), "utf-8")
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        port = s.getsockname()[1]
    env = {**os.environ, "APPLICATION_BOARD_CONFIG": str(cfg), "HOME": str(tmp / "home"), **extra}
    server = subprocess.Popen([sys.executable, str(APP / "server.py"), str(port)], env=env, stdout=open(tmp / f"server-{name}.log", "w"), stderr=subprocess.STDOUT)
    a = Api(port)
    for _ in range(40):
        try:
            a.call("/api/settings")
            break
        except (OSError, ValueError):
            time.sleep(0.25)
    return a, server


def source_tests(a):
    """Own sources: checked on saving, tested with the Test button and used by a whole built-in search (local feed, mock AI)."""
    import threading
    from http.server import BaseHTTPRequestHandler, HTTPServer

    class Feed(BaseHTTPRequestHandler):
        path_of_jobs = "jobs"  # a new path makes new jobs that were never rated

        def do_GET(self):
            items = "".join(f"<item><title>{t}</title><link>http://127.0.0.1:{self.server.server_port}/{Feed.path_of_jobs}/{i}</link><description>{'C# and Unity. ' * 60}</description></item>"
                            for i, t in enumerate(("Pixelwerk: Unity Developer", "Pixelwerk: Senior Unity Lead", "Pixelwerk: Cook")))
            self.send_response(200)
            self.end_headers()
            self.wfile.write(f'<?xml version="1.0"?><rss><channel>{items}</channel></rss>'.encode())

        def log_message(self, *x):
            pass
    srv = HTTPServer(("127.0.0.1", 0), Feed)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    cfg = a.call("/api/search/config")
    own = {"name": "Local feed", "url": f"http://127.0.0.1:{srv.server_port}/feed", "on": True, "match": "title", "title_format": "{company}: {title}", "place": "=Bern"}
    saved = a.call("/api/search/config", {"sources": {}, "custom_sources": [own], "companies": ["https://jobs.lever.co/acme Acme"], "exclude": ["Senior"],
                                          "fields": [{"name": "Games", "terms": ["Unity"], "on": True}], "places": ["Bern"]})
    check("own source and careers page saved", saved["custom_sources"][0]["id"] == "own_local_feed" and saved["companies"] == ["lever:acme Acme"], saved)
    check("catalogue of sources", {"jobs_ch", "job_room", "linkedin", "arbeitnow"} <= {s["id"] for s in a.call("/api/search/sources")})
    t = a.call("/api/search/test", {"source": own})
    check("own source tested", (t["count"], t["matching"]) == (3, 2) and t["jobs"][0]["company"] == "Pixelwerk" and t["jobs"][0]["place"] == "Bern", t)
    for what, bad in (("file address", {"custom_sources": [{"name": "x", "url": "file:///etc/passwd"}]}), ("company", {"companies": ["Acme"]})):
        r = a.call("/api/search/config", bad)
        check(f"invalid {what} refused", r.get("_status", 200) >= 400 and bool(r.get("error")), r)
    a.call("/api/search/config", {"companies": []})
    a.call("/api/search/start", {"mode": "builtin"})
    for _ in range(100):
        st = a.call("/api/search/status")
        if st["state"] != "running":
            break
        time.sleep(0.2)
    log = "\n".join(st.get("log", []))
    check("search over an own source", st["state"] == "done" and "Local feed: 2 hits of 3" in log and st["n"]["candidates"] == 1 and st["n"]["rejected"] >= 1, st)
    # wage range: the stated pay (mock: 60000 to 70000) is on the card; outside the range the known job is sorted out without a new rating
    runs = lambda: a.call("/api/search/run?name=" + urllib.parse.quote(a.call("/api/search/runs")[0]["name"]))
    check("pay on the card", [j.get("pay") for j in runs()["jobs"]] == ["CHF 60'000 – 70'000"], runs()["jobs"])
    saved = a.call("/api/search/config", {"wage": True, "wage_min": "80000", "wage_max": 0})
    check("wage range saved", (saved["wage"], saved["wage_min"], saved["wage_max"]) == (True, 80000, 250000), saved)
    a.call("/api/search/start", {"mode": "builtin"})
    for _ in range(100):
        st = a.call("/api/search/status")
        if st["state"] != "running":
            break
        time.sleep(0.2)
    check("pay outside the wage range is sorted out", st["state"] == "done" and not runs()["jobs"] and any("60'000" in x for x in st["log"]) and st["n"].get("reused") == 1, st)
    a.call("/api/search/config", {"wage": False})
    # without AI for the rating the jobs still become cards, marked "?"
    tasks = a.call("/api/settings")["tasks"]
    a.call("/api/settings", {"tasks": {"rate": ""}})
    Feed.path_of_jobs = "jobs2"
    a.call("/api/search/start", {"mode": "builtin"})
    for _ in range(100):
        st = a.call("/api/search/status")
        if st["state"] != "running":
            break
        time.sleep(0.2)
    run = a.call("/api/search/run?name=" + urllib.parse.quote(a.call("/api/search/runs")[0]["name"]))
    check("search without AI shows unrated cards", st["state"] == "done" and [j["note"] for j in run["jobs"] if "jobs2" in j["link"]] == ["?"], run["jobs"])
    a.call("/api/settings", {"tasks": {"rate": tasks["rate"]}})
    a.call("/api/search/config", {k: cfg[k] for k in ("sources", "custom_sources", "companies", "exclude", "fields", "places")})
    srv.shutdown()


def server_tests(tmp):
    """Robustness: broken JSON, folder switch during a job, API keys, half-done rounds, stale saves, odd files in the data folder."""
    import threading
    from http.server import BaseHTTPRequestHandler, HTTPServer
    print("robustness")
    (tmp / "robust").mkdir()
    data, cfg, quote = demo_folder(tmp / "robust"), tmp / "config-robust", urllib.parse.quote
    apps, de = data / "applications", "applications/Muster AG/letter_Muster.md"
    state = apps / "_review" / "state.json"
    claude = tmp / "robust" / "claude"  # a Claude Code that edits the letter and then fails
    claude.write_text(f"#!{sys.executable}\nopen({str(data / de)!r}, 'w').write('HALF DONE')\nprint('{{\"is_error\": true, \"result\": \"529 overloaded\"}}')\n", "utf-8")
    claude.chmod(0o755)
    exports = tmp / "robust" / "tmp"
    exports.mkdir()
    a, server = start_server(data, tmp, "robust", APPLICATION_BOARD_CLAUDE=str(claude), TMPDIR=str(exports))

    class Provider(BaseHTTPRequestHandler):
        seen = []

        def do_GET(self):
            Provider.seen.append(str(self.headers))
            self.send_response(200)
            self.end_headers()
            self.wfile.write(b'{"data": [], "models": []}')

        def log_message(self, *x):
            pass
    fake = HTTPServer(("127.0.0.1", 0), Provider)
    threading.Thread(target=fake.serve_forever, daemon=True).start()
    try:
        # stale saves and versions
        before = (data / de).read_text("utf-8")
        a.call("/api/letters")
        stale = a.call("/api/letter", {"path": de, "content": "x", "mtime": "1"})
        check("letter: stale save refused, text kept", stale.get("_status") == 409 and (data / de).read_text("utf-8") == before, stale)
        m = a.call("/api/letter?path=" + quote(de))["mtime"]
        for text in ("second", "third"):
            m = a.call("/api/letter", {"path": de, "content": text, "mtime": m}).get("mtime")
        v = a.call("/api/versions?path=" + quote(de))
        check("letter: one version for quick saves in a row, with the first text", len(v) == 1 and
              a.call(f"/api/version?path={quote(de)}&name={quote(v[0]['name'])}")["content"] == before and (data / de).read_text("utf-8") == "third", v)
        a.call("/api/letter", {"path": de, "content": before, "mtime": m})
        f, backups = a.call("/api/profile/file?key=style"), lambda: [b.read_text("utf-8") for b in (apps / "_review" / "backups").glob("*_profile_style.md")]
        stale = a.call("/api/profile/file", {"key": "style", "content": "x", "mtime": "1"})
        check("profile file: stale save refused, no version", stale.get("_status") == 409 and (data / f["path"]).read_text("utf-8") == f["content"] and not backups(), stale)
        a.call("/api/profile/file", {"key": "style", "content": "new style", "mtime": f["mtime"]})
        check("profile file: old text kept as a version", (data / f["path"]).read_text("utf-8") == "new style" and backups() == [f["content"]], backups())
        mem = Path(a.call("/api/memory")["dir"])
        mem.mkdir(parents=True)
        (mem / "feedback_x.md").write_text("old memory", "utf-8")
        m = next(x for x in a.call("/api/memory")["files"] if x["path"].endswith("feedback_x.md"))
        stale = a.call("/api/memfile", {"path": m["path"], "content": "x", "mtime": "1"})
        kept = (mem / "feedback_x.md").read_text("utf-8")
        saved = a.call("/api/memfile", {"path": m["path"], "content": "new memory", "mtime": m["mtime"]})
        check("memory file: stale save refused, current one saved", stale.get("_status") == 409 and kept == "old memory" and "mtime" in saved
              and (mem / "feedback_x.md").read_text("utf-8") == "new memory", (stale, kept, saved))
        # a round that fails halfway
        if os.name != "nt":
            a.call("/api/letter", {"path": de, "feedback": "shorter"})
            a.call("/api/apply", {"path": de})
            j = a.wait("feedback", de)
            check("failed Claude round: letter as before, dropped text as a version", j["state"] == "error" and "529" in j["text"] and (data / de).read_text("utf-8") == before
                  and any(b.read_text("utf-8") == "HALF DONE" for b in (apps / "_review" / "backups").glob("*_letter_Muster.md")), (j, (data / de).read_text("utf-8")[:80]))
        # other data folder during a job
        other = tmp / "robust" / "other"
        (other / "applications").mkdir(parents=True)
        a.call("/api/providers", {"provider": {"name": "Mock", "type": "cli", "cmd": f'"{sys.executable}" "{tmp / "mock.py"}"'}})
        a.call("/api/settings", {"tasks": {"feedback": "mock"}})
        a.call("/api/letter", {"path": de, "feedback": "SLOW"})
        a.call("/api/apply", {"path": de})
        switch, same = a.call("/api/settings", {"root": str(other)}), a.call("/api/settings", {"root": str(data)})
        new = a.call("/api/setup", {"mode": "new", "path": str(tmp / "robust" / "fresh"), "name": "N", "email": "n@example.com"})
        check("no other data folder during a job", switch.get("_status") == new.get("_status") == 409 and Path(same.get("root", "")).resolve() == data.resolve() and not (tmp / "robust" / "fresh").exists(), (switch, new))
        time.sleep(0.5)
        (data / de).write_text("my own edit", "utf-8")
        a.call("/api/cancel", {"kind": "feedback", "key": de})
        j = a.wait("feedback", de, 10)
        check("cancelled round keeps an edit by hand made meanwhile", j["state"] == "cancelled" and (data / de).read_text("utf-8") == "my own edit", j)
        (data / de).write_text(before, "utf-8")
        # keys only go to the provider they were stored for
        url = f"http://127.0.0.1:{fake.server_port}"
        prov = {"name": "OpenAI", "type": "openai-compatible", "base_url": url + "/v1"}
        get = lambda pid: next((p for p in a.call("/api/providers") if p["id"] == pid), {})
        a.call("/api/providers", {"provider": prov, "key": "sk-secret-123456"})
        a.call("/api/providers/models", {"id": "openai", "type": prov["type"], "base_url": prov["base_url"], "fresh": True})
        own = "sk-secret-123456" in "".join(Provider.seen)
        Provider.seen.clear()
        a.call("/api/providers/models", {"id": "openai", "type": "gemini", "base_url": url, "fresh": True})
        a.call("/api/providers/models", {"id": "openai", "type": prov["type"], "base_url": url.replace("127.0.0.1", "localhost"), "fresh": True})
        check("stored key only for its own provider", own and len(Provider.seen) >= 1 and "sk-secret" not in "".join(Provider.seen), Provider.seen)
        a.call("/api/providers", {"provider": {**prov, "base_url": "http://127.0.0.1:9/v1"}})
        check("second provider with the same name does not replace the first", get("openai").get("base_url") == prov["base_url"]
              and (get("openai-2").get("base_url"), get("openai-2").get("key_masked")) == ("http://127.0.0.1:9/v1", ""), a.call("/api/providers"))
        a.call("/api/providers", {"provider": {**prov, "id": "openai", "model": "m"}})
        kept = get("openai")["key_masked"]
        a.call("/api/providers", {"provider": {**prov, "id": "openai", "base_url": "http://127.0.0.1:9/v1"}})
        check("saving with another server drops the stored key, another model keeps it", kept and get("openai")["key_masked"] == ""
              and "sk-secret" not in (cfg / "secrets.json").read_text("utf-8"), (kept, get("openai")))
        # search settings: hidden jobs
        many = [threading.Thread(target=a.call, args=("/api/search/hide", {"url": f"https://x.example/{i}", "hidden": True})) for i in range(10)]
        [t.start() for t in many], [t.join() for t in many]
        a.call("/api/search/config", {"places": ["Bern"], "hidden": []})
        c = a.call("/api/search/config")
        check("hidden jobs survive parallel requests and an old settings form", len(c["hidden"]) == 10 and c["places"] == ["Bern"], c["hidden"])
        # a new application with the path of a deleted one
        st = json.loads(state.read_text("utf-8"))
        st.update({f"applications/{n}/letter_{n}.md": {"status": "sent", "phase": "rejected", "feedback": ""} for n in ("Acme", "Zoo")})
        state.write_text(json.dumps(st), "utf-8")
        d = a.call("/api/search/draft", {"job": {"text": "Posting", "company": "Acme"}, "plain": True})
        a.wait("draft", d["key"])
        msgs = [{"jsonrpc": "2.0", "id": i, "method": "tools/call", "params": {"name": "save_draft", "arguments": {"company": n, "content": "# Cover Letter\n\nGrüsse"}}} for i, n in enumerate(("Zoo", "Zürich AG"))]
        r = subprocess.run([sys.executable, str(APP / "mcp_server.py"), str(data)], input="\n".join(json.dumps(m, ensure_ascii=False) for m in msgs).encode(), capture_output=True, timeout=30,
                           env={**os.environ, "PYTHONIOENCODING": "cp1252", "PYTHONUTF8": "0"})  # what a pipe on Windows uses
        letters = {i["path"]: i for i in a.call("/api/letters")}
        check("new application does not inherit the status of a deleted one", [(letters.get(f"applications/{n}/letter_{n}.md") or {}).get("status") for n in ("Acme", "Zoo")] == ["open", "open"], letters.keys())
        zh = list((apps / "Zürich AG").glob("letter_*.md"))
        check("MCP speaks UTF-8 whatever the system encoding", len(zh) == 1 and "Grüsse" in zh[0].read_text("utf-8") and "Zürich AG" in r.stdout.decode("utf-8", "replace"), r)
        # odd files
        ansi = "applications/Ansi AG/letter_Ansi.md"
        (apps / "Ansi AG").mkdir()
        (data / ansi).write_bytes("**Titel:** Entwickler für C#\n\n# Bewerbungsschreiben\n\nGrüsse\n".encode("cp1252"))
        if os.name != "nt":
            (tmp / "robust" / "elsewhere").mkdir()
            (tmp / "robust" / "elsewhere" / "letter_Link.md").write_text(before, "utf-8")
            (apps / "Link AG").symlink_to(tmp / "robust" / "elsewhere")
            (data / ".#lock").symlink_to("user@host.1:1")
        st = json.loads(state.read_text("utf-8"))
        st.update({p: {"status": "sent", "phase": "sent", "since": "2099-01-01", "feedback": ""} for p in (ansi, "applications/Link AG/letter_Link.md")})
        state.write_text(json.dumps(st), "utf-8")
        ls, pipe, one = a.call("/api/letters"), a.call("/api/pipeline"), a.call("/api/letter?path=" + quote(ansi))
        check("a letter that is not UTF-8 and a linked folder do not block the lists", isinstance(ls, list) and isinstance(pipe, list) and [p["path"] for p in pipe] == [ansi]
              and not any("Link AG" in i["path"] for i in ls), (ls, pipe))
        check("the editor names the file that is not UTF-8", one.get("_status") == 400 and ansi in one["error"], one)
        os.utime(data / de, (0, 0))
        status, _, z = a.call("/api/export", raw=True)
        names = zipfile.ZipFile(io.BytesIO(z)).namelist() if status == 200 else []
        check("export with a file from 1970 and a dangling link", any(n.endswith("letter_Muster.md") for n in names) and not list(exports.glob("*.zip")), (status, z[:200]))
        cache = lambda path: a.call(path, raw=True)[1].get("Cache-Control")
        check("vendor files are cached, the API is not", (cache("/vendor/marked.min.js"), cache("/app.js"), cache("/api/settings")) == ("max-age=86400", "no-cache", "no-store"), cache("/vendor/marked.min.js"))
        # broken JSON is reported and never overwritten
        a.call("/api/providers", {"provider": {**prov, "id": "openai"}, "key": "sk-secret-123456"})
        hide = ("/api/search/hide", {"url": "https://x.example/99", "hidden": True})
        for f, calls in ((state, [("/api/letters",), ("/api/letter", {"path": de, "status": "final"})]),
                         (data / "application-board.json", [("/api/profile",), ("/api/profile", {"town": "Bern"})]),
                         (apps / "_jobsearch" / "search.json", [("/api/search/config",), hide, ("/api/search/config", {"places": []})]),
                         (cfg / "settings.json", [("/api/settings",), ("/api/settings", {"theme": "light"}), ("/api/restart", {})]),
                         (cfg / "secrets.json", [("/api/providers", {"provider": {**prov, "id": "openai"}, "key": "sk-new"}), ("/api/providers", {"delete": "openai"}), ("/api/providers/test", {"id": "openai"})])):
            good = f.read_bytes()
            broken = b"{\n<<<<<<< HEAD\n" + good[1:]
            f.write_bytes(broken)
            res = [a.call(*c) for c in calls]
            check(f"broken {f.name}: error with file and line, nothing overwritten", f.read_bytes() == broken
                  and all(isinstance(x, dict) and x.get("_status") == 400 and f"{f.name}, line 2" in x["error"] for x in res), res)
            f.write_bytes(good)
        check("repaired files work again", isinstance(a.call("/api/letters"), list) and get("openai").get("key_masked"))
        server.terminate()
        server.wait(5)
        (cfg / "settings.json").write_text("{\n<<<<<<< HEAD\n", "utf-8")
        for script in ("server.py", "mcp_server.py"):
            r = subprocess.run([sys.executable, str(APP / script), *([a.base.rsplit(":", 1)[1]] if script == "server.py" else [])], env={k: v for k, v in {**os.environ, "APPLICATION_BOARD_CONFIG": str(cfg)}.items() if k != "APPLICATION_BOARD_ROOT"},
                               stdin=subprocess.DEVNULL, capture_output=True, text=True, timeout=30)
            check(f"{script} with broken settings.json says why it does not start", r.returncode == 1 and "settings.json, line 2" in r.stderr and "Traceback" not in r.stderr, r)
    finally:
        fake.shutdown()
        server.terminate()
        server.wait(5)


def legacy_tests(tmp):
    """A data folder in the German layout of the first versions keeps its names, keys and values on disk."""
    print("German layout")
    data = tmp / "legacy"
    letter = data / "Bewerbungen" / "Muster AG" / "Bewerbungsschreiben_Muster.md"
    letter.parent.mkdir(parents=True)
    letter.write_text(LETTER_DE, "utf-8")
    (data / "bewerbungs-board.json").write_text(json.dumps({"name": "Vorname Nachname", "email": "vorname@example.com", "ort": "Bern",
                                                            "dateiname": {"anschreiben": "CL_{name}_{firma}_{mmyy}", "lebenslauf": "CV_{name}_{firma}_{mmyy}"},
                                                            "regelcheck": {"woerter_min": 10, "woerter_max": 0, "zeichen": []}}), "utf-8")
    (data / "Bewerbungen" / "_Review").mkdir()
    (data / "Bewerbungen" / "_Review" / "review.json").write_text(json.dumps({"Bewerbungen/Muster AG/Bewerbungsschreiben_Muster.md":
                                                                             {"status": "offen", "feedback": "kürzer", "seit": "2026-01-01"}}), "utf-8")
    (data / "Bewerbungen" / "_Stellensuche").mkdir()
    (data / "Bewerbungen" / "_Stellensuche" / "suche.json").write_text(json.dumps({"orte": ["Bern"], "ausgeblendet": []}), "utf-8")
    (data / "Bewerbungen" / "_Stellensuche" / "Stellensuche_2026-01-02.md").write_text(RUN, "utf-8")
    rel = "Bewerbungen/Muster AG/Bewerbungsschreiben_Muster.md"
    raw = lambda p: json.loads((data / p).read_text("utf-8"))
    a, server = start_server(data, tmp, "legacy")
    try:
        it = {i["path"]: i for i in a.call("/api/letters")}.get(rel, {})
        check("German layout: letters with English values in the API", (it.get("status"), it.get("since"), it.get("feedback")) == ("open", "2026-01-01", "kürzer"), it)
        a.call("/api/letter", {"path": rel, "status": "sent"})
        a.call("/api/letter", {"path": rel, "phase": "interview"})
        st = raw("Bewerbungen/_Review/review.json")[rel]
        check("German layout: status written with the German values", (st["status"], st["phase"], "seit" in st, "since" in st) == ("abgeschickt", "gespraech", True, False), st)
        a.call("/api/letter", {"path": rel, "pinned": True})
        pinned = raw("Bewerbungen/_Review/review.json")[rel].get("angepinnt")
        a.call("/api/letter", {"path": rel, "pinned": False})
        check("German layout: pin stored as angepinnt and removed again", pinned is True and "angepinnt" not in raw("Bewerbungen/_Review/review.json")[rel])
        check("German layout: log next to the letter", (letter.parent / "Verlauf_Muster.md").is_file() and a.call("/api/pipeline")[0]["phase"] == "interview")
        prof = a.call("/api/profile")["profile"]
        check("German layout: profile read", prof["town"] == "Bern" and prof["file_names"]["cover_letter"] == "CL_{name}_{company}_{mmyy}"
              and prof["files"]["profile"] == "Profil/profil.md", prof)
        a.call("/api/profile", {"phone": "+41 1"})
        pr = raw("bewerbungs-board.json")
        check("German layout: profile written with German keys", pr.get("telefon") == "+41 1" and pr.get("ort") == "Bern" and "phone" not in pr, pr)
        check("German layout: rule check", a.call("/api/settings")["rulecheck"]["words_min"] == 10)
        cfg = a.call("/api/search/config")
        a.call("/api/search/config", {"places": cfg["places"] + ["Zug"]})
        check("German layout: search settings keep their keys", raw("Bewerbungen/_Stellensuche/suche.json").get("orte") == ["Bern", "Zug"])
        check("German layout: job search run", a.call("/api/search/runs")[0]["name"] == "Stellensuche_2026-01-02"
              and a.call("/api/search/run?name=Stellensuche_2026-01-02")["jobs"][0]["score"] == 9)
        g = a.call("/api/letter?path=" + urllib.parse.quote(rel))
        a.call("/api/letter", {"path": rel, "content": g["content"], "mtime": g["mtime"], "undo": True})
        line = json.loads((data / "Bewerbungen" / "_Review" / "feedback_log.jsonl").read_text("utf-8").splitlines()[-1])
        check("German layout: feedback log keeps its keys", (line.get("path"), line.get("firma"), line.get("typ")) == (rel, "Muster AG", "rueckgaengig"), line)
        check("German layout: rounds in the API", a.call("/api/rounds?path=" + urllib.parse.quote(rel))["rounds"][-1]["kind"] == "undo")
        a.call("/api/search/hide", {"url": "https://x.example/1", "hidden": True})
        check("German layout: nothing English created", not (data / "applications").exists() and not (data / "application-board.json").exists()
              and not (data / "profile").exists(), sorted(p.name for p in data.iterdir()))
    finally:
        server.terminate()
        server.wait(5)


def mcp_tests(data):
    msgs = [{"jsonrpc": "2.0", "id": 1, "method": "initialize", "params": {"protocolVersion": "2025-06-18"}},
            {"jsonrpc": "2.0", "method": "notifications/initialized"},
            {"jsonrpc": "2.0", "id": 2, "method": "tools/list"},
            {"jsonrpc": "2.0", "id": 3, "method": "tools/call", "params": {"name": "list_applications", "arguments": {}}},
            {"jsonrpc": "2.0", "id": 4, "method": "tools/call", "params": {"name": "save_draft", "arguments": {"company": "MCP AG", "content": "# Bewerbungsschreiben\n\nText"}}},
            {"jsonrpc": "2.0", "id": 5, "method": "tools/call", "params": {"name": "read_application", "arguments": {"path": "../etc/passwd"}}}]
    r = subprocess.run([sys.executable, str(APP / "mcp_server.py"), str(data)], input="\n".join(json.dumps(m) for m in msgs) + "\n",
                       capture_output=True, text=True, timeout=30, env={**os.environ, "HOME": tempfile.mkdtemp()})
    out = {m["id"]: m for m in map(json.loads, r.stdout.splitlines())}
    check("MCP: initialize and tools", out[1]["result"]["serverInfo"]["name"] == "application-board" and len(out[2]["result"]["tools"]) == 5 and len(out) == 5, r.stderr[-300:])
    apps = json.loads(out[3]["result"]["content"][0]["text"])
    check("MCP: list applications", any(x["company"] == "Muster AG" for x in apps), apps)
    check("MCP: save draft, never overwriting", (data / json.loads(out[4]["result"]["content"][0]["text"])["path"]).is_file(), out[4])
    check("MCP: no path outside the letters", out[5]["result"]["isError"] is True, out[5])


def ui_tests(env):
    print("UI")
    node, chromium = shutil.which("node"), next((shutil.which(c) for c in ("chromium", "chromium-browser", "google-chrome") if shutil.which(c)), None)
    if not node or not chromium:
        print("  skip (node or chromium missing)")
        return
    with socket.socket() as s:  # a new port: the one of the API test may be taken again by now
        s.bind(("127.0.0.1", 0))
        port = s.getsockname()[1]
    log = tempfile.TemporaryFile("w+", encoding="utf-8", errors="replace")
    server = subprocess.Popen([sys.executable, "-u", str(APP / "server.py"), str(port)], env=env, stdout=log, stderr=log)
    try:
        for _ in range(120):
            try:
                Api(port).call("/api/settings")
                break
            except OSError:
                time.sleep(0.25)
        else:
            log.seek(0)
            check("the board starts for the browser test", False, log.read()[-1500:])
            return
        r = subprocess.run([node, str(APP / "tests" / "ui_smoke.mjs"), str(port), chromium], capture_output=True, text=True, timeout=360)
        print(r.stdout.rstrip())
        check("browser test", r.returncode == 0, r.stderr[-800:])
    finally:
        server.terminate()
        server.wait(5)


if __name__ == "__main__":
    tmp = Path(tempfile.mkdtemp(prefix="application-board-test-"))
    self_tests()
    update_tests()
    job_tests()
    port, data, cfg, env = api_tests(tmp)
    legacy_tests(tmp)
    server_tests(tmp)
    upgrade_tests(tmp)
    if "--ui" in sys.argv:
        ui_tests(env)
    if "--keep" in sys.argv:
        print("kept:", tmp)
    else:
        shutil.rmtree(tmp, ignore_errors=True)
    print("FAILED: " + ", ".join(FAILED) if FAILED else "all passed")
    sys.exit(1 if FAILED else 0)
