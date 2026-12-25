// Le compte : création, connexion, clés d'accès, sessions, limites d'essais, et la porte d'Internet.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { createHash, generateKeyPairSync, randomBytes, sign } from 'node:crypto'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { request } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { creerFreins, reseauDe } from '../serveur/compte/freins.js'
import { base32, codeTotp, pasDe, verifierTotp } from '../serveur/compte/totp.js'
import { lireConfig } from '../serveur/config.js'
import { creerServeur } from '../serveur/http.js'
import { demarrer } from './faux.js'

const MDP = 'une phrase assez longue 42 é'
const DOMAINE = 'films.exemple.fr'
const MINUTE = 60_000
const JOUR = 24 * 60 * MINUTE

/** Un navigateur : garde ses cookies, et passe par le relais si on lui donne un domaine. */
function navigateur(base, { domaine = null, ip = '203.0.113.9', entetes = {} } = {}) {
  const biscuits = new Map()
  const n = {
    biscuits,
    derniersCookies: [],
    origine: domaine ? `https://${domaine}` : base,
    appel: (methode, chemin, corps, plus = {}) =>
      new Promise((ok, non) => {
        const envoi = corps === undefined ? '' : typeof corps === 'string' ? corps : JSON.stringify(corps)
        const r = request(`${base}/${chemin.startsWith('/') ? chemin.slice(1) : `api/${chemin}`}`, {
          method: methode,
          headers: {
            'X-Seance': '1',
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0) Chrome/140.0 Safari/537.36',
            ...(domaine && { Host: domaine, 'X-Forwarded-For': ip, 'X-Forwarded-Proto': 'https' }),
            ...(methode !== 'GET' && { Origin: n.origine, 'Content-Length': Buffer.byteLength(envoi) }),
            ...(biscuits.size && { Cookie: [...biscuits].map(([k, v]) => `${k}=${v}`).join('; ') }),
            ...entetes,
            ...plus
          }
        }, async (rep) => {
          let t = ''
          for await (const m of rep) t += m
          n.derniersCookies = rep.headers['set-cookie'] ?? []
          for (const c of n.derniersCookies) {
            const [, nom, valeur] = /^([^=]+)=([^;]*)/.exec(c)
            if (/Max-Age=0(;|$)/.test(c)) biscuits.delete(nom)
            else biscuits.set(nom, valeur)
          }
          let corps = null
          try {
            corps = JSON.parse(t)
          } catch {
            // une page
          }
          ok({ statut: rep.statusCode, corps, entetes: rep.headers })
        })
        r.on('error', non)
        r.end(envoi)
      })
  }
  return n
}

const b32 = (t) => {
  const bits = [...t.replace(/ /g, '')].map((c) => 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'.indexOf(c).toString(2).padStart(5, '0')).join('')
  return Buffer.from(bits.match(/.{8}/g).map((x) => parseInt(x, 2)))
}

/** Une Séance avec une horloge qu'on avance à la main. */
async function monde(t, options = {}) {
  const temps = { date: Date.parse('2026-12-25T10:00:00Z') }
  const s = await demarrer({ ...options, compte: { horloge: () => temps.date, ...options.compte } })
  t.after(() => s.fermer())
  const m = { s, temps, secret: null, secours: [] }
  /** Un code neuf : chaque pas de 30 secondes n'en donne qu'un. */
  m.code = () => {
    temps.date += 30_000
    return codeTotp(m.secret, pasDe(temps.date))
  }
  /** Crée le compte, puis active le code du téléphone (sauf codes: false). */
  m.creer = async (n, { codes = true, ...plus } = {}) => {
    const r = await n.appel('POST', 'compte/creer', { ...plus, motDePasse: MDP })
    if (!codes) return r
    const cookies = n.derniersCookies
    const p = (await n.appel('POST', 'compte/codes/preparer', {})).corps
    m.secret = b32(p.secret)
    m.secours = (await n.appel('PUT', 'compte/codes', { ticket: p.ticket, motDePasse: MDP, code: m.code() })).corps.secours
    n.derniersCookies = cookies
    return r
  }
  m.entrer = (n, plus = {}) => n.appel('POST', 'session/ouvrir', { motDePasse: MDP, code: m.code(), ...plus })
  return m
}

/** Un téléphone qui garde une clé d'accès. */
function appareil(rpId, type = 'ec') {
  const paire = type === 'ec' ? generateKeyPairSync('ec', { namedCurve: 'prime256v1' }) : type === 'ed25519' ? generateKeyPairSync('ed25519') : generateKeyPairSync('rsa', { modulusLength: 2048 })
  const id = randomBytes(32)
  const alg = { ec: -7, ed25519: -8, rsa: -257 }[type]
  const a = { id: id.toString('base64url'), compteur: 0, drapeaux: 0x05 }
  const donnees = (drapeaux, suite = Buffer.alloc(0)) => {
    const c = Buffer.alloc(4)
    c.writeUInt32BE(a.compteur)
    return Buffer.concat([createHash('sha256').update(rpId).digest(), Buffer.from([drapeaux]), c, suite])
  }
  const client = (type, challenge, origin, plus) => Buffer.from(JSON.stringify({ type, challenge, origin, crossOrigin: false, ...plus }))
  a.creer = (defi, origine) => {
    const l = Buffer.alloc(2)
    l.writeUInt16BE(id.length)
    return { id: a.id, client: client('webauthn.create', defi, origine).toString('base64url'), appareil: donnees(a.drapeaux | 0x40, Buffer.concat([Buffer.alloc(16), l, id, Buffer.from('a0', 'hex')])).toString('base64url'), cle: paire.publicKey.export({ type: 'spki', format: 'der' }).toString('base64url'), alg }
  }
  a.signer = (defi, origine, plus) => {
    const c = client('webauthn.get', defi, origine, plus)
    const d = donnees(a.drapeaux)
    const signature = sign(type === 'ed25519' ? null : 'sha256', Buffer.concat([d, createHash('sha256').update(c).digest()]), paire.privateKey)
    return { id: a.id, client: c.toString('base64url'), appareil: d.toString('base64url'), signature: signature.toString('base64url') }
  }
  return a
}

test('codes à usage unique : les valeurs de la RFC 6238, une fois chacun', () => {
  const secret = Buffer.from('12345678901234567890')
  assert.equal(base32(secret), 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ')
  for (const [s, code] of [[59, '287082'], [1111111109, '081804'], [1234567890, '005924'], [20000000000, '353130']]) assert.equal(codeTotp(secret, pasDe(s * 1000)), code)
  assert.equal(verifierTotp(secret, '287082', 0, 59_000), 1)
  assert.equal(verifierTotp(secret, '287082', 0, 89_000), 1, 'un pas de retard')
  assert.equal(verifierTotp(secret, '287082', 1, 59_000), null, 'déjà utilisé')
  assert.equal(verifierTotp(secret, '287082', 0, 179_000), null, 'trop vieux')
  assert.equal(verifierTotp(secret, '28708', 0, 59_000), null)
})

test('essais : par adresse, en tout, et un appareil connu garde sa place', () => {
  assert.equal(reseauDe('203.0.113.9'), '203.0.113.9')
  assert.equal(reseauDe('2001:db8:1:2:aaaa::1'), reseauDe('2001:db8:1:2:bbbb:0:0:9'))
  assert.notEqual(reseauDe('2001:db8:1:2::1'), reseauDe('2001:db8:1:3::1'))
  let date = 0
  const f = creerFreins(() => date)
  for (let i = 0; i < 5; i++) assert.ok(f.prendre({ ip: '1.1.1.1' }))
  assert.equal(f.prendre({ ip: '1.1.1.1' }), null)
  for (let i = 0; i < 45; i++) assert.ok(f.prendre({ ip: `2.2.2.${i}` }))
  assert.equal(f.prendre({ ip: '3.3.3.3' }), null, 'trop d’essais en tout')
  assert.ok(f.prendre({ ip: '3.3.3.3', appareil: 'connu' }))
  assert.ok(f.prendre({ ip: '3.3.3.3', famille: 'cle' }), 'une clé d’accès reste possible')
  date = 15 * MINUTE
  f.prendre({ ip: '1.1.1.1' })()
  for (let i = 0; i < 5; i++) assert.ok(f.prendre({ ip: '1.1.1.1' }), 'l’essai réussi a été rendu')
})

test('aucun serveur ne s’ouvre sans contrôle', () => {
  assert.throws(() => creerServeur({}), /sans contrôle/)
  assert.throws(() => creerServeur({}, { sansCompte: true, domaine: DOMAINE }), /compte/)
})

test('sans compte rien ne répond ; création, connexion, déconnexion', async (t) => {
  const m = await monde(t)
  const n = navigateur(m.s.base)
  assert.deepEqual((await n.appel('GET', 'session')).corps, { etape: 'creer', code: false })
  for (const [methode, chemin] of [['GET', 'etat'], ['GET', 'systeme/identifiants'], ['POST', 'systeme/installer'], ['PUT', 'acces'], ['GET', 'compte'], ['POST', 'compte/secours'], ['DELETE', 'compte/sessions'], ['GET', 'nimporte']]) {
    const r = await n.appel(methode, chemin, methode === 'GET' ? undefined : {})
    assert.deepEqual([r.statut, r.corps.mode], [401, 'compte'], chemin)
  }
  assert.equal((await n.appel('GET', '/fichier/films/1')).statut, 401)
  assert.equal((await n.appel('POST', 'session/ouvrir', { motDePasse: MDP, code: '123456' })).statut, 409)

  for (const motDePasse of ['court', 'aaaaaaaaaaaaaaaa', 'motdepasse1234567', undefined, { a: 1 }]) assert.equal((await n.appel('POST', 'compte/creer', { motDePasse })).statut, 400)
  assert.equal((await n.appel('GET', 'session')).corps.etape, 'creer')

  assert.equal((await m.creer(n, { rester: true })).statut, 200)
  assert.equal(new Set(m.secours).size, 10)
  assert.equal((await n.appel('GET', 'etat')).statut, 200)
  assert.equal((await n.appel('GET', 'session')).corps.etape, 'ouverte')
  assert.equal((await n.appel('POST', 'compte/creer', { motDePasse: MDP })).statut, 409, 'pas de second compte')

  // Rien dans les fichiers ne permet d'entrer.
  const fichier = readFileSync(join(m.s.config.media, 'compte', 'compte.json'), 'utf8')
  for (const x of [MDP, base32(m.secret), m.secret.toString('base64url'), m.secret.toString('hex'), m.secours[0], m.secours[0].replaceAll('-', ''), n.biscuits.get('seance-compte'), n.biscuits.get('seance-appareil')]) assert.ok(x && !fichier.includes(x))

  const ancien = new Map(n.biscuits)
  assert.equal((await n.appel('POST', 'session/fermer', {})).statut, 200)
  assert.equal(n.biscuits.has('seance-compte'), false)
  for (const [k, v] of ancien) n.biscuits.set(k, v)
  assert.equal((await n.appel('GET', 'etat')).statut, 401, 'le cookie d’avant ne vaut plus rien')
})

test('mot de passe seul : il suffit, mais il est exigé ; le code du téléphone s’active et se désactive', async (t) => {
  const m = await monde(t)
  const n = navigateur(m.s.base)
  assert.equal((await m.creer(n, { codes: false })).statut, 200)
  assert.equal((await n.appel('GET', 'compte')).corps.codes, false)
  assert.equal((await n.appel('POST', 'compte/secours', {})).statut, 409)

  const autre = navigateur(m.s.base)
  assert.equal((await autre.appel('GET', 'session')).corps.codes, false)
  for (const corps of [{}, { motDePasse: '' }, { motDePasse: 'pas le bon du tout' }, { code: '000000' }]) assert.equal((await autre.appel('POST', 'session/ouvrir', corps)).statut, 401)
  assert.equal((await autre.appel('GET', 'etat')).statut, 401)
  assert.equal((await autre.appel('POST', 'session/ouvrir', { motDePasse: MDP })).statut, 200)

  // Confirmer un réglage sensible, et changer le mot de passe, sans code.
  m.temps.date += 11 * MINUTE
  assert.equal((await n.appel('POST', 'session/confirmer', { motDePasse: 'pas le bon du tout' })).statut, 401)
  assert.equal((await n.appel('POST', 'session/confirmer', { motDePasse: MDP })).statut, 200)
  const nouveau = 'un autre secret bien long'
  assert.equal((await n.appel('PUT', 'compte/mot-de-passe', { motDePasse: MDP, nouveau })).statut, 200)
  assert.equal((await autre.appel('POST', 'session/ouvrir', { motDePasse: MDP })).statut, 401)

  // Activé : le mot de passe ne suffit plus. Désactivé : il suffit de nouveau.
  const p = (await n.appel('POST', 'compte/codes/preparer', {})).corps
  assert.match(p.uri, /^otpauth:\/\/totp\/S%C3%A9ance\?secret=[A-Z2-7]{32}&issuer=/)
  m.secret = b32(p.secret)
  assert.equal((await n.appel('PUT', 'compte/codes', { ticket: p.ticket, motDePasse: nouveau, code: '000000' })).statut, 400)
  assert.equal((await n.appel('PUT', 'compte/codes', { ticket: p.ticket, motDePasse: nouveau, code: m.code() })).corps.secours.length, 10)
  m.temps.date += 16 * MINUTE
  assert.equal((await autre.appel('POST', 'session/ouvrir', { motDePasse: nouveau })).statut, 401)
  assert.equal((await m.entrer(autre, { motDePasse: nouveau })).statut, 200)
  assert.equal((await autre.appel('DELETE', 'compte/codes')).statut, 200)
  assert.equal((await navigateur(m.s.base).appel('POST', 'session/ouvrir', { motDePasse: nouveau })).statut, 200)
})

test('connexion : les deux ensemble, un code une seule fois, codes de secours', async (t) => {
  const m = await monde(t)
  await m.creer(navigateur(m.s.base))
  const n = navigateur(m.s.base)
  const faux = await n.appel('POST', 'session/ouvrir', { motDePasse: 'pas le bon du tout', code: m.code() })
  const code = m.code()
  const mauvais = await n.appel('POST', 'session/ouvrir', { motDePasse: MDP, code: '000000' })
  assert.deepEqual([faux.statut, faux.corps], [mauvais.statut, mauvais.corps], 'la réponse ne dit pas lequel est faux')
  assert.equal(faux.statut, 401)

  const [a, b] = await Promise.all([navigateur(m.s.base), navigateur(m.s.base)].map((x) => x.appel('POST', 'session/ouvrir', { motDePasse: MDP, code })))
  assert.deepEqual([a.statut, b.statut].sort(), [200, 401], 'deux demandes en même temps : le code ne sert qu’une fois')

  const secours = m.secours[3].toLowerCase()
  const r = await navigateur(m.s.base).appel('POST', 'session/ouvrir', { motDePasse: MDP, code: secours })
  assert.deepEqual([r.statut, r.corps.secours], [200, 9])
  assert.equal((await navigateur(m.s.base).appel('POST', 'session/ouvrir', { motDePasse: MDP, code: secours })).statut, 401)
})

test('trop d’essais : bloqué, même avec les bons identifiants ; un appareil connu passe encore', async (t) => {
  const m = await monde(t, { domaine: DOMAINE })
  const chez = navigateur(m.s.internet, { domaine: DOMAINE, ip: '198.51.100.1' })
  await m.creer(chez)
  await chez.appel('POST', 'session/fermer', {})
  // Tous en même temps : la limite tient quand même.
  const rafale = await Promise.all(Array.from({ length: 12 }, () => navigateur(m.s.internet, { domaine: DOMAINE, ip: '203.0.113.66' }).appel('POST', 'session/ouvrir', { motDePasse: 'x'.repeat(20), code: '000000' })))
  assert.equal(rafale.filter((r) => r.statut === 401).length, 5)
  assert.equal(rafale.filter((r) => r.statut === 429).length, 7)
  assert.equal((await m.entrer(navigateur(m.s.internet, { domaine: DOMAINE, ip: '203.0.113.66' }))).statut, 429)

  // Une attaque depuis partout ferme la porte aux inconnus, pas à ton appareil.
  for (let i = 0; i < 45; i++) await navigateur(m.s.internet, { domaine: DOMAINE, ip: `192.0.2.${i}` }).appel('POST', 'session/ouvrir', { motDePasse: 'x'.repeat(20), code: '000000' })
  assert.equal((await m.entrer(navigateur(m.s.internet, { domaine: DOMAINE, ip: '198.51.100.7' }))).statut, 429)
  assert.equal((await m.entrer(chez)).statut, 200)
  const { journal } = (await chez.appel('GET', 'compte')).corps
  assert.equal(journal[0].type, 'connexion')
  assert.ok(journal.some((e) => e.type === 'blocage' && e.ip === '203.0.113.66'))
  m.temps.date += 16 * MINUTE
  assert.equal((await m.entrer(navigateur(m.s.internet, { domaine: DOMAINE, ip: '198.51.100.7' }))).statut, 200)
})

test('sessions : durées, liste, fermeture à distance', async (t) => {
  const m = await monde(t)
  const [pc, tel] = [navigateur(m.s.base), navigateur(m.s.base, { entetes: { 'User-Agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_0) Safari/604.1' } })]
  await m.creer(pc)
  assert.ok(pc.derniersCookies.every((c) => /HttpOnly; SameSite=Strict/.test(c)))
  assert.ok(!/Max-Age/.test(pc.derniersCookies[0]), 'sans « rester connecté », le cookie part avec le navigateur')
  await m.entrer(tel, { rester: true })
  assert.match(tel.derniersCookies[0], /Max-Age=2592000/)
  const { sessions } = (await tel.appel('GET', 'compte')).corps
  assert.deepEqual(sessions.map((s) => [s.appareil, s.ici]), [['Safari sur iPhone', true], ['Chrome sur Windows', false]])
  assert.equal((await tel.appel('DELETE', `compte/sessions/${sessions[1].id}`)).statut, 200)
  assert.equal((await pc.appel('GET', 'etat')).statut, 401)
  assert.equal((await tel.appel('GET', 'etat')).statut, 200)

  await m.entrer(pc)
  m.temps.date += 121 * MINUTE
  assert.equal((await pc.appel('GET', 'etat')).statut, 401, 'deux heures sans rien faire')
  assert.equal((await tel.appel('GET', 'etat')).statut, 200)
  // En s'en servant chaque semaine, la session tient, mais pas plus de trente jours.
  for (let i = 0; i < 4; i++) {
    m.temps.date += 6 * JOUR
    assert.equal((await tel.appel('GET', 'etat')).statut, 200)
  }
  m.temps.date += 6 * JOUR
  assert.equal((await tel.appel('GET', 'etat')).statut, 401)
})

test('réglages sensibles : à confirmer après dix minutes, mot de passe et codes changés', async (t) => {
  const m = await monde(t)
  const [n, autre] = [navigateur(m.s.base), navigateur(m.s.base)]
  await m.creer(n)
  await m.entrer(autre)
  m.temps.date += 11 * MINUTE
  for (const [methode, chemin] of [['POST', 'compte/secours'], ['PUT', 'compte/mot-de-passe'], ['POST', 'compte/codes/preparer'], ['PUT', 'compte/codes'], ['DELETE', 'compte/codes'], ['POST', 'compte/cles/defi'], ['POST', 'compte/cles'], ['DELETE', 'compte/cles/abc'], ['GET', 'systeme/identifiants'], ['PUT', 'acces'], ['POST', 'acces/code']]) {
    const r = await n.appel(methode, chemin, methode === 'GET' ? undefined : {})
    assert.deepEqual([r.statut, r.corps.confirmer], [403, true], chemin)
  }
  assert.equal((await n.appel('POST', 'session/confirmer', { motDePasse: MDP, code: '000000' })).statut, 401)
  assert.equal((await n.appel('POST', 'session/confirmer', { motDePasse: MDP, code: m.code() })).statut, 200)
  assert.equal((await n.appel('GET', 'systeme/identifiants')).statut, 200)

  const secours = (await n.appel('POST', 'compte/secours', {})).corps.secours
  assert.equal((await navigateur(m.s.base).appel('POST', 'session/ouvrir', { motDePasse: MDP, code: m.secours[0] })).statut, 401, 'les anciens codes de secours ne valent plus')
  assert.equal((await navigateur(m.s.base).appel('POST', 'session/ouvrir', { motDePasse: MDP, code: secours[0] })).statut, 200)

  // Le mot de passe change : les codes de l'application restent bons, les autres appareils sont déconnectés.
  const nouveau = 'un autre secret bien long'
  assert.equal((await n.appel('PUT', 'compte/mot-de-passe', { motDePasse: 'pas le bon du tout', nouveau })).statut, 400)
  assert.equal((await n.appel('PUT', 'compte/mot-de-passe', { motDePasse: MDP, nouveau: 'court' })).statut, 400)
  assert.equal((await n.appel('PUT', 'compte/mot-de-passe', { motDePasse: MDP, nouveau })).statut, 200)
  assert.equal((await autre.appel('GET', 'etat')).statut, 401)
  assert.equal((await n.appel('GET', 'etat')).statut, 200)
  assert.equal((await m.entrer(autre)).statut, 401)
  assert.equal((await m.entrer(autre, { motDePasse: nouveau })).statut, 200)

  // L'application de codes change : l'ancienne ne vaut plus.
  const p = (await n.appel('POST', 'compte/codes/preparer', {})).corps
  assert.equal((await autre.appel('PUT', 'compte/codes', { ticket: p.ticket, motDePasse: nouveau, code: codeTotp(b32(p.secret), pasDe(m.temps.date)) })).statut, 400, 'le ticket d’une autre session')
  const ancien = m.secret
  m.secret = b32(p.secret)
  assert.equal((await n.appel('PUT', 'compte/codes', { ticket: p.ticket, motDePasse: nouveau, code: m.code() })).statut, 200)
  assert.equal((await autre.appel('GET', 'etat')).statut, 401)
  m.temps.date += 16 * MINUTE
  assert.equal((await autre.appel('POST', 'session/ouvrir', { motDePasse: nouveau, code: codeTotp(ancien, pasDe(m.temps.date)) })).statut, 401)
  assert.equal((await m.entrer(autre, { motDePasse: nouveau })).statut, 200)
})

test('clés d’accès : ajout, connexion, et tout ce qui doit être refusé', async (t) => {
  const m = await monde(t, { domaine: DOMAINE })
  const n = navigateur(m.s.internet, { domaine: DOMAINE })
  await m.creer(n)
  assert.equal((await navigateur(m.s.base).appel('POST', 'session/cle/defi', {})).statut, 400, '127.0.0.1 n’est pas un nom')
  const origine = `https://${DOMAINE}`
  const defiAjout = async () => (await n.appel('POST', 'compte/cles/defi', {})).corps.defi

  const cles = ['ec', 'ed25519', 'rsa'].map((x) => appareil(DOMAINE, x))
  for (const a of cles) assert.equal((await n.appel('POST', 'compte/cles', { nom: 'Mon téléphone', reponse: a.creer(await defiAjout(), origine) })).statut, 200)
  assert.equal((await n.appel('POST', 'compte/cles', { reponse: cles[0].creer(await defiAjout(), origine) })).statut, 409)
  const pirate = appareil('pirate.test')
  assert.equal((await n.appel('POST', 'compte/cles', { reponse: pirate.creer(await defiAjout(), origine) })).statut, 401)
  assert.equal((await n.appel('POST', 'compte/cles', { reponse: appareil(DOMAINE).creer(await defiAjout(), 'https://pirate.test') })).statut, 401)

  let ip = 0
  const visiteur = () => navigateur(m.s.internet, { domaine: DOMAINE, ip: `198.51.100.${++ip}` })
  const essayer = async (faire) => {
    const v = visiteur()
    const { defi } = (await v.appel('POST', 'session/cle/defi', {})).corps
    return (await v.appel('POST', 'session/cle', { reponse: faire(defi) })).statut
  }
  assert.equal((await visiteur().appel('GET', 'session')).corps.cle, true)
  for (const a of cles) assert.equal(await essayer((d) => a.signer(d, origine)), 200)

  const [a] = cles
  assert.equal(await essayer((d) => a.signer(d, 'https://films-exemple.fr')), 401, 'une fausse page')
  assert.equal(await essayer((d) => a.signer(d, origine, { crossOrigin: true })), 401, 'une page intégrée')
  assert.equal(await essayer((d) => ({ ...appareil(DOMAINE).signer(d, origine), id: a.id })), 401, 'une autre clé')
  assert.equal(await essayer((d) => appareil(DOMAINE).signer(d, origine)), 401, 'une clé inconnue')
  assert.equal(await essayer((d) => ({ ...a.signer(d, origine), signature: 'AAAA' })), 401)
  assert.equal(await essayer(() => a.signer(randomBytes(56).toString('base64url'), origine)), 400, 'un défi inventé')
  assert.equal(await essayer(() => ({})), 400)
  a.drapeaux = 0x01
  assert.equal(await essayer((d) => a.signer(d, origine)), 401, 'ni empreinte, ni visage, ni code')
  a.drapeaux = 0x05

  // Un défi : une fois, cinq minutes, et pour l'usage prévu.
  let defi = (await visiteur().appel('POST', 'session/cle/defi', {})).corps.defi
  const reponse = a.signer(defi, origine)
  assert.equal((await visiteur().appel('POST', 'session/cle', { reponse })).statut, 200)
  assert.equal((await visiteur().appel('POST', 'session/cle', { reponse })).statut, 400, 'rejouée')
  assert.equal(await essayer((d) => ((m.temps.date += 6 * MINUTE), a.signer(d, origine))), 400, 'trop tard')
  defi = (await n.appel('POST', 'session/confirmer/defi', {})).corps.defi
  assert.equal((await visiteur().appel('POST', 'session/cle', { reponse: a.signer(defi, origine) })).statut, 400)

  // Un compteur qui recule : la clé a été copiée.
  a.compteur = 7
  assert.equal(await essayer((d) => a.signer(d, origine)), 200)
  assert.equal(await essayer((d) => a.signer(d, origine)), 401)

  // Confirmer avec la clé, puis la retirer.
  m.temps.date += 11 * MINUTE
  assert.equal((await n.appel('DELETE', `compte/cles/${a.id}`)).corps.confirmer, true)
  defi = (await n.appel('POST', 'session/confirmer/defi', {})).corps.defi
  assert.equal((await n.appel('POST', 'session/confirmer', { reponse: cles[1].signer(defi, origine) })).statut, 200)
  assert.equal((await n.appel('DELETE', `compte/cles/${a.id}`)).statut, 200)
  a.compteur = 9
  assert.equal(await essayer((d) => a.signer(d, origine)), 401)
})

test('Internet : le bon nom, en HTTPS, cookies verrouillés, pages du serveur refusées', async (t) => {
  const m = await monde(t, { domaine: DOMAINE, compte: { exigerCode: true } })
  const n = navigateur(m.s.internet, { domaine: DOMAINE })
  assert.equal((await n.appel('GET', '/', undefined, { Host: 'pirate.test' })).statut, 403)
  assert.equal((await n.appel('GET', '/', undefined, { 'X-Forwarded-Proto': 'http' })).statut, 403)
  assert.equal((await n.appel('GET', '/', undefined, { 'X-Forwarded-For': '' })).statut, 403)
  assert.match((await n.appel('GET', '/')).entetes['strict-transport-security'], /max-age=31536000/)

  // Le premier venu ne crée pas le compte : il faut le code écrit sur le serveur.
  assert.deepEqual((await n.appel('GET', 'session')).corps, { etape: 'creer', code: true })
  assert.equal((await n.appel('POST', 'compte/creer', { motDePasse: MDP, installation: 'AAAA-AAAA-AAAA-AAAA' })).statut, 401)
  assert.equal((await n.appel('POST', 'compte/creer', { motDePasse: MDP })).statut, 401)
  const installation = m.s.compte.codeInstallation()
  assert.match(installation, /^([A-Z2-7]{4}-){3}[A-Z2-7]{4}$/)
  assert.equal((await m.creer(n, { installation: installation.toLowerCase() })).statut, 200)
  assert.ok(n.derniersCookies.length === 2 && n.derniersCookies.every((c) => /^__Host-seance-\w+=[\w-]{43}; Path=\/; HttpOnly; SameSite=Strict; Secure/.test(c)))

  assert.equal((await n.appel('GET', 'etat')).statut, 200)
  for (const c of ['systeme/identifiants', 'acces', 'vpn']) assert.equal((await n.appel('GET', c)).statut, 403, c)

  // Une demande venue d'un autre site, même avec les cookies.
  assert.equal((await n.appel('POST', 'vitesse', { limite: 0 }, { Origin: 'https://pirate.test' })).statut, 403)
  assert.equal((await n.appel('POST', 'vitesse', { limite: 0 }, { 'Sec-Fetch-Site': 'cross-site' })).statut, 403)
  assert.equal((await n.appel('POST', 'session/fermer', {}, { Origin: 'null' })).statut, 403)
  assert.equal((await n.appel('POST', 'session/ouvrir', 'x'.repeat(30_000))).statut, 413)
  assert.equal((await n.appel('POST', 'session/ouvrir', 'null')).statut, 400)

  // L'adresse comptée est celle que le relais a vue, pas celle que le visiteur prétend avoir.
  const menteur = navigateur(m.s.internet, { domaine: DOMAINE })
  const statuts = []
  for (let i = 0; i < 6; i++) statuts.push((await menteur.appel('POST', 'session/ouvrir', { motDePasse: 'x'.repeat(20), code: '1' }, { 'X-Forwarded-For': `10.0.0.${i}, 203.0.113.80` })).statut)
  assert.deepEqual(statuts, [401, 401, 401, 401, 401, 429])
})

test('fichier abîmé : fermé, pas remis à zéro ; commande de secours', async (t) => {
  const m = await monde(t)
  const n = navigateur(m.s.base)
  await m.creer(n)
  const dossier = join(m.s.config.media, 'compte')
  const bon = readFileSync(join(dossier, 'compte.json'), 'utf8')
  t.mock.method(console, 'error', () => {})
  writeFileSync(join(dossier, 'compte.json'), '{"vers')
  assert.equal((await n.appel('GET', 'session')).statut, 500)
  assert.equal((await n.appel('GET', 'etat')).statut, 500)
  assert.equal((await n.appel('POST', 'compte/creer', { motDePasse: MDP })).statut, 500)
  writeFileSync(join(dossier, 'compte.json'), bon)
  assert.equal((await n.appel('GET', 'etat')).statut, 200)

  // Pendant que Séance tourne, depuis un autre processus.
  const secours = (...a) => spawnSync(process.execPath, [join(import.meta.dirname, '..', 'serveur', 'compte', 'secours.js'), ...a], { encoding: 'utf8', env: { ...process.env, SEANCE_DONNEES: dossier, SEANCE_DOCKER: '1' } }).stdout
  assert.match(secours(), /Le compte existe/)
  assert.match(secours('effacer'), /Compte effacé[\s\S]*Code d’installation : [A-Z2-7-]{19}/)
  assert.equal((await n.appel('GET', 'etat')).statut, 401)
  assert.equal((await n.appel('GET', 'session')).corps.etape, 'creer')
})

test('nom de domaine : compris ou refusé', () => {
  const lire = (d) => lireConfig({ SEANCE_DOCKER: '1', SEANCE_DOMAINE: d, SEANCE_DONNEES: mkdtempSync(join(tmpdir(), 'seance-')) }).docker.domaine
  assert.equal(lire(''), null)
  assert.equal(lire(' https://Films.Exemple.fr/ '), DOMAINE)
  for (const d of ['192.168.1.20', 'localhost', 'films.exemple.fr:8443', 'films.exemple.fr/x', 'a b.fr', '-a.fr']) assert.throws(() => lire(d), /SEANCE_DOMAINE/, d)
})

test('ce que l’interface demande seule (livraisons) ne retient pas une session que personne ne touche', async (t) => {
  const m = await monde(t, { docker: { jellyfin: false } })
  const n = navigateur(m.s.base)
  await m.creer(n)
  m.temps.date += 110 * MINUTE
  assert.equal((await n.appel('GET', 'livraisons?films=1')).statut, 200)
  m.temps.date += 15 * MINUTE
  assert.equal((await n.appel('GET', 'etat')).statut, 401, 'deux heures sans s’en servir')
})

test('la route des livraisons demande le compte', async (t) => {
  const m = await monde(t, { docker: { jellyfin: false } })
  await m.creer(navigateur(m.s.base))
  assert.equal((await navigateur(m.s.base).appel('GET', 'livraisons?films=1')).statut, 401)
})
