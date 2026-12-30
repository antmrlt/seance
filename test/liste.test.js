// « Ta liste » : la liste Letterboxd lue (CSV, .zip ou pages publiques), puis reconnue par Radarr, compte par compte.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { deflateRawSync } from 'node:zlib'
import { creerListes, fichierDuZip, lireCsv, lireExport, lirePageLetterboxd, titresDuCsv } from '../serveur/liste.js'
import { verifierDroit } from '../serveur/droits.js'
import { demarrer } from './faux.js'

const CSV = 'Date,Name,Year,Letterboxd URI\r\n2024-01-02,Paprika,2006,https://boxd.it/1\r\n2025-03-04,"Crouching Tiger, Hidden Dragon",2000,https://boxd.it/2\r\n2023-05-06,"Le ""Samouraï""",1967,https://boxd.it/3\r\n2023-05-07,Paprika,2006,https://boxd.it/1\r\n'

/** Une archive .zip comme celle de Letterboxd : plusieurs fichiers, compressés ou non. */
function zip(fichiers) {
  const locaux = []
  const sommaire = []
  let p = 0
  for (const [nom, contenu, compresse = true] of fichiers) {
    const n = Buffer.from(nom)
    const brut = Buffer.from(contenu)
    const donnees = compresse ? deflateRawSync(brut) : brut
    const l = Buffer.alloc(30)
    l.writeUInt32LE(0x04034b50, 0)
    l.writeUInt16LE(compresse ? 8 : 0, 8)
    l.writeUInt32LE(donnees.length, 18)
    l.writeUInt32LE(brut.length, 22)
    l.writeUInt16LE(n.length, 26)
    const c = Buffer.alloc(46)
    c.writeUInt32LE(0x02014b50, 0)
    c.writeUInt16LE(compresse ? 8 : 0, 10)
    c.writeUInt32LE(donnees.length, 20)
    c.writeUInt32LE(brut.length, 24)
    c.writeUInt16LE(n.length, 28)
    c.writeUInt32LE(p, 42)
    locaux.push(l, n, donnees)
    sommaire.push(c, n)
    p += 30 + n.length + donnees.length
  }
  const s = Buffer.concat(sommaire)
  const fin = Buffer.alloc(22)
  fin.writeUInt32LE(0x06054b50, 0)
  fin.writeUInt16LE(fichiers.length, 8)
  fin.writeUInt16LE(fichiers.length, 10)
  fin.writeUInt32LE(s.length, 12)
  fin.writeUInt32LE(p, 16)
  return Buffer.concat([...locaux, s, fin])
}

test('liste : le CSV de Letterboxd, guillemets et virgules compris, les derniers ajoutés d’abord', () => {
  assert.deepEqual(lireCsv('a,"b,c"\n"d ""e""",\n\n'), [['a', 'b,c'], ['d "e"', '']])
  assert.deepEqual(titresDuCsv(`\uFEFF${CSV}`), [
    { titre: 'Crouching Tiger, Hidden Dragon', annee: 2000 },
    { titre: 'Paprika', annee: 2006 },
    { titre: 'Le "Samouraï"', annee: 1967 }
  ])
  assert.throws(() => titresDuCsv('Titre,Note\nA,4'), /watchlist\.csv/)
})

test('liste : l’export .zip entier, ou watchlist.csv seul', () => {
  const archive = zip([['profile.csv', 'Username\nmoi'], ['deleted/watchlist.csv', 'Date,Name,Year\n2020-01-01,Effacé,1999'], ['watchlist.csv', CSV], ['ratings.csv', 'x', false]])
  assert.equal(fichierDuZip(archive, 'ratings.csv').toString(), 'x')
  assert.equal(lireExport(archive).length, 3)
  assert.equal(lireExport(zip([['watchlist.csv', CSV, false]])).length, 3)
  assert.equal(lireExport(Buffer.from(CSV)).length, 3)
  assert.throws(() => lireExport(zip([['profile.csv', 'x']])), /Pas de fichier watchlist\.csv/)
})

test('liste : une page publique de Letterboxd', () => {
  const html = '<div data-item-name="Werwulf (2026)" data-item-slug="werwulf"></div><div data-item-name="Am&eacute;lie (2001)"></div><div data-item-name="Tom &amp; Jerry (1992)"></div><div data-item-name="Sans ann&#233;e"></div><a class="next" href="/x/watchlist/page/2/">'
  assert.deepEqual(lirePageLetterboxd(html), {
    titres: [
      { titre: 'Werwulf', annee: 2026 },
      { titre: 'Amélie', annee: 2001 },
      { titre: 'Tom & Jerry', annee: 1992 },
      { titre: 'Sans année', annee: 0 }
    ],
    suivante: true
  })
  assert.equal(lirePageLetterboxd('<p>fin</p>').suivante, false)
})

/** Un faux Radarr : chaque recherche répond d'après le titre. */
function fauxRadarr(fiches) {
  const appels = []
  const radarr = async (_, chemin) => {
    const terme = decodeURIComponent(chemin.split('term=')[1])
    appels.push(terme)
    if (terme.startsWith('Panne')) throw new Error('Radarr ne répond pas.')
    return fiches.filter((f) => terme.startsWith(f.cherche)).map(({ cherche: _, ...f }) => f)
  }
  return { radarr, appels }
}
const fiche = (cherche, title, year, tmdbId, plus) => ({ cherche, title, year, tmdbId, status: 'released', ratings: { tmdb: { value: 7, votes: 100 } }, images: [], ...plus })

test('liste : chaque compte a la sienne, reconnue une fois, la bibliothèque à part', async () => {
  const dossier = mkdtempSync(join(tmpdir(), 'seance-liste-'))
  const { radarr, appels } = fauxRadarr([
    fiche('Paprika', 'Paprika', 2006, 4977),
    // Radarr en français : le titre ne correspond pas, la bonne année suffit.
    fiche('Crouching Tiger', 'Tigre et Dragon', 2000, 146),
    fiche('Le "Samouraï"', 'Le Samouraï', 1967, 5511),
    fiche('Nosferatu', 'Nosferatu', 1922, 653),
    fiche('Bientôt', 'Bientôt', 2027, 9000, { status: 'announced' })
  ])
  const planifies = []
  const outils = {
    dossier,
    radarr,
    films: async () => [{ tmdbId: 653 }],
    planifier: (cle) => planifies.push(cle),
    dispoDe: (cle) => (cle === 'f:4977' ? { etat: 'ok', resolution: 1080 } : null),
    controleFilm: () => async () => ({})
  }
  const l = creerListes(outils)
  const r = l.routes
  const moi = { id: 1 }
  const autre = { id: 2 }
  assert.deepEqual((await r['GET decouverte/liste']([], {}, null, moi)).titres, [])
  const csv = `${CSV}2022-01-01,Nosferatu,1922,u\n2022-01-01,Film inconnu,1990,u\n2022-01-01,Bientôt,2027,u\n`
  await r['PUT decouverte/liste']([], { fichier: Buffer.from(csv).toString('base64') }, null, moi)
  await l.fini()
  const e = await r['GET decouverte/liste']([], {}, null, moi)
  assert.deepEqual([e.total, e.reconnus, e.deja, e.enCours], [6, 5, 1, 0])
  assert.deepEqual(e.introuvables, [{ titre: 'Film inconnu', annee: 1990 }])
  // Nosferatu est déjà dans la bibliothèque : il n'est pas proposé.
  assert.deepEqual(e.titres.map((t) => [t.titre, t.dispo.etat]), [['Tigre et Dragon', 'attente'], ['Paprika', 'ok'], ['Le Samouraï', 'attente'], ['Bientôt', 'avenir']])
  assert.deepEqual([...new Set(planifies)].sort(), ['f:146', 'f:4977', 'f:5511'], 'seuls les films sortis sont vérifiés sur les sources')
  assert.deepEqual((await r['GET decouverte/liste']([], {}, null, autre)).titres, [], 'l’autre compte n’a pas de liste')

  // Une liste qui reprend les mêmes films ne redemande rien à Radarr, même après un redémarrage.
  const avant = appels.length
  const l2 = creerListes(outils)
  await l2.routes['PUT decouverte/liste']([], { fichier: Buffer.from('Date,Name,Year\n2020-01-01,Paprika,2006\n2020-01-01,Panne,2001').toString('base64') }, null, autre)
  await l2.fini()
  assert.deepEqual(appels.slice(avant), ['Panne 2001'])
  const e2 = await l2.routes['GET decouverte/liste']([], {}, null, autre)
  assert.deepEqual([e2.reconnus, e2.enCours, e2.introuvables.length], [1, 1, 0], 'Radarr en panne : le titre reste à reconnaître')
  assert.equal((await l2.routes['GET decouverte/liste']([], {}, null, moi)).total, 6)

  await l2.routes['DELETE decouverte/liste']([], {}, null, moi)
  assert.equal((await l2.routes['GET decouverte/liste']([], {}, null, moi)).total, 0)
  await assert.rejects(l2.routes['PUT decouverte/liste']([], { fichier: Buffer.from('a,b').toString('base64') }, null, moi), /watchlist\.csv/)
  await assert.rejects(l2.routes['PUT decouverte/liste']([], { pseudo: 'pas valable!' }, null, moi), /pas valable/)
})

test('liste : suivre un pseudo lit toutes les pages publiques', async () => {
  const pages = {
    '/moi/watchlist/page/1/': '<div data-item-name="Paprika (2006)"></div><a class="next" href="/moi/watchlist/page/2/">',
    '/moi/watchlist/page/2/': '<div data-item-name="Stalker (1979)"></div>',
    '/vide/watchlist/page/1/': '<p>Rien</p>'
  }
  const site = createServer((req, res) => (pages[req.url] ? res.end(pages[req.url]) : res.writeHead(404).end())).listen(0, '127.0.0.1')
  await new Promise((ok) => site.once('listening', ok))
  try {
    const l = creerListes({ radarr: async () => [], films: async () => [], planifier: () => {}, dispoDe: () => null, controleFilm: () => {}, letterboxd: `http://127.0.0.1:${site.address().port}`, pause: 0 })
    const e = await l.routes['PUT decouverte/liste']([], { pseudo: '@moi' }, null, null)
    assert.deepEqual([e.total, e.pseudo], [2, 'moi'])
    await assert.rejects(l.routes['PUT decouverte/liste']([], { pseudo: 'personne' }, null, null), /n’existe pas/)
    await assert.rejects(l.routes['PUT decouverte/liste']([], { pseudo: 'vide' }, null, null), /vide, ou privée/)
    await l.fini()
  } finally {
    site.close()
  }
})

test('liste : la route répond par l’application, la bibliothèque n’est pas reproposée', async () => {
  const appli = await demarrer()
  try {
    const appel = async (methode, chemin, corps) => {
      const r = await fetch(`${appli.base}/api/${chemin}`, { method: methode, headers: { 'X-Seance': '1', 'Content-Type': 'application/json' }, body: corps && JSON.stringify(corps) })
      return r.json()
    }
    const csv = 'Date,Name,Year,Letterboxd URI\n2024-01-01,Paprika,2006,u\n2024-01-02,Nosferatu,1922,u\n2024-01-03,Film de rien,1990,u\n'
    let e = await appel('PUT', 'decouverte/liste', { fichier: Buffer.from(csv).toString('base64') })
    for (let i = 0; i < 100 && e.enCours; i++) {
      await new Promise((ok) => setTimeout(ok, 30))
      e = await appel('GET', 'decouverte/liste')
    }
    assert.deepEqual([e.total, e.reconnus, e.deja, e.introuvables.map((t) => t.titre)], [3, 2, 1, ['Film de rien']])
    assert.deepEqual(e.titres.map((t) => t.titre), ['Paprika'])
  } finally {
    appli.fermer()
  }
})

test('liste : un compte ordinaire gère la sienne', async () => {
  const outils = { gerable: () => false, titreDe: async () => 0 }
  for (const m of ['GET', 'PUT', 'DELETE']) await verifierDroit({ id: 2, admin: false }, m, 'decouverte/liste', null, outils)
  await assert.rejects(verifierDroit({ id: 2, admin: false }, 'POST', 'decouverte/liste', null, outils), /administrateur/)
})
