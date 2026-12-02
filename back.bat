@echo off
echo ============================================
echo   ContextAI Backend Server (FastAPI)
echo   URL: http://127.0.0.1:8000
echo   Docs: http://127.0.0.1:8000/docs
echo ============================================
call "%~dp0contenv\Scripts\activate.bat"
cd /d "%~dp0backend"
uvicorn app.main:app --host 127.0.0.1 --port 8000
