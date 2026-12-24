// Les codes à 6 chiffres d'une application d'authentification (TOTP, RFC 6238) : SHA-1, 30 secondes, les seuls
// réglages que toutes les applications comprennent.
import { createHmac, timingSafeEqual } from 'node:crypto'

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'
const DUREE = 30_000

export function base32(octets) {
  let bits = 0
  let valeur = 0
  let texte = ''
  for (const o of octets) {
    valeur = (valeur << 8) | o
    bits += 8
    while (bits >= 5) {
      bits -= 5
      texte += ALPHABET[(valeur >>> bits) & 31]
    }
    valeur &= (1 << bits) - 1
  }
  return bits ? texte + ALPHABET[(valeur << (5 - bits)) & 31] : texte
}

export const pasDe = (date) => Math.floor(date / DUREE)

export function codeTotp(secret, pas) {
  const compteur = Buffer.alloc(8)
  compteur.writeBigUInt64BE(BigInt(pas))
  const h = createHmac('sha1', secret).update(compteur).digest()
  return String((h.readUInt32BE(h[19] & 15) & 0x7fffffff) % 1_000_000).padStart(6, '0')
}

/**
 * Le pas de temps du code s'il est bon, sinon null. Un pas de décalage est admis (horloge du téléphone), mais jamais
 * un code déjà utilisé ni un plus ancien : un code lu par-dessus l'épaule ne ressert pas.
 */
export function verifierTotp(secret, code, dernierPas, date) {
  if (!/^\d{6}$/.test(code)) return null
  const maintenant = pasDe(date)
  let bon = null
  for (const pas of [maintenant - 1, maintenant, maintenant + 1])
    if (timingSafeEqual(Buffer.from(codeTotp(secret, pas)), Buffer.from(code)) && pas > dernierPas) bon = pas
  return bon
}
