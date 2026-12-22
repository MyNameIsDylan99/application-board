"""Pipeline after sending: log (mails, dates, status), interview preparation, notes.

One file per letter next to it: letter_X.md -> log_X.md (Bewerbungsschreiben_X.md -> Verlauf_X.md in folders of the
German layout). It is plain Markdown so it can be
read and edited without the board:

    # Verlauf: Company, Title                 # Log: Company, Title
    ## Ereignisse                              ## Events
    ### 2026-11-12 14:30 · Mail rein · ...     ### 2026-11-12 14:30 · Mail in · ...
    ## Vorbereitung                            ## Preparation
    ## Notizen                                 ## Notes

German and English files are both read; a file is written back in the language it already has, new files in the
UI language. Internally and in the API, event types and phases are English ids (mail_in, appointment, ...; sent,
replied, ...); the phase is stored in the state file with the letter (German values in folders of the German layout).
"""
import email
import email.policy
import re
import unicodedata
from datetime import date

import ai
import layout
import storage
import thunderbird
import userprofile
from thunderbird import EMAIL

PHASES = ("sent", "no_reply", "replied", "interview", "offer", "rejected")
GHOST_DAYS = 30  # this long without any activity after sending (or after a reply): phase "no_reply"
PHASE_NAMES = {
    "de": {"sent": "Abgeschickt", "no_reply": "Keine Antwort", "replied": "Antwort erhalten", "interview": "Gespräch", "offer": "Angebot", "rejected": "Absage / Zurückgezogen"},
    "en": {"sent": "Sent", "no_reply": "No reply", "replied": "Reply received", "interview": "Interview", "offer": "Offer", "rejected": "Rejected / Withdrawn"},
}
TYPES = ("mail_in", "mail_out", "appointment", "deadline", "status", "note")
TYPE_NAMES = {  # as written in the log files
    "de": {"mail_in": "Mail rein", "mail_out": "Mail raus", "appointment": "Termin", "deadline": "Frist", "status": "Status", "note": "Notiz"},
    "en": {"mail_in": "Mail in", "mail_out": "Mail out", "appointment": "Appointment", "deadline": "Deadline", "status": "Status", "note": "Note"},
}
DATE_TYPES = ("appointment", "deadline")
HEADINGS = {
    "de": {"title": "Verlauf", "events": "Ereignisse", "preparation": "Vorbereitung", "notes": "Notizen"},
    "en": {"title": "Log", "events": "Events", "preparation": "Preparation", "notes": "Notes"},
}
SECTION_KEYS = {name: key for h in HEADINGS.values() for key, name in h.items() if key != "title"}
TIME = r"(?:[01]?\d|2[0-3]):[0-5]\d"
EVENT_HEAD = re.compile(rf"^### (\d{{4}}-\d{{2}}-\d{{2}})(?: ({TIME}))? · ([^·\n]+?)(?: · (.*))?$", re.M)
SECTION = rf"## (?:{'|'.join(SECTION_KEYS)})[ \t]*$"
# lines that would be read as structure get a backslash in front (one more when they have some already): any heading in
# the text of an event, the section headings in preparation and notes
HEADING = "#"


def escape(text, what):
    text = str(text or "").replace("\r\n", "\n").replace("\r", "\n").strip()
    return re.sub(rf"^(?=\\*{what})", r"\\", text, flags=re.M)


def unescape(text, what):
    return re.sub(rf"^\\(?=\\*{what})", "", text.strip(), flags=re.M)


def is_date(s):
    try:
        return bool(re.fullmatch(r"\d{4}-\d{2}-\d{2}", s)) and bool(date.fromisoformat(s))
    except ValueError:
        return False


def clean_title(s):
    """Event title as the log stores it: no "·" (it separates the heading parts), whitespace collapsed."""
    return " ".join(str(s or "").replace("·", "-").split())


def path(letter):
    """Log file of a letter (Path): letter_X.md -> log_X.md, Bewerbungsschreiben_X.md -> Verlauf_X.md."""
    for (le, lo) in zip(layout.NAMES["letter"], layout.NAMES["log"]):
        if letter.name.startswith(le):
            return letter.with_name(lo + letter.name[len(le):])
    raise ValueError(f"not a letter: {letter.name}")


def parse(text):
    """Markdown -> {"events", "preparation", "notes", "lang"}; German and English headings both work. Files are also edited by
    hand: a section heading that comes again is text of the section it is in, and text that belongs nowhere (before the
    first section or the first event) goes to the notes."""
    sections = []  # [(key, heading)]
    for m in re.finditer("^" + SECTION, text, re.M):
        key = SECTION_KEYS[m.group()[3:].strip()]
        if key not in [k for k, _ in sections]:
            sections.append((key, m))
    ends = [m.start() for _, m in sections[1:]] + [len(text)]
    parts = {"events": "", "preparation": "", "notes": "", **{key: text[m.end():end] for (key, m), end in zip(sections, ends)}}
    before = re.sub(r"\A\s*# (?:Verlauf|Log):.*", "", text[:sections[0][1].start() if sections else len(text)].lstrip("\ufeff"))
    canonical = {name: t for names in TYPE_NAMES.values() for t, name in names.items()}
    events, heads = [], [m for m in EVENT_HEAD.finditer(parts["events"]) if is_date(m.group(1))]
    lead = parts["events"][:heads[0].start() if heads else len(parts["events"])]
    notes = [unescape(before, SECTION), unescape(lead, HEADING), unescape(parts["notes"], SECTION)]
    for i, m in enumerate(heads):
        end = heads[i + 1].start() if i + 1 < len(heads) else len(parts["events"])
        kind, title = m.group(3).strip(), (m.group(4) or "").strip()
        if kind not in canonical:  # a type of the user's own: a note that keeps the name
            title = ": ".join(filter(None, [kind, title]))
        events.append({"date": m.group(1), "time": m.group(2).rjust(5, "0") if m.group(2) else "", "type": canonical.get(kind, "note"),
                       "title": title, "text": unescape(parts["events"][m.end():end], HEADING)})
    lang = "en" if sections and sections[0][1].group()[3:].strip() in HEADINGS["en"].values() else "de"
    return {"events": ordered(events), "preparation": unescape(parts["preparation"], SECTION), "notes": "\n\n".join(filter(None, notes)), "lang": lang}


def ordered(events):
    return sorted(events, key=lambda e: (e["date"], e.get("time", "")), reverse=True)


def render(title, d, lang="de"):
    h = HEADINGS.get(lang, HEADINGS["de"])
    lines = [f"# {h['title']}: {title}", "", f"## {h['events']}", ""]
    for e in ordered(d.get("events", [])):
        if not is_date(e.get("date", "")):
            raise ValueError(f"Invalid date: {e.get('date')!r}")
        if e.get("type") not in TYPES:
            raise ValueError(f"Invalid type: {e.get('type')!r}")
        time = e.get("time", "")
        if time and not re.fullmatch(TIME, time):
            raise ValueError(f"Invalid time: {time!r}")
        kind = TYPE_NAMES.get(lang, TYPE_NAMES["de"])[e["type"]]
        head = " ".join(filter(None, [e["date"], time])) + " · " + kind
        event_title = clean_title(e.get("title"))
        lines.append(f"### {head}" + (f" · {event_title}" if event_title else ""))
        text = escape(e.get("text"), HEADING)
        if text:
            lines.append(text)
        lines.append("")
    for key in ("preparation", "notes"):
        content = escape(d.get(key), SECTION)
        lines += [f"## {h[key]}", ""] + ([content, ""] if content else [])
    return "\n".join(lines).rstrip() + "\n"


def read(letter):
    p = path(letter)
    if not p.is_file():
        return {"events": [], "preparation": "", "notes": "", "lang": "", "mtime": ""}
    return {**parse(p.read_text("utf-8")), "mtime": str(p.stat().st_mtime_ns)}


def write(letter, title, d, mtime=None, lang="de"):
    """mtime=None means: without conflict check (server-side additions under LOCK). An existing file keeps its
    language; lang applies to new files."""
    p = path(letter)
    current = str(p.stat().st_mtime_ns) if p.is_file() else ""
    if mtime is not None and str(mtime) != current:
        raise FileExistsError("The log was changed elsewhere in the meantime")
    if p.is_file():
        lang = parse(p.read_text("utf-8"))["lang"] or lang
    storage.write_atomic(p, render(title, d, lang))
    return str(p.stat().st_mtime_ns)


def add_event(letter, title, kind, event_title, text="", lang="de"):
    """Adds an event dated today (e.g. a status change)."""
    d = read(letter)
    d["events"].insert(0, {"date": date.today().isoformat(), "time": "", "type": kind, "title": event_title, "text": text})  # newest first; sorting is stable
    write(letter, title, d, lang=lang)


def phase_name(phase, letter, lang="de"):
    """Name of a phase for a status event, in the language of the letter's log (or lang for a new log)."""
    use = read(letter)["lang"] or lang
    return PHASE_NAMES.get(use, PHASE_NAMES["de"])[phase]


def summary(d, since=""):
    """Last activity, next date and all dates for board and agenda."""
    today = date.today().isoformat()
    dates = [e for e in d["events"] if e["type"] in DATE_TYPES]
    upcoming = sorted((e for e in dates if e["date"] >= today), key=lambda e: (e["date"], e["time"]))
    past = [e["date"] for e in d["events"] if e["date"] <= today]
    replies = sorted(e["date"] for e in d["events"] if e["type"] == "mail_in" and (not since or e["date"] >= since))
    mails = [e["date"] for e in d["events"] if e["type"] in ("mail_in", "mail_out") and e["date"] <= today]
    return {"last": max(past + ([since] if since else []), default=""), "next": upcoming[0] if upcoming else None,
            "dates": [{k: e[k] for k in ("date", "time", "type", "title")} for e in dates], "n": len(d["events"]),
            "first_reply": replies[0] if replies else "", "last_mail": max(mails, default="")}


def ghosted(phase, s, today=None):
    """Sent or answered, nothing happened for GHOST_DAYS and no date ahead: the application counts as without reply."""
    today = today or date.today()
    return (phase in ("sent", "replied") and not s["next"] and bool(s["last"])
            and (today - date.fromisoformat(s["last"])).days >= GHOST_DAYS)


def eml(raw, prof=None):
    """.eml text or raw bytes (e.g. from Thunderbird) -> fields of a mail event."""
    raw = (raw if isinstance(raw, bytes) else raw.encode()).replace(b"\r\n", b"\n")
    msg = email.message_from_bytes(raw, policy=email.policy.default)
    dt, headers = thunderbird.head(raw)  # as in the index, else a logged mail would be offered again
    day, time = dt.astimezone().strftime("%Y-%m-%d %H:%M").split() if dt else (date.today().isoformat(), "")
    body = msg.get_body(preferencelist=("plain", "html"))
    text = thunderbird.part_text(body).replace("\r\n", "\n") if body is not None else ""
    text = re.sub(r"\n\s*\n\s*\n+", "\n\n", text).strip()
    sender, to, subject = (thunderbird._h(headers, k) for k in ("from", "to", "subject"))
    outgoing = userprofile.own_mail(prof or {}, sender)  # own address or own name as sender
    head = f"From: {sender}\nTo: {to}" if sender or to else ""
    return {"date": day, "time": time, "type": "mail_out" if outgoing else "mail_in", "title": clean_title(subject),
            "text": (head + "\n\n" + text).strip()}


PREPARATION_PROMPT = """Prepare {person} for a job interview. Below are the application (job details, requirements
mapping and letter), the log so far with mails and dates, the profile and the existing preparation.

Write in {language}, in Markdown, with exactly these four sections (headings translated into {language}):
{rules}
### About the company and the position
3 to 5 bullet points, only what the posting and the mails say, invent nothing.

### Likely questions
8 to 12 questions. For each a short answer sketch with concrete evidence from the profile (project, position,
number). Address gaps from the mapping honestly and show how they can be closed.

### Questions for the company
5 to 7 questions that show real interest in exactly this position.

### Logistics
Date, place or link, contact persons, documents to bring, as far as the log says. Note missing things as open questions.

Invent no facts about {person} that are not in the profile or the application.

=== APPLICATION ===
{letter}

=== LOG ===
{log}

=== EXISTING PREPARATION (keep what was noted by hand) ===
{old}

=== PROFILE ===
{profile}
"""
LANGUAGE_NAMES = {"de": "German", "en": "English"}


def prepare(provider, root, letter, lang="de"):
    """Returns the new text for the preparation section."""
    prof = userprofile.load(root)
    d = read(letter)
    log = "\n\n".join(f"{e['date']} {e['time']} {e['type']}: {e['title']}\n{e['text']}" for e in reversed(d["events"])) or "(nothing yet)"
    r = userprofile.rules(prof)
    out = ai.complete(provider, PREPARATION_PROMPT.format(person=userprofile.person(prof), rules=f"Writing rules:\n{r}\n" if r else "",
                                                          language=LANGUAGE_NAMES.get(d["lang"] or lang, "German"),
                                                          letter=ai.clip(letter.read_text("utf-8"), 20000, "letter"), log=ai.clip(log, 20000, "log"),
                                                          old=ai.clip(d["preparation"], 8000, "old preparation") or "(empty)", profile=ai.clip(userprofile.text(root, prof, "profile"), 15000, "profile")),
                      max_tokens=6000, timeout=600, cwd=root, disallowed=["Bash", "Write", "Edit"])
    text = re.sub(r"^```(?:markdown)?\n(.*)\n```$", r"\1", out.strip(), flags=re.S).strip()
    if "###" not in text:
        raise RuntimeError("Answer without the expected sections: " + text[:200])
    return userprofile.ss(text, prof)


FOLLOW_UP_PROMPT = """Write a short, polite follow-up e-mail from {person} about the application below. It was sent {days}
days ago{reply}. Ask about the state of the process and repeat the interest in one concrete sentence that fits the position.
Language: {language}. At most 120 words, no empty phrases, invent nothing.
{rules}
Answer exactly in this form:
SUBJECT: <subject line>
<mail text with salutation and closing>

=== APPLICATION ===
{letter}

=== LOG ===
{log}
"""


def addresses(e):
    """Addresses of the other side at the start of a logged mail: its From or To line, or the whole first block when a
    mail noted by hand has no such lines."""
    head = e["text"].split("\n\n", 1)[0]
    lines = re.findall(r"^(From|Von|To|An):(.*)$", head, re.M)
    wanted = ("From", "Von") if e["type"] == "mail_in" else ("To", "An")
    return EMAIL.findall(" ".join(v for k, v in lines if k in wanted) if lines else head)


def contact_mail(letter_text, d, prof=None):
    """Address to write to: the contact field of the letter, otherwise the last mail that did not come from a no-reply address."""
    m = re.search(r"^\*\*(?:Kontakt|Contact):\*\*(.*)$", letter_text, re.M)
    found = EMAIL.findall(m.group(1)) if m else []
    own = (prof or {}).get("email", "").lower()
    if not found:
        for e in d["events"]:
            if e["type"] == "mail_in":
                found = [a for a in addresses(e) if a.lower() != own and not re.search(r"no.?reply", a, re.I)][:1]
                if found:
                    break
    return found[0] if found else ""


def follow_up(provider, root, letter, since, lang="de"):
    """Draft of a follow-up mail: {"to", "subject", "body"}. Language of the letter, not of the interface."""
    import finalizing
    prof = userprofile.load(root)
    d = read(letter)
    text = letter.read_text("utf-8")
    days = (date.today() - date.fromisoformat(since)).days if since else 0
    replies = [e for e in d["events"] if e["type"] == "mail_in"]
    log = "\n\n".join(f"{e['date']} {e['type']}: {e['title']}\n{e['text'][:1500]}" for e in reversed(d["events"])) or "(nothing yet)"
    r = userprofile.rules(prof)
    out = ai.complete(provider, FOLLOW_UP_PROMPT.format(person=userprofile.person(prof), days=days, rules=f"Writing rules:\n{r}\n" if r else "",
                                                        reply=", the last answer came on " + replies[0]["date"] if replies else ", there was no answer yet",
                                                        language=LANGUAGE_NAMES.get(finalizing.language(text), "German"),
                                                        letter=ai.clip(text, 15000, "letter"), log=ai.clip(log, 10000, "log")),
                      max_tokens=1500, timeout=300, cwd=root, disallowed=["Bash", "Write", "Edit"])
    return {"to": contact_mail(text, d, prof), **mail_answer(out, prof)}


def mail_answer(out, prof):
    """SUBJECT: line plus text -> {"subject", "body"}."""
    out = re.sub(r"^```\w*\n(.*)\n```$", r"\1", out.strip(), flags=re.S).strip()
    m = re.match(r"(?:SUBJECT|BETREFF):[ \t]*([^\n]+)\n+(.*)", out, re.S | re.I)
    subject, body = (m.group(1).strip(), m.group(2).strip()) if m else ("", out)
    return {"subject": userprofile.ss(subject, prof), "body": userprofile.ss(body, prof)}


APPLICATION_MAIL_PROMPT = """Write the short e-mail from {person} that goes with the application below. The cover letter and the CV are
attached as PDF ({attachments}). Name the position, give one concrete sentence why it fits, and say that the documents are attached.
Language: {language}. At most 100 words, no empty phrases, do not repeat the cover letter, invent nothing.
{rules}
Answer exactly in this form:
SUBJECT: <subject line>
<mail text with salutation and closing>

=== APPLICATION ===
{letter}
"""


def application_mail(provider, root, letter, attachments, lang="de"):
    """Draft of the e-mail to send the application with: {"to", "subject", "body", "attachments"}. Language of the letter."""
    import finalizing
    prof = userprofile.load(root)
    text = letter.read_text("utf-8")
    r = userprofile.rules(prof)
    out = ai.complete(provider, APPLICATION_MAIL_PROMPT.format(person=userprofile.person(prof), attachments=", ".join(attachments) or "PDF",
                                                               rules=f"Writing rules:\n{r}\n" if r else "", letter=ai.clip(text, 15000, "letter"),
                                                               language=LANGUAGE_NAMES.get(finalizing.language(text), "German")),
                      max_tokens=1500, timeout=300, cwd=root, disallowed=["Bash", "Write", "Edit"])
    return {"to": contact_mail(text, read(letter), prof), "attachments": attachments, **mail_answer(out, prof)}


# ---------- Calendar (.ics), for download and for subscribing ----------
ICS_LABEL = {"de": {"appointment": "Bewerbung", "deadline": "Frist"}, "en": {"appointment": "Application", "deadline": "Deadline"}}


def ics(entries, lang="de"):
    """entries: [(company, event)] with event type Termin or Frist. Times are local without time zone, 1 hour long."""
    from datetime import datetime, timedelta, timezone
    z = lambda x: re.sub(r"([\\;,])", r"\\\1", str(x)).replace("\n", "\\n")
    stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    out = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Application Board//EN", "CALSCALE:GREGORIAN", "X-WR-CALNAME:Bewerbungen"]
    for company, e in entries:
        d = e["date"].replace("-", "")
        uid = re.sub(r"[^A-Za-z0-9]", "", f"{d}{e.get('time', '')}{company}{e.get('title', '')}")[:60]
        out += ["BEGIN:VEVENT", f"UID:{uid}@application-board", f"DTSTAMP:{stamp}"]
        if e.get("time"):
            start = datetime.strptime(e["date"] + e["time"], "%Y-%m-%d%H:%M")
            out += [f"DTSTART:{start:%Y%m%dT%H%M%S}", f"DTEND:{start + timedelta(hours=1):%Y%m%dT%H%M%S}"]
        else:
            nxt = date.fromisoformat(e["date"]) + timedelta(days=1)
            out += [f"DTSTART;VALUE=DATE:{d}", f"DTEND;VALUE=DATE:{nxt:%Y%m%d}"]
        label = ICS_LABEL.get(lang, ICS_LABEL["de"]).get(e["type"], e["type"])
        out += ["SUMMARY:" + z(f"{label}: {company}" + (f", {e['title']}" if e.get("title") else "")), "END:VEVENT"]
    return "\r\n".join(out + ["END:VCALENDAR"]) + "\r\n"


# ---------- Mails that probably belong to an application ----------
# Matched without AI: the sender or recipient domain of known contacts, or the company name in subject, addresses or text.
GENERIC_DOMAINS = re.compile(r"(?:^|\.)(?:gmail|googlemail|outlook|hotmail|live|yahoo|gmx|web|bluewin|icloud|me|proton|protonmail|"
                             r"jobs|jobup|linkedin|indeed|xing|stepstone|join|personio|smartrecruiters|greenhouse|lever|workday|myworkday)\.[a-z.]+$")
LEGAL = re.compile(r"&\s*(?:cie|co)\b\.?|\((.*?)\)|\b(?:ag|gmbh|sa|sagl|ltd|inc|llc|kg|schweiz|switzerland)\b\.?")
# "leider" and "unfortunately" mean a rejection, except in a sentence about a date, a call or missing papers that names no refusal
_SORRY = re.compile(r"\b(?:leider|unfortunately|regret)\b")
_REFUSAL = re.compile(r"\bnein\b|mitteilen|absag|\bander(?:e|en|er|em)? (?:kandidat|bewerb|person|entschieden)|anderweitig|besetzt|vergeben|"
                      r"nicht[^.!?]{0,60}(?:einladen|berucksichtig|weiter)|not (?:be able to )?(?:invite|select|mov|proceed|consider)|another (?:candidate|applicant)|been filled")
_PRACTICAL = re.compile(r"\btermin|\bslot|\buhr\b|(?:mon|diens|donners|frei|sams)tag|mittwoch|\b(?:mon|tues|wednes|thurs|fri)day|verschieb|verschoben|postpone|reschedul|"
                        r"erreich|reach you|fehl(?:t|en)\b|missing|anhang|attachment")
_REJECTED = re.compile(r"absage|nicht (?:weiter )?berucksichtig|anderen? (?:kandidat|bewerber)|not (?:to )?(?:move|proceed|continue)|other candidates")
_OFFER = re.compile(r"arbeitsvertrag|vertragsangebot|job offer|offer letter|employment contract")
_RECEIVED = re.compile(r"eingangsbestatigung|bewerbung[^.!?]{0,60}(?:eingegangen|erhalten)|(?:eingang|erhalt) (?:ihrer|deiner) bewerbung|received your application|"
                       r"application (?:has been|was) received")
_INVITE = re.compile(r"einlad|\bladen\b|\blade\b|invit")
_IF = re.compile(r"\b(?:falls|wenn|sofern|sollten?|ob|passt|passen|if|should|whether|ggf|gegebenenfalls|allenfalls|eventuell)\b")
_IF_FITS = re.compile(r"\b(?:falls|wenn|sofern|if)\b.*(?:profil|\bfits?\b|match|anforderung|shortlist)")
_INTERVIEW = re.compile(r"einladung|vorstellungsgesprach|interview|kennenlernen|invitation|invite you")
_NOTHING_NEW = re.compile(r"eingegangen|erhalten|verify your e-?mail|confirm your e-?mail|e-?mail-?adresse bestatigen|bestatigen sie ihre|passwor[dt]|account|konto|"
                          r"thank you for (?:your )?appl")


def fold(s):
    return unicodedata.normalize("NFKD", s.lower()).encode("ascii", "ignore").decode()


def _invites(sentence):
    """Does it invite now, not only "if your profile fits, we will invite you"?"""
    m = _INVITE.search(sentence)
    return bool(m) and not _IF.search(sentence[:m.start()]) and not _IF_FITS.search(sentence[m.end():])


def suggest_phase(text):
    """Phase a mail text suggests: rejected, offer, interview, replied or "" (confirmation of receipt, nothing new)."""
    t = fold(text)
    sentences = re.split(r"[.!?]", t)
    if _REJECTED.search(t) or any(_SORRY.search(x) and (_REFUSAL.search(x) or not _PRACTICAL.search(x)) for x in sentences):
        return "rejected"
    if _OFFER.search(t):
        return "offer"
    if _RECEIVED.search(t):  # confirmations often name the interview as a possible next step
        return "interview" if any(_invites(x) for x in sentences) else ""
    return "interview" if _INTERVIEW.search(t) else "" if _NOTHING_NEW.search(t) else "replied"


def mail_keys(company, letter_text, d, prof=None):
    """Company name without legal form (folded, at least 3 letters) and the mail domains of known contacts (without the user's own)."""
    name = re.sub(r"\W+$", "", " ".join(LEGAL.sub(" ", fold(company)).split()))
    m = re.search(r"^\*\*(?:Kontakt|Contact):\*\*(.*)$", letter_text, re.M)
    addrs = EMAIL.findall(m.group(1)) if m else []
    for e in d["events"]:
        if e["type"] in ("mail_in", "mail_out"):
            addrs += addresses(e)  # the other side only: the user may have several addresses
    domains = {a.split("@")[1].lower() for a in addrs} - {(prof or {}).get("email", "").lower().partition("@")[2]}
    return (name if len(name) >= 3 else ""), {x for x in domains if not GENERIC_DOMAINS.search(x)}


_NO_WORD = {i: " " for i in range(128) if not re.match(r"\w", chr(i))}
_FOUND = (None, {})  # (words of the company names, id of a mail -> (mail, those it contains)): the next request only reads new mails


def related(mails, apps, prof=None):
    """For each application (company, letter_text, log, since) the few mails new_mails has to look at. One pass over the
    words of all mails: searching every mail for every application takes minutes with a big mailbox."""
    global _FOUND
    by_word, by_domain, out = {}, {}, [[] for _ in apps]
    for i, (company, letter_text, d, _) in enumerate(apps):
        name, domains = mail_keys(company, letter_text, d, prof)
        if name:
            by_word.setdefault(max(name.translate(_NO_WORD).split(), key=len), []).append(i)
        for x in domains:
            by_domain.setdefault(x, []).append(i)
    words, since = frozenset(by_word), min((a[3] for a in apps), default="")
    before, hits = _FOUND, {}
    old = before[1] if before[0] == words else {}
    for m in mails:
        if m["date"] < since:
            break
        known = old.get(id(m))
        found = known[1] if known and known[0] is m else words.intersection(m["search"].translate(_NO_WORD).split()) or ()
        hits[id(m)] = (m, found)
        if found or not by_domain.keys().isdisjoint(m["domains"]):
            for i in {i for w in found for i in by_word[w]} | {i for x in m["domains"] for i in by_domain.get(x, ())}:
                out[i].append(m)
    _FOUND = (words, hits)
    return out


def new_mails(mails, company, letter_text, d, since="", prof=None, limit=10):
    """Mails from the Thunderbird index (newest first) since sending that probably belong to this application and are
    not in the log yet, each with the phase it suggests ("" for own mails and confirmations)."""
    prof = prof or {}
    name, domains = mail_keys(company, letter_text, d, prof)
    if not name and not domains:
        return []
    word = re.compile(rf"(?<!\w){re.escape(name)}(?!\w)") if name else None
    have = {(e["date"], e["time"], e["title"]) for e in d["events"]}
    out = []
    for m in mails:
        if since and m["date"] < since:
            break
        if (m["date"], m["time"], clean_title(m["subject"])) in have:
            continue
        if not domains.isdisjoint(m["domains"]) or (word and name in m["search"] and word.search(m["search"])):
            out.append({**{k: m[k] for k in ("token", "date", "time", "folder", "from", "subject")},
                        "phase": "" if userprofile.own_mail(prof, m["from"]) else suggest_phase(m["search"])})
            if len(out) >= limit:
                break
    return out


if __name__ == "__main__":  # self-test: round trip Markdown <-> data, both languages, .eml
    from datetime import datetime, timezone
    d = {"events": [{"date": "2026-11-10", "time": "", "type": "status", "title": "Abgeschickt", "text": ""},
                    {"date": "2026-11-12", "time": "14:30", "type": "mail_in", "title": "Einladung · Gespräch",
                     "text": "Hallo\n# no heading\n## Notizen\nLine"}],
         "preparation": "### Questions\n- Why us?", "notes": "free"}
    for lang in ("de", "en"):
        md = render("Company, Title", d, lang)
        r = parse(md)
        assert r["lang"] == lang and [e["date"] for e in r["events"]] == ["2026-11-12", "2026-11-10"], r
        assert r["events"][0]["text"] == d["events"][1]["text"] and r["events"][0]["title"] == "Einladung - Gespräch", r["events"][0]
        assert r["events"][0]["type"] == "mail_in" and r["preparation"] == "### Questions\n- Why us?" and r["notes"] == "free", r
        assert parse(render("x", r, lang)) == r
    assert "### 2026-11-12 14:30 · Mail in · " in render("x", d, "en") and "## Events" in render("x", d, "en")
    import random
    rnd = random.Random(1)  # whatever stands in the texts comes back, in both languages
    nasty = ["## Events", "## Ereignisse", "## Notes", "## Notizen  ", "## Preparation", "## Vorbereitung", "## Notes on salary", "\\## Notes", "\\\\## Notizen", "# x", "\\# x",
             "```", "~~~", "", "### 2026-11-12 14:30 · Mail in · fake", "### 2026-11-12 9:30 · Call", "# Log: x", "text · dot", "  ## Notes", "---", "ü €"]
    clean = lambda: "\n".join(rnd.choices(nasty, k=rnd.randint(0, 7))).strip()
    for i in range(3000):
        lang = ("de", "en")[i % 2]
        d = {"events": [{"date": f"2026-11-{20 - n}", "time": "", "type": rnd.choice(TYPES), "title": "t", "text": clean()} for n in range(rnd.randint(0, 3))],
             "preparation": clean(), "notes": clean(), "lang": lang}
        assert parse(render("x", d, lang)) == d, (d, render("x", d, lang))
        lines = render("x", d, lang).splitlines()  # edited by hand: no line gets lost, and the second save changes nothing
        lines.insert(rnd.randint(1, len(lines)), "mine")
        lines.insert(rnd.randint(1, len(lines)), rnd.choice(nasty))
        p = parse("\n".join(lines))
        assert parse(render("x", p, p["lang"])) == p and "mine" in str(p), (lines, p)
    assert parse(render("x", {"notes": "a\r\n## Events\r\nb\r## Notes"}))["notes"] == "a\n## Events\nb\n## Notes"
    p = parse("\ufeff# Log: A\n\nintro\n\n## Events\n\nlead\n\n### 2026-11-20 9:30 · Appointment · Interview\nat 10\n\n### 2026-11-19 · Call · Anna\nhi\n\n### 2026-11-31 · Note · typo\n\n"
              "## Preparation\np\n\n## Notes\nmine\n## Events\nmeetup friday\n")
    assert [(e["time"], e["type"], e["title"], e["text"]) for e in p["events"]] == [("09:30", "appointment", "Interview", "at 10"), ("", "note", "Call: Anna", "hi\n\n### 2026-11-31 · Note · typo")], p
    assert (p["preparation"], p["notes"], p["lang"]) == ("p", "intro\n\nlead\n\nmine\n## Events\nmeetup friday", "en") and parse(render("A", p, "en")) == p, p
    assert parse("# Verlauf: A\n\n## Ereignisse\n\n## Notizen\n\n## Notes on salary\n")["lang"] == "de"
    old = "# Log: A\n\n## Events\n\n### 2026-11-12 14:30 · Mail in · Hi\nFrom: a@b.ch\n\n\\# x\n\\## Notes\n\n## Preparation\n\n### Q\n# y\n\n## Notes\n\n\\# z\n"  # written before 0.8.3
    assert parse(old) == {"events": [{"date": "2026-11-12", "time": "14:30", "type": "mail_in", "title": "Hi", "text": "From: a@b.ch\n\n# x\n## Notes"}],
                          "preparation": "### Q\n# y", "notes": "\\# z", "lang": "en"} and render("A", parse(old), "en") == old, parse(old)
    assert eml("From: Max Muster <max@x.ch>\nSubject: A\n\nx", {"email": "max@x.ch"})["type"] == "mail_out"
    m = eml("From: Anna <anna@firma.ch>\nTo: max@x.ch\nSubject: Invitation\nDate: Thu, 12 Nov 2026 14:30:00 +0100\n"
            "Content-Type: text/plain; charset=utf-8\n\nHello\n")
    assert m["type"] == "mail_in" and m["date"] == "2026-11-12" and m["title"] == "Invitation" and "Hello" in m["text"], m
    body8 = "Grüsse aus Zürich, 100 €"
    for charset, data in (("utf-8", body8.encode()), ("x-unknown", body8.encode()), ("windows-1252", body8.encode("cp1252"))):
        m = eml(b"From: Anna <a@b.ch>\r\nSubject: Gr\xc3\xbcsse\r\nContent-Type: text/plain; charset=" + charset.encode() + b"\r\nContent-Transfer-Encoding: 8bit\r\n\r\nline1\r\n" + data)
        assert m["text"] == "From: Anna <a@b.ch>\nTo: \n\nline1\n" + body8 and m["title"] == "Grüsse", (charset, m)
    raw = (b"From: a@b.ch\nSubject: S\nDate: Thu, 12 Nov 2026 19:09:00 -0000\nContent-Type: text/html\n\n<style>p{color:red}</style><p>M&uuml;ller AG l&auml;dt Sie zum "
           b"Vorstellungsgespr&auml;ch ein</p>")
    m, i = eml(raw), thunderbird._parse(raw, 0, 0, "x", datetime.fromtimestamp(0, timezone.utc))
    assert (m["date"], m["time"], m["title"]) == (i["date"], i["time"], i["subject"]) and m["text"].endswith("\n\nMüller AG lädt Sie zum Vorstellungsgespräch ein"), (m, i)
    assert [x["phase"] for x in new_mails([i], "Müller AG", "", {"events": []})] == ["interview"]
    s = summary({"events": [{"date": "2099-01-01", "time": "09:00", "type": "appointment", "title": "G", "text": ""}]}, "2026-11-01")
    assert s["next"]["date"] == "2099-01-01" and s["last"] == "2026-11-01", s
    assert contact_mail("**Kontakt:** Anna Muster, anna@firma.ch", {"events": []}) == "anna@firma.ch"
    assert contact_mail("**Kontakt:** keiner", {"events": [{"type": "mail_in", "text": "From: x <noreply@jobs.ch>\nTo: me@x.ch\n\nHi"},
                                                         {"type": "mail_in", "text": "From: HR <hr@firma.ch>\n\nHi"}]}) == "hr@firma.ch"
    assert suggest_phase("Leider müssen wir Ihnen mitteilen") == "rejected" and suggest_phase("Einladung zum Vorstellungsgespräch") == "interview"
    assert suggest_phase("Wir haben Ihre Bewerbung erhalten") == "" and suggest_phase("Rückfrage zu Ihrem Lebenslauf") == "replied"
    for text in ("From: x@y.ch\nVon: z", "Von: Anna <hr@firma.ch>\n\nHi", "Anna Muster, hr@firma.ch\n\nHi", "me@x.ch an hr@firma.ch"):
        assert contact_mail("", {"events": [{"type": "mail_in", "text": text}]}, {"email": "me@x.ch"}) == ("x@y.ch" if "x@y" in text else "hr@firma.ch"), text
    assert mail_keys("", "", {"events": [{"type": "mail_out", "text": "An: hr@firma.ch\n\nHi"}]})[1] == {"firma.ch"}
    for text, phase in (("Leider nein", "rejected"), ("Leider können wir Sie nicht zu einem Vorstellungsgespräch einladen.", "rejected"),
                        ("Unfortunately we are unable to offer you an interview at this time.", "rejected"), ("We regret that we cannot invite you to an interview.", "rejected"),
                        ("Leider können wir Ihnen die Stelle nicht anbieten.", "rejected"), ("Unfortunately, we won't be moving forward with your application.", "rejected"),
                        ("Unfortunately your application has not been successful", "rejected"),
                        ("Wir haben Ihre Bewerbung erhalten. Gerne laden wir Sie zu einem Vorstellungsgespräch ein.", "interview"),
                        ("We have received your application. We would like to invite you to an interview, please tell us if Monday suits you.", "interview"),
                        ("We have received your application. We will invite you to an interview if your profile fits.", ""),
                        ("Leider konnte ich Sie telefonisch nicht erreichen, bitte rufen Sie zurück", "replied"), ("Ihre Bewerbung konnten wir leider nicht berücksichtigen", "rejected"), ("Die Stelle ist leider bereits besetzt", "rejected"),
                        ("Ihre Bewerbung haben wir erhalten. Leider haben wir uns für eine andere Person entschieden.", "rejected"),
                        ("Unfortunately, we have decided to move forward with another candidate", "rejected"), ("We regret to inform you", "rejected"),
                        ("Thank you for your application. Unfortunately you were not selected for an interview.", "rejected"),
                        ("Bewerbung ist eingegangen. Passt Ihr Profil, laden wir Sie zu einem Vorstellungsgespräch ein", ""),
                        ("We have received your application. If it fits, we will invite you to an interview.", ""),
                        ("Wir haben Ihre Bewerbung erhalten und laden Sie zum Vorstellungsgespräch ein", "interview"),
                        ("Thank you for your application. We would like to invite you to an interview", "interview"),
                        ("Einladung zum Vorstellungsgespräch. Bitte wählen Sie einen Termin. Leider ist am Montag kein Termin frei.", "interview"),
                        ("Einladung zum Interview: leider ist Montag schon weg, bitte einen anderen Tag wählen", "interview")):
        assert suggest_phase(text) == phase, (text, suggest_phase(text))
    for company, name in (("Bank Julius Bär & Co. AG", "bank julius bar"), ("Müller GmbH & Co. KG", "muller"), ("Yahoo!", "yahoo"), ("Foo S.A.", "foo s.a")):
        assert mail_keys(company, "", {"events": []})[0] == name, mail_keys(company, "", {"events": []})
        hit = {"token": "", "date": "2026-11-14", "time": "", "folder": "", "from": "", "subject": "", "domains": [], "search": fold(f"Ihre Bewerbung bei {company} in Bern")}
        assert len(new_mails(related([hit], [(company, "", {"events": []}, "")])[0], company, "", {"events": []})) == 1, company
    both = {"events": [{"type": "mail_in", "text": "From: a@nordwind.example\nTo: max@muster-privat.ch\n\nx"}, {"type": "mail_out", "text": "From: max@muster-privat.ch\nTo: b@sudwind.example\n\nx"}]}
    assert mail_keys("", "", both)[1] == {"nordwind.example", "sudwind.example"}
    assert mail_keys("Nordwind Systems AG", "**Kontakt:** hr@nordwind.example, x@gmail.com", {"events": []}) == ("nordwind systems", {"nordwind.example"})
    mail = lambda day, frm, subj, text, to="me@x.ch": {"token": day + subj, "date": day, "time": "10:00", "folder": "INBOX", "from": frm,
                                                       "to": to, "subject": subj, "domains": thunderbird.domains(frm, to), "search": fold(f"{subj} {frm} {to} {text}")}
    box = [mail("2026-11-14", "Anna <anna@nordwind.example>", "Termin", "Einladung zum Interview"),
           mail("2026-11-13", "jobs.ch <noreply@jobs.ch>", "Bewerbung", "Ihre Bewerbung bei Nordwind Systems ist eingegangen"),
           mail("2026-11-12", "Shop <news@shop.ch>", "Sale", "nothing about nordwindsurfing"),
           mail("2026-11-11", "Me <me@x.ch>", "Bewerbung", "Anbei", to="hr@nordwind.example"),
           mail("2026-10-01", "Anna <anna@nordwind.example>", "Alt", "vor dem Senden")]
    log = {"events": [{"date": "2026-11-11", "time": "10:00", "title": "Bewerbung", "type": "mail_out", "text": ""}]}
    hits = new_mails(box, "Nordwind Systems AG", "**Kontakt:** hr@nordwind.example", log, "2026-11-10", {"email": "me@x.ch"})
    assert [(h["subject"], h["phase"]) for h in hits] == [("Termin", "interview"), ("Bewerbung", "")], hits
    apps = [("Nordwind Systems AG", "**Kontakt:** hr@nordwind.example", log, "2026-11-10"), ("Andere GmbH", "", {"events": []}, "")]
    for _ in range(2):  # the second time from _FOUND
        near = related(box, apps, {"email": "me@x.ch"})
        assert near[1] == [] and len(near[0]) < len(box) and new_mails(near[0], *apps[0], {"email": "me@x.ch"}) == hits, near
    logged = parse(render("x", {"events": [{"date": "2026-11-14", "time": "10:00", "type": "mail_in", "title": "A ·  B", "text": ""}]}))
    assert not new_mails([mail("2026-11-14", "Anna <anna@nordwind.example>", "A ·  B", "")], "Nordwind", "", logged), logged  # stored as "A - B"
    cal = ics([("A, B AG", {"date": "2026-11-20", "time": "10:00", "type": "appointment", "title": "Gespräch"}), ("C", {"date": "2026-11-21", "time": "", "type": "deadline", "title": ""})])
    assert "DTSTART:20261120T100000\r\nDTEND:20261120T110000" in cal and "SUMMARY:Bewerbung: A\\, B AG\\, Gespräch" in cal and "DTEND;VALUE=DATE:20261122" in cal, cal
    assert mail_answer("SUBJECT: Bewerbung\n\nGuten Tag", {}) == {"subject": "Bewerbung", "body": "Guten Tag"}
    from datetime import date as _d
    s0 = {"next": None, "last": "2026-01-01"}
    assert ghosted("sent", s0, _d(2026, 2, 1)) and not ghosted("sent", s0, _d(2026, 1, 20))
    assert not ghosted("interview", s0, _d(2026, 3, 1)) and not ghosted("sent", {**s0, "next": {"date": "2026-03-01"}}, _d(2026, 3, 1))
    print("ok")
