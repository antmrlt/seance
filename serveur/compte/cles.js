// Les clés d'accès (passkeys, WebAuthn) : l'empreinte, le visage ou le code du téléphone à la place du mot de passe.
// La clé privée ne quitte jamais l'appareil, et le navigateur refuse de s'en servir sur une autre adresse : une
// fausse page de connexion n'obtient rien. Ici, seulement la vérification de ce que le navigateur renvoie.
import { createHash, createPublicKey, timingSafeEqual, verify } from 'node:crypto'
import { Erreur } from '../arr.js'

/** Les algorithmes proposés, dans l'ordre de préférence : ES256, Ed25519, RS256. */
export const ALGORITHMES = [-7, -8, -257]
const PRESENT = 0x01
const VERIFIE = 0x04
const NOUVELLE_CLE = 0x40

const sha256 = (v) => createHash('sha256').update(v).digest()
const octets = (v, nom, max = 4096) => {
  if (typeof v !== 'string' || !v || v.length > max * 2 || !/^[\w-]+$/.test(v)) throw new Erreur(`Clé d’accès illisible (${nom}).`, 400)
  return Buffer.from(v, 'base64url')
}
const refus = (raison) => Object.assign(new Erreur('Cette clé d’accès n’a pas été acceptée.', 401), { raison })

/** Ce que le navigateur atteste : la bonne action, notre défi, notre adresse, pas une page intégrée dans une autre. */
function verifierClient(brut, type, defi, origine) {
  let c
  try {
    c = JSON.parse(brut.toString('utf8'))
  } catch {
    throw refus('données illisibles')
  }
  if (c?.type !== type) throw refus('type')
  if (c.challenge !== defi) throw refus('défi')
  if (c.origin !== origine) throw refus('origine')
  if (c.crossOrigin === true) throw refus('page intégrée')
}

/** Ce que l'appareil atteste : notre site, et une personne présente et reconnue (empreinte, visage ou code). */
function lireAppareil(b, rpId) {
  if (b.length < 37) throw refus('réponse trop courte')
  if (!timingSafeEqual(b.subarray(0, 32), sha256(rpId))) throw refus('site')
  if (!(b[32] & PRESENT) || !(b[32] & VERIFIE)) throw refus('personne non vérifiée')
  return { drapeaux: b[32], compteur: b.readUInt32BE(33) }
}

function clePublique(der, alg) {
  let k
  try {
    k = createPublicKey({ key: der, format: 'der', type: 'spki' })
  } catch {
    throw refus('clé publique illisible')
  }
  const d = k.asymmetricKeyDetails ?? {}
  const attendu =
    (alg === -7 && k.asymmetricKeyType === 'ec' && d.namedCurve === 'prime256v1') ||
    (alg === -8 && k.asymmetricKeyType === 'ed25519') ||
    (alg === -257 && k.asymmetricKeyType === 'rsa' && d.modulusLength >= 2048)
  if (!attendu) throw refus('algorithme')
  return k
}

/** Une nouvelle clé, juste créée par l'appareil. L'attestation du fabricant n'est pas demandée. */
export function lireNouvelleCle(reponse, { defi, origine, rpId }) {
  verifierClient(octets(reponse?.client, 'client'), 'webauthn.create', defi, origine)
  const b = octets(reponse.appareil, 'appareil')
  const { drapeaux, compteur } = lireAppareil(b, rpId)
  if (!(drapeaux & NOUVELLE_CLE) || b.length < 55) throw refus('clé absente')
  const longueur = b.readUInt16BE(53)
  const id = b.subarray(55, 55 + longueur)
  if (!longueur || id.length !== longueur || id.toString('base64url') !== reponse.id) throw refus('identifiant')
  const alg = Number(reponse.alg)
  const der = octets(reponse.cle, 'clé')
  clePublique(der, alg)
  return { id: reponse.id, cle: der.toString('base64url'), alg, compteur, rpId }
}

/** La signature du défi par une clé connue. Renvoie son nouveau compteur. */
export function verifierCle(reponse, cle, { defi, origine, rpId }) {
  const client = octets(reponse?.client, 'client')
  verifierClient(client, 'webauthn.get', defi, origine)
  const b = octets(reponse.appareil, 'appareil')
  const { compteur } = lireAppareil(b, rpId)
  const signature = octets(reponse.signature, 'signature')
  const k = clePublique(Buffer.from(cle.cle, 'base64url'), cle.alg)
  if (!verify(cle.alg === -8 ? null : 'sha256', Buffer.concat([b, sha256(client)]), k, signature)) throw refus('signature')
  // Un compteur qui n'avance pas trahit une copie de la clé. Les clés synchronisées (iCloud, Google) restent à zéro.
  if ((compteur || cle.compteur) && compteur <= cle.compteur) throw refus('compteur')
  return compteur
}
