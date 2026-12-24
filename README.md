<p align="center"><img src="icon.svg" width="96" alt=""></p>

# Application Board

A local tool for job applications that runs in the browser. Write and revise cover letters with AI, finalize them as Word and PDF, search for matching jobs and rate them, and keep track of mails, appointments and interviews after you apply. You choose the AI; nothing is tied to one provider.

The board is built on the belief that the best applications come from people and AI working together, not from either one alone. The AI drafts, maps your experience to the requirements, rates jobs and checks facts; you decide what is true, what sounds like you and what gets sent. That is why writing by hand is a first-class part of the board: a full editor with optional Vim keys, every action by mouse or keyboard, a diff for every AI change that you can undo, and a fact check that flags anything not backed by your profile. It also means the board works [without any AI](#without-ai) if you prefer to write everything yourself.

Everything stays on your computer: the server only listens on `127.0.0.1`, and your data is plain Markdown and JSON in a folder of your own. The interface is in German and English.

<p align="center"><a href="https://www.youtube.com/watch?v=xSBT0WeDheA"><img src="docs/video-thumbnail.png" width="820" alt="Watch the 2-minute intro on YouTube"></a></p>

<p align="center"><img src="docs/demo.gif" width="820" alt="A tour: letters with requirement chips, a new application, job search results, the Next view, the pipeline with a dossier, statistics"></p>

## Features

- **Applications:** list or board (Open, Final, Sent, Archive). A new application from a link or a pasted posting, drafted by the AI. Editor with live Markdown and optional Vim mode, versions with diff, spell check and a rule check from your profile.
- **AI feedback:** write feedback, apply it with one click, see the diff, undo. A fact check lists numbers and names found neither in your profile nor in the posting. The AI condenses lasting learnings into memory.
- **Create PDF:** puts the letter into your Word template, adds the CV, writes docx and PDF and checks the result (one page, date, recipient).
- **Job search:** jobs.ch, jobup.ch, job-room.ch, SwissDevJobs, LinkedIn, Arbeitnow, remote and games boards, [jobs.express](https://jobs.express) for jobs only on careers pages, watched companies and [your own sources](docs/job-sources.md). The AI grades every job A/B/C; one click drafts an application. Optionally runs once a day.
- **Progress:** what to do next, applications by phase, a dossier per application with the mails of your mail program (Thunderbird, Outlook, Apple Mail, Evolution, Penguin Mail), appointments (.ics and calendar subscription), AI interview preparation, follow-up mails and statistics.
- **Profile and templates:** your details, documents (CVs, certificates, LinkedIn export) and profile texts, with AI suggestions from your documents. Generate Word templates for cover letter and CV, or upload your own.
- **Onboarding:** "First steps" lead from choosing an AI provider to the first job search; the next thing to click pulses. Optionally an AI guide sets up the rest with you in a chat, and nothing changes until you apply its proposals.
- **AI providers:** Claude Code, the Anthropic API, anything OpenAI-compatible (OpenAI, OpenRouter, Mistral, Groq, Ollama, LM Studio …), Gemini or any command, chosen per task. Token usage per month and task.
- **Keyboard:** global search and commands (`Ctrl+K`: applications, jobs of every run, every setting), every key rebindable by pressing it or in Vim notation, a leader key with a which-key popup like LazyVim. New users start without Vim and with the technical options hidden (Settings → General → Show advanced options). 25 themes and your own fonts.
- **MCP:** Claude Desktop, Claude Code or another MCP client can read your applications and profile and save new drafts.

All features in detail: [docs/features.md](docs/features.md).

## Without AI

Every part that needs an AI has a way without it. Skip the first step of "First steps" ("Skip, work without AI"), or choose "no AI" per task under Settings → AI providers → Tasks:

| Without AI | What you get |
|---|---|
| New application | "Create without AI": the usual structure with the posting quoted and a letter frame from your profile (sender, date, subject, salutation, closing) to write yourself |
| Job search | All matching jobs as cards marked `?` instead of A/B/C, with filters, "Still open?" and hiding as usual |
| Create PDF | Word and PDF with the fixed checks (one page, date, recipient, paragraphs) |
| Profile, progress, templates | Work fully: you write profile texts yourself, mails, appointments and statistics need no AI |

Not available without AI: applying feedback to a letter, AI suggestions for profile, style and CV, the AI guide, interview preparation, drafted mails and learnings. You can add a provider any time; the tasks set to "no AI" stay so until you change them.

## Start

Download the file for your system from the [newest release](https://github.com/MyNameIsDylan99/application-board/releases/latest):

| System | File | First start |
|---|---|---|
| Windows | `…-Windows-Setup.exe` | Run it. If Windows warns about an unknown publisher: "More info", then "Run anyway" |
| Mac | `…-macOS-Apple-Silicon.dmg` (M1 and newer) or `…-macOS-Intel.dmg` | Drag the app into Applications and open it. macOS blocks it once: System Settings → Privacy & Security → "Open Anyway" |
| Linux | `…-Linux-x86_64.AppImage` | Allow it to run (file properties, or `chmod +x`), then double-click |

The board opens in your browser and keeps running in the background; Settings → General → Quit the board stops it. For the PDFs you also need the free [LibreOffice](https://www.libreoffice.org/download/); the board tells you when it is missing. The warnings appear because the installers are not signed with a paid certificate.

### With your own Python

Unzip the `.zip` of the release or clone the repository. Then:

```sh
cd application-board
./application-board --open          # Windows: application-board.cmd --open
```

The board runs at <http://127.0.0.1:8765>. For a shortcut in the app menu (Windows: start menu and desktop, macOS: desktop) that starts the board and opens the browser, run `python3 install.py` once; `--uninstall` removes it.

On the first start a welcome screen creates a data folder or opens an existing one; then "First steps" in the Profile tab guide you through the setup.

**Requirements:** a current browser and LibreOffice for the PDFs; without an installer also Python 3 (standard library only) and Poppler. Optional: [Claude Code](https://claude.com/claude-code) or an API key of another provider, a mail program (Thunderbird, classic Outlook, Apple Mail, Evolution or Penguin Mail) for mails. Developed on Linux; the macOS and Windows versions have had little real use so far. Programs outside the `PATH`: set `APPLICATION_BOARD_SOFFICE`, `APPLICATION_BOARD_PDFTOTEXT`, `APPLICATION_BOARD_PDFINFO`.

Settings and API keys (`secrets.json`, mode 0600) live in `~/.config/application-board` (macOS: `~/Library/Application Support/application-board`, Windows: `%APPDATA%\application-board`), or in `APPLICATION_BOARD_CONFIG`. Keys never reach the browser.

Shortcut, first start, requirements, settings and environment variables in detail: [docs/setup.md](docs/setup.md).

## What leaves your computer

Only what a task needs, and only to the service you configured:

| When | What | To |
|---|---|---|
| An AI task runs | The letter, posting, profile texts and feedback the task needs | The provider you chose for that task (Ollama and LM Studio stay local) |
| Job search | Search terms and places, nothing about you | The sources you switched on |
| Drafting from a link, "Still open?" | The address of the posting | The site of the posting |
| Update check (off by default) | A request for the newest release; when you agree to update, the release zip (or `git pull`) | api.github.com |

When it works on a letter, Claude Code may read files in the data folder but edit only that letter, with no shell and no web access. Only the optional Claude Code job search reads web pages, also without a shell (see [docs/privacy.md](docs/privacy.md)). Postings, mails and AI answers are treated as untrusted (sanitized Markdown, strict Content-Security-Policy), and the page loads nothing from the internet.

The full table and the security measures: [docs/privacy.md](docs/privacy.md).

## Use it from Claude (MCP)

```sh
claude mcp add application-board -- python3 /path/to/application-board/mcp_server.py
```

For Claude Desktop: `{"mcpServers": {"application-board": {"command": "python3", "args": ["/path/to/application-board/mcp_server.py"]}}}`. It lists applications, reads letters, profile and job search results, and saves new drafts; it never sends, deletes or overwrites anything. Details: [docs/mcp.md](docs/mcp.md).

## More

- [docs/features.md](docs/features.md): all features in detail
- [docs/setup.md](docs/setup.md): start, shortcut, first start, requirements, settings
- [docs/privacy.md](docs/privacy.md): security and what leaves your computer
- [docs/mcp.md](docs/mcp.md): using the board from Claude
- [docs/format.md](docs/format.md): the data folder, the profile file and the format of letters, logs and job search files
- [docs/job-sources.md](docs/job-sources.md): adding your own job sources (RSS/Atom, JSON, careers pages)
- [docs/limits.md](docs/limits.md): known limits
- [CONTRIBUTING.md](CONTRIBUTING.md): tests, code structure, screenshots
- [CHANGELOG.md](CHANGELOG.md)

**Limits:** the job sources are public interfaces that can change at any time; LinkedIn is read through its public guest pages, which is not an official interface (you can switch it off). The mail search sees the last 12 months of each Thunderbird folder, and what the other mail programs keep on disk. More in [docs/limits.md](docs/limits.md).

## Support

Application Board is free and stays free. If you enjoy using it, consider giving it a [star on GitHub](https://github.com/MyNameIsDylan99/application-board); it helps others find it. If it helped you with your job search and you'd like to say thanks, you can [buy me a coffee](https://buymeacoffee.com/virtualgroundplay).

## License

MIT, see [LICENSE](LICENSE).

The bundled libraries in `vendor/` keep their own licenses (texts in `vendor/licenses/`): CodeMirror 5 and marked (MIT), DOMPurify (Apache 2.0 or MPL 2.0), the fonts Inter, JetBrains Mono, Source Serif 4, Pixelify Sans, Quicksand and Pacifico (SIL Open Font License 1.1). The palettes of the themes Nord, Dracula, Solarized, Gruvbox, Catppuccin, Tokyo Night, One Dark, Monokai, Rosé Pine, Everforest and Kanagawa follow the published palettes of those projects.
