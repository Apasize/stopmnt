// src/pages/Supervision.jsx : « État du système », dit en clair
import { Link } from 'react-router-dom'
import { BellRing, Database, HeartPulse, Radio, XCircle } from 'lucide-react'
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { useSuivi } from '../contexts/SuiviContext'
import { Card, CardHeader, Liaison, Spinner, Titre } from '../components/ui'
import { COMMUNES, LIAISON, heure, ilya, nombre, nomComplet, pluriel } from '../lib/metier'

function Maillon({ Icon, nom, role, detail, ok }) {
  return <Card className="p-4"><div className="flex items-center gap-3"><Icon size={18} strokeWidth={1.7} className="text-doux" />
    {ok ? <span className="ml-auto flex items-center gap-1.5 text-doux text-[13px]"><i className="w-1.5 h-1.5 rounded-full bg-ok" />Fonctionne</span> : <span className="ml-auto flex items-center gap-1.5 text-grave text-[13.5px] font-medium"><XCircle size={15} />En panne</span>}</div>
    <p className="text-[14.5px] font-semibold mt-2.5">{nom}</p><p className="text-[13.5px] text-doux">{role}</p><p className="text-[13.5px] mt-2">{detail}</p></Card>
}

export default function Supervision() {
  const { etat, pret } = useSuivi()
  if (!pret) return <Spinner />
  const s = etat.services, d = etat.delai_s, tousOk = Object.values(s).every(x => x.ok)
  const par = k => etat.ponts.filter(p => p.etat === k).length
  return (
    <div className="space-y-5">
      <Titre sous={tousOk ? undefined : 'Un service ne répond pas'}>État du système</Titre>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <Maillon Icon={Radio} nom="Mosquitto" role="Réception MQTT" ok={s.mqtt.ok} detail={`${nombre(s.mqtt.points_derniere_heure)} messages par heure`} />
        <Maillon Icon={Database} nom="PostgreSQL" role="Dossiers et mesures" ok={s.postgres.ok} detail={`${nombre(s.postgres.ms, 1)} ms`} />
        <Maillon Icon={HeartPulse} nom="InfluxDB" role="Séries continues" ok={s.influxdb.ok} detail={`${nombre(s.influxdb.ms)} ms`} />
        <Maillon Icon={BellRing} nom="Redis" role="File des notifications" ok={s.redis.ok} detail={s.redis.alertes_en_file ? `${s.redis.alertes_en_file} en attente` : 'file vide'} />
      </div>
      <div className="grid lg:grid-cols-[1fr_1.5fr] gap-4 [&>*]:min-w-0">
        <Card className="px-5 py-4"><h2 className="text-[15px] font-semibold mb-2">Acheminement, 24 h</h2>
          {[['Délai médian', d.p50 == null ? '' : d.p50 < 1 ? '< 1 s' : `${nombre(d.p50, 1)} s`], ['95e centile', d.p95 == null ? '' : `${nombre(Math.max(d.p95, 0.1), 1)} s`], ['Mesures différées', d.differees_24h]].map(([t, v]) => <p key={t} className="flex justify-between text-[14px] py-1.5 border-t border-ligne"><span className="text-doux">{t}</span><b className="font-medium tabular-nums">{v}</b></p>)}
        </Card>
        <Card><CardHeader title="Mesures par heure" />
          <div className="px-3 pb-4"><ResponsiveContainer width="100%" height={200} minWidth={200}><BarChart data={etat.debit_horaire} margin={{ right: 18, left: 0 }}>
            <CartesianGrid vertical={false} stroke="#ece9e1" /><XAxis dataKey="h" tickFormatter={h => `${new Date(h).getHours()} h`} tick={{ fontSize: 12, fill: '#6a717d' }} tickLine={false} axisLine={false} minTickGap={26} /><YAxis allowDecimals={false} tick={{ fontSize: 12, fill: '#6a717d' }} tickLine={false} axisLine={false} width={44} />
            <Tooltip cursor={{ fill: '#f3f1ea' }} labelFormatter={h => `De ${heure(h)} à ${heure(new Date(new Date(h).getTime() + 36e5))}`} formatter={v => [v, 'mesures']} /><Bar dataKey="n" fill="#7d93c4" radius={[3, 3, 0, 0]} maxBarSize={14} isAnimationActive={false} /></BarChart></ResponsiveContainer></div></Card>
      </div>
      <Card className="overflow-hidden">
        <CardHeader title="Ponts"
          action={<div className="flex gap-5 text-[13.5px] whitespace-nowrap">{['actif', 'silencieux', 'muet'].map(k => <span key={k} title={LIAISON[k].aide} className="flex items-center gap-2"><i className="w-1.5 h-1.5 rounded-full" style={{ background: LIAISON[k].hex }} />{par(k)} {LIAISON[k].mot.toLowerCase()}</span>)}</div>} />
        <div className="overflow-x-auto"><table className="w-full min-w-[560px] text-[14px]"><thead><tr className="text-left text-doux text-[13.5px]">{['Patient', 'Commune', 'Liaison', 'Dernier récapitulatif', 'Renvoyées'].map(h => <th key={h} className="px-5 py-2.5 font-medium">{h}</th>)}</tr></thead>
          <tbody>{etat.ponts.map(p => <tr key={p.patient_id} className="border-t border-ligne hover:bg-fond">
            <td className="px-5 py-2"><Link to={`/patients/${p.patient_id}`} className="font-medium hover:text-bleu whitespace-nowrap">{nomComplet(p)}</Link></td><td className="px-5">{COMMUNES[p.commune] ?? ''}</td>
            <td className="px-5"><Liaison etat={p.etat} detail={p.dernier_contact && ilya(p.dernier_contact)} /></td>
            <td className="px-5">{p.dernier_recap ? <>{ilya(p.dernier_recap)}, {p.manquants_recap > 0 ? <b className="font-semibold text-veille">{pluriel(p.manquants_recap, 'manquante')}</b> : 'complet'}</> : null}</td>
            <td className="px-5 tabular-nums">{p.renvoyees_24h || 0}</td></tr>)}</tbody></table></div>
      </Card>
    </div>
  )
}
