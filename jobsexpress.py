"""jobs.express as a job source: open jobs read from the careers pages of Swiss employers, many of them on no job board.

jobs.express allows automated access only through its MCP server (robots.txt closes the website to bots), so the board
talks to that server: OAuth 2.1 with dynamic client registration and PKCE in the browser once, then JSON-RPC over HTTP
with the token. The token lives in secrets.json like the API keys and never goes to the browser.
"""
import base64
import hashlib
import json
import os
import re
import secrets
import time
import urllib.error
import urllib.parse
import urllib.request

import ai
import storage

MCP = os.environ.get("RV_JOBSEXPRESS_MCP", "https://mcp.jobs.express")
AUTH = os.environ.get("RV_JOBSEXPRESS_AUTH", "https://jobs.express")
KEY = "_jobs_express"  # entry in secrets.json: {client_id, redirect_uri, access_token, refresh_token, expires_at}
DAYS = (1, 3, 7, 30, 90)  # the values search_jobs accepts
_pending = {}  # state -> (verifier, redirect_uri), only in memory while the browser signs in
_session = {"id": "", "token": ""}


class NotConnected(RuntimeError):
    pass


def _post(url, data, headers=None, form=False):
    body = urllib.parse.urlencode(data).encode() if form else json.dumps(data).encode()
    req = urllib.request.Request(url, body, {"Content-Type": "application/x-www-form-urlencoded" if form else "application/json",
                                             "Accept": "application/json, text/event-stream", "User-Agent": "application-board", **(headers or {})})
    with urllib.request.urlopen(req, timeout=40) as r:
        return r.read().decode("utf-8", "replace"), r.headers


def _store(d):
    s = storage.read_json(ai.SECRETS, {})  # broken: an error instead of overwriting the other keys
    if d is None:
        s.pop(KEY, None)
    else:
        s[KEY] = d
    ai.save_secrets(s)


def _saved():
    return ai.load_secrets().get(KEY) or {}


def connected():
    return bool(_saved().get("refresh_token") or _saved().get("access_token"))


def connect_url(redirect_uri):
    """Address of the sign-in page of jobs.express; registers the board as a client once per redirect address."""
    s = _saved()
    if s.get("redirect_uri") != redirect_uri or not s.get("client_id"):
        raw, _ = _post(f"{AUTH}/oauth/register", {"client_name": "Application Board", "redirect_uris": [redirect_uri],
                                                    "grant_types": ["authorization_code", "refresh_token"], "response_types": ["code"],
                                                    "token_endpoint_auth_method": "none", "scope": "mcp"})
        s = {"client_id": json.loads(raw)["client_id"], "redirect_uri": redirect_uri}
        _store(s)
    verifier, state = secrets.token_urlsafe(48), secrets.token_urlsafe(24)
    _pending.clear()
    _pending[state] = (verifier, redirect_uri)
    challenge = base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).rstrip(b"=").decode()
    return f"{AUTH}/oauth/authorize?" + urllib.parse.urlencode({"response_type": "code", "client_id": s["client_id"], "redirect_uri": redirect_uri,
                                                                "scope": "mcp", "state": state, "code_challenge": challenge,
                                                                "code_challenge_method": "S256", "resource": MCP})


def _tokens(s, grant):
    raw, _ = _post(f"{AUTH}/oauth/token", {**grant, "client_id": s["client_id"], "resource": MCP}, form=True)
    t = json.loads(raw)
    s.update(access_token=t["access_token"], refresh_token=t.get("refresh_token") or s.get("refresh_token", ""),
             expires_at=time.time() + int(t.get("expires_in") or 3600) - 60)
    _store(s)


def finish(code, state):
    """Second half of the sign-in: the browser comes back with code and state."""
    if state not in _pending:
        raise ValueError("unknown or old sign-in, please connect again")
    verifier, redirect_uri = _pending.pop(state)
    _tokens(_saved(), {"grant_type": "authorization_code", "code": code, "redirect_uri": redirect_uri, "code_verifier": verifier})


def disconnect():
    _store(None)
    _session.update(id="", token="")


def _token():
    s = _saved()
    if not s.get("access_token"):
        raise NotConnected("jobs.express is not connected (search settings, sources)")
    if time.time() > s.get("expires_at", 0) and s.get("refresh_token"):
        _tokens(s, {"grant_type": "refresh_token", "refresh_token": s["refresh_token"]})
    return _saved()["access_token"]


def _rpc(method, params, token, notify=False):
    msg = {"jsonrpc": "2.0", "method": method, "params": params, **({} if notify else {"id": 1})}
    head = {"Authorization": f"Bearer {token}", **({"Mcp-Session-Id": _session["id"]} if _session["id"] else {})}
    raw, headers = _post(MCP, msg, head)
    if headers.get("Mcp-Session-Id"):
        _session["id"] = headers["Mcp-Session-Id"]
    if notify:
        return None
    if "text/event-stream" in headers.get("Content-Type", ""):  # streamable HTTP: the answer is one of the data lines
        raw = next((ln[5:].strip() for ln in raw.splitlines() if ln.startswith("data:") and '"id"' in ln), "{}")
    d = json.loads(raw)
    if "error" in d:
        raise RuntimeError(f"jobs.express: {d['error'].get('message', d['error'])}")
    return d["result"]


def call(tool, args):
    """One tool of the jobs.express MCP server -> its JSON answer."""
    token = _token()
    for attempt in (0, 1):
        try:
            if _session["token"] != token or not _session["id"]:
                _session.update(id="", token=token)
                _rpc("initialize", {"protocolVersion": "2025-06-18", "capabilities": {}, "clientInfo": {"name": "application-board", "version": "1"}}, token)
                _rpc("notifications/initialized", {}, token, notify=True)
            res = _rpc("tools/call", {"name": tool, "arguments": args}, token)
            break
        except urllib.error.HTTPError as e:
            if attempt or e.code not in (400, 401, 404):  # 404/400: session over, 401: token refused; one retry with a fresh one
                raise
            _session.update(id="", token="")
            if e.code == 401:
                s = _saved()
                s["expires_at"] = 0
                _store(s)
                token = _token()
    if res.get("isError"):
        raise RuntimeError("jobs.express: " + " ".join(c.get("text", "") for c in res.get("content", []))[:300])
    if res.get("structuredContent"):
        return res["structuredContent"]
    return json.loads(next(c["text"] for c in res["content"] if c.get("type") == "text"))


def _age(v):
    m = re.match(r"(\d{4}-\d{2}-\d{2})", v or "")
    if not m:
        return 0
    return max(0, int((time.time() - time.mktime(time.strptime(m.group(1), "%Y-%m-%d"))) // 86400))


def candidate(j):
    place = ", ".join(x for x in (j.get("location") or "", j.get("canton") or "") if x)
    if j.get("work_mode") == "remote":
        place = ", ".join(x for x in (place, "Remote") if x)
    return {"source": "jobs.express", "kind": "jobsexpress", "id": j["id"], "title": j.get("title") or "", "company": j.get("company") or "",
            "place": place, "age": _age(j.get("published") or j.get("detected_at")), "lat": None, "lon": None, "url": j["url"], "text": ""}


def search(query, days, page, cantons, remote):
    """Newest open jobs that the employer posts itself and that are on no job board the service checks."""
    args = {"query": query, "page": page, "limit": 25, "employers_only": True, "only_on_employer_site": True, "language": "de",
            "posted_within_days": next((d for d in DAYS if d >= days), 90)}
    if remote:
        args["country"] = ["remote"]
    elif cantons:
        args["cantons"] = cantons
    return [candidate(j) for j in call("search_jobs", args).get("jobs") or []]


def detail(id_):
    j = call("get_job", {"id": id_, "language": "de"})
    if j.get("status") == "closed":
        import sources
        raise sources.Closed("posting closed (jobs.express)")
    parts = [j.get(k) or "" for k in ("description", "skills_required", "education_required", "experience_required")]
    text = "\n\n".join(p if isinstance(p, str) else ", ".join(map(str, p)) for p in parts if p)
    meta = {"title": j.get("title"), "company": j.get("company"), "place": candidate(j)["place"]}
    return f"Title: {meta['title'] or ''}\nCompany: {meta['company'] or ''}\nPlace: {meta['place']}\nWorkload: {j.get('workload') or ''}\n\n{text}", meta


def job_id(url):
    m = re.match(r"https?://(?:www\.)?jobs\.express/[\w-]+/job/[^?#]*-([a-z0-9]+)/?(?:[?#].*)?$", url or "")
    return m.group(1) if m else ""


if __name__ == "__main__":  # self-test without network: MCP answers as JSON and as an event stream, token refresh, candidates
    import tempfile
    from pathlib import Path
    ai.SECRETS = Path(tempfile.mkdtemp()) / "secrets.json"
    assert job_id("https://jobs.express/ch-de/job/it-supporter-in-80-100-hermex-sn5w") == "sn5w" and not job_id("https://example.com/job/x-sn5w")
    calls = []

    def fake(url, data, headers=None, form=False):
        calls.append((url, data.get("method") or data.get("grant_type")))
        if url.endswith("/oauth/token"):
            return json.dumps({"access_token": "new", "refresh_token": "r2", "expires_in": 3600}), {}
        if data["method"] == "initialize":
            return '{"jsonrpc":"2.0","id":1,"result":{}}', {"Mcp-Session-Id": "s1", "Content-Type": "application/json"}
        if data["method"] == "notifications/initialized":
            return "", {}
        assert headers["Authorization"] == "Bearer new" and headers["Mcp-Session-Id"] == "s1"
        job = {"id": "sn5w", "title": "IT Supporter", "company": "Hermex", "location": "Schaffhausen", "canton": "SH",
               "detected_at": "2026-11-24 01:11 Europe/Zurich", "url": "https://jobs.express/ch-de/job/it-supporter-hermex-sn5w"}
        payload = json.dumps({"jsonrpc": "2.0", "id": 1, "result": {"content": [{"type": "text", "text": json.dumps({"jobs": [job]})}]}})
        return f"event: message\ndata: {payload}\n\n", {"Content-Type": "text/event-stream"}
    _post = fake
    try:
        search("x", 30, 1, [], False)
        raise AssertionError("search without a connection")
    except NotConnected:
        pass
    _store({"client_id": "c", "redirect_uri": "r", "access_token": "old", "refresh_token": "r1", "expires_at": 0})
    jobs = search("IT Support", 20, 1, ["SH"], False)
    assert [(c["id"], c["place"], c["source"]) for c in jobs] == [("sn5w", "Schaffhausen, SH", "jobs.express")], jobs
    assert [c[1] for c in calls] == ["refresh_token", "initialize", "notifications/initialized", "tools/call"], calls
    assert _saved()["refresh_token"] == "r2" and connected()
    url = connect_url("r")
    q = urllib.parse.parse_qs(urllib.parse.urlparse(url).query)
    assert q["client_id"] == ["c"] and q["code_challenge_method"] == ["S256"] and q["state"][0] in _pending
    try:
        finish("code", "forged")
        raise AssertionError("unknown state accepted")
    except ValueError:
        pass
    disconnect()
    assert not connected()
    print("ok")
