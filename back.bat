@echo off
call "%~dp0contenv\Scripts\activate.bat"
cd /d "%~dp0backend"
uvicorn app.main:app --host 127.0.0.1 --port 8000
