@echo off
cd /d "%~dp0"
if not exist "node_modules" goto notbuilt
if not exist "apps\web\dist\index.html" goto notbuilt
call npm run preview -- -- --open
if errorlevel 1 pause
exit /b
:notbuilt
echo Not built yet. Run: npm install   then: npm run build
pause
exit /b 1
