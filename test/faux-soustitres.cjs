// Remplace outils/sous-titres.js : mêmes demandes, mêmes réponses, sans vidéo ni internet. L'état est gardé à côté de ce fichier copié.
const fs = require('node:fs')
const path = require('node:path')
const ETAT = path.join(__dirname, 'pistes.json')
const [mode, fichier, id, , reste] = process.argv.slice(2)
const p = (index, type, langue, plus) => ({ index, type, langue, titre: '', format: type === 'audio' ? 'eac3' : 'subrip', canaux: type === 'audio' ? 6 : 0, defaut: false, force: false, sourds: false, ...plus })
const lire = () => {
  try {
    return JSON.parse(fs.readFileSync(ETAT, 'utf8'))
  } catch {
    return { taille: 1000, pistes: [p(1, 'audio', 'eng', { defaut: true }), p(2, 'audio', 'fre', { canaux: 2, titre: 'VFF' }), p(3, 'audio', 'ita'), p(4, 'sous-titre', 'eng', { defaut: true, force: true }), p(5, 'sous-titre', 'fre'), p(6, 'sous-titre', 'ger', { sourds: true, titre: 'SDH' })] }
  }
}
const dire = (x) => process.stdout.write(`${JSON.stringify(x)}\n`)
const duree = Number(process.env.FAUX_RECHERCHE) || 20
if (mode === '--pistes') dire(lire())
if (mode === '--chercher') {
  dire({ avance: { trouves: 9, prets: 2 } })
  setTimeout(() => {
    const srt = path.join(__dirname, 'trouve.srt')
    fs.writeFileSync(srt, '1\n00:00:01,000 --> 00:00:02,000\nHola\n')
    const l = reste === 'ukr' ? [] : Array.from({ length: 9 }, (_, i) => ({ id: `site-${reste}-${i}`, source: ['OpenSubtitles', 'YIFY', 'Subf2m'][i % 3], nom: `Un.Film.2020.1080p.BluRay.x264-GROUPE${i}`, calage: 0.94 - i * 0.07, sourds: i === 2, auto: i === 4, exact: i === 0, fichier: srt, decalage: 1.5, vitesse: 1 }))
    dire({ resultats: l })
  }, duree)
}
if (mode === '--appliquer') {
  const d = JSON.parse(fs.readFileSync(reste, 'utf8'))
  const e = lire()
  const lu = d.ajouts.map((a) => ({ ...a, texte: fs.readFileSync(a.fichier, 'utf8') }))
  fs.writeFileSync(ETAT, JSON.stringify({ taille: e.taille + 1, demande: { ...d, ajouts: lu }, pistes: [...e.pistes.filter((x) => d.pistes.find((v) => v.index === x.index).garder).map((x) => ({ ...x, defaut: d.pistes.find((v) => v.index === x.index).defaut })), ...d.ajouts.map((a) => p(0, 'sous-titre', a.langue, { defaut: a.defaut }))].map((x, i) => ({ ...x, index: i + 1 })) }))
  for (const a of d.ajouts) if (a.jetable) fs.rmSync(a.fichier)
  fs.rmSync(reste)
  fs.appendFileSync(path.join(process.env.FAUX_JOURNAL || __dirname, 'sous-titres.jsonl'), `${JSON.stringify({ date: new Date().toISOString(), filmId: Number(id), fichier, etat: 'merged', choix: true })}\n`)
}
