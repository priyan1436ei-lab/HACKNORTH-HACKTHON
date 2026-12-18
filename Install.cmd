@echo off
cd /d "%~dp0"
py -3.12 -m venv .venv || goto failed
.venv\Scripts\python.exe install.py || goto failed
echo Installed. Run Start-Agent-Lab.cmd
pause
exit /b 0
:failed
echo Install failed. Check the error above and TROUBLESHOOTING.md
pause
exit /b 1
