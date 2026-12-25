# L'icône de Séance à côté de l'horloge. Lancée par le serveur (serveur/systeme/icone.js), jamais à la main.
# Un choix du menu part sur la sortie standard (« ouvrir », « fermer ») ; une ligne reçue s'affiche en bulle et rend le menu.
# L'entrée standard se ferme quand le serveur s'arrête, même brutalement : l'icône s'en va avec lui.
# Enregistré en UTF-8 avec BOM pour Windows PowerShell 5.1.
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms, System.Drawing

function Send-Choix([string]$c) { [Console]::Out.WriteLine($c); [Console]::Out.Flush() }

$icone = New-Object Windows.Forms.NotifyIcon
# 32 pixels : Windows réduit l'image lui-même, elle reste nette sur un écran agrandi.
$icone.Icon = New-Object Drawing.Icon (Join-Path $PSScriptRoot 'seance.ico'), 32, 32
$icone.Text = 'Séance'

$ouvrir = New-Object Windows.Forms.MenuItem 'Ouvrir Séance'
$ouvrir.DefaultItem = $true
$ouvrir.Add_Click({ Send-Choix 'ouvrir' })
$fermer = New-Object Windows.Forms.MenuItem 'Fermer Séance et ses programmes'
$fermer.Add_Click({
    $ouvrir.Enabled = $fermer.Enabled = $false
    $icone.Text = 'Séance : fermeture…'
    Send-Choix 'fermer'
})
$icone.ContextMenu = New-Object Windows.Forms.ContextMenu
[void]$icone.ContextMenu.MenuItems.Add($ouvrir)
[void]$icone.ContextMenu.MenuItems.Add('-')
[void]$icone.ContextMenu.MenuItems.Add($fermer)

# Un clic suffit ; un double-clic n'ouvre pas deux pages.
$script:dernierClic = [DateTime]::MinValue
$icone.Add_MouseClick({
    if ($_.Button -ne 'Left' -or -not $ouvrir.Enabled -or ([DateTime]::Now - $script:dernierClic).TotalSeconds -lt 1) { return }
    $script:dernierClic = [DateTime]::Now
    Send-Choix 'ouvrir'
})

# [Console]::In lirait en bloquant le menu : on lit le flux lui-même, sans attendre.
$entree = New-Object IO.StreamReader ([Console]::OpenStandardInput()), (New-Object Text.UTF8Encoding $false)
$script:lecture = $entree.ReadLineAsync()
$minuteur = New-Object Windows.Forms.Timer
$minuteur.Interval = 300
$minuteur.Add_Tick({
    if (-not $script:lecture.IsCompleted) { return }
    if ($script:lecture.IsFaulted -or $null -eq $script:lecture.Result) { $minuteur.Stop(); [Windows.Forms.Application]::Exit(); return }
    $ouvrir.Enabled = $fermer.Enabled = $true
    $icone.Text = 'Séance'
    $icone.ShowBalloonTip(5000, 'Séance', $script:lecture.Result, 'Info')
    $script:lecture = $entree.ReadLineAsync()
})
$minuteur.Start()

$icone.Visible = $true
try { [Windows.Forms.Application]::Run() } finally { $icone.Visible = $false; $icone.Dispose() }
