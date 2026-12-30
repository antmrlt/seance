# Séance

**Find a film or a series, follow its arrival, watch it with subtitles: all in one window.**

![Windows 10 and 11](https://img.shields.io/badge/Windows-10%20%7C%2011-0078D6) ![Linux with Docker](https://img.shields.io/badge/Linux-Docker-2496ED) ![GPL-3.0 licence](https://img.shields.io/badge/licence-GPL--3.0-f0a640)

![Séance's home page: the search box, then current arrivals](docs/home.jpg)

Séance installs qBittorrent, Prowlarr, Radarr and Sonarr, links them together and runs them for you. You type a title; it finds a version, downloads it, files it and adds the subtitles.

**[Download for Windows](https://github.com/antmrlt/seance/releases/latest/download/Seance.exe)** · [Install on Linux](#linux-docker) · [Documentation](https://antmrlt.github.io/seance-site/docs/) · [Website](https://antmrlt.github.io/seance-site/)

## What it does

- **Search** for films and series, and choose the quality, the language (French or original) and the file size.
- **Series** season by season: a whole season, or a single episode.
- **Discover** current titles that your sources actually have, with their AlloCiné or TMDB rating.
- **Arrivals** followed live, from search to subtitles, with pause and cancel.
- **Subtitles** in your languages, synced to the voices and added to the file.
- **Watch now**: start a film or an episode while it downloads, on a computer or a phone. Séance takes the best-seeded version and plays it as soon as enough is ahead.
- **VPN**, optional: if it drops, nothing downloads.
- **Phone and other PCs**: scan a QR code to open Séance on your network.
- **Server**: open to the Internet over HTTPS, protected by a password or a passkey.
- Interface in English, French, Spanish and German.

| Discover | A film's page |
|---|---|
| ![The Discover page](docs/discover.jpg) | ![A film's page and its versions](docs/film.jpg) |
| **The library** | **Arrivals** |
| ![The library: arrivals and films ready to watch](docs/library.jpg) | ![Two films downloading, step by step](docs/arrivals.jpg) |

*Screenshots taken with demo data and old films.*

## Install

### Windows 10 and 11 (64-bit)

1. Download **[Seance.exe](https://github.com/antmrlt/seance/releases/latest/download/Seance.exe)** and run it.
2. Séance opens: create your account. Meanwhile, it installs and links the other programs.

The file is not signed, and Windows may show a warning: choose “More info”, then “Run anyway”.

Séance installs without administrator rights. Windows asks for permission for qBittorrent, which goes into Program Files.

Films and series go into `C:\Media`. To put them elsewhere, open **Settings**, under **Downloads**, then “Folders”. To move the downloads folder too, download [Seance.zip](https://github.com/antmrlt/seance/releases/latest/download/Seance.zip), unzip it, then run this in that folder:

```powershell
& ".\Installer Seance.cmd" -Media D:\Media
```

### Linux (Docker)

You need Docker 28 or newer with `docker compose`, on an x86-64 or 64-bit ARM processor.

```sh
git clone https://github.com/antmrlt/seance.git && bash seance/installation/installer.sh
```

The script shows a link, and you set everything up in the browser: media folder, Jellyfin, domain name, VPN. It then starts the containers and gives you the code to create your account at `http://127.0.0.1:7900`.

Run it again to change an answer. Your other settings and your films stay as they are.

## Get started

1. In **Sources**, add at least one source whose content you have the right to download. Séance does not provide any.
2. Type a title and add it.
3. Follow it in **Arrivals**. When it is “Ready”, open its folder or download it to your device.
4. In **Settings**, under **Languages and subtitles**, choose your languages.

The [documentation](https://antmrlt.github.io/seance-site/docs/) covers each page in detail.

## VPN

With a VPN, qBittorrent goes through it and nothing else. Proton requires a paid plan: [the free plan blocks torrents](https://protonvpn.com/support/p2p-vpn-redirection).

**On Windows**, connect the Proton VPN app, then open **Settings**, under **Network and devices**, and click “Use Proton VPN”. Other VPNs work too.

**With Docker**, create a WireGuard configuration on [account.protonvpn.com](https://account.protonvpn.com), download it, then run this in Séance's folder:

```sh
bash installation/installer.sh --vpn-fichier proton.conf
```

To check, this command must show a different address from your router's:

```sh
docker compose exec qbittorrent curl -s https://api.ipify.org
```

## From a phone or another PC

In **Settings**, under **Network and devices**, turn on “Other devices”, scan the QR code and sign in with an account. Both devices must be on the same network. This connection is not encrypted: use it at home only, with a password you do not use elsewhere.

## Watch now

On a film's page, **Watch now** starts the film while it downloads. Séance picks the best-seeded version (1080p H.264 when there is one), asks qBittorrent to download it in order, and plays it in the browser as soon as enough is ahead. Like a streaming service, nothing stays afterwards: when you close the player, what Séance downloaded only to watch is deleted (the download and its files, and the film itself if it was added for this), unless you press **Keep** in the player. A film or an episode already on disk or already wanted (monitored), or a download someone had already started, is never deleted. A film already there has a **Watch** button.

Series work the same way, episode by episode: an episode already on its way (alone or inside a season pack) is reused, otherwise Sonarr grabs the best-seeded single episode, or a season pack when the single episode is poorly seeded. Inside a pack, only the episode's file is put first in qBittorrent; the rest of the pack still completes. The next episode gets ready halfway through and starts on its own at the end. A next episode prepared but never watched is deleted too.

Phones play it too: ffmpeg turns the video into HLS, copied as is when it is H.264 with AAC sound, converted otherwise (720p on a phone, 1080p at most). One conversion runs at a time. ffmpeg is in the Docker image; on Windows, it comes with the subtitles (Services page). The [documentation](https://antmrlt.github.io/seance-site/docs/#watch) gives the details and the limits.

## Accounts

The first account is the administrator: it changes every setting and adds the others in **Settings**, under **Accounts**. If you create it from another device, Séance asks for the 8-digit access code (with Docker: `docker compose exec seance node serveur/docker/code.js`).

Other accounts search, request and download. For each one, choose where its downloads go:

- **On the server**: they stay there, for everyone. With Docker, “Download here” sends a single title to the device instead, as below.
- **On their device** (Docker only): the server downloads the film, sends it to their browser, then deletes it a few minutes after it has been fully received. What was already on the server stays there.

![The Network and devices page](docs/network.jpg)

With Docker, open the port to your network first. In `.env`:

```sh
SEANCE_ECOUTE_RESEAU=0.0.0.0
SEANCE_ADRESSE=192.168.1.20
```

`SEANCE_ADRESSE` is your server's address. Then run `docker compose up -d`.

This connection is not encrypted: only turn it on on a network you trust. To open Séance to the Internet, give the install script a domain name and it takes care of HTTPS. The [documentation](https://antmrlt.github.io/seance-site/docs/#internet) explains how to prepare the server.

## Manage the programs

![The Services section of the settings](docs/services.jpg)

**On Windows**, everything is in **Settings**, under **Services**: install, update, start, stop, repair.

**With Docker**, in Séance's folder:

| To | Command |
|---|---|
| Update | `git pull && docker compose pull && docker compose up -d --build` |
| Stop | `docker compose down` |
| Read the log | `docker compose logs seance` |
| See the setup code again | `docker compose exec seance node serveur/compte/secours.js` |

The `.env` settings are listed in the [documentation](https://antmrlt.github.io/seance-site/docs/#env-variables).

### Update Séance on Windows

Download the new version and run it. Your settings are kept.

### Uninstall

On Windows, go to Settings, Apps, Séance. qBittorrent, Prowlarr, Radarr, Sonarr and your films stay in place, but these programs no longer start with Windows. Your account and Séance's settings are deleted.

## Lost password

From the machine running Séance, this command deletes all accounts so you can create a new administrator. If another account lost its password, the administrator can give it a new one instead. Films and settings stay as they are.

With Docker:

```sh
docker compose exec seance node serveur/compte/secours.js effacer
```

On Windows, in PowerShell:

```powershell
& "$env:LOCALAPPDATA\Seance\node\node.exe" "$env:LOCALAPPDATA\Seance\app\serveur\compte\secours.js" effacer
```

## How it works

```mermaid
flowchart LR
  T[You] --> S[Séance]
  S --> R[Radarr<br/>films]
  S --> So[Sonarr<br/>series]
  R & So --> P[Prowlarr<br/>search]
  R & So --> Q[qBittorrent<br/>download]
  Q --> D[Your disk]
  M[SRT Merger<br/>subtitles] --> D
```

By default, Séance only listens on your machine and asks you to sign in. See [Security](https://antmrlt.github.io/seance-site/docs/#security) for the rest, and [Troubleshooting](https://antmrlt.github.io/seance-site/docs/#troubleshooting) for common problems.

## Contribute

An idea, a bug, a translation? You're welcome to [open an issue](https://github.com/antmrlt/seance/issues) or [suggest a change](https://github.com/antmrlt/seance/pulls).

## Licence

Séance is free software under the [GPL-3.0](LICENSE) licence. It uses [SRT Merger](https://github.com/antmrlt/srtmerger), under the same licence. qBittorrent, Prowlarr, Radarr and Sonarr are independent projects, downloaded from their official sources. Posters come from TMDB and TheTVDB.

Séance is a management tool. Only add sources and download content you have the right to use.
