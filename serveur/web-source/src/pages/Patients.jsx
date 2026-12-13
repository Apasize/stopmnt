// src/pages/Patients.jsx : tous les patients, leur dernier état connu, vraiment lu dans la base
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Search, Users } from 'lucide-react'
import { useSuivi } from '../contexts/SuiviContext'
import { Avatar, Card, EmptyState, Etat, Liaison, Spinner, Tendance, Titre } from '../components/ui'
import { COMMUNES, DEPTS, ilya, lireMesure, nomComplet, pluriel } from '../lib/metier'

const sansAccent = t => t.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
const rang = p => p.critiques_ouvertes > 0 ? 0 : p.alertes_ouvertes > 0 ? 1 : 2

function Valeur({ m }) {
  if (!m) return <span className="text-doux">pas encore</span>
  const l = lireMesure(m)
  return <span className="inline-flex items-center gap-3"><span className={`tabular-nums ${l.niveau === "critique" ? "text-grave font-semibold" : ""}`}>{l.valeur}</span>{l.niveau !== "normale" && <Etat niveau={l.niveau} />}</span>
}

export default function Patients() {
  const { pret, patients } = useSuivi(), navigate = useNavigate()
  const [q, setQ] = useState(''), [commune, setCommune] = useState('')
  if (!pret) return <Spinner />
  const liste = patients.filter(p => sansAccent(`${p.prenom} ${p.nom} ${p.patient_id}`).includes(sansAccent(q)) && (!commune || p.commune === commune))
    .sort((a, b) => rang(a) - rang(b) || (a.nom ?? '').localeCompare(b.nom ?? ''))
  const communes = [...new Set(patients.map(p => p.commune).filter(Boolean))].sort()
  return (
    <div className="space-y-5">
      <Titre>Patients <span className="text-doux font-normal">{patients.length}</span></Titre>
      <div className="flex gap-3">
        <label className="relative flex-1 max-w-xs"><span className="sr-only">Chercher un patient</span><Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-doux" />
          <input value={q} onChange={e => setQ(e.target.value)} placeholder="Chercher un nom" className="w-full bg-white border border-ligne rounded-lg pl-10 pr-4 py-2 text-[14.5px]" /></label>
        <select value={commune} onChange={e => setCommune(e.target.value)} aria-label="Commune" className="bg-white border border-ligne rounded-lg px-3 text-[14.5px] min-w-0 max-w-[46%]">
          <option value="">Toutes les communes</option>{communes.map(c => <option key={c} value={c}>{COMMUNES[c]}</option>)}
        </select>
      </div>
      <Card className="overflow-hidden">
        {liste.length === 0 ? <EmptyState icon={Users} message="Aucun patient ne correspond" /> :
          <table className="w-full text-[14.5px]">
            <thead><tr className="text-left text-doux text-[13.5px]">{[['Patient'], ['Tendance', 1], ['Tension, mmHg'], ['Glycémie, g/L', 1], ['Alertes', 2], ['Liaison', 2]].map(([h, large]) => <th key={h} className={`px-3 sm:px-5 py-2.5 font-medium ${['', 'hidden md:table-cell', 'hidden lg:table-cell'][large ?? 0]}`}>{h}</th>)}</tr></thead>
            <tbody>{liste.map(p => (
              <tr key={p.patient_id} onClick={() => navigate(`/patients/${p.patient_id}`)} className="border-t border-ligne hover:bg-fond cursor-pointer">
                <td className="px-3 sm:px-5 py-2"><div className="flex items-center gap-3.5"><Avatar {...p} size="sm" /><div><p className="font-medium sm:whitespace-nowrap">{nomComplet(p)}</p><p className="text-[13.5px] text-doux">{COMMUNES[p.commune] ?? DEPTS[p.departement] ?? ''}</p></div></div></td>
                <td className="hidden md:table-cell px-5 py-2"><Tendance v={p.tendance} /></td>
                <td className="px-3 sm:px-5 py-2"><Valeur m={p.derniere_tension} /></td>
                <td className="hidden md:table-cell px-5 py-2"><Valeur m={p.derniere_glycemie} /></td>
                <td className="hidden lg:table-cell px-5 py-2">{p.alertes_ouvertes > 0 ? <Etat niveau={p.critiques_ouvertes > 0 ? 'critique' : 'alerte'} mot={pluriel(p.alertes_ouvertes, 'alerte')} /> : <span className="text-doux">0</span>}</td>
                <td className="hidden lg:table-cell px-5 py-2"><Liaison etat={p.etat} detail={p.dernier_contact ? ilya(p.dernier_contact) : null} /></td>
              </tr>))}</tbody>
          </table>}
      </Card>
    </div>
  )
}
