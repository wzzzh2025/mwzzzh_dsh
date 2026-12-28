@echo off
setlocal
pushd "%~dp0" || exit /b 1
set "DSH_HOME=%LOCALAPPDATA%\mwzzzh-dsh-040rc1-user"
set "DSH_PORT=3102"
rem Private temporary root for this DSH process and the local tools it starts.
set "TEMP=D:\tem\dsh"
set "TMP=%TEMP%"
set "TMPDIR=%TEMP%"
set "IDA_LAUNCHER_TEMP=%TEMP%\ida_launcher"
if not exist "%TEMP%\." mkdir "%TEMP%"
if not exist "%TEMP%\." (
  echo DSH could not create the temporary directory "%TEMP%".
  goto failed
)
if not exist "apps\web\dist\index.html" (
  echo Build the workspace first. See memory\ENV.md.
  goto failed
)
call npm.cmd exec --offline --registry=https://registry.npmjs.org --package=node@24.22.3 --package=pnpm@11.28.5 -- pnpm run start:web --host 127.0.0.1 --port %DSH_PORT%
if errorlevel 1 goto failed
popd
exit /b 0

:failed
echo DSH could not start. Check port %DSH_PORT% and the tool cache in memory\ENV.md.
popd
pause
exit /b 1
