# Installe ou met à jour Séance pour ce compte Windows, sans droits d'administrateur, puis lui confie le reste :
# qBittorrent, Prowlarr, Radarr, Sonarr et les sous-titres s'installent (ou se mettent à jour) depuis sa fenêtre.
# Marche sur un Windows neuf : Windows PowerShell 5.1 suffit, Node.js est téléchargé à part pour Séance.
#   installer.cmd [-Media D:\Media] [-Dossier <dossier>] [-SansOuvrir]
# Enregistré en UTF-8 avec BOM : Windows PowerShell 5.1 lit sinon les accents de travers.
param([string]$Media = '', [string]$Dossier = "$env:LOCALAPPDATA\Seance", [switch]$SansOuvrir)
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
[Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12

$Source = Split-Path $PSScriptRoot
$App = Join-Path $Dossier 'app'
$Donnees = Join-Path $Dossier 'donnees'
$Node = Join-Path $Dossier 'node\node.exe'
$Demarrage = [Environment]::GetFolderPath('Startup')
$Lien = Join-Path $Demarrage 'Seance.lnk'
$Conhost = "$env:SystemRoot\System32\conhost.exe"
$Port = 7900

function Write-Etape([string]$t) { Write-Host "OK  $t" -ForegroundColor Green }
function New-Raccourci([string]$Chemin, [string]$Cible, [string]$Arguments, [string]$Icone, [string]$DossierTravail) {
    $r = (New-Object -ComObject WScript.Shell).CreateShortcut($Chemin)
    $r.TargetPath = $Cible
    $r.Arguments = $Arguments
    $r.WorkingDirectory = $DossierTravail
    $r.IconLocation = $Icone
    $r.Save()
}
function Test-Port { [bool](Get-NetTCPConnection -State Listen -LocalPort $Port -ErrorAction SilentlyContinue) }
# Trois essais : un serveur répond parfois de travers une fois (400, 503…) sans raison.
function Get-Web([string]$Url, [string]$Vers = '', [switch]$Json) {
    for ($essai = 1; ; $essai++) {
        try {
            if ($Json) { return Invoke-RestMethod $Url -UseBasicParsing }
            if ($Vers) { Invoke-WebRequest $Url -OutFile $Vers -UseBasicParsing; return }
            return [string](Invoke-WebRequest $Url -UseBasicParsing).Content
        } catch {
            if ($essai -ge 3) { throw "Téléchargement impossible de $Url : $($_.Exception.Message)" }
            Start-Sleep -Seconds (2 * $essai)
        }
    }
}
function Expand-Zip([string]$Zip, [string]$Vers) {
    if (Test-Path $Vers) { Remove-Item $Vers -Recurse -Force }
    New-Item -ItemType Directory $Vers | Out-Null
    $tar = "$env:SystemRoot\System32\tar.exe"
    if (Test-Path $tar) { & $tar -xf $Zip -C $Vers; if ($LASTEXITCODE -eq 0) { return } }
    Expand-Archive -LiteralPath $Zip -DestinationPath $Vers -Force
}

try {
    if ([Environment]::OSVersion.Version.Major -lt 10 -or -not [Environment]::Is64BitOperatingSystem) { throw 'Séance demande Windows 10 ou 11, en 64 bits.' }
    Write-Host "Installation de Séance dans $Dossier`n"

    # ---- 1. Arrêter Séance si elle tourne : l'ancienne installation (lancée depuis le projet) comme celle-ci ----
    $anciennes = @(Join-Path $Source 'donnees')
    $serveurs = @(Join-Path $App 'serveur\index.js')
    if (Test-Path $Lien) {
        $r = (New-Object -ComObject WScript.Shell).CreateShortcut($Lien)
        if ($r.Arguments -match '"([^"]+)\\serveur\\index\.js"') { $anciennes += Join-Path $Matches[1] 'donnees'; $serveurs += $Matches[0].Trim('"') }
    }
    Get-CimInstance Win32_Process -Filter "Name='node.exe'" | Where-Object { $c = $_.CommandLine; $c -and ($serveurs | Where-Object { $c.Contains($_) }) } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
    for ($i = 0; (Test-Port) -and $i -lt 20; $i++) { Start-Sleep -Milliseconds 500 }
    if (Test-Port) { throw "Le port $Port est pris par un autre programme. Ferme-le puis relance l'installation." }

    # ---- 2. L'application ----
    New-Item -ItemType Directory -Force $Dossier, $Donnees | Out-Null
    $dejaLa = (Test-Path $App) -and ((Resolve-Path $Source).Path -eq (Resolve-Path $App).Path)
    if (-not $dejaLa) {
        $exclus = 'donnees', 'node_modules', '.git', 'dist', 'app', 'design', 'test', 'construire', '.claude' | ForEach-Object { Join-Path $Source $_ }
        & robocopy.exe $Source $App /MIR /XD @exclus /XF package-lock.json vite.config.js .gitignore .gitattributes /NFL /NDL /NJH /NJS /NP | Out-Null
        if ($LASTEXITCODE -ge 8) { throw "Copie impossible vers $App (robocopy : $LASTEXITCODE)." }
    }
    Copy-Item (Join-Path $Source 'installation\lancer.cmd') (Join-Path $Dossier 'lancer.cmd') -Force
    $version = (Get-Content (Join-Path $App 'package.json') -Raw | ConvertFrom-Json).version
    Write-Etape "Séance $version"

    # ---- 3. Node.js, rien que pour Séance (la dernière LTS, empreinte vérifiée) ----
    $nodeOk = $false
    if (Test-Path $Node) { $nodeOk = [int]((& $Node -v) -replace '^v(\d+).*', '$1') -ge 22 }
    if (-not $nodeOk) {
        Write-Host '    Téléchargement de Node.js…'
        # Rangée dans une variable d'abord : PowerShell 5.1 passerait sinon toute la liste au filtre d'un bloc.
        $versions = Get-Web 'https://nodejs.org/dist/index.json' -Json
        $v = $versions | Where-Object { $_.lts -and [int]($_.version.TrimStart('v').Split('.')[0]) -ge 22 -and $_.files -contains 'win-x64-zip' } | Select-Object -First 1
        if (-not $v) { throw 'Aucune version de Node.js trouvée sur nodejs.org.' }
        $nom = "node-$($v.version)-win-x64"
        $zip = Join-Path $env:TEMP "$nom.zip"
        Get-Web "https://nodejs.org/dist/$($v.version)/$nom.zip" $zip
        $sommes = Get-Web "https://nodejs.org/dist/$($v.version)/SHASUMS256.txt"
        $attendu = [regex]::Match($sommes, "([0-9a-f]{64})\s+$([regex]::Escape("$nom.zip"))").Groups[1].Value
        if (-not $attendu -or (Get-FileHash $zip -Algorithm SHA256).Hash -ne $attendu.ToUpper()) { Remove-Item $zip -Force; throw 'Node.js téléchargé est abîmé (empreinte différente). Relance l''installation.' }
        $tmp = Join-Path $env:TEMP 'seance-node'
        Expand-Zip $zip $tmp
        if (Test-Path (Join-Path $Dossier 'node')) { Remove-Item (Join-Path $Dossier 'node') -Recurse -Force }
        Move-Item (Join-Path $tmp $nom) (Join-Path $Dossier 'node')
        Remove-Item $tmp, $zip -Recurse -Force -ErrorAction SilentlyContinue
    }
    Write-Etape "Node.js $(& $Node -v)"

    # ---- 4. Les données de l'ancienne installation : réglages, identifiant qBittorrent, journal ----
    foreach ($d in ($anciennes | Select-Object -Unique)) {
        if ((Test-Path $d) -and (Resolve-Path $d).Path -ne (Resolve-Path $Donnees).Path) {
            & robocopy.exe $d $Donnees /E /XC /XN /XO /NFL /NDL /NJH /NJS /NP | Out-Null
            Write-Etape "Données reprises de $d"
        }
    }
    if ($Media) {
        $f = Join-Path $Donnees 'config.json'
        $c = if (Test-Path $f) { Get-Content $f -Raw | ConvertFrom-Json } else { New-Object PSObject }
        $c | Add-Member media $Media -Force
        # Ce dossier vaut pour tout : il remplace ceux choisis dans Séance.
        foreach ($k in 'films', 'series') { $c.PSObject.Properties.Remove($k) }
        [IO.File]::WriteAllText($f, ($c | ConvertTo-Json), (New-Object Text.UTF8Encoding $false))
        Write-Etape "Films et séries dans $Media"
    }

    # ---- 5. Raccourcis. Seule Séance démarre avec Windows : c'est elle qui lance et surveille les autres ----
    Get-ChildItem $Demarrage -Filter *.lnk | ForEach-Object {
        $t = (New-Object -ComObject WScript.Shell).CreateShortcut($_.FullName).TargetPath
        if ($t -match '\\(Radarr|Sonarr|Prowlarr|qbittorrent)\.exe$') { Remove-Item $_.FullName }
    }
    $icone = Join-Path $App 'installation\seance.ico'
    New-Raccourci $Lien $Conhost "--headless cmd.exe /d /c `"$(Join-Path $Dossier 'lancer.cmd')`"" $icone $Dossier
    $ouvrir = "--headless `"$Node`" `"$(Join-Path $App 'serveur\ouvrir.js')`""
    New-Raccourci (Join-Path ([Environment]::GetFolderPath('Desktop')) 'Séance.lnk') $Conhost $ouvrir $icone $Dossier
    New-Raccourci (Join-Path ([Environment]::GetFolderPath('Programs')) 'Séance.lnk') $Conhost $ouvrir $icone $Dossier
    Write-Etape 'Démarrage avec Windows, icônes sur le Bureau et dans le menu Démarrer'

    # ---- 6. Désinstallation depuis Paramètres > Applications ----
    $cle = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\Seance'
    New-Item $cle -Force | Out-Null
    $taille = [int]((Get-ChildItem $Dossier -Recurse -File -ErrorAction SilentlyContinue | Measure-Object Length -Sum).Sum / 1KB)
    @{ DisplayName = 'Séance'; DisplayVersion = $version; Publisher = 'Séance'; DisplayIcon = $icone; InstallLocation = $Dossier
       UninstallString = "powershell.exe -NoProfile -ExecutionPolicy Bypass -File `"$(Join-Path $App 'installation\desinstaller.ps1')`"" }.GetEnumerator() | ForEach-Object { Set-ItemProperty $cle $_.Key $_.Value }
    foreach ($k in 'NoModify', 'NoRepair') { Set-ItemProperty $cle $k 1 -Type DWord }
    Set-ItemProperty $cle EstimatedSize $taille -Type DWord

    # ---- 7. Lancer Séance et lui confier le reste ----
    # Séance demande un compte : la demande passe par un fichier, qu'elle lit et efface à son démarrage.
    New-Item -ItemType Directory -Force $Donnees | Out-Null
    New-Item -ItemType File -Force (Join-Path $Donnees 'a-installer') | Out-Null
    explorer.exe $Lien
    for ($i = 0; -not (Test-Port); $i++) {
        if ($i -ge 60) { throw "Séance ne démarre pas : voir $Donnees\seance.log" }
        Start-Sleep -Milliseconds 500
    }
    Write-Etape 'Séance tourne'
    if (-not $SansOuvrir) { Start-Process $Node -ArgumentList "`"$(Join-Path $App 'serveur\ouvrir.js')`"", '#/services' -WindowStyle Hidden }
    Write-Host "`nTout se passe maintenant dans le navigateur : http://127.0.0.1:$Port"
    Write-Host "Séance installe qBittorrent, Prowlarr, Radarr, Sonarr et les sous-titres (ou les met à jour)."
    Write-Host 'Crée ton compte dans le navigateur, puis suis l''avancement page Services. Windows demandera une autorisation pour qBittorrent.'
} catch {
    Write-Host "`nL'installation s'est arrêtée : $($_.Exception.Message)" -ForegroundColor Red
    exit 1
}
