// src/pages/Patients.jsx : tous les patients, leur dernier état connu, vraiment lu dans la base
import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Search, UserPlus, Users } from 'lucide-react'
import { useSuivi } from '../contexts/SuiviContext'
import { Avatar, Card, CardHeader, Champ, EmptyState, Etat, Filtres, Liaison, Liste, Pagination, Pastille, Spinner, Tableau, Tendance } from '../components/ui'
import { COMMUNES, DEPTS, ilya, lireMesure, nomComplet, pluriel } from '../lib/metier'
import { classeBouton } from '../lib/charte'

const PAR_PAGE = 25
const sansAccent = t => t.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
const rang = p => p.critiques_ouvertes > 0 ? 0 : p.alertes_ouvertes > 0 ? 1 : 2

function Valeur({ m }) {
  if (!m) return <span className="text-doux">pas encore</span>
  const l = lireMesure(m)
  return <span className="inline-flex items-center gap-3"><span className={`tabular-nums ${l.niveau === 'critique' ? 'text-grave font-semibold' : ''}`}>{l.valeur}</span>{l.niveau !== 'normale' && <Etat niveau={l.niveau} />}</span>
}

export default function Patients() {
  const { pret, patients } = useSuivi(), navigate = useNavigate()
  const [q, setQ] = useState(''), [commune, setCommune] = useState(''), [page, setPage] = useState(0)
  if (!pret) return <Spinner />
  const liste = patients.filter(p => sansAccent(`${p.prenom} ${p.nom} ${p.patient_id}`).includes(sansAccent(q)) && (!commune || p.commune === commune))
    .sort((a, b) => rang(a) - rang(b) || (a.nom ?? '').localeCompare(b.nom ?? ''))
  const communes = [...new Set(patients.map(p => p.commune).filter(Boolean))].sort()
  const ici = Math.min(page, Math.max(0, Math.ceil(liste.length / PAR_PAGE) - 1))
  const filtrer = f => v => { f(v); setPage(0) }
  return (
    <div className="space-y-5">
      <Card className="overflow-hidden">
        <CardHeader title={q || commune ? pluriel(liste.length, 'patient trouvé', 'patients trouvés') : 'Tous les patients'}
          sous={q || commune ? `sur ${pluriel(patients.length, 'patient suivi', 'patients suivis')}` : pluriel(patients.length, 'patient suivi', 'patients suivis')}
          action={<Filtres>
            <label className="relative w-56 max-w-full"><span className="sr-only">Chercher un patient</span><Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-doux" />
              <Champ value={q} onChange={e => filtrer(setQ)(e.target.value)} placeholder="Chercher un nom" taille="sm" className="pl-9 pr-3" /></label>
            <Liste taille="sm" value={commune} onChange={e => filtrer(setCommune)(e.target.value)} aria-label="Commune">
              <option value="">Toutes les communes</option>{communes.map(c => <option key={c} value={c}>{COMMUNES[c]}</option>)}
            </Liste>
            <Link to="/patients/nouveau" className={classeBouton('primaire', 'sm')}><UserPlus size={15} />Nouveau patient</Link>
          </Filtres>} />
        {liste.length === 0 ? <EmptyState icon={Users} message="Aucun patient ne correspond" /> : <>
          <Tableau entetes={['Patient', ['Tendance', 'hidden md:table-cell'], 'Tension, mmHg', ['Glycémie, g/L', 'hidden md:table-cell'], ['Alertes', 'hidden lg:table-cell'], ['Liaison', 'hidden lg:table-cell']]}>
            {liste.slice(ici * PAR_PAGE, (ici + 1) * PAR_PAGE).map(p => (
              <tr key={p.patient_id} onClick={() => navigate(`/patients/${p.patient_id}`)} className="hover:bg-teinte cursor-pointer">
                <td><div className="flex items-center gap-3.5"><Avatar {...p} size="sm" /><div><p className="font-medium sm:whitespace-nowrap">{nomComplet(p)}</p><p className="text-aide text-doux">{COMMUNES[p.commune] ?? DEPTS[p.departement] ?? ''}</p></div></div></td>
                <td className="hidden md:table-cell"><Tendance v={p.tendance} /></td>
                <td><Valeur m={p.derniere_tension} /></td>
                <td className="hidden md:table-cell"><Valeur m={p.derniere_glycemie} /></td>
                <td className="hidden lg:table-cell">{p.alertes_ouvertes > 0 ? <Pastille niveau={p.critiques_ouvertes > 0 ? 'critique' : 'alerte'} mot={pluriel(p.alertes_ouvertes, 'alerte')} /> : <span className="text-doux">0</span>}</td>
                <td className="hidden lg:table-cell"><Liaison etat={p.etat} detail={p.dernier_contact ? ilya(p.dernier_contact) : null} /></td>
              </tr>))}
          </Tableau>
          <Pagination page={ici} parPage={PAR_PAGE} total={liste.length} mot="patients" onPage={setPage} />
        </>}
      </Card>
    </div>
  )
}
