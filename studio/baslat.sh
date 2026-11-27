#!/usr/bin/env bash
# macOS/Linux: Video Stüdyosu render makinesini başlatır
cd "$(dirname "$0")"
[ -d .venv ] || { python3 -m venv .venv && .venv/bin/pip install -r requirements.txt; }
exec .venv/bin/python worker.py
