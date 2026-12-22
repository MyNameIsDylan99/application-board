# Privacy and security

## Security

- The server only answers on `127.0.0.1` and refuses requests from other web pages (host, origin and an own header are checked).
- Postings, mails and AI answers are treated as untrusted: rendered markdown is sanitized, the page has a strict Content-Security-Policy, and documents other than PDF and images are downloaded instead of shown.
- Agentic AI runs (Claude Code) on a letter may only edit the file they work on and get no shell and no web access; the board warns when anything else changed. Before every AI round the letter is backed up.
- The job search in the mode "Claude Code (searches on its own)" is the exception: it reads web pages (web search, web fetch and, when connected, your browser through Claude in Chrome) and files on your computer in the same run. It gets no shell, may write only in the job search folder and may not read the config folder with the API keys. A manipulated posting could still try to make it send something it has read to a web page; the built-in search does not have this risk. Rules you allow in your own Claude Code settings apply as well.
- The AI guide of the setup only proposes changes; nothing is written until you apply a proposal.
- All libraries and fonts are stored in `vendor/`; the page loads nothing from the internet.

## What leaves your computer

The server only listens on `127.0.0.1`. Data goes out only in these cases, and only to the service you configured:

| When | What is sent | To |
|---|---|---|
| A task runs with an AI provider (feedback, draft, rating, checks, preparation, mails, learnings, profile, setup guide) | The text the task needs: the letter, the posting, your profile text and style, earlier feedback rounds and your memories, for the preparation and the mails the log with mails | The provider you chose for that task. With Ollama or LM Studio it stays on your computer |
| Claude Code works on a letter | What Claude Code reads itself: it may read files in the data folder (and loads its `CLAUDE.md` and memory), but edit only that one letter; no shell, no web | Anthropic, under your Claude Code account |
| Job search in the mode "Claude Code (searches on its own)" | The search fields, places and wage range, and whatever Claude Code reads: your files (also outside the data folder, but not the config folder) and the web pages it opens | Anthropic, under your Claude Code account; the web pages it searches and opens |
| Job search | Search terms and places; nothing about you | The sources you switched on, your own sources and the job feeds of watched companies |
| Connecting jobs.express | The sign-in happens in your browser on jobs.express; the board keeps only the token it gets back (in `secrets.json`) | jobs.express |
| Drafting from a link | The address of the posting | The site of the posting |
| "Still open?" in the job search | A request for each posting of the run | The sites of the postings (the portals through their public APIs) |
| Update check (off until you switch it on) | A request for the newest release, with no data of yours; when you agree to update, the download of the release zip (or `git pull`) | api.github.com |
| Opening a draft in Gmail, Outlook.com, Outlook 365 or Yahoo Mail (only when chosen as mail app) | Recipient, subject and text of the mail, in the address your browser opens | That mail site |

Never sent: API keys (they stay in `secrets.json` and never reach the browser), the mails of your mail program (read locally, only a mail you add to a log can later be part of a prompt), the usage log (numbers only, kept in the config folder).
