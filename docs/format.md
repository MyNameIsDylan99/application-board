# File formats

Everything the board knows lives in plain files in your data folder. You can edit all of them by hand; the board
reads them again on the next refresh. Inside letters, logs and job search files German and English labels are both
accepted. Data folders of the first versions use German folder, file and key names (see "Old data folders" at the end).

## Data folder

App and data are separate. This repository contains only general code; everything personal lives in the data folder:

```
<data folder>/
  application-board.json           # profile: name, town, e-mail, file names, writing rules, the paths below
  profile/
    documents/<category>/          # uploaded certificates, CVs, diplomas, letters (cvs, certificates, diplomas, letters, other)
    profile.md                     # your CV as text: the only source of facts for the AI
    style.md                       # writing style
    search-profile.md              # search fields (**1. Name.** … Search terms: …), commuting distance, exclusions
    grading.md                     # grading scale A/B/C of the job search
    cv.md                          # CV content: # title, ## section, ### period | title | place, - point
    templates/                     # generated and uploaded Word templates (created by the app)
  applications/
    <company>/
      letter_<X>.md                # job info, requirements mapping, then the letter under "# Cover Letter" or "# Bewerbungsschreiben"
      log_<X>.md                   # pipeline: events, preparation, notes (created by the app)
      CL_<name>_<company>_MMYY.docx/.pdf   # created by finalizing
    _review/                       # state.json (status, phase, feedback), feedback_log.jsonl, backups/ (created by the app)
    _jobsearch/                    # jobsearch_<date>.md runs, history.jsonl, postings.json, search.json (search fields, places, ...)
```

## Profile: `application-board.json`

Example in `example/`, fields and defaults in `userprofile.py`.

| Field | Purpose |
|---|---|
| `name`, `email` | Appear like this in the Word template and serve as anchors when finalizing; also mark your own mails as "mail out" |
| `town` | Your town, shown after the title in the CV header |
| `phone`, `address`, `photo`, `signature` | Phone, address, photo and signature for templates; photo and signature as paths in the data folder |
| `templates` | Chosen Word templates `{"cover_letter": "...", "cv": "..."}`; empty means automatic |
| `document_folders` | Existing folders that count as documents (`[{"path": "Certificates", "category": "certificates"}]`), read only |
| `file_names` | Pattern for cover letter and CV, placeholders `{name}`, `{company}`, `{mmyy}` |
| `rules` | Writing rules that go into every AI prompt |
| `swiss_ss` | Swiss spelling: replace "ß" with "ss" in AI texts |
| `rule_check` | Rule check in the editor: `{"words_min": 300, "words_max": 350, "chars": ["ß", " - "]}`; 0 or empty means no check |
| `files` | Where profile, style, search profile, grading scale and CV content live (relative to the data folder) |

Which Word template finalizing uses:

- It uses the Word template chosen under Profile → Templates (`templates` in `application-board.json`).
- If none is chosen, it uses the most recently changed earlier file that matches the file name pattern, in the language of the letter.
- You can generate a cover letter template there from your details.
- Without a CV template, only the cover letter is created.

## Application letter: `applications/<company>/letter_<X>.md`

One folder per company, one file per application. The file name must start with `letter`. The file
has three parts; only the third one is the letter that goes into the Word template.

```markdown
# Infos zur Jobausschreibung          (or: # Job posting)
**Titel:** Junior Developer (80–100%)  (or: **Title:**)
**Firma:** Example Ltd                 (or: **Company:**)
**Kontakt:** Anna Example, anna@example.com   (or: **Contact:**; an e-mail here is used for follow-up mails)
**Link:** [jobs.ch](https://www.jobs.ch/...)  (matches the score of the job search)

## Aufgaben / ## Tasks
- ...

## Anforderungen / ## Requirements
- ...

# Requirements & Skills Mapping
**Requirement from the posting**
- the evidence from your profile, or the gap

# Bewerbungsschreiben                  (or: # Cover Letter)

Your Name
Street, Town
phone, e-mail

Company
Address

Bern, 14. November 2026                (Town, date: finalizing sets it to today)

**Bewerbung als Junior Developer**     (subject in bold; added from the title when missing)

Sehr geehrte Frau Example              (salutation)

Paragraph one ...

Paragraph two ...

Freundliche Grüsse
Your Name                              (must be the name from your profile)
```

The language of the letter (German or English) is detected from the heading and the salutation. It decides the date
format, the subject line and which earlier Word file is used as the template.

## Log of a sent application: `applications/<company>/log_<X>.md`

Created by the board when you mark a letter as sent. Events are newest first.

```markdown
# Verlauf: Example Ltd, Junior Developer      (or: # Log: ...)

## Ereignisse                                 (or: ## Events)

### 2026-11-20 10:00 · Termin · Interview with Anna Example
### 2026-11-12 09:14 · Mail rein · Invitation to an interview
From: Anna Example <anna@example.com>

Thank you for your application ...

## Vorbereitung                               (or: ## Preparation)
...

## Notizen                                    (or: ## Notes)
...
```

Event types: `Mail in` (Mail rein), `Mail out` (Mail raus), `Appointment` (Termin), `Deadline` (Frist), `Note` (Notiz),
`Status`. A file keeps the language it was created in; the API uses the ids `mail_in`, `mail_out`, `appointment`,
`deadline`, `note`, `status`.

Editing by hand: an event starts with `### YYYY-MM-DD` or `### YYYY-MM-DD HH:MM`, then ` · type · title`. An unknown type becomes a
note with the type in its title. Text before the first event or the first section moves to the notes. The board writes a
backslash before lines in your text that would otherwise count as structure (`\## Notes`); it does not show it.

## Job search result: `applications/_jobsearch/jobsearch_<date>.md`

```markdown
# Stellensuche 2026-11-14                     (or: # Job search ...)

**Quellen:** jobs.ch (12)                      (any **Label:** lines form the header)

## A, passt direkt                            (sections starting with A, B, C or ? followed by , or :; ? = not rated)

### Junior Developer bei Example Ltd, Bern `NEU`     (or: ... at ..., `NEW`)
- **Firma:** Example Ltd                      (or: **Company:**; without these two lines, as in older files,
- **Ort:** Bern                               (or: **Place:**;   company and place are read from the heading)
- **Link:** https://...
- **Wertung:** 9/10                           (or: **Score:**)
- **Dafuer:** ...                             (or: **Pros:**)
- **Luecken:** ...                            (or: **Gaps:**)
- **Hinweis:** `SCHON BEWORBEN`, ...          (or: **Note:** `ALREADY APPLIED`)

## Aussortiert                                (any other section is shown as text below the cards)
```

## State files written by the board

| File | Content |
|---|---|
| `applications/_review/state.json` | per letter: `status` (`open`, `final`, `sent`, `archived`), `phase` (`sent`, `no_reply`, `replied`, `interview`, `offer`, `rejected`), `feedback`, `answer`, `since`, `files`, `hints`, `claude_session` |
| `applications/_review/feedback_log.jsonl` | one line per feedback round |
| `applications/_review/learnings_state.json` | up to which round the learnings were evaluated |
| `applications/_review/backups/` | versions of letters (shown under "Earlier versions"), profile files and memories, and Word files you edited before finalizing replaced them; `written.txt` lists the hashes of the Word files the board wrote itself |
| `applications/_jobsearch/search.json` | job search settings: fields with search terms, places, `sources` (id of the catalogue in `sources.py`: on or off), `custom_sources`, `companies` ... |
| `applications/_jobsearch/history.jsonl` | every job shown so far, to mark new ones; links without tracking parameters |
| `applications/_jobsearch/ratings.json` | rating per posting link, also of rejected jobs, so that no job is rated twice; rated again when the search profile, the grading scale, the region, the writing rules or the language change. The newest 3000; deleting it is safe |
| `applications/_jobsearch/postings.json` | result of "Still open?" per posting link |
| `application-board.json` | your profile, see above |

## Old data folders

Data folders created by the first versions (up to 0.5) use German names. The board recognises them by `Bewerbungen/` or
`bewerbungs-board.json` and keeps them in that format; `layout.py` has the complete tables.

| English layout | German layout |
|---|---|
| `application-board.json` | `bewerbungs-board.json` (keys such as `ort`, `regeln`, `dateiname` with `{firma}`) |
| `profile/`, `profile/documents/cvs/` ... | `Profil/`, `Profil/Dokumente/Lebenslaeufe/` ... |
| `applications/<company>/letter_<X>.md`, `log_<X>.md` | `Bewerbungen/<company>/Bewerbungsschreiben_<X>.md`, `Verlauf_<X>.md` |
| `applications/_review/state.json` | `Bewerbungen/_Review/review.json` (values `offen`, `abgeschickt`, `gespraech` ...) |
| `applications/_jobsearch/search.json`, `history.jsonl`, `postings.json`, `ratings.json` | `Bewerbungen/_Stellensuche/suche.json`, `verlauf.jsonl`, `status.json`, `bewertungen.json` |
