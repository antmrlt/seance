// Les noms donnés par Radarr aux films. Il exige l'année (ou le nom d'origine) dans le nom du fichier : « Titre (Année) »
// est le plus court possible, et Séance retire ensuite l'année (titres.js). Et un dossier par film : deux films ne peuvent pas partager le même.
/** Sans « :FR », Radarr écrit le titre international, même quand ses fiches sont en français. */
export const nomDeFilm = (francais) => `{Movie Title${francais ? ':FR' : ''}} ({Release Year})`
export const AVEC_QUALITE = ' {Quality Full}'

/** Le rangement que Jellyfin conseille : « Série (Année)/Season 01 ». L'année lui évite de confondre deux séries du même nom. */
export const RANGEMENT_SERIES = { seriesFolderFormat: '{Series TitleYear}', seasonFolderFormat: 'Season {season:00}', specialsFolderFormat: 'Season 00' }
export const filmsPourJellyfin = (n) => n.renameMovies === true && /\{Release Year\}|\{TmdbId\}/i.test(n.movieFolderFormat ?? '')
export const seriesPourJellyfin = (n) => n.renameEpisodes === true && /Year\}|\{TvdbId\}/i.test(n.seriesFolderFormat ?? '') && /^Season \{season:0+\}$/i.test(n.seasonFolderFormat ?? '')
