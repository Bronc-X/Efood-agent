@echo off
setlocal
cd /d "%~dp0"

set "PYTHON="
if exist ".venv\Scripts\python.exe" set "PYTHON=.venv\Scripts\python.exe"
if not defined PYTHON if exist ".venv\python.exe" set "PYTHON=.venv\python.exe"
if defined PYTHON "%PYTHON%" -c "import uvicorn, fastapi, sqlalchemy" >nul 2>&1 || set "PYTHON="
if not defined PYTHON if exist "..\local-python\python.exe" set "PYTHON=..\local-python\python.exe"

if defined PYTHON "%PYTHON%" -c "import uvicorn, fastapi, sqlalchemy" >nul 2>&1 || set "PYTHON="

if not defined PYTHON (
  echo A Python runtime with the backend dependencies was not found.
  echo Install the backend dependencies, then run this file again.
  pause
  exit /b 1
)

"%PYTHON%" "scripts\local_server.py"
if errorlevel 1 pause
