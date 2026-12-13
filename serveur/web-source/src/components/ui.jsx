// src/components/ui.jsx : les briques communes de l'interface
import clsx from 'clsx'
import { useState } from 'react'
import { Check, Loader2, Phone } from 'lucide-react'
import { ETATS, LIAISON, numero } from '../lib/metier'
import { useSuivi } from '../contexts/SuiviContext'

export const Card = ({ children, className = '' }) =>
  <section className={clsx('bg-white border border-ligne rounded-xl', className)}>{children}</section>

export const CardHeader = ({ title, sous, action }) => (
  <div className="flex items-start justify-between gap-4 px-5 pt-4 pb-2.5">
    <div><h2 className="text-[15px] font-semibold">{title}</h2>{sous && <p className="text-[13.5px] text-doux mt-0.5">{sous}</p>}</div>
    {action}
  </div>
)

export const Titre = ({ children, sous, action }) => (
  <div className="flex items-end justify-between gap-6 flex-wrap">
    <div><h1 className="text-[21px] font-semibold leading-tight">{children}</h1>{sous && <p className="text-[14.5px] text-doux mt-1">{sous}</p>}</div>
    {action}
  </div>
)

export function Etat({ niveau, mot, grand }) {
  const e = ETATS[niveau] ?? ETATS.inconnu
  return <span className={clsx('inline-flex items-center gap-1.5 whitespace-nowrap', niveau === 'normale' || niveau === 'normal' ? 'text-doux' : `font-medium ${e.texte}`, grand ? 'text-[14.5px]' : 'text-[13px]')}>
    <i className="w-1.5 h-1.5 rounded-full" style={{ background: e.hex }} />{mot ?? e.mot}</span>
}
export const NiveauBadge = ({ niveau }) => <Etat niveau={niveau} />

export const Liaison = ({ etat, detail }) => {
  const l = LIAISON[etat] ?? LIAISON.jamais
  return <span className="inline-flex items-baseline gap-2 text-[13.5px] whitespace-nowrap" title={l.aide}><i className="w-1.5 h-1.5 rounded-full flex-shrink-0 self-center" style={{ background: l.hex }} /><span>{l.mot}{detail && <span className="text-doux">, {detail}</span>}</span></span>
}

export function Avatar({ nom, prenom, patient_id, size = 'md' }) {
  const t = { sm: 'w-7 h-7 text-[12.5px]', md: 'w-9 h-9 text-[14px]', lg: 'w-12 h-12 text-[18px]' }
  return <span className={clsx('rounded-full bg-[#f1efe8] text-doux font-medium inline-flex items-center justify-center flex-shrink-0', t[size])}>
    {nom && prenom ? `${prenom[0]}${nom[0]}`.toUpperCase() : (patient_id ?? '?').slice(0, 2)}</span>
}

export const Bouton = ({ children, secondaire, className = '', ...p }) => (
  <button {...p} className={clsx('inline-flex items-center justify-center gap-2 rounded-lg px-3.5 py-2 text-[14px] font-medium transition-colors disabled:opacity-50',
    secondaire ? 'bg-white border border-[#dedacf] text-encre hover:border-bleu hover:text-bleu' : 'bg-bleu text-white hover:bg-[#002a85]', className)}>{children}</button>
)

// Seize dernières systoliques ; la ligne fine marque le seuil d'alerte
export function Tendance({ v }) {
  if (!v || v.length < 3) return null
  const b = Math.min(110, ...v), h = Math.max(185, ...v), X = i => 2 + i * 92 / (v.length - 1), Y = x => 24 - (x - b) / (h - b) * 22, n = v.at(-1)
  return <svg width="100" height="26" viewBox="0 0 100 26" className="block" role="img" aria-label={`Tension, ${v.length} dernières mesures`}>
    <line x1="2" x2="94" y1={Y(160)} y2={Y(160)} stroke="#e3dfd3" /><polyline points={v.map((x, i) => `${X(i)},${Y(x)}`).join(' ')} fill="none" stroke="#7d93c4" strokeWidth="1.4" strokeLinejoin="round" />
    <circle cx={X(v.length - 1)} cy={Y(n)} r="2.6" fill={n >= 180 ? '#b3161b' : n >= 160 ? '#c98a12' : '#0033a0'} /></svg>
}

// L'appel passe par le téléphone ou le logiciel d'appel du poste, pas par STOP-MNT.
export const Appeler = ({ telephone, fort }) => telephone
  ? <span className="inline-flex items-center gap-3 whitespace-nowrap"><span className="text-[14px] tabular-nums">{numero(telephone)}</span>
      <a href={`tel:${telephone}`} className={clsx('inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-[14px] font-medium', fort ? 'bg-bleu text-white hover:bg-[#002a85]' : 'bg-white border border-[#dedacf] hover:border-bleu hover:text-bleu')}><Phone size={14} />Appeler</a></span>
  : <span className="text-[14px] text-doux">Numéro non renseigné</span>

// « Prendre en charge » : le médecin signale qu'il s'occupe du patient (acquittement).
export function PrendreEnCharge({ alertes, secondaire }) {
  const { prendreEnCharge } = useSuivi()
  const [occupe, setOccupe] = useState(false), [echec, setEchec] = useState(false)
  const agir = async e => {
    e.stopPropagation(); setOccupe(true); setEchec(false)
    try { await prendreEnCharge(alertes.map(a => a.id)) } catch { setEchec(true) } finally { setOccupe(false) }
  }
  return <span className="inline-flex flex-col items-end gap-1">
    <Bouton onClick={agir} disabled={occupe} secondaire={secondaire}>
      {occupe ? <Loader2 size={15} className="animate-spin" /> : <Check size={15} strokeWidth={2.2} />}
      Prendre en charge
    </Bouton>
    {echec && <span className="text-[12.5px] text-grave">Échec, réessayez</span>}
  </span>
}

export const Spinner = () => <div className="flex items-center justify-center gap-3 h-56 text-doux"><Loader2 className="animate-spin" size={22} />Chargement</div>
export const EmptyState = ({ icon: Icon, message, sous }) => (
  <div className="flex flex-col items-center justify-center text-center py-12 px-6"><Icon size={34} strokeWidth={1.6} className="text-ok" /><p className="text-[15px] font-medium mt-3">{message}</p>{sous && <p className="text-[13.5px] text-doux mt-1 max-w-md">{sous}</p>}</div>
)
