@echo off
if "%~1"=="" (
  start "" "%~dp0..\BloodCode.exe"
  exit /b 0
)
setlocal
set "ELECTRON_RUN_AS_NODE=1"
"%~dp0..\BloodCode.exe" "%~dp0..\resources\app\dist\main\cli.js" %*
exit /b %errorlevel%
