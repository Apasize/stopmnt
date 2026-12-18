// src/pages/Rapports.jsx : chiffres d'ensemble par département, sans aucun nom
import { useEffect, useState } from 'react'
import { Activity, AlertTriangle, Download, HeartPulse, Users } from 'lucide-react'
import api from '../api/client'
import { Bouton, Card, CardHeader, Chiffre, Spinner, Tableau } from '../components/ui'
import { cv } from '../lib/charte'
import { DEPTS, nombre } from '../lib/metier'

const COL = [['nb_patients', 'Patients suivis', 'bleu-doux', Users, 'bleu'], ['nb_mesures', 'Mesures reçues', 'bleu-doux', Activity, 'bleu'], ['surveiller', 'Alertes à surveiller', 'veille-point', HeartPulse, 'veille'], ['critiques', 'Alertes critiques', 'grave', AlertTriangle, 'grave']]
export default function Rapports() {
  const [lignes, setLignes] = useState(null)
  useEffect(() => {
    Promise.all(Object.keys(DEPTS).map(d => api.get(`/admin/rapport/${d}`).then(r => ({ d, ...r.data, critiques: r.data.alertes_par_niveau?.critique ?? 0, surveiller: r.data.alertes_par_niveau?.alerte ?? 0 })).catch(() => null)))
      .then(l => setLignes(l.filter(x => x && x.nb_mesures > 0).sort((a, b) => b.nb_mesures - a.nb_mesures)))
  }, [])
  if (!lignes) return <Spinner />
  const tot = k => lignes.reduce((s, l) => s + (l[k] ?? 0), 0)
  const exporter = () => {
    const csv = '﻿' + [['Département', ...COL.map(c => c[1])], ...lignes.map(l => [DEPTS[l.d], ...COL.map(c => l[c[0]] ?? 0)])].map(l => l.join(';')).join('\n')
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' })); a.download = `stopmnt_rapport_${new Date().toISOString().slice(0, 10)}.csv`; a.click(); URL.revokeObjectURL(a.href)
  }
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">{COL.map(([k, t, , Icon, ton]) => <Chiffre key={k} Icon={Icon} ton={ton} valeur={nombre(tot(k))} libelle={t} />)}</div>
      <Card className="overflow-hidden"><CardHeader title="Par département" sous="Chiffres agrégés, sans aucun nom de patient"
        action={<Bouton variante="secondaire" taille="sm" onClick={exporter}><Download size={15} />Exporter</Bouton>} />
        <Tableau min={560} entetes={['Département', ...COL.map(c => [c[1], 'w-[21%]'])]}>
        {lignes.map(l => <tr key={l.d}><td className="font-medium">{DEPTS[l.d]}</td>{COL.map(([k, , c]) => <td key={k}><span className="font-semibold tabular-nums">{nombre(l[k] ?? 0)}</span><span className="block h-1 rounded-full mt-1.5 bg-neutre-pale"><i className="block h-1 rounded-full" style={{ width: `${Math.max(l[k] ? 3 : 0, 100 * (l[k] ?? 0) / Math.max(1, ...lignes.map(x => x[k] ?? 0)))}%`, background: cv(c) }} /></span></td>)}</tr>)}
      </Tableau></Card>
    </div>
  )
}
