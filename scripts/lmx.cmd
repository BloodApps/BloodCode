@echo off
setlocal
set "ELECTRON_RUN_AS_NODE=1"
"%~dp0..\BloodRunner.exe" "%~dp0..\resources\app\dist\main\cli.js" %*
exit /b %errorlevel%
