# Désinstalle Séance (lancé depuis Paramètres > Applications, ou à la main).
# qBittorrent, Prowlarr, Radarr, Sonarr, tes films et tes séries restent en place ; ils ne démarrent plus avec Windows.
# Enregistré en UTF-8 avec BOM pour Windows PowerShell 5.1.
param([switch]$GarderDonnees)
$ErrorActionPreference = 'Stop'
$App = Split-Path $PSScriptRoot
$Dossier = Split-Path $App
$installee = Test-Path (Join-Path $Dossier 'lancer.cmd')
Set-Location $env:TEMP

Get-CimInstance Win32_Process -Filter "Name='node.exe'" | Where-Object { $_.CommandLine -and $_.CommandLine.Contains((Join-Path $App 'serveur\')) } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
Remove-Item (Join-Path ([Environment]::GetFolderPath('Startup')) 'Seance.lnk'), (Join-Path ([Environment]::GetFolderPath('Desktop')) 'Séance.lnk'), (Join-Path ([Environment]::GetFolderPath('Programs')) 'Séance.lnk') -ErrorAction SilentlyContinue
Remove-Item 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\Seance' -Recurse -ErrorAction SilentlyContinue

# La règle du pare-feu de l'accès téléphone, s'il a été activé : Windows demande une autorisation.
if (Get-NetFirewallRule -DisplayName 'Seance (reseau local)', 'Seance (telephone)' -ErrorAction SilentlyContinue) {
    try { Start-Process powershell.exe -Verb RunAs -Wait -WindowStyle Hidden -ArgumentList '-NoProfile', '-Command', "Remove-NetFirewallRule -DisplayName 'Seance (reseau local)','Seance (telephone)' -ErrorAction SilentlyContinue" } catch { Write-Host 'La règle du pare-feu de Séance est restée.' }
}

# Installée dans %LOCALAPPDATA%\Seance : le dossier part aussi (sauf ses données si on le demande). Depuis le projet, rien n'est effacé.
if ($installee) {
    Start-Sleep 1
    foreach ($d in 'app', 'node', 'node-suivant', 'app-suivant', 'lancer.cmd') { Remove-Item (Join-Path $Dossier $d) -Recurse -Force -ErrorAction SilentlyContinue }
    if (-not $GarderDonnees) { Remove-Item $Dossier -Recurse -Force -ErrorAction SilentlyContinue }
}
Write-Host 'Séance est désinstallée. qBittorrent, Prowlarr, Radarr et Sonarr restent installés, avec tes films et tes séries.'
Start-Sleep 3
