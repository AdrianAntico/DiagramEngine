@echo off
setlocal
where.exe node.exe >nul 2>nul
if errorlevel 1 (
  echo Diagram Studio needs Node.js 22.12 or newer with npm.
  echo Install Node.js, then open this launcher again.
  pause
  exit /b 1
)
node.exe "%~dp0studio\start-windows.mjs"
if errorlevel 1 (
  echo.
  echo Diagram Studio could not start. See the setup message above.
  pause
  exit /b 1
)
