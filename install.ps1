function Remove-BloodRunner([string]$dir, $shell) {
  $old = Join-Path $env:LOCALAPPDATA 'Programs\BloodRunner'
  $isOld = $old -ne $dir -and (Test-Path -LiteralPath (Join-Path $old 'BloodRunner.exe')) -and (Test-Path -LiteralPath (Join-Path $old 'resources\app'))
  $places = if ($isOld) { @($old, $dir) } else { @($dir) }
  if ($isOld) {
    $running = Get-Process BloodRunner, blood-engine -ErrorAction SilentlyContinue | Where-Object { $_.Path -and $_.Path.StartsWith("$old\", [StringComparison]::OrdinalIgnoreCase) }
    if ($running) {
      Write-Host '  Closing the running BloodRunner...'
      $running | ForEach-Object { $_.CloseMainWindow() | Out-Null }
      Start-Sleep -Seconds 3
      $running | Where-Object { -not $_.HasExited } | Stop-Process -Force -ErrorAction SilentlyContinue
      Start-Sleep -Seconds 1
    }
    Get-ChildItem -LiteralPath $old -Force | Where-Object { $_.Name -ne 'models' } | Remove-Item -Recurse -Force -ErrorAction SilentlyContinue
    if (-not (Get-ChildItem -LiteralPath $old -Force)) { Remove-Item -LiteralPath $old -Force -ErrorAction SilentlyContinue }
  }
  foreach ($p in @([Environment]::GetFolderPath('Programs'), [Environment]::GetFolderPath('Desktop'))) {
    $lnk = Join-Path $p 'BloodRunner.lnk'
    if (Test-Path -LiteralPath $lnk) {
      $target = $shell.CreateShortcut($lnk).TargetPath
      if ($target -and ($places | Where-Object { $target.StartsWith("$_\", [StringComparison]::OrdinalIgnoreCase) })) { Remove-Item -LiteralPath $lnk -ErrorAction SilentlyContinue }
    }
  }
  foreach ($name in 'BloodRunner', '{F20E0013-5B09-4427-AFCA-EECE2B633554}_is1') {
    $key = "HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\$name"
    $at = [string](Get-ItemProperty -Path $key -ErrorAction SilentlyContinue).InstallLocation
    if ($at -and ($places -contains $at.TrimEnd('\'))) { Remove-Item -Path $key -Recurse -ErrorAction SilentlyContinue }
  }
  if ($isOld) {
    $gone = Join-Path $old 'bin'
    $reg = [Microsoft.Win32.Registry]::CurrentUser.OpenSubKey('Environment', $true)
    if ($reg -and $reg.GetValueNames() -contains 'Path') {
      $was = [string]$reg.GetValue('Path', '', [Microsoft.Win32.RegistryValueOptions]::DoNotExpandEnvironmentNames)
      $new = @($was -split ';' | Where-Object { [Environment]::ExpandEnvironmentVariables($_).TrimEnd('\') -ne $gone }) -join ';'
      if ($new -ne $was) { $reg.SetValue('Path', $new, $reg.GetValueKind('Path')) }
    }
    if ($reg) { $reg.Close() }
  }
}

function Install-BloodCode {
  $ErrorActionPreference = 'Stop'
  $ProgressPreference = 'SilentlyContinue'
  $repo = if ($env:BLOOD_REPO) { $env:BLOOD_REPO } else { 'BloodApps/BloodRunner' }
  $dir = if ($env:BLOOD_INSTALL_DIR) { $env:BLOOD_INSTALL_DIR } else { Join-Path $env:LOCALAPPDATA 'Programs\BloodCode' }
  $asset = 'BloodCode-windows-x64.zip'
  $ua = @{ 'User-Agent' = 'BloodCode-installer' }

  Write-Host ''
  Write-Host '  BloodCode' -ForegroundColor DarkYellow -NoNewline
  Write-Host '  fast local AI for 8 GB GPUs'
  Write-Host ''
  if (-not [Environment]::Is64BitOperatingSystem) { throw 'BloodCode needs 64-bit Windows 10 or 11.' }
  if ([Environment]::OSVersion.Version.Major -lt 10) { throw 'BloodCode needs Windows 10 or 11.' }
  [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12

  $tmp = Join-Path ([IO.Path]::GetTempPath()) ('blood-install-' + [guid]::NewGuid().ToString('N').Substring(0, 8))
  New-Item -ItemType Directory -Force $tmp | Out-Null
  try {
    $zip = Join-Path $tmp $asset
    $want = $null
    if ($env:BLOOD_ZIP) {
      Copy-Item $env:BLOOD_ZIP $zip
      if (Test-Path "$($env:BLOOD_ZIP).sha256") { $want = ((Get-Content "$($env:BLOOD_ZIP).sha256" -Raw).Trim() -split '\s+')[0] }
      Write-Host '  Using a local build.'
    } else {
      Write-Host '  Finding the latest release...'
      try {
        $rel = Invoke-RestMethod "https://api.github.com/repos/$repo/releases/latest" -Headers ($ua + @{ Accept = 'application/vnd.github+json' })
      } catch {
        if ([int]$_.Exception.Response.StatusCode -eq 404) { throw "$repo has no release yet, so there is nothing to install." }
        throw
      }
      $a = $rel.assets | Where-Object { $_.name -eq $asset } | Select-Object -First 1
      if (-not $a) { throw "The latest release ($($rel.tag_name)) has no $asset yet." }
      if ($a.digest -and $a.digest -like 'sha256:*') { $want = $a.digest.Substring(7) }
      else {
        $s = $rel.assets | Where-Object { $_.name -eq "$asset.sha256" } | Select-Object -First 1
        if ($s) { $want = ((Invoke-WebRequest $s.browser_download_url -Headers $ua -UseBasicParsing).Content.ToString().Trim() -split '\s+')[0] }
      }
      Write-Host ('  Downloading BloodCode {0} ({1:N0} MB)...' -f $rel.tag_name, ($a.size / 1MB))
      Invoke-WebRequest $a.browser_download_url -OutFile $zip -Headers $ua -UseBasicParsing
    }
    if ($want) {
      $got = (Get-FileHash $zip -Algorithm SHA256).Hash.ToLower()
      if ($got -ne $want.ToLower()) { throw 'The download does not match its SHA-256 checksum. Nothing was installed.' }
      Write-Host '  Checksum verified.'
    } else {
      Write-Host '  This release has no published checksum, so it was not verified.' -ForegroundColor DarkGray
    }

    Write-Host '  Unpacking...'
    Expand-Archive $zip -DestinationPath (Join-Path $tmp 'x') -Force
    $src = Join-Path $tmp 'x\BloodCode'
    if (-not (Test-Path (Join-Path $src 'BloodCode.exe'))) { throw 'The download does not look like a BloodCode build.' }

    $running = Get-Process BloodCode, BloodRunner, blood-engine -ErrorAction SilentlyContinue | Where-Object { $_.Path -and $_.Path.StartsWith($dir, [StringComparison]::OrdinalIgnoreCase) }
    if ($running) {
      Write-Host '  Closing the running BloodCode...'
      $running | ForEach-Object { $_.CloseMainWindow() | Out-Null }
      Start-Sleep -Seconds 3
      $running | Where-Object { -not $_.HasExited } | Stop-Process -Force -ErrorAction SilentlyContinue
    }

    New-Item -ItemType Directory -Force $dir | Out-Null
    robocopy $src $dir /MIR /XD models /R:2 /W:1 /NFL /NDL /NJH /NJS /NP | Out-Null
    if ($LASTEXITCODE -ge 8) { throw "Copying the files failed (robocopy code $LASTEXITCODE)." }
    $global:LASTEXITCODE = 0

    $exe = Join-Path $dir 'BloodCode.exe'
    $ico = Join-Path $dir 'resources\app\assets\icon.ico'
    $shell = New-Object -ComObject WScript.Shell
    $places = if ($env:BLOOD_SHORTCUT_DIR) { @($env:BLOOD_SHORTCUT_DIR) } else { @([Environment]::GetFolderPath('Programs'), [Environment]::GetFolderPath('Desktop')) }
    foreach ($p in $places) {
      New-Item -ItemType Directory -Force $p | Out-Null
      $l = $shell.CreateShortcut((Join-Path $p 'BloodCode.lnk'))
      $l.TargetPath = $exe
      $l.WorkingDirectory = $dir
      $l.IconLocation = "$ico,0"
      $l.Description = 'BloodCode: fast local AI'
      $l.Save()
    }
    Write-Host '  Added BloodCode to the Start menu and the desktop.'

    # The app was called BloodRunner. An install under that name is replaced; settings, chats and
    # models are not touched here, the app moves them when it starts.
    if (-not $env:BLOOD_SHORTCUT_DIR) { Remove-BloodRunner $dir $shell }

    $bin = Join-Path $dir 'bin'
    $hasCommand = Test-Path -LiteralPath (Join-Path $bin 'bloodcode.cmd')
    if ($hasCommand -and -not $env:BLOOD_SHORTCUT_DIR) {
      $reg = [Microsoft.Win32.Registry]::CurrentUser.OpenSubKey('Environment', $true)
      $old = [string]$reg.GetValue('Path', '', [Microsoft.Win32.RegistryValueOptions]::DoNotExpandEnvironmentNames)
      $kind = if ($reg.GetValueNames() -contains 'Path') { $reg.GetValueKind('Path') } else { [Microsoft.Win32.RegistryValueKind]::ExpandString }
      $have = $old -split ';' | Where-Object { [Environment]::ExpandEnvironmentVariables($_).TrimEnd('\') -eq $bin.TrimEnd('\') }
      if (-not $have) {
        $new = if ($old.TrimEnd(';')) { $old.TrimEnd(';') + ';' + $bin } else { $bin }
        $reg.SetValue('Path', $new, $kind)
        [Environment]::SetEnvironmentVariable('BLOOD_PATH_CHANGED', '1', 'User')
        [Environment]::SetEnvironmentVariable('BLOOD_PATH_CHANGED', $null, 'User')
      }
      $reg.Close()
      $other = Get-Command bloodcode -ErrorAction SilentlyContinue
      if (($env:Path -split ';') -notcontains $bin) { $env:Path = $env:Path.TrimEnd(';') + ';' + $bin }
      if ($other -and $other.Source -and -not $other.Source.StartsWith($dir, [StringComparison]::OrdinalIgnoreCase)) {
        Write-Host "  Another bloodcode comes first on your PATH ($($other.Source)). This one is: $bin\bloodcode.cmd" -ForegroundColor Yellow
      } else {
        Write-Host '  Added the bloodcode command for terminals. Start with: bloodcode help'
      }
    }

    if (-not $env:BLOOD_SHORTCUT_DIR) {
      $ver = (Get-Content (Join-Path $dir 'resources\app\package.json') -Raw | ConvertFrom-Json).version
      $key = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\BloodCode'
      New-Item -Path $key -Force | Out-Null
      $kb = [int]((Get-ChildItem $dir -Recurse -File | Measure-Object Length -Sum).Sum / 1KB)
      $props = @{ DisplayName = 'BloodCode'; DisplayVersion = $ver; Publisher = 'BloodCode contributors'; InstallLocation = $dir; DisplayIcon = $ico; UninstallString = "powershell.exe -NoProfile -ExecutionPolicy Bypass -File `"$dir\uninstall.ps1`"" }
      foreach ($k in $props.Keys) { Set-ItemProperty -Path $key -Name $k -Value $props[$k] }
      foreach ($k in 'NoModify', 'NoRepair') { New-ItemProperty -Path $key -Name $k -Value 1 -PropertyType DWord -Force | Out-Null }
      New-ItemProperty -Path $key -Name 'EstimatedSize' -Value $kb -PropertyType DWord -Force | Out-Null
    }

    Write-Host ''
    Write-Host "  Installed to $dir" -ForegroundColor Green
    Write-Host '  Uninstall any time from Settings > Apps.'
    Write-Host ''
    if (-not $env:BLOOD_NO_LAUNCH) {
      Write-Host '  Opening BloodCode...'
      Start-Process $exe -WorkingDirectory $dir
    }
  } finally {
    Remove-Item $tmp -Recurse -Force -ErrorAction SilentlyContinue
  }
}
Install-BloodCode
