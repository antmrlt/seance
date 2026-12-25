// Les noms donnés par Radarr aux films. Il exige l'année (ou le nom d'origine) dans le nom du fichier : « Titre (Année) »
// est le plus court possible, et Séance retire ensuite l'année (titres.js). Et un dossier par film : deux films ne peuvent pas partager le même.
/** Sans « :FR », Radarr écrit le titre international, même quand ses fiches sont en français. */
export const nomDeFilm = (francais) => `{Movie Title${francais ? ':FR' : ''}} ({Release Year})`
export const AVEC_QUALITE = ' {Quality Full}'
