# Changelog

## Unreleased

Fixes from an audit of the whole code.

- Typed text is kept: when you go on typing during a save, when a save fails or conflicts, in application logs and profile texts, and when you switch letters or the data folder. `Ctrl+S` also saves profile texts and logs. A conflict offers a button to discard and reload.
- Data files: a broken JSON file is reported by name and never overwritten. The data folder cannot be switched while a job runs. A failed AI round restores the letter. Edited Word files are backed up before "Create PDF" replaces them, and new templates and memories no longer replace old ones.
- API keys are only sent to the provider they were saved for.
- Application log: saving keeps text the board does not know, such as headings inside notes. The Progress page is much faster with many mails. Rejections, confirmations and invitations are told apart more reliably, and nothing moves to "no reply" while mails are still loading.
- Job search: links keep the job id and drop only tracking parameters, ratings are reused until the profile, wage range or scale changes, and stopping works at once. The Claude Code job search no longer has a shell.
- Dialogs, lists and fields work with keyboard and screen readers, and text on the accent colour is readable in every theme.
- Create PDF: more date forms, and LibreOffice is stopped when it hangs.
- Updates: a failed update puts the old files back.
- Windows setup: while Claude Desktop uses the board, setup asks to quit it and leaves the installed version untouched, also when setup is cancelled.

## 0.8.2

- Settings → General → Restart the board (with advanced options on), for developing: checks that the changed server code loads, restarts and reloads the page.
- `python3 server.py --background` runs the board without a terminal; messages go to `board.log` in the config folder. The shortcut of `install.py` starts it that way (run `python3 install.py` again to change an existing one).
- More mail programs. Outlook (classic, Windows), Apple Mail and Evolution: their mails are read locally for the log and matched to applications, and application mails open there with the PDFs attached. Gmail, Outlook.com, Outlook 365 and Yahoo Mail: the mail opens as a draft in the browser; they take no attachments that way and cannot be read. Settings → General → Mail app is now a list that shows which programs were found. Outlook and Apple Mail are not tested on a real machine yet.
- Search settings: an optional wage range (gross per year for full time). Jobs whose stated pay lies entirely outside are sorted out; jobs that state no pay stay in. The AI reads the pay from the posting while rating, and the card shows it. Pay data of jobs.ch, jobup.ch and pages with schema.org data is now passed on to the rating.
- Fixed: rejected and withdrawn applications counted as "in progress" on the Progress page.
- Progress, redesigned. Next: one card per topic, with date tiles and the button for the next step in the row. Overview: a colour per phase, and when something last happened on every card; the cards work with the keyboard. Agenda: grouped by month, with a month sheet that marks appointments and deadlines. Statistics: tiles, a bar with all phases, and bars by grade. Dossier: the phase as steps to click, the log as a timeline, types of entry as buttons with icons, rarely used actions in a menu.
- Fixed: the follow-up button under "Next" stayed disabled after the mail was drafted.
- Profile, redesigned. Details: grouped, with a picture tile for photo and signature (click or drop), one row per writing rule, a slider for the letter length, forbidden characters as tags and a live preview of the file names. Documents: a list with file types and picture previews, linked folders as rows. Profile text: a button per text with what it is for. Templates: small drawings of the layouts and a badge that says whether the template is ready. AI guide: a chat over the full height with suggested first messages. Unsaved details are marked, can be discarded, and the browser asks before closing the page.
- Fixed: the hints for file names named the placeholder `{firma}`, but only `{company}` is accepted, and the one for linked folders suggested a folder outside the data folder.
- Fixed: the sliding highlight (side rail, settings and profile navigation) blinked when it arrived.
- Installers for every release: a Windows setup, a disk image for Macs (Apple Silicon and Intel) and an AppImage for Linux. They bring Python and the PDF tools along and open no terminal window. LibreOffice is still separate. The Windows version updates itself as before; on macOS and with the AppImage the board offers the download, and the new version replaces the running old one when you start it. The zip and `install.py` stay for running it with your own Python.
- Without LibreOffice, "Create PDF" opens a dialog that explains how to install it, looks for it again and then goes on with the letter. Settings → General has the same button.
- Settings → General → Quit the board (`python3 server.py --quit` on the command line).
- Plain names: Pipeline is now "Progress" ("Fortschritt"), Knowledge is "What the AI learned" ("Was die KI gelernt hat"), Finalize is "Create PDF" ("PDF erstellen") and Commands is "Search" ("Suchen"). The search still finds the old names. Files, folders and the API are unchanged.
- Claude Code is also found outside the `PATH` (`~/.local/bin`, Homebrew). On Windows, helper programs are no longer started through `.cmd` files.
- Penguin Mail support: mails from the local Penguin Mail store (`mailrs.db`, read only, also the Flatpak and snap) are searched and matched to applications alongside Thunderbird's, without duplicates. "Open in Penguin Mail" opens the application and follow-up mails there; it takes only a mailto: link, so the PDFs have to be attached by hand (the board says which). The source tab "Thunderbird" is now "Mail app".
- Settings, General, Mail app: Automatic, Thunderbird or Penguin Mail, for where mails come from and where "Open in …" opens them. Automatic opens them in Thunderbird when it is set up, because it takes attachments, else in Penguin Mail.
- "Show PDFs in folder" next to an application mail opens the company folder, to attach the PDFs by hand.
- "Which AI do you have?" (Settings → AI providers): cards for Claude, ChatGPT, Gemini, free on my computer (Ollama) and none, each with the steps, a link to the key page and what it costs. "Connect" tests the AI and only then uses it for the tasks; a refused key or missing credit is explained. The full provider form is still there ("Add provider" with advanced options on).
- Fixed: OpenAI's current models refused every request (`max_tokens`), and short answers from OpenAI and Gemini could come back empty because their hidden thinking used up the limit. The defaults are now gpt-6.2-sol and gemini-3.8-flash; gpt-5 and gemini-2.5-flash are being retired.
- Simple by default: new users start without Vim mode, and Vim, key bindings, raw text and AI fine-tuning appear with Settings → General → Show advanced options. `Ctrl+K` finds them while they are hidden. Existing users keep both on.
- Fixed: without Vim mode the help, menus and tooltips no longer show keys that only work with it.
- Model lists from the provider: the model field (and the rating model of the job search) suggests what Anthropic, OpenAI-compatible providers and Gemini list, Claude Code offers its short names opus, sonnet and haiku. A provider whose model has a newer one of the same line shows "Newer model: … Use". The Anthropic API without a model takes the newest Sonnet instead of a fixed one.
- Global search in the command palette (`Ctrl+K`): it now also finds every setting (it opens the page and focuses the field), the jobs of every search run (each posting once, from its newest run) and the job title of pipeline entries.

## 0.8.1

- Application list: a search button (magnifier) in the list header opens the filter, which so far only `/` opened. The filter also matches the status (e.g. „Gesendet“/„sent“), besides company and title.
- Small animations: in the side rail, the settings and profile navigation and every button group the highlight slides to the new tab (in each theme's own look); views and settings sections fade in, the … menu, dropdowns and the key hint pop in. Settings → Appearance → Animations turns them off; with the system's reduced motion they stay off.
- Fixed: with the side panel open, a long template path (Profile → Templates) ran out on the right. A dropdown no longer grows past its box, the template choice shortens a long path with …
- Claude Code as AI: ratings, checks and other one-shot answers run as a plain completion (own system prompt, no tools, MCP servers, skills, project settings or CLAUDE.md files). Same model and effort level, about 80% fewer tokens per rating (about 55k down to about 10k).
- Usage (AI providers) as charts: this month's cost, calls, tokens and cost per call; stacked bars per day (last 30 days) and per month, coloured by task; a bar per task with calls and average tokens. Cost, tokens or calls can be switched; the table is still there, folded. `/api/usage?by=day` gives the daily totals.
- The same controls across the app: on/off settings are switches (editor, updates, fonts, Swiss spelling, remove key, own sources, learning proposals); short choices are button groups (language, provider type, search mode, tone of a new application, source of a new pipeline entry, match of an own source, learning type, leader key); linked document folders in the profile are a tag field.
- Search settings, redesigned: grouped into Location, Filter and scope, Watched companies, and Automation and rating. Lists (search terms, places, exclusion terms, remote regions, companies, cantons) are tag fields: Enter or Tab adds, Backspace takes the last one back, × removes, a pasted list is split. Radius, age, checked postings are sliders with a number field (which also takes values beyond the slider); the target count is one slider with two handles. Pages per term and effort are button groups, on/off settings are switches, the hour of the daily search is a time list.
- Search settings: model and effort for the rating (and the agentic Claude Code search). Empty model keeps the provider's; effort applies to Claude Code only and defaults to your Claude Code setting. A note warns that weaker models and lower effort may make the rating less accurate.
- Keyboard settings: a Record button next to each action. Press the keys (also a sequence like `gg` or `<leader>wm`) instead of typing the notation; a one second pause ends it, Esc or a second click cancels. Save as before.
- Update: when the update check (settings) finds a newer release, the board asks whether to update. Yes installs it on its own (a git clone: `git pull --ff-only`; a release zip: the new zip, checked against its `.sha256`, unpacked over the app folder), restarts the server and reloads the page. Asked once per version; after "no" the message keeps an Update button. Refused while an AI task or the job search runs. Your data folder and settings are not touched.
- Tests: `tests/run.py` updates the previous release (newest git tag) to this version the way the board updates itself, after using it (letter sent, mail logged, settings changed), and checks that letters, pipeline, log and settings survive and the new version runs. Both ways are tested, the release zip and a git clone (`git pull --ff-only` from a local origin). When the previous release has an updater, its own updater does the update through `/api/update/install`, restart included (the download is served locally); for v0.8.0, which has none, this version's code stands in. CI fetches the tags for it.
- Side bar: a GitHub icon links to the project page. Pipeline: mails in the log show only date, type and subject; a click opens the text.
- Job search: a job card has "Write it yourself" next to "Draft application". It creates the application without AI (the posting plus a letter frame from your profile) and opens it in the editor. Shown when an AI is set for "Draft application"; without one, "Draft application" already does this and now opens the letter too.
- Job search: "already applied" looks at dates. The same posting link as a letter always counts; the same company only when you applied after the posting went online (unknown age: within the search's freshness window), so a new posting of a company you applied to long ago is no longer flagged. A job without a company name no longer matches every folder. Company names match as whole words without the legal form (a folder "SAP" no longer matches "Sapient", "AG" matches nothing), and the date of an application is the day it was sent (first entry of its log), so archiving it later does not move it.
- Pipeline: a mail can no longer be added twice to the log (it reappeared under "New mails" after deleting it and clicking Undo), also when its subject contains "·" or double spaces.

## 0.8.0

- Without AI: the board now fully supports working without an AI provider. "First steps" can skip the AI step ("Skip, work without AI"), which sets the tasks below to "no AI". New application: "Create without AI" writes the usual structure with the posting quoted and a letter frame from the profile; with no AI for the task "Draft application" this is also what "Draft application" on a job card does. Job search: with no AI for "Rate jobs", or when a rating fails, the jobs become cards marked `?` ("not rated") instead of being listed as not verifiable; result files get a section `## ?, nicht bewertet` / `## ?, not rated`. The grade filter of the job search has a `?` button (the saved filter of earlier versions is reset once).
- First steps: choosing and testing an AI provider is now the first step ; while steps are open, the next element to click pulses, from wherever you are: the side bar, then the section, then the field or button of the step (paused in the AI guide; once the AI works, the link to the AI guide pulses as well until the guide was used; "Hide first steps" turns the steps and the pulsing off); setting up and starting the job search (with a hint to jobs.express) is new, plus a tip about the command palette, the leader key and the settings for keys and fonts.
- AI guide (Profile → AI guide, optional, linked from First steps): a chat in which the AI asks about you, reads your documents and proposes details, profile files, job search settings and a cover letter template. Each proposal shows a diff and is only written when you click Apply; a file that changed since the proposal is not overwritten. Uses the provider of the task "Suggest profile and style"; the chat stays in the browser.
- Shortcut: `python3 install.py` adds an entry to the app menu (Linux), the start menu and the desktop (Windows) or the desktop (macOS) that starts the board and opens the browser. Starting the board while it already runs only opens the browser instead of failing on the busy port.
- Fonts: interface font and editor/code font can be chosen under settings, appearance (any installed font; in Chromium "Suggest installed fonts" lists them). The theme's fonts stay as fallback. Esc closes the key help from anywhere; the focus stays in its panel after maximizing.
- Keyboard: every shortcut is an action that can be rebound under settings, keyboard, globally and per context (list, editor, job search, pipeline, settings), in Vim notation (`gg`, `<C-k>`, `<A-h>`, `<leader>wm`), also as JSON. Leader key (Space by default, or `\`, `,`, `;`), key sequences and a which-key popup that shows how a started sequence goes on. The key help is built from the current bindings, conflicts are shown in the settings. New, after LazyVim: `<leader>u…` toggles (wrap, line numbers, spell check, light/dark, live view, zen), `<leader>w…` windows like LazyVim (`ww` next panel, `wh`/`wj`/`wk`/`wl` panel left/below/above/right, replacing `Alt+h/j/k/l`; `w1`/`w2`/`w3` list/letter/feedback replacing `Alt+1/2/3`; `wm` maximize, `wd` hide, `wr` reset layout), `<leader>b…` application (pin, archive), `<leader>a…` AI (apply feedback, change), `<leader>fn` new application, `<leader><leader>` palette, `<leader>e` to the list, `<leader>/` filter, `<leader>sk` key help, `]b`/`[b` and `H`/`L` next and previous application, `Esc` in the editor removes the search highlights.
- Keys: `f` maximizes or restores the active panel like `z` (outside the editors, where `f` stays the Vim motion); `<Space>nh` or `\nh` removes the search highlights in the editors; `?` in an editor opens the key help instead of the backward search.
- New source jobs.express: jobs from the careers pages of Swiss employers that are on none of the job boards (by its count well over half of all open positions). Connect a free jobs.express account once under search settings, sources ("Connect", sign-in in the browser); the token is kept in secrets.json and never reaches the browser. Optional cantons limit the search. One request per search field (the terms joined with OR). "Posting still open?" understands jobs.express links. The agentic search may use the jobs.express tools of Claude Code too.
- Fixes: the Next view showed "undefined" as the date of the latest job search with the English data folder; in Knowledge → Learnings an AI answer with several paragraphs was squeezed into the narrow label column.
- README: a Support section with a Buy Me a Coffee link, and a Sponsor button on GitHub (`.github/FUNDING.yml`).

## 0.7.0

- Job search: ten more sources, each with its own switch: jobup.ch, job-room.ch and SwissDevJobs (Switzerland), Arbeitnow (Germany, Europe), Himalayas, Jobicy, Remote OK and We Work Remotely (remote), Work With Indies and Remote Game Jobs (games). Existing settings stay as they are; the new sources are off until you tick them.
- Your own sources: RSS/Atom, JSON or a careers page, with placeholders for search term, page and freshness, optional field mapping and a "Test" button. Built-in feeds can be copied and changed.
- Watched companies also on Ashby, Recruitee, Workable and Teamtailor, and by the address of the careers page. Lines that do not fit are refused on saving instead of being ignored.
- New settings: pages per search term, allowed regions for remote jobs.
- When there are more hits than may be checked, jobs with a search term in the title come first and the sources take turns, so one large source no longer pushes out the others. Short search terms must begin a word ("Unity" no longer finds "Community").
- Applications can be pinned (menu or `P`): they stay at the top of their column, also when sorting by score. Stored as `pinned` in the state file.
- The editors no longer draw the focus ring around the text area.
- "Posting still open?" no longer calls a posting gone when its page could not be read properly. Links of feeds into the own network are not opened.
- "Posting still open?" recognises closed LinkedIn postings in any page language.
- Fixes: the browser no longer mixes old and new app files after an update; a saved list filter without hits is dropped instead of leaving an empty list (and an empty filtered list offers "Clear filter"); old sessions no longer report "unknown profile file".

## 0.6.0

- English data folder: new data folders use `application-board.json`, `profile/` (`profile.md`, `style.md`, `search-profile.md`, `grading.md`, `cv.md`, `documents/<category>/`, `templates/`) and `applications/<company>/letter_X.md` with `log_X.md`, `_review/` (`state.json`, `feedback_log.jsonl`, `learnings_state.json`, `backups/`) and `_jobsearch/` (`jobsearch_<date>.md`, `search.json`, `history.jsonl`, `postings.json`). JSON keys and stored values are English too (`town`, `rules`, `file_names` with `{company}`, status `open`/`sent`/`archived`, phases `sent`/`no_reply`/`replied`/`interview`/`offer`/`rejected`).
- Data folders of the German layout of the first versions keep working unchanged: the board recognises them and reads and writes their German names, keys and values (`layout.py`). Nothing is renamed on disk.
- The API uses the English names throughout (event types `mail_in`, `appointment`, ...; template kinds `cover_letter`/`cv`; layout `classic`).

## 0.5.1

- New name: Application Board (was Bewerbungs-Board). Start scripts `application-board` and `application-board.cmd`, config folder `application-board` (the old folder moves over on the first start), variables `APPLICATION_BOARD_ROOT`, `APPLICATION_BOARD_CONFIG`, `APPLICATION_BOARD_SOFFICE` and so on (the old `BEWERBUNGS_*` names still work), MCP server name `application-board`. The data folder and its file names stay as they are.

## 0.5.0

- Pipeline column "No reply": applications without any activity for 30 days (sent or answered, no date ahead) move there by themselves, with a status entry in the log. Dragging one back counts as activity.
- The dossier shows how long ago the last mail was: green under a week, orange under two weeks, red after.
- Dossier sections fold with a click on their heading; the suggestion chips above the feedback fold too.
- "Posting still open?" for one application, in the dossier, the letters menu and the command palette.
- Dropdowns are drawn in the page (customizable select in current Chromium): they stay on screen with a high page zoom and follow the theme.
- Themes are sorted alphabetically; the theme "Minecraft" is now "Pixel" (a saved choice is taken over).
- License texts of the bundled libraries and fonts in `vendor/licenses/`.
- Mails open in Thunderbird with the PDFs already attached ("Open in Thunderbird" in the application and follow-up mail). Nothing is sent; Send stays in Thunderbird.
- The Thunderbird index covers 12 months instead of 120 days and 48 MB per folder. It is kept on disk (`mailindex.json.gz` in the config folder), and a folder that only grew is read from its old end.
- "Still open?" in the job search checks every posting of a run; postings that are gone are crossed out (`_Stellensuche/status.json`).
- The same job on several portals becomes one card with an "Also on" line; all links count as known in later runs.
- Tests run on every push, on Linux and Windows (GitHub Actions). Commands of the "cli" provider keep Windows paths intact.

## 0.4.0

- Fact check: after a feedback round or a draft, numbers and product or tech names that appear neither in the profile, the CV content, the posting nor the feedback are named in the answer ("Please check ..."). Only facts new in this round count.
- Pipeline "Next" view (the new start view): new mails to file, appointments and deadlines of the next 7 days, applications to follow up, final letters not sent yet, feedback not applied yet.
- Mails from Thunderbird are matched to sent applications by contact domain or company name and offered in the dossier. Adding one suggests the next phase (interview, offer, rejection), without AI.
- The job rating gets your earlier choices as examples: the letters you wrote and the postings you marked as not interesting.
- Optional AI fact check (task "AI fact check"): reads the new sentences of a round against profile and posting. The check without AI now also catches names in English letters, and earlier warnings no longer count as a source.
- Watched companies: job feeds of Personio, Greenhouse, Lever and SmartRecruiters in the job search.
- Daily automatic job search while the board runs; the result shows in "Next".
- Application mail for final letters (to the contact, with the PDFs to attach); the task is now called "Draft mails".
- Requirements from the mapping as chips above the feedback; gaps marked, one click adds feedback.
- Tone for new drafts: formal, warm or concise.
- Calendar address to subscribe to (`/calendar.ics`); the .ics download comes from the server.
- LinkedIn data export (zip) and JSON Resume as profile documents.
- Usage per month and task (tokens, Claude Code cost) under Settings → AI providers.
- Data folder as one ZIP under Settings → Folder.
- Optional check for a new version; release zips built by GitHub Actions.
- MCP server (`mcp_server.py`) for Claude Desktop, Claude Code and other MCP clients.
- The pipeline no longer waits for the first Thunderbird index; "Next" loads letters and the newest job search freshly.
- README: what leaves your computer, MCP setup.

## 0.3.0

Security
- Markdown from letters, mails, postings and AI answers is sanitized (DOMPurify); the page sends a Content-Security-Policy.
- Uploaded or linked documents other than PDF and images are downloaded, never shown as a page; `nosniff` on every answer.
- Agentic AI runs may only edit the one letter they work on and have no shell and no web access; a warning names any
  other file that changed. Plain completions never get web tools.
- CodeMirror, marked, DOMPurify and the fonts are stored in `vendor/`: no CDN, no Google Fonts, works offline.

Fixes
- Claude memory is found for paths with spaces, dots, umlauts and on Windows.
- The job search no longer rates a job again that an earlier run already rated.
- A mail added from Thunderbird is the right one even after Thunderbird compacted the folder.
- Unexpected server errors return a message instead of dropping the connection.
- Letters, logs, profile and settings are written atomically; renamed company folders keep status and history.
- Long texts sent to the AI are cut with a visible note instead of silently.
- Running AI jobs can be cancelled; a job lost by a server restart is reported.

Personal settings
- The rule check in the editor (word range, forbidden characters) comes from the profile (`regelcheck`).
- LinkedIn search places are a setting; texts no longer assume Claude as the provider.

Open source
- Settings and keys live in the user config folder (`~/.config/bewerbungs-board`, `%APPDATA%`, ...), moved there automatically.
- Start scripts `bewerbungs-board` and `bewerbungs-board.cmd`, `--open` opens the browser; LibreOffice and Poppler
  are also found in their usual Windows and macOS places.
- `tests/run.py` with demo data and a mock AI, browser test, GitHub Actions; screenshots, file format docs, CONTRIBUTING.

New
- New application from a link or a pasted posting, right in the Applications tab (`n`).
- Earlier versions of a letter with diff and restore (`v`).
- Archive for finished applications.
- Follow-up mail drafted by the AI, with mailto link.
- Statistics: reply and interview rates, funnel, results by grade.
- Browser reminders for today's and tomorrow's appointments and deadlines.
- Spell check in the editor in the language of the letter.

## 0.2.0

- Code, API and README in English; interface in German and English; data keeps its language.

## 0.1.0

- First version as its own repository.
