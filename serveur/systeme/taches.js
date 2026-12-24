// Une opération longue à la fois (installer, mettre à jour, relier). L'interface suit ses étapes en relisant l'état.
import { Erreur } from '../arr.js'

export function creerTaches(journaliser = () => {}) {
  let courante = null

  const resume = () =>
    courante && {
      id: courante.id,
      titre: courante.titre,
      debut: courante.debut,
      fin: courante.fin,
      erreur: courante.erreur,
      etapes: courante.etapes.map((e) => ({ ...e }))
    }

  return {
    etat: resume,
    occupee: () => Boolean(courante && !courante.fin),

    /** Démarre le travail sans l'attendre. `travail` reçoit { pas, note }. */
    lancer(titre, travail) {
      if (courante && !courante.fin) throw new Erreur(`Patiente : « ${courante.titre} » est en cours.`, 409)
      const t = { id: Date.now(), titre, debut: Date.now(), fin: null, erreur: null, etapes: [] }
      courante = t
      journaliser(`début : ${titre}`)
      /** Une étape visible : en cours, puis faite ou en échec. `detail` montre l'avancement. */
      const pas = async (texte, faire) => {
        const e = { texte, etat: 'encours', detail: '' }
        t.etapes.push(e)
        try {
          const r = await faire({ detail: (d) => (e.detail = d) })
          e.etat = 'fait'
          e.detail = ''
          return r
        } catch (x) {
          e.etat = 'erreur'
          e.detail = x.message
          journaliser(`échec : ${texte} : ${x.message}`)
          throw x
        }
      }
      const note = (texte) => t.etapes.push({ texte, etat: 'note', detail: '' })
      t.promesse = (async () => {
        try {
          await travail({ pas, note })
        } catch (x) {
          t.erreur = x.message || 'Erreur inattendue.'
        } finally {
          t.fin = Date.now()
          journaliser(`fin : ${titre}${t.erreur ? ` (erreur : ${t.erreur})` : ''}`)
        }
      })()
      return resume()
    },

    /** Pour les tests : attend la fin de l'opération en cours. */
    attendre: () => courante?.promesse
  }
}
