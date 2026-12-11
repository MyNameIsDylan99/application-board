# Setup

## Start

Download the zip of the newest release from the Releases page and unzip it, or clone the repository. Then:

```sh
cd application-board
./application-board --open          # Windows: application-board.cmd --open
```

This is the same as `python3 server.py [port] [--open]`. The board runs at <http://127.0.0.1:8765>; `--open` opens it in the browser. Starting it while it already runs only opens the browser.

## Shortcut

To get a shortcut that starts the board and opens the browser with one click, run `python3 install.py` once (Linux: an entry in the app menu; Windows: start menu and desktop; macOS: on the desktop). The server runs in a terminal window, closing it quits the board; a second click while it runs only opens the browser. `python3 install.py --uninstall` removes the shortcut. After moving the folder, run the installer again.

## First start

A welcome screen either creates a data folder (from `example/de` or `example/en`, with name, e-mail and town) or opens an existing one. After that, "First steps" in the Profile tab guide you through choosing and testing an AI provider first (or "Skip, work without AI", which sets the tasks with a way without AI to "no AI"), then details, documents, profile text, template and the job search (with jobs.express if you want jobs from careers pages). The next element to click pulses. Once the AI works, you can let the AI guide take you through the rest in a chat; "Hide first steps" turns the steps off.

You can change the folder later under Settings → Folder. Alternatively, set `APPLICATION_BOARD_ROOT=/path` or start the server from inside the data folder.

To try the first start without touching your own data: `python3 tests/onboarding.py` (see [CONTRIBUTING.md](../CONTRIBUTING.md)).

## Requirements

- Python 3 (standard library only, tested with 3.14)
- Linux (tested) or macOS and Windows (untested, see [limits.md](limits.md))
- A current browser (Chromium, Firefox)
- For finalizing: LibreOffice (`soffice`) and Poppler (`pdftotext`, `pdfinfo`)
- Optional:
  - [Claude Code](https://claude.com/claude-code) or an API key of another provider
  - Thunderbird, to take over mails

## Settings and keys

Settings live in `settings.json` and API keys in `secrets.json` (mode 0600) in your config folder: `~/.config/application-board` on Linux, `~/Library/Application Support/application-board` on macOS, `%APPDATA%\application-board` on Windows, or `APPLICATION_BOARD_CONFIG`. A config folder of the old name `bewerbungs-board` is moved there on the first start, and the old `BEWERBUNGS_*` variables still work. Keys can also come from environment variables (`env:NAME`). They never reach the browser.

If LibreOffice or Poppler are installed outside the `PATH`, set `APPLICATION_BOARD_SOFFICE`, `APPLICATION_BOARD_PDFTOTEXT` and `APPLICATION_BOARD_PDFINFO` to the programs. Settings → General shows what was found.

Up to version 0.5.0 the app was called Bewerbungs-Board. It started out in German, which is why the file and folder names of the data folder stay German (see [format.md](format.md)).
