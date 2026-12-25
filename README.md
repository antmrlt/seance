# Séance

**Chercher un film ou une série, suivre son arrivée, le regarder sous-titré : dans une seule fenêtre.**

![Windows 10 et 11](https://img.shields.io/badge/Windows-10%20%7C%2011-0078D6) ![Docker](https://img.shields.io/badge/Docker-compose-2496ED) ![Node 22 ou plus](https://img.shields.io/badge/Node-%E2%89%A5%2022-339933)

![La bibliothèque de Séance : arrivées en cours et films prêts](docs/bibliotheque.jpg)

Séance est une application locale qui pilote qBittorrent, Prowlarr, Radarr, Sonarr et SRT Merger. Elle les installe, les relie, les met à jour et les relance, sans que tu aies à ouvrir leurs pages.

*Captures réalisées avec des données de démonstration.*

## Sommaire

- [Fonctionnalités](#fonctionnalités)
- [Installation](#installation)
- [Prise en main](#prise-en-main)
- [Utilisation](#utilisation)
- [Configuration](#configuration)
- [Comment ça marche](#comment-ça-marche)
- [Sécurité](#sécurité)
- [Dépannage](#dépannage)
- [Limites connues](#limites-connues)
- [Développement](#développement)
- [Licence et crédits](#licence-et-crédits)

## Fonctionnalités

- Recherche de films et de séries, avec choix de la qualité, de la langue (VF, VO) et de la version la plus légère.
- Page **Découvrir** : les titres du moment et ceux que tes sources proposent, filtrés par type et par genre.
- Page **Paramètres** : téléchargements, affichage, langues, réseau, schéma des programmes, services et compte.
- Interface en français, anglais, espagnol ou allemand (**Paramètres**, partie **Affichage**), appareil par appareil. Les textes sont dans `app/langues/textes.txt`, et un test refuse une phrase oubliée. Les notifications Windows et l'installeur restent en français.
- Fiche en pleine page : image du film, note, résumé, bande-annonce, distribution, et les versions de tes sources avec leur langue, leur résolution et leur taille.
- L'adresse retient la page, la recherche, les filtres et la fiche ouverte : actualiser ou revenir en arrière ramène au même endroit.
- Note des spectateurs d'AlloCiné sur les cartes et dans le tri « Les mieux notés », avec celle de la presse sur les fiches.
- Suivi de chaque arrivée en quatre étapes (version, téléchargement, rangement, sous-titres), avec pause et annulation.
- Sous-titres trouvés, synchronisés sur la voix et intégrés au fichier, dans les langues de ton choix ; tri des pistes audio.
- Changement de version d'un film ou d'une saison.
- Ajout de sources avec les filtres de Prowlarr.
- Compte protégé par un mot de passe (avec, si tu veux, un code du téléphone), ou par une clé d'accès (empreinte, visage).
- Installation sous Linux par un script, avec Jellyfin en option.
- Hébergement sur un serveur Linux, ouvert à Internet en HTTPS avec Caddy ou avec ton nginx.
- Accès depuis un téléphone ou un autre PC à l'adresse `http://seance.local`, avec téléchargement sur l'appareil.
- Avec Docker et sans Jellyfin, ce que tu demandes s'enregistre sur ton ordinateur dès que c'est prêt.
- Proton VPN (abonnement payant) ou un autre VPN devant qBittorrent : s'il se coupe, rien ne se télécharge.
- Installation et mises à jour des programmes depuis **Paramètres**, partie **Services**.
- Notifications Windows, limite de vitesse, espace disque et ménage des téléchargements terminés.

## Installation

### Windows 10 et 11 (64 bits)

Depuis le dépôt :

```powershell
git clone https://github.com/antmrlt/seance.git
seance\installation\installer.cmd
```

Pour une machine sans git, `npm run paquet` fabrique `dist/Seance-<version>.exe` et `.zip` : lance l'exécutable, ou décompresse le zip et double-clique sur `Installer Seance.cmd`.

L'installeur :

1. copie Séance dans `%LOCALAPPDATA%\Seance`, sans droits d'administrateur ;
2. télécharge un Node.js réservé à Séance (dernière version LTS, empreinte vérifiée) ;
3. reprend les réglages d'une installation précédente ;
4. la fait démarrer avec Windows et ajoute une icône sur le Bureau et dans le menu Démarrer ;
5. l'inscrit dans Paramètres > Applications ;
6. l'ouvre : tu crées ton compte, pendant que la partie **Services** des paramètres installe ou met à jour les programmes puis les relie.

Windows demande une autorisation pour qBittorrent, qui s'installe dans Program Files. Il n'en existe pas de version sans fenêtre pour Windows : Séance le démarre caché, avec son icône près de l'horloge, et on s'en sert par sa page web. Les films et séries vont dans `C:\Media` ; pour un autre dossier : `installer.cmd -Media D:\Media`. Relancer l'installeur d'une version plus récente met Séance à jour sans perdre les réglages.

### Linux et Mac (Docker)

Tout tourne en conteneurs : Séance (avec ffmpeg), qBittorrent, Prowlarr, Radarr et Sonarr. Il faut Docker 28 ou plus récent avec `docker compose`, sur un processeur x86-64 ou ARM 64 bits.

Sous Linux, un script affiche un lien : tout se règle dans le navigateur (dossier des médias, Jellyfin, nom de domaine, VPN), puis il écrit `.env` et démarre la pile :

```bash
git clone https://github.com/antmrlt/seance.git && cd seance
bash installation/installer.sh
```

La page n'écoute que sur `127.0.0.1` et demande le lien complet ; sur un serveur distant, le script donne la commande `ssh -L` à lancer sur ton ordinateur. Laisse le terminal ouvert jusqu'à la fin. Pour répondre dans le terminal à la place, dis non à la première question, ou ajoute `--terminal`.

Le relancer permet de changer de réponse : il garde les autres réglages de `.env`, et retire le conteneur devenu inutile (Jellyfin, Caddy) sans toucher aux films. `bash installation/installer.sh --aide` liste les options pour répondre sans questions.

Sur Mac, ou pour tout régler à la main, remplace le script par :

```bash
cp .env.example .env      # PUID et PGID : ce que répondent `id -u` et `id -g`
docker compose up -d
```

Le premier démarrage construit l'image et télécharge les autres, ce qui prend quelques minutes. Ouvre ensuite `http://127.0.0.1:7900` : les programmes sont reliés automatiquement. Pour créer ton compte, il faut le code d'installation : le bouton « Ouvrir Séance » de l'assistant le remplit, le script l'affiche, et il est aussi donné par `docker compose exec seance node serveur/compte/secours.js`.

| Variable de `.env` | Rôle | Par défaut |
|---|---|---|
| `PUID`, `PGID` | Propriétaire des fichiers | `1000` |
| `MEDIA` | Films, séries et téléchargements (sur un seul disque, pour les liens) | `./media` |
| `CONFIG` | Réglages des programmes | `./config` |
| `SEANCE_PORT`, `QBITTORRENT_PORT`, `PROWLARR_PORT`, `RADARR_PORT`, `SONARR_PORT` | Ports publiés sur `127.0.0.1` | `7900`, `8090`, `9696`, `7878`, `8989` |
| `JELLYFIN_PORT`, `JELLYFIN_ECOUTE` | Port de Jellyfin, et adresse où il écoute (`0.0.0.0` pour le réseau local) | `8096`, `127.0.0.1` |

Mettre à jour : `git pull`, `docker compose pull`, puis `docker compose up -d --build`. Arrêter : `docker compose down` (fichiers et réglages restent).

En Docker, c'est Docker qui installe et relance les programmes : les boutons correspondants n'existent pas, ni « Ouvrir le dossier » ni les notifications Windows.

#### Jellyfin (facultatif)

[Jellyfin](https://jellyfin.org) sert à regarder les films et les séries depuis la machine qui les télécharge, sur une télé ou un téléphone. Le script propose de l'installer ; à la main, ajoute `docker-compose.jellyfin.yml` à `COMPOSE_FILE`.

À la première visite, crée tout de suite le compte administrateur : Jellyfin le donne au premier venu. Ce compte est distinct de celui de Séance. Ajoute ensuite deux bibliothèques, `/data/films` et `/data/series`, montées en lecture seule.

Jellyfin n'écoute que sur `127.0.0.1`. Sur un réseau local, le script propose de l'ouvrir aux autres appareils. Avec un nom de domaine, il reste fermé : passe par un tunnel SSH (`ssh -L 8096:127.0.0.1:8096 utilisateur@serveur`). Le script et les relais ne le publient pas sur Internet.

### Sur un serveur, ouvert à Internet

Il faut un serveur Linux avec Docker, un nom de domaine qui pointe vers lui (enregistrement A, et AAAA s'il a une adresse IPv6), et ses ports 80 et 443 ouverts (TCP, plus UDP 443 pour HTTP/3 avec Caddy). Donne ce nom au script d'installation, ou ajoute à la main dans `.env` :

```sh
COMPOSE_FILE=docker-compose.yml:docker-compose.internet.yml
SEANCE_DOMAINE=films.exemple.fr
```

Lance `docker compose up -d`, lis le code d'installation avec `docker compose exec seance node serveur/compte/secours.js`, puis ouvre `https://films.exemple.fr` et crée ton compte. Ajoute ensuite une clé d'accès sur ton téléphone, dans **Paramètres**, partie **Compte**.

[Caddy](https://caddyserver.com) obtient et renouvelle le certificat.

**Si nginx est déjà sur le serveur**, ou si les ports 80 et 443 sont pris, le script n'installe pas Caddy. Il écrit une configuration nginx dans `config/nginx/seance.conf` et affiche les commandes à lancer (copie, vérification, puis `certbot` pour le certificat) : il ne modifie pas le système lui-même. À la main, les étapes sont en tête de [`docker/nginx.conf`](docker/nginx.conf), avec `docker-compose.nginx.yml` à la place de `docker-compose.internet.yml`.

**Si [BunkerWeb](https://www.bunkerweb.io) sert déjà une autre application sur le serveur**, Séance passe par lui, sur un nom à elle (un sous-domaine suffit, avec un enregistrement A). Le script le reconnaît, prépare un `docker-compose.override.yml` et, avec ton accord, le pose à côté du compose de BunkerWeb puis recrée ses conteneurs : l'autre site est coupé un court instant. Ce fichier passe BunkerWeb en plusieurs sites et règle celui de Séance (méthodes `PUT` et `DELETE`, vidéos sans copie sur le disque, pas de bannissement sur les réponses 401). Pour défaire, supprime-le et relance `docker compose up -d` dans ce dossier. Les deux piles se rejoignent sur le réseau `seance-facade`, sans sortie vers Internet.

N'ajoute pas d'enregistrement AAAA pour ce nom si le réseau Docker de BunkerWeb n'a pas l'IPv6 : tous les visiteurs en IPv6 auraient la même adresse, et les essais ratés de l'un bloqueraient les autres.

Dans les trois cas, seule la page de connexion est joignable : qBittorrent, Prowlarr, Radarr et Sonarr restent sur `127.0.0.1`. Pour ouvrir leurs pages ou voir leurs identifiants, passe par un tunnel SSH : `ssh -L 7900:127.0.0.1:7900 -L 7878:127.0.0.1:7878 utilisateur@serveur`.

Avec le VPN en plus : `COMPOSE_FILE=docker-compose.yml:docker-compose.vpn.yml:docker-compose.internet.yml`. Vérifie que ton hébergeur accepte le torrent : beaucoup l'interdisent ou suspendent le serveur à la première plainte.

Séance ne protège pas le serveur lui-même : SSH par clé uniquement, mises à jour automatiques du système, et une sauvegarde du dossier `config`.

<details>
<summary><b>Serveur sans écran, sur le réseau local seulement</b></summary>

Dans `.env` :

```bash
SEANCE_ECOUTE_RESEAU=0.0.0.0     # ouvre le port 7911 au réseau
SEANCE_ACCES_RESEAU=1            # active l'accès sans passer par l'interface
SEANCE_ADRESSE=192.168.1.20      # l'adresse (ou le nom, ex. serveur.local) du serveur, pour l'afficher
```

Puis `docker compose up -d`, et `docker compose exec seance node serveur/docker/code.js` donne le code à 8 chiffres. Ouvre `http://192.168.1.20:7911` et saisis-le. La liaison n'est pas chiffrée : réseau local de confiance seulement, jamais sur Internet.

Pour tout gérer à distance, identifiants compris, passe par un tunnel SSH avec le même numéro de port : `ssh -L 7900:127.0.0.1:7900 utilisateur@serveur`. Ne change pas la publication du port 7900 sur `127.0.0.1` : il n'est pas chiffré.

qBittorrent télécharge sans port entrant ouvert. Pour mieux partager, décommente les lignes `6881` de `docker-compose.yml` et redirige ce port sur ta box.

</details>

<details>
<summary><b>Sur Mac (non testé)</b></summary>

- Installe [Docker Desktop](https://www.docker.com/products/docker-desktop/) et active son démarrage à l'ouverture de session.
- `PUID` et `PGID` : ceux de `id -u` et `id -g`, souvent 501 et 20.
- Place `MEDIA` et `CONFIG` dans ton dossier utilisateur (`/Users/...`), partagé avec Docker Desktop.
- Empêche la mise en veille tant qu'un téléchargement doit avancer.

</details>

## Prise en main

1. Page **Sources** : ajoute au moins une source dont tu as le droit de télécharger le contenu.
2. Tape un titre dans la barre de recherche, puis choisis la qualité et la langue.
3. Suis l'arrivée sur la page **Arrivées**. Quand le film est « Prêt », ouvre son dossier ou télécharge-le sur l'appareil que tu utilises.
4. Dans **Paramètres**, partie **Langues et sous-titres**, choisis tes langues de sous-titres.

## Utilisation

![La fiche d'un film](docs/fiche.jpg)

### Langues et sous-titres

Les paramètres proposent les sous-titres à ajouter (une ou plusieurs langues) et les pistes audio à garder. Par défaut : sous-titres français, toutes les pistes audio. Si tu choisis des langues audio, la version originale est gardée en plus (réglable), et un fichier ne reste jamais sans son. « Retirer les autres sous-titres » enlève du fichier ceux des langues non cochées. Les réglages de l'application de bureau SRT Merger ne sont pas pris en compte.

Un changement vaut pour les prochaines arrivées. Pour un film déjà là, sa fiche propose « Chercher des sous-titres » ou « Appliquer mes langues ».

### Changer de version

Utile quand une version a des sous-titres incrustés ou une mauvaise image : « Changer de version » sur la fiche d'un film, « Versions » sur une saison. La version choisie remplace l'ancienne, même si Radarr ou Sonarr la jugent moins bonne, et le film n'est plus surveillé pour que l'ancienne ne revienne pas. Les versions dont le nom annonce des sous-titres incrustés (KORSUB, HC…) sont signalées et jamais conseillées ; un nom qui ne l'annonce pas ne garantit rien.

### Ton compte

Séance demande de se connecter partout, y compris sur le PC où elle tourne. Il n'y a qu'un compte. Pour entrer :

- le mot de passe, 12 caractères au moins ;
- ou une clé d'accès : l'empreinte, le visage ou le code de l'appareil. Elle demande l'adresse HTTPS du serveur ; sur le PC, ouvre `http://localhost:7900` au lieu de `127.0.0.1`.

Un code du téléphone (Google Authenticator, 2FAS, Aegis…) peut être demandé en plus du mot de passe. Il est désactivé au départ et s'active dans **Paramètres**, partie **Compte** ; c'est conseillé si Séance est ouverte sur Internet. Dix codes de secours, affichés à l'activation, remplacent alors le téléphone une fois chacun. La page **Compte** (réglages, puis Sécurité) change le mot de passe, règle le code du téléphone, ajoute et retire des clés, montre et déconnecte les appareils, et tient le journal des connexions.

**Mot de passe perdu.** Depuis la machine où tourne Séance, cette commande efface le compte pour en créer un nouveau. Les films et les réglages ne bougent pas.

```sh
docker compose exec seance node serveur/compte/secours.js effacer
```

```powershell
& "$env:LOCALAPPDATA\Seance\node\node.exe" "$env:LOCALAPPDATA\Seance\app\serveur\compte\secours.js" effacer
```

### Depuis un téléphone ou un autre PC

**Paramètres**, partie **Réseau et appareils**, bloc **Autres appareils** : active « Accès réseau », puis ouvre `http://seance.local` sur l'autre appareil et saisis le code à 8 chiffres. L'appareil doit être sur le même réseau, et Windows doit classer ce réseau comme « privé ». Couper l'accès ferme les ports et oublie les appareils.

Séance annonce elle-même ce nom sur le réseau (mDNS) : rien à régler sur la box ni sur le téléphone. Il faut un iPhone, un Android 12 ou plus récent, un PC Windows ou un Mac ; sinon, l'adresse en chiffres affichée en dessous marche aussi. Si un autre programme occupe le port 80 du PC, l'adresse devient `http://seance.local:7911`. Si l'accès était déjà activé avant que ce nom existe, coupe-le puis réactive-le pour ouvrir le pare-feu. Avec Docker, Séance n'annonce pas ce nom : mets celui de ton serveur dans `SEANCE_ADRESSE`.

« Télécharger ici » (sur la fiche d'un film) et « Télécharger » (à côté d'un épisode) enregistrent la vidéo sur l'appareil. Sur un PC, clic droit puis « Enregistrer le lien sous… » pour choisir le dossier.

### Enregistrement automatique (Docker sans Jellyfin)

Sans Jellyfin, un film ou un épisode demandé depuis un ordinateur s'y enregistre tout seul dès qu'il est prêt, sous-titres compris. Il faut un onglet Séance ouvert ; s'il était fermé, l'envoi part à la réouverture. Seul le navigateur qui a fait la demande le reçoit, et les films déjà dans la bibliothèque ne partent pas. Les fichiers restent sur le serveur.

Dans **Paramètres**, « Enregistrer sur cet appareil dès que c'est prêt » se règle appareil par appareil. Il est éteint par défaut sur un téléphone ou une tablette, et quand Jellyfin est installé.

Au deuxième fichier, le navigateur peut demander d'autoriser les téléchargements multiples. Un envoi bloqué ou interrompu n'est pas relancé : utilise alors « Télécharger ici ». Dans un onglet en arrière-plan, les envois s'arrêtent quand la session expire (2 heures, ou 7 jours avec « Rester connecté »).

### VPN (Proton)

qBittorrent ne télécharge qu'à travers le VPN, et plus du tout s'il se coupe. Il faut un abonnement Proton payant : [l'offre gratuite bloque le torrent](https://protonvpn.com/support/p2p-vpn-redirection).

**Sur Windows**, installe l'application Proton VPN et connecte-toi, puis **Paramètres**, partie **Réseau et appareils**, bloc **VPN** : « Passer par Proton VPN ». Séance ne voit jamais ton compte Proton. qBittorrent garde le réglage, même Séance fermée. Le même bloc accepte la carte réseau d'un autre VPN. Seul qBittorrent est attaché au VPN : pour les recherches et le reste du PC, c'est l'application Proton qui décide.

**Avec Docker**, un conteneur [gluetun](https://github.com/qdm12/gluetun) se place devant qBittorrent. Sur [account.protonvpn.com](https://account.protonvpn.com), ouvre **Téléchargements** puis **Configuration WireGuard**, crée une configuration et télécharge-la. Le script d'installation demande alors sa ligne `PrivateKey` (saisie invisible), ou le chemin du fichier `.conf` ; `bash installation/installer.sh --vpn-fichier proton.conf` répond sans question, et `--sans-vpn` retire le VPN.

Sans le script, mets la valeur `PrivateKey` dans `.env` :

```sh
COMPOSE_FILE=docker-compose.yml:docker-compose.vpn.yml
WIREGUARD_PRIVATE_KEY=...
SERVER_COUNTRIES=Netherlands
```

Lance `docker compose up -d`, puis vérifie la sortie : `docker compose exec qbittorrent curl -s https://api.ipify.org` doit afficher une autre adresse que celle de ta box. Si le VPN ne s'établit pas, qBittorrent ne démarre pas.

La redirection de port de Proton n'est pas réglée par Séance : les téléchargements fonctionnent sans, mais moins de pairs peuvent se connecter à toi.

### La page Services

![La page Services](docs/services.png)

Pour chaque programme : état, version, mise à jour disponible, et les boutons Installer, Mettre à jour, Démarrer, Arrêter, Redémarrer et Ouvrir.

| Réglage | Effet |
|---|---|
| Toujours lancé | Séance démarre le programme avec elle et le relance s'il s'arrête, trois fois par heure au plus |
| Avec Windows | Séance démarre à l'ouverture de session ; les autres programmes passent par elle |
| Icône près de l'horloge (Windows) | Un clic ouvre Séance ; clic droit, « Fermer Séance et ses programmes » arrête aussi qBittorrent, Prowlarr, Radarr et Sonarr. L'icône du Bureau relance tout |
| Relier et réparer | Remet en place la liaison entre les programmes |
| Identifiants | Affiche les mots de passe que Séance a créés |

Les mises à jour viennent de GitHub (Radarr, Sonarr, Prowlarr), de SourceForge (qBittorrent) et de nodejs.org, et sont vérifiées toutes les 6 heures.

## Configuration

Une fois installée, Séance vit dans `%LOCALAPPDATA%\Seance` :

| Dossier | Contenu |
|---|---|
| `app\` | L'application |
| `node\` | Son Node.js |
| `donnees\` | `config.json` (facultatif, clés dans [`serveur/config.js`](serveur/config.js)), identifiants chiffrés, journaux `seance.log` et `services.log` |
| `lancer.cmd` | Lance Séance sans fenêtre, après avoir appliqué une mise à jour en attente |

## Comment ça marche

```mermaid
flowchart LR
  N[Navigateur] -->|127.0.0.1:7900| S[Séance]
  S --> R[Radarr<br/>films]
  S --> So[Sonarr<br/>séries]
  S --> P[Prowlarr<br/>sources]
  S --> Q[qBittorrent]
  P --> R
  P --> So
  R --> Q
  So --> Q
  R -->|après rangement| T[SRT Merger<br/>sous-titres]
  So -->|après rangement| T
```

Quand tu ajoutes un film :

1. Radarr cherche une version dans les sources de Prowlarr et l'envoie à qBittorrent.
2. Une fois le téléchargement fini, le film est rangé dans `C:\Media\films`, dans un dossier « Titre (Année) » : Radarr en exige un par film. Séance retire ensuite l'année du nom du fichier, environ deux minutes après.
3. SRT Merger trouve les sous-titres, les synchronise sur la voix et les intègre au MKV.
4. Windows affiche une notification.

En Docker, c'est Séance qui surveille les imports et lance SRT Merger.

Sur Windows, Radarr, Sonarr et Prowlarr n'écoutent que le PC, et Séance leur crée un mot de passe s'ils n'en avaient pas. qBittorrent ouvre son interface sur `127.0.0.1:8090`. Un réglage que tu as changé toi-même dans un de ces programmes n'est pas écrasé, et l'ancien fichier de réglages de qBittorrent est conservé (`qBittorrent.ini.avant-seance`).

## Sécurité

- Par défaut, Séance n'écoute que sur `127.0.0.1`, demande de se connecter et refuse les demandes venant d'autres sites.
- Le mot de passe est haché avec scrypt (128 Mo par essai). Le secret des codes est chiffré avec une clé tirée du mot de passe. Des sessions et des codes de secours, il ne reste que l'empreinte : le fichier du compte ne suffit pas pour entrer.
- Cinq essais ratés par adresse et cinquante en tout, par quart d'heure. Un appareil déjà connecté une fois et les clés d'accès ont leur propre limite : une attaque ne peut pas t'enfermer dehors. La réponse ne dit pas si c'est le mot de passe ou le code qui est faux.
- Une session dure 12 heures (2 sans s'en servir), ou 30 jours (7 sans s'en servir) avec « Rester connecté ». Les réglages de sécurité redemandent une vérification après dix minutes.
- Sur un serveur, créer le compte demande un code écrit dans les données de Séance : le premier venu ne peut pas le prendre à ta place.
- Quelqu'un qui a la main sur la machine ou sur ta session Windows peut lire les données de Séance et effacer le compte.
- Les clés API ne quittent pas le serveur. Sur Windows, les identifiants sont chiffrés pour ton compte ; en Docker, ils sont dans un fichier non chiffré, lisible par le seul utilisateur de Séance.
- L'accès réseau, coupé par défaut, ouvre les ports 80 et 7911 (Docker : 7911 seul), limités au réseau local et protégés par un code, avec un nombre d'essais limité. Les identifiants, ce réglage et le VPN restent réservés au PC.
- L'accès réseau est en HTTP, sans chiffrement, et son code remplace le compte : ne l'active que sur un réseau de confiance. Il n'existe pas quand Séance est ouverte à Internet (`SEANCE_DOMAINE`).
- Jellyfin, s'il est installé, a son propre compte, que celui de Séance ne protège pas. Il n'écoute que sur `127.0.0.1`, sauf si tu l'ouvres à ton réseau.

## Dépannage

| Problème | À vérifier |
|---|---|
| Le téléphone n'atteint pas Séance | Windows classe peut-être le réseau comme « public » : passe-le en « privé ». Si seul `seance.local` échoue, utilise l'adresse en chiffres |
| « Accès refusé » avec Docker | `docker compose logs seance` donne l'adresse à ajouter dans `SEANCE_SOURCES` |
| Pas de certificat HTTPS | Le nom doit pointer vers le serveur et les ports 80 et 443 être ouverts : `docker compose logs relais` dit ce qui bloque |
| « Trop d'essais » | Attends un quart d'heure, ou utilise une clé d'accès |
| « Accès refusé » derrière nginx | Attendu en HTTP : lance `certbot` pour passer en HTTPS |
| Un film prêt ne s'enregistre pas tout seul | Onglet Séance ouvert, réglage « Enregistrer sur cet appareil » allumé, téléchargements multiples autorisés. Sinon « Télécharger ici » |
| Pas de sous-titres | Journal `C:\Media\outils\sous-titres.log` (Docker : `config/seance/outils/sous-titres.log`), puis le bouton sur la fiche |
| Un programme ne démarre pas | **Paramètres**, partie **Services**, puis les journaux `seance.log` et `services.log` |

## Limites connues

- Torrents uniquement : l'Usenet n'est pas géré.
- `http://seance.local` a été vérifié depuis le PC sous Windows, pas encore depuis un téléphone. Deux PC avec Séance sur le même réseau se disputeraient ce nom.
- L'ouverture à Internet a été essayée avec un certificat local, pas encore avec un vrai nom de domaine. Les clés d'accès ont été essayées avec un appareil simulé dans Edge. Le code de connexion n'a pas été audité par quelqu'un d'extérieur.
- Le VPN n'a pas été essayé avec un compte Proton réel. Sous Windows, la liaison est testée avec un faux qBittorrent ; sous Docker, la coupure est vérifiée avec un serveur VPN injoignable.
- Sur la page Découvrir, la mention VF est déduite des noms de fichiers, et la fiche cherche les versions avec le titre français.
- Ouvrir la fiche d'un film ou d'une série pas encore ajoutés interroge toutes tes sources ; les versions trouvées sont gardées dix minutes.
- L'image, la distribution et la bande-annonce viennent des services de fiches de Radarr et de Sonarr. Pour les séries, il n'y a ni bande-annonce ni réalisation, et les noms des rôles sont en anglais.
- AlloCiné n'a pas d'API ouverte : Séance lit la page du titre quand tu ouvres sa fiche, et prépare en arrière-plan celles de Découvrir, une toutes les 2,5 secondes, en commençant par les titres à l'écran. La première fois, compte plus d'une heure pour 1 800 titres. Elle garde les notes une semaine. En attendant, ou si AlloCiné n'a rien, la carte montre une autre note, ramenée sur 5 et signalée (« TMDB » ou « TV »). Si le site change sa page ou refuse la demande, la note disparaît, sans gêner le reste. Un titre que Wikidata ne relie pas à AlloCiné n'a pas de note.
- Docker a été essayé avec Docker Engine 29 sur Ubuntu 24.04 (x86-64, WSL2). La version ARM 64 bits n'a tourné qu'en émulation. macOS, Docker Desktop et le téléchargement de séries sous Docker ne sont pas testés.
- Le script d'installation a été essayé sous WSL2, pas sur un vrai serveur. La configuration nginx a été essayée avec une autorité de certification de test, pas avec Let's Encrypt.
- Derrière BunkerWeb, Séance a été essayée avec la version 1.6.14 seulement, certificat Let's Encrypt compris.
- L'enregistrement automatique a été essayé dans Edge sur des données de démonstration, pas avec de vrais téléchargements de Radarr et Sonarr, ni dans Firefox ou Safari.

## Désinstaller

Paramètres > Applications > Séance, ou `installation\desinstaller.ps1`. qBittorrent, Prowlarr, Radarr, Sonarr, les films et les séries restent en place.

## Développement

Node 22 ou plus. Le serveur n'a aucune dépendance ; l'interface est en React, et sa version compilée (`interface/`) est livrée avec le dépôt, pour que l'installation n'ait rien à compiler.

```powershell
npm install        # React, Vite et polices
npm test           # tests, avec de faux services et un faux Windows
npm run demo       # serveur sur de fausses données : http://127.0.0.1:7901
npm run dev        # interface avec rechargement à chaud, en plus de la démo
npm run build      # compile app/ vers interface/
npm run paquet     # dist/Seance-<version>.zip et .exe
```

| Dossier | Contenu |
|---|---|
| `app/` | L'interface (React) |
| `serveur/` | Le serveur local ; `systeme/` gère les programmes Windows, `docker/` la pile en conteneurs |
| `interface/` | L'interface compilée |
| `outils/` | Le script des sous-titres et la ligne de commande de SRT Merger |
| `installation/`, `construire/` | Installeur Windows, script d'installation Linux et fabrication du paquet |
| `docker/` | Fichiers utilisés par l'image Docker, configurations de Caddy et de nginx |
| `test/` | Tests et faux services |

## Licence et crédits

qBittorrent, Prowlarr, Radarr et Sonarr sont des projets indépendants, téléchargés depuis leurs sources officielles et non inclus dans ce dépôt. `outils/srtmerger/` contient la ligne de commande compilée de [SRT Merger](https://github.com/antmrlt/srtmerger), sous licence GPL-3.0 (voir les fichiers de ce dossier). Les affiches viennent de TMDB et TheTVDB, par Radarr et Sonarr. Aucune licence n'est définie pour le reste du projet.

Séance est un outil de gestion. N'ajoute que des sources et ne télécharge que des contenus dont tu as le droit.
