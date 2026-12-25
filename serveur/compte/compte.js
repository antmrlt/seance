// Le compte de Séance : un seul utilisateur, un mot de passe (avec, s'il l'active, un code du téléphone), ou une clé d'accès.
// Ce que garde donnees/compte.json ne permet pas de se connecter : le mot de passe est haché (scrypt), le secret des
// codes est chiffré avec une clé tirée du mot de passe, et des sessions et codes de secours il n'y a que l'empreinte.
import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, scrypt, timingSafeEqual } from 'node:crypto'
import { closeSync, existsSync, fsyncSync, mkdirSync, openSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { isIP } from 'node:net'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { Erreur } from '../arr.js'
import { ALGORITHMES, lireNouvelleCle, verifierCle } from './cles.js'
import { creerFreins } from './freins.js'
import { base32, verifierTotp } from './totp.js'

const deriver = promisify(scrypt)
const MINUTE = 60_000
const JOUR = 24 * 60 * MINUTE
/** « Rester connecté » : 30 jours au plus, 7 sans s'en servir. Sinon 12 heures, 2 sans s'en servir. */
const DUREES = { longue: { fin: 30 * JOUR, repos: 7 * JOUR }, courte: { fin: JOUR / 2, repos: 120 * MINUTE } }
/** Après une vraie vérification, les réglages sensibles restent ouverts ce temps-là. */
const VERIFIEE = 10 * MINUTE
const DEFI = 5 * MINUTE
const TICKET = 15 * MINUTE
const NOM = 'Séance'

const empreinte = (t) => createHash('sha256').update(t).digest('base64url')
const egal = (a, b) => {
  const [x, y] = [Buffer.from(a), Buffer.from(b)]
  return x.length === y.length && timingSafeEqual(x, y)
}
const texte = (v, max = 1024) => (typeof v === 'string' && v.length <= max ? v : '')
/** Un code lu et recopié : majuscules, sans espaces ni tirets. */
const recopie = (v) => texte(v, 100).toUpperCase().replace(/[^A-Z0-9]/g, '')
const parQuatre = (t) => t.match(/.{1,4}/g).join('-')

/** Écrit d'un bloc : une coupure de courant laisse l'ancien fichier ou le nouveau, jamais une moitié. */
function ecrireFichier(fichier, contenu) {
  const brouillon = `${fichier}.nouveau`
  const f = openSync(brouillon, 'w', 0o600)
  try {
    writeFileSync(f, contenu)
    fsyncSync(f)
  } finally {
    closeSync(f)
  }
  for (let essai = 1; ; essai++) {
    try {
      return renameSync(brouillon, fichier)
    } catch (e) {
      // Un antivirus tient parfois le fichier un instant sous Windows.
      if (essai >= 5 || !['EPERM', 'EBUSY', 'EACCES'].includes(e.code)) throw e
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 20)
    }
  }
}

/** « Chrome sur Windows » : de quoi reconnaître un appareil, sans garder ce que le navigateur envoie. */
export function nomAppareil(agent = '') {
  const trouver = (l) => l.find(([motif]) => motif.test(agent))?.[1]
  const navigateur = trouver([[/Edg/, 'Edge'], [/OPR\//, 'Opera'], [/Firefox|FxiOS/, 'Firefox'], [/Chrome|CriOS/, 'Chrome'], [/Safari/, 'Safari']]) ?? 'Navigateur inconnu'
  const systeme = trouver([[/iPhone/, 'iPhone'], [/iPad/, 'iPad'], [/Android/, 'Android'], [/Windows/, 'Windows'], [/Mac OS X/, 'Mac'], [/Linux/, 'Linux']])
  return systeme ? `${navigateur} sur ${systeme}` : navigateur
}

export function verifierMotDePasse(v) {
  const m = texte(v)
  if ([...m].length < 12) throw new Erreur('Choisis un mot de passe d’au moins 12 caractères.', 400)
  if ([...m].length > 256) throw new Erreur('Ce mot de passe est trop long (256 caractères au plus).', 400)
  if (new Set(m.toLowerCase()).size < 6 || /^(.{1,6})\1+$/.test(m) || /^(motdepasse|password|azerty|qwerty|seance|séance|0?123456)/i.test(m)) throw new Erreur('Ce mot de passe se devine trop facilement.', 400)
  return m
}

/**
 * exigerCode : sur un serveur, le premier venu ne doit pas pouvoir créer le compte. Il faut un code écrit dans les
 * données de Séance, que seul quelqu'un qui a la main sur le serveur peut lire (compte/secours.js).
 */
export function creerCompte({ donnees, exigerCode = false, cout = 2 ** 17, horloge = Date.now, dire = () => {} }) {
  const fichier = join(donnees, 'compte.json')
  const fichierCode = join(donnees, 'installation.code')
  const fichierJournal = join(donnees, 'connexions.json')
  const freins = creerFreins(horloge)

  // ---------- le fichier du compte ----------
  let cache = { marque: '', v: null }
  /** Relu dès qu'il change : la commande de secours agit sans redémarrer Séance. null : pas encore de compte. */
  function lire() {
    let s
    try {
      s = statSync(fichier)
    } catch (e) {
      if (e.code === 'ENOENT') return null
      throw e
    }
    const marque = `${s.mtimeMs}:${s.size}:${s.ino}`
    if (cache.marque !== marque) {
      let v = null
      try {
        v = JSON.parse(readFileSync(fichier, 'utf8'))
      } catch {
        // traité juste après
      }
      // Abîmé n'est pas absent : surtout ne pas proposer de créer un nouveau compte à la place.
      if (!v?.motDePasse?.empreinte) throw new Erreur('Le fichier du compte est abîmé. Voir « Mot de passe perdu » dans le README.', 500)
      cache = { marque, v }
    }
    return cache.v
  }
  function ecrire(v) {
    mkdirSync(donnees, { recursive: true })
    ecrireFichier(fichier, JSON.stringify(v, null, 2))
    cache = { marque: '', v: null }
    return v
  }
  function exiger() {
    const v = lire()
    if (!v) throw new Erreur('Crée d’abord le compte.', 409)
    return v
  }

  // ---------- le journal des connexions ----------
  function journal() {
    try {
      return JSON.parse(readFileSync(fichierJournal, 'utf8'))
    } catch {
      return []
    }
  }
  /** Les refus et le reste ont chacun leur place : une rafale d'essais n'efface pas la trace des vraies connexions. */
  function noter(client, type, detail = '') {
    const l = journal()
    const refus = type === 'refus' || type === 'blocage'
    const quart = l.filter((e) => ['refus', 'blocage'].includes(e.type) && horloge() - Date.parse(e.date) < 15 * MINUTE)
    if (refus && quart.length >= 100) return
    if (type === 'blocage' && quart.some((e) => e.type === 'blocage' && e.ip === client.ip)) return
    l.unshift({ date: new Date(horloge()).toISOString(), type, detail, ip: client.ip, appareil: client.agent })
    let [r, a] = [0, 0]
    const garde = l.filter((e) => (['refus', 'blocage'].includes(e.type) ? ++r : ++a) <= 100)
    try {
      mkdirSync(donnees, { recursive: true })
      ecrireFichier(fichierJournal, JSON.stringify(garde))
    } catch (e) {
      dire(`Journal des connexions : ${e.message}`)
    }
  }

  // ---------- le mot de passe et le secret des codes ----------
  let file = Promise.resolve()
  let attente = 0
  /** Un calcul à la fois : chacun prend 128 Mo et une fraction de seconde, exprès. */
  function calculer(motDePasse, { sel, n, r, p }) {
    if (attente >= 8) throw new Erreur('Trop de demandes en même temps. Réessaie dans un instant.', 429)
    attente++
    const calcul = file.then(() => deriver(motDePasse.normalize('NFKC'), Buffer.from(sel, 'base64url'), 64, { N: n, r, p, maxmem: 256 * n * r }))
    file = calcul.then(() => {}, () => {}).finally(() => attente--)
    // La première moitié vérifie le mot de passe, la seconde chiffre le secret des codes et n'est jamais écrite.
    return calcul.then((b) => ({ preuve: b.subarray(0, 32), cle: b.subarray(32) }))
  }
  async function nouveauSecret(motDePasse) {
    const reglage = { n: cout, r: 8, p: 1, sel: randomBytes(16).toString('base64url') }
    const { preuve, cle } = await calculer(motDePasse, reglage)
    return { motDePasse: { ...reglage, empreinte: preuve.toString('base64url') }, cle }
  }
  function chiffrer(cle, secret) {
    const iv = randomBytes(12)
    const c = createCipheriv('aes-256-gcm', cle, iv)
    return Buffer.concat([iv, c.update(secret), c.final(), c.getAuthTag()]).toString('base64url')
  }
  function dechiffrer(cle, valeur) {
    const b = Buffer.from(valeur, 'base64url')
    const d = createDecipheriv('aes-256-gcm', cle, b.subarray(0, 12), { authTagLength: 16 })
    d.setAuthTag(b.subarray(-16))
    return Buffer.concat([d.update(b.subarray(12, -16)), d.final()])
  }
  function nouveauxCodes() {
    const codes = Array.from({ length: 10 }, () => base32(randomBytes(10)))
    return { codes: codes.map(parQuatre), secours: codes.map(empreinte) }
  }

  // ---------- les essais ----------
  function compter(client, famille) {
    const rendre = freins.prendre({ ip: client.ip, appareil: appareilConnu(client)?.empreinte, famille })
    if (rendre) return rendre
    noter(client, 'blocage')
    throw new Erreur('Trop d’essais. Attends un quart d’heure.', 429)
  }
  /** Le bon mot de passe, ou une erreur. Renvoie la clé qui ouvre le secret des codes. */
  async function motDePasseBon(client, saisi) {
    const rendre = compter(client, 'mdp')
    const avant = exiger().motDePasse
    const { preuve, cle } = await calculer(texte(saisi), avant)
    // Changé pendant le calcul : l'ancien ne vaut plus.
    const bon = timingSafeEqual(preuve, Buffer.from(avant.empreinte, 'base64url')) && exiger().motDePasse.empreinte === avant.empreinte
    return { bon, cle, rendre }
  }
  /**
   * Le mot de passe, et le code s'il est activé (totp n'est pas null), vérifiés ensemble : la réponse ne dit pas lequel des deux est faux. Le code est marqué
   * comme utilisé avant de rendre la main, pour que deux demandes simultanées ne s'en servent pas deux fois.
   */
  async function identifier(client, { motDePasse, code }) {
    const { bon, cle, rendre } = await motDePasseBon(client, motDePasse)
    const v = exiger()
    const saisi = recopie(code)
    let suite = null
    if (bon && !v.totp) suite = { mode: 'mot de passe' }
    else if (bon && /^\d{6}$/.test(saisi)) {
      const pas = verifierTotp(dechiffrer(cle, v.totp.secret), saisi, v.totp.dernierPas, horloge())
      if (pas !== null) suite = { mode: 'mot de passe', totp: { ...v.totp, dernierPas: pas } }
    } else if (bon && saisi.length === 16) {
      const e = empreinte(saisi)
      if (v.secours.some((x) => egal(x, e))) suite = { mode: 'code de secours', secours: v.secours.filter((x) => !egal(x, e)) }
    }
    if (!suite) {
      // Le bon mot de passe avec un mauvais code mérite d'être vu : quelqu'un le connaît peut-être.
      noter(client, 'refus', bon ? 'bon mot de passe, mauvais code' : 'mauvais mot de passe')
      throw new Erreur(v.totp ? 'Mot de passe ou code refusé. Un même code ne sert qu’une fois.' : 'Ce n’est pas le bon mot de passe.', 401)
    }
    const { mode, ...change } = suite
    ecrire({ ...v, ...change })
    rendre()
    return mode
  }

  // ---------- les clés d'accès ----------
  const cleDefis = randomBytes(32)
  const defisUtilises = new Map()
  const signer = (usage, b) => createHmac('sha256', cleDefis).update(`${usage}\n`).update(b).digest()
  /** Le défi porte sa date et sa signature : rien à garder en mémoire, donc rien à saturer. */
  function creerDefi(usage) {
    const b = Buffer.alloc(24)
    randomBytes(16).copy(b)
    b.writeBigUInt64BE(BigInt(horloge()), 16)
    return Buffer.concat([b, signer(usage, b)]).toString('base64url')
  }
  function prendreDefi(reponse, usage) {
    let defi = ''
    try {
      defi = JSON.parse(Buffer.from(texte(reponse?.client, 8192), 'base64url').toString('utf8')).challenge
    } catch {
      // refusé juste après
    }
    const b = Buffer.from(texte(defi, 200), 'base64url')
    const age = b.length === 56 ? horloge() - Number(b.readBigUInt64BE(16)) : -1
    for (const [d, date] of defisUtilises) if (horloge() - date > DEFI) defisUtilises.delete(d)
    if (age < 0 || age > DEFI || !timingSafeEqual(b.subarray(24), signer(usage, b.subarray(0, 24))) || defisUtilises.has(defi)) throw new Erreur('La demande a expiré. Recommence.', 400)
    defisUtilises.set(defi, horloge())
    return defi
  }
  function exigerSite(client) {
    if (!client.rpId) throw new Erreur('Les clés d’accès demandent une adresse avec un nom, en HTTPS.', 400)
  }
  function identifierParCle(client, reponse, usage) {
    exigerSite(client)
    const rendre = compter(client, 'cle')
    const v = exiger()
    try {
      const defi = prendreDefi(reponse, usage)
      const cle = v.cles.find((k) => k.id === reponse.id && k.rpId === client.rpId)
      if (!cle) throw Object.assign(new Erreur('Cette clé d’accès n’est pas connue de Séance.', 401), { raison: 'clé inconnue' })
      const compteur = verifierCle(reponse, cle, { defi, origine: client.origine, rpId: client.rpId })
      ecrire({ ...v, cles: v.cles.map((k) => (k === cle ? { ...k, compteur, vu: horloge() } : k)) })
      rendre()
      return `clé d’accès « ${cle.nom} »`
    } catch (e) {
      if (e.raison) noter(client, 'refus', `clé d’accès : ${e.raison}`)
      throw e
    }
  }

  // ---------- les sessions ----------
  const cookie = (client, nom) => `${client.https ? '__Host-' : ''}seance-${nom}`
  const poser = (client, nom, valeur, duree) =>
    `${cookie(client, nom)}=${valeur}; Path=/; HttpOnly; SameSite=Strict${client.https ? '; Secure' : ''}${duree === null ? '' : `; Max-Age=${Math.floor(duree / 1000)}`}`

  /** Qui parle : l'adresse, le navigateur, et les jetons de ses cookies. */
  function client(req, { ip, https = false }) {
    const hote = (req.headers.host ?? '').toLowerCase()
    const biscuits = new Map((req.headers.cookie ?? '').split(';').map((c) => [c.slice(0, c.indexOf('=')).trim(), c.slice(c.indexOf('=') + 1).trim()]))
    const c = { ip, https, origine: `${https ? 'https' : 'http'}://${hote}`, agent: nomAppareil(req.headers['user-agent']) }
    const nom = new URL(c.origine).hostname
    c.rpId = isIP(nom) || nom.startsWith('[') ? null : nom
    c.jeton = texte(biscuits.get(cookie(c, 'compte')), 100)
    c.jetonAppareil = texte(biscuits.get(cookie(c, 'appareil')), 100)
    return c
  }
  function appareilConnu(client) {
    if (!client.jetonAppareil) return null
    const e = empreinte(client.jetonAppareil)
    return lire()?.appareils.find((a) => egal(a.empreinte, e)) ?? null
  }
  const vivante = (s) => horloge() < s.fin && horloge() - s.vu < (s.rester ? DUREES.longue : DUREES.courte).repos

  /** passif : une demande automatique, qui ne compte pas comme « se servir » de la session. */
  function session(client, passif = false) {
    if (!client.jeton) return null
    const v = lire()
    const e = empreinte(client.jeton)
    const s = v?.sessions.find((x) => egal(x.empreinte, e))
    if (!s || !vivante(s)) return null
    if (!passif && horloge() - s.vu > 5 * MINUTE) ecrire({ ...v, sessions: v.sessions.map((x) => (x === s ? { ...s, vu: horloge(), ip: client.ip } : x)) })
    return s
  }
  function ouvrirSession(client, { rester, mode }) {
    const v = exiger()
    const jeton = randomBytes(32).toString('base64url')
    const duree = rester ? DUREES.longue : DUREES.courte
    const s = { id: randomBytes(8).toString('hex'), empreinte: empreinte(jeton), cree: horloge(), vu: horloge(), verifie: horloge(), fin: horloge() + duree.fin, rester: Boolean(rester), ip: client.ip, agent: client.agent }
    const ancienne = client.jeton && empreinte(client.jeton)
    const cookies = [poser(client, 'compte', jeton, rester ? duree.fin : null)]
    let { appareils } = v
    if (!appareilConnu(client)) {
      const a = randomBytes(32).toString('base64url')
      appareils = [...appareils, { empreinte: empreinte(a), cree: horloge() }].slice(-20)
      cookies.push(poser(client, 'appareil', a, 365 * JOUR))
    }
    ecrire({ ...v, appareils, sessions: [...v.sessions.filter((x) => vivante(x) && x.empreinte !== ancienne), s].slice(-20) })
    if (mode) noter(client, 'connexion', mode)
    return cookies
  }
  const verifiee = (s) => horloge() - s.verifie < VERIFIEE
  const confirmer = () => Object.assign(new Erreur('Confirme que c’est bien toi.', 403), { confirmer: true })
  const fermerAutres = (v, s) => v.sessions.filter((x) => x.id === s.id)

  // ---------- la création du compte ----------
  function codeInstallation() {
    if (existsSync(fichierCode)) return readFileSync(fichierCode, 'utf8').trim()
    const code = parQuatre(base32(randomBytes(10)))
    mkdirSync(donnees, { recursive: true })
    writeFileSync(fichierCode, `${code}\n`, { mode: 0o600 })
    return code
  }
  function verifierInstallation(client, saisi) {
    if (lire()) throw new Erreur('Le compte existe déjà.', 409)
    if (!exigerCode) return
    const rendre = compter(client, 'installation')
    if (!egal(recopie(saisi), recopie(codeInstallation()))) {
      noter(client, 'refus', 'code d’installation')
      throw new Erreur('Ce n’est pas le bon code d’installation.', 401)
    }
    rendre()
  }
  const tickets = new Map()
  /** Un secret proposé à l'application de codes, gardé en mémoire tant qu'elle n'a pas montré qu'elle l'a bien reçu. */
  function preparerCodes(pour) {
    for (const [t, x] of tickets) if (horloge() - x.date > TICKET) tickets.delete(t)
    if (tickets.size >= 20) tickets.delete(tickets.keys().next().value)
    const ticket = randomBytes(16).toString('hex')
    const secret = randomBytes(20)
    tickets.set(ticket, { secret, pour, date: horloge() })
    const s = base32(secret)
    return { ticket, secret: s.match(/.{1,4}/g).join(' '), uri: `otpauth://totp/${encodeURIComponent(NOM)}?secret=${s}&issuer=${encodeURIComponent(NOM)}` }
  }
  function secretConfirme(ticket, pour, code) {
    const t = tickets.get(texte(ticket, 64))
    if (!t || t.pour !== pour || horloge() - t.date > TICKET) throw new Erreur('Cette étape a expiré. Recommence.', 400)
    const pas = verifierTotp(t.secret, recopie(code), 0, horloge())
    if (pas === null) throw new Erreur('Ce code n’est pas le bon. Vérifie que l’heure du téléphone est réglée automatiquement.', 400)
    return { secret: t.secret, pas }
  }

  // ---------- ce que demande l'interface ----------
  /** Sans être connecté. */
  const publiques = {
    'GET session': (c) => {
      const v = lire()
      if (!v) return { etape: 'creer', code: exigerCode }
      return { etape: session(c) ? 'ouverte' : 'connexion', codes: Boolean(v.totp), cle: Boolean(c.rpId) && v.cles.some((k) => k.rpId === c.rpId) }
    },
    'POST compte/creer': async (c, { installation, motDePasse, rester }) => {
      verifierInstallation(c, installation)
      const m = verifierMotDePasse(motDePasse)
      const { motDePasse: hache } = await nouveauSecret(m)
      if (lire()) throw new Erreur('Le compte existe déjà.', 409)
      ecrire({ version: 1, id: randomBytes(16).toString('base64url'), cree: horloge(), motDePasse: hache, totp: null, secours: [], cles: [], appareils: [], sessions: [] })
      rmSync(fichierCode, { force: true })
      noter(c, 'creation')
      return { corps: null, cookies: ouvrirSession(c, { rester }) }
    },
    'POST session/ouvrir': async (c, { motDePasse, code, rester }) => {
      const mode = await identifier(c, { motDePasse, code })
      return { corps: { secours: mode === 'code de secours' ? exiger().secours.length : null }, cookies: ouvrirSession(c, { rester, mode }) }
    },
    'POST session/cle/defi': (c) => {
      exigerSite(c)
      exiger()
      return { defi: creerDefi('connexion'), rpId: c.rpId }
    },
    'POST session/cle': (c, { reponse, rester }) => {
      const mode = identifierParCle(c, reponse, 'connexion')
      return { corps: null, cookies: ouvrirSession(c, { rester, mode }) }
    }
  }

  /** Connecté. s : la session. */
  const privees = {
    'POST session/fermer': (c, _, s) => {
      const v = exiger()
      ecrire({ ...v, sessions: v.sessions.filter((x) => x.id !== s.id) })
      noter(c, 'deconnexion')
      return { corps: null, cookies: [poser(c, 'compte', '', 0)] }
    },
    'POST session/confirmer/defi': (c, _, s) => {
      exigerSite(c)
      return { defi: creerDefi(`confirmation ${s.id}`), rpId: c.rpId }
    },
    'POST session/confirmer': async (c, { motDePasse, code, reponse }, s) => {
      if (reponse) identifierParCle(c, reponse, `confirmation ${s.id}`)
      else await identifier(c, { motDePasse, code })
      const v = exiger()
      ecrire({ ...v, sessions: v.sessions.map((x) => (x.id === s.id ? { ...x, verifie: horloge() } : x)) })
      return null
    },
    'GET compte': (c, _, s) => {
      const v = exiger()
      return {
        cree: v.cree,
        codes: Boolean(v.totp),
        secours: v.secours.length,
        clePossible: Boolean(c.rpId),
        cles: v.cles.map((k) => ({ id: k.id, nom: k.nom, cree: k.cree, vu: k.vu ?? null, ici: k.rpId === c.rpId })),
        sessions: v.sessions.filter(vivante).map((x) => ({ id: x.id, appareil: x.agent, ip: x.ip, cree: x.cree, vu: x.vu, ici: x.id === s.id })).sort((a, b) => b.ici - a.ici || b.vu - a.vu),
        journal: journal().slice(0, 60)
      }
    },
    'DELETE compte/sessions': (c, _, s) => {
      const v = exiger()
      ecrire({ ...v, sessions: fermerAutres(v, s) })
      noter(c, 'deconnexion', 'tous les autres appareils')
      return null
    },
    'DELETE compte/sessions/:id': (c, _, s, id) => {
      const v = exiger()
      const x = v.sessions.find((y) => y.id === id)
      if (!x) return null
      ecrire({ ...v, sessions: v.sessions.filter((y) => y !== x) })
      noter(c, 'deconnexion', x.agent)
      return null
    }
  }

  /** Connecté, et vérifié depuis moins de dix minutes : une session volée ne suffit pas à prendre le compte. */
  const sensibles = {
    'PUT compte/mot-de-passe': async (c, { motDePasse, nouveau }, s) => {
      const m = verifierMotDePasse(nouveau)
      const { bon, cle, rendre } = await motDePasseBon(c, motDePasse)
      if (!bon) {
        noter(c, 'refus', 'changement de mot de passe')
        throw new Erreur('Le mot de passe actuel n’est pas le bon.', 400)
      }
      rendre()
      const n = await nouveauSecret(m)
      const v = exiger()
      ecrire({ ...v, motDePasse: n.motDePasse, totp: v.totp && { ...v.totp, secret: chiffrer(n.cle, dechiffrer(cle, v.totp.secret)) }, sessions: fermerAutres(v, s) })
      noter(c, 'mot-de-passe')
      return null
    },
    'POST compte/codes/preparer': (_, __, s) => preparerCodes(s.id),
    /** Active le code du téléphone, ou change d'application. La première fois, donne les codes de secours. */
    'PUT compte/codes': async (c, { motDePasse, ticket, code }, s) => {
      const { secret, pas } = secretConfirme(ticket, s.id, code)
      const { bon, cle, rendre } = await motDePasseBon(c, motDePasse)
      if (!bon) {
        noter(c, 'refus', 'changement d’application de codes')
        throw new Erreur('Le mot de passe n’est pas le bon.', 400)
      }
      rendre()
      const v = exiger()
      const neufs = v.totp ? null : nouveauxCodes()
      ecrire({ ...v, totp: { secret: chiffrer(cle, secret), dernierPas: pas }, secours: neufs?.secours ?? v.secours, sessions: fermerAutres(v, s) })
      tickets.delete(ticket)
      noter(c, neufs ? 'codes-actives' : 'codes')
      return { secours: neufs?.codes ?? null }
    },
    'DELETE compte/codes': (c) => {
      const v = exiger()
      if (!v.totp) return null
      ecrire({ ...v, totp: null, secours: [] })
      noter(c, 'codes-retires')
      return null
    },
    'POST compte/secours': (c) => {
      const v = exiger()
      if (!v.totp) throw new Erreur('Le code du téléphone n’est pas activé.', 409)
      const { codes, secours } = nouveauxCodes()
      ecrire({ ...v, secours })
      noter(c, 'secours')
      return { secours: codes }
    },
    'POST compte/cles/defi': (c, _, s) => {
      exigerSite(c)
      const v = exiger()
      return { defi: creerDefi(`ajout ${s.id}`), rpId: c.rpId, nom: NOM, utilisateur: v.id, algorithmes: ALGORITHMES, exclure: v.cles.filter((k) => k.rpId === c.rpId).map((k) => k.id) }
    },
    'POST compte/cles': (c, { reponse, nom }, s) => {
      exigerSite(c)
      const v = exiger()
      if (v.cles.length >= 10) throw new Erreur('Dix clés d’accès au plus. Retires-en une d’abord.', 400)
      const cle = lireNouvelleCle(reponse, { defi: prendreDefi(reponse, `ajout ${s.id}`), origine: c.origine, rpId: c.rpId })
      if (v.cles.some((k) => k.id === cle.id)) throw new Erreur('Cette clé d’accès est déjà enregistrée.', 409)
      const n = { ...cle, nom: texte(nom, 60).trim() || c.agent, cree: horloge() }
      ecrire({ ...v, cles: [...v.cles, n] })
      noter(c, 'cle-ajoutee', n.nom)
      return null
    },
    'DELETE compte/cles/:id': (c, _, __, id) => {
      const v = exiger()
      const k = v.cles.find((x) => x.id === id)
      if (!k) return null
      ecrire({ ...v, cles: v.cles.filter((x) => x !== k) })
      noter(c, 'cle-retiree', k.nom)
      return null
    }
  }

  /** Renvoie { corps, cookies }. */
  async function traiter(c, methode, route, corps = {}) {
    const exacte = `${methode} ${route}`
    const m = /^(compte\/(?:sessions|cles))\/([\w-]+)$/.exec(route)
    const nom = m && methode === 'DELETE' ? `${methode} ${m[1]}/:id` : exacte
    let r
    if (Object.hasOwn(publiques, nom)) r = await publiques[nom](c, corps ?? {})
    else {
      const s = session(c)
      if (!s) throw Object.assign(new Erreur('Connecte-toi.', 401), { mode: 'compte' })
      const table = Object.hasOwn(sensibles, nom) ? sensibles : Object.hasOwn(privees, nom) ? privees : null
      if (!table) throw new Erreur('Adresse inconnue.', 404)
      if (table === sensibles && !verifiee(s)) throw confirmer()
      r = await table[nom](c, corps ?? {}, s, m?.[2])
    }
    return r?.cookies ? r : { corps: r ?? null, cookies: [] }
  }

  return {
    client,
    session,
    traiter,
    existe: () => Boolean(lire()),
    /** Lève l'erreur que l'interface comprend : elle demande de confirmer, puis recommence. */
    exigerVerifiee(s) {
      if (!verifiee(s)) throw confirmer()
    },
    /** Au lancement : dit où en est le compte. */
    demarrer() {
      if (exigerCode && !lire()) dire(`Compte à créer. Code d’installation : ${codeInstallation()}`)
    },
    codeInstallation,
    /** Tout recommencer : mot de passe, codes, clés et sessions. Les films et les réglages ne bougent pas. */
    effacer() {
      for (const f of [fichier, fichierCode]) rmSync(f, { force: true })
      noter({ ip: 'ce serveur', agent: 'commande de secours' }, 'effacement')
    }
  }
}
