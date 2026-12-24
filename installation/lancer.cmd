@echo off
rem Lance Seance sans fenetre (le raccourci passe par conhost --headless).
rem Copie par installer.ps1 dans %LOCALAPPDATA%\Seance, a cote de app\, node\ et donnees\.
rem Une mise a jour en attente (node-suivant, app-suivant) est appliquee avant le lancement.
setlocal
cd /d "%~dp0"
if /i "%~1"=="--relance" ping -n 3 127.0.0.1 >nul
call :echanger node
call :echanger app
"%~dp0node\node.exe" "%~dp0app\serveur\index.js" %*
exit /b %errorlevel%

:echanger
if not exist "%~1-suivant\" exit /b 0
if exist "%~1-ancien\" rmdir /s /q "%~1-ancien"
if exist "%~1\" move "%~1" "%~1-ancien" >nul 2>&1 || exit /b 0
move "%~1-suivant" "%~1" >nul 2>&1 || move "%~1-ancien" "%~1" >nul 2>&1
if exist "%~1-ancien\" rmdir /s /q "%~1-ancien"
exit /b 0
