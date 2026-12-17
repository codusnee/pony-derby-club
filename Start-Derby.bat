@echo off
REM Windows: 더블클릭하면 서버를 켜고 브라우저를 엽니다
cd /d "%~dp0"
start "" http://localhost:8080
node server\server.mjs
pause
