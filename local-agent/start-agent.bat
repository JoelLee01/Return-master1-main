@echo off
setlocal
cd /d "%~dp0\.."
if not exist "node_modules\.bin\tsx.cmd" (
  echo Local agent dependencies are missing.
  echo Run npm install in this folder, then start again.
  exit /b 1
)
echo Starting ReturnMaster local agent on 127.0.0.1:17831
"node_modules\.bin\tsx.cmd" local-agent\server.ts
