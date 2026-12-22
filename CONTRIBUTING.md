# Contributing

Thanks for helping. A few things keep the project easy to work on.

## Principles

- **No build step, no dependencies.** The server uses the Python standard library only. The page uses plain
  JavaScript (only the installers in `packaging/` are built); the few libraries (CodeMirror 5, marked, DOMPurify, fonts) are stored in `vendor/`. Please keep it so.
- **Your data stays local.** The server only listens on `127.0.0.1`. Nothing may load from or send to the internet
  except the AI provider the user chose and the job portals of the job search.
- **Stored formats do not change.** Folder names, file names and JSON keys in the data folder are German and stay
  so (see [docs/format.md](docs/format.md)). Code, comments, prompts and the API are English. Every interface text
  goes into `i18n.js` in German and English.
- **Untrusted text is never trusted HTML.** Postings, mails and AI answers can contain anything. Render markdown only
  through `md()` in `app.js` (DOMPurify), and give agentic AI runs only the tools and paths they need.

## Running the tests

```sh
python3 tests/run.py         # self-tests of all modules plus an API test with a demo folder and a mock AI
python3 tests/run.py --ui    # plus a browser test (needs node and chromium)
```

To click through the onboarding as a new user (welcome screen, then "First steps" in the Profile tab), run
`python3 tests/onboarding.py` (`--en` for English, `--keep` keeps the temporary folder). It starts a board with an
empty temporary config and data folder on a free port and opens the browser; Ctrl+C quits and deletes everything.

GitHub Actions runs the tests on every push, on Linux and Windows (`.github/workflows/test.yml`). The tests never touch your own data or settings. Every Python module also has its own self-test:
`python3 <module>.py` prints `ok`.

## Screenshots and the demo GIF

They come from made-up demo data, never from real applications:

```sh
python3 tests/demo.py /tmp/demo
APPLICATION_BOARD_CONFIG=$(mktemp -d) APPLICATION_BOARD_ROOT=/tmp/demo HOME=$(mktemp -d) python3 server.py 8899 &
node tests/screenshots.mjs 8899 chromium /tmp/shots
magick -delay 260 -loop 0 /tmp/shots/{letters,new,jobsearch,next,pipeline,statistics}.png -resize 960x -colors 96 -layers Optimize docs/demo.gif
```

## Where things are

| File | Task |
|---|---|
| `packaging/` | `build.py` builds the installer for the current system (`python3 packaging/build.py`), `windows.iss` is the Windows one. GitHub Actions builds all of them for a release, or by hand with the workflow "installers" |
| `install.py` | Shortcut in the app menu (Linux), start menu and desktop (Windows) or on the desktop (macOS) |
| `server.py` | HTTP server (standard library), route tables `GET`/`POST`, background jobs with cancel, security check and headers |
| `storage.py` | Config folder, atomic writes, backups and versions, helper programs (LibreOffice, Poppler) |
| `ai.py` | AI providers: Claude Code, Anthropic, OpenAI-compatible, Gemini, command |
| `guide.py` | AI guide for the setup: prompt with the current state, proposals checked before the page shows them |
| `userprofile.py`, `profile.js` | Profile from the data folder (neutral defaults, validated saving, AI suggestions for profile, style and CV), Profile tab |
| `templates.py` | Generates cover letter and CV templates (standard library only, CV from `profile/cv.md`), checks them and renders PDF previews; stored in `profile/templates/` |
| `documents.py` | Profile documents: upload, linked folders, text extraction for the AI (cache in `profile/.textcache/`) |
| `finalizing.py`, `finalize.py` | Word/PDF from the template and the checks. `finalize.py` also works on the command line: `python3 finalize.py "<company>" --company-short X --repo-root <data folder>` |
| `layout.py` | Folder, file and key names of a data folder; reads and writes the German layout of the first versions |
| `job_history.py` | URL normalization and history of the job search (also a command line tool) |
| `sources.py` | Sources of the job search: catalogue of portals, company feeds, generic reader for own sources (RSS/Atom, JSON, web pages) |
| `jobsearch.py` | Job search (prefilter, run), rating, result file, "still open?" check, drafting an application |
| `pipeline.py`, `pipeline.js` | Pipeline, dossier, interview preparation |
| `thunderbird.py` | Mail index from the local Thunderbird profile, read only |
| `penguinmail.py` | Mail index from the local Penguin Mail store (SQLite), read only |
| `learnings.py`, `learnings.js` | Feedback history and learnings |
| `index.html`, `app.js`, `app.css`, `i18n.js` | Interface (CodeMirror 5, marked and DOMPurify from `vendor/`); all texts in `i18n.js` |
| `mcp_server.py` | MCP server over stdio for Claude Desktop, Claude Code and other MCP clients |
| `example/de`, `example/en` | Starting content of a new data folder |
| `vendor/` | CodeMirror 5, marked, DOMPurify and the fonts, stored locally |
| `tests/` | `run.py` (self-tests, API test with demo data and a mock AI), `ui_smoke.mjs` (browser test), `demo.py` and `screenshots.mjs` (made-up data for the screenshots), `onboarding.py` (try the first start with temporary folders) |

The server routes are the `GET` and `POST` tables at the end of
`server.py`; background jobs go through `start_job()` and the page waits for them with `waitJob()` in `app.js`.

## Pull requests

- One topic per pull request, with a short description of what changes for the user.
- Run `python3 tests/run.py --ui` before you open it; add a check for new behavior.
- Keep the job portals polite: no login, no captcha workarounds, pauses between requests.
