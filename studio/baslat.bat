@echo off
REM Windows: Video Stüdyosu render makinesini başlatır
cd /d %~dp0
if not exist .venv (
  py -3.12 -m venv .venv
  .venv\Scripts\pip install -r requirements.txt
)
.venv\Scripts\python worker.py
pause
