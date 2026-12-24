import assert from 'node:assert/strict'
import test from 'node:test'
import { demarrer } from './faux.js'

const appel = async (base, methode, chemin, corps, entetes = {}) => {
  const r = await fetch(`${base}/api/${chemin}`, { method: methode, headers: { 'X-Seance': '1', ...entetes }, body: corps && JSON.stringify(corps) })
  return { statut: r.status, corps: await r.json() }
}

async function monter(t) {
  const s = await demarrer()
  t.after(() => s.fermer())
  // Les cartes que le système dit montées : celles que le test laisse dans la liste de qBittorrent.
  s.config.cartesReseau = () => Object.fromEntries(s.d.cartes.map((c) => [c.name, []]))
  const { creerApplication } = await import('../serveur/application.js')
  const { creerServeur } = await import('../serveur/http.js')
  const { creerQb } = await import('../serveur/qbittorrent.js')
  const qb = creerQb(s.qbittorrent, { lire: async () => ({ utilisateur: 'admin', motDePasse: 'bon' }) })
  const application = creerApplication(s.config, qb)
  const serveur = creerServeur(application, { sansCompte: true })
  await new Promise((ok) => serveur.listen(0, '127.0.0.1', ok))
  t.after(() => (serveur.closeAllConnections(), serveur.close()))
  return { ...s, application, base: `http://127.0.0.1:${serveur.address().port}` }
}

test('VPN : qBittorrent attaché à sa carte, jamais détaché quand elle tombe', async (t) => {
  const s = await monter(t)
  s.d.cartes.push(...['Ethernet 7', 'Tailscale', 'Hamachi', 'Connexion au réseau local* 1', 'vEthernet (WSL)'].map((name, i) => ({ name, value: `x_${i}` })))
  const avant = (await appel(s.base, 'GET', 'vpn')).corps
  assert.deepEqual(avant.cartes, [{ nom: 'ProtonVPN', proton: true }], 'le Wi-Fi n’est pas proposé')
  assert.equal((await appel(s.base, 'PUT', 'vpn', { carte: 'Wi-Fi' })).statut, 400)
  assert.equal((await appel(s.base, 'PUT', 'vpn', {})).statut, 400)

  assert.equal((await appel(s.base, 'PUT', 'vpn', { carte: 'ProtonVPN' })).corps.connecte, true)
  assert.equal(s.d.carteLiee, 'ppp_7')

  // Le VPN tombe : la carte disparaît, qBittorrent y reste attaché.
  s.d.cartes = s.d.cartes.filter((c) => c.name !== 'ProtonVPN')
  await s.application.vpn.verifier()
  assert.equal(s.d.carteLiee, 'ppp_7')
  assert.deepEqual(s.application.vpn.resume(), { connecte: false })
  // Détaché à la main pendant la coupure : Séance le rattache.
  s.d.carteLiee = ''
  await s.application.vpn.verifier()
  assert.equal(s.d.carteLiee, 'ppp_7')

  // Proton change de protocole, donc de carte : Séance suit.
  s.d.cartes.push({ name: 'ProtonVPN TUN', value: 'ethernet_9' })
  await s.application.vpn.verifier()
  assert.equal(s.d.carteLiee, 'ethernet_9')
  assert.equal((await appel(s.base, 'GET', 'vpn')).corps.carte, 'ProtonVPN TUN')

  assert.equal((await appel(s.base, 'PUT', 'vpn', { carte: null })).corps.carte, null)
  assert.equal(s.d.carteLiee, '')
  await s.application.vpn.verifier()
  assert.equal(s.d.carteLiee, '')
})

test('VPN : réglé seulement depuis le PC', async (t) => {
  const s = await demarrer()
  t.after(() => s.fermer())
  const { corps: a } = await appel(s.base, 'PUT', 'acces', { actif: true })
  const c = await fetch(`${s.telephone}/api/connexion`, { method: 'POST', headers: { 'X-Seance': '1' }, body: JSON.stringify({ code: a.code }) })
  const loin = await appel(s.telephone, 'PUT', 'vpn', { carte: null }, { Cookie: c.headers.get('set-cookie').split(';')[0] })
  assert.equal(loin.statut, 403)
})
