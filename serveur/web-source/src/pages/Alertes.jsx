// src/pages/Alertes.jsx : les patients à voir, puis l'historique des prises en charge
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { CheckCircle2, History } from 'lucide-react'
import api from '../api/client'
import { useSuivi } from '../contexts/SuiviContext'
import { Card, EmptyState, Onglets, Pastille, Spinner, Tableau } from '../components/ui'
import { LignePatientAVoir } from './Dashboard'
import { COMMUNES, duree, lireAlerte, nomComplet, quand } from '../lib/metier'

export default function Alertes() {
  const { pret, aVoir, alertes } = useSuivi()
  const [vue, setVue] = useState('ouvertes'), [faites, setFaites] = useState(null)
  useEffect(() => {
    if (vue !== 'faites') return
    api.get('/alertes?acquittees=true&limite=300')
      .then(r => setFaites(r.data.filter(a => a.prise_en_charge).sort((a, b) => new Date(b.prise_en_charge.t) - new Date(a.prise_en_charge.t)).slice(0, 60)))
      .catch(() => setFaites([]))
  }, [vue, alertes.length])
  if (!pret) return <Spinner />
  const onglets = [['ouvertes', `En cours (${aVoir.length})`], ['faites', 'Historique']]
  return (
    <div className="space-y-5">
      <Onglets valeur={vue} options={onglets} onChange={setVue} label="Alertes" />
      {vue === 'ouvertes' && <Card className="overflow-hidden [&>div:first-child]:border-t-0">
        {aVoir.length === 0 ? <EmptyState icon={CheckCircle2} message="Aucune alerte" />
          : aVoir.map(p => <LignePatientAVoir key={p.patient_id} p={p} />)}
      </Card>}
      {vue === 'faites' && (!faites ? <Spinner /> : <Card className="overflow-hidden">
        {faites.length === 0 ? <EmptyState icon={History} message="Aucun historique" /> :
          <Tableau min={560} entetes={['Patient', 'Alerte', 'Gravité', 'Pris en charge par', 'Délai']}>{faites.map(a => {
            const l = lireAlerte(a)
            return <tr key={a.id} className="hover:bg-teinte">
              <td><Link to={`/patients/${a.patient_id}`} className="font-medium hover:text-bleu">{nomComplet(a)}</Link><br /><span className="text-doux text-aide">{COMMUNES[a.commune] ?? ''}</span></td>
              <td>{l.titre} <b className="font-semibold tabular-nums">{l.valeur}</b> {l.unite}</td>
              <td><Pastille niveau={a.niveau} /></td>
              <td>{a.prise_en_charge.par ?? 'un soignant'}<br /><span className="text-doux text-aide">{quand(a.prise_en_charge.t)}</span></td>
              <td className="tabular-nums">{duree(new Date(a.prise_en_charge.t) - new Date(a.timestamp))}</td>
            </tr>
          })}</Tableau>}
      </Card>)}
    </div>
  )
}
