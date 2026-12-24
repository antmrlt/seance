@echo off
rem Installe ou met a jour Seance pour ce compte Windows. Double-clic suffit.
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0installer.ps1" %*
if errorlevel 1 pause
