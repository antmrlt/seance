# Séance

Une seule fenêtre pour chercher un film ou une série, suivre son téléchargement et gérer les sources. qBittorrent, Prowlarr, Radarr, Sonarr et srtmerger tournent derrière, et Séance s'occupe d'eux : installation, mises à jour, démarrage avec Windows, relance en cas d'arrêt.

## Installer

Sur n'importe quel Windows 10 ou 11 (64 bits), même neuf : lance `Seance-<version>.exe`, ou décompresse `Seance-<version>.zip` et double-clique sur `Installer Seance.cmd`. Depuis le projet, `installation\installer.cmd` fait la même chose.

L'installeur :

1. copie Séance dans `%LOCALAPPDATA%\Seance` (sans droits d'administrateur) ;
2. télécharge Node.js pour elle seule (dernière version LTS, empreinte vérifiée) ;
3. reprend les réglages d'une installation précédente ;
4. la fait démarrer avec Windows et pose une icône sur le Bureau et dans le menu Démarrer ;
5. l'inscrit dans Paramètres > Applications pour la désinstaller ;
6. la lance, et elle prend la suite dans sa fenêtre, page **Services** : elle installe ce qui manque (ou met à jour ce qui est déjà là), puis relie les programmes entre eux.

Windows demande une autorisation pour qBittorrent, qui s'installe dans Program Files. Radarr, Sonarr et Prowlarr n'en ont pas besoin, sauf s'ils avaient été installés par leur propre installeur dans un dossier protégé.

Les films et séries vont dans `C:\Media` ; pour un autre dossier : `Installer Seance.cmd -Media D:\Media`. Relancer l'installeur (une version plus récente, par exemple) met Séance à jour sans perdre les réglages.

## La page Services

Pour chaque programme : son état, sa version, la mise à jour disponible, et les boutons Installer, Mettre à jour, Démarrer, Arrêter, Redémarrer et Ouvrir (sa propre page).

- **Toujours lancé** : Séance le démarre avec elle et le relance s'il s'arrête (trois fois par heure au plus). Un programme arrêté depuis Séance n'est pas relancé.
- **Avec Windows** : Séance démarre à l'ouverture de session. C'est la seule entrée dans le dossier Démarrage ; les autres programmes passent par elle.
- **Relier et réparer** : remet en place la liaison entre les programmes (voir plus bas). Rien n'est refait si c'est déjà en place.
- **Identifiants** : les mots de passe que Séance a créés pour qBittorrent, Radarr, Sonarr et Prowlarr.
- **Moteur** : Séance peut mettre à jour son propre Node.js ; le nouveau est posé à côté et pris au redémarrage.

Les mises à jour viennent des sources officielles : GitHub pour Radarr, Sonarr et Prowlarr (leur zip Windows), SourceForge pour qBittorrent (son installeur), nodejs.org pour Node.js. Elles sont vérifiées toutes les 6 heures.

## Ce que Séance relie

- Radarr, Sonarr et Prowlarr n'écoutent que ce PC. S'ils n'avaient pas de mot de passe, Séance en crée un, qui n'est pas demandé depuis ce PC.
- qBittorrent ouvre son interface web sur `127.0.0.1:8090` avec un identifiant créé par Séance, gardé chiffré, et donné à Radarr et Sonarr. Ses catégories `radarr` et `sonarr` vont dans `C:\Media\downloads`. L'ancien fichier de réglages est gardé (`qBittorrent.ini.avant-seance`).
- Radarr range dans `C:\Media\films`, Sonarr dans `C:\Media\series`, et tous deux lancent le script des sous-titres après chaque import.
- Prowlarr donne ses sources à Radarr et à Sonarr.

Un réglage que tu as changé toi-même dans un de ces programmes n'est pas écrasé.

## Ce qui se passe quand on ajoute un film

1. Radarr cherche une version dans les sources de Prowlarr et l'envoie à qBittorrent.
2. Une fois fini, le film est renommé et rangé dans `C:\Media\films`.
3. srtmerger trouve les sous-titres français, les synchronise sur la voix et les intègre au MKV.
4. Windows affiche une notification.

N'ajoute que des sources dont tu as le droit de télécharger le contenu.

## Fichiers

Une fois installée, Séance vit dans `%LOCALAPPDATA%\Seance` :

| Dossier | Contenu |
|---|---|
| `app\` | L'application (copie de `serveur\`, `interface\`, `outils\`, `installation\`) |
| `node\` | Son Node.js |
| `donnees\` | `config.json` (facultatif, voir `serveur/config.js`), identifiants chiffrés, `services.json` (ce qui reste lancé), journaux `seance.log` et `services.log` |
| `lancer.cmd` | Lance Séance sans fenêtre, après avoir appliqué une mise à jour en attente |

Dans le projet :

| Dossier | Contenu |
|---|---|
| `serveur/` | Le serveur local (Node, sans dépendance) ; `serveur/systeme/` gère les programmes |
| `interface/` | La page compilée |
| `outils/` | Le script de sous-titres et la CLI srtmerger, copiés dans `C:\Media\outils` |
| `installation/` | Installeur, lanceur, désinstallation, icône |
| `construire/` | Fabrication du paquet d'installation |

## Sécurité

Séance n'écoute que sur `127.0.0.1` et refuse les demandes venant d'autres sites. Elle n'a pas de mot de passe : toute personne qui utilise ce PC peut s'en servir, et voir les identifiants des programmes dans la page Services. Les clés API ne quittent pas le serveur ; les identifiants sont chiffrés par Windows pour ton compte. Les téléchargements de Node.js sont vérifiés par leur empreinte publiée.

## Désinstaller

Paramètres > Applications > Séance, ou `installation\desinstaller.ps1`. qBittorrent, Prowlarr, Radarr, Sonarr, les films et les séries restent en place.

## Développer

L'interface est en React (dossier `app/`). Sa version compilée, dans `interface/`, est livrée avec le projet : l'installation n'a rien à compiler.

```powershell
npm install            # outils de développement (React, Vite, polices)
npm test               # tests, avec de faux services et un faux Windows
npm run demo           # le serveur sur de fausses données : http://127.0.0.1:7901
npm run dev            # l'interface avec rechargement à chaud (en plus de la démo)
npm run build          # recompile app/ vers interface/
npm run paquet         # dist/Seance-<version>.zip et .exe, à copier sur un autre PC
```
