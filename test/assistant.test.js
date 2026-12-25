import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { request } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { creerAssistant, lireEtat, lireReponses } from '../installation/assistant/serveur.mjs'

const CLE = 'a'.repeat(43) + '='
const base = { media: './media', domaine: '', jellyfin: false, reseau: false, vpn: false, cle: '', brancher: false }

test('assistant : réponses vérifiées comme le script les veut', () => {
  assert.deepEqual(lireReponses(base), { media: './media', domaine: '', jellyfin: 'non', reseau: '', vpn: 'non', cle: '', brancher: 'non' })
  assert.equal(lireReponses({ ...base, domaine: 'https://Films.Exemple.fr/' }).domaine, 'films.exemple.fr')
  assert.equal(lireReponses({ ...base, vpn: true, cle: `PrivateKey = ${CLE}\n` }).cle, CLE)
  assert.equal(lireReponses({ ...base, cle: CLE }).cle, '', 'sans VPN, la clé ne sort pas')
  assert.equal(lireReponses({ ...base, vpn: true }, { cleVpn: true }).cle, '', 'clé déjà enregistrée')
  // Jamais Jellyfin ouvert au réseau quand la machine est sur Internet.
  assert.equal(lireReponses({ ...base, jellyfin: true, reseau: true }).reseau, 'oui')
  assert.equal(lireReponses({ ...base, jellyfin: true, reseau: true }, { publique: true }).reseau, '')
  assert.equal(lireReponses({ ...base, jellyfin: true, reseau: true, domaine: 'a.fr' }).reseau, '')
  for (const mauvais of [{ media: '/' }, { media: 'a:b' }, { media: 'a\nb' }, { media: '' }, { domaine: 'x' }, { domaine: 'a.fr; rm' }, { vpn: true }, { vpn: true, cle: 'x' }])
    assert.throws(() => lireReponses({ ...base, ...mauvais }), JSON.stringify(mauvais))
})

test('assistant : l’état rendu par le script', () => {
  const e = lireEtat('fini\nadresse=http://127.0.0.1:7900\ncode=ABCD-EFGH\n\n\u001b[1mUn\u001b[0m\n10%\r100%\n\nDeux\n')
  assert.deepEqual(e, { phase: 'fini', resultat: { adresse: 'http://127.0.0.1:7900', code: 'ABCD-EFGH' }, journal: 'Un\n100%\n\nDeux' })
})

test('assistant : la page seule sans le lien complet, puis les réponses au script une seule fois', async (t) => {
  const dossier = mkdtempSync(join(tmpdir(), 'assistant-'))
  const s = creerAssistant({ cle: 'secret', faits: { media: './media' }, dossier, page: '<p>page</p>' })
  await new Promise((ok) => s.listen(0, '127.0.0.1', ok))
  t.after(() => (s.closeAllConnections(), s.close(), rmSync(dossier, { recursive: true, force: true })))
  const { port } = s.address()
  const api = async (methode, chemin, corps, cle = 'secret') => {
    const r = await fetch(`http://127.0.0.1:${port}${chemin}`, { method: methode, headers: { 'X-Cle': cle }, body: corps && JSON.stringify(corps) })
    return { statut: r.status, corps: await r.json() }
  }
  assert.equal((await fetch(`http://127.0.0.1:${port}/`)).status, 200)
  for (const cle of ['', 'autres', 'secre']) assert.equal((await api('GET', '/api/etat', null, cle)).statut, 401)
  assert.equal(await new Promise((ok) => request({ port, host: '127.0.0.1', path: '/', headers: { Host: 'pirate.test' } }, (r) => ok(r.resume().statusCode)).end()), 403)
  assert.equal((await api('GET', '/api/etat')).corps.phase, 'questions')
  assert.deepEqual((await api('POST', '/api/installer', { ...base, domaine: 'non' })).corps.champ, 'domaine')
  assert.ok(!existsSync(join(dossier, 'reponses')))
  assert.equal((await api('POST', '/api/installer', { ...base, media: '/mnt/mes films' })).statut, 200)
  assert.match(readFileSync(join(dossier, 'reponses'), 'utf8'), new RegExp(`^media=${Buffer.from('/mnt/mes films').toString('base64')}$`, 'm'))
  assert.equal((await api('POST', '/api/installer', base)).statut, 409)
  // Échec : on peut corriger et recommencer.
  writeFileSync(join(dossier, 'etat'), 'erreur\nmessage=raté\n\njournal\n')
  assert.equal((await api('GET', '/api/etat')).corps.resultat.message, 'raté')
  assert.equal((await api('POST', '/api/installer', base)).statut, 200)
})
