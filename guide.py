"""AI guide for the first setup: a conversation in which the AI asks about the person and proposes changes.

The AI never writes anything itself. Its answer is text plus a list of proposed actions; the page shows each one
with a diff and only "Apply" writes it, through the same routes as the forms (profile, profile files, search
settings, templates). check_actions() keeps only actions of known types with known fields.
"""
import json

import ai
import documents
import jobsearch
import sources
import templates
import userprofile

DETAIL_FIELDS = ("name", "town", "email", "phone", "address")
FILE_KEYS = ("profile", "style", "search_profile", "grading", "cv")
SEARCH_KEYS = ("fields", "places", "radius_km", "remote", "remote_places", "cantons", "exclude", "sources")
PLACES = ("ai", "details", "documents", "text", "templates", "search")
MAX_MESSAGES = 40

PROMPT = """You are the setup guide of "Application Board", a local tool for job applications. You talk with {person}
in a short chat and help them set up the board. Answer in {language}. Be brief and friendly: two to six sentences, ask
at most one or two questions at a time, and say what comes next.

What the board needs, in this order (the state below shows what is done):
1. AI provider: already works, since you are answering.
2. Details: name, e-mail, town, phone, address (Profile → Details). Photo and signature the person uploads there.
3. Documents: old CVs, references, diplomas, earlier letters (Profile → Documents). Only the person can upload them:
   point them there with a "go" action. Their text is below once uploaded.
4. Profile text (profile.md): the facts the AI may use in letters. Style (style.md): how the letters should sound.
   CV content (cv.md). Search profile (search-profile.md: fields with search terms, commuting places, exclusions)
   and grading guide (grading.md: what makes a job A, B or C).
5. Cover letter template (Profile → Templates): "modern" (with photo) or "classic".
6. Job search (Job search → Settings): fields with search terms, places and radius in km, remote, sources.
   jobs.express finds jobs that are only on careers pages of Swiss employers; the person connects it in the job
   search settings themselves.
After that: start the job search, draft applications from postings, give feedback, finalize as Word/PDF.

Rules:
- Only use facts the person told you or that are in their documents. Never invent experience, dates or skills.
- Propose changes as actions; the person sees each with a diff below your message and decides. Nothing is changed
  until they click "Apply": never write that you changed or set something, say that you propose it. Propose a file only when you have enough
  material for it, and always give the complete new file. Keep the headings of the current file where it has some.
- Search terms are short job titles or skills as they appear in postings.

Answer format: your message as plain Markdown, then, only if you propose something, exactly:
===ACTIONS===
[ ...JSON list... ]
===END===
Action types:
{{"type": "details", "values": {{"name": "...", "town": "...", "email": "...", "phone": "...", "address": "..."}}}}  (only the fields to change)
{{"type": "file", "key": "profile" | "style" | "search_profile" | "grading" | "cv", "content": "complete Markdown"}}
{{"type": "search", "values": {{"fields": [{{"name": "Field", "terms": ["term", ...]}}], "places": ["Zürich"], "radius_km": 30,
  "remote": true, "cantons": ["ZH"], "exclude": ["Senior"]}}}}  (only the keys to change)
{{"type": "template", "layout": "modern" | "classic"}}
{{"type": "go", "to": "ai" | "details" | "documents" | "text" | "templates" | "search", "label": "button text"}}

=== Current state ===
{state}

=== Conversation so far ===
{conversation}

Write the next message of the guide."""


def state(root, runs=0, jx_connected=False):
    """What the AI needs to know about the setup, as text."""
    p = userprofile.load(root)
    details = {k: p.get(k, "") for k in DETAIL_FIELDS}
    files = {k: userprofile.text(root, p, k) for k in FILE_KEYS}
    docs = documents.listing(root, p)
    cfg = jobsearch.load_config(root)
    search = {k: cfg.get(k) for k in SEARCH_KEYS if k != "sources"}
    on = [sources.BY_ID[k]["name"] for k, v in cfg["sources"].items() if v and k in sources.BY_ID]
    parts = [f"Details: {json.dumps(details, ensure_ascii=False)}",
             f"Photo: {p.get('photo') or '(none)'}",
             f"Documents ({len(docs)}): " + (", ".join(f"{d['category']}: {d['rel']}" for d in docs[:40]) or "(none uploaded yet)"),
             "Templates: " + (", ".join(t["rel"] for t in templates.listing(root)) or "(none)"),
             f"Job search settings: {json.dumps(search, ensure_ascii=False)}",
             f"Sources switched on: {', '.join(on) or '(none)'}; jobs.express connected: {'yes' if jx_connected else 'no'}",
             f"Job search runs so far: {runs}"]
    parts += [f"--- {k} file (current) ---\n{v.strip() or '(empty)'}" for k, v in files.items()]
    text = documents.collect(root, p, total=30000)
    parts.append("--- Text of the documents ---\n" + (text or "(none)"))
    return "\n".join(parts)


def conversation(messages):
    return "\n\n".join(f"{'Person' if m['role'] == 'user' else 'Guide'}: {m['text']}" for m in messages) or "(empty: greet and start)"


def clean_messages(messages):
    out = [{"role": "user" if m.get("role") == "user" else "guide", "text": str(m.get("text", ""))[:6000]}
           for m in (messages or [])[-MAX_MESSAGES:] if isinstance(m, dict)]
    return out


def check_actions(actions, root):
    """Keeps the actions of known types with known fields and adds the current values ("old") for the diff."""
    p = userprofile.load(root)
    cfg = jobsearch.load_config(root)
    out = []
    for a in actions if isinstance(actions, list) else []:
        if not isinstance(a, dict):
            continue
        t = a.get("type")
        if t == "details" and isinstance(a.get("values"), dict):
            v = {k: str(x).strip() for k, x in a["values"].items() if k in DETAIL_FIELDS and x is not None}
            if v:
                out.append({"type": t, "values": v, "old": {k: p.get(k, "") for k in v}})
        elif t == "file" and a.get("key") in FILE_KEYS and str(a.get("content", "")).strip():
            out.append({"type": t, "key": a["key"], "content": str(a["content"]).strip() + "\n",
                        "old": userprofile.text(root, p, a["key"])})
        elif t == "search" and isinstance(a.get("values"), dict):
            v = {k: x for k, x in a["values"].items() if k in SEARCH_KEYS}
            if "fields" in v:
                v["fields"] = [{"name": str(f.get("name", "")).strip(), "terms": [str(b).strip() for b in f.get("terms", []) if str(b).strip()], "on": True}
                               for f in v["fields"] if isinstance(f, dict) and isinstance(f.get("terms", []), list)]
            for k in ("places", "remote_places", "cantons", "exclude"):
                if k in v:
                    v[k] = [str(x).strip() for x in v[k] if str(x).strip()] if isinstance(v[k], list) else []
            if "sources" in v:
                v["sources"] = {**cfg["sources"], **{k: bool(x) for k, x in v["sources"].items() if k in sources.BY_ID}} if isinstance(v["sources"], dict) else cfg["sources"]
            if "radius_km" in v:
                v["radius_km"] = max(0, int(v["radius_km"] or 0)) if str(v["radius_km"]).isdigit() else cfg["radius_km"]
            if "remote" in v:
                v["remote"] = bool(v["remote"])
            if v:
                out.append({"type": t, "values": v, "old": {k: cfg.get(k) for k in v}})
        elif t == "template" and a.get("layout") in ("modern", "classic"):
            out.append({"type": t, "layout": a["layout"]})
        elif t == "go" and a.get("to") in PLACES:
            out.append({"type": t, "to": a["to"], "label": str(a.get("label", ""))[:60]})
    return out


def parse(answer, root):
    text, _, rest = answer.partition("===ACTIONS===")
    raw = rest.split("===END===")[0].strip()
    try:
        actions = json.loads(raw[raw.index("["):raw.rindex("]") + 1]) if raw else []
    except ValueError:
        actions = []
    return {"text": text.strip(), "actions": check_actions(actions, root)}


def reply(provider, root, messages, lang="de", runs=0, jx_connected=False):
    p = userprofile.load(root)
    prompt = PROMPT.format(person=userprofile.person(p), language=userprofile.LANGUAGE_NAMES.get(lang, "German"),
                           state=state(root, runs, jx_connected), conversation=conversation(clean_messages(messages)))
    out = ai.complete(provider, prompt, max_tokens=8000, timeout=600, cwd=root, disallowed=["Bash", "Write", "Edit"])
    return parse(out, root)


if __name__ == "__main__":  # self-test without network
    import shutil
    import tempfile
    from pathlib import Path
    r = Path(tempfile.mkdtemp())
    ai.USAGE = r / "usage.jsonl"  # never the real usage log
    shutil.copytree(Path(__file__).parent / "example" / "en", r, dirs_exist_ok=True)
    answer = """Hi! Let's start.
===ACTIONS===
[{"type": "details", "values": {"name": "Zoë", "evil": "x"}},
 {"type": "file", "key": "profile", "content": "# Profile\\nFacts"}, {"type": "file", "key": "../x", "content": "no"},
 {"type": "search", "values": {"fields": [{"name": "Games", "terms": ["Unity", " "]}], "radius_km": "30", "remote": 1, "nope": 1}},
 {"type": "template", "layout": "modern"}, {"type": "go", "to": "documents", "label": "Upload"}, {"type": "go", "to": "/etc"}, "junk"]
===END==="""
    g = parse(answer, r)
    assert g["text"] == "Hi! Let's start.", g
    assert [a["type"] for a in g["actions"]] == ["details", "file", "search", "template", "go"], g["actions"]
    assert g["actions"][0]["values"] == {"name": "Zoë"} and "name" in g["actions"][0]["old"]
    assert g["actions"][2]["values"] == {"fields": [{"name": "Games", "terms": ["Unity"], "on": True}], "radius_km": 30, "remote": True}
    assert parse("Just text, no actions.", r) == {"text": "Just text, no actions.", "actions": []}
    assert parse("x\n===ACTIONS===\nnot json\n===END===", r)["actions"] == []
    (r / "profile" / "profile.md").write_text("# Profile\n" + "Fact. " * 1500 + "LAST FACT", "utf-8")
    assert "LAST FACT" in state(r)  # uncut: a proposal replaces the whole file
    assert "Search profile" in state(r) and len(clean_messages([{"role": "user", "text": "a"}] * 50)) == MAX_MESSAGES
    g = reply({"type": "cli", "cmd": "echo Hello", "name": "Echo"}, r, [{"role": "user", "text": "hi"}], "en")
    assert g["text"].startswith("Hello"), g
    shutil.rmtree(r)
    print("ok")
