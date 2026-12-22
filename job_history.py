#!/usr/bin/env python3
"""History of the job search (applications/_jobsearch/history.jsonl; Bewerbungen/_Stellensuche/verlauf.jsonl in the
German layout, see layout.py).

Purpose: normalise URLs the same way every time and make the comparison against earlier findings
deterministic. Done by hand, every run tends to make the same mistake: the same posting once with and once
without "www." or with a tracking parameter, so it counts as new again and the NEW marker loses its value.

Usage
-----
  python job_history.py known <data-root>
      Prints all known normalised URLs, one per line.

  python job_history.py check <data-root> <urls.txt>
      Reads candidate URLs (one per line) and prints "NEW <url>" or "KNOWN <url>" for each.

  python job_history.py append <data-root> <jobs.json> [YYYY-MM-DD]
      jobs.json is a list of objects with url, company, title, note (grade). The date found defaults to today; it
      can be given as third argument, per entry in the field "found" or for all in the dict field "date".
      The German field names (firma, titel, gefunden, stellen, datum) work too.
      Only grades A, B, C or ? (not rated) are added; rejected postings stay out, otherwise they would count as known
      and never show up as new again. Known URLs are skipped. Output: number of lines appended.

The German subcommands bekannt / pruefen / anhaengen still work (with German output) for existing scripts.
Stored fields: url, company, title, note, found (German keys in folders of the German layout).
"""

import json
import re
import sys
from datetime import date
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))  # also when called from a skill in another folder
import layout  # noqa: E402

GRADES = {"A", "B", "C", "?"}

# Same rule as normUrl in app.js, tests/links.json checks both.
LINK = re.compile(r"(?:[a-z][a-z0-9+.-]*:)?//([^/?#]*)([^?#]*)\??([^#]*)", re.I)
TRACKING = re.compile(r"(?:(?:utm|pk|mtm|hsa)_.*|trk|trkinfo|trackingid|refid|referrer|referer|source|src|gh_src|lever-source|lever-origin|[gdy]clid|gbraid|wbraid|"
                      r"fbclid|msclkid|igshid|li_fat_id|mc_cid|mc_eid|mkt_tok|sessionid|jsessionid|phpsessid|tk|_hsenc|_hsmi|_ga|_gl)$", re.I)
PORTAL = re.compile(r"(?:^|\.)(?:jobs\.ch|jobup\.ch|job-room\.ch|swissdevjobs\.ch|linkedin\.com|jobs\.express|arbeitnow\.com|himalayas\.app|jobicy\.com|"
                    r"remoteok\.com|weworkremotely\.com|workwithindies\.com|remotegamejobs\.com)$")  # the job is in the path there


def normalize(url: str) -> str:
    """https, without www., fragment, trailing slash and tracking parameters; the other parameters sorted, because many
    careers pages have the job id there (?gh_jid=1). On the portals the whole query goes, except the job a search page shows."""
    url = url.strip()
    if not url:
        return ""
    host, path, query = (LINK.match(url) or LINK.match("https://" + url)).groups()
    host = host.lower().removeprefix("www.")
    names = [(p, p.split("=")[0]) for p in query.split("&") if p]
    if PORTAL.search(host):
        keep = [] if re.search(r"/(?:detail|view)/", path) else [p for p, k in names if re.fullmatch(r"(?:current)?jobid", k, re.I)]
    else:
        keep = [p for p, k in names if not TRACKING.match(k)]
    return f"https://{host}{path.rstrip('/')}" + ("?" + "&".join(sorted(keep)) if keep else "")


def history_path(root: str) -> Path:
    return layout.get(root).history


def known(root: str) -> set:
    return {normalize(e["url"]) for e in layout.get(root).read_jsonl("history") if e.get("url")}


def append(root: str, jobs: list, found: str) -> int:
    seen = known(root)
    new = []
    for s in jobs:
        s = layout.translate(s, layout.FILE_KEYS["history"], {})  # German input fields (firma, titel, gefunden) too
        grade = str(s.get("note", "")).strip().upper()
        if grade not in GRADES:
            print(f"Skipped (grade {grade or 'missing'} instead of A/B/C/?): {s.get('url')}", file=sys.stderr)
            continue
        url = normalize(s.get("url", ""))
        if not url or url in seen:
            continue
        seen.add(url)
        new.append({"url": url, "company": s.get("company", ""), "title": s.get("title", ""),
                    "note": grade, "found": s.get("found") or found})
    if new:
        layout.get(root).append_jsonl("history", new)
    return len(new)


GERMAN = {"bekannt": "known", "pruefen": "check", "anhaengen": "append"}


def main() -> int:
    if len(sys.argv) < 3:
        print(__doc__)
        return 1
    command, root = sys.argv[1], sys.argv[2]
    german = command in GERMAN
    command = GERMAN.get(command, command)
    if command == "known":
        for url in sorted(known(root)):
            print(url)
    elif command == "check":
        seen = known(root)
        for line in Path(sys.argv[3]).read_text(encoding="utf-8").splitlines():
            url = normalize(line)
            if url:
                word = ("BEKANNT" if german else "KNOWN") if url in seen else ("NEU" if german else "NEW")
                print(f"{word} {url}")
    elif command == "append":
        data = json.loads(Path(sys.argv[3]).read_text(encoding="utf-8"))
        jobs = data if isinstance(data, list) else data.get("jobs", data.get("stellen", []))
        found = date.today().isoformat()
        if isinstance(data, dict) and (data.get("date") or data.get("datum")):
            found = data.get("date") or data["datum"]
        if len(sys.argv) > 4:
            found = sys.argv[4]
        n = append(root, jobs, found)
        print(f"{n} Zeilen angehaengt" if german else f"{n} lines appended")
    else:
        print(__doc__)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
