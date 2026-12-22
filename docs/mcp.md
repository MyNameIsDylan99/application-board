# Use it from Claude (MCP)

`mcp_server.py` is a small MCP server over stdio. A client such as Claude Desktop or Claude Code can then list your applications, read a letter with its log, read your profile, see the newest job search results and save a new draft. It never sends, deletes or overwrites anything.

```json
{"mcpServers": {"application-board": {"command": "python3", "args": ["/path/to/application-board/mcp_server.py", "/path/to/data folder"]}}}
```

On Windows with the installer, the command is `%LOCALAPPDATA%\Programs\Application Board\python\python.exe` and the script `app\mcp_server.py` in the same folder (write the full paths out); quit Claude before you install a new version. On a Mac both are in the app under `Contents/Resources`. The AppImage cannot be used for this; take the zip.

Without the second argument it uses `APPLICATION_BOARD_ROOT` or the data folder stored in the board's settings. With Claude Code: `claude mcp add application-board -- python3 /path/to/application-board/mcp_server.py`.
