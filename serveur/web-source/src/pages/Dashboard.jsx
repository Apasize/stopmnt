// src/pages/Dashboard.jsx : tableau de bord
import { Link, useNavigate } from 'react-router-dom'
import { CheckCircle2, ChevronRight } from 'lucide-react'
import { useSuivi } from '../contexts/SuiviContext'
import { Card, CardHeader, EmptyState, Etat, Spinner, Tendance, Titre, Avatar } from '../components/ui'
import { COMMUNES, ETATS, ilya, lireAlerte, lireMesure, nomComplet } from '../lib/metier'

export function LignePatientAVoir({ p }) {
  const navigate = useNavigate(), { patients } = useSuivi(), l = lireAlerte(p.derniere), e = ETATS[p.niveau], n = p.alertes.length
  const v = patients.find(x => x.patient_id === p.patient_id), der = v && (l.unite === 'mmHg' ? v.derniere_tension : v.derniere_glycemie)
  const suite = der && new Date(der.t) - new Date(p.derniere.timestamp) > 60000 ? lireMesure(der) : null
  return (
    <div onClick={() => navigate(`/patients/${p.patient_id}`)} className="flex items-center flex-wrap sm:flex-nowrap gap-x-5 gap-y-1 px-4 sm:px-5 py-3 border-t border-ligne cursor-pointer hover:bg-fond">
      <div className="w-full sm:w-[210px] flex-shrink-0">
        <p className="text-[15px] font-semibold leading-snug">{nomComplet(p)}</p>
        <p className="text-[13.5px] text-doux">{COMMUNES[p.commune] ?? 'Commune non renseignée'}, {ilya(p.derniere.timestamp)}</p>
      </div>
      <div className="flex-1 min-w-0">
        <p className="text-[14.5px]">{l.titre} <b className={`font-semibold tabular-nums ml-1 ${e.texte}`}>{l.valeur}</b> <span className="text-[13.5px]">{l.unite}</span></p>
        {n > 1 && <p className="text-[13.5px] text-doux">{n} alertes</p>}
      </div>
      <Tendance v={v?.tendance} />
      {suite && <div className="w-[130px] text-[13.5px] text-doux">puis <b className="font-medium text-encre tabular-nums">{suite.valeur}</b>{suite.niveau !== 'normale' && <div className="mt-0.5"><Etat niveau={suite.niveau} /></div>}</div>}
      <ChevronRight size={16} className="text-doux flex-shrink-0" />
    </div>
  )
}

export default function Dashboard() {
  const { pret, aVoir, patients, etat } = useSuivi()
  const navigate = useNavigate()
  if (!pret) return <Spinner />
  const critiques = aVoir.filter(p => p.niveau === 'critique').length
  const enLiaison = patients.filter(p => p.etat === 'actif').length
  const sansNouvelles = patients.filter(p => ['muet', 'jamais'].includes(p.etat)).length
  const chiffres = [
    [critiques, 'Critiques', critiques ? 'text-grave' : ''], [aVoir.length - critiques, 'À surveiller', aVoir.length > critiques ? 'text-veille' : ''],
    [patients.length - aVoir.length, 'Sans alerte', ''], [enLiaison, 'En liaison', ''], [sansNouvelles, 'Sans nouvelles', '']]
  return (
    <div className="space-y-5">
      <Titre action={<span className="text-[14px] text-doux">{new Date().toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })}</span>}>Tableau de bord</Titre>

      <Card className="grid grid-cols-3 md:grid-cols-5 md:divide-x divide-ligne">
        {chiffres.map(([n, mot, c]) => <div key={mot} className="px-4 sm:px-5 py-3 sm:py-3.5"><p className={`text-[21px] font-semibold tabular-nums leading-tight ${c}`}>{n}</p><p className="text-[13.5px] text-doux">{mot}</p></div>)}
      </Card>

      <Card className="overflow-hidden">
        <CardHeader title="Alertes en cours"
          action={aVoir.length > 5 && <button onClick={() => navigate('/alertes')} className="text-bleu text-[14px] font-medium hover:underline whitespace-nowrap">Toutes ({aVoir.length})</button>} />
        {aVoir.length === 0
          ? <EmptyState icon={CheckCircle2} message="Aucune alerte" />
          : aVoir.slice(0, 5).map(p => <LignePatientAVoir key={p.patient_id} p={p} />)}
      </Card>

      <Card className="overflow-hidden">
        <CardHeader title="Dernières mesures" />
        {etat.derniers_messages.filter(m => ['tension', 'glycemie', 'oxymetrie', 'temperature', 'pouls'].includes(lireMesure(m).type)).slice(0, 6).map(m => {
          const l = lireMesure(m)
          return (
            <Link key={m.id} to={`/patients/${m.patient_id}`} className="eclairer flex items-center flex-wrap sm:flex-nowrap gap-x-3.5 gap-y-0.5 px-4 sm:px-5 py-2 border-t border-ligne hover:bg-fond">
              <Avatar {...m} size="sm" />
              <span className="flex-1 sm:flex-none sm:w-[210px] text-[14.5px] font-medium truncate">{nomComplet(m)}</span>
              <span className="order-1 sm:order-none basis-full sm:basis-auto pl-[42px] sm:pl-0 sm:w-[200px] text-[14.5px]">{l.titre} <b className="font-semibold tabular-nums">{l.valeur}</b> <span className="text-doux text-[13.5px]">{l.unite}</span></span>
              {l.niveau && l.niveau !== 'normale' && <span className="order-2 sm:order-none pl-[42px] sm:pl-0"><Etat niveau={l.niveau} /></span>}
              <span className="sm:ml-auto text-[13.5px] text-doux">{m.differe && 'différée, '}{ilya(m.t)}</span>
              <ChevronRight size={15} className="text-doux hidden sm:block" />
            </Link>)
        })}
      </Card>
    </div>
  )
}
