@echo off
setlocal
cd /d "%~dp0"
powershell.exe -NoLogo -NoProfile -Command ^
  "$ErrorActionPreference = 'Stop';" ^
  "$version = (Get-Content -Raw -LiteralPath 'package.json' | ConvertFrom-Json).devDependencies.electron;" ^
  "$cpu = if ($env:PROCESSOR_ARCHITEW6432) { $env:PROCESSOR_ARCHITEW6432 } else { $env:PROCESSOR_ARCHITECTURE };" ^
  "$arch = switch ($cpu) { 'ARM64' { 'arm64' } 'AMD64' { 'x64' } default { throw 'Unsupported processor.' } };" ^
  "$runtime = Join-Path $env:LOCALAPPDATA ('OnMyWay\electron-' + $version + '-win32-' + $arch);" ^
  "$exe = Join-Path $runtime 'electron.exe';" ^
  "if (-not (Test-Path -LiteralPath $exe)) {" ^
  "  $staging = Join-Path ([IO.Path]::GetTempPath()) ([Guid]::NewGuid().ToString());" ^
  "  New-Item -ItemType Directory -Path $staging | Out-Null;" ^
  "  try {" ^
  "    $archive = 'electron-v' + $version + '-win32-' + $arch + '.zip';" ^
  "    $release = 'https://github.com/electron/electron/releases/download/v' + $version;" ^
  "    Write-Host ('Downloading Electron ' + $version + ' for the first launch...');" ^
  "    $zip = Join-Path $staging $archive;" ^
  "    Invoke-WebRequest -UseBasicParsing -Uri ($release + '/' + $archive) -OutFile $zip;" ^
  "    $sums = (Invoke-WebRequest -UseBasicParsing -Uri ($release + '/SHASUMS256.txt')).Content;" ^
  "    $prefix = '(?m)^([a-f0-9]{64})\s+\*?' + [regex]::Escape($archive) + '\r?$';" ^
  "    if ($sums -is [byte[]]) { $sums = [Text.Encoding]::UTF8.GetString($sums) };" ^
  "    $hash = [regex]::Match($sums, $prefix).Groups[1].Value;" ^
  "    if ((Get-FileHash -LiteralPath $zip -Algorithm SHA256).Hash -ne $hash) { throw 'Electron checksum mismatch.' };" ^
  "    Expand-Archive -LiteralPath $zip -DestinationPath $runtime -Force;" ^
  "  } finally { Remove-Item -Recurse -Force -LiteralPath $staging };" ^
  "};" ^
  "Start-Process -FilePath $exe -ArgumentList (([string][char]34) + (Get-Location).Path + [char]34)"
if errorlevel 1 pause
