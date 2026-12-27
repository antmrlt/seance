#!/usr/bin/env node
let node_crypto = require("node:crypto");
let node_fs = require("node:fs");
let node_fs_promises = require("node:fs/promises");
let node_path = require("node:path");
let node_os = require("node:os");
let node_child_process = require("node:child_process");
let node_zlib = require("node:zlib");
let node_worker_threads = require("node:worker_threads");
const require_syncCore = require("./syncCore-D_vQPWh_.js");
let node_util = require("node:util");
// package.json
var version = "0.1.0";
// src/shared/i18n.ts
var DICTS = {
	en: null,
	fr: {
		"Merge in progress": "Fusion en cours",
		"Wait for it to finish (or cancel it) before changing the video.": "Attendez la fin (ou annulez) avant de changer de vidéo.",
		"Unable to read “{file}”": "Impossible de lire « {file} »",
		"“{file}” is already added": "« {file} » est déjà ajouté",
		"“{file}” contains no lines": "« {file} » ne contient aucune réplique",
		"Unsupported format": "Format non pris en charge",
		"{files}: drop videos, a folder or .srt files.": "{files} : déposez des vidéos, un dossier ou des fichiers .srt.",
		".srt files don’t go in the queue": "Les .srt ne vont pas dans la file d’attente",
		"Its subtitles are searched online.": "Ses sous-titres sont cherchés en ligne.",
		"Unable to open the file picker": "Impossible d’ouvrir la fenêtre de sélection",
		"The queue is busy": "La file d’attente travaille",
		"Wait for it to finish (or stop it) before starting another merge.": "Attendez qu’elle ait fini (ou arrêtez-la) avant de lancer une autre fusion.",
		"The output file must differ from the source video": "Le fichier de sortie doit être différent de la vidéo source",
		"“{source}” will be replaced by the merged file.": "« {source} » va être remplacé par le fichier fusionné.",
		"“{source}” will be replaced by “{output}” (the original file will be deleted).": "« {source} » va être remplacé par « {output} » (le fichier d’origine sera supprimé).",
		"“{output}” already exists and will be overwritten.": "« {output} » existe déjà et sera écrasé.",
		"This cannot be undone. Continue?": "Cette action est définitive. Continuer ?",
		"“{output}” already exists.\n\nReplace it?": "« {output} » existe déjà.\n\nLe remplacer ?",
		"SRT Merger: merge finished": "SRT Merger : fusion terminée",
		"Unable to read the replaced file again": "Impossible de relire le fichier remplacé",
		"SRT Merger: the merge failed": "SRT Merger : la fusion a échoué",
		"Subtitles extracted": "Sous-titres extraits",
		"Extraction failed": "Extraction impossible",
		"Merge cancelled": "Fusion annulée",
		"Unable to open the save dialog": "Impossible d’ouvrir la fenêtre d’enregistrement",
		"Unable to open the folder": "Impossible d’ouvrir le dossier",
		"Load a video first": "Chargez d’abord une vidéo",
		"The video has no audio track": "La vidéo n’a pas de piste audio",
		"Video from the queue: once merged here, it will be marked as done there.": "Vidéo de la file d’attente : une fois fusionnée ici, elle y sera marquée comme terminée.",
		"Back to the queue": "Retour à la file",
		"{n} audio track": "{n} piste audio",
		"{n} audio tracks": "{n} pistes audio",
		"{n} embedded subtitle": "{n} sous-titre intégré",
		"{n} embedded subtitles": "{n} sous-titres intégrés",
		"Open another video (Ctrl+O)": "Ouvrir une autre vidéo (Ctrl+O)",
		"Change video": "Changer de vidéo",
		"Show files (Ctrl+B)": "Afficher les fichiers (Ctrl+B)",
		"Show files": "Afficher les fichiers",
		"Drop your videos": "Déposez vos vidéos",
		"They are added to the queue (a folder: all its videos)": "Elles sont ajoutées à la file d’attente (un dossier : toutes ses vidéos)",
		"Drop your files": "Déposez vos fichiers",
		".srt: added to the subtitles · a video: replaces {file} · several videos or a folder: queue": ".srt : ajoutés aux sous-titres · une vidéo : remplace {file} · plusieurs vidéos ou un dossier : file d’attente",
		"Mono": "Mono",
		"Stereo": "Stéréo",
		"{n} channels": "{n} canaux",
		"fps": "i/s",
		"speed": "vitesse",
		"Unknown language": "Langue inconnue",
		"Choose a video": "Choisir une vidéo",
		"Analyzing the video…": "Analyse de la vidéo…",
		"Release to open": "Relâchez pour ouvrir",
		"Drop a video here": "Déposez une vidéo ici",
		"MKV, MP4, MOV… with its .srt files, or several videos / a folder for the queue": "MKV, MP4, MOV… les .srt en même temps, ou plusieurs vidéos / un dossier pour la file d’attente",
		"Browse…": "Parcourir…",
		"Several videos? A whole season? {queue}": "Plusieurs vidéos ? Une saison entière ? {queue}",
		"Queue": "File d’attente",
		"{n} subtitle ready: only the video is missing.": "{n} sous-titre prêt : il ne manque plus que la vidéo.",
		"{n} subtitles ready: only the video is missing.": "{n} sous-titres prêts : il ne manque plus que la vidéo.",
		"Video · switch to the queue (Ctrl+2)": "Vidéo · passer à la file d’attente (Ctrl+2)",
		"Queue · back to the video (Ctrl+1)": "File d’attente · revenir à la vidéo (Ctrl+1)",
		"Video": "Vidéo",
		"Settings": "Paramètres",
		"Close": "Fermer",
		"Close (Esc)": "Fermer (Échap)",
		"Track language": "Langue de la piste",
		"Undetermined language": "Langue indéterminée",
		"Common": "Courantes",
		"All languages": "Toutes les langues",
		"Language, output file, kept tracks and subtitle search": "Langue, fichier de sortie, pistes conservées et recherche de sous-titres",
		"Cancel": "Annuler",
		"Save": "Enregistrer",
		"Interface language": "Langue de l’interface",
		"System default": "Langue du système",
		"Output file name": "Nom du fichier de sortie",
		"{name}: video name · {languages}: subtitle languages (FR.EN) · .mkv extension added. Example: {example}": "{name} : nom de la vidéo · {languages} : langues des sous-titres (FR.EN) · extension .mkv ajoutée. Exemple : {example}",
		"Replace the source file by default (the original video is overwritten)": "Remplacer le fichier source par défaut (la vidéo d’origine est écrasée)",
		"Audio tracks to keep": "Pistes audio à garder",
		"When a video is opened, only these tracks are checked (and those with no language set). The first language found becomes the default track. Nothing selected: everything is kept.": "À l’ouverture d’une vidéo, seules ces pistes sont cochées (et celles sans langue indiquée). La première langue présente devient la piste par défaut. Rien de sélectionné : tout est gardé.",
		"Embedded subtitles to keep": "Sous-titres intégrés à garder",
		"Nothing selected: all embedded subtitles are kept.": "Rien de sélectionné : tous les sous-titres intégrés sont gardés.",
		"Languages searched online": "Langues recherchées en ligne",
		"Subtitle sources": "Sources de sous-titres",
		"{ok}/{total} reachable": "{ok}/{total} joignables",
		"Test": "Tester",
		"Reachable · {ms} ms": "Joignable · {ms} ms",
		"Unreachable": "Injoignable",
		"Testing the sources…": "Test des sources en cours…",
		"Click to rename the output file": "Cliquez pour renommer le fichier de sortie",
		"Output file": "Fichier de sortie",
		"Replace the source file": "Remplacer le fichier source",
		"Save as": "Enregistrer sous",
		"“{file}” will be replaced by an .mkv and deleted": "« {file} » sera remplacé par un .mkv et supprimé",
		"The original file will be overwritten": "Le fichier d’origine sera écrasé",
		"Back to the automatic name (template from the settings)": "Revenir au nom automatique (modèle des paramètres)",
		"Automatic name": "Nom automatique",
		"Change": "Changer",
		"Write the result in place of the original video (no copy is kept)": "Écrire le résultat à la place de la vidéo d’origine (aucune copie n’est conservée)",
		"Keep chapters": "Garder les chapitres",
		"Keep fonts and attachments": "Garder les polices et pièces jointes",
		"Free space on the destination disk": "Espace libre sur le disque de destination",
		"{size} free": "{size} libres",
		"{n} subtitle": "{n} sous-titre",
		"{n} subtitles": "{n} sous-titres",
		"Not enough disk space: the merge needs about {needed}, {free} left.": "Espace disque insuffisant : la fusion a besoin d’environ {needed}, il reste {free}.",
		"The merge failed: {message}": "La fusion a échoué : {message}",
		"Merging…": "Fusion en cours…",
		"Source file replaced": "Fichier source remplacé",
		"Merge finished": "Fusion terminée",
		"Show in folder": "Afficher dans le dossier",
		"Wait for the auto-sync to finish": "Attendez la fin de l’auto-sync",
		"Replace the source video with the merged file (Ctrl+Enter)": "Remplacer la vidéo source par le fichier fusionné (Ctrl+Entrée)",
		"Create the new MKV file (Ctrl+Enter)": "Créer le nouveau fichier MKV (Ctrl+Entrée)",
		"Retry the merge": "Réessayer la fusion",
		"Merge and replace": "Fusionner et remplacer",
		"Merge": "Fusionner",
		"Track kept: click to drop it": "Piste conservée : cliquer pour la retirer",
		"Track dropped: click to keep it": "Piste retirée : cliquer pour la garder",
		"Always kept, never re-encoded": "Toujours conservée, sans réencodage",
		"The video track is always kept": "La piste vidéo est toujours conservée",
		"Audio tracks": "Pistes audio",
		"The star picks the track played by default": "L’étoile choisit la piste lue par défaut",
		"No audio track in this file.": "Aucune piste audio dans ce fichier.",
		"Only audio track: it is kept": "Seule piste audio : elle est conservée",
		"Default audio track": "Piste audio par défaut",
		"Default": "Par défaut",
		"Embedded subtitles": "Sous-titres intégrés",
		"Extract to an .srt file": "Extraire en fichier .srt",
		"Image subtitles (PGS / VobSub): cannot be extracted to .srt": "Sous-titres en images (PGS / VobSub) : extraction en .srt impossible",
		"Extract to .srt": "Extraire en .srt",
		"Forced subtitles (only the foreign-language parts)": "Sous-titres forcés (seulement les passages en langue étrangère)",
		"Forced": "Forcés",
		"Subtitles shown by default (only one)": "Sous-titres affichés par défaut (un seul possible)",
		"Subtitles to add": "Sous-titres à ajouter",
		"Search online": "Rechercher en ligne",
		"Add .srt": "Ajouter .srt",
		"10 sites, no account": "10 sites, sans compte",
		"Add .srt files": "Ajouter des fichiers .srt",
		"Or drag them into the window": "Ou glissez-les dans la fenêtre",
		"Ctrl Shift O": "Ctrl Maj O",
		"Reading…": "Lecture…",
		"made for this file": "fait pour ce fichier",
		"as is {pct}%": "tel quel {pct} %",
		"{n} line": "{n} réplique",
		"{n} lines": "{n} répliques",
		"up to {time}": "jusqu’à {time}",
		"Remove this subtitle": "Retirer ce sous-titre",
		"Remove": "Retirer",
		"Track title": "Titre de la piste",
		"For the deaf and hard of hearing (added to the title)": "Pour sourds et malentendants (ajouté au titre)",
		"1 line contains sound descriptions, like {music} or {laughs}": "1 réplique contient des descriptions sonores, comme {music} ou {laughs}",
		"{n} lines contain sound descriptions, like {music} or {laughs}": "{n} répliques contiennent des descriptions sonores, comme {music} ou {laughs}",
		"[music]": "[musique]",
		"(laughs)": "(rires)",
		"Remove them": "Les retirer",
		"Removes text in brackets or parentheses and character names in capitals": "Retire les passages entre crochets ou parenthèses et les noms de personnages en majuscules",
		"Align the subtitles to the audio automatically": "Caler automatiquement les sous-titres sur l’audio",
		"Run again": "Relancer",
		"Auto-sync": "Auto-sync",
		"Check and adjust the timing by hand in the player": "Vérifier et ajuster le timing à la main dans le lecteur",
		"Adjust timing": "Ajuster le timing",
		"Analyzing the audio…": "Analyse de l’audio…",
		"Only {pct}% of the lines fall on speech: check in the player.": "Seulement {pct} % des répliques tombent sur la voix : vérifiez dans le lecteur.",
		"Synced · {pct} of the lines on speech": "Synchronisé · {pct} des répliques sur la voix",
		"{pct}%": "{pct} %",
		"(as is: {pct}%)": "(tel quel : {pct} %)",
		"Auto-sync failed: {message}": "Échec de l’auto-sync : {message}",
		"Timing adjusted": "Timing ajusté",
		"Not synced yet: start with auto-sync.": "Pas encore synchronisé : commencez par l’auto-sync.",
		"Queued": "En attente",
		"Downloading…": "Téléchargement…",
		"Measuring the sync…": "Mesure de la synchro…",
		"Failed": "Échec",
		"Online subtitles": "Sous-titres en ligne",
		"10 sites (OpenSubtitles, Addic7ed, Subf2m, YIFY, Sous-Titres.eu…) · downloaded and checked automatically against the audio of {file}": "10 sites (OpenSubtitles, Addic7ed, Subf2m, YIFY, Sous-Titres.eu…) · téléchargés et vérifiés automatiquement sur l’audio de {file}",
		"Movie or TV show title": "Titre du film ou de la série",
		"Search again": "Relancer",
		"Searching…": "Recherche…",
		"None of these files matches the video’s audio: they may be for another movie or episode. Check the title.": "Aucun de ces fichiers ne colle à l’audio de la vidéo : ils correspondent peut-être à un autre film ou épisode. Vérifiez le titre.",
		"Searching the subtitle sites…": "Recherche sur les sites de sous-titres…",
		"No results. Try another title or other languages.": "Aucun résultat. Essayez un autre titre ou d’autres langues.",
		"Made for this file": "Fait pour ce fichier",
		"Machine translation": "Traduction automatique",
		"as is": "tel quel",
		"after sync": "après sync",
		"Added": "Ajouté",
		"Add": "Ajouter",
		"Share of the lines that fall on the movie’s speech (within 0.35 s). {asIs}: the downloaded file. {afterSync}: once auto-sync is applied, which happens automatically when you add it. A good subtitle usually scores over 80%.": "Pourcentage des répliques qui tombent sur la voix du film (à 0,35 s près). {asIs} : le fichier téléchargé. {afterSync} : une fois l’auto-sync appliquée, ce qui est fait automatiquement quand vous l’ajoutez. Un bon sous-titre fait en général plus de 80 %.",
		"As is": "Tel quel",
		"After sync": "Après sync",
		"Access denied": "Accès refusé",
		"Unreadable folder": "Dossier illisible",
		"Files": "Fichiers",
		"Refresh": "Actualiser",
		"Hide files (Ctrl+B)": "Masquer les fichiers (Ctrl+B)",
		"Hide files": "Masquer les fichiers",
		"Filter open files…": "Filtrer les fichiers ouverts…",
		"Filter files": "Filtrer les fichiers",
		"Clear the filter": "Effacer le filtre",
		"Quick access": "Accès rapide",
		"Drives": "Disques",
		"Click a video or an .srt to add it": "Cliquez une vidéo ou un .srt pour l’ajouter",
		"No video or subtitle": "Aucune vidéo ni sous-titre",
		"Shift G": "Maj G",
		"Shift H": "Maj H",
		"Line {n} aligned at {time}": "Réplique n° {n} calée à {time}",
		"Point 1 set. Go towards the end of the movie and align a second line.": "Point 1 posé. Allez vers la fin du film et calez une deuxième réplique.",
		"Pick a line further away from point 1 (at least 30 s).": "Choisissez une réplique plus éloignée du point 1 (au moins 30 s).",
		"Inconsistent result (speed ×{scale}): check both lines.": "Résultat incohérent (vitesse ×{scale}) : vérifiez les deux répliques.",
		"Drift corrected: speed ×{scale}": "Dérive corrigée : vitesse ×{scale}",
		"Player and sync": "Lecteur et synchronisation",
		"Subtitles": "Sous-titres",
		"Subtitles shown": "Sous-titres affichés",
		"None": "Aucun",
		"Audio": "Audio",
		"Audio track": "Piste audio",
		"This codec can’t be played natively: the preview is converted on the fly. Seeking may take a second. The final file is not re-encoded.": "Ce codec n’est pas lu nativement : l’aperçu est converti à la volée. Le déplacement peut prendre une seconde. Le fichier final n’est pas réencodé.",
		"Transcoded preview": "Aperçu transcodé",
		"Done": "Terminé",
		"Unable to play": "Lecture impossible",
		"Play": "Lecture",
		"Back 5 s (←)": "Reculer de 5 s (←)",
		"Back 5 s": "Reculer de 5 s",
		"Play / pause (Space)": "Lecture / pause (Espace)",
		"Pause": "Pause",
		"Forward 5 s (→)": "Avancer de 5 s (→)",
		"Forward 5 s": "Avancer de 5 s",
		"Mute (M)": "Couper le son (M)",
		"Mute": "Couper le son",
		"Volume": "Volume",
		"Offset": "Décalage",
		"Shift the subtitles": "Décaler les sous-titres",
		"Show earlier": "Afficher plus tôt",
		"Show later": "Afficher plus tard",
		"Custom offset": "Décalage personnalisé",
		"Show {step} s earlier": "Afficher {step} s plus tôt",
		"Offset step in seconds": "Pas du décalage en secondes",
		"Offset step (seconds)": "Pas du décalage (secondes)",
		"Show {step} s later": "Afficher {step} s plus tard",
		"Aligns the targeted line (or the nearest one) to the current moment": "Cale la réplique ciblée (ou la plus proche) sur l’instant présent",
		"Set point 2 here": "Poser le point 2 ici",
		"Set point 1 here": "Poser le point 1 ici",
		"Align the line here": "Caler la réplique ici",
		"Two-point mode: fixes a progressive drift (e.g. 25 fps vs 23.976 fps)": "Mode deux points : corrige une dérive progressive (ex. 25 i/s contre 23,976 i/s)",
		"Two points": "Deux points",
		"Timing reset": "Timing réinitialisé",
		"Back to the file’s original timing": "Revenir au timing d’origine du fichier",
		"Reset": "Réinitialiser",
		"Cancel auto-sync": "Annuler l’auto-sync",
		"{one} Near the start, when a line is spoken, press {key}. {two} Do the same near the end.": "{one} Au début, quand une réplique est prononcée, appuyez sur {key}. {two} Faites de même vers la fin.",
		"Point 1: “{line}”.": "Point 1 : « {line} ».",
		"Targeted line: “{line}”, press {key} when it is spoken.": "Réplique ciblée : « {line} », appuyez sur {key} quand elle est prononcée.",
		"Only {pct}% of the lines fall on speech: listen to a few passages and adjust if needed.": "Seulement {pct} % des répliques tombent sur la voix : écoutez quelques passages et ajustez si besoin.",
		"Subtitles too late? {g} moves them earlier. Too early? {h} delays them. Or click a line in the list, then {a} at the right moment.": "Les sous-titres arrivent trop tard ? {g} les avance. Trop tôt ? {h} les retarde. Ou cliquez une réplique dans la liste, puis {a} au bon moment.",
		"Pick a subtitle to adjust its sync.": "Choisissez un sous-titre pour régler sa synchronisation.",
		"Lines": "Répliques",
		"{n} line contains sound descriptions ([music], (laughs)…)": "{n} réplique contient des descriptions sonores ([musique], (rires)…)",
		"{n} lines contain sound descriptions ([music], (laughs)…)": "{n} répliques contiennent des descriptions sonores ([musique], (rires)…)",
		"Descriptions removed": "Descriptions retirées",
		"Remove descriptions": "Retirer les descriptions",
		"Space": "Espace",
		"play": "lecture",
		"offset": "décalage",
		"line": "réplique",
		"align": "caler",
		"No lines.": "Aucune réplique.",
		"Go to this line (then A to align it)": "Aller à cette réplique (puis A pour la caler)",
		"Position": "Position",
		"Drag to move through the video · wheel: zoom": "Glissez pour vous déplacer dans la vidéo · molette : zoom",
		"Waveform unavailable": "Forme d’onde indisponible",
		"Drag the subtitles to shift them · click a line: go to it": "Glissez les sous-titres pour les décaler · clic sur une réplique : y aller",
		"No subtitle selected": "Aucun sous-titre sélectionné",
		"Zoom in": "Zoom avant",
		"Zoom out": "Zoom arrière",
		"(forced)": "(forcés)",
		"Set up and merged by hand": "Réglée et fusionnée à la main",
		"Searching for subtitles…": "Recherche des sous-titres…",
		"Already subtitled in the requested languages": "Déjà sous-titré dans les langues demandées",
		"No subtitles found online": "Aucun sous-titre trouvé en ligne",
		"No audio track: sync impossible": "Pas de piste audio : synchro impossible",
		"Unable to load this subtitle": "Impossible de charger ce sous-titre",
		"Subtitles added: {languages}": "Sous-titres ajoutés : {languages}",
		"Tracks sorted": "Pistes triées",
		"Preparing…": "Préparation…",
		"Cancelled": "Annulé",
		"SRT Merger: {title}": "SRT Merger : {title}",
		"Search finished": "Recherche terminée",
		"{n} video processed": "{n} vidéo traitée",
		"{n} videos processed": "{n} vidéos traitées",
		"{n} to check": "{n} à vérifier",
		"{n} error": "{n} erreur",
		"{n} errors": "{n} erreurs",
		"{n} video will be replaced by its merged version (the original files are deleted).\n\nContinue?": "{n} vidéo va être remplacée par sa version fusionnée (les fichiers d’origine sont supprimés).\n\nContinuer ?",
		"{n} videos will be replaced by their merged version (the original files are deleted).\n\nContinue?": "{n} vidéos vont être remplacées par leur version fusionnée (les fichiers d’origine sont supprimés).\n\nContinuer ?",
		"Merges finished": "Fusions terminées",
		"{n} video merged": "{n} vidéo fusionnée",
		"{n} videos merged": "{n} vidéos fusionnées",
		"{n} video": "{n} vidéo",
		"{n} videos": "{n} vidéos",
		"Add videos": "Ajouter des vidéos",
		"Remove every video from the queue?": "Retirer toutes les vidéos de la file d’attente ?",
		"Remove the finished videos (or the whole queue if there are none)": "Retirer les vidéos terminées (ou toute la file s’il n’y en a pas)",
		"Remove finished": "Retirer les terminées",
		"Clear": "Vider",
		"Subtitles to look for": "Sous-titres à chercher",
		"Skip languages already present": "Ignorer les langues déjà présentes",
		"Replace the source files": "Remplacer les fichiers source",
		"{search}: for each video and each language, the best file is picked automatically (at least {min} of the lines on speech). Nothing is written yet.": "{search} : pour chaque vidéo et chaque langue, le meilleur fichier est choisi automatiquement (au moins {min} des répliques sur la voix). Rien n’est encore écrit.",
		"Search": "Chercher",
		"{check}: switch files if needed or check in the player. Safe videos (≥ {good}) are validated right away, the others need a tick.": "{check} : changez de fichier si besoin ou contrôlez dans le lecteur. Les vidéos sûres (≥ {good}) sont validées d’office, les autres sont à cocher.",
		"Check": "Vérifier",
		"{merge} the validated videos: the source files are replaced.": "{merge} les vidéos validées : les fichiers source sont remplacés.",
		"{merge} the validated videos, named after “{template}”.": "{merge} les vidéos validées, nommées selon « {template} ».",
		"Drop videos or a folder here": "Déposez des vidéos ou un dossier ici",
		"or use “Add videos”": "ou utilisez « Ajouter des vidéos »",
		"Validated: will be merged": "Validée : sera fusionnée",
		"Tick to validate this video": "Cocher pour valider cette vidéo",
		"Validated": "Validée",
		"To check": "À vérifier",
		"Waiting for search": "En attente de recherche",
		"Check the sync in the player": "Contrôler la synchro dans le lecteur",
		"Open this video alone to set it up by hand": "Ouvrir cette vidéo seule pour la régler à la main",
		"Open alone": "Ouvrir seule",
		"Remove from the queue": "Retirer de la file",
		"No file found": "Aucun fichier trouvé",
		"{language} subtitles": "Sous-titres {language}",
		"None (don’t add)": "Aucun (ne pas ajouter)",
		"Lines on speech after sync": "Répliques sur la voix après synchro",
		"Stop (search running)": "Arrêter (recherche en cours)",
		"Stop (merge running)": "Arrêter (fusion en cours)",
		"Nothing to search": "Rien à chercher",
		"Search subtitles ({n})": "Chercher les sous-titres ({n})",
		"No video validated": "Aucune vidéo validée",
		"Merge {n} validated video": "Fusionner {n} vidéo validée",
		"Merge {n} validated videos": "Fusionner {n} vidéos validées",
		"{n}/{total} video validated": "{n}/{total} validée",
		"{n}/{total} videos validated": "{n}/{total} validées",
		"Subtitle not found (reload the file).": "Sous-titre introuvable (rechargez le fichier).",
		"Track {n} not found in the source.": "Piste {n} introuvable dans la source.",
		"{size} GB": "{size} Go",
		"The file is used by another application: unable to replace it.": "Le fichier est utilisé par une autre application : impossible de le remplacer.",
		"The output file must differ from the source file.": "Le fichier de sortie doit être différent du fichier source.",
		"Not enough disk space: about {needed} is needed, {free} left.": "Espace disque insuffisant : il faut environ {needed}, il reste {free}.",
		"{program} failed (code {code})": "{program} a échoué (code {code})",
		"Program not found: {path}": "Binaire introuvable : {path}",
		"Operation cancelled": "Opération annulée",
		"Videos": "Vidéos",
		"Downloads": "Téléchargements",
		"Desktop": "Bureau",
		"Home folder": "Dossier personnel",
		"Drive ({letter}:)": "Disque ({letter}:)",
		"System (/)": "Système (/)",
		"{n} subtitle ready": "{n} sous-titre prêt",
		"{n} subtitles ready": "{n} sous-titres prêts",
		"No usable file": "Aucun fichier exploitable",
		"No results": "Aucun résultat",
		"Searching {n} sites…": "Recherche sur {n} sites…",
		"Analyzing the movie’s audio…": "Analyse de l’audio du film…",
		"{source}: {error}": "{source} : {error}",
		"Downloading {n} subtitles…": "Téléchargement de {n} sous-titres…",
		"almost empty file": "fichier presque vide",
		"Measuring the sync of each file…": "Mesure de la synchro de chaque fichier…",
		"Empty or unreadable audio track.": "Piste audio vide ou illisible.",
		"Reading the audio track…": "Lecture de la piste audio…",
		"Analyzing the audio track…": "Analyse de la piste audio…",
		"Finding the best alignment…": "Recherche du meilleur alignement…",
		"Folder not found": "Dossier introuvable",
		"Subtitle track not found.": "Piste de sous-titres introuvable.",
		"These subtitles are images (PGS / VobSub): they can’t be converted to .srt.": "Ces sous-titres sont des images (PGS / VobSub) : ils ne peuvent pas être convertis en .srt.",
		"No readable subtitle in {file}": "Aucun sous-titre lisible dans {file}",
		"Invalid ZIP archive": "Archive ZIP invalide",
		"Movies and TV shows, all languages": "Films et séries, toutes langues",
		"TV shows": "Séries",
		"Movies": "Films",
		"Movies and TV shows, machine translations": "Films et séries, traductions automatiques",
		"Movies and TV shows, French and English": "Films et séries, français et anglais",
		"Movies, French": "Films, français",
		"Exact video file (fingerprint)": "Fichier vidéo exact (empreinte)",
		"download refused ({status})": "téléchargement refusé ({status})",
		"episode missing from the archive": "épisode absent de l’archive",
		"archive without an .srt file": "archive sans fichier .srt",
		"login refused": "connexion refusée",
		"timed out": "délai dépassé",
		"unexpected response": "réponse inattendue",
		"download link not found": "lien de téléchargement introuvable",
		"All files": "Tous les fichiers",
		"Add subtitles": "Ajouter des sous-titres",
		"Save the merged file": "Enregistrer le fichier fusionné",
		"Choose videos": "Choisir des vidéos",
		"Extract the subtitles": "Extraire les sous-titres",
		"Unsupported format: .{ext} (SRT or VTT only)": "Format non pris en charge : .{ext} (SRT ou VTT uniquement)",
		"Subtitle not found": "Sous-titre introuvable",
		"Back": "Retour",
		"Unknown language: {lang}": "Langue inconnue : {lang}",
		"No video given.": "Aucune vidéo indiquée.",
		"{option} works with a single video.": "{option} ne fonctionne qu’avec une seule vidéo.",
		"{a} and {b} can’t be used together.": "{a} et {b} ne peuvent pas être utilisés ensemble.",
		"{option} expects a number between 0 and 100.": "{option} attend un nombre entre 0 et 100.",
		"File not found: {path}": "Fichier introuvable : {path}",
		"Not a supported video: {path}": "Vidéo non prise en charge : {path}",
		"The file already exists: {path}": "Le fichier existe déjà : {path}",
		"No subtitle in sync enough: {languages}": "Aucun sous-titre assez bien synchronisé : {languages}",
		"{language}: {provider}, {pct} of lines on speech": "{language} : {provider}, {pct} des répliques sur la voix",
		"{language}: {file}, {pct} of lines on speech": "{language} : {file}, {pct} des répliques sur la voix",
		"Would write: {path}": "Écrirait : {path}",
		"Written: {path}": "Écrit : {path}"
	}
};
var current = "en";
var listeners = /* @__PURE__ */ new Set();
/** OS / browser language ("fr-FR", "en-US"…) and the setting → the UI language. */
function resolveLocale(pref, systemLocale) {
	if (pref === "en" || pref === "fr") return pref;
	return systemLocale?.toLowerCase().startsWith("fr") ? "fr" : "en";
}
var getLocale = () => current;
function setLocale(l) {
	if (l === current) return;
	current = l;
	for (const fn of listeners) fn(l);
}
/** BCP 47 tag for Intl / toLocaleString. */
var intlLocale = () => current === "fr" ? "fr-FR" : "en-US";
function fill(s, vars) {
	if (!vars) return s;
	return s.replace(/\{(\w+)\}/g, (m, k) => {
		const v = vars[k];
		if (v === void 0) return m;
		return typeof v === "number" ? v.toLocaleString(intlLocale()) : v;
	});
}
/** Translates an English UI string. */
function t(text, vars) {
	return fill(DICTS[current]?.[text] ?? text, vars);
}
/**
* Count-dependent string; `{n}` is the count. French uses the singular for 0 and 1,
* English only for 1.
*/
function tn(n, one, many, vars) {
	return t((current === "fr" ? Math.abs(n) < 2 : n === 1) ? one : many, {
		n,
		...vars
	});
}
// src/cli/electron.ts
function userData() {
	if (process.env.SRTMERGER_DATA) return process.env.SRTMERGER_DATA;
	if (process.platform === "win32") return (0, node_path.join)(process.env.APPDATA ?? (0, node_path.join)((0, node_os.homedir)(), "AppData", "Roaming"), "SRT Merger");
	if (process.platform === "darwin") return (0, node_path.join)((0, node_os.homedir)(), "Library", "Application Support", "SRT Merger");
	return (0, node_path.join)(process.env.XDG_CONFIG_HOME ?? (0, node_path.join)((0, node_os.homedir)(), ".config"), "SRT Merger");
}
var app = {
	isPackaged: false,
	getPath: (name) => name === "userData" ? userData() : (0, node_os.homedir)(),
	getLocale: () => Intl.DateTimeFormat().resolvedOptions().locale
};
// src/main/files.ts
var VIDEO_EXT = [
	"mkv",
	"mp4",
	"m4v",
	"mov",
	"avi",
	"webm",
	"ts",
	"m2ts",
	"wmv",
	"flv"
];
var SUB_EXT = ["srt", "vtt"];
var HIDDEN = /* @__PURE__ */ new Set([
	"$recycle.bin",
	"system volume information",
	"recovery",
	"config.msi",
	"windowsapps",
	"node_modules",
	"appdata"
]);
var collator = () => new Intl.Collator(getLocale(), {
	numeric: true,
	sensitivity: "base"
});
/** Folders, videos and subtitles of one directory (dirs first, natural order). */
async function listDir(dir) {
	const items = await (0, node_fs_promises.readdir)(dir, { withFileTypes: true });
	const out = [];
	await Promise.all(items.map(async (d) => {
		const name = d.name;
		if (name.startsWith(".") || name.startsWith("$") || HIDDEN.has(name.toLowerCase())) return;
		const path = (0, node_path.join)(dir, name);
		let isDir = d.isDirectory();
		let isFile = d.isFile();
		if (d.isSymbolicLink()) {
			if (process.platform === "win32") return;
			try {
				const s = await (0, node_fs_promises.stat)(path);
				isDir = s.isDirectory();
				isFile = s.isFile();
			} catch {
				return;
			}
		}
		if (isDir) {
			out.push({
				name,
				path,
				kind: "dir"
			});
			return;
		}
		if (!isFile) return;
		const ext = name.slice(name.lastIndexOf(".") + 1).toLowerCase();
		const kind = VIDEO_EXT.includes(ext) ? "video" : SUB_EXT.includes(ext) ? "subtitle" : null;
		if (!kind) return;
		let size;
		try {
			size = (await (0, node_fs_promises.stat)(path)).size;
		} catch {}
		out.push({
			name,
			path,
			kind,
			size
		});
	}));
	out.sort((a, b) => a.kind === "dir" !== (b.kind === "dir") ? a.kind === "dir" ? -1 : 1 : collator().compare(a.name, b.name));
	return out;
}
// src/main/proc.ts
var exe = (name) => process.platform === "win32" ? `${name}.exe` : name;
var cached = null;
/** Paths of the bundled ffmpeg/ffprobe (resources/bin when packaged, npm packages in dev). */
function binaries() {
	if (cached) return cached;
	if (app.isPackaged) {
		const dir = (0, node_path.join)(process.resourcesPath, "bin");
		cached = {
			ffmpeg: (0, node_path.join)(dir, exe("ffmpeg")),
			ffprobe: (0, node_path.join)(dir, exe("ffprobe"))
		};
	} else cached = {
		ffmpeg: require("ffmpeg-static"),
		ffprobe: require("ffprobe-static").path
	};
	for (const p of Object.values(cached)) if (!(0, node_fs.existsSync)(p)) throw new Error(t("Program not found: {path}", { path: p }));
	return cached;
}
var jobs = /* @__PURE__ */ new Map();
var cancelled = /* @__PURE__ */ new Set();
var CancelledError = class extends Error {
	constructor() {
		super(t("Operation cancelled"));
	}
};
function track(jobId, child) {
	if (cancelled.has(jobId)) child.kill("SIGKILL");
	let set = jobs.get(jobId);
	if (!set) jobs.set(jobId, set = /* @__PURE__ */ new Set());
	set.add(child);
	child.once("exit", () => set.delete(child));
}
function cancelJob(jobId) {
	cancelled.add(jobId);
	for (const c of jobs.get(jobId) ?? []) c.kill("SIGKILL");
}
var isCancelled = (jobId) => cancelled.has(jobId);
function endJob(jobId) {
	jobs.delete(jobId);
	cancelled.delete(jobId);
}
function spawnTool(bin, args, opts = {}) {
	return (0, node_child_process.spawn)(binaries()[bin], args, {
		windowsHide: true,
		...opts
	});
}
/** Runs a tool to completion, collecting stdout; rejects with the stderr tail on failure. */
function run(bin, args, jobId) {
	return new Promise((resolve, reject) => {
		const child = spawnTool(bin, args);
		if (jobId) track(jobId, child);
		let out = "";
		let err = "";
		child.stdout.setEncoding("utf8").on("data", (d) => out += d);
		child.stderr.setEncoding("utf8").on("data", (d) => err = (err + d).slice(-8e3));
		child.on("error", reject);
		child.on("close", (code) => {
			if (jobId && isCancelled(jobId)) reject(new CancelledError());
			else if (code === 0) resolve(out);
			else reject(new Error(cleanError(err) || t("{program} failed (code {code})", {
				program: bin,
				code: String(code)
			})));
		});
	});
}
/** Keeps the meaningful last lines of an ffmpeg error log. */
function cleanError(stderr) {
	return stderr.split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith("frame=") && !l.startsWith("size=")).slice(-4).join("\n");
}
// src/main/probe.ts
var cache = /* @__PURE__ */ new Map();
var rate = (r) => {
	if (!r) return void 0;
	const [a, b] = r.split("/").map(Number);
	return b ? Math.round(a / b * 1e3) / 1e3 : void 0;
};
var num = (v) => v !== void 0 && v !== "" && Number.isFinite(Number(v)) ? Number(v) : void 0;
var tag = (tags, key) => {
	if (!tags) return void 0;
	const k = Object.keys(tags).find((t) => t.toLowerCase() === key);
	const v = k ? tags[k].trim() : "";
	return v && v !== "und" ? v : void 0;
};
async function probe(path) {
	const st = await (0, node_fs_promises.stat)(path);
	const hit = cache.get(path);
	if (hit && hit.mtime === st.mtimeMs) return hit.info;
	const json = JSON.parse(await run("ffprobe", [
		"-v",
		"error",
		"-print_format",
		"json",
		"-show_format",
		"-show_streams",
		"-show_chapters",
		path
	]));
	const counters = {};
	const pixFmts = {};
	const streams = (json.streams ?? []).map((s) => {
		const kind = [
			"video",
			"audio",
			"subtitle",
			"attachment"
		].includes(s.codec_type ?? "") ? s.codec_type : "data";
		const realKind = kind === "video" && s.disposition?.attached_pic ? "attachment" : kind;
		const typeIndex = counters[realKind] = (counters[realKind] ?? -1) + 1;
		if (s.pix_fmt) pixFmts[s.index] = s.pix_fmt;
		return {
			index: s.index,
			kind: realKind,
			typeIndex,
			codec: s.codec_name ?? "unknown",
			codecLong: s.codec_long_name,
			language: tag(s.tags, "language"),
			title: tag(s.tags, "title"),
			isDefault: !!s.disposition?.default,
			isForced: !!s.disposition?.forced,
			channels: s.channels,
			channelLayout: s.channel_layout,
			sampleRate: s.sample_rate ? Number(s.sample_rate) : void 0,
			width: s.width,
			height: s.height,
			fps: realKind === "video" ? rate(s.avg_frame_rate) ?? rate(s.r_frame_rate) : void 0,
			bitRate: s.bit_rate ? Number(s.bit_rate) : void 0,
			startTime: num(s.start_time),
			fileName: tag(s.tags, "filename")
		};
	});
	const info = {
		path,
		fileName: (0, node_path.basename)(path),
		size: st.size,
		duration: Number(json.format?.duration ?? 0),
		formatName: json.format?.format_name ?? "",
		chapters: json.chapters?.length ?? 0,
		startTime: num(json.format?.start_time),
		streams,
		pixFmts
	};
	cache.set(path, {
		mtime: st.mtimeMs,
		info
	});
	return info;
}
// src/main/subtitles.ts
/** Decodes subtitle bytes: BOM-aware, UTF-8 if valid, otherwise Windows-1252. */
function decodeText(buf) {
	if (buf[0] === 239 && buf[1] === 187 && buf[2] === 191) return {
		text: new TextDecoder("utf-8").decode(buf.subarray(3)),
		encoding: "UTF-8 (BOM)"
	};
	if (buf[0] === 255 && buf[1] === 254) return {
		text: new TextDecoder("utf-16le").decode(buf.subarray(2)),
		encoding: "UTF-16 LE"
	};
	if (buf[0] === 254 && buf[1] === 255) return {
		text: new TextDecoder("utf-16be").decode(buf.subarray(2)),
		encoding: "UTF-16 BE"
	};
	try {
		return {
			text: new TextDecoder("utf-8", { fatal: true }).decode(buf),
			encoding: "UTF-8"
		};
	} catch {
		return {
			text: new TextDecoder("windows-1252").decode(buf),
			encoding: "Windows-1252"
		};
	}
}
var TS = /(?:(\d{1,2}):)?(\d{1,2}):(\d{1,2})[,.](\d{1,3})/;
var ARROW = new RegExp(`${TS.source}\\s*-->\\s*${TS.source}`);
function toSeconds(h, m, s, ms) {
	return (h ? +h : 0) * 3600 + +m * 60 + +s + +ms.padEnd(3, "0") / 1e3;
}
/** Parses SRT or WebVTT text into sorted cues. Tolerant to sloppy files. */
function parseSubtitles(text) {
	const lines = text.replace(/\r\n?/g, "\n").split("\n");
	const cues = [];
	let i = 0;
	while (i < lines.length) {
		const m = ARROW.exec(lines[i]);
		if (!m) {
			i++;
			continue;
		}
		const start = toSeconds(m[1], m[2], m[3], m[4]);
		const end = toSeconds(m[5], m[6], m[7], m[8]);
		i++;
		const body = [];
		while (i < lines.length && lines[i].trim() !== "") {
			if (ARROW.test(lines[i])) break;
			body.push(lines[i]);
			i++;
		}
		if (body.length > 1 && /^\d+$/.test(body[body.length - 1].trim()) && i < lines.length && ARROW.test(lines[i])) body.pop();
		const cueText = body.join("\n").trim();
		if (cueText && end > start) cues.push({
			start,
			end,
			text: cueText
		});
	}
	cues.sort((a, b) => a.start - b.start || a.end - b.end);
	return cues;
}
var AD = /(https?:\/\/|\bwww\.|\w\.(com|org|net|link|ro|tv)\b|opensubtitles|\bosdb\b|addic7ed|\byify\b|\byts\b|subscene|podnapisi|\bsubdl\b|watch (online|free)|support us|become a vip|advertise your|subtitles? (by|downloaded|ripped)|sync(ed|hronized)? (and corrected )?by|corrected by|traduit par|sous-titres? (par|réalisés))/i;
/** Removes advertisement / credit cues added by subtitle websites. */
function stripAds(cues) {
	return cues.filter((c) => !(AD.test(c.text) && c.text.length < 160));
}
function fmt(t) {
	const ms = Math.max(0, Math.round(t * 1e3));
	const h = Math.floor(ms / 36e5);
	const m = Math.floor(ms % 36e5 / 6e4);
	const s = Math.floor(ms % 6e4 / 1e3);
	const r = ms % 1e3;
	const p = (n, w = 2) => String(n).padStart(w, "0");
	return `${p(h)}:${p(m)}:${p(s)},${p(r, 3)}`;
}
/** Serializes cues to SRT with the timing applied; cues pushed before 0 are clamped/dropped. */
function toSrt(cues, timing) {
	const out = [];
	let n = 1;
	for (const c of cues) {
		const start = c.start * timing.scale + timing.offset;
		const end = c.end * timing.scale + timing.offset;
		if (end <= .001) continue;
		out.push(`${n++}\n${fmt(Math.max(0, start))} --> ${fmt(end)}\n${c.text}\n`);
	}
	return out.join("\n");
}
var NAME_LANG = {
	fr: "fre",
	fre: "fre",
	fra: "fre",
	french: "fre",
	francais: "fre",
	français: "fre",
	vf: "fre",
	vff: "fre",
	vfq: "fre",
	vfi: "fre",
	vostfr: "fre",
	truefrench: "fre",
	en: "eng",
	eng: "eng",
	english: "eng",
	anglais: "eng",
	vo: "eng",
	es: "spa",
	spa: "spa",
	esp: "spa",
	spanish: "spa",
	espanol: "spa",
	español: "spa",
	lat: "spa",
	de: "ger",
	ger: "ger",
	deu: "ger",
	german: "ger",
	deutsch: "ger",
	it: "ita",
	ita: "ita",
	italian: "ita",
	italiano: "ita",
	pt: "por",
	por: "por",
	portuguese: "por",
	ptbr: "por",
	"pt-br": "por",
	nl: "dut",
	dut: "dut",
	nld: "dut",
	dutch: "dut",
	ja: "jpn",
	jpn: "jpn",
	jp: "jpn",
	japanese: "jpn",
	ru: "rus",
	rus: "rus",
	russian: "rus",
	ar: "ara",
	ara: "ara",
	arabic: "ara",
	zh: "chi",
	chi: "chi",
	zho: "chi",
	chinese: "chi",
	chs: "chi",
	cht: "chi",
	ko: "kor",
	kor: "kor",
	korean: "kor",
	pl: "pol",
	pol: "pol",
	polish: "pol",
	tr: "tur",
	tur: "tur",
	turkish: "tur",
	sv: "swe",
	swe: "swe",
	swedish: "swe",
	da: "dan",
	dan: "dan",
	danish: "dan",
	no: "nor",
	nor: "nor",
	norwegian: "nor",
	fi: "fin",
	fin: "fin",
	finnish: "fin",
	el: "gre",
	gre: "gre",
	ell: "gre",
	greek: "gre",
	he: "heb",
	heb: "heb",
	hebrew: "heb",
	hi: "hin",
	hin: "hin",
	hindi: "hin",
	cs: "cze",
	cze: "cze",
	ces: "cze",
	czech: "cze",
	hu: "hun",
	hun: "hun",
	hungarian: "hun",
	ro: "rum",
	rum: "rum",
	ron: "rum",
	romanian: "rum",
	uk: "ukr",
	ukr: "ukr",
	ukrainian: "ukr"
};
var STOPWORDS = {
	fre: [
		"je",
		"tu",
		"il",
		"est",
		"pas",
		"les",
		"des",
		"une",
		"que",
		"qui",
		"vous",
		"nous",
		"et",
		"le",
		"la",
		"ça",
		"mais",
		"pour",
		"dans",
		"oui",
		"non",
		"suis",
		"c'est",
		"avec"
	],
	eng: [
		"the",
		"you",
		"i",
		"is",
		"and",
		"to",
		"it",
		"what",
		"that",
		"this",
		"are",
		"don't",
		"i'm",
		"of",
		"we",
		"yes",
		"no",
		"have",
		"was",
		"with",
		"for",
		"my"
	],
	spa: [
		"el",
		"que",
		"no",
		"de",
		"es",
		"la",
		"y",
		"en",
		"lo",
		"qué",
		"un",
		"por",
		"me",
		"se",
		"los",
		"está",
		"pero",
		"sí",
		"una",
		"eso",
		"para",
		"muy"
	],
	ger: [
		"ich",
		"du",
		"das",
		"ist",
		"nicht",
		"die",
		"der",
		"und",
		"sie",
		"es",
		"wir",
		"was",
		"ein",
		"mit",
		"zu",
		"ja",
		"nein",
		"den",
		"mir",
		"auf",
		"wie"
	],
	ita: [
		"che",
		"non",
		"di",
		"il",
		"è",
		"e",
		"la",
		"un",
		"per",
		"mi",
		"sono",
		"ho",
		"ma",
		"cosa",
		"lo",
		"una",
		"questo",
		"sì",
		"bene",
		"ti",
		"con"
	],
	por: [
		"que",
		"não",
		"de",
		"o",
		"é",
		"a",
		"e",
		"um",
		"eu",
		"você",
		"para",
		"se",
		"com",
		"uma",
		"os",
		"isso",
		"está",
		"mas",
		"sim",
		"do",
		"ele"
	],
	dut: [
		"ik",
		"je",
		"het",
		"is",
		"niet",
		"de",
		"een",
		"dat",
		"van",
		"en",
		"wat",
		"we",
		"zijn",
		"hij",
		"op",
		"maar",
		"ja",
		"nee",
		"met",
		"voor"
	]
};
function guessFromFileName(fileName) {
	const tokens = fileName.replace(/\.(srt|vtt|sub|ass|ssa)$/i, "").toLowerCase().split(/[\s._\-()[\]{}+,]+/).filter(Boolean);
	let language;
	const first = tokens.length === 1 ? 0 : Math.max(1, tokens.length - 2);
	for (let i = tokens.length - 1; i >= first && !language; i--) language = NAME_LANG[tokens[i]];
	const forced = tokens.some((t) => [
		"forced",
		"force",
		"forces",
		"forcé",
		"forcés"
	].includes(t));
	const sdh = tokens.some((t) => [
		"sdh",
		"cc",
		"hi",
		"hoh",
		"malentendants",
		"sme"
	].includes(t));
	return {
		language,
		forced,
		sdh
	};
}
function guessFromContent(cues) {
	const counts = {};
	const sets = Object.fromEntries(Object.entries(STOPWORDS).map(([k, v]) => [k, new Set(v)]));
	let total = 0;
	const sample = cues.length > 400 ? cues.filter((_, i) => i % Math.ceil(cues.length / 400) === 0) : cues;
	for (const c of sample) {
		const words = c.text.replace(/<[^>]+>|\{[^}]+\}/g, " ").toLowerCase().split(/[^\p{L}']+/u);
		for (const w of words) {
			if (!w) continue;
			total++;
			for (const lang in sets) if (sets[lang].has(w)) counts[lang] = (counts[lang] ?? 0) + 1;
		}
	}
	const ranked = Object.entries(counts).sort((a, b) => b[1] - a[1]);
	if (!ranked.length || total < 20) return void 0;
	const [best, n] = ranked[0];
	const second = ranked[1]?.[1] ?? 0;
	return n / total > .08 && n > second * 1.3 ? best : void 0;
}
// src/main/mergeCore.ts
/**
* Where to put an external subtitle's time 0 in the output, in seconds.
*
* Cue times are measured from the first sample of the reference audio track
* (the one auto-sync decodes, see referenceAudio in the renderer). ffmpeg moves
* the source so that its earliest timestamp (fileStart) becomes 0, so that
* audio sample lands at `audio.startTime - fileStart` in the output. Without
* this, a file whose tracks start at different times (encoder priming, e.g.
* AC-3 at -6 ms) would get its subtitles a few milliseconds off.
*/
function subtitleOffset(req, streams, fileStart = 0) {
	const audio = streams.filter((s) => s.kind === "audio");
	const keptAudio = req.tracks.flatMap((t) => t.source === "embedded" ? [t] : []).filter((t) => audio.some((a) => a.index === t.streamIndex));
	const refIndex = (keptAudio.find((t) => t.isDefault) ?? keptAudio[0])?.streamIndex;
	const start = (audio.find((a) => a.index === refIndex) ?? audio[0] ?? streams.find((s) => s.kind === "video"))?.startTime;
	if (start === void 0 || !Number.isFinite(start) || !Number.isFinite(fileStart)) return 0;
	const offset = Math.max(0, start - fileStart);
	return offset < 5e-4 ? 0 : offset;
}
/**
* ffmpeg arguments for a merge. Pure (no Electron, no I/O) so tests can run it.
*
* Every stream is copied as-is (`-c copy`): no decoding, no re-encoding, no
* filters, so video and audio packets end up bit-identical in the output.
*
* @param subFiles external subtitle id -> path of its prepared .srt file
*/
function buildMergeArgs(req, streams, subFiles, outputPath, fileStart = 0) {
	const offset = subtitleOffset(req, streams, fileStart);
	const inputs = ["-i", req.videoPath];
	const externalInput = /* @__PURE__ */ new Map();
	for (const track of req.tracks) {
		if (track.source !== "external" || externalInput.has(track.subtitleId)) continue;
		const file = subFiles.get(track.subtitleId);
		if (!file) throw new Error(t("Subtitle not found (reload the file)."));
		externalInput.set(track.subtitleId, externalInput.size + 1);
		if (offset) inputs.push("-itsoffset", offset.toFixed(6));
		inputs.push("-sub_charenc", "UTF-8", "-i", file);
	}
	const maps = [];
	const meta = [];
	req.tracks.forEach((track, o) => {
		if (track.source === "embedded") {
			const s = streams.find((x) => x.index === track.streamIndex);
			if (!s) throw new Error(t("Track {n} not found in the source.", { n: track.streamIndex }));
			maps.push("-map", `0:${track.streamIndex}`);
			if (s.kind === "video") return;
		} else maps.push("-map", `${externalInput.get(track.subtitleId)}:0`);
		const sdh = track.source === "external" && track.isHearingImpaired;
		const disp = [
			track.isDefault && "default",
			track.isForced && "forced",
			sdh && "hearing_impaired"
		].filter(Boolean).join("+") || "0";
		meta.push(`-disposition:${o}`, disp);
		if (track.language !== void 0) meta.push(`-metadata:s:${o}`, `language=${track.language || "und"}`);
		if (track.title !== void 0) meta.push(`-metadata:s:${o}`, `title=${track.title}`);
	});
	if (req.keepAttachments && streams.some((s) => s.kind === "attachment")) maps.push("-map", "0:t?");
	return [
		"-hide_banner",
		"-nostdin",
		"-y",
		"-loglevel",
		"error",
		...inputs,
		...maps,
		"-map_metadata",
		"0",
		"-map_chapters",
		req.keepChapters ? "0" : "-1",
		"-c",
		"copy",
		...meta,
		"-max_interleave_delta",
		"0",
		"-write_crc32",
		"0",
		"-progress",
		"pipe:1",
		"-nostats",
		"-f",
		"matroska",
		outputPath
	];
}
// src/shared/descriptions.ts
var BRACKETS = /\[[^\]]*\]|\([^)]*\)/g;
var SPEAKER = /^(\s*(?:<[^>]+>)*\s*-?\s*)[A-ZÀ-ÖØ-Ý][A-ZÀ-ÖØ-Ý0-9 .'’-]{0,30}\s?:\s*/;
var EMPTY_TAGS = /<(\w+)[^>]*>\s*<\/\1>/g;
/** Text of a cue without its descriptions, or null when nothing spoken remains. */
function withoutDescriptions(text) {
	let lines = text.replace(BRACKETS, "").split("\n").map((l) => l.replace(SPEAKER, "$1").replace(EMPTY_TAGS, "").replace(/[ \t]{2,}/g, " ").trim()).filter((l) => /[\p{L}\p{N}]/u.test(l.replace(/<[^>]+>/g, "")));
	if (lines.length === 0) return null;
	if (lines.length === 1) lines = [lines[0].replace(/^(\s*(?:<[^>]+>)*)-\s*/, "$1")];
	return lines.join("\n");
}
/** Cues without descriptions (cues that were only a description are dropped). */
function stripDescriptions(cues) {
	const out = [];
	for (const c of cues) {
		const text = withoutDescriptions(c.text);
		if (text !== null) out.push(text === c.text ? c : {
			...c,
			text
		});
	}
	return out;
}
// src/main/disk.ts
/** Free space on the volume of `path` (walks up until an existing folder is found). */
async function diskSpace(path) {
	let p = path;
	for (let i = 0; i < 64; i++) try {
		const s = await (0, node_fs_promises.statfs)(p);
		return { free: Number(s.bavail) * Number(s.bsize) };
	} catch (e) {
		const parent = (0, node_path.dirname)(p);
		if (parent === p) throw e;
		p = parent;
	}
	throw new Error(t("Folder not found"));
}
/** Room a merge needs: about the size of the source (stream copy), plus a margin. */
var neededForMerge = (sourceSize) => Math.ceil(sourceSize * 1.02) + 67108864;
// src/main/merge.ts
var gb = (n) => t("{size} GB", { size: (n / 1024 ** 3).toLocaleString(intlLocale(), { maximumFractionDigits: 1 }) });
/**
* Windows refuses to replace/delete a file for a moment while another handle
* (the player's preview stream, an antivirus scan…) is still closing on it.
*/
async function retryBusy(op) {
	for (let i = 0;; i++) try {
		return await op();
	} catch (e) {
		const code = e.code;
		if (i >= 20 || code !== "EBUSY" && code !== "EPERM" && code !== "EACCES") {
			if (code === "EBUSY" || code === "EPERM" || code === "EACCES") throw new Error(t("The file is used by another application: unable to replace it."));
			throw e;
		}
		await new Promise((r) => setTimeout(r, 250));
	}
}
async function merge(req, getSubtitle, emit) {
	if ((0, node_path.resolve)(req.outputPath).toLowerCase() === (0, node_path.resolve)(req.videoPath).toLowerCase() && !req.replaceSource) throw new Error(t("The output file must differ from the source file."));
	const info = await probe(req.videoPath);
	const space = await diskSpace(req.outputPath).catch(() => null);
	const needed = neededForMerge(info.size);
	if (space && space.free < needed) throw new Error(t("Not enough disk space: about {needed} is needed, {free} left.", {
		needed: gb(needed),
		free: gb(space.free)
	}));
	const emitP = (ratio, stage) => emit({
		jobId: req.jobId,
		kind: "merge",
		ratio,
		stage
	});
	emitP(-1, t("Preparing…"));
	const tmp = await (0, node_fs_promises.mkdtemp)((0, node_path.join)((0, node_os.tmpdir)(), "srtmerger-"));
	const partPath = `${req.outputPath}.part`;
	try {
		const subFiles = /* @__PURE__ */ new Map();
		for (const track of req.tracks) {
			if (track.source !== "external" || subFiles.has(track.subtitleId)) continue;
			const sub = getSubtitle(track.subtitleId);
			if (!sub) throw new Error(t("Subtitle not found (reload the file)."));
			const file = (0, node_path.join)(tmp, `sub${subFiles.size}.srt`);
			await (0, node_fs_promises.writeFile)(file, toSrt(track.stripDescriptions ? stripDescriptions(sub.cues) : sub.cues, track.timing), "utf8");
			subFiles.set(track.subtitleId, file);
		}
		const args = buildMergeArgs(req, info.streams, subFiles, partPath, info.startTime);
		await new Promise((res, rej) => {
			const child = spawnTool("ffmpeg", args);
			track(req.jobId, child);
			let err = "";
			let buf = "";
			child.stderr.setEncoding("utf8").on("data", (d) => err = (err + d).slice(-8e3));
			child.stdout.setEncoding("utf8").on("data", (d) => {
				buf += d;
				const lines = buf.split("\n");
				buf = lines.pop() ?? "";
				for (const l of lines) {
					const m = /^out_time_us=(\d+)/.exec(l);
					if (m && info.duration > 0) emitP(Math.min(.99, Number(m[1]) / 1e6 / info.duration), t("Merging…"));
				}
			});
			child.on("error", rej);
			child.on("close", (code) => {
				if (isCancelled(req.jobId)) rej(new CancelledError());
				else if (code === 0) res();
				else rej(new Error(cleanError(err) || t("{program} failed (code {code})", {
					program: "ffmpeg",
					code: String(code)
				})));
			});
		});
		if (req.replaceSource) {
			const old = `${req.videoPath}.srtmerger-old`;
			await retryBusy(() => (0, node_fs_promises.rename)(req.videoPath, old));
			try {
				await retryBusy(() => (0, node_fs_promises.rename)(partPath, req.outputPath));
			} catch (e) {
				await (0, node_fs_promises.rename)(old, req.videoPath).catch(() => {});
				throw e;
			}
			await (0, node_fs_promises.rm)(old, { force: true }).catch(() => {});
		} else await retryBusy(() => (0, node_fs_promises.rename)(partPath, req.outputPath));
		emitP(1, t("Done"));
		return {
			outputPath: req.outputPath,
			size: (await (0, node_fs_promises.stat)(req.outputPath)).size,
			replacedSource: req.replaceSource || void 0
		};
	} catch (e) {
		await (0, node_fs_promises.unlink)(partPath).catch(() => {});
		throw e;
	} finally {
		await (0, node_fs_promises.rm)(tmp, {
			recursive: true,
			force: true
		}).catch(() => {});
	}
}
// src/shared/types.ts
var IDENTITY_TIMING = {
	offset: 0,
	scale: 1
};
var DEFAULT_NAME_TEMPLATE = "{name}.merged";
// src/main/settings.ts
var file$1 = () => (0, node_path.join)(app.getPath("userData"), "settings.json");
function read() {
	try {
		return (0, node_fs.existsSync)(file$1()) ? JSON.parse((0, node_fs.readFileSync)(file$1(), "utf8")) : {};
	} catch {
		return {};
	}
}
var strings = (v) => Array.isArray(v) ? v.filter((x) => typeof x === "string") : [];
function getSettings() {
	const s = read();
	const languages = strings(s.languages);
	return {
		uiLanguage: s.uiLanguage === "en" || s.uiLanguage === "fr" ? s.uiLanguage : "system",
		languages: languages.length ? languages : app.getLocale().toLowerCase().startsWith("fr") ? ["fre", "eng"] : ["eng"],
		replaceSource: s.replaceSource === true,
		nameTemplate: typeof s.nameTemplate === "string" && s.nameTemplate.trim() ? s.nameTemplate : DEFAULT_NAME_TEMPLATE,
		audioLanguages: strings(s.audioLanguages),
		subtitleLanguages: strings(s.subtitleLanguages)
	};
}
// src/main/subsearchCore.ts
/** ISO 639-2/B (MKV) → ISO 639-1-style codes used by most subtitle sites. */
var OS_LANG = {
	fre: "fr",
	eng: "en",
	spa: "es",
	ger: "de",
	ita: "it",
	por: "pt-pt",
	dut: "nl",
	jpn: "ja",
	rus: "ru",
	ara: "ar",
	chi: "zh-cn",
	kor: "ko",
	pol: "pl",
	tur: "tr",
	swe: "sv",
	dan: "da",
	nor: "no",
	fin: "fi",
	gre: "el",
	heb: "he",
	hin: "hi",
	cze: "cs",
	hun: "hu",
	rum: "ro",
	ukr: "uk"
};
var FROM_OS = Object.fromEntries(Object.entries(OS_LANG).map(([k, v]) => [v, k]));
FROM_OS["pt-br"] = "por";
FROM_OS["zh-tw"] = "chi";
var QUALITY = /^(2160p|1080p|720p|576p|480p|4k|uhd|hdr|hdr10|dv|bluray|blu-ray|bdrip|brrip|bdremux|remux|web|webdl|web-dl|webrip|hdtv|dvdrip|dvd|hdrip|x264|x265|h264|h265|hevc|avc|aac|ac3|dts|ddp|dd5|atmos|10bit|multi|vff|vfi|vostfr|truefrench|french|proper|repack|extended|unrated|imax)$/i;
/** "The.Office.S02E05.1080p.WEB-DL.mkv" → { query: "the office", season: 2, episode: 5 } */
function parseVideoName(fileName) {
	const base = fileName.replace(/\.[a-z0-9]{2,4}$/i, "");
	const tokens = base.split(/[\s._()[\]{}]+/).filter(Boolean);
	const title = [];
	let year;
	let season;
	let episode;
	for (const t of tokens) {
		const se = /^s(\d{1,2})e(\d{1,3})/i.exec(t) ?? /^(\d{1,2})x(\d{2,3})$/i.exec(t);
		if (se) {
			season = Number(se[1]);
			episode = Number(se[2]);
			break;
		}
		if (/^(19|20)\d{2}$/.test(t) && title.length > 0) {
			year = Number(t);
			break;
		}
		if (QUALITY.test(t) || /-/.test(t) && QUALITY.test(t.split("-")[0])) break;
		title.push(t);
	}
	return {
		query: title.join(" ").toLowerCase().trim() || base.toLowerCase(),
		year,
		season,
		episode
	};
}
var tokenize = (s) => new Set(s.toLowerCase().replace(/web[-. ]?dl/g, "webdl").replace(/blu[-. ]?ray/g, "bluray").split(/[^a-z0-9]+/).filter(Boolean));
var SOURCES = {
	bluray: "bluray",
	bdrip: "bluray",
	brrip: "bluray",
	bdremux: "bluray",
	remux: "bluray",
	webdl: "web",
	webrip: "web",
	web: "web",
	amzn: "web",
	nf: "web",
	dsnp: "web",
	hdtv: "tv",
	dvdrip: "dvd",
	dvd: "dvd"
};
var RES = [
	"2160p",
	"1080p",
	"720p",
	"576p",
	"480p"
];
var releaseGroup = (name) => {
	return /-([a-z0-9]+)(?:\.[a-z0-9]{2,4})?$/i.exec(name.trim())?.[1].toLowerCase();
};
/**
* Estimated probability (0..100) that a subtitle is already in sync with the
* video, before any processing. A hash match means it was made for this exact file.
*/
function matchScore(r, videoFileName, videoFps) {
	if (r.hashMatch) return 97;
	const v = tokenize(videoFileName);
	const s = tokenize(`${r.release} ${r.fileName ?? ""}`);
	let score = 35;
	const vg = releaseGroup(videoFileName.replace(/\.[a-z0-9]{2,4}$/i, ""));
	const sg = releaseGroup(r.release) ?? releaseGroup((r.fileName ?? "").replace(/\.[a-z0-9]{2,4}$/i, ""));
	if (vg && (vg === sg || s.has(vg))) score += 30;
	const src = (set) => [...set].map((t) => SOURCES[t]).find(Boolean);
	const vs = src(v);
	const ss = src(s);
	if (vs && ss) score += vs === ss ? 12 : -8;
	const vr = RES.find((x) => v.has(x));
	const sr = RES.find((x) => s.has(x));
	if (vr && sr && vr === sr) score += 5;
	if (videoFps && r.fps) score += Math.abs(videoFps - r.fps) < .02 ? 10 : -15;
	if (r.aiTranslated) score -= 15;
	if (r.trusted) score += 3;
	return Math.max(5, Math.min(92, Math.round(score)));
}
/** OpenSubtitles "moviehash": file size + 64-bit sum of the first and last 64 KiB. */
function movieHash(size, head, tail) {
	const MASK = (1n << 64n) - 1n;
	let h = BigInt(size);
	for (const buf of [head, tail]) {
		const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
		for (let i = 0; i + 8 <= buf.byteLength; i += 8) h = h + dv.getBigUint64(i, true) & MASK;
	}
	return h.toString(16).padStart(16, "0");
}
// src/main/moviehash.ts
/** OpenSubtitles "moviehash" of a video file (null when too small). */
async function fileHash(path) {
	const { size } = await (0, node_fs_promises.stat)(path);
	if (size < 131072) return null;
	const fh = await (0, node_fs_promises.open)(path, "r");
	try {
		const head = /* @__PURE__ */ new Uint8Array(65536);
		const tail = /* @__PURE__ */ new Uint8Array(65536);
		await fh.read(head, 0, 65536, 0);
		await fh.read(tail, 0, 65536, size - 65536);
		return movieHash(size, head, tail);
	} finally {
		await fh.close();
	}
}
// src/main/unzip.ts
function unzip(buf) {
	const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
	let eocd = -1;
	for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) if (dv.getUint32(i, true) === 0x6054b50) {
		eocd = i;
		break;
	}
	if (eocd < 0) throw new Error(t("Invalid ZIP archive"));
	const count = dv.getUint16(eocd + 10, true);
	let p = dv.getUint32(eocd + 16, true);
	const out = [];
	for (let n = 0; n < count; n++) {
		if (dv.getUint32(p, true) !== 33639248) break;
		const method = dv.getUint16(p + 10, true);
		const compSize = dv.getUint32(p + 20, true);
		const nameLen = dv.getUint16(p + 28, true);
		const extraLen = dv.getUint16(p + 30, true);
		const commentLen = dv.getUint16(p + 32, true);
		const local = dv.getUint32(p + 42, true);
		const name = new TextDecoder().decode(buf.subarray(p + 46, p + 46 + nameLen));
		p += 46 + nameLen + extraLen + commentLen;
		if (name.endsWith("/")) continue;
		const lName = dv.getUint16(local + 26, true);
		const lExtra = dv.getUint16(local + 28, true);
		const start = local + 30 + lName + lExtra;
		const raw = buf.subarray(start, start + compSize);
		if (method === 0) out.push({
			name,
			data: raw
		});
		else if (method === 8) out.push({
			name,
			data: new Uint8Array((0, node_zlib.inflateRawSync)(raw))
		});
	}
	return out;
}
// src/main/providers.ts
var BROWSER_UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36";
async function get(url, headers = {}, ms = 15e3) {
	const ctrl = new AbortController();
	const t = setTimeout(() => ctrl.abort(), ms);
	try {
		return await fetch(url, {
			headers,
			signal: ctrl.signal
		});
	} finally {
		clearTimeout(t);
	}
}
async function bytesOf(url, headers = {}) {
	const res = await get(url, headers, 3e4);
	if (!res.ok) throw new Error(t("download refused ({status})", { status: String(res.status) }));
	return new Uint8Array(await res.arrayBuffer());
}
/** Matches "S04E01", "s4e1", "4x01" for one episode. */
function episodeRe(season, episode) {
	return new RegExp(`(^|[^0-9])(s0*${season}[ ._-]*e0*${episode}|0*${season}x0*${episode})([^0-9]|$)`, "i");
}
/** Raw download → .srt bytes (handles .gz and .zip; in a season pack, picks the episode). */
function extractSrt(bytes, ep) {
	if (bytes[0] === 31 && bytes[1] === 139) return new Uint8Array((0, node_zlib.gunzipSync)(bytes));
	if (bytes[0] === 80 && bytes[1] === 75) {
		let srts = unzip(bytes).filter((e) => /\.(srt|vtt)$/i.test(e.name));
		if (ep && srts.length > 1) {
			const match = srts.filter((e) => ep.test(e.name));
			if (!match.length) throw new Error(t("episode missing from the archive"));
			srts = match;
		}
		if (!srts.length) throw new Error(t("archive without an .srt file"));
		return srts.sort((a, b) => b.data.length - a.data.length)[0].data;
	}
	return bytes;
}
var EN_NAME = {
	fre: "French",
	eng: "English",
	spa: "Spanish",
	ger: "German",
	ita: "Italian",
	por: "Portuguese",
	dut: "Dutch",
	jpn: "Japanese",
	rus: "Russian",
	ara: "Arabic",
	chi: "Chinese",
	kor: "Korean",
	pol: "Polish",
	tur: "Turkish",
	swe: "Swedish",
	dan: "Danish",
	nor: "Norwegian",
	fin: "Finnish",
	gre: "Greek",
	heb: "Hebrew",
	hin: "Hindi",
	cze: "Czech",
	hun: "Hungarian",
	rum: "Romanian",
	ukr: "Ukrainian"
};
var FROM_EN = Object.fromEntries(Object.entries(EN_NAME).map(([k, v]) => [v.toLowerCase(), k]));
FROM_EN["brazilian portuguese"] = "por";
FROM_EN["portuguese (brazilian)"] = "por";
FROM_EN["french (canada)"] = "fre";
FROM_EN["spanish (latin america)"] = "spa";
FROM_EN["spanish (spain)"] = "spa";
FROM_EN["farsi/persian"] = "per";
var OS_ORG_LANG = {
	pob: "por",
	zht: "chi",
	zhe: "chi",
	ell: "gre",
	scc: "srp"
};
async function openSubtitlesOrg(ctx) {
	const headers = {
		"X-User-Agent": "TemporaryUserAgent",
		"User-Agent": "TemporaryUserAgent"
	};
	const q = encodeURIComponent(ctx.query.toLowerCase());
	const paths = [];
	for (const lang of ctx.languages) {
		if (ctx.hash) paths.push(`/moviebytesize-${ctx.size}/moviehash-${ctx.hash}/sublanguageid-${lang}`);
		if (ctx.season !== void 0 && ctx.episode !== void 0) paths.push(`/episode-${ctx.episode}/query-${q}/season-${ctx.season}/sublanguageid-${lang}`);
		else paths.push(`/query-${q}/sublanguageid-${lang}`);
	}
	const lists = await Promise.all(paths.map(async (p) => {
		const res = await get(`https://rest.opensubtitles.org/search${p}`, headers);
		if (!res.ok) throw new Error(`erreur ${res.status}`);
		return await res.json();
	}));
	const out = /* @__PURE__ */ new Map();
	for (const r of lists.flat()) {
		if (r.SubFormat !== "srt" && r.SubFormat !== "vtt") continue;
		const language = OS_ORG_LANG[r.SubLanguageID] ?? r.SubLanguageID;
		const prev = out.get(r.IDSubtitleFile);
		if (prev) {
			prev.hashMatch ||= r.MatchedBy === "moviehash";
			continue;
		}
		out.set(r.IDSubtitleFile, {
			provider: "OpenSubtitles",
			key: r.IDSubtitleFile,
			language,
			release: r.MovieReleaseName || r.SubFileName.replace(/\.srt$/i, ""),
			downloads: Number(r.SubDownloadsCnt) || 0,
			hearingImpaired: r.SubHearingImpaired === "1",
			hashMatch: r.MatchedBy === "moviehash",
			fps: Number(r.MovieFPS) || void 0,
			aiTranslated: r.SubAutoTranslation === "1",
			trusted: r.SubFromTrusted === "1",
			imdbId: Number(r.IDMovieImdb) || void 0,
			download: async () => extractSrt(await bytesOf(r.SubDownloadLink, headers))
		});
	}
	return [...out.values()];
}
async function addic7ed(ctx) {
	if (ctx.season === void 0 || ctx.episode === void 0) return [];
	const base = "https://api.gestdown.info";
	const sres = await get(`${base}/shows/search/${encodeURIComponent(ctx.query)}`);
	if (sres.status === 404) return [];
	if (!sres.ok) throw new Error(`erreur ${sres.status}`);
	const show = (await sres.json()).shows?.[0];
	if (!show) return [];
	const out = [];
	await Promise.all(ctx.languages.map(async (lang) => {
		const name = EN_NAME[lang];
		if (!name) return;
		const res = await get(`${base}/subtitles/get/${show.id}/${ctx.season}/${ctx.episode}/${name.toLowerCase()}`);
		if (!res.ok) return;
		const body = await res.json();
		for (const s of body.matchingSubtitles ?? []) {
			if (!s.completed) continue;
			out.push({
				provider: "Addic7ed",
				key: s.subtitleId,
				language: lang,
				release: `${show.name} S${String(ctx.season).padStart(2, "0")}E${String(ctx.episode).padStart(2, "0")} ${s.version}${s.qualities?.length ? ` ${s.qualities.join("/")}` : ""}`,
				downloads: s.downloadCount,
				hearingImpaired: s.hearingImpaired,
				hashMatch: false,
				download: async () => extractSrt(await bytesOf(base + s.downloadUri))
			});
		}
	}));
	return out;
}
async function yify(ctx, imdbId) {
	if (!imdbId || ctx.season !== void 0) return [];
	const site = "https://yifysubtitles.ch";
	const res = await get(`${site}/movie-imdb/tt${String(imdbId).padStart(7, "0")}`, { "User-Agent": BROWSER_UA });
	if (res.status === 404) return [];
	if (!res.ok) throw new Error(`erreur ${res.status}`);
	const html = await res.text();
	const out = [];
	const wanted = new Set(ctx.languages);
	for (const m of html.matchAll(/<tr data-id="(\d+)">([\s\S]*?)<\/tr>/g)) {
		const row = m[2];
		const langName = /class="sub-lang">([^<]+)</.exec(row)?.[1]?.trim().toLowerCase();
		const link = /href="(\/subtitles\/[^"]+)"><span class="text-muted">subtitle<\/span>\s*([^<]*)</.exec(row);
		const rating = Number(/class="label[^"]*">(-?\d+)</.exec(row)?.[1] ?? 0);
		const language = langName ? FROM_EN[langName] : void 0;
		if (!language || !wanted.has(language) || !link) continue;
		const subPage = site + link[1];
		out.push({
			provider: "YIFY",
			key: m[1],
			language,
			release: link[2].trim() || "YIFY",
			downloads: Math.max(0, rating) * 100,
			hearingImpaired: /hearing|sdh/i.test(row),
			hashMatch: false,
			download: async () => extractSrt(await bytesOf(`${site}${link[1].replace("/subtitles/", "/subtitle/")}.zip`, {
				"User-Agent": BROWSER_UA,
				Referer: subPage
			}))
		});
	}
	return out;
}
var ORDINAL = [
	"",
	"First",
	"Second",
	"Third",
	"Fourth",
	"Fifth",
	"Sixth",
	"Seventh",
	"Eighth",
	"Ninth",
	"Tenth",
	"Eleventh",
	"Twelfth",
	"Thirteenth",
	"Fourteenth",
	"Fifteenth",
	"Sixteenth",
	"Seventeenth",
	"Eighteenth",
	"Nineteenth",
	"Twentieth"
];
var norm = (t) => t.toLowerCase().replace(/&amp;/g, "&").replace(/[^a-z0-9]+/g, " ").trim();
var SUBF2M_LANG = { por: "brazillian-portuguese" };
async function subf2m(ctx) {
	const site = "https://subf2m.co";
	const headers = { "User-Agent": BROWSER_UA };
	const res = await get(`${site}/subtitles/searchbytitle?query=${encodeURIComponent(ctx.query)}`, headers);
	if (!res.ok) throw new Error(`erreur ${res.status}`);
	const titles = [...(await res.text()).matchAll(/<div class="title">\s*<a href="\/subtitles\/([^"]+)">([^<]+)<\/a>/g)].map((m) => {
		const full = m[2].trim();
		const year = Number(/\((\d{4})\)\s*$/.exec(full)?.[1]) || void 0;
		return {
			slug: m[1],
			name: norm(full.replace(/\(\d{4}\)\s*$/, "")),
			year
		};
	});
	const q = norm(ctx.query);
	const tv = ctx.season !== void 0 && ctx.episode !== void 0;
	const pick = tv ? titles.find((t) => t.name.startsWith(q) && t.name.includes(`${ORDINAL[ctx.season]?.toLowerCase()} season`)) : titles.find((t) => t.name === q && (!ctx.year || !t.year || Math.abs(t.year - ctx.year) <= 1)) ?? titles.find((t) => t.name === q);
	if (!pick) return [];
	const ep = tv ? episodeRe(ctx.season, ctx.episode) : void 0;
	const out = [];
	await Promise.all(ctx.languages.map(async (lang) => {
		const slug = SUBF2M_LANG[lang] ?? EN_NAME[lang]?.toLowerCase().replace(/ /g, "-");
		if (!slug) return;
		const r = await get(`${site}/subtitles/${pick.slug}/${slug}`, headers);
		if (!r.ok) return;
		const page = await r.text();
		for (const chunk of page.split("<li class='item").slice(1)) {
			const link = /href='(\/subtitles\/[^']+\/\d+)'/.exec(chunk)?.[1];
			const releases = [...(/<ul class='scrolllist'>([\s\S]*?)<\/ul>/.exec(chunk)?.[1] ?? "").matchAll(/<li>([^<]+)<\/li>/g)].map((m) => m[1].trim());
			if (!link || !releases.length) continue;
			if (ep && !releases.some((x) => ep.test(x))) continue;
			const rate = /class='rate (\w+)'/.exec(chunk)?.[1];
			const comment = /<p>([\s\S]*?)<\/p>/.exec(chunk)?.[1] ?? "";
			const release = (ep ? releases.find((x) => ep.test(x)) : releases[0]) ?? releases[0];
			out.push({
				provider: "Subf2m",
				key: link.split("/").pop(),
				language: lang,
				release,
				downloads: rate === "good" ? 300 : rate === "bad" ? 0 : 50,
				hearingImpaired: /\b(hi|sdh|hearing)\b/i.test(comment) || /\.(hi|sdh)\b/i.test(release),
				hashMatch: false,
				download: async () => extractSrt(await bytesOf(`${site}${link}/download`, {
					...headers,
					Referer: site + link
				}), ep)
			});
		}
	}));
	return out;
}
async function subtitlecat(ctx) {
	const site = "https://www.subtitlecat.com";
	const headers = { "User-Agent": BROWSER_UA };
	const tv = ctx.season !== void 0 && ctx.episode !== void 0;
	const ep = tv ? episodeRe(ctx.season, ctx.episode) : void 0;
	const res = await get(`${site}/index.php?search=${encodeURIComponent(tv ? `${ctx.query} S${String(ctx.season).padStart(2, "0")}E${String(ctx.episode).padStart(2, "0")}` : ctx.query)}`, headers);
	if (!res.ok) throw new Error(`erreur ${res.status}`);
	const html = await res.text();
	const q = norm(ctx.query).split(" ");
	const pages = [...html.matchAll(/<a href="(subs\/\d+\/[^"]+\.html)">([^<]+)<\/a>\s*(?:\(translated from ([A-Za-z ]+)\))?/g)].map((m) => ({
		path: m[1],
		name: m[2].trim(),
		original: m[3]?.trim().toLowerCase()
	})).filter((p) => {
		const n = norm(p.name);
		return q.every((w) => n.includes(w)) && (!ep || ep.test(p.name)) && (!ctx.year || tv || !/(19|20)\d\d/.test(p.name) || p.name.includes(String(ctx.year)));
	}).slice(0, 4);
	const out = [];
	await Promise.all(pages.map(async (p) => {
		const r = await get(`${site}/${p.path}`, headers);
		if (!r.ok) return;
		const page = await r.text();
		const original = p.original ? FROM_EN[p.original] : void 0;
		for (const lang of ctx.languages) {
			const code = OS_LANG[lang]?.split("-")[0];
			if (!code) continue;
			const href = new RegExp(`id="download_${code}"[^>]*href="([^"]+\\.srt)"`).exec(page)?.[1];
			if (!href) continue;
			out.push({
				provider: "Subtitlecat",
				key: `${p.path.split("/")[1]}-${code}`,
				language: lang,
				release: p.name,
				downloads: 0,
				hashMatch: false,
				aiTranslated: original !== void 0 && original !== lang,
				download: () => bytesOf(new URL(href, site).toString(), {
					...headers,
					Referer: `${site}/${p.path}`
				})
			});
		}
	}));
	return out;
}
var FROM_FLAG = Object.fromEntries(Object.entries({
	fre: ["fr"],
	eng: ["en"],
	spa: ["es"],
	ger: ["de"],
	ita: ["it"],
	por: ["pt", "br"],
	dut: ["nl"],
	rus: ["ru"],
	ara: ["ar"],
	pol: ["pl"],
	tur: ["tr"],
	gre: ["gr"],
	hun: ["hu"],
	ukr: ["ua"],
	rum: ["ro"],
	cze: ["cz"],
	jpn: ["jp"],
	chi: ["cn"],
	kor: ["kr"],
	swe: ["se"],
	dan: ["dk"],
	fin: ["fi"],
	nor: ["no"],
	heb: ["il"]
}).flatMap(([k, v]) => v.map((f) => [f, k])));
var decodeHtml = (t) => t.replace(/&amp;/g, "&").replace(/&quot;/g, "\"").replace(/&#0?39;|&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&nbsp;/g, " ").replace(/&times;/g, "x");
var textOf = (html) => decodeHtml(html.replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
/** "Title (2010)" → normalized title + year. */
function splitYear(label) {
	const m = /^(.*?)\s*\((\d{4})(?:\s*-\s*\d{4})?\)\s*$/.exec(label.trim());
	return m ? {
		name: norm(m[1]),
		year: Number(m[2])
	} : { name: norm(label) };
}
/** Picks the best title from a search result list (exact name, then year, then prefix). */
function pickTitle(items, ctx) {
	const q = norm(ctx.query);
	const exact = items.filter((t) => t.name === q);
	if (ctx.year) {
		const dated = exact.find((t) => t.year && Math.abs(t.year - ctx.year) <= 1);
		if (dated) return dated;
	}
	return exact[0] ?? items.find((t) => t.name.startsWith(q + " ") && ctx.season !== void 0);
}
async function post(url, form, headers) {
	const ctrl = new AbortController();
	const t = setTimeout(() => ctrl.abort(), 15e3);
	try {
		return await fetch(url, {
			method: "POST",
			headers: {
				...headers,
				"Content-Type": "application/x-www-form-urlencoded"
			},
			body: new URLSearchParams(form).toString(),
			signal: ctrl.signal
		});
	} finally {
		clearTimeout(t);
	}
}
async function moviesubtitles(ctx) {
	if (ctx.season !== void 0) return [];
	const site = "https://www.moviesubtitles.org";
	const headers = { "User-Agent": BROWSER_UA };
	const res = await post(`${site}/search.php`, { q: ctx.query }, headers);
	if (!res.ok) throw new Error(`erreur ${res.status}`);
	const movie = pickTitle([...(await res.text()).matchAll(/<a href="\/movie-(\d+)\.html">([^<]+)<\/a>/g)].map((m) => ({
		id: m[1],
		...splitYear(decodeHtml(m[2]))
	})), ctx);
	if (!movie) return [];
	const page = await (await get(`${site}/movie-${movie.id}.html`, headers)).text();
	const wanted = new Set(ctx.languages);
	const out = [];
	for (const chunk of page.split("<a href=\"/subtitle-").slice(1)) {
		const id = /^(\d+)\.html/.exec(chunk)?.[1];
		const lang = FROM_FLAG[/flags\/([a-z]{2})\.gif/.exec(chunk)?.[1] ?? ""];
		if (!id || !lang || !wanted.has(lang)) continue;
		const block = chunk.slice(0, chunk.indexOf("</a>"));
		const release = textOf(/title="release"[^>]*>([\s\S]*?)<\/td>/.exec(block)?.[1] ?? "") || textOf(/<b>([\s\S]*?)<\/b>/.exec(block)?.[1] ?? "");
		const subPage = `${site}/subtitle-${id}.html`;
		out.push({
			provider: "Moviesubtitles",
			key: id,
			language: lang,
			release: release || movie.name,
			downloads: Number(/title="downloaded">(\d+)</.exec(block)?.[1] ?? 0),
			hearingImpaired: /\b(hi|sdh|hearing)\b/i.test(release),
			hashMatch: false,
			download: async () => extractSrt(await bytesOf(`${site}/download-${id}.html`, {
				...headers,
				Referer: subPage
			}))
		});
	}
	return out;
}
async function tvsubtitles(ctx) {
	if (ctx.season === void 0 || ctx.episode === void 0) return [];
	const site = "https://www.tvsubtitles.net";
	const headers = { "User-Agent": BROWSER_UA };
	const res = await post(`${site}/search2.php`, { qs: ctx.query }, headers);
	if (!res.ok) throw new Error(`erreur ${res.status}`);
	const show = pickTitle([...(await res.text()).matchAll(/<a href="\/tvshow-(\d+)\.html">([^<]+)/g)].map((m) => ({
		id: m[1],
		...splitYear(decodeHtml(m[2]))
	})), ctx);
	if (!show) return [];
	const season = await (await get(`${site}/tvshow-${show.id}-${ctx.season}.html`, headers)).text();
	const tag = `${ctx.season}x${String(ctx.episode).padStart(2, "0")}`;
	const row = season.split("<tr").find((r) => r.includes(`<td>${tag}</td>`));
	if (!row) return [];
	const label = `${show.name} ${tag}`;
	const wanted = new Set(ctx.languages);
	const out = [];
	const add = (id, lang, release) => {
		out.push({
			provider: "TVsubtitles",
			key: id,
			language: lang,
			release,
			downloads: 0,
			hearingImpaired: /\b(hi|sdh|hearing)\b/i.test(release),
			hashMatch: false,
			download: async () => {
				const path = [...(await (await get(`${site}/download-${id}.html`, {
					...headers,
					Referer: `${site}/subtitle-${id}.html`
				})).text()).matchAll(/var s(\d+)\s*=\s*'([^']*)'/g)].sort((a, b) => Number(a[1]) - Number(b[1])).map((m) => m[2]).join("");
				if (!path) throw new Error(t("download link not found"));
				return extractSrt(await bytesOf(`${site}/${encodeURI(path)}`, headers), episodeRe(ctx.season, ctx.episode));
			}
		});
	};
	await Promise.all([...row.matchAll(/<a href="\/?((?:subtitle-\d+|episode-\d+-[a-z]{2}))\.html"><img src="images\/flags\/([a-z]{2})\.gif"/g)].map(async (m) => {
		const lang = FROM_FLAG[m[2]];
		if (!lang || !wanted.has(lang)) return;
		if (m[1].startsWith("subtitle-")) return add(m[1].slice(9), lang, label);
		const list = await (await get(`${site}/${m[1]}.html`, headers)).text();
		for (const s of list.matchAll(/<a href="\/subtitle-(\d+)\.html">[\s\S]*?<h5[^>]*>([\s\S]*?)<\/h5>/g)) add(s[1], lang, textOf(s[2]) || label);
	}));
	return out;
}
var ST_LANG = {
	fre: /(^|[^a-z])(vf|fr|fre|french|vff|vfq)([^a-z]|$)/i,
	eng: /(^|[^a-z])(vo|en|eng|english)([^a-z]|$)/i
};
/** In a zip that holds both VF and VO files, takes the file for `lang`. */
function pickLangSrt(bytes, lang) {
	if (bytes[0] !== 80 || bytes[1] !== 75) return extractSrt(bytes);
	const srts = unzip(bytes).filter((e) => /\.(srt|vtt)$/i.test(e.name) && !/(^|\/)__MACOSX\/|(^|\/)\._/.test(e.name));
	if (!srts.length) throw new Error(t("archive without an .srt file"));
	const re = ST_LANG[lang];
	const other = ST_LANG[lang === "fre" ? "eng" : "fre"];
	const base = (n) => n.split("/").pop().replace(/\.(srt|vtt)$/i, "");
	const hit = srts.filter((e) => re.test(base(e.name)) && !other.test(base(e.name)));
	const pool = hit.length ? hit : srts.filter((e) => !other.test(base(e.name)));
	return (pool.length ? pool : srts).sort((a, b) => b.data.length - a.data.length)[0].data;
}
async function sousTitresEu(ctx) {
	const langs = ctx.languages.filter((l) => l === "fre" || l === "eng");
	if (!langs.length) return [];
	const site = "https://www.sous-titres.eu";
	const headers = { "User-Agent": BROWSER_UA };
	const tv = ctx.season !== void 0 && ctx.episode !== void 0;
	const res = await get(`${site}/search.html?q=${encodeURIComponent(ctx.query)}`, headers);
	if (!res.ok) throw new Error(`erreur ${res.status}`);
	const kind = tv ? "series" : "films";
	const title = pickTitle([...(await res.text()).matchAll(/<a href="(films|series)\/([^"]+)\.html"[^>]*>([^<]+)<\/a>/g)].filter((m) => m[1] === kind).map((m) => ({
		slug: m[2],
		...splitYear(decodeHtml(m[3]))
	})), ctx);
	if (!title) return [];
	const pageUrl = `${site}/${kind}/${title.slug}.html`;
	const page = await (await get(pageUrl, headers)).text();
	const ep = tv ? episodeRe(ctx.season, ctx.episode) : void 0;
	const out = [];
	for (const m of page.matchAll(/href="download\/([a-z0-9]+)\/([^"]+\.zip)"/gi)) {
		const file = decodeURIComponent(m[2]);
		if (ep && !ep.test(file)) continue;
		const name = file.replace(/\.zip$/i, "");
		const both = /(^|[^a-z])(enfr|vovf)([^a-z]|$)/i.test(name);
		const has = (l) => both || ST_LANG[l].test(name) || l === "fre" && !ST_LANG.eng.test(name);
		for (const lang of langs) {
			if (!has(lang)) continue;
			out.push({
				provider: "Sous-Titres.eu",
				key: `${m[1]}-${lang}`,
				language: lang,
				release: name,
				downloads: 0,
				hearingImpaired: false,
				hashMatch: false,
				download: async () => pickLangSrt(await bytesOf(`${site}/${kind}/download/${m[1]}/${m[2]}`, {
					...headers,
					Referer: pageUrl
				}), lang)
			});
		}
	}
	return out;
}
async function subsynchro(ctx) {
	if (ctx.season !== void 0 || !ctx.languages.includes("fre")) return [];
	const site = "https://www.subsynchro.com";
	const headers = { "User-Agent": BROWSER_UA };
	const res = await get(`${site}/include/ajax/subMarin.php?title=${encodeURIComponent(ctx.query)}`, headers);
	if (!res.ok) throw new Error(`erreur ${res.status}`);
	const body = JSON.parse((await res.text()).trim());
	const q = norm(ctx.query);
	return (body.data ?? []).filter((d) => (norm(d.titre) === q || norm(d.titre_original) === q) && (!ctx.year || !Number(d.date) || Math.abs(Number(d.date) - ctx.year) <= 1)).map((d) => ({
		provider: "SubSynchro",
		key: String(d.id_fichier),
		language: "fre",
		release: d.release || d.filename.replace(/\.srt$/i, ""),
		downloads: d.nb,
		hearingImpaired: /\b(hi|sdh|malentendant)/i.test(d.filename),
		hashMatch: false,
		download: async () => {
			const bytes = await bytesOf(d.telechargement, headers);
			if (bytes[0] === 80 && bytes[1] === 75) {
				const inner = unzip(bytes).find((e) => /\.zip$/i.test(e.name) && !/\.(srt|vtt)$/i.test(e.name));
				return extractSrt(!unzip(bytes).some((e) => /\.(srt|vtt)$/i.test(e.name)) && inner ? inner.data : bytes);
			}
			if (bytes[0] === 31 && bytes[1] === 139) return extractSrt(bytes);
			const page = new TextDecoder().decode(bytes);
			if (/-->/.test(page.slice(0, 400))) return bytes;
			const href = /href="(fichiers\/[^"]+\.srt)"/i.exec(page)?.[1] ?? /href="(include\/dl\/[^"]+\.zip)"/i.exec(page)?.[1];
			if (!href) throw new Error(t("download link not found"));
			return extractSrt(await bytesOf(`${site}/${encodeURI(href)}`, {
				...headers,
				Referer: d.telechargement
			}));
		}
	}));
}
var BSP_LANG = {
	fra: "fre",
	deu: "ger",
	nld: "dut",
	ces: "cze",
	ron: "rum",
	ell: "gre",
	zho: "chi",
	fas: "per",
	pob: "por"
};
async function bsplayer(ctx) {
	if (!ctx.hash) return [];
	const url = `http://s${1 + Math.floor(Math.random() * 8)}.api.bsplayer-subtitles.com/v1.php`;
	const call = async (action, args) => {
		const ctrl = new AbortController();
		const t = setTimeout(() => ctrl.abort(), 15e3);
		try {
			const res = await fetch(url, {
				method: "POST",
				headers: {
					"Content-Type": "text/xml; charset=utf-8",
					SOAPAction: `"http://api.bsplayer-subtitles.com/v1.php#${action}"`,
					"User-Agent": "BSPlayer/2.x (1106.12378)"
				},
				body: `<?xml version="1.0" encoding="UTF-8"?><SOAP-ENV:Envelope xmlns:SOAP-ENV="http://schemas.xmlsoap.org/soap/envelope/" xmlns:SOAP-ENC="http://schemas.xmlsoap.org/soap/encoding/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xmlns:xsd="http://www.w3.org/2001/XMLSchema" xmlns:ns1="http://api.bsplayer-subtitles.com/v1.php"><SOAP-ENV:Body SOAP-ENV:encodingStyle="http://schemas.xmlsoap.org/soap/encoding/"><ns1:${action}>${args}</ns1:${action}></SOAP-ENV:Body></SOAP-ENV:Envelope>`,
				signal: ctrl.signal
			});
			if (!res.ok) throw new Error(`erreur ${res.status}`);
			return await res.text();
		} finally {
			clearTimeout(t);
		}
	};
	const field = (xml, name) => decodeHtml(new RegExp(`<${name}[^>]*>([^<]*)</${name}>`).exec(xml)?.[1] ?? "");
	const login = await call("logIn", "<username></username><password></password><AppID>BSPlayer v2.72</AppID>");
	const handle = field(login, "data");
	if (field(login, "result") !== "200" || !handle) throw new Error(t("login refused"));
	try {
		const xml = await call("searchSubtitles", `<handle>${handle}</handle><movieHash>${ctx.hash}</movieHash><movieSize>${ctx.size}</movieSize><languageId>${ctx.languages.join(",")}</languageId><imdbId>*</imdbId>`);
		const wanted = new Set(ctx.languages);
		const out = [];
		for (const m of xml.matchAll(/<item[^>]*>([\s\S]*?)<\/item>/g)) {
			const it = m[1];
			const id = field(it, "subID");
			const link = field(it, "subDownloadLink");
			const raw = field(it, "subLang").toLowerCase();
			const lang = BSP_LANG[raw] ?? raw;
			const format = field(it, "subFormat").toLowerCase();
			if (!id || id === "0" || !link || !wanted.has(lang) || format && format !== "srt") continue;
			const name = field(it, "subName").replace(/\.(srt|sub)$/i, "");
			out.push({
				provider: "BSPlayer",
				key: id,
				language: lang,
				release: name || field(it, "movieName"),
				downloads: Math.max(0, Number(field(it, "subRating")) || 0) * 50,
				hearingImpaired: /\b(hi|sdh)\b/i.test(name),
				hashMatch: true,
				imdbId: Number(field(it, "movieIMBDID").replace(/\D/g, "")) || void 0,
				download: async () => extractSrt(await bytesOf(link, { "User-Agent": "BSPlayer/2.x (1106.12378)" }))
			});
		}
		return out;
	} finally {
		call("logOut", `<handle>${handle}</handle>`).catch(() => {});
	}
}
/** Queries every source in parallel; a failing source never blocks the others. */
async function searchAll(ctx) {
	const wrap = async (name, fn) => {
		try {
			return {
				name,
				candidates: await fn()
			};
		} catch (e) {
			return {
				name,
				candidates: [],
				error: e instanceof Error ? e.name === "AbortError" ? t("timed out") : e.message : String(e)
			};
		}
	};
	const osOrg = wrap("OpenSubtitles", () => openSubtitlesOrg(ctx));
	const yifyRun = osOrg.then((r) => {
		const ids = r.candidates.map((c) => c.imdbId).filter((x) => !!x);
		const best = ids.sort((a, b) => ids.filter((x) => x === b).length - ids.filter((x) => x === a).length)[0];
		return wrap("YIFY", () => yify(ctx, best));
	});
	return Promise.all([
		osOrg,
		wrap("Addic7ed", () => addic7ed(ctx)),
		wrap("Subf2m", () => subf2m(ctx)),
		yifyRun,
		wrap("Subtitlecat", () => subtitlecat(ctx)),
		wrap("Moviesubtitles", () => moviesubtitles(ctx)),
		wrap("TVsubtitles", () => tvsubtitles(ctx)),
		wrap("Sous-Titres.eu", () => sousTitresEu(ctx)),
		wrap("SubSynchro", () => subsynchro(ctx)),
		wrap("BSPlayer", () => bsplayer(ctx))
	]);
}
// src/main/subtitleStore.ts
/** Subtitles loaded in this session, by id (referenced by sync / merge requests). */
var store = /* @__PURE__ */ new Map();
var getSubtitle = (id) => store.get(id);
/** Parses subtitle bytes into a registered SubtitleFile. */
function registerSubtitle(bytes, fileName, path, language) {
	const { text, encoding } = decodeText(bytes);
	const cues = stripAds(parseSubtitles(text));
	if (cues.length === 0) throw new Error(t("No readable subtitle in {file}", { file: fileName }));
	const byName = guessFromFileName(fileName);
	const sub = {
		id: (0, node_crypto.randomUUID)(),
		path,
		fileName,
		encoding,
		cues,
		guessedLanguage: language ?? byName.language ?? guessFromContent(cues),
		guessedForced: byName.forced,
		guessedSdh: byName.sdh
	};
	store.set(sub.id, sub);
	return sub;
}
async function loadSubtitleFile(path) {
	return registerSubtitle(await (0, node_fs_promises.readFile)(path), (0, node_path.basename)(path), path);
}
// src/main/searchCache.ts
var MAX_ENTRIES = 80;
var MAX_AGE = 12096e5;
var file = () => (0, node_path.join)(app.getPath("userData"), "subtitles", "search-cache.json");
var entries = null;
var saving = Promise.resolve();
async function load() {
	if (entries) return entries;
	try {
		entries = JSON.parse(await (0, node_fs_promises.readFile)(file(), "utf8"));
	} catch {
		entries = {};
	}
	return entries;
}
function persist() {
	const data = JSON.stringify(entries ?? {});
	saving = saving.then(async () => {
		try {
			await (0, node_fs_promises.mkdir)((0, node_path.join)(app.getPath("userData"), "subtitles"), { recursive: true });
			await (0, node_fs_promises.writeFile)(file(), data);
		} catch {}
	});
}
async function searchKey(videoPath, languages, query, audioStreamIndex) {
	const st = await (0, node_fs_promises.stat)(videoPath).catch(() => null);
	return JSON.stringify([
		videoPath,
		st?.size ?? 0,
		st?.mtimeMs ?? 0,
		[...languages].sort(),
		query.trim().toLowerCase(),
		audioStreamIndex
	]);
}
/** Cached result, with the downloaded files registered again (new ids if the app restarted). */
async function getCachedSearch(key) {
	const e = (await load())[key];
	if (!e || Date.now() - e.at > MAX_AGE) return null;
	const candidates = [];
	for (const c of e.candidates) {
		if (c.status !== "ready") {
			if (c.status === "error") candidates.push(c);
			continue;
		}
		const path = e.paths[c.id];
		if (c.subtitleId && getSubtitle(c.subtitleId)) {
			candidates.push(c);
			continue;
		}
		if (!path || !(0, node_fs.existsSync)(path)) continue;
		try {
			const sub = registerSubtitle(await (0, node_fs_promises.readFile)(path), `${c.release}.srt`, path, c.language);
			candidates.push({
				...c,
				subtitleId: sub.id,
				cueCount: sub.cues.length
			});
		} catch {}
	}
	if (!candidates.some((c) => c.status === "ready")) return null;
	return {
		query: e.query,
		stage: e.stage,
		errors: e.errors,
		candidates
	};
}
async function putCachedSearch(key, value) {
	const all = await load();
	delete all[key];
	all[key] = {
		...value,
		at: Date.now()
	};
	const keys = Object.keys(all);
	for (const k of keys.slice(0, Math.max(0, keys.length - MAX_ENTRIES))) delete all[k];
	persist();
}
// \0module-path:syncWorker
var _module_path_syncWorker_default = require("node:path").join(__dirname, "syncWorker.js");
// \0module-path:analyzeWorker
var _module_path_analyzeWorker_default = require("node:path").join(__dirname, "analyzeWorker.js");
// src/main/sync.ts
var SAMPLE_RATE = 8e3;
var FRAME_SAMPLES = Math.round(SAMPLE_RATE * require_syncCore.FRAME);
/**
* Decoders that can mix down to mono themselves, with the mix levels stored in the stream.
* They then skip the inverse transform of the other channels: about 20-25% faster on a 5.1
* track. Checked on a 2 h E-AC-3 5.1 film against the generic downmix: same offset found
* (within 1 ms) and same framerate fix for every subtitle file tried.
*/
var DECODER_DOWNMIX = /* @__PURE__ */ new Set(["ac3", "eac3"]);
/** Seconds decoded and thrown away before each segment. */
var PREROLL = 5;
/**
* Codecs decoded in parallel segments. Their frames last a whole number of milliseconds
* at 48 kHz (1536 samples = 32 ms), so the Matroska timestamps (1 ms) place every segment
* on the exact sample. Not AAC (42.67 ms frames: timestamps are rounded) nor DTS/TrueHD.
* Checked on a 2 h E-AC-3 film and an AC-3 file starting at 1.234 s: same frame count as
* one continuous decode, frames within 0.003 (log energy; the AC-3 decoder dithers with
* random noise), the same alignment found for every subtitle file. ~4x faster with 8.
*/
var PARALLEL_CODECS = /* @__PURE__ */ new Set(["ac3", "eac3"]);
/** Shorter tracks decode in a few seconds anyway. */
var PARALLEL_MIN_DURATION = 600;
function segmentsFor(duration, stream) {
	const start = stream?.startTime;
	const n = Math.min(8, (0, node_os.availableParallelism)() - 2);
	if (!stream?.codec || !PARALLEL_CODECS.has(stream.codec) || stream.sampleRate !== 48e3) return null;
	if (start === void 0 || !Number.isFinite(start) || !(duration >= PARALLEL_MIN_DURATION) || n < 2) return null;
	const len = Math.ceil(duration / n);
	return Array.from({ length: n }, (_, k) => ({
		from: start + k * len,
		to: k === n - 1 ? null : start + (k + 1) * len,
		first: k === 0
	}));
}
/**
* Decodes one audio stream to 8 kHz mono, band-passed to the voice range, and returns the
* log energy of every FRAME. AC-3/E-AC-3 tracks are decoded in parallel segments (their
* decoders use a single core); if a segment does not come out exactly as long as it should
* (timestamp gap, unusual file), the track is decoded again in one go.
*/
async function audioEnergy(req, duration, stream, onProgress) {
	const codec = stream?.codec;
	const segments = segmentsFor(duration, stream);
	if (segments) {
		const children = /* @__PURE__ */ new Set();
		const ratios = segments.map(() => 0);
		try {
			const parts = await Promise.all(segments.map((seg, k) => decodeEnergy(req, (seg.to ?? segments[0].from + duration) - seg.from, codec, seg, children, (r) => {
				ratios[k] = r;
				onProgress(ratios.reduce((a, b) => a + b, 0) / ratios.length);
			})));
			if (parts.every((p, k) => {
				const seg = segments[k];
				return seg.to === null ? p.length > 0 : p.length === Math.round((seg.to - seg.from) / .02);
			})) {
				const energy = new Float32Array(parts.reduce((a, p) => a + p.length, 0));
				let at = 0;
				for (const p of parts) {
					energy.set(p, at);
					at += p.length;
				}
				return energy;
			}
		} catch (e) {
			if (e instanceof CancelledError || isCancelled(req.jobId)) throw new CancelledError();
		} finally {
			for (const c of children) c.kill("SIGKILL");
		}
		onProgress(0);
	}
	return decodeEnergy(req, duration, codec, null, null, onProgress);
}
function decodeEnergy(req, duration, codec, seg, children, onProgress) {
	return new Promise((resolve, reject) => {
		const seek = seg && !seg.first ? ["-ss", (seg.from - PREROLL).toFixed(6)] : [];
		const trim = seg ? [`atrim=${[!seg.first && `start=${seg.from.toFixed(6)}`, seg.to !== null && `end=${seg.to.toFixed(6)}`].filter(Boolean).join(":")}`] : [];
		const child = spawnTool("ffmpeg", [
			"-hide_banner",
			"-nostdin",
			"-loglevel",
			"error",
			...codec && DECODER_DOWNMIX.has(codec) ? ["-downmix", "mono"] : [],
			...seek,
			...seg ? ["-copyts"] : [],
			"-i",
			req.videoPath,
			"-map",
			`0:${req.audioStreamIndex}`,
			"-vn",
			"-sn",
			"-dn",
			"-af",
			[
				`aformat=channel_layouts=mono`,
				`aresample=${SAMPLE_RATE}`,
				"highpass=f=250",
				"lowpass=f=3200",
				...trim
			].join(","),
			"-f",
			"s16le",
			"-progress",
			"pipe:2",
			"-nostats",
			"pipe:1"
		]);
		track(req.jobId, child);
		children?.add(child);
		child.once("exit", () => children?.delete(child));
		const expected = Math.ceil((duration || 3600) / require_syncCore.FRAME) + 16;
		let energy = new Float32Array(expected);
		let frames = 0;
		let acc = 0;
		let count = 0;
		let carry = null;
		child.stdout.on("data", (chunk) => {
			const buf = carry ? Buffer.concat([carry, chunk]) : chunk;
			const usable = buf.length & -2;
			carry = usable < buf.length ? buf.subarray(usable) : null;
			const samples = buf.byteOffset & 1 ? new Int16Array(buf.buffer.slice(buf.byteOffset, buf.byteOffset + usable)) : new Int16Array(buf.buffer, buf.byteOffset, usable >> 1);
			for (let i = 0; i < samples.length; i++) {
				const s = samples[i] / 32768;
				acc += s * s;
				if (++count === FRAME_SAMPLES) {
					if (frames === energy.length) {
						const bigger = new Float32Array(energy.length * 2);
						bigger.set(energy);
						energy = bigger;
					}
					energy[frames++] = Math.log10(acc / FRAME_SAMPLES + 1e-10);
					acc = 0;
					count = 0;
				}
			}
		});
		let err = "";
		child.stderr.setEncoding("utf8").on("data", (d) => {
			const m = /out_time_us=(\d+)/.exec(d);
			if (m && duration > 0) onProgress(Math.min(1, Number(m[1]) / 1e6 / duration));
			if (!d.includes("=")) err = (err + d).slice(-4e3);
		});
		child.on("error", reject);
		child.on("close", (code) => {
			if (isCancelled(req.jobId)) reject(new CancelledError());
			else if (code !== 0) reject(new Error(cleanError(err) || t("{program} failed (code {code})", {
				program: "ffmpeg",
				code: String(code)
			})));
			else if (frames < 100) reject(new Error(t("Empty or unreadable audio track.")));
			else resolve(energy.slice(0, frames));
		});
	});
}
/** Per-file/track cache: decoding a whole movie's audio takes a few seconds. */
var energyCache = /* @__PURE__ */ new Map();
var DISK_VERSION = 2;
var DISK_MAX_FILES = 60;
var diskDir = () => (0, node_path.join)(app.getPath("userData"), "audio-cache");
async function diskKey(videoPath, audioStreamIndex) {
	try {
		const st = await (0, node_fs_promises.stat)(videoPath);
		return (0, node_crypto.createHash)("sha1").update(`${DISK_VERSION}|${videoPath}|${st.size}|${st.mtimeMs}|${audioStreamIndex}`).digest("hex");
	} catch {
		return null;
	}
}
async function readDiskEnergy(key) {
	if (!key) return null;
	try {
		const b = await (0, node_fs_promises.readFile)((0, node_path.join)(diskDir(), `${key}.f32`));
		if (b.length < 400 || b.length % 4) return null;
		return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length));
	} catch {
		return null;
	}
}
async function writeDiskEnergy(key, energy) {
	if (!key) return;
	try {
		const dir = diskDir();
		await (0, node_fs_promises.mkdir)(dir, { recursive: true });
		await (0, node_fs_promises.writeFile)((0, node_path.join)(dir, `${key}.f32`), Buffer.from(energy.buffer, energy.byteOffset, energy.byteLength));
		const files = await Promise.all((await (0, node_fs_promises.readdir)(dir)).filter((f) => f.endsWith(".f32")).map(async (f) => ({
			f,
			t: (await (0, node_fs_promises.stat)((0, node_path.join)(dir, f))).mtimeMs
		})));
		files.sort((a, b) => b.t - a.t);
		await Promise.all(files.slice(DISK_MAX_FILES).map((x) => (0, node_fs_promises.rm)((0, node_path.join)(dir, x.f), { force: true })));
	} catch {}
}
var decodes = /* @__PURE__ */ new Map();
var decodeSeq = 0;
var energyKey = (videoPath, audioStreamIndex) => `${videoPath}|${audioStreamIndex}`;
function startDecode(videoPath, audioStreamIndex, duration) {
	const key = energyKey(videoPath, audioStreamIndex);
	const d = {
		videoPath,
		jobId: `audio-${++decodeSeq}`,
		ratio: 0,
		listeners: /* @__PURE__ */ new Set(),
		promise: null
	};
	const report = (r) => {
		d.ratio = r;
		for (const l of d.listeners) l(r);
	};
	d.promise = (async () => {
		const dk = await diskKey(videoPath, audioStreamIndex);
		const stored = await readDiskEnergy(dk);
		if (stored) {
			report(1);
			return stored;
		}
		if (isCancelled(d.jobId)) throw new CancelledError();
		const stream = (await probe(videoPath).catch(() => null))?.streams.find((s) => s.index === audioStreamIndex);
		const energy = await audioEnergy({
			jobId: d.jobId,
			videoPath,
			audioStreamIndex
		}, duration, stream, report);
		writeDiskEnergy(dk, energy);
		return energy;
	})().then((energy) => {
		if (energyCache.size > 8) energyCache.delete(energyCache.keys().next().value);
		energyCache.set(key, energy);
		return energy;
	}).finally(() => {
		if (decodes.get(key) === d) decodes.delete(key);
		endJob(d.jobId);
	});
	d.promise.catch(() => {});
	decodes.set(key, d);
	return d;
}
/** Waits for `p`, rejecting early if `jobId` gets cancelled (the work behind `p` is left running). */
function waitUnlessCancelled(p, jobId) {
	return new Promise((resolve, reject) => {
		const poll = setInterval(() => {
			if (isCancelled(jobId)) {
				clearInterval(poll);
				reject(new CancelledError());
			}
		}, 100);
		p.then((v) => {
			clearInterval(poll);
			resolve(v);
		}, (e) => {
			clearInterval(poll);
			reject(e);
		});
	});
}
async function cachedEnergy(req, duration, onProgress) {
	const key = energyKey(req.videoPath, req.audioStreamIndex);
	const hit = energyCache.get(key);
	if (hit) return hit;
	let d = decodes.get(key);
	if (!d || isCancelled(d.jobId)) d = startDecode(req.videoPath, req.audioStreamIndex, duration);
	onProgress(d.ratio);
	d.listeners.add(onProgress);
	try {
		return await waitUnlessCancelled(d.promise, req.jobId);
	} finally {
		d.listeners.delete(onProgress);
	}
}
async function autoSync(req, sub, emit) {
	const info = await probe(req.videoPath);
	const p = (ratio, stage) => emit({
		jobId: req.jobId,
		kind: "sync",
		ratio,
		stage
	});
	p(0, t("Analyzing the audio track…"));
	const energy = await cachedEnergy(req, info.duration, (r) => p(r * .85, t("Analyzing the audio track…")));
	p(.85, t("Finding the best alignment…"));
	const result = await new Promise((resolve, reject) => {
		const worker = new node_worker_threads.Worker(_module_path_syncWorker_default, { workerData: {
			energy,
			cues: sub.cues
		} });
		const poll = setInterval(() => {
			if (isCancelled(req.jobId)) {
				worker.terminate();
				reject(new CancelledError());
			}
		}, 100);
		worker.on("message", (m) => {
			if (m.type === "progress") p(.85 + .15 * (m.ratio ?? 0), t("Finding the best alignment…"));
			else if (m.type === "done") {
				clearInterval(poll);
				worker.terminate();
				resolve(m.result);
			}
		});
		worker.on("error", (e) => {
			clearInterval(poll);
			reject(e);
		});
	});
	p(1, t("Done"));
	return {
		timing: {
			offset: Math.round(result.offset * 1e3) / 1e3,
			scale: result.scale
		},
		confidence: Math.round(result.confidence * 100) / 100
	};
}
/**
* Scores many subtitle files against one audio track (used by the online search):
* decodes the audio once (cached) and keeps a worker alive for the alignments.
*/
async function createAnalyzer(req, onProgress) {
	const energy = await cachedEnergy(req, (await probe(req.videoPath)).duration, onProgress);
	const size = Math.max(1, Math.min(6, (0, node_os.availableParallelism)() - 2));
	const pool = Array.from({ length: size }, () => ({
		worker: new node_worker_threads.Worker(_module_path_analyzeWorker_default, { workerData: { energy } }),
		pending: /* @__PURE__ */ new Map()
	}));
	for (const w of pool) {
		w.worker.on("message", (m) => {
			const p = w.pending.get(m.id);
			if (!p) return;
			w.pending.delete(m.id);
			if (m.ok) p.resolve({
				timing: {
					offset: Math.round(m.timing.offset * 1e3) / 1e3,
					scale: m.timing.scale
				},
				before: m.before,
				after: m.after
			});
			else p.reject(new Error(m.error));
		});
		w.worker.on("error", (e) => {
			for (const p of w.pending.values()) p.reject(e);
			w.pending.clear();
		});
	}
	let n = 0;
	return {
		analyze: (cues) => new Promise((resolve, reject) => {
			const id = String(n++);
			const w = pool.reduce((a, b) => b.pending.size < a.pending.size ? b : a);
			w.pending.set(id, {
				resolve,
				reject
			});
			w.worker.postMessage({
				id,
				cues
			});
		}),
		close: () => {
			for (const w of pool) {
				for (const p of w.pending.values()) p.reject(new CancelledError());
				w.pending.clear();
				w.worker.terminate();
			}
		}
	};
}
// src/main/subsearch.ts
var PER_LANGUAGE = 30;
var MAX_TOTAL = 60;
var DOWNLOAD_CONCURRENCY = 6;
/** Final status line: how many files are usable. */
function finalStage(list) {
	const ok = list.filter((c) => c.status === "ready").length;
	if (ok) return tn(ok, "{n} subtitle ready", "{n} subtitles ready");
	return list.length ? t("No usable file") : t("No results");
}
/** Pre-download ranking: exact file first, then release similarity and popularity. */
function rank(c, fileName, fps) {
	if (c.hashMatch) return 1e3;
	return matchScore({
		release: c.release,
		fps: c.fps,
		hashMatch: false,
		aiTranslated: !!c.aiTranslated,
		trusted: !!c.trusted
	}, fileName, fps) + Math.log10((c.downloads ?? 0) + 1) * 4;
}
async function runSubSearch(req, emit) {
	const info = await probe(req.videoPath);
	const video = info.streams.find((s) => s.kind === "video");
	const parsed = parseVideoName(info.fileName);
	const query = (req.query ?? parsed.query).trim();
	const custom = req.query !== void 0;
	const cacheKey = await searchKey(req.videoPath, req.languages, query, req.audioStreamIndex);
	if (!req.refresh) {
		const hit = await getCachedSearch(cacheKey);
		if (hit) {
			const cached = {
				jobId: req.jobId,
				query,
				stage: finalStage(hit.candidates),
				done: true,
				candidates: hit.candidates,
				errors: hit.errors
			};
			emit(cached);
			return cached;
		}
	}
	const list = [];
	const errors = [];
	let stage = t("Searching {n} sites…", { n: 10 });
	let showAudio = false;
	let timer = null;
	const snapshot = (done = false) => ({
		jobId: req.jobId,
		query,
		stage,
		done,
		candidates: list.map((c) => ({ ...c })),
		errors: [...errors]
	});
	const update = () => {
		if (timer) return;
		timer = setTimeout(() => {
			timer = null;
			if (!isCancelled(req.jobId)) emit(snapshot());
		}, 120);
	};
	const set = (c, patch) => {
		Object.assign(c, patch);
		update();
	};
	let audioRatio = 0;
	const analyzerP = req.audioStreamIndex === null ? Promise.resolve(null) : createAnalyzer({
		jobId: req.jobId,
		videoPath: req.videoPath,
		audioStreamIndex: req.audioStreamIndex
	}, (r) => {
		audioRatio = r;
		if (showAudio) {
			stage = `${t("Analyzing the movie’s audio…")} ${t("{pct}%", { pct: Math.round(r * 100) })}`;
			update();
		}
	}).catch(() => null);
	try {
		const hash = custom ? null : await fileHash(req.videoPath).catch(() => null);
		update();
		const runs = await searchAll({
			fileName: info.fileName,
			query,
			year: custom ? void 0 : parsed.year,
			season: custom ? void 0 : parsed.season,
			episode: custom ? void 0 : parsed.episode,
			hash,
			size: info.size,
			languages: req.languages
		});
		for (const r of runs) if (r.error) errors.push(t("{source}: {error}", {
			source: r.name,
			error: r.error
		}));
		if (isCancelled(req.jobId)) throw new Error("cancelled");
		const scored = runs.flatMap((r) => r.candidates).map((c) => ({
			c,
			score: rank(c, info.fileName, video?.fps)
		})).sort((a, b) => b.score - a.score);
		const picked = [];
		for (const lang of req.languages) {
			const ofLang = scored.filter((x) => x.c.language === lang).map((x) => x.c);
			const chosen = ofLang.filter((c) => c.hashMatch).slice(0, PER_LANGUAGE);
			const queues = /* @__PURE__ */ new Map();
			for (const c of ofLang) if (!chosen.includes(c)) queues.set(c.provider, [...queues.get(c.provider) ?? [], c]);
			while (chosen.length < PER_LANGUAGE && [...queues.values()].some((q) => q.length)) for (const q of queues.values()) if (q.length && chosen.length < PER_LANGUAGE) chosen.push(q.shift());
			picked.push(...chosen);
		}
		picked.splice(MAX_TOTAL);
		for (const c of picked) list.push({
			id: `${c.provider}-${c.key}`,
			provider: c.provider,
			language: c.language,
			release: c.release,
			downloads: c.downloads,
			hearingImpaired: !!c.hearingImpaired,
			aiTranslated: !!c.aiTranslated,
			hashMatch: c.hashMatch,
			status: "queued"
		});
		stage = picked.length ? t("Downloading {n} subtitles…", { n: picked.length }) : t("No results");
		update();
		const dir = (0, node_path.join)(app.getPath("userData"), "subtitles");
		await (0, node_fs_promises.mkdir)(dir, { recursive: true });
		const stem = info.fileName.replace(/\.[^.]+$/, "").replace(/[^\w.-]+/g, "_").slice(0, 60);
		const seen = /* @__PURE__ */ new Set();
		const paths = {};
		const analyses = [];
		let next = 0;
		const worker = async () => {
			while (next < picked.length && !isCancelled(req.jobId)) {
				const i = next++;
				const rawC = picked[i];
				const cand = list.find((x) => x.id === `${rawC.provider}-${rawC.key}`);
				set(cand, { status: "downloading" });
				try {
					const bytes = await rawC.download();
					const fp = (0, node_crypto.createHash)("sha1").update(bytes).digest("hex");
					if (seen.has(fp)) {
						list.splice(list.indexOf(cand), 1);
						update();
						continue;
					}
					seen.add(fp);
					const path = (0, node_path.join)(dir, `${stem}.${rawC.language}.${rawC.provider.replace(/\W/g, "")}-${rawC.key.slice(0, 24)}.srt`);
					await (0, node_fs_promises.writeFile)(path, bytes);
					paths[cand.id] = path;
					const sub = registerSubtitle(bytes, `${rawC.release}.srt`, path, rawC.language);
					if (sub.cues.length < 10) throw new Error(t("almost empty file"));
					set(cand, {
						status: "analysing",
						subtitleId: sub.id,
						cueCount: sub.cues.length
					});
					analyses.push(analyzerP.then(async (an) => {
						if (!an) return set(cand, { status: "ready" });
						try {
							const r = await an.analyze(sub.cues);
							set(cand, {
								status: "ready",
								before: r.before,
								after: r.after,
								timing: r.timing
							});
						} catch {
							set(cand, { status: "ready" });
						}
					}));
				} catch (e) {
					set(cand, {
						status: "error",
						error: e instanceof Error ? e.message : String(e)
					});
				}
			}
		};
		await Promise.all(Array.from({ length: DOWNLOAD_CONCURRENCY }, worker));
		if (analyses.length) {
			showAudio = audioRatio < 1;
			stage = showAudio ? t("Analyzing the movie’s audio…") : t("Measuring the sync of each file…");
			update();
		}
		await Promise.all(analyses);
		list.sort((a, b) => (b.after ?? -1) - (a.after ?? -1) || (b.before ?? -1) - (a.before ?? -1));
		showAudio = false;
		const ok = list.filter((c) => c.status === "ready").length;
		stage = finalStage(list);
		const final = snapshot(true);
		if (ok && !isCancelled(req.jobId)) putCachedSearch(cacheKey, {
			query,
			stage: final.stage,
			errors: final.errors,
			candidates: final.candidates,
			paths
		});
		emit(final);
		return final;
	} finally {
		if (timer) clearTimeout(timer);
		analyzerP.then((a) => a?.close());
	}
}
// src/renderer/src/lib/paths.ts
/** Minimal path helpers (renderer has no `node:path`). Handles both / and \ separators. */
var lastSep = (p) => Math.max(p.lastIndexOf("/"), p.lastIndexOf("\\"));
var basename = (p) => p.slice(lastSep(p) + 1);
var dirname = (p) => {
	const i = lastSep(p);
	return i < 0 ? "" : p.slice(0, i);
};
var extname$1 = (p) => {
	const b = basename(p);
	const i = b.lastIndexOf(".");
	return i <= 0 ? "" : b.slice(i).toLowerCase();
};
var stripExt = (name) => {
	const i = name.lastIndexOf(".");
	return i <= 0 ? name : name.slice(0, i);
};
var sepOf = (p) => p.includes("\\") && !p.includes("/") ? "\\" : p.includes("\\") ? "\\" : "/";
/** Path the merged file takes when it replaces its source: same folder and name, .mkv extension. */
function replaceOutputPath(videoPath) {
	const dir = dirname(videoPath);
	const name = `${stripExt(basename(videoPath))}.mkv`;
	return dir ? `${dir}${sepOf(videoPath)}${name}` : name;
}
/** Same folder, new file name. */
function withBasename(p, name) {
	const dir = dirname(p);
	return dir ? `${dir}${sepOf(p)}${name}` : name;
}
/** Characters Windows (and so the app, everywhere) refuses in a file name. */
var INVALID_NAME_CHARS = /[<>:"/\\|?*\u0000-\u001f]/g;
/**
* Output path from the name template: {name} = source name, {languages} = "FR.EN"
* ({nom} and {langues}, from the French version, work too).
* Never the source itself (a "{name}" template on an .mkv gets ".merged").
*/
function templateOutputPath(videoPath, template, langs) {
	const stem = stripExt(basename(videoPath));
	let name = (langs.length ? template.replace(/\{(?:languages|langues)\}/gi, langs.join(".")) : template.replace(/[.\s_-]*[[(]?\{(?:languages|langues)\}[\])]?/gi, "")).replace(/\{(?:name|nom)\}/gi, stem).replace(INVALID_NAME_CHARS, "").replace(/^[.\s_-]+|[.\s_-]+$/g, "");
	if (!name) name = stem;
	let out = withBasename(videoPath, `${name}.mkv`);
	if (out.toLowerCase() === videoPath.toLowerCase()) out = withBasename(videoPath, `${name}.merged.mkv`);
	return out;
}
var ensureMkv = (p) => extname$1(p) === ".mkv" ? p : `${p}.mkv`;
// src/renderer/src/lib/languages.ts
/** ISO 639-2/B code → language name, in English. */
var NAMES_EN = {
	fre: "French",
	eng: "English",
	spa: "Spanish",
	ger: "German",
	ita: "Italian",
	por: "Portuguese",
	dut: "Dutch",
	jpn: "Japanese",
	kor: "Korean",
	chi: "Chinese",
	rus: "Russian",
	ara: "Arabic",
	heb: "Hebrew",
	hin: "Hindi",
	tur: "Turkish",
	pol: "Polish",
	cze: "Czech",
	slo: "Slovak",
	hun: "Hungarian",
	rum: "Romanian",
	bul: "Bulgarian",
	gre: "Greek",
	swe: "Swedish",
	nor: "Norwegian",
	nob: "Norwegian (Bokmål)",
	nno: "Norwegian (Nynorsk)",
	dan: "Danish",
	fin: "Finnish",
	ice: "Icelandic",
	ukr: "Ukrainian",
	srp: "Serbian",
	hrv: "Croatian",
	bos: "Bosnian",
	slv: "Slovenian",
	mac: "Macedonian",
	alb: "Albanian",
	lit: "Lithuanian",
	lav: "Latvian",
	est: "Estonian",
	cat: "Catalan",
	baq: "Basque",
	glg: "Galician",
	bre: "Breton",
	cos: "Corsican",
	oci: "Occitan",
	wel: "Welsh",
	gle: "Irish",
	gla: "Scottish Gaelic",
	lat: "Latin",
	per: "Persian",
	urd: "Urdu",
	ben: "Bengali",
	tam: "Tamil",
	tel: "Telugu",
	mal: "Malayalam",
	kan: "Kannada",
	mar: "Marathi",
	pan: "Punjabi",
	guj: "Gujarati",
	tha: "Thai",
	vie: "Vietnamese",
	ind: "Indonesian",
	may: "Malay",
	fil: "Filipino",
	tgl: "Tagalog",
	swa: "Swahili",
	amh: "Amharic",
	afr: "Afrikaans",
	arm: "Armenian",
	geo: "Georgian",
	aze: "Azerbaijani",
	kaz: "Kazakh",
	uzb: "Uzbek",
	mon: "Mongolian",
	tib: "Tibetan",
	bur: "Burmese",
	khm: "Khmer",
	lao: "Lao",
	nep: "Nepali",
	sin: "Sinhala",
	yid: "Yiddish",
	epo: "Esperanto",
	bel: "Belarusian",
	ltz: "Luxembourgish",
	mlt: "Maltese",
	kur: "Kurdish",
	pus: "Pashto",
	som: "Somali",
	yor: "Yoruba",
	zul: "Zulu",
	mao: "Maori",
	haw: "Hawaiian",
	zxx: "No language",
	mul: "Multiple languages",
	und: "Undetermined"
};
/** ISO 639-2/B code → language name, in French. */
var NAMES_FR = {
	fre: "Français",
	eng: "Anglais",
	spa: "Espagnol",
	ger: "Allemand",
	ita: "Italien",
	por: "Portugais",
	dut: "Néerlandais",
	jpn: "Japonais",
	kor: "Coréen",
	chi: "Chinois",
	rus: "Russe",
	ara: "Arabe",
	heb: "Hébreu",
	hin: "Hindi",
	tur: "Turc",
	pol: "Polonais",
	cze: "Tchèque",
	slo: "Slovaque",
	hun: "Hongrois",
	rum: "Roumain",
	bul: "Bulgare",
	gre: "Grec",
	swe: "Suédois",
	nor: "Norvégien",
	nob: "Norvégien (bokmål)",
	nno: "Norvégien (nynorsk)",
	dan: "Danois",
	fin: "Finnois",
	ice: "Islandais",
	ukr: "Ukrainien",
	srp: "Serbe",
	hrv: "Croate",
	bos: "Bosnien",
	slv: "Slovène",
	mac: "Macédonien",
	alb: "Albanais",
	lit: "Lituanien",
	lav: "Letton",
	est: "Estonien",
	cat: "Catalan",
	baq: "Basque",
	glg: "Galicien",
	bre: "Breton",
	cos: "Corse",
	oci: "Occitan",
	wel: "Gallois",
	gle: "Irlandais",
	gla: "Gaélique écossais",
	lat: "Latin",
	per: "Persan",
	urd: "Ourdou",
	ben: "Bengali",
	tam: "Tamoul",
	tel: "Télougou",
	mal: "Malayalam",
	kan: "Kannada",
	mar: "Marathi",
	pan: "Pendjabi",
	guj: "Goudjarati",
	tha: "Thaï",
	vie: "Vietnamien",
	ind: "Indonésien",
	may: "Malais",
	fil: "Filipino",
	tgl: "Tagalog",
	swa: "Swahili",
	amh: "Amharique",
	afr: "Afrikaans",
	arm: "Arménien",
	geo: "Géorgien",
	aze: "Azéri",
	kaz: "Kazakh",
	uzb: "Ouzbek",
	mon: "Mongol",
	tib: "Tibétain",
	bur: "Birman",
	khm: "Khmer",
	lao: "Lao",
	nep: "Népalais",
	sin: "Cingalais",
	yid: "Yiddish",
	epo: "Espéranto",
	bel: "Biélorusse",
	ltz: "Luxembourgeois",
	mlt: "Maltais",
	kur: "Kurde",
	pus: "Pachto",
	som: "Somali",
	yor: "Yoruba",
	zul: "Zoulou",
	mao: "Maori",
	haw: "Hawaïen",
	zxx: "Aucune langue",
	mul: "Multilingue",
	und: "Indéterminée"
};
var names = () => getLocale() === "fr" ? NAMES_FR : NAMES_EN;
/** 639-2/T (and a few odd variants) → 639-2/B, which Matroska uses. */
var T_TO_B = {
	fra: "fre",
	deu: "ger",
	zho: "chi",
	nld: "dut",
	ces: "cze",
	ell: "gre",
	fas: "per",
	msa: "may",
	ron: "rum",
	slk: "slo",
	sqi: "alb",
	hye: "arm",
	eus: "baq",
	mya: "bur",
	kat: "geo",
	isl: "ice",
	mkd: "mac",
	mri: "mao",
	bod: "tib",
	cym: "wel"
};
/** ISO 639-1 (2 letters) → 639-2/B. */
var ONE_TO_B = {
	fr: "fre",
	en: "eng",
	es: "spa",
	de: "ger",
	it: "ita",
	pt: "por",
	nl: "dut",
	ja: "jpn",
	ko: "kor",
	zh: "chi",
	ru: "rus",
	ar: "ara",
	he: "heb",
	hi: "hin",
	tr: "tur",
	pl: "pol",
	cs: "cze",
	sk: "slo",
	hu: "hun",
	ro: "rum",
	bg: "bul",
	el: "gre",
	sv: "swe",
	no: "nor",
	nb: "nob",
	nn: "nno",
	da: "dan",
	fi: "fin",
	is: "ice",
	uk: "ukr",
	sr: "srp",
	hr: "hrv",
	bs: "bos",
	sl: "slv",
	mk: "mac",
	sq: "alb",
	lt: "lit",
	lv: "lav",
	et: "est",
	ca: "cat",
	eu: "baq",
	gl: "glg",
	br: "bre",
	cy: "wel",
	ga: "gle",
	la: "lat",
	fa: "per",
	ur: "urd",
	bn: "ben",
	ta: "tam",
	te: "tel",
	th: "tha",
	vi: "vie",
	id: "ind",
	ms: "may",
	tl: "tgl",
	sw: "swa",
	af: "afr",
	hy: "arm",
	ka: "geo",
	kk: "kaz",
	mn: "mon",
	km: "khm",
	ne: "nep",
	eo: "epo",
	be: "bel",
	lb: "ltz",
	mt: "mlt"
};
var B_TO_ONE = Object.fromEntries(Object.entries(ONE_TO_B).map(([one, b]) => [b, one]));
/** Short tag for file names: "fre" → "FR" (3 letters kept when there is no 2-letter code). */
function shortLang(code) {
	const c = normalizeLang(code);
	if (!c || c === "und" || c === "zxx" || c === "mul") return void 0;
	return (B_TO_ONE[c] ?? c).toUpperCase();
}
/** Normalize any language code to ISO 639-2/B (lowercase). Returns undefined for empty input. */
function normalizeLang(code) {
	if (!code) return void 0;
	const c = code.trim().toLowerCase().split(/[-_]/)[0];
	if (!c) return void 0;
	if (c.length === 2) return ONE_TO_B[c] ?? c;
	return T_TO_B[c] ?? c;
}
/** Language name in the UI language, e.g. "fre" → "French" ("Français" in French). */
function languageName(code) {
	const c = normalizeLang(code);
	if (!c || c === "und") return t("Unknown language");
	return names()[c] ?? c.toUpperCase();
}
var initialProject = {
	media: null,
	probing: null,
	tracks: {},
	subs: [],
	pendingSubs: [],
	outputPath: "",
	outputCustom: false,
	prefs: {
		nameTemplate: DEFAULT_NAME_TEMPLATE,
		audioLanguages: [],
		subtitleLanguages: []
	},
	replaceSource: false,
	keepAttachments: true,
	keepChapters: true,
	merge: { status: "idle" }
};
/** Auto title for an external subtitle: "French", "French (forced)", "English SDH" (in the UI language). */
function autoSubTitle(language, forced, sdh) {
	return `${language && language !== "und" ? languageName(language) : t("Subtitles")}${sdh ? " SDH" : ""}${forced ? ` ${t("(forced)")}` : ""}`;
}
var hasDefaultSub = (p) => p.subs.some((s) => s.isDefault) || (p.media?.streams ?? []).some((s) => s.kind === "subtitle" && p.tracks[s.index]?.keep && p.tracks[s.index]?.isDefault);
/** Video streams that are cover pictures (MP4 covers show up as mjpeg/png video streams). */
var COVER_CODECS = [
	"mjpeg",
	"png",
	"bmp",
	"gif",
	"webp"
];
function outputVideoStreams(media) {
	const video = media.streams.filter((s) => s.kind === "video");
	const real = video.filter((s) => !COVER_CODECS.includes(s.codec.toLowerCase()));
	return real.length > 0 ? real : video;
}
function clearSubDefaults(p) {
	const tracks = { ...p.tracks };
	for (const s of p.media?.streams ?? []) if (s.kind === "subtitle" && tracks[s.index]?.isDefault) tracks[s.index] = {
		...tracks[s.index],
		isDefault: false
	};
	return {
		...p,
		tracks,
		subs: p.subs.map((s) => s.isDefault ? {
			...s,
			isDefault: false
		} : s)
	};
}
var mapSub = (p, id, f) => ({
	...p,
	subs: p.subs.map((s) => s.id === id ? f(s) : s)
});
var mapSyncJob = (p, jobId, f) => ({
	...p,
	subs: p.subs.map((s) => s.sync.status === "running" && s.sync.jobId === jobId ? f(s) : s)
});
/** Any edit invalidates a finished merge result (so the "done" card doesn't lie). */
var touched = (p) => p.merge.status === "done" || p.merge.status === "error" ? {
	...p,
	merge: { status: "idle" }
} : p;
function reducer(p, a) {
	switch (a.type) {
		case "probeStart": return {
			...p,
			probing: a.file
		};
		case "probeFail": return {
			...p,
			probing: null
		};
		case "mediaLoaded": {
			let next = {
				...p,
				media: a.media,
				probing: null,
				tracks: initialTracks(a.media, p.prefs),
				outputPath: "",
				outputCustom: false,
				merge: { status: "idle" }
			};
			if (next.subs.some((s) => s.isDefault) && a.media.streams.some((s) => s.kind === "subtitle" && s.isDefault)) next = {
				...next,
				subs: next.subs.map((s) => ({
					...s,
					isDefault: false
				}))
			};
			next = {
				...next,
				subs: next.subs.map((s) => s.sync.status === "done" || s.sync.status === "error" ? {
					...s,
					sync: { status: "idle" }
				} : s)
			};
			return next;
		}
		case "sourceReplaced": return {
			...reducer({
				...p,
				subs: [],
				pendingSubs: []
			}, {
				type: "mediaLoaded",
				media: a.media
			}),
			merge: p.merge
		};
		case "reset": return {
			...initialProject,
			prefs: p.prefs,
			replaceSource: p.replaceSource
		};
		case "setTrack": {
			const cur = p.tracks[a.index];
			if (!cur) return p;
			const tracks = {
				...p.tracks,
				[a.index]: {
					...cur,
					...a.patch
				}
			};
			const stream = p.media?.streams.find((s) => s.index === a.index);
			if (stream?.kind === "audio" && a.patch.keep === false && cur.isDefault) {
				tracks[a.index] = {
					...tracks[a.index],
					isDefault: false
				};
				const next = p.media.streams.find((s) => s.kind === "audio" && s.index !== a.index && tracks[s.index]?.keep);
				if (next) tracks[next.index] = {
					...tracks[next.index],
					isDefault: true
				};
			}
			if (stream?.kind === "subtitle" && a.patch.keep === false) tracks[a.index] = {
				...tracks[a.index],
				isDefault: false
			};
			if (stream?.kind === "audio" && a.patch.keep === true) {
				if (!p.media.streams.some((s) => s.kind === "audio" && tracks[s.index]?.keep && tracks[s.index]?.isDefault)) tracks[a.index] = {
					...tracks[a.index],
					isDefault: true
				};
			}
			return touched({
				...p,
				tracks
			});
		}
		case "setDefaultAudio": {
			const tracks = { ...p.tracks };
			for (const s of p.media?.streams ?? []) {
				if (s.kind !== "audio") continue;
				const on = s.index === a.index;
				tracks[s.index] = {
					...tracks[s.index],
					isDefault: on,
					keep: on ? true : tracks[s.index].keep
				};
			}
			return touched({
				...p,
				tracks
			});
		}
		case "setDefaultSub": {
			let next = clearSubDefaults(p);
			if (a.on) {
				if (a.ref.kind === "embedded") {
					const i = a.ref.index;
					next = {
						...next,
						tracks: {
							...next.tracks,
							[i]: {
								...next.tracks[i],
								isDefault: true,
								keep: true
							}
						}
					};
				} else next = mapSub(next, a.ref.id, (s) => ({
					...s,
					isDefault: true
				}));
			}
			return touched(next);
		}
		case "subPending": return {
			...p,
			pendingSubs: [...p.pendingSubs, a.file]
		};
		case "subPendingDone": return {
			...p,
			pendingSubs: p.pendingSubs.filter((f) => f.path !== a.path)
		};
		case "subLoaded": {
			if (p.subs.some((s) => s.id === a.file.id)) return p;
			const language = normalizeLang(a.file.guessedLanguage);
			const forced = a.file.guessedForced;
			const sdh = a.file.guessedSdh;
			const sub = {
				id: a.file.id,
				file: a.file,
				language,
				title: autoSubTitle(language, forced, sdh),
				autoTitle: true,
				isDefault: !forced && !hasDefaultSub(p),
				isForced: forced,
				sdh,
				stripDescriptions: false,
				timing: a.synced ? { ...a.synced.timing } : { ...IDENTITY_TIMING },
				sync: a.synced ? {
					status: "done",
					confidence: a.synced.confidence
				} : { status: "idle" },
				origin: a.origin
			};
			return touched({
				...p,
				subs: [...p.subs, sub]
			});
		}
		case "subPatch": return touched(mapSub(p, a.id, (s) => {
			const n = {
				...s,
				...a.patch
			};
			if (a.patch.title !== void 0) n.autoTitle = a.patch.title.trim() === "";
			if (n.autoTitle) n.title = autoSubTitle(n.language, n.isForced, n.sdh);
			return n;
		}));
		case "subRemove": return touched({
			...p,
			subs: p.subs.filter((s) => s.id !== a.id)
		});
		case "subTiming": return touched(mapSub(p, a.id, (s) => ({
			...s,
			timing: a.timing
		})));
		case "syncStart": return mapSub(p, a.id, (s) => ({
			...s,
			sync: {
				status: "running",
				jobId: a.jobId,
				ratio: -1,
				stage: ""
			}
		}));
		case "syncProgress": return mapSyncJob(p, a.jobId, (s) => ({
			...s,
			sync: {
				status: "running",
				jobId: a.jobId,
				ratio: a.ratio,
				stage: a.stage
			}
		}));
		case "syncDone": return touched(mapSyncJob(p, a.jobId, (s) => ({
			...s,
			timing: a.timing,
			sync: {
				status: "done",
				confidence: a.confidence
			}
		})));
		case "syncFail": return mapSyncJob(p, a.jobId, (s) => ({
			...s,
			sync: {
				status: "error",
				message: a.message
			}
		}));
		case "syncCancel": return mapSub(p, a.id, (s) => ({
			...s,
			sync: { status: "idle" }
		}));
		case "setOutput": return touched({
			...p,
			...a.patch,
			outputCustom: a.patch.outputPath !== void 0 ? true : p.outputCustom
		});
		case "setPrefs": return {
			...p,
			prefs: a.prefs,
			replaceSource: a.replaceSource ?? p.replaceSource
		};
		case "mergeStart": return {
			...p,
			merge: {
				status: "running",
				jobId: a.jobId,
				ratio: -1,
				stage: ""
			}
		};
		case "mergeProgress": return p.merge.status === "running" && p.merge.jobId === a.jobId ? {
			...p,
			merge: {
				...p.merge,
				ratio: a.ratio,
				stage: a.stage
			}
		} : p;
		case "mergeDone": return p.merge.status === "running" && p.merge.jobId === a.jobId ? {
			...p,
			merge: {
				status: "done",
				result: a.result
			}
		} : p;
		case "mergeFail": return p.merge.status === "running" && p.merge.jobId === a.jobId ? {
			...p,
			merge: {
				status: "error",
				message: a.message
			}
		} : p;
		case "mergeCancel":
		case "mergeDismiss": return {
			...p,
			merge: { status: "idle" }
		};
	}
}
/** Kept audio stream used as reference for auto-sync / default in the player. */
function referenceAudio(p) {
	const audio = (p.media?.streams ?? []).filter((s) => s.kind === "audio");
	return audio.find((s) => p.tracks[s.index]?.keep && p.tracks[s.index]?.isDefault) ?? audio.find((s) => p.tracks[s.index]?.keep) ?? audio[0];
}
/** Languages of the output's subtitles ("FR", "EN"), for the {langues} name tag. */
function outputSubLanguages(p) {
	const codes = [...(p.media?.streams ?? []).filter((s) => s.kind === "subtitle" && p.tracks[s.index]?.keep).map((s) => s.language), ...p.subs.map((s) => s.language)];
	return [...new Set(codes.map(shortLang).filter((x) => !!x))];
}
/** Where the merge writes: over the source (as .mkv), the path chosen by hand, or the name template. */
function effectiveOutputPath(p) {
	if (!p.media) return "";
	if (p.replaceSource) return replaceOutputPath(p.media.path);
	if (p.outputCustom && p.outputPath) return p.outputPath;
	return templateOutputPath(p.media.path, p.prefs.nameTemplate, outputSubLanguages(p));
}
/**
* Embedded tracks as first proposed. With preferred languages set, only those
* (and tracks of unknown language) are kept; the default audio is the first
* preferred language present. Never leaves a file without audio.
*/
function initialTracks(media, prefs) {
	const tracks = {};
	const lang = (s) => {
		const c = normalizeLang(s.language);
		return c && c !== "und" ? c : void 0;
	};
	const wanted = (s, list) => {
		const c = lang(s);
		return list.length === 0 || !c || list.includes(c);
	};
	const audio = media.streams.filter((s) => s.kind === "audio");
	let keptAudio = audio.filter((s) => wanted(s, prefs.audioLanguages));
	if (keptAudio.length === 0) keptAudio = audio;
	const defAudio = prefs.audioLanguages.map((l) => keptAudio.find((s) => lang(s) === l)).find((s) => !!s) ?? keptAudio.find((s) => s.isDefault) ?? keptAudio[0];
	for (const s of audio) tracks[s.index] = {
		keep: keptAudio.includes(s),
		isDefault: s === defAudio,
		isForced: s.isForced
	};
	for (const s of media.streams) {
		if (s.kind !== "subtitle") continue;
		const keep = wanted(s, prefs.subtitleLanguages);
		tracks[s.index] = {
			keep,
			isDefault: keep && s.isDefault,
			isForced: s.isForced
		};
	}
	return tracks;
}
function buildTracks(p) {
	if (!p.media) return [];
	const out = [];
	for (const s of outputVideoStreams(p.media)) out.push({
		source: "embedded",
		streamIndex: s.index,
		isDefault: true,
		isForced: false,
		language: s.language,
		title: s.title
	});
	for (const kind of ["audio", "subtitle"]) for (const s of p.media.streams) {
		if (s.kind !== kind) continue;
		const c = p.tracks[s.index];
		if (!c?.keep) continue;
		out.push({
			source: "embedded",
			streamIndex: s.index,
			isDefault: c.isDefault,
			isForced: c.isForced,
			language: s.language,
			title: s.title
		});
	}
	for (const s of p.subs) out.push({
		source: "external",
		subtitleId: s.id,
		isDefault: s.isDefault,
		isForced: s.isForced,
		isHearingImpaired: s.sdh,
		stripDescriptions: s.stripDescriptions || void 0,
		language: s.language && s.language !== "und" ? s.language : void 0,
		title: s.title.trim() || void 0,
		timing: s.timing
	});
	return out;
}
var syncOf = (c) => c.after ?? c.before ?? 0;
/** Downloaded files of one language worth proposing, best first (made for this file, then sync). */
function rankOptions(candidates, language) {
	const score = (c) => syncOf(c) + (c.hashMatch ? .15 : 0) - (c.hearingImpaired ? .03 : 0) - (c.aiTranslated ? .2 : 0);
	return candidates.filter((c) => normalizeLang(c.language) === language && c.status === "ready" && c.subtitleId).sort((a, b) => score(b) - score(a));
}
/** Adds a downloaded file to a project, with the timing measured by the search when reliable. */
function addCandidate(p, file, c, language) {
	const reliable = c.timing && c.after !== void 0 && c.after >= .3;
	return reducer(reducer(p, {
		type: "subLoaded",
		file,
		origin: {
			provider: c.provider,
			candidateId: c.id,
			release: c.release,
			before: c.before,
			hashMatch: c.hashMatch
		},
		synced: reliable ? {
			timing: c.timing,
			confidence: c.after
		} : void 0
	}), {
		type: "subPatch",
		id: file.id,
		patch: {
			language,
			sdh: c.hearingImpaired
		}
	});
}
// src/cli/args.ts
var UsageError = class extends Error {};
var list = (v) => {
	const items = v?.split(",").map((x) => x.trim()).filter(Boolean);
	return items?.length ? items : void 0;
};
function parseCli(argv) {
	let parsed;
	try {
		parsed = (0, node_util.parseArgs)({
			args: argv,
			allowPositionals: true,
			options: {
				help: {
					type: "boolean",
					short: "h"
				},
				version: {
					type: "boolean",
					short: "v"
				},
				sub: {
					type: "string",
					short: "s",
					multiple: true
				},
				langs: {
					type: "string",
					short: "l"
				},
				"keep-audio": { type: "string" },
				"keep-subs": { type: "string" },
				output: {
					type: "string",
					short: "o"
				},
				template: { type: "string" },
				replace: { type: "boolean" },
				force: { type: "boolean" },
				"no-sync": { type: "boolean" },
				"min-sync": { type: "string" },
				"dry-run": {
					type: "boolean",
					short: "n"
				},
				json: { type: "boolean" },
				quiet: {
					type: "boolean",
					short: "q"
				}
			}
		});
	} catch (e) {
		throw new UsageError(e.message);
	}
	const v = parsed.values;
	const o = {
		help: !!v.help,
		version: !!v.version,
		inputs: parsed.positionals,
		subs: (v.sub ?? []).map((s) => {
			const m = /^([a-z]{2,3})=(.+)$/i.exec(s);
			return m ? {
				language: m[1],
				path: m[2]
			} : { path: s };
		}),
		languages: list(v.langs),
		audioLanguages: list(v["keep-audio"]),
		subtitleLanguages: list(v["keep-subs"]),
		output: v.output,
		template: v.template,
		replace: !!v.replace,
		force: !!v.force,
		sync: !v["no-sync"],
		dryRun: !!v["dry-run"],
		json: !!v.json,
		quiet: !!v.quiet
	};
	if (o.help || o.version) return o;
	if (v["min-sync"] !== void 0) {
		const n = Number(v["min-sync"].replace(/%$/, ""));
		if (!v["min-sync"].trim() || !(n >= 0 && n <= 100)) throw new UsageError(t("{option} expects a number between 0 and 100.", { option: "--min-sync" }));
		o.minSync = n / 100;
	}
	if (!o.inputs.length) throw new UsageError(t("No video given."));
	const clash = (a, b) => {
		throw new UsageError(t("{a} and {b} can’t be used together.", {
			a,
			b
		}));
	};
	if (o.output && o.replace) clash("--output", "--replace");
	if (o.template && o.replace) clash("--template", "--replace");
	if (o.output && o.template) clash("--output", "--template");
	return o;
}
// src/cli/help.ts
var HELP = {
	en: `Usage: srtmerger <video or folder...> [options]

Adds subtitles to videos, synced on the audio, without re-encoding anything.
Without --sub, subtitles are searched online (10 sites) and the best one is
picked for each language. Defaults come from the settings of the app.

Subtitles
  -l, --langs fr,en      languages to search online
  -s, --sub [fr=]FILE    use this .srt/.vtt instead of searching (repeatable)
      --force            search a language even if the video already has it
      --min-sync 50      minimum % of lines on speech to accept a found file
      --no-sync          keep the timing of the --sub files as is
Tracks
      --keep-audio fr,en audio languages to keep (default: settings, else all)
      --keep-subs fr,en  embedded subtitle languages to keep
Output
      --replace          write over the source video (the original is deleted)
  -o, --output FILE      output file (single video)
      --template NAME    output name: {name}, {languages}
  -n, --dry-run          search and sync, but write nothing
Other
      --json             one JSON object per video on stdout
  -q, --quiet            errors only
  -h, --help   -v, --version

Exit code: 0 done or nothing to add, 1 error, 2 wrong usage,
3 no good enough subtitle for at least one language.
`,
	fr: `Utilisation : srtmerger <vidéo ou dossier...> [options]

Ajoute des sous-titres aux vidéos, synchronisés sur l'audio, sans rien réencoder.
Sans --sub, les sous-titres sont cherchés en ligne (10 sites) et le meilleur est
choisi pour chaque langue. Les réglages de l'application servent de valeurs par défaut.

Sous-titres
  -l, --langs fr,en      langues à chercher en ligne
  -s, --sub [fr=]FICHIER utiliser ce .srt/.vtt au lieu de chercher (répétable)
      --force            chercher une langue même si la vidéo l'a déjà
      --min-sync 50      % minimum de répliques sur la voix pour accepter un fichier
      --no-sync          garder le minutage des fichiers --sub tel quel
Pistes
      --keep-audio fr,en langues audio à garder (défaut : réglages, sinon toutes)
      --keep-subs fr,en  langues des sous-titres intégrés à garder
Sortie
      --replace          écrire à la place de la vidéo source (l'original est supprimé)
  -o, --output FICHIER   fichier de sortie (une seule vidéo)
      --template NOM     nom de sortie : {name}, {languages}
  -n, --dry-run          chercher et synchroniser, mais ne rien écrire
Autres
      --json             un objet JSON par vidéo sur la sortie standard
  -q, --quiet            erreurs seulement
  -h, --help   -v, --version

Code de sortie : 0 fait ou rien à ajouter, 1 erreur, 2 mauvaise utilisation,
3 pas de sous-titre assez bon pour au moins une langue.
`
};
// src/cli/index.ts
var pct = (v) => t("{pct}%", { pct: Math.round(v * 100) });
var codes = (list) => list.map((l) => {
	const c = normalizeLang(l);
	if (!c || c.length !== 3) throw new UsageError(t("Unknown language: {lang}", { lang: l }));
	return c;
});
async function videosOf(inputs) {
	const out = [];
	for (const input of inputs) {
		const path = (0, node_path.resolve)(input);
		const s = await (0, node_fs_promises.stat)(path).catch(() => null);
		if (!s) throw new UsageError(t("File not found: {path}", { path }));
		if (s.isDirectory()) out.push(...(await listDir(path)).filter((e) => e.kind === "video").map((e) => e.path));
		else if (VIDEO_EXT.includes((0, node_path.extname)(path).slice(1).toLowerCase())) out.push(path);
		else throw new UsageError(t("Not a supported video: {path}", { path }));
	}
	return [...new Set(out)];
}
/** "Film.merged.mkv" taken: "Film.merged (2).mkv". */
function freePath(path) {
	let p = path;
	for (let i = 2; (0, node_fs.existsSync)(p); i++) p = withBasename(path, `${stripExt(basename(path))} (${i}).mkv`);
	return p;
}
var jobId = "";
/** Runs one cancellable step (Ctrl+C stops the current one). */
async function job(work) {
	jobId = (0, node_crypto.randomUUID)();
	try {
		return await work(jobId);
	} finally {
		endJob(jobId);
		jobId = "";
	}
}
async function processVideo(path, o, settings, log) {
	const added = [];
	const missing = [];
	let siteErrors;
	const media = await probe(path);
	const prefs = {
		nameTemplate: o.template ?? settings.nameTemplate,
		audioLanguages: o.audioLanguages ? codes(o.audioLanguages) : settings.audioLanguages,
		subtitleLanguages: o.subtitleLanguages ? codes(o.subtitleLanguages) : settings.subtitleLanguages
	};
	let p = reducer({
		...initialProject,
		prefs,
		replaceSource: o.replace
	}, {
		type: "mediaLoaded",
		media
	});
	if (o.output) p = reducer(p, {
		type: "setOutput",
		patch: { outputPath: (0, node_path.resolve)(ensureMkv(o.output)) }
	});
	const audio = referenceAudio(p);
	const progress = (e) => log.progress(e.stage, e.ratio);
	if (o.subs.length) for (const s of o.subs) {
		const file = await loadSubtitleFile((0, node_path.resolve)(s.path));
		p = reducer(p, {
			type: "subLoaded",
			file
		});
		if (s.language) p = reducer(p, {
			type: "subPatch",
			id: file.id,
			patch: { language: codes([s.language])[0] }
		});
		let confidence;
		if (o.sync && audio) {
			const r = await job((id) => autoSync({
				jobId: id,
				videoPath: path,
				audioStreamIndex: audio.index,
				subtitleId: file.id
			}, file, progress));
			confidence = r.confidence;
			if (r.confidence >= .3) p = reducer(p, {
				type: "subTiming",
				id: file.id,
				timing: r.timing
			});
		}
		const sub = p.subs.find((x) => x.id === file.id);
		added.push({
			language: sub.language,
			source: file.path,
			sync: confidence,
			...sub.timing
		});
		if (confidence !== void 0) log.info(t("{language}: {file}, {pct} of lines on speech", {
			language: languageName(sub.language),
			file: file.fileName,
			pct: pct(confidence)
		}));
	}
	else {
		const has = new Set(media.streams.filter((s) => s.kind === "subtitle" && !s.isForced && p.tracks[s.index]?.keep).map((s) => normalizeLang(s.language)));
		const wanted = codes(o.languages ?? settings.languages).filter((l) => o.force || !has.has(l));
		if (wanted.length && !audio) throw new Error(t("No audio track: sync impossible"));
		if (wanted.length) {
			log.progress(t("Searching for subtitles…"), -1);
			const res = await job(async (id) => {
				const r = await runSubSearch({
					jobId: id,
					videoPath: path,
					audioStreamIndex: audio.index,
					languages: wanted
				}, (u) => log.progress(u.stage, -1));
				if (isCancelled(id)) throw new Error(t("Operation cancelled"));
				return r;
			});
			if (res.errors.length) siteErrors = res.errors;
			for (const lang of wanted) {
				const best = rankOptions(res.candidates, lang)[0];
				const file = best && syncOf(best) >= (o.minSync ?? .5) ? getSubtitle(best.subtitleId) : void 0;
				if (!file) {
					missing.push(lang);
					continue;
				}
				p = addCandidate(p, file, best, lang);
				added.push({
					language: lang,
					source: best.provider,
					release: best.release,
					sync: syncOf(best),
					...p.subs.find((x) => x.id === file.id).timing
				});
				log.info(t("{language}: {provider}, {pct} of lines on speech", {
					language: languageName(lang),
					provider: best.provider,
					pct: pct(syncOf(best))
				}));
			}
			if (missing.length) log.info(t("No subtitle in sync enough: {languages}", { languages: missing.map((l) => languageName(l)).join(", ") }));
		} else log.info(t("Already subtitled in the requested languages"));
	}
	const base = {
		video: path,
		added,
		missing,
		siteErrors
	};
	const dropped = Object.values(p.tracks).some((c) => !c.keep);
	if (!added.length && !dropped) return {
		...base,
		status: missing.length ? "not-found" : "nothing"
	};
	let output = effectiveOutputPath(p);
	const isSource = (0, node_path.resolve)(output).toLowerCase() === path.toLowerCase();
	if (o.output || o.replace) {
		if ((0, node_fs.existsSync)(output) && !isSource) throw new Error(t("The file already exists: {path}", { path: output }));
	} else output = freePath(output);
	if (o.dryRun) {
		log.info(t("Would write: {path}", { path: output }));
		return {
			...base,
			status: "dry-run",
			output
		};
	}
	const r = await job((id) => merge({
		jobId: id,
		videoPath: path,
		outputPath: output,
		tracks: buildTracks(p),
		keepAttachments: p.keepAttachments,
		keepChapters: p.keepChapters,
		replaceSource: o.replace
	}, getSubtitle, progress));
	log.info(t("Written: {path}", { path: r.outputPath }));
	return {
		...base,
		status: "merged",
		output: r.outputPath
	};
}
/** Messages go to stderr, so stdout only holds the --json results. The live line needs a terminal. */
var Log = class {
	quiet;
	live;
	constructor(quiet) {
		this.quiet = quiet;
		this.live = !quiet && !!process.stderr.isTTY;
	}
	clear() {
		if (this.live) process.stderr.write("\r\x1B[K");
	}
	progress(stage, ratio) {
		if (!this.live) return;
		const line = `  ${stage}${ratio >= 0 ? ` ${pct(ratio)}` : ""}`.slice(0, (process.stderr.columns ?? 80) - 1);
		process.stderr.write(`\r\x1b[K${line}`);
	}
	title(text) {
		if (!this.quiet) process.stderr.write(`${text}\n`);
	}
	info(text) {
		this.clear();
		if (!this.quiet) process.stderr.write(`  ${text}\n`);
	}
	error(text) {
		this.clear();
		process.stderr.write(`  ${text}\n`);
	}
};
var stopped = false;
process.on("SIGINT", () => {
	if (stopped) process.exit(130);
	stopped = true;
	if (jobId) cancelJob(jobId);
});
async function main() {
	setLocale(resolveLocale("system", app.getLocale()));
	const settings = getSettings();
	setLocale(resolveLocale(settings.uiLanguage, app.getLocale()));
	let o;
	let videos;
	try {
		o = parseCli(process.argv.slice(2));
		if (o.help) {
			process.stdout.write(HELP[getLocale()]);
			return 0;
		}
		if (o.version) {
			process.stdout.write(`${version}\n`);
			return 0;
		}
		for (const l of [
			o.languages,
			o.audioLanguages,
			o.subtitleLanguages,
			o.subs.flatMap((s) => s.language ?? [])
		]) codes(l ?? []);
		videos = await videosOf(o.inputs);
		if (videos.length > 1 && o.output) throw new UsageError(t("{option} works with a single video.", { option: "--output" }));
		if (videos.length > 1 && o.subs.length) throw new UsageError(t("{option} works with a single video.", { option: "--sub" }));
	} catch (e) {
		if (!(e instanceof UsageError)) throw e;
		process.stderr.write(`${e.message}\n\n${HELP[getLocale()]}`);
		return 2;
	}
	const log = new Log(o.quiet);
	let failed = false;
	let notFound = false;
	for (const video of videos) {
		if (stopped) break;
		log.title(video);
		let r;
		try {
			r = await processVideo(video, o, settings, log);
		} catch (e) {
			const error = e instanceof Error ? e.message : String(e);
			log.error(error);
			r = {
				video,
				status: "error",
				added: [],
				missing: [],
				error
			};
			failed = true;
		}
		if (r.missing.length) notFound = true;
		log.clear();
		if (o.json) process.stdout.write(`${JSON.stringify(r)}\n`);
	}
	return stopped ? 130 : failed ? 1 : notFound ? 3 : 0;
}
// Added by Séance: outils/sous-titres.js also loads this file as a library.
if (require.main === module) main().then((code) => process.exitCode = code, (e) => {
	process.stderr.write(`${e instanceof Error ? e.message : String(e)}\n`);
	process.exitCode = 1;
});
else module.exports = { probe, merge, runSubSearch, rankOptions, autoSync, loadSubtitleFile, getSubtitle, normalizeLang, outputVideoStreams, autoSubTitle, setLocale };
