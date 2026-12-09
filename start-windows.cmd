@echo off
setlocal
set "staging="
pushd "%~dp0" || exit /b 1

set "version="
for /f "tokens=2 delims=:, " %%V in ('findstr /r /c:"^[ ]*.electron.:" package.json') do set "version=%%~V"
if not defined version (
    echo The Electron version could not be read from package.json.
    goto failure
)

set "cpu=%PROCESSOR_ARCHITECTURE%"
if defined PROCESSOR_ARCHITEW6432 set "cpu=%PROCESSOR_ARCHITEW6432%"
set "arch="
if /i "%cpu%"=="AMD64" set "arch=x64"
if /i "%cpu%"=="ARM64" set "arch=arm64"
if not defined arch (
    echo This game requires Windows on x64 or ARM64.
    goto failure
)

set "cache=%LOCALAPPDATA%\OnMyWay"
set "runtime=electron-%version%-win32-%arch%"
set "exe=%cache%\%runtime%\electron.exe"
if exist "%exe%" goto launch

set "staging=%cache%\download-%RANDOM%-%RANDOM%"
mkdir "%staging%" || goto failure
set "archive=electron-v%version%-win32-%arch%.zip"
set "release=https://github.com/electron/electron/releases/download/v%version%"
echo Downloading Electron %version% for the first launch...
curl.exe --fail --location --silent --show-error --retry 2 --output "%staging%\%archive%" "%release%/%archive%" || goto failure
curl.exe --fail --location --silent --show-error --retry 2 --output "%staging%\SHASUMS256.txt" "%release%/SHASUMS256.txt" || goto failure

set "hash="
for /f "usebackq tokens=1,2" %%H in ("%staging%\SHASUMS256.txt") do (
    if "%%I"=="*%archive%" set "hash=%%H"
    if "%%I"=="%archive%" set "hash=%%H"
)
if not defined hash goto checksum_failure
certutil.exe -hashfile "%staging%\%archive%" SHA256 > "%staging%\actual-sha256.txt" || goto checksum_failure
findstr /i /x /l /c:"%hash%" "%staging%\actual-sha256.txt" >nul || goto checksum_failure

tar.exe -xf "%staging%\%archive%" -C "%staging%" || goto failure
if not exist "%staging%\electron.exe" goto failure
del "%staging%\%archive%" "%staging%\SHASUMS256.txt" "%staging%\actual-sha256.txt"
ren "%staging%" "%runtime%"
if not exist "%exe%" goto failure
if exist "%staging%\" rd /s /q "%staging%"
set "staging="

:launch
start "" "%exe%" .
if errorlevel 1 goto failure
popd
exit /b 0

:checksum_failure
echo Could not verify the Electron archive.
:failure
if defined staging if exist "%staging%\" rd /s /q "%staging%"
echo Could not start the game. See the Windows build link in README.md.
popd
pause
exit /b 1
