// src/pages/Alertes.jsx : les patients à voir, puis l'historique des prises en charge
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { CheckCircle2, History } from 'lucide-react'
import clsx from 'clsx'
import api from '../api/client'
import { useSuivi } from '../contexts/SuiviContext'
import { Card, EmptyState, Etat, Spinner, Titre } from '../components/ui'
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
    <div className="space-y-6">
      <Titre>Alertes</Titre>
      <div className="inline-flex bg-white border border-ligne rounded-lg p-0.5" role="tablist">
        {onglets.map(([k, t]) => <button key={k} role="tab" aria-selected={vue === k} onClick={() => setVue(k)}
          className={clsx('px-3 py-1.5 rounded-md text-[14px] font-medium', vue === k ? 'bg-[#f1efe8] text-encre' : 'text-doux hover:text-encre')}>{t}</button>)}
      </div>
      {vue === 'ouvertes' && <Card className="overflow-hidden [&>div:first-child]:border-t-0">
        {aVoir.length === 0 ? <EmptyState icon={CheckCircle2} message="Aucune alerte" />
          : aVoir.map(p => <LignePatientAVoir key={p.patient_id} p={p} />)}
      </Card>}
      {vue === 'faites' && (!faites ? <Spinner /> : <Card className="overflow-hidden">
        {faites.length === 0 ? <EmptyState icon={History} message="Aucun historique" /> :
          <div className="overflow-x-auto"><table className="w-full min-w-[560px] text-[14px]">
            <thead><tr className="text-left text-doux text-[13.5px]">{['Patient', 'Alerte', 'Gravité', 'Pris en charge par', 'Délai'].map(h => <th key={h} className="px-5 py-3.5 font-medium">{h}</th>)}</tr></thead>
            <tbody>{faites.map(a => {
              const l = lireAlerte(a)
              return <tr key={a.id} className="border-t border-ligne hover:bg-fond">
                <td className="px-5 py-3"><Link to={`/patients/${a.patient_id}`} className="font-medium hover:text-bleu">{nomComplet(a)}</Link><br /><span className="text-doux text-[13.5px]">{COMMUNES[a.commune] ?? ''}</span></td>
                <td className="px-5 py-3">{l.titre} <b className="font-semibold">{l.valeur}</b> {l.unite}</td>
                <td className="px-5 py-3"><Etat niveau={a.niveau} /></td>
                <td className="px-5 py-3">{a.prise_en_charge.par ?? 'un soignant'}<br /><span className="text-doux text-[13.5px]">{quand(a.prise_en_charge.t)}</span></td>
                <td className="px-5 py-3 tabular-nums">{duree(new Date(a.prise_en_charge.t) - new Date(a.timestamp))}</td>
              </tr>
            })}</tbody>
          </table></div>}
      </Card>)}
    </div>
  )
}
