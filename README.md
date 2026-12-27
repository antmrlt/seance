# Séance

**Chercher un film ou une série, suivre son arrivée, le regarder sous-titré : dans une seule fenêtre.**

![Windows 10 et 11](https://img.shields.io/badge/Windows-10%20%7C%2011-0078D6) ![Linux avec Docker](https://img.shields.io/badge/Linux-Docker-2496ED) ![Licence GPL-3.0](https://img.shields.io/badge/licence-GPL--3.0-f0a640)

![L'accueil de Séance : la recherche, puis les arrivées en cours](docs/accueil.jpg)

Séance installe qBittorrent, Prowlarr, Radarr et Sonarr, les relie entre eux et les pilote à ta place. Tu tapes un titre ; elle trouve une version, la télécharge, la range et ajoute les sous-titres.

**[Télécharger pour Windows](https://github.com/antmrlt/seance/releases/latest/download/Seance.exe)** · [Installer sous Linux](#linux-docker) · [Documentation](https://antmrlt.github.io/seance-site/fr/docs/) · [Site](https://antmrlt.github.io/seance-site/fr/)

## Ce qu'elle fait

- **Recherche** de films et de séries, avec le choix de la qualité, de la langue (VF ou VO) et du poids du fichier.
- **Découvrir** : les titres du moment que tes sources ont vraiment, avec leur note AlloCiné ou TMDB.
- **Arrivées** suivies en direct, de la recherche aux sous-titres, avec pause et annulation.
- **Sous-titres** dans tes langues, calés sur la voix et ajoutés au fichier.
- **VPN** en option : s'il se coupe, rien ne se télécharge.
- **Téléphone et autres PC** : scanne un QR code pour ouvrir Séance sur ton réseau.
- **Serveur** : ouverte à Internet en HTTPS, protégée par un mot de passe ou une clé d'accès.
- Interface en français, anglais, espagnol et allemand.

| Découvrir | La fiche d'un film |
|---|---|
| ![La page Découvrir](docs/decouvrir.jpg) | ![La fiche d'un film et ses versions](docs/fiche.jpg) |
| **La bibliothèque** | **Les arrivées** |
| ![La bibliothèque : arrivées et films prêts](docs/bibliotheque.jpg) | ![Deux films en téléchargement, étape par étape](docs/arrivees.jpg) |

*Captures faites avec des données de démonstration et de vieux films.*

## Installer

### Windows 10 et 11 (64 bits)

1. Télécharge **[Seance.exe](https://github.com/antmrlt/seance/releases/latest/download/Seance.exe)** et lance-le.
2. Séance s'ouvre : crée ton compte. Pendant ce temps, elle installe et relie les autres programmes.

Le fichier n'est pas signé, et Windows peut afficher un avertissement : choisis « Informations complémentaires », puis « Exécuter quand même ».

Séance s'installe sans droits d'administrateur. Windows demande une autorisation pour qBittorrent, qui va dans Program Files.

Les films et les séries vont dans `C:\Media`. Pour un autre dossier, télécharge [Seance.zip](https://github.com/antmrlt/seance/releases/latest/download/Seance.zip), décompresse-le, puis lance dans ce dossier :

```powershell
& ".\Installer Seance.cmd" -Media D:\Media
```

### Linux (Docker)

Il faut Docker 28 ou plus récent avec `docker compose`, sur un processeur x86-64 ou ARM 64 bits.

```sh
git clone https://github.com/antmrlt/seance.git && bash seance/installation/installer.sh
```

Le script affiche un lien, et tout se règle dans le navigateur : dossier des médias, Jellyfin, nom de domaine, VPN. Il démarre ensuite les conteneurs et donne le code pour créer ton compte sur `http://127.0.0.1:7900`.

Relance-le pour changer une réponse. Les autres réglages et les films ne bougent pas.

## Prendre en main

1. Dans **Sources**, ajoute au moins une source dont tu as le droit de télécharger le contenu. Séance n'en fournit aucune.
2. Tape un titre et ajoute-le.
3. Suis-le dans **Arrivées**. Quand il est « Prêt », ouvre son dossier ou télécharge-le sur ton appareil.
4. Dans **Paramètres**, partie **Langues et sous-titres**, choisis tes langues.

La [documentation](https://antmrlt.github.io/seance-site/fr/docs/) détaille chaque page.

## VPN

Avec un VPN, qBittorrent ne passe plus que par lui. Pour Proton, il faut un abonnement payant : [l'offre gratuite bloque le torrent](https://protonvpn.com/support/p2p-vpn-redirection).

**Sous Windows**, connecte l'application Proton VPN, puis ouvre **Paramètres**, partie **Réseau et appareils**, et clique sur « Passer par Proton VPN ». Un autre VPN marche aussi.

**Avec Docker**, crée une configuration WireGuard sur [account.protonvpn.com](https://account.protonvpn.com), télécharge-la, puis lance dans le dossier de Séance :

```sh
bash installation/installer.sh --vpn-fichier proton.conf
```

Pour vérifier, cette commande doit afficher une autre adresse que celle de ta box :

```sh
docker compose exec qbittorrent curl -s https://api.ipify.org
```

## Depuis un téléphone ou un autre PC

Dans **Paramètres**, partie **Réseau et appareils**, active « Autres appareils », scanne le QR code et saisis le code à 8 chiffres. Les deux appareils doivent être sur le même réseau.

![La page Réseau et appareils](docs/reseau.jpg)

Avec Docker, ouvre d'abord le port au réseau. Dans `.env` :

```sh
SEANCE_ECOUTE_RESEAU=0.0.0.0
SEANCE_ADRESSE=192.168.1.20
```

`SEANCE_ADRESSE` est l'adresse de ton serveur. Lance ensuite `docker compose up -d`.

Cette liaison n'est pas chiffrée : ne l'active que sur un réseau de confiance. Pour ouvrir Séance à Internet, donne un nom de domaine au script d'installation, qui s'occupe du HTTPS. La [documentation](https://antmrlt.github.io/seance-site/fr/docs/#internet) explique comment préparer le serveur.

## Gérer les programmes

![La partie Services des paramètres](docs/services.jpg)

**Sous Windows**, tout se passe dans **Paramètres**, partie **Services** : installer, mettre à jour, démarrer, arrêter, réparer.

**Avec Docker**, dans le dossier de Séance :

| Pour | Commande |
|---|---|
| Mettre à jour | `git pull && docker compose pull && docker compose up -d --build` |
| Arrêter | `docker compose down` |
| Lire le journal | `docker compose logs seance` |
| Relire le code d'installation | `docker compose exec seance node serveur/compte/secours.js` |

Les réglages de `.env` sont dans la [documentation](https://antmrlt.github.io/seance-site/fr/docs/#env-variables).

### Mettre à jour Séance sous Windows

Télécharge la nouvelle version et lance-la. Tes réglages sont gardés.

### Désinstaller

Sous Windows, dans Paramètres, Applications, Séance. qBittorrent, Prowlarr, Radarr, Sonarr et tes films restent en place, mais ces programmes ne démarrent plus avec Windows. Ton compte et les réglages de Séance sont effacés.

## Mot de passe perdu

Depuis la machine où tourne Séance, cette commande efface le compte pour en créer un nouveau. Les films et les réglages ne bougent pas.

Avec Docker :

```sh
docker compose exec seance node serveur/compte/secours.js effacer
```

Sous Windows, dans PowerShell :

```powershell
& "$env:LOCALAPPDATA\Seance\node\node.exe" "$env:LOCALAPPDATA\Seance\app\serveur\compte\secours.js" effacer
```

## Comment ça marche

```mermaid
flowchart LR
  T[Toi] --> S[Séance]
  S --> R[Radarr<br/>films]
  S --> So[Sonarr<br/>séries]
  R & So --> P[Prowlarr<br/>recherche]
  R & So --> Q[qBittorrent<br/>téléchargement]
  Q --> D[Ton disque]
  M[SRT Merger<br/>sous-titres] --> D
```

Par défaut, Séance n'écoute que sur ta machine et demande de se connecter. Le reste est dans la page [Sécurité](https://antmrlt.github.io/seance-site/fr/docs/#security), et les pannes courantes dans [Dépannage](https://antmrlt.github.io/seance-site/fr/docs/#troubleshooting).

## Contribuer

Une idée, un bug, une traduction ? N'hésite pas : [ouvre un ticket](https://github.com/antmrlt/seance/issues) ou [propose une modification](https://github.com/antmrlt/seance/pulls).

## Licence

Séance est un logiciel libre sous licence [GPL-3.0](LICENSE). Elle utilise [SRT Merger](https://github.com/antmrlt/srtmerger), sous la même licence. qBittorrent, Prowlarr, Radarr et Sonarr sont des projets indépendants, téléchargés depuis leurs sources officielles. Les affiches viennent de TMDB et de TheTVDB.

Séance est un outil de gestion. N'ajoute que des sources et ne télécharge que des contenus dont tu as le droit.
