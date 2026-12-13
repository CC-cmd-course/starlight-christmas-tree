@echo off
setlocal
where node >nul 2>nul
if errorlevel 1 (
    echo Node.js is required. Install it from https://nodejs.org/ and try again.
    pause
    exit /b 1
)
echo Opening the Christmas Tree. Keep this window open while using it.
node "%~dp0serve.cjs"
if errorlevel 1 pause
