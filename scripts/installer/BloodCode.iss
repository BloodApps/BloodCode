#ifndef AppVersion
  #define AppVersion "0.1.0"
#endif
#ifndef Stage
  #error Pass /DStage=<folder with the packaged app>
#endif
#ifndef OutDir
  #define OutDir "."
#endif
#ifndef RepoRoot
  #define RepoRoot "..\.."
#endif
#ifndef IconFile
  #define IconFile RepoRoot + "\app\assets\icon.ico"
#endif

[Setup]
AppId={{F20E0013-5B09-4427-AFCA-EECE2B633554}
AppName=BloodCode
AppVersion={#AppVersion}
AppVerName=BloodCode {#AppVersion}
AppPublisher=BloodCode contributors
AppPublisherURL=https://github.com/BloodApps/BloodRunner
AppSupportURL=https://github.com/BloodApps/BloodRunner/issues
AppUpdatesURL=https://github.com/BloodApps/BloodRunner/releases
VersionInfoVersion={#AppVersion}
VersionInfoCompany=BloodCode contributors
VersionInfoDescription=BloodCode Setup
VersionInfoProductName=BloodCode
VersionInfoProductVersion={#AppVersion}
DefaultDirName={autopf}\BloodCode
DefaultGroupName=BloodCode
DisableProgramGroupPage=yes
DisableWelcomePage=no
DisableDirPage=no
DisableReadyPage=no
LicenseFile={#RepoRoot}\LICENSE
PrivilegesRequired=lowest
PrivilegesRequiredOverridesAllowed=dialog commandline
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
MinVersion=10.0
WizardStyle=classic
SetupIconFile={#IconFile}
UninstallDisplayIcon={app}\BloodCode.exe
UninstallDisplayName=BloodCode
OutputDir={#OutDir}
OutputBaseFilename=BloodCode-Win64-Setup
Compression=lzma2/ultra64
SolidCompression=yes
LZMAUseSeparateProcess=yes
CloseApplications=yes
ChangesEnvironment=yes
RestartApplications=no

[Messages]
LicenseAccepted=I &agree to the terms of the MIT License
LicenseNotAccepted=I &do not agree

[Tasks]
Name: "startmenu"; Description: "Create a &Start menu shortcut"; GroupDescription: "Shortcuts:"
Name: "desktopicon"; Description: "Create a &desktop shortcut"; GroupDescription: "Shortcuts:"

[InstallDelete]
Type: filesandordirs; Name: "{app}\resources\app"
; The app was called BloodRunner. The same AppId updates that install, these are its old names.
Type: files; Name: "{app}\BloodRunner.exe"
Type: files; Name: "{app}\bin\bloodrunner.cmd"
Type: files; Name: "{autoprograms}\BloodRunner.lnk"
Type: files; Name: "{autodesktop}\BloodRunner.lnk"

[Files]
Source: "{#Stage}\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs

[Icons]
Name: "{autoprograms}\BloodCode"; Filename: "{app}\BloodCode.exe"; IconFilename: "{app}\resources\app\assets\icon.ico"; Tasks: startmenu
Name: "{autodesktop}\BloodCode"; Filename: "{app}\BloodCode.exe"; IconFilename: "{app}\resources\app\assets\icon.ico"; Tasks: desktopicon

[Run]
Filename: "{win}\explorer.exe"; Parameters: """{app}\BloodCode.exe"""; Description: "Launch BloodCode"; Flags: nowait postinstall skipifsilent
Filename: "{win}\explorer.exe"; Parameters: """{app}\BloodCode.exe"""; Flags: nowait; Check: IsUpdate

[UninstallDelete]
Type: filesandordirs; Name: "{app}\resources"

[Code]
function IsUpdate: Boolean;
begin
  Result := ExpandConstant('{param:UPDATE|0}') = '1';
end;

procedure SetPath(Add: Boolean; Dir: String; Machine: Boolean);
var
  Root, P: Integer;
  Key, Old, Rest, Item, Kept: String;
  First, Found: Boolean;
begin
  if Machine then
  begin
    Root := HKEY_LOCAL_MACHINE;
    Key := 'SYSTEM\CurrentControlSet\Control\Session Manager\Environment';
  end
  else
  begin
    Root := HKEY_CURRENT_USER;
    Key := 'Environment';
  end;
  Old := '';
  if not RegQueryStringValue(Root, Key, 'Path', Old) and RegValueExists(Root, Key, 'Path') then
    exit;
  Rest := Old;
  Kept := '';
  First := True;
  Found := False;
  while Rest <> '' do
  begin
    P := Pos(';', Rest);
    if P = 0 then
    begin
      Item := Rest;
      Rest := '';
    end
    else
    begin
      Item := Copy(Rest, 1, P - 1);
      Delete(Rest, 1, P);
    end;
    if CompareText(RemoveBackslashUnlessRoot(Item), Dir) = 0 then
    begin
      if Add then
        exit;
      Found := True;
    end
    else
    begin
      if not First then
        Kept := Kept + ';';
      Kept := Kept + Item;
      First := False;
    end;
  end;
  if Add then
  begin
    if (Kept <> '') and (Kept[Length(Kept)] <> ';') then
      Kept := Kept + ';';
    Kept := Kept + Dir;
  end
  else if not Found then
    exit;
  RegWriteExpandStringValue(Root, Key, 'Path', Kept);
end;

{ install.ps1 of BloodRunner installed without an uninstaller of its own, so this setup would not update it. }
procedure RemoveZipInstall;
var
  Old, Programs: String;
  Code: Integer;
begin
  Old := ExpandConstant('{localappdata}\Programs\BloodRunner');
  if (CompareText(Old, ExpandConstant('{app}')) = 0) or FileExists(Old + '\unins000.exe') then
    exit;
  if not FileExists(Old + '\BloodRunner.exe') or not DirExists(Old + '\resources\app') then
    exit;
  { Its app and an API it left running keep their files open. The app is asked to close before it is stopped. }
  Programs := Old + '\';
  StringChangeEx(Programs, '''', '''''', True);
  Exec(ExpandConstant('{sys}\WindowsPowerShell\v1.0\powershell.exe'), '-NoProfile -ExecutionPolicy Bypass -Command "$r = Get-Process BloodRunner, blood-engine -ErrorAction SilentlyContinue | Where-Object { $_.Path -and $_.Path.StartsWith(''' + Programs + ''', [StringComparison]::OrdinalIgnoreCase) }; if ($r) { $r | ForEach-Object { $_.CloseMainWindow() | Out-Null }; Start-Sleep -Seconds 3; $r | Where-Object { -not $_.HasExited } | Stop-Process -Force -ErrorAction SilentlyContinue; Start-Sleep -Seconds 1 }"', '', SW_HIDE, ewWaitUntilTerminated, Code);
  if DirExists(Old + '\models') then
  begin
    DelTree(Old + '\resources', True, True, True);
    DelTree(Old + '\bin', True, True, True);
    DeleteFile(Old + '\BloodRunner.exe');
  end
  else
    DelTree(Old, True, True, True);
  RegDeleteKeyIncludingSubkeys(HKEY_CURRENT_USER, 'Software\Microsoft\Windows\CurrentVersion\Uninstall\BloodRunner');
  { install.ps1 always added it to the PATH of the user, also if this setup runs for all users. }
  SetPath(False, Old + '\bin', False);
end;

procedure CurStepChanged(CurStep: TSetupStep);
begin
  if CurStep = ssPostInstall then
  begin
    RemoveZipInstall;
    SetPath(True, ExpandConstant('{app}\bin'), IsAdminInstallMode);
  end;
end;

{ An API that the terminal command started outlives the app and keeps the engine file open. Only this install's engine is stopped. }
procedure StopEngine;
var
  Engine: String;
  Code: Integer;
begin
  Engine := ExpandConstant('{app}\resources\engine\blood-engine.exe');
  StringChangeEx(Engine, '''', '''''', True);
  Exec(ExpandConstant('{sys}\WindowsPowerShell\v1.0\powershell.exe'), '-NoProfile -ExecutionPolicy Bypass -Command "Get-Process blood-engine -ErrorAction SilentlyContinue | Where-Object { $_.Path -eq ''' + Engine + ''' } | ForEach-Object { $_.Kill(); $_.WaitForExit(5000) }"', '', SW_HIDE, ewWaitUntilTerminated, Code);
end;

procedure CurUninstallStepChanged(CurUninstallStep: TUninstallStep);
var
  Data, Models, OldData, OldModels: String;
begin
  if CurUninstallStep = usUninstall then
    StopEngine;
  if CurUninstallStep = usPostUninstall then
    SetPath(False, ExpandConstant('{app}\bin'), IsAdminInstallMode);
  if CurUninstallStep = usPostUninstall then
  begin
    { BloodRunner is the old name of the app. }
    Data := ExpandConstant('{userappdata}\BloodCode');
    Models := ExpandConstant('{localappdata}\BloodCode');
    OldData := ExpandConstant('{userappdata}\BloodRunner');
    OldModels := ExpandConstant('{localappdata}\BloodRunner');
    if (not UninstallSilent) and (DirExists(Data) or DirExists(Models) or DirExists(OldData) or DirExists(OldModels)) then
      if MsgBox('Do you also want to delete your downloaded AI models, chats and settings?' + #13#10#13#10 + 'They are kept by default, so installing BloodCode again picks them up. Deleting them cannot be undone.', mbConfirmation, MB_YESNO or MB_DEFBUTTON2) = IDYES then
      begin
        DelTree(Data, True, True, True);
        DelTree(Models, True, True, True);
        DelTree(OldData, True, True, True);
        DelTree(OldModels, True, True, True);
      end;
  end;
end;
