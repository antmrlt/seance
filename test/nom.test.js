import { createServer } from 'node:net'
import assert from 'node:assert/strict'
import { createSocket } from 'node:dgram'
import { request } from 'node:http'
import test from 'node:test'
import { creerNom, repondre } from '../serveur/nom.js'
import { demarrer } from './faux.js'

const cartes = () => [{ address: '10.0.0.5', netmask: '255.255.255.0' }, { address: '192.168.1.20', netmask: '255.255.255.0' }]
/** Une question DNS comme en envoient les téléphones. */
function demande(nom, type = 1, numero = 0) {
  const entete = Buffer.alloc(12)
  entete.writeUInt16BE(numero, 0)
  entete.writeUInt16BE(1, 4)
  const labels = nom.split('.').map((l) => Buffer.from([l.length, ...Buffer.from(l)]))
  return Buffer.concat([entete, ...labels, Buffer.from([0, 0, type, 0, 1])])
}
const compte = (m) => ({ numero: m.readUInt16BE(0), questions: m.readUInt16BE(4), reponses: m.readUInt16BE(6), ajouts: m.readUInt16BE(10) })
const type = (m, questions = 0) => m.readUInt16BE(12 + (questions ? 18 : 0) + 14)

test('seance.local : l’adresse du réseau du demandeur, et rien pour les autres noms', () => {
  const telephone = { address: '192.168.1.33', port: 5353 }
  const r = repondre(demande('Seance.local'), telephone, cartes)
  assert.equal(r.direct, false)
  assert.deepEqual(compte(r.message), { numero: 0, questions: 0, reponses: 1, ajouts: 1 })
  assert.equal(type(r.message), 1)
  assert.ok(r.message.includes(Buffer.from([0, 4, 192, 168, 1, 20])), 'l’adresse du Wi-Fi, pas celle de l’autre carte')

  // Adresse IPv6 demandée : on répond qu'il n'y en a pas.
  assert.equal(type(repondre(demande('seance.local', 28), telephone, cartes).message), 47)
  // Un résolveur ordinaire reçoit sa question et son numéro, à lui seul.
  const direct = repondre(demande('seance.local', 1, 77), { address: '10.0.0.9', port: 51000 }, cartes)
  assert.equal(direct.direct, true)
  assert.deepEqual(compte(direct.message), { numero: 77, questions: 1, reponses: 1, ajouts: 0 })

  assert.equal(repondre(demande('autre.local'), telephone, cartes), null)
  assert.equal(repondre(demande('seance.local'), { address: '172.20.0.2', port: 5353 }, cartes), null, 'réseau inconnu')
  assert.equal(repondre(r.message, telephone, cartes), null, 'une réponse n’appelle pas de réponse')
  assert.equal(repondre(Buffer.from([1, 2, 3]), telephone, cartes), null)
  const boucle = demande('seance.local')
  boucle.writeUInt16BE(0xc00c, 12)
  assert.equal(repondre(boucle, telephone, cartes), null)
})

test('seance.local : répond sur une vraie prise', async (t) => {
  const libre = createSocket('udp4')
  await new Promise((ok) => libre.bind(0, ok))
  const port = libre.address().port
  libre.close()
  const nom = creerNom({ port, cartes: () => [{ address: '127.0.0.1', netmask: '255.0.0.0' }] })
  await nom.ouvrir()
  const client = createSocket('udp4')
  t.after(() => (nom.fermer(), client.close()))
  const recu = new Promise((ok, non) => (client.once('message', ok), setTimeout(() => non(new Error('pas de réponse')), 3000).unref()))
  client.send(demande('seance.local', 1, 5), port, '127.0.0.1')
  assert.ok((await recu).includes(Buffer.from([0, 4, 127, 0, 0, 1])))
})

test('seance.local : ouvert avec l’accès réseau, jamais sur le port sans code', async (t) => {
  const fausse = { nom: 'seance.local', ouverte: false, actif() { return this.ouverte }, async ouvrir() { this.ouverte = true }, fermer() { this.ouverte = false } }
  // Libre en TCP, comme il servira : un port libre en UDP peut y être déjà pris.
  const libre = createServer()
  await new Promise((ok) => libre.listen(0, ok))
  const portCourt = libre.address().port
  await new Promise((ok) => libre.close(ok))
  const s = await demarrer({ annonce: fausse, portCourt })
  t.after(() => s.fermer())
  const statut = (base, hote) => new Promise((ok, non) => request(`${base}/`, { headers: { Host: hote } }, (r) => (r.resume(), ok(r.statusCode))).on('error', non).end())
  const appel = async (methode, corps) => (await fetch(`${s.base}/api/acces`, { method: methode, headers: { 'X-Seance': '1' }, body: corps && JSON.stringify(corps) })).json()

  const a = await appel('PUT', { actif: true })
  assert.equal(a.nom, `http://seance.local:${portCourt}`)
  assert.equal(fausse.ouverte, true)
  const court = `http://127.0.0.1:${portCourt}`
  assert.equal(await statut(court, `Seance.local:${portCourt}`), 200)
  assert.equal(await statut(s.telephone, `seance.local:${new URL(s.telephone).port}`), 200)
  assert.equal(await statut(court, 'seance.local'), 403, 'sans numéro, c’est le port 80')
  assert.equal(await statut(court, `pirate.local:${portCourt}`), 403)
  // Le port du PC ne demande pas de code : un nom que le réseau pourrait détourner n'y entre pas.
  assert.equal(await statut(s.base, `seance.local:${new URL(s.base).port}`), 403)

  assert.equal((await appel('PUT', { actif: false })).nom, undefined)
  assert.equal(fausse.ouverte, false)
  await assert.rejects(fetch(court))
})
