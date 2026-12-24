import assert from 'node:assert/strict'
import { request } from 'node:http'
import test from 'node:test'
import { demarrer } from './faux.js'

test('téléphone : fermé par défaut, code, session, routes du PC refusées, nouveau code', async (t) => {
  const s = await demarrer({ port: 0 })
  t.after(() => s.fermer())
  const appel = async (base, methode, chemin, corps, cookie) => {
    const r = await fetch(`${base}/api/${chemin}`, { method: methode, headers: { 'X-Seance': '1', ...(cookie && { Cookie: cookie }) }, body: corps && JSON.stringify(corps) })
    return { statut: r.status, corps: await r.json(), cookie: r.headers.get('set-cookie') }
  }
  await assert.rejects(fetch(s.telephone), 'le port ne doit pas écouter tant que l’accès est coupé')

  const { corps: a } = await appel(s.base, 'PUT', 'acces', { actif: true })
  assert.equal(s.pareFeu.ouverte, true)
  assert.match(a.code, /^\d{8}$/)
  assert.equal((await appel(s.telephone, 'GET', 'etat')).statut, 401)
  assert.equal((await appel(s.telephone, 'POST', 'connexion', { code: 'nimporte' })).statut, 401)

  const bon = await appel(s.telephone, 'POST', 'connexion', { code: `${a.code.slice(0, 4)} ${a.code.slice(4)}` })
  assert.equal(bon.statut, 200)
  assert.match(bon.cookie, /HttpOnly; SameSite=Strict/)
  const cookie = bon.cookie.split(';')[0]
  assert.equal((await appel(s.telephone, 'GET', 'etat', undefined, cookie)).statut, 200)
  for (const [m, c] of [['GET', 'systeme/identifiants'], ['GET', 'acces'], ['PUT', 'acces'], ['POST', 'acces/code']])
    assert.equal((await appel(s.telephone, m, c, m === 'GET' ? undefined : {}, cookie)).statut, 403, `${m} ${c}`)

  // Un nom détourné (DNS rebinding) est refusé avant tout.
  const statut = await new Promise((ok) => request(`${s.telephone}/`, { headers: { Host: 'pirate.test' } }, (r) => ok(r.statusCode)).end())
  assert.equal(statut, 403)

  await appel(s.base, 'POST', 'acces/code', {})
  assert.equal((await appel(s.telephone, 'GET', 'etat', undefined, cookie)).statut, 401, 'les anciens appareils sont oubliés')

  for (let i = 0; i < 5; i++) await appel(s.telephone, 'POST', 'connexion', { code: '1' })
  assert.equal((await appel(s.telephone, 'POST', 'connexion', { code: '1' })).statut, 429)

  await appel(s.base, 'PUT', 'acces', { actif: false })
  await assert.rejects(fetch(s.telephone))
})
