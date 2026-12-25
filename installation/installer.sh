#!/usr/bin/env bash
# Installe Séance avec Docker, sur un serveur ou un PC Linux : quelques questions, un .env, puis « docker compose up ».
# Les questions se posent dans le navigateur (installation/assistant), ou ici dans le terminal.
#   bash installation/installer.sh          (--aide : les options, pour répondre sans questions)
# Relancer est sans danger : les réponses précédentes sont proposées, et les autres réglages de .env sont gardés.
# Ne touche jamais au système : quand un nginx est déjà là, sa configuration est écrite à côté, à toi de la copier.
# Quand un BunkerWeb d'une autre application est là, il lui ajoute Séance, et seulement si tu dis oui.
# Les apostrophes typographiques des textes sont voulues.
# shellcheck disable=SC1112
if [ -z "${BASH_VERSION:-}" ]; then
  echo 'Lance ce script avec bash : bash installation/installer.sh' >&2
  exit 1
fi
set -euo pipefail

DEPART=$PWD
RACINE=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)
cd -- "$RACINE"

# ---------- affichage ----------

E=$'\e'
GRAS='' DOUX='' ROUGE='' JAUNE='' AMBRE='' RAZ=''
if [ -t 1 ] && [ -z "${NO_COLOR:-}" ] && [ "${TERM:-}" != dumb ]; then
  GRAS="${E}[1m" DOUX="${E}[2m" ROUGE="${E}[31m" JAUNE="${E}[33m" AMBRE="${E}[33m" RAZ="${E}[0m"
fi
dire() { printf '%s\n' "$*"; }
titre() { printf '\n%s%s%s\n' "$GRAS" "$*" "$RAZ"; }
avertir() { printf '%s! %s%s\n' "$JAUNE" "$*" "$RAZ"; }
echouer() {
  printf '%s✗ %s%s\n' "$ROUGE" "$*" "$RAZ" >&2
  exit 1
}

# Le symbole de app/public/icone.svg en pixels (a, b, c, d : ses quatre faces), puis le nom.
SYMBOLE=(
  '......ab......'
  '.....aabb.....'
  '....aaaabb....'
  '...aaaaabbb...'
  '..aaaaaabbbb..'
  '.aaaaaaabbbbb.'
  'aaaaadddccbbbb'
  'ddddddddcccccc'
  '.dddddddccccc.'
  '..ddddddcccc..'
  '...dddddccc...'
  '....dddccc....'
  '.....ddcc.....'
  '......dc......'
)
NOM=(
  '.........t.........................'
  '........t..........................'
  '...................................'
  '.tttt.ttttt..ttt..t...t..tttt.ttttt'
  't.....t.....t...t.tt..t.t.....t....'
  't.....t.....t...t.tt..t.t.....t....'
  '.ttt..tttt..ttttt.t.t.t.t.....tttt.'
  '....t.t.....t...t.t..tt.t.....t....'
  '....t.t.....t...t.t..tt.t.....t....'
  'tttt..ttttt.t...t.t...t..tttt.ttttt'
)
declare -A FG BG
# Sans couleur, les faces se distinguent par leur trame.
declare -A TRAME=([a]='█' [b]='▓' [c]='░' [d]='▒' [t]='█')

# Deux rangées de pixels font une ligne de texte, avec les demi-blocs. Résultat dans LIGNE.
demi_blocs() {
  local haut=$1 bas=$2 i h b
  LIGNE=''
  for ((i = 0; i < ${#haut}; i++)); do
    h=${haut:i:1} b=${bas:i:1}
    case $h$b in
      ..) LIGNE+=' ' ;;
      ?.) LIGNE+="${FG[$h]}▀$RAZ" ;;
      .?) LIGNE+="${FG[$b]}▄$RAZ" ;;
      *)
        if [ -z "$RAZ" ]; then
          LIGNE+=${TRAME[$h]}
        elif [ "$h" = "$b" ]; then
          LIGNE+="${FG[$h]}█$RAZ"
        else
          LIGNE+="${FG[$h]}${BG[$b]}▀$RAZ"
        fi
        ;;
    esac
  done
}

logo() {
  local largeur i face codes symbole=() nom=() droite
  if [ ! -t 1 ] || [ "${TERM:-}" = dumb ]; then
    dire 'SÉANCE, installation pour Linux'
    return
  fi
  largeur=${COLUMNS:-}
  [[ $largeur =~ ^[0-9]+$ ]] || largeur=$(stty size 2>/dev/null </dev/tty | cut -d' ' -f2) || largeur=''
  [[ $largeur =~ ^[0-9]+$ ]] || largeur=80
  if ((largeur < 38)); then
    printf '\n %s◆%s %sSÉANCE%s\n' "$AMBRE" "$RAZ" "$GRAS" "$RAZ"
    return
  fi

  FG=([a]='' [b]='' [c]='' [d]='' [t]="$GRAS")
  BG=([a]='' [b]='' [c]='' [d]='' [t]='')
  if [ -n "$RAZ" ]; then
    # Les ambres de l'icône en 24 bits, sinon les plus proches en 256 ou 16 couleurs.
    if [[ ${COLORTERM:-} == *truecolor* || ${COLORTERM:-} == *24bit* ]]; then
      codes=('38;2;255;208;138' '38;2;240;166;64' '38;2;154;92;23' '38;2;196;122;31')
    elif [[ ${TERM:-} == *256color* ]]; then
      codes=('38;5;222' '38;5;215' '38;5;94' '38;5;172')
    else
      codes=(93 33 31 33)
    fi
    i=0
    for face in a b c d; do
      FG[$face]="${E}[${codes[i]}m"
      case ${codes[i]} in
        38*) BG[$face]="${E}[4${codes[i]#3}m" ;;
        *) BG[$face]="${E}[$((codes[i] + 10))m" ;;
      esac
      i=$((i + 1))
    done
  fi

  for ((i = 0; i < ${#SYMBOLE[@]}; i += 2)); do
    demi_blocs "${SYMBOLE[i]}" "${SYMBOLE[i + 1]}"
    symbole+=("$LIGNE")
  done
  for ((i = 0; i < ${#NOM[@]}; i += 2)); do
    demi_blocs "${NOM[i]}" "${NOM[i + 1]}"
    nom+=("$LIGNE")
  done

  printf '\n'
  if ((largeur >= 56)); then
    for ((i = 0; i < ${#symbole[@]}; i++)); do
      case $i in
        0) droite='' ;;
        6) droite="${DOUX}installation pour Linux$RAZ" ;;
        *) droite=${nom[i - 1]} ;;
      esac
      printf '  %s   %s\n' "${symbole[i]}" "$droite"
    done
  else
    for droite in "${symbole[@]}"; do printf '%11s%s\n' '' "$droite"; done
    printf '\n'
    for droite in "${nom[@]}"; do printf ' %s\n' "$droite"; done
  fi
}

# ---------- options ----------

aide() {
  cat <<'FIN'
bash installation/installer.sh [options]

Sans option, tout se règle dans le navigateur : Jellyfin, le dossier des médias, le nom de domaine, le VPN.
Avec une réponse en option, les autres questions se posent dans le terminal.

  --navigateur          les questions dans le navigateur, sans demander
  --terminal            les questions dans le terminal

  --jellyfin            installe Jellyfin
  --sans-jellyfin       ne l'installe pas, ou le retire (ses réglages restent dans config/jellyfin)
  --jellyfin-reseau     ouvre Jellyfin au réseau local (sans nom de domaine seulement)
  --jellyfin-local      le garde sur cette machine
  --media DOSSIER       dossier des films et séries
  --domaine NOM         ouvre Séance sur Internet à cette adresse, en HTTPS
  --local               pas de nom de domaine
  --relais caddy|nginx|bunkerweb
                        qui fait le HTTPS (choisi tout seul sinon)
  --brancher            ajoute Séance au BunkerWeb déjà en route, sans le demander
  --vpn                 fait passer qBittorrent par Proton VPN
  --vpn-fichier FICHIER la même chose, avec la clé du fichier WireGuard de Proton
  --sans-vpn            pas de VPN, ou le retire
  -y, --oui             aucune question : les réponses actuelles, sinon celles par défaut
  -h, --aide            cette aide
FIN
}

OPT_JELLYFIN='' OPT_RESEAU='' OPT_MEDIA='' OPT_DOMAINE='' OPT_LOCAL=0 OPT_RELAIS='' OPT_VPN='' OPT_VPN_FICHIER='' OPT_BRANCHER=0 OUI=0
# Où poser les questions : au choix de la personne, sauf si elle a déjà répondu en option.
MODE='' NOMBRE=$#
[ $# -eq 0 ] || MODE=terminal
valeur_de() { [ $# -ge 2 ] && [ -n "$2" ] || echouer "Il manque la valeur de $1."; }
while [ $# -gt 0 ]; do
  case $1 in
    --jellyfin) OPT_JELLYFIN=oui ;;
    --sans-jellyfin) OPT_JELLYFIN=non ;;
    --jellyfin-reseau) OPT_RESEAU=oui ;;
    --jellyfin-local) OPT_RESEAU=non ;;
    --media)
      valeur_de "$@"
      OPT_MEDIA=$2
      shift
      ;;
    --media=*) OPT_MEDIA=${1#*=} ;;
    --domaine)
      valeur_de "$@"
      OPT_DOMAINE=$2
      shift
      ;;
    --domaine=*) OPT_DOMAINE=${1#*=} ;;
    --local) OPT_LOCAL=1 ;;
    --relais)
      valeur_de "$@"
      OPT_RELAIS=$2
      shift
      ;;
    --relais=*) OPT_RELAIS=${1#*=} ;;
    --vpn) OPT_VPN=oui ;;
    --sans-vpn) OPT_VPN=non ;;
    --brancher) OPT_BRANCHER=1 ;;
    --vpn-fichier)
      valeur_de "$@"
      OPT_VPN_FICHIER=$2
      shift
      ;;
    --vpn-fichier=*) OPT_VPN_FICHIER=${1#*=} ;;
    --navigateur) MODE=navigateur ;;
    --terminal) MODE=terminal ;;
    -y | --oui) OUI=1 ;;
    -h | --aide | --help)
      aide
      exit 0
      ;;
    *) echouer "Option inconnue : $1 (voir --aide)." ;;
  esac
  shift
done
case $OPT_RELAIS in '' | caddy | nginx | bunkerweb) ;; *) echouer '--relais : caddy, nginx ou bunkerweb.' ;; esac
[ "$MODE" != navigateur ] || [ "$NOMBRE" = 1 ] || echouer '--navigateur va seul : les réponses se donnent dans la page.'
[ "$OPT_LOCAL" = 0 ] || [ -z "$OPT_DOMAINE" ] || echouer '--local et --domaine se contredisent.'
if [ -n "$OPT_VPN_FICHIER" ]; then
  [ "$OPT_VPN" != non ] || echouer '--sans-vpn et --vpn-fichier se contredisent.'
  OPT_VPN=oui
fi

# ---------- questions ----------

# demander « invite » « réponse par défaut » : le résultat est dans REPONSE.
demander() {
  local r=''
  if [ "$OUI" = 1 ]; then
    REPONSE=$2
    return
  fi
  printf '%s ' "$1"
  # Fin de l'entrée (rien à lire) : la réponse par défaut.
  IFS= read -r r || printf '\n'
  r=${r%$'\r'}
  r=${r#"${r%%[![:space:]]*}"}
  r=${r%"${r##*[![:space:]]}"}
  REPONSE=${r:-$2}
}
# oui_non « question » oui|non
oui_non() {
  local choix='(o/N)'
  [ "$2" = oui ] && choix='(O/n)'
  while :; do
    demander "$1 $choix" "$2"
    case ${REPONSE,,} in
      o | oui | y | yes) REPONSE=oui ;;
      n | non | no) REPONSE=non ;;
      *)
        dire 'Réponds par o (oui) ou n (non).'
        continue
        ;;
    esac
    return
  done
}

# Le dossier de la personne, pas celui de root sous sudo.
MAISON=$HOME
if [ -n "${SUDO_USER:-}" ]; then MAISON=$(getent passwd "$SUDO_USER" | cut -d: -f6 || true); fi
MAISON=${MAISON:-$HOME}
# Un chemin tapé ou passé en option : « ~ » n'est pas toujours remplacé, et un chemin relatif part d'où l'on est.
chemin_absolu() {
  # shellcheck disable=SC2088
  case $1 in
    '~') printf '%s' "$MAISON" ;;
    '~/'*) printf '%s' "$MAISON/${1#'~/'}" ;;
    /*) printf '%s' "$1" ;;
    *) printf '%s' "$DEPART/${1#./}" ;;
  esac
}

# ---------- la clé du VPN ----------

# Accepte la clé seule, la ligne « PrivateKey = … », ou le fichier WireGuard que Proton fait télécharger.
# Résultat dans CLE_VPN. La clé n'est jamais affichée.
lire_cle_vpn() {
  local texte=$1 fichier
  fichier=$(chemin_absolu "$texte")
  if [ -f "$fichier" ]; then texte=$(grep -m 1 -E '^[[:space:]]*PrivateKey[[:space:]]*=' "$fichier" || true); fi
  texte=${texte//[[:space:]]/}
  texte=${texte#PrivateKey=}
  [[ $texte =~ ^[A-Za-z0-9+/]{43}=$ ]] || return 1
  CLE_VPN=$texte
}
# $1 : la clé déjà enregistrée, s'il y en a une. CLE_VPN reste vide quand on la garde.
demander_cle_vpn() {
  local r suite invite='Clé WireGuard :'
  if [ "$OUI" = 1 ]; then
    [ -n "$1" ] || echouer 'Il manque la clé du VPN : --vpn-fichier chemin/du/fichier.conf'
    return 0
  fi
  if [ -n "$1" ]; then
    invite='Clé WireGuard (Entrée : garder celle enregistrée) :'
  else
    dire 'Sur account.protonvpn.com : Téléchargements, Configuration WireGuard, Créer, puis Télécharger.'
    dire "Colle ici la ligne PrivateKey du fichier (ou donne son chemin s'il est sur cette machine). La saisie reste invisible."
  fi
  while :; do
    printf '%s ' "$invite"
    r=''
    IFS= read -rs r || true
    printf '\n'
    # Le fichier entier collé d'un coup : on y prend la clé, et le reste ne répond pas aux questions suivantes.
    if [ -t 0 ]; then
      while IFS= read -rs -t 0.3 suite; do
        if [[ $suite == PrivateKey* ]]; then r=$suite; fi
      done
    fi
    r=${r%$'\r'}
    if [ -z "$r" ] && [ -n "$1" ]; then return 0; fi
    if lire_cle_vpn "$r"; then return 0; fi
    [ -t 0 ] || echouer 'Clé du VPN refusée.'
    dire "Ce n'est pas une clé WireGuard (44 caractères qui finissent par « = »)."
  done
}

# ---------- .env ----------

# La valeur d'une ligne « CLE=valeur » non commentée de .env, vide sinon.
env_get() {
  local ligne v
  [ -f .env ] || return 0
  ligne=$(grep -E "^[[:space:]]*(export[[:space:]]+)?$1[[:space:]]*=" .env | tail -n 1) || return 0
  v=${ligne#*=}
  v=${v%$'\r'}
  v=${v#"${v%%[![:space:]]*}"}
  case $v in
    \'*)
      v=${v#\'}
      v=${v%\'*}
      v=${v//\\\'/\'}
      ;;
    \"*)
      v=${v#\"}
      v=${v%\"*}
      v=${v//\\\"/\"}
      ;;
    *)
      v=${v%%[[:space:]]#*}
      v=${v%"${v##*[![:space:]]}"}
      ;;
  esac
  printf '%s' "$v"
}
# Remplace la ligne de la clé, à sa place, ou l'ajoute à la fin. Le reste du fichier ne bouge pas.
env_set() {
  local v=$2 tmp apostrophe="'" echappee="\\'"
  # Entre apostrophes, docker compose prend la valeur telle quelle (espaces, #, $).
  case $v in
    *[!A-Za-z0-9_./:,@+-]*) v="'${v//$apostrophe/$echappee}'" ;;
  esac
  tmp=$(mktemp)
  CLE=$1 LIGNE="$1=$v" awk '
    $0 ~ ("^[ \t]*(export[ \t]+)?" ENVIRON["CLE"] "[ \t]*=") { if (!fait) print ENVIRON["LIGNE"]; fait = 1; next }
    { print }
    END { if (!fait) print ENVIRON["LIGNE"] }
  ' .env >"$tmp"
  # Réécrit sur place : droits et propriétaire du fichier restent.
  cat "$tmp" >.env
  rm -f "$tmp"
}

# ---------- la machine ----------

verifier_machine() {
  local version majeure erreur
  [ "$(uname -s)" = Linux ] || echouer 'Ce script est pour Linux. Sur Mac, suis le README ; sur Windows, lance installation\installer.cmd.'
  case $(uname -m) in
    x86_64 | amd64 | aarch64 | arm64) ;;
    *) echouer "Processeur $(uname -m) non pris en charge : il faut x86-64 ou ARM 64 bits." ;;
  esac
  command -v docker >/dev/null 2>&1 || echouer "Docker n'est pas installé : https://docs.docker.com/engine/install/"
  if ! version=$(docker version --format '{{.Server.Version}}' 2>/dev/null) || [ -z "$version" ]; then
    erreur=$(docker version 2>&1 >/dev/null || true)
    case $erreur in
      *'permission denied'*) echouer "Docker refuse l'accès à ton utilisateur. Relance avec sudo, ou ajoute-toi au groupe docker (sudo usermod -aG docker ${USER:-$(id -un)}, puis reconnecte-toi)." ;;
      *) echouer "Docker ne répond pas. Démarre-le (sudo systemctl start docker), puis relance. ${erreur}" ;;
    esac
  fi
  majeure=${version%%.*}
  if ! [[ $majeure =~ ^[0-9]+$ ]] || ((majeure < 28)); then echouer "Docker $version est trop ancien : il faut la version 28 ou plus récente."; fi
  docker compose version >/dev/null 2>&1 || echouer 'Il manque « docker compose » (paquet docker-compose-plugin).'
}

# Les conteneurs d'un service de la pile ; « -q » pour ceux qui tournent, « -aq » pour tous.
conteneurs() {
  docker ps "$2" --filter "label=com.docker.compose.project=$PROJET" --filter "label=com.docker.compose.service=$1" 2>/dev/null || true
}
existe() { [ -n "$(conteneurs "$1" -aq)" ]; }
tourne() { [ -n "$(conteneurs "$1" -q)" ]; }
retirer() {
  local ids
  ids=$(conteneurs "$1" -aq)
  [ -z "$ids" ] && return 0
  dire "Retrait du conteneur « $1 »."
  # shellcheck disable=SC2086
  docker rm -f $ids >/dev/null
}

# Un programme écoute déjà sur ce port ?
port_pris() {
  local hexa f tables=()
  printf -v hexa ':%04X' "$1"
  for f in /proc/net/tcp /proc/net/tcp6; do
    if [ -r "$f" ]; then tables+=("$f"); fi
  done
  [ ${#tables[@]} -gt 0 ] || return 1
  awk -v p="$hexa" '$4 == "0A" && substr($2, length($2) - 4) == p { pris = 1 } END { exit !pris }' "${tables[@]}"
}
port_libre_apres() {
  local p=$(($1 + 1))
  while port_pris "$p"; do p=$((p + 1)); done
  printf '%s' "$p"
}
port_valide() { [[ $1 =~ ^[0-9]{1,5}$ ]] && ((10#$1 >= 1 && 10#$1 <= 65535)); }

nginx_installe() { command -v nginx >/dev/null 2>&1 || [ -x /usr/sbin/nginx ] || [ -x /usr/local/nginx/sbin/nginx ]; }

# Une adresse IPv4 publique sur une carte : la machine est joignable d'Internet.
adresse_publique() {
  command -v ip >/dev/null 2>&1 || return 1
  local publiques
  publiques=$(ip -4 -o addr show scope global 2>/dev/null |
    awk '{ sub(/\/.*/, "", $4); print $4 }' |
    grep -Ev '^(10\.|127\.|192\.168\.|169\.254\.|172\.(1[6-9]|2[0-9]|3[01])\.|100\.(6[4-9]|[7-9][0-9]|1[01][0-9]|12[0-7])\.)' || true)
  [ -n "$publiques" ]
}

# Comme le serveur l'entend (serveur/config.js) : « https://Films.exemple.fr/ » est compris. Résultat dans DOMAINE.
lire_domaine() {
  local d=${1,,}
  d=${d#https://}
  d=${d#http://}
  d=${d%/}
  ((${#d} >= 4 && ${#d} <= 253)) && [[ $d =~ ^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]*[a-z0-9]$ ]] || return 1
  DOMAINE=$d
}

# ---------- le BunkerWeb d'une autre application ----------

# Un conteneur en marche, d'après le nom de son image.
par_image() { docker ps --format '{{.ID}} {{.Image}}' 2>/dev/null | awk -v m="$1" '$2 ~ m { print $1; exit }' || true; }
etiquette() { docker inspect -f "{{index .Config.Labels \"com.docker.compose.$2\"}}" "$1" 2>/dev/null || true; }
# docker compose dans son dossier à lui, sans les variables qui concernent Séance.
chez_bunkerweb() {
  (cd -- "$BW_DOSSIER" && env -u COMPOSE_FILE -u COMPOSE_PROJECT_NAME -u COMPOSE_PATH_SEPARATOR docker compose -p "$BW_PROJET" "$@")
}
# Remplit BW_ID (le pare-feu), BW_PLAN (son planificateur), leur dossier, et BW_NOMS (les noms qu'il sert déjà).
chercher_bunkerweb() {
  BW_DOSSIER='' BW_PROJET='' BW_BASE='' BW_NOMS='' BW_CONFIG=''
  BW_ID=$(par_image '(^|/)bunkerweb(:|@|$)')
  BW_PLAN=$(par_image '(^|/)bunkerweb-scheduler(:|@|$)')
  [ -n "$BW_ID" ] && [ -n "$BW_PLAN" ] || return 0
  BW_DOSSIER=$(etiquette "$BW_PLAN" project.working_dir)
  BW_PROJET=$(etiquette "$BW_PLAN" project)
  BW_BASE=$(etiquette "$BW_PLAN" project.config_files)
  BW_BASE=${BW_BASE%%,*}
  [ -d "$BW_DOSSIER" ] && [ -f "$BW_BASE" ] || return 0
  # Son fichier de base et son .env seuls : ce que nous y avons déjà ajouté ne compte pas.
  BW_CONFIG=$(chez_bunkerweb -f "$BW_BASE" config 2>/dev/null || true)
  BW_NOMS=$(sed -n '/^ *SERVER_NAME: /{s///p;q}' <<<"$BW_CONFIG" | tr -d "\"'")
}
# Écrit le fragment à poser chez BunkerWeb, puis le pose si tu es d'accord.
brancher_bunkerweb() {
  local reglages fragment cible ancien='' raison='' site
  reglages=$(env_get CONFIG)
  reglages=${reglages:-./config}
  mkdir -p "$reglages/bunkerweb" || echouer "Impossible d'écrire dans $reglages."
  fragment=$reglages/bunkerweb/docker-compose.override.yml
  case $fragment in /*) ;; *) fragment=$RACINE/${fragment#./} ;; esac
  site=${BW_NOMS%% *}
  if ! [[ $BW_NOMS =~ ^[A-Za-z0-9.\ -]+$ ]]; then
    avertir "Je n'arrive pas à lire les noms servis par BunkerWeb : ajoute Séance à la main, d'après docker/bunkerweb.override.yml."
    return
  fi
  sed -e "s/@PAREFEU@/$(etiquette "$BW_ID" service)/g" -e "s/@PLANIFICATEUR@/$(etiquette "$BW_PLAN" service)/g" \
    -e "s/@SITE@/$site/g" -e "s/@NOMS@/$BW_NOMS/g" -e "s/@SEANCE@/$DOMAINE/g" docker/bunkerweb.override.yml | tr -d '\r' >"$fragment"
  if [ -n "${SUDO_UID:-}" ]; then chown "$SUDO_UID:${SUDO_GID:-$SUDO_UID}" "$reglages/bunkerweb" "$fragment"; fi
  cible=$BW_DOSSIER/docker-compose.override.yml

  if [ -e "$cible" ] && ! grep -q 'Généré par Séance' <<<"$(head -n 1 "$cible")"; then
    raison="ce dossier a déjà son docker-compose.override.yml"
  elif grep -qE '^ *MULTISITE: .?yes' <<<"$BW_CONFIG"; then
    raison="BunkerWeb sert déjà plusieurs sites avec ses propres réglages"
  elif grep -qsE '^[[:space:]]*COMPOSE_FILE=' "$BW_DOSSIER/.env"; then
    raison="son .env fixe COMPOSE_FILE"
  elif ! chez_bunkerweb -f "$BW_BASE" -f "$fragment" config -q 2>/dev/null; then
    raison="docker compose refuse le résultat"
  fi
  if [ -n "$raison" ]; then
    avertir "Je ne touche pas à $BW_DOSSIER : $raison. Reporte à la main ce que contient $fragment."
    return
  fi

  if [ -f "$cible" ] && cmp -s "$fragment" "$cible"; then
    dire 'BunkerWeb connaît déjà Séance.'
    chez_bunkerweb up -d >/dev/null 2>&1 || avertir "« docker compose up -d » a échoué dans $BW_DOSSIER."
    return
  fi
  if [ "$OPT_BRANCHER" = 0 ]; then
    dire "BunkerWeb sert $BW_NOMS depuis $BW_DOSSIER. Pour lui ajouter Séance, ce script y pose un fichier"
    dire 'docker-compose.override.yml et recrée ses conteneurs : ton site est coupé un court instant.'
    if [ "$OUI" = 1 ]; then REPONSE=non; else oui_non 'Le faire maintenant ?' non; fi
    if [ "$REPONSE" != oui ]; then
      dire 'Quand tu voudras :'
      printf '  cp %q %q && (cd %q && docker compose up -d)\n' "$fragment" "$cible" "$BW_DOSSIER"
      return
    fi
  fi
  if [ -f "$cible" ]; then
    ancien=$(mktemp)
    cp "$cible" "$ancien"
  fi
  cp "$fragment" "$cible"
  if [ -n "${SUDO_UID:-}" ]; then chown "$SUDO_UID:${SUDO_GID:-$SUDO_UID}" "$cible"; fi
  if chez_bunkerweb up -d; then
    dire "Séance est ajoutée à BunkerWeb. Pour défaire : supprime $cible, puis « docker compose up -d » dans ce dossier."
  else
    # Ton site d'abord : on remet ce qu'il y avait.
    if [ -n "$ancien" ]; then cp "$ancien" "$cible"; else rm -f "$cible"; fi
    chez_bunkerweb up -d || true
    avertir "BunkerWeb a refusé : son dossier est remis comme avant. Le fichier préparé reste dans $fragment."
  fi
  [ -z "$ancien" ] || rm -f "$ancien"
}

# ---------- la liste des fichiers compose ----------

contient() {
  local f
  for f in "${FICHIERS[@]}"; do
    [ "${f##*/}" = "$1" ] && return 0
  done
  return 1
}
# Ajoute à la fin, mais avant docker-compose.override : il doit garder le dernier mot.
ajouter_fichier() {
  local f avant=() apres=()
  contient "$1" && return 0
  for f in "${FICHIERS[@]}"; do
    case ${f##*/} in
      docker-compose.override.y*ml | compose.override.y*ml) apres+=("$f") ;;
      *) avant+=("$f") ;;
    esac
  done
  FICHIERS=("${avant[@]}" "$1" ${apres[@]+"${apres[@]}"})
}
enlever_fichier() {
  local f garde=()
  for f in "${FICHIERS[@]}"; do
    if [ "${f##*/}" != "$1" ]; then garde+=("$f"); fi
  done
  FICHIERS=("${garde[@]}")
}

# ---------- l'assistant dans le navigateur ----------

# Un texte entre guillemets pour du JSON.
json() {
  local v=$1
  v=${v//\\/\\\\}
  v=${v//\"/\\\"}
  v=${v//[[:cntrl:]]/ }
  printf '"%s"' "$v"
}
vrai() { if "$@"; then printf true; else printf false; fi; }

ASSISTANT='' TRAVAIL=''
ranger_assistant() {
  [ -z "$ASSISTANT" ] || docker rm -f "$ASSISTANT" >/dev/null 2>&1 || true
  [ -z "$TRAVAIL" ] || rm -rf "$TRAVAIL"
  ASSISTANT='' TRAVAIL=''
}
# rendre_etat « encours|erreur|fini » [fichier de lignes cle=valeur] : ce que la page affiche, avec le journal.
rendre_etat() {
  {
    printf '%s\n' "$1"
    if [ -n "${2:-}" ] && [ -s "$2" ]; then cat "$2"; fi
    printf '\n'
    tail -n 400 "$TRAVAIL/journal" 2>/dev/null || true
  } | docker exec -i "$ASSISTANT" sh -c 'cat >/tmp/etat.neuf && mv /tmp/etat.neuf /tmp/etat' 2>/dev/null || true
}

# La page tourne dans un conteneur jetable, avec l'image Node que la construction utilise de toute façon.
# Elle ne fait que recueillir les réponses : c'est ce script, relancé avec elles, qui installe.
assistant() {
  local image port cle lien faits ecoute ligne nom valeur pid cle_vpn args code=0 i
  image=$(sed -n 's/^FROM \(node:[^ ]*\)$/\1/p' Dockerfile | tr -d '\r' | head -n 1)
  [ -n "$image" ] || echouer 'Dockerfile illisible : relance avec --terminal.'
  if ! docker image inspect "$image" >/dev/null 2>&1; then
    dire 'Préparation de la page…'
    docker pull -q "$image" >/dev/null || echouer "Impossible de télécharger $image. Vérifie la connexion, ou relance avec --terminal."
  fi
  port=7899
  if port_pris "$port"; then port=$(port_libre_apres "$port"); fi
  cle=$(od -An -N24 -tx1 /dev/urandom | tr -d ' \n')
  chercher_bunkerweb
  ecoute=$(env_get JELLYFIN_ECOUTE)
  if [ -n "$AVANT_RELAIS" ]; then valeur=$(env_get SEANCE_DOMAINE); else valeur=''; fi
  nom=$(env_get MEDIA)
  faits="{\"media\":$(json "${nom:-./media}"),\"mediaConnu\":$(vrai [ -n "$nom" ]),\"domaine\":$(json "$valeur"),\"bunkerweb\":$(json "$BW_NOMS")"
  faits+=",\"jellyfin\":$(if contient docker-compose.jellyfin.yml || lance_a_la_main jellyfin; then printf true; else printf false; fi)"
  faits+=",\"reseau\":$(vrai [ "$ecoute" = 0.0.0.0 ]),\"publique\":$(vrai adresse_publique)"
  faits+=",\"vpn\":$(if contient docker-compose.vpn.yml || existe gluetun; then printf true; else printf false; fi)"
  faits+=",\"cleVpn\":$(vrai [ -n "$(env_get WIREGUARD_PRIVATE_KEY)" ]),\"tun\":$(vrai [ -e /dev/net/tun ])}"

  trap ranger_assistant EXIT
  trap 'exit 130' INT TERM
  TRAVAIL=$(mktemp -d)
  : >"$TRAVAIL/journal"
  cp -R installation/assistant "$TRAVAIL/assistant"
  chmod -R a+rX "$TRAVAIL/assistant"
  ASSISTANT=seance-assistant-$$
  docker create --name "$ASSISTANT" --init -p "127.0.0.1:$port:$port" -e ASSISTANT_CLE="$cle" -e ASSISTANT_PORT="$port" -e ASSISTANT_FAITS="$faits" \
    "$image" node /assistant/serveur.mjs >/dev/null
  docker cp -q "$TRAVAIL/assistant" "$ASSISTANT:/" >/dev/null
  docker start "$ASSISTANT" >/dev/null || echouer 'La page ne démarre pas : relance avec --terminal.'

  lien="http://127.0.0.1:$port/#$cle"
  titre 'Ouvre ce lien dans ton navigateur'
  printf '\n  %s%s%s\n\n' "$AMBRE" "$lien" "$RAZ"
  if [ -n "${SSH_CONNECTION:-}" ] || adresse_publique; then
    valeur=$(env_get SEANCE_PORT)
    valeur=${valeur:-7900}
    dire 'Serveur distant ? Lance d’abord ceci sur ton ordinateur, et laisse-le ouvert :'
    printf '  ssh -L %s:127.0.0.1:%s -L %s:127.0.0.1:%s %s@%s\n\n' "$port" "$port" "$valeur" "$valeur" "${SUDO_USER:-${USER:-$(id -un)}}" "$(cut -d' ' -f3 <<<"${SSH_CONNECTION:-}" | grep . || hostname)"
  elif [ -n "${DISPLAY:-}${WAYLAND_DISPLAY:-}" ] && [ "$(id -u)" != 0 ] && command -v xdg-open >/dev/null 2>&1; then
    xdg-open "$lien" >/dev/null 2>&1 &
  fi
  dire 'Laisse ce terminal ouvert jusqu’à la fin. Ctrl+C pour annuler.'

  while :; do
    while ! docker exec "$ASSISTANT" cat /tmp/reponses >"$TRAVAIL/reponses" 2>/dev/null; do
      [ "$(docker inspect -f '{{.State.Running}}' "$ASSISTANT" 2>/dev/null)" = true ] || echouer 'La page s’est arrêtée. Relance ce script.'
      sleep 1
    done
    docker exec "$ASSISTANT" rm -f /tmp/reponses
    args=(--oui) cle_vpn=''
    while IFS= read -r ligne; do
      # Coupé à la main : « read » avec IFS retirerait les « = » qui finissent le base64.
      nom=${ligne%%=*}
      valeur=$(base64 -d <<<"${ligne#*=}") || echouer 'Réponses illisibles : relance ce script.'
      case $nom in
        media) args+=(--media "$valeur") ;;
        domaine) if [ -n "$valeur" ]; then args+=(--domaine "$valeur"); else args+=(--local); fi ;;
        jellyfin) if [ "$valeur" = oui ]; then args+=(--jellyfin); else args+=(--sans-jellyfin); fi ;;
        reseau) case $valeur in oui) args+=(--jellyfin-reseau) ;; non) if [ "$ecoute" = 0.0.0.0 ]; then args+=(--jellyfin-local); fi ;; esac ;;
        vpn) if [ "$valeur" = oui ]; then args+=(--vpn); else args+=(--sans-vpn); fi ;;
        cle) cle_vpn=$valeur ;;
        brancher) if [ "$valeur" = oui ]; then args+=(--brancher); fi ;;
      esac
    done <"$TRAVAIL/reponses"
    rm -f "$TRAVAIL/reponses" "$TRAVAIL/resultat"

    titre 'Installation en cours'
    dire 'Son avancement est dans le navigateur.'
    # La clé du VPN passe par l'environnement : dans les options, tout le monde la verrait avec « ps ».
    (
      cd -- "$DEPART"
      if [ -n "$cle_vpn" ]; then export WIREGUARD_PRIVATE_KEY=$cle_vpn; else unset WIREGUARD_PRIVATE_KEY; fi
      SEANCE_RESULTAT=$TRAVAIL/resultat exec bash "$RACINE/installation/installer.sh" "${args[@]}"
    ) >"$TRAVAIL/journal" 2>&1 </dev/null &
    pid=$!
    while kill -0 "$pid" 2>/dev/null; do
      rendre_etat encours
      sleep 1.5
    done
    code=0
    wait "$pid" || code=$?
    if [ "$code" = 0 ]; then break; fi
    printf 'message=%s\n' "$(grep '^✗ ' "$TRAVAIL/journal" | tail -n 1 | cut -c1-600 | sed 's/^✗ //' || true)" >"$TRAVAIL/resultat"
    rendre_etat erreur "$TRAVAIL/resultat"
    avertir "$(sed -n 's/^message=//p' "$TRAVAIL/resultat")"
    dire 'Corrige dans le navigateur, puis relance l’installation depuis la page.'
  done

  rendre_etat fini "$TRAVAIL/resultat"
  # La fin du journal, ici aussi : adresse, code et ce qui reste à faire.
  sed -n "/^C'est prêt\./,\$p" "$TRAVAIL/journal"
  # La page garde ce qu'elle a affiché : le conteneur peut partir dès qu'elle l'a lu.
  for ((i = 0; i < 300; i++)); do
    if docker exec "$ASSISTANT" test -e /tmp/vu 2>/dev/null; then break; fi
    sleep 1
  done
  sleep 1
}

# ---------- déroulement ----------

logo
verifier_machine
[ -f docker-compose.yml ] && [ -f docker-compose.jellyfin.yml ] || echouer "Il manque des fichiers dans $RACINE : clone à nouveau le dépôt."

PROJET=${COMPOSE_PROJECT_NAME:-$(env_get COMPOSE_PROJECT_NAME)}
PROJET=${PROJET:-seance}
SEPARATEUR=$(env_get COMPOSE_PATH_SEPARATOR)
SEPARATEUR=${SEPARATEUR:-:}
LISTE=$(env_get COMPOSE_FILE)
LISTE=${LISTE:-${COMPOSE_FILE:-}}
FICHIERS=()
if [ -n "$LISTE" ]; then
  IFS=$SEPARATEUR read -r -a FICHIERS <<<"$LISTE"
else
  FICHIERS=(docker-compose.yml)
  # Sans COMPOSE_FILE, docker compose lit aussi ce fichier : il doit rester dans la liste.
  for f in docker-compose.override.yml docker-compose.override.yaml; do
    if [ -f "$f" ]; then
      FICHIERS+=("$f")
      break
    fi
  done
fi
AUTOMATIQUE=${FICHIERS[*]}
# Sans COMPOSE_FILE, une pile lancée avec -f ne se voit qu'à ses conteneurs.
lance_a_la_main() { [ -z "$LISTE" ] && existe "$1"; }
contient docker-compose.yml || FICHIERS=(docker-compose.yml "${FICHIERS[@]}")

AVANT_RELAIS=''
if contient docker-compose.bunkerweb.yml; then
  AVANT_RELAIS=bunkerweb
elif contient docker-compose.nginx.yml; then
  AVANT_RELAIS=nginx
elif contient docker-compose.internet.yml || lance_a_la_main relais; then
  AVANT_RELAIS=caddy
fi

if [ -z "$MODE" ]; then
  MODE=terminal
  if [ -t 0 ] && [ -t 1 ] && [ -f installation/assistant/serveur.mjs ]; then
    titre 'Installation'
    dire 'Tout peut se régler dans le navigateur, avec un lien. Sinon, les questions se posent ici.'
    oui_non 'Continuer dans le navigateur ?' oui
    if [ "$REPONSE" = oui ]; then MODE=navigateur; fi
  fi
fi
if [ "$MODE" = navigateur ]; then
  assistant
  exit 0
fi

# Jellyfin.
JELLYFIN=$OPT_JELLYFIN
if [ -z "$JELLYFIN" ]; then
  defaut=non
  if contient docker-compose.jellyfin.yml || lance_a_la_main jellyfin; then defaut=oui; fi
  titre 'Jellyfin'
  dire 'Pour regarder les films et séries sur la télé ou le téléphone, depuis cette machine.'
  dire "Sans lui, les films et épisodes prêts se téléchargent sur l'appareil qui consulte Séance."
  oui_non 'Installer Jellyfin ?' "$defaut"
  JELLYFIN=$REPONSE
fi

# Dossier des médias.
MEDIA_ACTUEL=$(env_get MEDIA)
MEDIA=${OPT_MEDIA:-}
if [ -z "$MEDIA" ]; then
  titre 'Films et séries'
  dire 'Tout va dans un seul dossier, sur un seul disque.'
  demander "Dossier des médias [${MEDIA_ACTUEL:-./media}] :" "${MEDIA_ACTUEL:-./media}"
  MEDIA=$REPONSE
fi
if [ "$MEDIA" != "${MEDIA_ACTUEL:-./media}" ]; then
  MEDIA=$(chemin_absolu "$MEDIA")
  [ "$MEDIA" = / ] || MEDIA=${MEDIA%/}
fi
[[ $MEDIA != *:* && $MEDIA != / ]] || echouer "Dossier des médias impossible : $MEDIA (ni « : », ni la racine du disque)."
if [ -n "$MEDIA_ACTUEL" ] && [ "$MEDIA" != "$MEDIA_ACTUEL" ]; then
  avertir "Les films déjà dans $MEDIA_ACTUEL ne sont pas déplacés : déplace-les toi-même pour les garder dans Séance."
fi

# Nom de domaine.
DOMAINE=''
DOMAINE_ACTUEL=''
if [ -n "$AVANT_RELAIS" ]; then DOMAINE_ACTUEL=$(env_get SEANCE_DOMAINE); fi
if [ -n "$OPT_DOMAINE" ]; then
  lire_domaine "$OPT_DOMAINE" || echouer "« $OPT_DOMAINE » n'est pas un nom de domaine (ex. films.exemple.fr)."
elif [ "$OPT_LOCAL" = 0 ]; then
  titre 'Adresse'
  dire "Avec un nom de domaine qui pointe vers ce serveur, Séance s'ouvre sur Internet en HTTPS."
  chercher_bunkerweb
  if [ -n "$BW_NOMS" ]; then
    premier=${BW_NOMS%% *}
    dire "BunkerWeb sert déjà $BW_NOMS : un sous-domaine comme seance.${premier#www.} ne coûte rien."
    dire 'Il te suffit de le créer (enregistrement A vers ce serveur).'
  fi
  while :; do
    if [ -n "$DOMAINE_ACTUEL" ]; then
      demander "Nom de domaine [$DOMAINE_ACTUEL] (« local » pour ne plus l'ouvrir sur Internet) :" "$DOMAINE_ACTUEL"
    else
      demander 'Nom de domaine (vide : accès depuis cette machine seulement) :' ''
    fi
    case ${REPONSE,,} in '' | local | aucun | non | -) break ;; esac
    lire_domaine "$REPONSE" && break
    [ "$OUI" = 0 ] || echouer "SEANCE_DOMAINE « $REPONSE » n'est pas un nom de domaine."
    dire "Ce n'est pas un nom de domaine (ex. films.exemple.fr)."
    # Entrée épuisée : ne pas reproposer sans fin une valeur refusée.
    [ -t 0 ] || echouer 'Nom de domaine refusé.'
  done
fi

# Qui fait le HTTPS : Caddy dans la pile, ou le nginx déjà là.
RELAIS=''
PORT_RELAIS=$(env_get SEANCE_PORT_RELAIS)
PORT_RELAIS=${PORT_RELAIS:-7912}
PORT_RELAIS_NOUVEAU=''
chercher_bunkerweb
if [ -n "$DOMAINE" ]; then
  if [ -n "$OPT_RELAIS" ]; then
    RELAIS=$OPT_RELAIS
  elif [ "$AVANT_RELAIS" = nginx ] && { [ -z "$BW_ID" ] || nginx_installe; }; then
    # Sans nginx sur la machine, ce choix d'avant ne mène nulle part quand BunkerWeb tient les ports.
    RELAIS=nginx
  elif [ "$AVANT_RELAIS" = bunkerweb ]; then
    RELAIS=bunkerweb
  elif tourne relais; then
    # Les ports 80 et 443 sont pris par notre propre Caddy.
    RELAIS=caddy
  elif [ -n "$BW_ID" ]; then
    RELAIS=bunkerweb
    avertir 'BunkerWeb tient déjà les ports 80 et 443 : Séance passera par lui, sans le Caddy de la pile.'
  elif nginx_installe; then
    RELAIS=nginx
    avertir 'nginx est installé ici : Séance passera par lui, sans le Caddy de la pile.'
  elif port_pris 80 || port_pris 443; then
    RELAIS=nginx
    avertir "Les ports 80 ou 443 sont déjà pris : pas de Caddy. Ce programme devra relayer vers Séance."
  else
    RELAIS=caddy
  fi
  if [ "$RELAIS" = bunkerweb ]; then
    [ -f docker-compose.bunkerweb.yml ] && [ -f docker/bunkerweb.override.yml ] || echouer 'Il manque docker-compose.bunkerweb.yml ou docker/bunkerweb.override.yml.'
    [ -n "$BW_NOMS" ] || echouer "BunkerWeb ne tourne pas, ou son dossier est illisible : démarre-le, puis relance."
    case " ${BW_NOMS,,} " in *" $DOMAINE "*) echouer "BunkerWeb sert déjà $DOMAINE : choisis un autre nom, par exemple seance.${DOMAINE#www.}." ;; esac
  fi
  if [ "$RELAIS" = nginx ]; then
    [ -f docker-compose.nginx.yml ] && [ -f docker/nginx.conf ] || echouer 'Il manque docker-compose.nginx.yml ou docker/nginx.conf.'
    port_valide "$PORT_RELAIS" || echouer "SEANCE_PORT_RELAIS=$PORT_RELAIS n'est pas un numéro de port."
    if [ "$AVANT_RELAIS" != nginx ] && port_pris "$PORT_RELAIS"; then
      PORT_RELAIS_NOUVEAU=$(port_libre_apres "$PORT_RELAIS")
      avertir "Le port $PORT_RELAIS est pris : nginx joindra Séance par le port $PORT_RELAIS_NOUVEAU."
      PORT_RELAIS=$PORT_RELAIS_NOUVEAU
    fi
  fi
fi

# Jellyfin : son port, et qui peut l'atteindre.
PORT_JELLYFIN=$(env_get JELLYFIN_PORT)
PORT_JELLYFIN=${PORT_JELLYFIN:-8096}
PORT_JELLYFIN_NOUVEAU=''
ECOUTE=$(env_get JELLYFIN_ECOUTE)
ECOUTE_NOUVELLE=''
if [ "$JELLYFIN" = oui ]; then
  port_valide "$PORT_JELLYFIN" || echouer "JELLYFIN_PORT=$PORT_JELLYFIN n'est pas un numéro de port."
  if ! tourne jellyfin && port_pris "$PORT_JELLYFIN"; then
    titre 'Port de Jellyfin'
    avertir "Le port $PORT_JELLYFIN est déjà pris (un Jellyfin déjà installé ici ?)."
    demander "Port pour celui de Séance [$(port_libre_apres "$PORT_JELLYFIN")] :" "$(port_libre_apres "$PORT_JELLYFIN")"
    if ! port_valide "$REPONSE" || port_pris "$REPONSE"; then echouer "Port $REPONSE inutilisable."; fi
    PORT_JELLYFIN=$REPONSE
    PORT_JELLYFIN_NOUVEAU=$REPONSE
  fi
  if [ -n "$DOMAINE" ]; then
    # Serveur ouvert à Internet : jamais sur toutes les adresses, le premier venu prendrait le compte.
    [ "$OPT_RESEAU" != oui ] || echouer "--jellyfin-reseau est refusé avec un nom de domaine : passe par un tunnel SSH."
    case $ECOUTE in
      0.0.0.0 | '::' | '[::]' | '*')
        ECOUTE_NOUVELLE=127.0.0.1
        avertir 'Jellyfin était ouvert au réseau : avec un nom de domaine, il revient sur 127.0.0.1.'
        ;;
    esac
  elif [ -n "$OPT_RESEAU" ]; then
    ECOUTE_NOUVELLE=127.0.0.1
    if [ "$OPT_RESEAU" = oui ]; then
      ECOUTE_NOUVELLE=0.0.0.0
      if adresse_publique; then avertir 'Cette machine a une adresse publique : Jellyfin sera visible de tout Internet. Crée le compte immédiatement.'; fi
    fi
  elif [ -z "$ECOUTE" ] || [ "$ECOUTE" = 0.0.0.0 ] || [ "$ECOUTE" = 127.0.0.1 ]; then
    titre 'Jellyfin sur le réseau'
    if adresse_publique; then
      dire 'Cette machine a une adresse publique : Jellyfin reste sur 127.0.0.1, à joindre par un tunnel SSH.'
      if [ "$ECOUTE" = 0.0.0.0 ]; then ECOUTE_NOUVELLE=127.0.0.1; fi
    else
      dire "Pour la télé et le téléphone. Seulement chez toi : sur un serveur loué, ce serait l'ouvrir à Internet."
      defaut=non
      if [ "$ECOUTE" = 0.0.0.0 ]; then defaut=oui; fi
      oui_non 'Ouvrir Jellyfin aux autres appareils du réseau ?' "$defaut"
      if [ "$REPONSE" = oui ]; then
        ECOUTE_NOUVELLE=0.0.0.0
        avertir 'Crée le compte administrateur dès la fin de cette installation : le premier venu peut le prendre.'
      elif [ "$ECOUTE" = 0.0.0.0 ]; then
        ECOUTE_NOUVELLE=127.0.0.1
      fi
    fi
  fi
  ECOUTE=${ECOUTE_NOUVELLE:-${ECOUTE:-127.0.0.1}}
fi

# Le VPN devant qBittorrent. Un conteneur VPN sans son fichier dans la liste (lancé avec -f) compte aussi.
AVANT_VPN=non
if contient docker-compose.vpn.yml || existe gluetun; then AVANT_VPN=oui; fi
VPN=$OPT_VPN
if [ -z "$VPN" ]; then
  titre 'VPN'
  dire "qBittorrent ne télécharge alors qu'à travers Proton VPN, et plus du tout s'il tombe."
  dire "Il faut un abonnement Proton payant : l'offre gratuite bloque le torrent."
  oui_non 'Passer par Proton VPN ?' "$AVANT_VPN"
  VPN=$REPONSE
fi
CLE_VPN=''
if [ "$VPN" = oui ]; then
  [ -f docker-compose.vpn.yml ] || echouer 'Il manque docker-compose.vpn.yml.'
  [ -e /dev/net/tun ] || echouer 'Pas de /dev/net/tun : le VPN ne peut pas marcher. Essaie « sudo modprobe tun », ou demande à ton hébergeur.'
  if [ -n "$OPT_VPN_FICHIER" ]; then
    lire_cle_vpn "$OPT_VPN_FICHIER" || echouer "Pas de clé WireGuard dans $OPT_VPN_FICHIER."
  elif [ -n "${WIREGUARD_PRIVATE_KEY:-}" ]; then
    lire_cle_vpn "$WIREGUARD_PRIVATE_KEY" || echouer "La variable WIREGUARD_PRIVATE_KEY n'est pas une clé WireGuard."
  else
    demander_cle_vpn "$(env_get WIREGUARD_PRIVATE_KEY)"
  fi
elif [ "$AVANT_VPN" = oui ]; then
  avertir "Sans VPN, les torrents sortiront avec l'adresse de cette machine."
fi

# La liste des fichiers compose : les nôtres selon les réponses, les autres tels quels.
if [ "$VPN" = oui ]; then ajouter_fichier docker-compose.vpn.yml; else enlever_fichier docker-compose.vpn.yml; fi
if [ "$JELLYFIN" = oui ]; then ajouter_fichier docker-compose.jellyfin.yml; else enlever_fichier docker-compose.jellyfin.yml; fi
for relais in internet:caddy nginx:nginx bunkerweb:bunkerweb; do
  if [ "${relais#*:}" != "$RELAIS" ]; then enlever_fichier "docker-compose.${relais%:*}.yml"; fi
done
case $RELAIS in
  caddy) ajouter_fichier docker-compose.internet.yml ;;
  nginx) ajouter_fichier docker-compose.nginx.yml ;;
  bunkerweb) ajouter_fichier docker-compose.bunkerweb.yml ;;
esac

# Écriture de .env.
NOUVEAU=0
if [ ! -f .env ]; then
  NOUVEAU=1
  # Il peut recevoir la clé du VPN : lisible par toi seul.
  (
    umask 077
    if [ -f .env.example ]; then tr -d '\r' <.env.example >.env; else : >.env; fi
  )
  if [ -n "${SUDO_UID:-}" ]; then chown "$SUDO_UID:${SUDO_GID:-$SUDO_UID}" .env; fi
fi
# Les fichiers appartiennent à la personne qui installe, pas à root.
UTILISATEUR_ID=$(id -u)
GROUPE_ID=$(id -g)
if [ "$UTILISATEUR_ID" = 0 ]; then
  UTILISATEUR_ID=${SUDO_UID:-1000}
  GROUPE_ID=${SUDO_GID:-1000}
  if [ "$UTILISATEUR_ID" = 0 ]; then UTILISATEUR_ID=1000 GROUPE_ID=1000; fi
fi
if [ "$NOUVEAU" = 1 ] || [ -z "$(env_get PUID)" ]; then env_set PUID "$UTILISATEUR_ID"; fi
if [ "$NOUVEAU" = 1 ] || [ -z "$(env_get PGID)" ]; then env_set PGID "$GROUPE_ID"; fi
if [ "$NOUVEAU" = 1 ]; then
  FUSEAU=$(readlink -f /etc/localtime 2>/dev/null | sed -n 's#.*/zoneinfo/##p' || true)
  if [ -n "$FUSEAU" ]; then env_set TZ "$FUSEAU"; fi
fi
env_set MEDIA "$MEDIA"
if [ -n "$DOMAINE" ]; then env_set SEANCE_DOMAINE "$DOMAINE"; fi
if [ -n "$PORT_RELAIS_NOUVEAU" ]; then env_set SEANCE_PORT_RELAIS "$PORT_RELAIS_NOUVEAU"; fi
if [ -n "$PORT_JELLYFIN_NOUVEAU" ]; then env_set JELLYFIN_PORT "$PORT_JELLYFIN_NOUVEAU"; fi
if [ -n "$ECOUTE_NOUVELLE" ]; then env_set JELLYFIN_ECOUTE "$ECOUTE_NOUVELLE"; fi
if [ -n "$CLE_VPN" ]; then
  env_set WIREGUARD_PRIVATE_KEY "$CLE_VPN"
  # Cette clé ouvre ton compte VPN : lisible par toi seul.
  chmod 600 .env 2>/dev/null || avertir 'Impossible de restreindre les droits de .env, qui contient la clé du VPN.'
fi
if [ -n "$(env_get COMPOSE_FILE)" ] || [ "${FICHIERS[*]}" != "$AUTOMATIQUE" ]; then
  env_set COMPOSE_FILE "$(
    IFS=$SEPARATEUR
    printf '%s' "${FICHIERS[*]}"
  )"
fi
titre 'Réglages enregistrés dans .env'

# Ce que .env dit doit l'emporter sur des variables du même nom restées dans le terminal.
unset COMPOSE_FILE PUID PGID CONFIG SEANCE_DOMAINE SEANCE_PORT_RELAIS JELLYFIN_ECOUTE JELLYFIN_PORT WIREGUARD_PRIVATE_KEY SERVER_COUNTRIES
DOSSIER_MEDIA=$MEDIA
unset MEDIA

CONF=''
if [ "$RELAIS" = nginx ]; then
  REGLAGES=$(env_get CONFIG)
  REGLAGES=${REGLAGES:-./config}
  mkdir -p "$REGLAGES/nginx" || echouer "Impossible d'écrire dans $REGLAGES."
  CONF=$REGLAGES/nginx/seance.conf
  sed -e "s/__SEANCE_DOMAINE__/$DOMAINE/g" -e "s/__SEANCE_PORT_RELAIS__/$PORT_RELAIS/g" docker/nginx.conf | tr -d '\r' >"$CONF"
  # Sans IPv6 dans le noyau, nginx refuserait la ligne qui l'écoute.
  if [ ! -e /proc/net/if_inet6 ]; then sed -i '/listen \[::\]:80;/d' "$CONF"; fi
  # Sous sudo : la personne doit pouvoir relancer sans.
  if [ -n "${SUDO_UID:-}" ]; then chown "$SUDO_UID:${SUDO_GID:-$SUDO_UID}" "$REGLAGES/nginx" "$CONF"; fi
  case $CONF in /*) ;; *) CONF=$RACINE/${CONF#./} ;; esac
fi

# Ce qu'on ne veut plus : sans cela l'ancien conteneur tournerait toujours (et Caddy garderait les ports 80 et 443).
[ "$JELLYFIN" = oui ] || retirer jellyfin
[ "$RELAIS" = caddy ] || retirer relais
if [ "$VPN" = oui ]; then
  # Un qBittorrent hors du VPN ne doit pas continuer pendant que le VPN démarre, ni s'il échoue : retiré d'abord.
  for id in $(conteneurs qbittorrent -aq); do
    case $(docker inspect -f '{{.HostConfig.NetworkMode}}' "$id" 2>/dev/null || true) in
      container:*) ;;
      *)
        retirer qbittorrent
        break
        ;;
    esac
  done
elif [ "$AVANT_VPN" = oui ]; then
  retirer qbittorrent
  retirer gluetun
fi

# Le réseau que Séance et BunkerWeb partagent. Sans sortie : il ne sert qu'à se parler.
if [ "$RELAIS" = bunkerweb ]; then
  docker network inspect seance-facade >/dev/null 2>&1 || docker network create --internal seance-facade >/dev/null
fi

titre 'Démarrage (le premier prend quelques minutes)'
if ! docker compose up -d --build; then
  if [ "$VPN" = oui ]; then
    id=$(conteneurs gluetun -aq | head -n 1)
    if [ -n "$id" ] && [ "$(docker inspect -f '{{.State.Health.Status}}' "$id" 2>/dev/null || true)" != healthy ]; then
      echouer "Le VPN ne s'établit pas : qBittorrent reste arrêté, rien ne part sans VPN. Détail : docker compose logs gluetun. Le plus souvent c'est la clé : relance ce script et recolle-la."
    fi
  fi
  echouer "Docker n'a pas tout démarré : lis le message ci-dessus. Tu peux relancer ce script sans danger."
fi

# ---------- la suite ----------

PORT=$(env_get SEANCE_PORT)
PORT=${PORT:-7900}
QUI=${SUDO_USER:-${USER:-$(id -un)}}
HOTE=$(hostname 2>/dev/null || printf 'serveur')

titre "C'est prêt."
case $RELAIS in
  caddy)
    dire "Séance : https://$DOMAINE"
    dire 'Le nom doit pointer vers ce serveur, ports 80 et 443 ouverts. Pas de certificat ? docker compose logs relais'
    ;;
  nginx)
    dire "Séance : https://$DOMAINE, dès que nginx est réglé. À faire toi-même :"
    CIBLE=/etc/nginx/conf.d/seance.conf
    # Passée en HTTPS par certbot (ou illisible, dans le doute) : la recopier ferait perdre le HTTPS.
    if [ -e "$CIBLE" ] && { [ ! -r "$CIBLE" ] || grep -q 'managed by Certbot' "$CIBLE"; }; then
      avertir "$CIBLE existe déjà avec son HTTPS (certbot) : ne la remplace pas, il serait perdu."
      if grep -qsF "server_name $DOMAINE;" "$CIBLE" && grep -qsF "127.0.0.1:$PORT_RELAIS;" "$CIBLE"; then
        dire 'Elle a déjà le bon domaine et le bon port : rien à faire côté nginx.'
      else
        dire "Elle n'a pas ce domaine ou ce port. À corriger à la main dans ce fichier :"
        dire "  server_name $DOMAINE;   et   proxy_pass http://127.0.0.1:$PORT_RELAIS;"
        dire '  sudo nginx -t && sudo systemctl reload nginx'
        dire "  sudo certbot --nginx -d $DOMAINE --redirect"
      fi
    else
      if [ -r /etc/nginx/nginx.conf ] && ! grep -Eq '^[^#]*include[^;]*conf\.d/' /etc/nginx/nginx.conf; then
        avertir "/etc/nginx/nginx.conf ne lit pas conf.d : place le fichier là où ton nginx cherche ses sites."
      fi
      printf '  sudo cp %q %s\n' "$CONF" "$CIBLE"
      dire '  sudo nginx -t && sudo systemctl reload nginx'
      dire "  sudo certbot --nginx -d $DOMAINE --redirect"
      dire 'Avant certbot, tout répond « Accès refusé » : Séance n’accepte que ce qui arrive en HTTPS.'
      command -v certbot >/dev/null 2>&1 || dire '(certbot : sudo apt install certbot python3-certbot-nginx, ou le paquet de ta distribution.)'
      nginx_installe || dire "Autre serveur web que nginx : fais-lui relayer https://$DOMAINE vers 127.0.0.1:$PORT_RELAIS, comme dans ce fichier."
    fi
    ;;
  bunkerweb)
    dire "Séance : https://$DOMAINE, une fois branchée sur BunkerWeb."
    dire "Le nom doit pointer vers ce serveur (enregistrement A), sinon pas de certificat."
    brancher_bunkerweb
    ;;
  *)
    dire "Séance : http://127.0.0.1:$PORT"
    dire "Serveur distant ? Sur ton ordinateur : ssh -L $PORT:127.0.0.1:$PORT $QUI@$HOTE, puis la même adresse."
    ;;
esac
dire "Films et séries : $DOSSIER_MEDIA"
# Séance n'est plus derrière BunkerWeb : ce qui lui avait été ajouté ne sert plus.
if [ "$RELAIS" != bunkerweb ] && grep -qs 'Généré par Séance' "${BW_DOSSIER:-/nulle-part}/docker-compose.override.yml"; then
  avertir "BunkerWeb annonce encore Séance : supprime $BW_DOSSIER/docker-compose.override.yml, puis « docker compose up -d » là-bas."
fi

if [ "$JELLYFIN" = oui ]; then
  titre 'Jellyfin : crée ton compte administrateur maintenant'
  dire "Au premier accès, c'est le premier venu qui le prend."
  if [ "$ECOUTE" = 127.0.0.1 ]; then
    dire "  http://127.0.0.1:$PORT_JELLYFIN"
    dire "  Depuis un autre ordinateur : ssh -L $PORT_JELLYFIN:127.0.0.1:$PORT_JELLYFIN $QUI@$HOTE"
  else
    ADRESSE=$ECOUTE
    if [ "$ADRESSE" = 0.0.0.0 ]; then ADRESSE=$(hostname -I 2>/dev/null | cut -d' ' -f1 || true); fi
    dire "  http://${ADRESSE:-$HOTE}:$PORT_JELLYFIN"
  fi
  dire '  Bibliothèques à ajouter : films dans /data/films, séries dans /data/series.'
fi

if [ "$VPN" = oui ]; then
  titre 'VPN'
  # gluetun note lui-même par où il sort.
  SORTIE_VPN=$(docker compose logs gluetun 2>/dev/null | sed -n 's/.*Public IP address is //p' | tail -n 1 || true)
  dire "qBittorrent passe par Proton${SORTIE_VPN:+ : $SORTIE_VPN}. Si le VPN tombe, plus rien ne se télécharge."
fi

titre 'Ton compte'
CODE=''
for _ in 1 2 3 4 5; do
  CODE=$(docker compose exec -T seance node serveur/compte/secours.js 2>/dev/null) && break
  sleep 2
done
case $CODE in
  *'Le compte existe'*) dire 'Il existe déjà : connecte-toi comme d’habitude.' ;;
  '') dire 'Code d’installation : docker compose exec seance node serveur/compte/secours.js' ;;
  *) printf '%s%s%s\n' "$GRAS" "$CODE" "$RAZ" ;;
esac

# Pour la page de l'assistant.
if [ -n "${SEANCE_RESULTAT:-}" ]; then
  {
    if [ -n "$DOMAINE" ]; then dire "adresse=https://$DOMAINE"; else dire "adresse=http://127.0.0.1:$PORT"; fi
    dire "relais=$RELAIS"
    dire "code=$(grep -oE '[A-Z0-9]{4}(-[A-Z0-9]{4}){3}' <<<"$CODE" | head -n 1 || true)"
    if [ "$JELLYFIN" = oui ]; then
      if [ "$ECOUTE" = 127.0.0.1 ]; then dire "jellyfin=http://127.0.0.1:$PORT_JELLYFIN"; else dire "jellyfin=http://${ADRESSE:-$HOTE}:$PORT_JELLYFIN"; fi
    fi
  } >"$SEANCE_RESULTAT"
fi

printf '\n%sChanger d’avis : relance ce script. Mettre à jour : git pull, puis docker compose pull et docker compose up -d --build.%s\n' "$DOUX" "$RAZ"
