; Windows installer, built by packaging/build.py (defines Version, Files and Out)
[Setup]
AppId={{6E0B3C5B-4B0C-4E0B-9C59-0B7E2F8D41A7}
AppName=Application Board
AppVersion={#Version}
AppPublisher=Application Board
AppPublisherURL=https://github.com/MyNameIsDylan99/application-board
DefaultDirName={localappdata}\Programs\Application Board
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
DisableProgramGroupPage=yes
DisableDirPage=auto
; the board is stopped below, with its own command
CloseApplications=no
OutputDir={#Out}
OutputBaseFilename=Application-Board-{#Version}-Windows-Setup
SetupIconFile=icon.ico
UninstallDisplayIcon={app}\icon.ico
WizardStyle=modern
Compression=lzma2
SolidCompression=yes

[Languages]
Name: "en"; MessagesFile: "compiler:Default.isl"
Name: "de"; MessagesFile: "compiler:Languages\German.isl"

[CustomMessages]
en.CloseClaude=Another program is using Application Board, probably Claude Desktop (MCP). Please quit it completely, then try again.
de.CloseClaude=Ein anderes Programm verwendet Application Board, wahrscheinlich Claude Desktop (MCP). Beende es ganz und versuche es dann nochmals.

[Tasks]
Name: "desktopicon"; Description: "{cm:CreateDesktopIcon}"

; also what the board's own updates added; settings and applications are stored elsewhere
[InstallDelete]
Type: filesandordirs; Name: "{app}\app"
Type: filesandordirs; Name: "{app}\python"

[UninstallDelete]
Type: filesandordirs; Name: "{app}\app"
Type: filesandordirs; Name: "{app}\python"

[Files]
Source: "{#Files}\*"; DestDir: "{app}"; Flags: recursesubdirs ignoreversion
Source: "icon.ico"; DestDir: "{app}"

[Icons]
Name: "{autoprograms}\Application Board"; Filename: "{app}\python\pythonw.exe"; Parameters: """{app}\app\server.py"" --open"; WorkingDir: "{app}\app"; IconFilename: "{app}\icon.ico"
Name: "{autodesktop}\Application Board"; Filename: "{app}\python\pythonw.exe"; Parameters: """{app}\app\server.py"" --open"; WorkingDir: "{app}\app"; IconFilename: "{app}\icon.ico"; Tasks: desktopicon

[Run]
Filename: "{app}\python\pythonw.exe"; Parameters: """{app}\app\server.py"" --open"; WorkingDir: "{app}\app"; Description: "{cm:LaunchProgram,Application Board}"; Flags: postinstall nowait skipifsilent

[UninstallRun]
Filename: "{app}\python\pythonw.exe"; Parameters: """{app}\app\server.py"" --quit"; RunOnceId: "QuitBoard"

[Code]
{ Windows opens a running program for reading only. Opening changes nothing, so the installed version still works when setup is cancelled }
function InUse(const Name: String): Boolean;
begin
  Result := False;
  if FileExists(Name) then
    try
      TFileStream.Create(Name, fmOpenReadWrite).Free;
    except
      Result := True;
    end;
end;

function PrepareToInstall(var NeedsRestart: Boolean): String;
var
  Code: Integer;
begin
  if FileExists(ExpandConstant('{app}\app\server.py')) then
    Exec(ExpandConstant('{app}\python\pythonw.exe'), ExpandConstant('"{app}\app\server.py" --quit'), '', SW_HIDE, ewWaitUntilTerminated, Code);
  Result := '';
  { python.exe runs the MCP server for Claude }
  if InUse(ExpandConstant('{app}\python\python.exe')) then
    Result := CustomMessage('CloseClaude');
end;
