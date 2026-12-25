// Les textes français de l'interface, repérés dans le code : ce sont les clés des dictionnaires.
// Le code reste écrit en français ; à la compilation, chaque texte connu des dictionnaires passe par T().
import { parseAst } from 'vite'

/** Ces attributs ne se lisent pas à l'écran. */
const MUETS = new Set(['className', 'classe', 'href', 'type', 'role', 'id', 'key', 'htmlFor', 'name', 'autoComplete', 'inputMode', 'target', 'rel', 'src', 'viewBox', 'd', 'fill', 'stroke', 'nom', 'style'])
/** « Télécharger  →  \n » : les espaces autour d'un texte JSX, comme React les lit. */
const lisse = (t) => t.replace(/[ \t]*\r?\n\s*/g, '\n').replace(/^\n+|\n+$/g, '').replace(/\n+/g, ' ')
/** Les trous d'un gabarit s'écrivent {0}, {1}… */
const cleGabarit = (n) => n.quasis.map((q, i) => q.value.cooked + (i < n.expressions.length ? `{${i}}` : '')).join('')

/** Tout ce qui pourrait être un texte : [{ debut, fin, cle, genre, noeud }]. */
export function textes(code) {
  const l = []
  const voir = (n, parent, champ) => {
    if (!n || typeof n !== 'object') return
    if (Array.isArray(n)) return n.forEach((x) => voir(x, parent, champ))
    if (typeof n.type !== 'string') return
    if (n.type === 'ImportDeclaration' || n.type === 'ExportAllDeclaration') return
    if (n.type === 'JSXText') {
      const cle = lisse(n.value ?? n.raw)
      if (/\p{L}/u.test(cle)) l.push({ debut: n.start, fin: n.end, cle, genre: 'jsx', noeud: n })
      return
    }
    if (n.type === 'JSXAttribute' && MUETS.has(n.name.name)) {
      // className={…} peut contenir du code, jamais un texte à traduire.
      return
    }
    if (n.type === 'Literal' && typeof n.value === 'string') {
      const cleObjet = parent.type === 'Property' && champ === 'key' && !parent.computed
      const mot = /^[a-z-]+$/.test(n.value) && !(parent.type === 'CallExpression' && parent.callee.name === 'accord')
      const compare = parent.type === 'BinaryExpression' && /^[!=]==?$/.test(parent.operator)
      if (!cleObjet && !compare && /\p{L}/u.test(n.value)) l.push({ debut: n.start, fin: n.end, cle: n.value, genre: parent.type === 'JSXAttribute' ? 'attribut' : 'texte', noeud: n, mot })
      return
    }
    if (n.type === 'TemplateLiteral' && parent.type !== 'TaggedTemplateExpression') {
      const cle = cleGabarit(n)
      if (/\p{L}/u.test(cle.replace(/\{\d+\}/g, ''))) l.push({ debut: n.start, fin: n.end, cle, genre: 'gabarit', noeud: n })
    }
    for (const [k, v] of Object.entries(n)) if (k !== 'type' && v && typeof v === 'object') voir(v, n, k)
  }
  const ast = parseAst(code, { lang: 'jsx' })
  voir(ast.body, ast, 'body')
  return l
}

/** Le code où chaque texte connu devient T('…'). Les textes absents des dictionnaires ne bougent pas. */
export function traduireCode(code, connus) {
  const l = textes(code).filter((t) => connus.has(t.cle) && !t.mot)
  if (!l.length) return null
  const morceau = (debut, fin) => {
    let s = ''
    let i = debut
    for (const t of l) {
      if (t.debut < i || t.fin > fin || (t.debut === debut && t.fin === fin)) continue
      s += code.slice(i, t.debut) + ecrire(t)
      i = t.fin
    }
    return s + code.slice(i, fin)
  }
  const ecrire = (t) => {
    const cle = JSON.stringify(t.cle)
    if (t.genre === 'jsx') return `{T(${cle})}`
    if (t.genre === 'attribut') return `{T(${cle})}`
    if (t.genre === 'texte') return `T(${cle})`
    return `T(${cle}, ${t.noeud.expressions.map((e) => `(${morceau(e.start, e.end)})`).join(', ')})`
  }
  return `import { T } from '/src/langue.js'\n${morceau(0, code.length)}`
}
