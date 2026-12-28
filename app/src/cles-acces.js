// Les clés d'accès côté navigateur : il demande l'empreinte, le visage ou le code de l'appareil, puis signe le défi.
import { api } from './outils.js'

const enTexte = (b) => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
const enOctets = (t) => Uint8Array.from(atob(t.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0))

export const clesPossibles = () => Boolean(globalThis.isSecureContext && globalThis.PublicKeyCredential)

/** Le navigateur ne dit pas pourquoi il a refusé : fermer sa fenêtre et ne pas avoir de clé donnent la même erreur. */
async function demander(faire) {
  try {
    return await faire()
  } catch (e) {
    if (e.name === 'InvalidStateError') throw new Error('Cet appareil a déjà une clé d’accès pour Séance.')
    if (e.name === 'NotAllowedError' || e.name === 'AbortError') throw new Error('Clé d’accès non utilisée : demande annulée, ou aucune clé sur cet appareil.')
    throw new Error('Cet appareil n’a pas pu utiliser de clé d’accès.')
  }
}

/** Signe un défi avec une clé de cet appareil. route : qui donne le défi. */
export async function signerParCle(route) {
  const { defi, rpId } = await api('POST', route, {})
  const c = await demander(() => navigator.credentials.get({ publicKey: { challenge: enOctets(defi), rpId, userVerification: 'required', timeout: 120_000 } }))
  return { id: c.id, client: enTexte(c.response.clientDataJSON), appareil: enTexte(c.response.authenticatorData), signature: enTexte(c.response.signature) }
}

export async function creerCle() {
  const o = await api('POST', 'compte/cles/defi', {})
  const c = await demander(() =>
    navigator.credentials.create({
      publicKey: {
        challenge: enOctets(o.defi),
        rp: { id: o.rpId, name: o.nom },
        user: { id: enOctets(o.utilisateur), name: o.compte, displayName: o.compte },
        pubKeyCredParams: o.algorithmes.map((alg) => ({ type: 'public-key', alg })),
        excludeCredentials: o.exclure.map((id) => ({ type: 'public-key', id: enOctets(id) })),
        authenticatorSelection: { residentKey: 'required', userVerification: 'required' },
        attestation: 'none',
        timeout: 120_000
      }
    })
  )
  const r = c.response
  return { id: c.id, client: enTexte(r.clientDataJSON), appareil: enTexte(r.getAuthenticatorData()), cle: enTexte(r.getPublicKey()), alg: r.getPublicKeyAlgorithm() }
}
