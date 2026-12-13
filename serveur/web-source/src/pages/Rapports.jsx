// src/pages/Rapports.jsx : chiffres d'ensemble par département, sans aucun nom
import { useEffect, useState } from 'react'
import { Download } from 'lucide-react'
import api from '../api/client'
import { Bouton, Card, Spinner, Titre } from '../components/ui'
import { DEPTS, nombre } from '../lib/metier'

const COL = [['nb_patients', 'Patients suivis', '#7d93c4'], ['nb_mesures', 'Mesures reçues', '#7d93c4'], ['surveiller', 'Alertes à surveiller', '#b9b4a6'], ['critiques', 'Alertes critiques', '#b3161b']]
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
      <Titre action={<Bouton secondaire onClick={exporter}><Download size={15} />Exporter</Bouton>}>Rapports</Titre>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">{COL.map(([k, t]) => <Card key={k} className="px-5 py-4"><p className="text-[14px] text-doux">{t}</p><p className={`text-[20px] font-semibold tabular-nums leading-tight `}>{nombre(tot(k))}</p></Card>)}</div>
      <Card className="overflow-hidden"><div className="overflow-x-auto"><table className="w-full min-w-[560px] text-[14.5px]"><thead><tr className="text-left text-doux text-[13.5px]"><th className="px-5 py-3 font-medium">Département</th>{COL.map(c => <th key={c[0]} className="px-5 font-medium w-[21%]">{c[1]}</th>)}</tr></thead>
        <tbody>{lignes.map(l => <tr key={l.d} className="border-t border-ligne"><td className="px-5 py-3 font-medium">{DEPTS[l.d]}</td>{COL.map(([k, , c]) => <td key={k} className="px-5"><span className="font-semibold tabular-nums">{nombre(l[k] ?? 0)}</span><span className="block h-1 rounded-full mt-1.5 bg-fond"><i className="block h-1 rounded-full" style={{ width: `${Math.max(l[k] ? 3 : 0, 100 * (l[k] ?? 0) / Math.max(1, ...lignes.map(x => x[k] ?? 0)))}%`, background: c }} /></span></td>)}</tr>)}</tbody></table></div></Card>
    </div>
  )
}
