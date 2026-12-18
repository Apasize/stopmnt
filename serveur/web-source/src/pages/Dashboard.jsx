// src/pages/Dashboard.jsx : tableau de bord
import { Link, useNavigate } from 'react-router-dom'
import { AlertTriangle, CheckCircle2, ChevronRight, HeartPulse, Wifi, WifiOff } from 'lucide-react'
import { useSuivi } from '../contexts/SuiviContext'
import { Avatar, Bouton, Card, CardHeader, Chiffre, EmptyState, Etat, Spinner, Tendance } from '../components/ui'
import { COMMUNES, ETATS, ilya, lireAlerte, lireMesure, nomComplet, pluriel } from '../lib/metier'

export function LignePatientAVoir({ p }) {
  const navigate = useNavigate(), { patients } = useSuivi(), l = lireAlerte(p.derniere), e = ETATS[p.niveau], n = p.alertes.length
  const v = patients.find(x => x.patient_id === p.patient_id), der = v && (l.unite === 'mmHg' ? v.derniere_tension : v.derniere_glycemie)
  const suite = der && new Date(der.t) - new Date(p.derniere.timestamp) > 60000 ? lireMesure(der) : null
  return (
    <div onClick={() => navigate(`/patients/${p.patient_id}`)} className="flex items-center flex-wrap sm:flex-nowrap gap-x-5 gap-y-1 px-4 sm:px-5 py-3 border-t border-ligne cursor-pointer hover:bg-teinte">
      <div className="w-full sm:w-[210px] flex-shrink-0">
        <p className="font-semibold">{nomComplet(p)}</p>
        <p className="text-aide text-doux">{COMMUNES[p.commune] ?? 'Commune non renseignée'}, {ilya(p.derniere.timestamp)}</p>
      </div>
      <div className="flex-1 min-w-0">
        <p>{l.titre} <b className={`font-semibold tabular-nums ml-1 ${e.texte}`}>{l.valeur}</b> <span className="text-aide">{l.unite}</span></p>
        {n > 1 && <p className="text-aide text-doux">{n} alertes</p>}
      </div>
      <div className="hidden sm:block"><Tendance v={v?.tendance} /></div>
      {suite && <div className="w-[130px] text-aide text-doux">puis <b className="font-medium text-encre tabular-nums">{suite.valeur}</b>{suite.niveau !== 'normale' && <div className="mt-0.5"><Etat niveau={suite.niveau} /></div>}</div>}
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
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 [&>*:last-child]:col-span-2 lg:[&>*:last-child]:col-span-1">
        <Chiffre Icon={AlertTriangle} ton="grave" fort={critiques > 0} valeur={critiques} libelle="Critiques" detail={critiques ? 'à voir en premier' : 'aucune en cours'} />
        <Chiffre Icon={HeartPulse} ton="veille" fort={aVoir.length > critiques} valeur={aVoir.length - critiques} libelle="À surveiller" />
        <Chiffre Icon={CheckCircle2} ton="ok" valeur={patients.length - aVoir.length} libelle="Sans alerte" detail={`sur ${pluriel(patients.length, 'patient')}`} />
        <Chiffre Icon={Wifi} ton="bleu" valeur={enLiaison} libelle="En liaison" detail="moins de 15 min" part={patients.length ? enLiaison / patients.length : null} />
        <Chiffre Icon={WifiOff} valeur={sansNouvelles} libelle="Sans nouvelles" detail="plus de 24 h" />
      </div>

      <Card className="overflow-hidden">
        <CardHeader title="Alertes en cours"
          action={aVoir.length > 5 && <Bouton variante="discret" onClick={() => navigate('/alertes')}>Toutes ({aVoir.length})</Bouton>} />
        {aVoir.length === 0
          ? <EmptyState icon={CheckCircle2} message="Aucune alerte" />
          : aVoir.slice(0, 5).map(p => <LignePatientAVoir key={p.patient_id} p={p} />)}
      </Card>

      <Card className="overflow-hidden">
        <CardHeader title="Dernières mesures" />
        {etat.derniers_messages.filter(m => ['tension', 'glycemie', 'oxymetrie', 'temperature', 'pouls'].includes(lireMesure(m).type)).slice(0, 6).map(m => {
          const l = lireMesure(m)
          return (
            <Link key={m.id} to={`/patients/${m.patient_id}`} className="eclairer flex items-center flex-wrap sm:flex-nowrap gap-x-3.5 gap-y-0.5 px-4 sm:px-5 py-2.5 border-t border-ligne hover:bg-teinte">
              <Avatar {...m} size="sm" />
              <span className="flex-1 sm:flex-none sm:w-[210px] font-medium truncate">{nomComplet(m)}</span>
              <span className="order-1 sm:order-none basis-full sm:basis-auto pl-[42px] sm:pl-0 sm:w-[200px]">{l.titre} <b className="font-semibold tabular-nums">{l.valeur}</b> <span className="text-doux text-aide">{l.unite}</span></span>
              {l.niveau && l.niveau !== 'normale' && <span className="order-2 sm:order-none pl-[42px] sm:pl-0"><Etat niveau={l.niveau} /></span>}
              <span className="sm:ml-auto text-aide text-doux">{m.differe && 'différée, '}{ilya(m.t)}</span>
              <ChevronRight size={15} className="text-doux hidden sm:block" />
            </Link>)
        })}
      </Card>
    </div>
  )
}
