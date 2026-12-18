import clsx from 'clsx'

// src/lib/charte.js : les jetons de src/index.css, pour le code qui dessine.
// SVG et styles en ligne prennent var(--color-…) tel quel ; le canvas de la carte
// a besoin de la valeur résolue, lue au moment du dessin.

export const cv = nom => `var(--color-${nom})`
export const couleur = nom => getComputedStyle(document.documentElement).getPropertyValue(`--color-${nom}`).trim()

// Réglages communs aux graphiques Recharts
export const TEXTE_AXE = 12.5
export const AXE = { fontSize: TEXTE_AXE, fill: cv('doux') }
export const GRILLE = cv('ligne')
export const SURVOL = cv('teinte')

// Boutons : src/components/ui.jsx les dessine ; classeBouton habille un <a> ou un <Link>
const VARIANTES = {
  primaire: 'bg-bleu text-white hover:bg-bleu-fonce',
  secondaire: 'bg-white border border-ligne-forte text-encre hover:border-bleu hover:text-bleu',
  discret: 'text-bleu hover:underline px-1!',
  danger: 'bg-white border border-grave-trait text-grave hover:bg-grave-pale',
}
const TAILLES = { md: 'min-h-9 px-3.5 py-2 text-corps', sm: 'min-h-8 px-3 py-1 text-aide' }

// Pour un <a> ou un <Link> qui doit ressembler à un bouton
export const classeBouton = (variante = 'primaire', taille = 'md') => clsx(
  'inline-flex items-center justify-center gap-2 rounded-champ font-medium whitespace-nowrap transition-colors disabled:opacity-50 disabled:cursor-not-allowed',
  VARIANTES[variante], TAILLES[taille])
