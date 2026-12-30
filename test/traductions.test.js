// Chaque texte de l'interface existe en anglais, en espagnol et en allemand.
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { test } from 'node:test'
import { CODES, lireTextes } from '../app/langues/dictionnaire.js'
import { textes, traduireCode } from '../app/langues/extraire.js'
import { definirTextes, S, T } from '../app/src/langue.js'
import { dessiner, LIENS } from '../app/src/schema.js'

const connus = lireTextes()
const SRC = new URL('../app/src/', import.meta.url)
/** Noms propres et écritures qui sont les mêmes partout. */
const PAREIL = new Set(['url(#schema-pointe)', 'AlloCiné', 'TMDB', 'TVDB', 'Radarr', 'Sonarr', 'Prowlarr', 'qBittorrent', 'Proton VPN', 'VPN', 'Internet', 'SRT Merger', 'Séance', 'Séance ', 'séance', 'SD', 'French', 'XXXX-XXXX-XXXX-XXXX',
  'Nintendo DS', 'PSP', 'Wii', 'Xbox', 'Xbox 360', 'WiiWare', 'DLC Xbox 360', 'PS3', '3DS', 'PS Vita', 'Wii U', 'Xbox One', 'PS4', 'MP3', '0day', 'Mac', 'iOS', 'Android', 'martial arts', 'M', 'NFD', 'GET', 'POST', 'PUT', 'DELETE', 'M{0} {1}h1v1h-1z', '{0} S{1}E{2}', 'crispEdges', 'SRT', 'ASS', 'PGS', 'DVD', 'E-AC3', 'AC3', 'DTS', 'TrueHD', 'AAC', 'FLAC', 'Opus', '.srt,.vtt', '.csv,.zip'])
/** Se lit comme une phrase : une majuscule, un accent, ou plusieurs mots. Le reste est du code. */
const phrase = (t) => t.genre === 'jsx' || t.genre === 'attribut' ? /\p{L}{2}/u.test(t.cle) && !/^(true|false|[a-z][\w:-]*)$/.test(t.cle) : /^\p{Lu}/u.test(t.cle) || /[À-ÿ’…]/.test(t.cle) || /^\p{L}[\p{L}’]* \p{L}/u.test(t.cle)

test('langues : aucun texte de l’interface n’est oublié', () => {
  const oublies = []
  for (const f of readdirSync(SRC, { recursive: true }).filter((f) => /\.jsx?$/.test(f) && !/(langue|main)\.jsx?$/.test(f)))
    for (const t of textes(readFileSync(new URL(f.replaceAll('\\', '/'), SRC), 'utf8'))) if (phrase(t) && !connus.has(t.cle) && !PAREIL.has(t.cle)) oublies.push(`${f} : ${t.cle}`)
  assert.deepEqual(oublies, [])
})

test('langues : les trous et les espaces du bord sont les mêmes partout', () => {
  const trous = (t) => [...new Set(t.match(/\{\d\}/g) ?? [])].sort().join()
  for (const [cle, l] of connus)
    l.forEach((t, i) => assert.equal(trous(t), trous(cle), `${CODES[i]} : ${cle}`))
})

test('langues : les phrases du serveur sont connues', () => {
  // Les réglages et les démarrages en ligne de commande restent en français.
  const manquent = []
  for (const f of readdirSync(new URL('../serveur/', import.meta.url), { recursive: true }).filter((f) => f.endsWith('.js') && !/notifications|secours|config|docker.(index|preparer)/.test(f)))
    for (const t of textes(readFileSync(new URL(`../serveur/${f.replaceAll('\\', '/')}`, import.meta.url), 'utf8')))
      if (/^\p{Lu}.*\p{L} .*[.…]$/u.test(t.cle) && /[À-ÿ’…]|\b(est|le|la|un|une|de|pas)\b/.test(t.cle) && !connus.has(t.cle) && !/^Un(e adresse sur Internet| serveur sans)/.test(t.cle)) manquent.push(`${f} : ${t.cle}`)
  assert.deepEqual(manquent, [])
})

test('langues : le code compilé demande ses textes, le serveur est traduit d’après ses modèles', () => {
  const code = traduireCode("const a = <p title=\"Retour\">Saison {n} · {`Supprimer ${x ? `Saison ${n}` : t} ?`}</p>\nconst b = { type: 'film' }", connus)
  assert.match(code, /title=\{T\("Retour"\)\}/)
  assert.match(code, /T\("Supprimer \{0\} \?", \(x \? T\("Saison \{0\}", \(n\)\) : t\)\)/)
  assert.match(code, /type: 'film'/)
  definirTextes({ 'Saison {0}': 'Season {0}' })
  assert.equal(T('Saison {0}', 2), 'Season 2')
  assert.equal(S('Saison 2'), 'Saison 2', 'en français, rien ne change')
  definirTextes({})
})

test('schéma : Radarr et Sonarr passent par Prowlarr, aucun trait ne traverse une boîte', () => {
  const place = (a, b) => LIENS.some(([x, y]) => x === a && y === b)
  assert.ok(place('radarr', 'prowlarr') && place('sonarr', 'prowlarr') && !place('seance', 'prowlarr'))
  for (const largeur of [280, 335, 639, 640, 820]) {
    const { boites, traits } = dessiner(largeur)
    for (const t of traits)
      for (let i = 1; i < t.points.length; i++) {
        const [[x1, y1], [x2, y2]] = [t.points[i - 1], t.points[i]]
        assert.ok(x1 === x2 || y1 === y2, 'à angle droit')
        for (const [k, b] of Object.entries(boites))
          assert.ok(Math.max(x1, x2) <= b.x || Math.min(x1, x2) >= b.x + b.l || Math.max(y1, y2) <= b.y || Math.min(y1, y2) >= b.y + b.h, `${t.de} → ${t.vers} traverse ${k} à ${largeur}`)
      }
    for (const b of Object.values(boites)) assert.ok(b.x >= 0 && b.x + b.l <= largeur)
  }
})
