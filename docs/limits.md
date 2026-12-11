# Limits

- New data folders start with jobs.ch (Switzerland) and LinkedIn switched on; the other sources are one click away under Job search → Search settings. The sources are public interfaces and feeds that can change at any time; "Test" shows whether one still works. Pages that load their jobs with JavaScript or block programs cannot be read as own source. LinkedIn is read through its public guest pages without login; this is not an official interface and may break or conflict with LinkedIn's terms of use. You can switch it off under job search settings.
- Windows is untested so far. The board is developed and used on Linux; the code takes Windows into account (paths, `application-board.cmd`, Thunderbird and LibreOffice locations), and the automatic tests run on Windows too, but nobody has used it there for real yet. Please report problems as an issue.
- There is no real installer: a release is a zip with the start script, and Python 3 has to be installed. `install.py` only adds a shortcut.
- The mail search and matching see the last 12 months of each Thunderbird folder (at most 1 GB per folder on the first read). The index is kept in `mailindex.json.gz` in the config folder, so a restart does not read the folders again.
- The fact check without AI looks at numbers and names only; an invented fact written in plain words needs the optional AI check.
