// src/components/ui.jsx : les briques communes de l'interface (design system 2.0).
// Les pages assemblent ces briques ; elles n'écrivent ni bouton, ni pastille, ni
// tableau à la main. Jetons : src/index.css.
import clsx from 'clsx'
import { useState } from 'react'
import { Check, ChevronLeft, ChevronRight, Loader2, Phone } from 'lucide-react'
import { ETATS, LIAISON, numero } from '../lib/metier'
import { classeBouton, cv } from '../lib/charte'
import { useSuivi } from '../contexts/SuiviContext'

/* ---------- Mise en page ---------- */

export const Card = ({ children, className = '' }) =>
  <section className={clsx('bg-white border border-ligne rounded-carte shadow-carte', className)}>{children}</section>

// Titre de carte à gauche ; à droite, ses filtres puis son action (Exporter, Modifier…)
export const CardHeader = ({ title, sous, action }) => (
  <div className="flex items-center flex-wrap justify-between gap-x-4 gap-y-2.5 px-5 pt-4 pb-3">
    <div><h2 className="text-titre-carte font-semibold">{title}</h2>{sous && <p className="text-aide text-doux mt-0.5">{sous}</p>}</div>
    {action}
  </div>
)

export const Titre = ({ children, sous, action }) => (
  <div className="flex items-end justify-between gap-6 flex-wrap">
    <div><h1 className="text-titre-page font-semibold">{children}</h1>{sous && <p className="text-corps text-doux mt-1">{sous}</p>}</div>
    {action}
  </div>
)

/* ---------- Actions ---------- */

export const Bouton = ({ children, variante = 'primaire', taille = 'md', chargement, className = '', ...p }) => (
  <button {...p} disabled={p.disabled || chargement} className={clsx(classeBouton(variante, taille), className)}>
    {chargement && <Loader2 size={14} className="animate-spin" />}{children}</button>
)

// L'appel passe par le téléphone ou le logiciel d'appel du poste, pas par STOP-MNT.
export const Appeler = ({ telephone, fort }) => telephone
  ? <span className="inline-flex items-center gap-3 whitespace-nowrap"><span className="tabular-nums">{numero(telephone)}</span>
      <a href={`tel:${telephone}`} className={classeBouton(fort ? 'primaire' : 'secondaire')}><Phone size={14} />Appeler</a></span>
  : <span className="text-doux">Numéro non renseigné</span>

// « Prendre en charge » : le médecin signale qu'il s'occupe du patient (acquittement).
export function PrendreEnCharge({ alertes, secondaire }) {
  const { prendreEnCharge } = useSuivi()
  const [occupe, setOccupe] = useState(false), [echec, setEchec] = useState(false)
  const agir = async e => {
    e.stopPropagation(); setOccupe(true); setEchec(false)
    try { await prendreEnCharge(alertes.map(a => a.id)) } catch { setEchec(true) } finally { setOccupe(false) }
  }
  return <span className="inline-flex flex-col items-end gap-1">
    <Bouton onClick={agir} disabled={occupe} variante={secondaire ? 'secondaire' : 'primaire'}>
      {occupe ? <Loader2 size={15} className="animate-spin" /> : <Check size={15} strokeWidth={2.2} />}
      Prendre en charge
    </Bouton>
    {echec && <span className="text-legende text-grave">Échec, réessayez</span>}
  </span>
}

/* ---------- Champs ---------- */

// Base sans hauteur ni taille de texte : elles viennent de « taille », pour éviter deux classes contraires
const CHAMP = 'w-full bg-white border border-ligne-forte rounded-champ text-encre placeholder:text-discret focus:border-bleu focus:outline-none focus:ring-2 focus:ring-bleu/15 aria-[invalid=true]:border-grave'
const TAILLES_CHAMP = { sm: 'py-1.5 text-aide', md: 'py-2 text-corps', lg: 'py-2.5 text-corps' }
export const Champ = ({ taille = 'md', className = '', ...p }) => <input {...p} className={clsx(CHAMP, TAILLES_CHAMP[taille], /\bp[xl]-/.test(className) ? '' : 'px-3', className)} />
export const Liste = ({ taille = 'md', className = '', children, ...p }) => <select {...p} className={clsx(CHAMP, TAILLES_CHAMP[taille], 'pl-3 pr-8', className)}>{children}</select>
// Un champ avec son libellé au-dessus
export const Libelle = ({ nom, children }) => <label className="block text-aide text-doux">{nom}<span className="block mt-1">{children}</span></label>

// Rangée de filtres d'une carte : passe à la ligne sur mobile
export const Filtres = ({ children }) => <div className="flex flex-wrap items-center gap-2 [&_select]:w-auto">{children}</div>

/* ---------- Navigation dans une page ---------- */

// forme « souligne » : changer de vue dans la page ; « segments » : basculer un filtre
export function Onglets({ valeur, options, onChange, forme = 'souligne', label }) {
  if (forme === 'segments') return (
    <div role="tablist" aria-label={label} className="inline-flex flex-wrap gap-0.5 bg-white border border-ligne rounded-champ p-0.5">
      {options.map(([k, t]) => <button key={k ?? 'tout'} role="tab" aria-selected={valeur === k} onClick={() => onChange(k)}
        className={clsx('px-3 py-1.5 rounded-md text-aide font-medium', valeur === k ? 'bg-neutre-pale text-encre' : 'text-doux hover:text-encre')}>{t}</button>)}
    </div>)
  return (
    <div role="tablist" aria-label={label} className="flex gap-6 border-b border-ligne overflow-x-auto">
      {options.map(([k, t]) => <button key={k} role="tab" aria-selected={valeur === k} onClick={() => onChange(k)}
        className={clsx('py-2.5 -mb-px border-b-2 text-corps whitespace-nowrap', valeur === k ? 'border-bleu text-encre font-medium' : 'border-transparent text-doux hover:text-encre')}>{t}</button>)}
    </div>)
}

/* ---------- États ---------- */

// Point et mot : pour les lignes denses
export function Etat({ niveau, mot, grand }) {
  const e = ETATS[niveau] ?? ETATS.inconnu
  return <span className={clsx('inline-flex items-center gap-1.5 whitespace-nowrap', niveau === 'normale' || niveau === 'normal' ? 'text-doux' : `font-medium ${e.texte}`, grand ? 'text-corps' : 'text-aide')}>
    <i className="w-1.5 h-1.5 rounded-full" style={{ background: e.point }} />{mot ?? e.mot}</span>
}
export const NiveauBadge = ({ niveau }) => <Etat niveau={niveau} />

// Pastille teintée : pour les tableaux. Toujours un mot avec la couleur.
export function Pastille({ niveau, mot }) {
  const e = ETATS[niveau] ?? ETATS.inconnu
  return <span className={clsx('inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-px text-aide font-medium', e.fond, e.trait, e.texte)}>
    <i className="w-1.5 h-1.5 rounded-full" style={{ background: e.point }} />{mot ?? e.mot}</span>
}

export const Liaison = ({ etat, detail }) => {
  const l = LIAISON[etat] ?? LIAISON.jamais
  return <span className="inline-flex items-baseline gap-2 text-aide whitespace-nowrap" title={l.aide}><i className="w-1.5 h-1.5 rounded-full flex-shrink-0 self-center" style={{ background: l.point }} /><span>{l.mot}{detail && <span className="text-doux">, {detail}</span>}</span></span>
}

export function Avatar({ nom, prenom, patient_id, size = 'md' }) {
  const t = { sm: 'w-7 h-7 text-legende', md: 'w-9 h-9 text-aide', lg: 'w-12 h-12 text-titre-carte' }
  return <span className={clsx('rounded-full bg-neutre-pale text-doux font-medium inline-flex items-center justify-center flex-shrink-0', t[size])}>
    {nom && prenom ? `${prenom[0]}${nom[0]}`.toUpperCase() : (patient_id ?? '?').slice(0, 2)}</span>
}

/* ---------- Chiffres ---------- */

const TONS = {
  grave: ['text-grave', 'bg-grave-pale'], veille: ['text-veille', 'bg-veille-pale'], ok: ['text-ok', 'bg-ok-pale'],
  bleu: ['text-bleu', 'bg-bleu-pale'], neutre: ['text-doux', 'bg-neutre-pale'],
}
// Anneau : seulement quand le chiffre est une part d'un tout
function Anneau({ part }) {
  const r = 19, c = 2 * Math.PI * r
  return <svg width="48" height="48" viewBox="0 0 48 48" className="flex-shrink-0 self-center" aria-hidden="true">
    <circle cx="24" cy="24" r={r} fill="none" stroke={cv('neutre-pale')} strokeWidth="5" />
    <circle cx="24" cy="24" r={r} fill="none" stroke={cv('bleu')} strokeWidth="5" strokeLinecap="round" strokeDasharray={`${c * part} ${c}`} transform="rotate(-90 24 24)" />
    <text x="24" y="28" textAnchor="middle" fontSize="11" fontWeight="600" fill={cv('encre')}>{Math.round(part * 100)}%</text></svg>
}
// Chiffre clé : icône, valeur, libellé, précision ; « fort » colore la valeur
export function Chiffre({ Icon, valeur, libelle, detail, ton = 'neutre', fort, part }) {
  const [texte, fond] = TONS[ton]
  return <Card className="px-4 py-3.5 flex justify-between gap-2">
    <div className="min-w-0">
      {Icon && <span className={clsx('w-8 h-8 rounded-champ inline-flex items-center justify-center mb-2.5', fond, texte)}><Icon size={16} strokeWidth={2} /></span>}
      <p className={clsx('text-chiffre font-semibold tabular-nums', fort && texte)}>{valeur}</p>
      <p className="text-aide text-doux">{libelle}</p>
      {detail && <p className="text-legende text-doux mt-0.5">{detail}</p>}
    </div>
    {part != null && <Anneau part={part} />}
  </Card>
}

/* ---------- Tableaux ---------- */

// entetes : ['Patient', ['Tendance', 'hidden md:table-cell'], …]
export const Tableau = ({ entetes, min, children }) => (
  <div className="overflow-x-auto first:[&_th]:border-t-0"><table className="w-full text-corps" style={min ? { minWidth: min } : undefined}>
    <thead><tr>{entetes.map(h => { const [t, c] = Array.isArray(h) ? h : [h]; return <th key={t} className={clsx('bg-teinte border-y border-ligne px-4 sm:px-5 py-2.5 text-left text-aide font-medium text-doux whitespace-nowrap', c)}>{t}</th> })}</tr></thead>
    <tbody className="[&>tr]:border-b [&>tr]:border-ligne [&>tr:last-child]:border-0 [&_td]:px-4 sm:[&_td]:px-5 [&_td]:py-2.5 [&_td]:h-[52px]">{children}</tbody>
  </table></div>
)

export function Pagination({ page, parPage, total, mot = 'éléments', onPage }) {
  const pages = Math.ceil(total / parPage)
  if (pages <= 1) return null
  const de = page * parPage + 1, a = Math.min(total, de + parPage - 1)
  const nums = [...Array(pages).keys()].filter(i => pages <= 7 || i === 0 || i === pages - 1 || Math.abs(i - page) <= 1)
  const btn = 'min-w-8 h-8 px-2 rounded-champ inline-flex items-center justify-center text-aide'
  return <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 border-t border-ligne text-aide text-doux">
    <span>Affichage de {de} à {a} sur {total} {mot}</span>
    <nav className="flex items-center gap-1" aria-label="Pages">
      <button className={clsx(btn, 'text-encre disabled:text-discret')} disabled={page === 0} onClick={() => onPage(page - 1)} aria-label="Page précédente"><ChevronLeft size={16} /></button>
      {nums.map((i, j) => <span key={i} className="contents">{j > 0 && i - nums[j - 1] > 1 && <span className="px-1">…</span>}
        <button onClick={() => onPage(i)} aria-current={i === page ? 'page' : undefined} className={clsx(btn, i === page ? 'bg-bleu text-white font-medium' : 'text-encre hover:bg-teinte')}>{i + 1}</button></span>)}
      <button className={clsx(btn, 'text-encre disabled:text-discret')} disabled={page >= pages - 1} onClick={() => onPage(page + 1)} aria-label="Page suivante"><ChevronRight size={16} /></button>
    </nav>
  </div>
}

/* ---------- Petits graphiques ---------- */

// Seize dernières systoliques ; la ligne fine marque le seuil d'alerte
export function Tendance({ v }) {
  if (!v || v.length < 3) return null
  const b = Math.min(110, ...v), h = Math.max(185, ...v), X = i => 2 + i * 92 / (v.length - 1), Y = x => 24 - (x - b) / (h - b) * 22, n = v.at(-1)
  return <svg width="100" height="26" viewBox="0 0 100 26" className="block" role="img" aria-label={`Tension, ${v.length} dernières mesures`}>
    <line x1="2" x2="94" y1={Y(160)} y2={Y(160)} stroke={cv('ligne')} /><polyline points={v.map((x, i) => `${X(i)},${Y(x)}`).join(' ')} fill="none" stroke={cv('bleu-doux')} strokeWidth="1.4" strokeLinejoin="round" />
    <circle cx={X(v.length - 1)} cy={Y(n)} r="2.6" fill={n >= 180 ? cv('grave') : n >= 160 ? cv('veille-point') : cv('bleu')} /></svg>
}

/* ---------- Attente et vide ---------- */

export const Spinner = () => <div className="flex items-center justify-center gap-3 h-56 text-doux"><Loader2 className="animate-spin" size={22} />Chargement</div>
export const EmptyState = ({ icon: Icon, message, sous }) => (
  <div className="flex flex-col items-center justify-center text-center py-12 px-6"><Icon size={34} strokeWidth={1.6} className="text-ok" /><p className="text-titre-carte font-medium mt-3">{message}</p>{sous && <p className="text-aide text-doux mt-1 max-w-md">{sous}</p>}</div>
)
