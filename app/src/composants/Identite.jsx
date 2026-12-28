import { useMemo, useState } from 'react'
import { encode } from 'uqr'

/** Pour les gestionnaires de mots de passe, qui rangent un mot de passe sous un identifiant. */
export const Identifiant = ({ nom = 'seance' }) => <input className="invisible" type="text" name="username" autoComplete="username" value={nom} readOnly tabIndex={-1} aria-hidden="true" />

/** Le nom du compte, à la connexion ou à la création. */
export const Nom = ({ valeur, changer, aide, ...reste }) => (
  <label className="champ">
    Nom
    <input type="text" name="username" autoComplete="username" autoCapitalize="none" spellCheck={false} maxLength={30} value={valeur} onChange={(e) => changer(e.target.value)} {...reste} />
    {aide && <small>{aide}</small>}
  </label>
)

export function MotDePasse({ titre, valeur, changer, nouveau = false, aide, ...reste }) {
  const [vu, setVu] = useState(false)
  return (
    <label className="champ">
      {titre}
      <span className="champ-secret">
        <input type={vu ? 'text' : 'password'} name={nouveau ? 'new-password' : 'password'} autoComplete={nouveau ? 'new-password' : 'current-password'} autoCapitalize="none" spellCheck={false} maxLength={256} required value={valeur} onChange={(e) => changer(e.target.value)} {...reste} />
        <button type="button" className="bouton discret petit" aria-pressed={vu} onClick={() => setVu(!vu)}>
          {vu ? 'Masquer' : 'Voir'}
        </button>
      </span>
      {aide && <small>{aide}</small>}
    </label>
  )
}

/** Le code à 6 chiffres de l'application. secours : un code de secours est accepté à la place. */
export function Code({ valeur, changer, secours = false, titre = 'Code à 6 chiffres', ...reste }) {
  const [autre, setAutre] = useState(false)
  return (
    <div className="champ">
      <label htmlFor="code">{autre ? 'Code de secours' : titre}</label>
      {autre ? (
        <input id="code" key="secours" className="champ-code" autoComplete="off" autoCapitalize="characters" spellCheck={false} maxLength={24} placeholder="XXXX-XXXX-XXXX-XXXX" required autoFocus value={valeur} onChange={(e) => changer(e.target.value)} />
      ) : (
        <input id="code" key="application" className="champ-code" inputMode="numeric" autoComplete="one-time-code" maxLength={7} placeholder="000000" required value={valeur} onChange={(e) => changer(e.target.value.replace(/[^\d ]/g, ''))} {...reste} />
      )}
      {secours && (
        <button
          type="button"
          className="lien-bouton"
          onClick={() => {
            setAutre(!autre)
            changer('')
          }}
        >
          {autre ? 'Utiliser l’application de codes' : 'Je n’ai pas mon téléphone'}
        </button>
      )}
    </div>
  )
}

/** Un QR code. Sombre sur clair : certains lecteurs ne lisent pas l'inverse. */
export function Qr({ texte, titre }) {
  const { taille, trace } = useMemo(() => {
    const { size, data } = encode(texte, { ecc: 'M', border: 3 })
    return { taille: size, trace: data.flatMap((ligne, y) => ligne.map((plein, x) => (plein ? `M${x} ${y}h1v1h-1z` : ''))).join('') }
  }, [texte])
  return (
    <svg className="qr-image" viewBox={`0 0 ${taille} ${taille}`} role="img" aria-label={titre} shapeRendering="crispEdges">
      <path className="qr-fond" d={`M0 0h${taille}v${taille}H0z`} />
      <path d={trace} />
    </svg>
  )
}

/** Le QR code à scanner, ou le même secret à recopier. */
export function QrCodes({ uri, secret }) {
  return (
    <div className="qr">
      <Qr texte={uri} titre={'QR code à scanner avec l’application de codes'} />
      <p className="texte-second">
        Pas de caméra ? <a href={uri}>Ouvre l’application sur cet appareil</a>, ou recopie ce secret :
      </p>
      <code>{secret}</code>
    </div>
  )
}

/** Montrés une seule fois : Séance n'en garde que l'empreinte. */
export function CodesSecours({ codes, dire }) {
  const texte = codes.join('\n')
  const copier = () => navigator.clipboard.writeText(texte).then(() => dire('Codes copiés.'), () => dire('Copie impossible : recopie-les à la main.', true))
  const enregistrer = () => {
    const url = URL.createObjectURL(new Blob([`Codes de secours de Séance (chacun sert une fois)\r\n\r\n${codes.join('\r\n')}\r\n`], { type: 'text/plain' }))
    Object.assign(document.createElement('a'), { href: url, download: 'seance-codes-de-secours.txt' }).click()
    setTimeout(() => URL.revokeObjectURL(url), 10_000)
  }
  return (
    <>
      <p className="texte-second">Si tu perds ton téléphone, chacun remplace une fois le code à 6 chiffres. Garde-les hors de cet appareil : ils ne seront plus affichés.</p>
      <ul className="codes-secours">
        {codes.map((c) => (
          <li key={c}>
            <code>{c}</code>
          </li>
        ))}
      </ul>
      <div className="boutons">
        <button type="button" className="bouton discret petit" onClick={copier}>
          Copier
        </button>
        <button type="button" className="bouton discret petit" onClick={enregistrer}>
          Enregistrer dans un fichier
        </button>
      </div>
    </>
  )
}
