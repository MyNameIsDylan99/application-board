# Setup

## Install

Download the file for your system from the [newest release](https://github.com/MyNameIsDylan99/application-board/releases/latest). The installers bring Python and the PDF tools along; no terminal is needed.

- **Windows:** run `…-Windows-Setup.exe`. It installs for your user only, without admin rights. If Windows warns about an unknown publisher, click "More info", then "Run anyway". Remove it under Settings → Apps.
- **Mac:** open the `.dmg` (Apple Silicon for M1 and newer, otherwise Intel) and drag the app into Applications. On the first start macOS blocks it: open System Settings → Privacy & Security and click "Open Anyway". The app has no Dock icon, it lives in the browser.
- **Linux:** the `.AppImage` runs on x86_64. Allow it to run (file properties, or `chmod +x`) and double-click it. If your system has no FUSE, start it with `--appimage-extract-and-run`.

The warnings appear because the installers are not signed with a paid certificate.

The board opens in the browser and keeps running when you close the page. Opening the app again only opens the page; Settings → General → Quit the board stops it.

**LibreOffice** creates the PDFs and is not included. When it is missing, "Create PDF" shows where to get it and goes on once it is installed.

**Updates:** switch on the update check under Settings → General. On Windows the board then updates itself; running a newer setup works too. On a Mac and with the AppImage it opens the download page: replace the old app with the new one and open it. Your applications and settings are stored elsewhere and stay.

## Start with your own Python

Unzip the `.zip` of the newest release, or clone the repository. Then:

```sh
cd application-board
./application-board --open          # Windows: application-board.cmd --open
```

This is the same as `python3 server.py [port] [--open] [--background]`. With `--background` the board runs without a terminal; quit it in Settings → General or with `python3 server.py --quit`. Its messages go to `board.log` in the config folder. The board runs at <http://127.0.0.1:8765>; `--open` opens it in the browser. Starting it while it already runs only opens the browser.

## Shortcut

To get a shortcut that starts the board and opens the browser with one click, run `python3 install.py` once (Linux: an entry in the app menu; Windows: start menu and desktop; macOS: on the desktop). The server runs in the background without a terminal; "Quit the board" in Settings → General ends it. If you installed the shortcut with an older version, run `python3 install.py` again. `python3 install.py --uninstall` removes the shortcut. After moving the folder, run the installer again.

## First start

A welcome screen either creates a data folder (from `example/de` or `example/en`, with name, e-mail and town) or opens an existing one. After that, "First steps" in the Profile tab guide you through choosing and connecting your AI first (or "Skip, work without AI", which sets the tasks with a way without AI to "no AI"), then details, documents, profile text, template and the job search (with jobs.express if you want jobs from careers pages). The next element to click pulses. Once the AI works, you can let the AI guide take you through the rest in a chat; "Hide first steps" turns the steps off.

You can change the folder later under Settings → Folder. Alternatively, set `APPLICATION_BOARD_ROOT=/path` or start the server from inside the data folder.

To try the first start without touching your own data: `python3 tests/onboarding.py` (see [CONTRIBUTING.md](../CONTRIBUTING.md)).

## Requirements

- Linux, or macOS and Windows (little tested, see [limits.md](limits.md))
- A current browser (Chromium, Firefox)
- For the PDFs: LibreOffice (`soffice`)
- Without an installer: Python 3 (standard library only, tested with 3.14) and Poppler (`pdftotext`, `pdfinfo`)
- Optional:
  - [Claude Code](https://claude.com/claude-code) or an API key of another provider
  - Thunderbird, Outlook (classic, Windows), Apple Mail, Evolution or Penguin Mail, to take over mails

## Settings and keys

Settings live in `settings.json` and API keys in `secrets.json` (mode 0600) in your config folder: `~/.config/application-board` on Linux, `~/Library/Application Support/application-board` on macOS, `%APPDATA%\application-board` on Windows, or `APPLICATION_BOARD_CONFIG`. A config folder of the old name `bewerbungs-board` is moved there on the first start, and the old `BEWERBUNGS_*` variables still work. Keys can also come from environment variables (`env:NAME`). They never reach the browser.

If LibreOffice or Poppler are installed outside the `PATH`, set `APPLICATION_BOARD_SOFFICE`, `APPLICATION_BOARD_PDFTOTEXT` and `APPLICATION_BOARD_PDFINFO` to the programs. Settings → General shows what was found.

Up to version 0.5.0 the app was called Bewerbungs-Board. It started out in German, which is why the file and folder names of the data folder stay German (see [format.md](format.md)).
