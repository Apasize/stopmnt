// src/pages/Supervision.jsx : « État du système », dit en clair
import { Link } from 'react-router-dom'
import { BellRing, Database, HeartPulse, Radio } from 'lucide-react'
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { useSuivi } from '../contexts/SuiviContext'
import { Card, CardHeader, Liaison, Pastille, Spinner, Tableau } from '../components/ui'
import { AXE, GRILLE, SURVOL, cv } from '../lib/charte'
import { COMMUNES, LIAISON, heure, ilya, nombre, nomComplet, pluriel } from '../lib/metier'

function Maillon({ Icon, nom, role, detail, ok }) {
  return <Card className="p-4"><div className="flex items-center gap-3"><Icon size={18} strokeWidth={1.7} className="text-doux" />
    <span className="ml-auto"><Pastille niveau={ok ? 'normale' : 'critique'} mot={ok ? 'Fonctionne' : 'En panne'} /></span></div>
    <p className="font-semibold mt-2.5">{nom}</p><p className="text-aide text-doux">{role}</p><p className="text-aide mt-2">{detail}</p></Card>
}

const NOMS = { mqtt: 'Mosquitto', postgres: 'PostgreSQL', influxdb: 'InfluxDB', redis: 'Redis' }

export default function Supervision() {
  const { etat, pret } = useSuivi()
  if (!pret) return <Spinner />
  const s = etat.services, d = etat.delai_s, enPanne = Object.entries(NOMS).filter(([k]) => s[k] && !s[k].ok).map(([, n]) => n)
  const par = k => etat.ponts.filter(p => p.etat === k).length
  return (
    <div className="space-y-5">
      {enPanne.length > 0 && <p role="alert" className="px-4 py-3 rounded-carte bg-grave-pale border border-grave-trait text-grave font-medium">
        {enPanne.length > 1 ? `${enPanne.join(', ')} ne répondent pas` : `${enPanne[0]} ne répond pas`}</p>}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <Maillon Icon={Radio} nom="Mosquitto" role="Réception MQTT" ok={s.mqtt.ok} detail={`${nombre(s.mqtt.points_derniere_heure)} messages par heure`} />
        <Maillon Icon={Database} nom="PostgreSQL" role="Dossiers et mesures" ok={s.postgres.ok} detail={`${nombre(s.postgres.ms, 1)} ms`} />
        <Maillon Icon={HeartPulse} nom="InfluxDB" role="Séries continues" ok={s.influxdb.ok} detail={`${nombre(s.influxdb.ms)} ms`} />
        <Maillon Icon={BellRing} nom="Redis" role="File des notifications" ok={s.redis.ok} detail={s.redis.alertes_en_file ? `${s.redis.alertes_en_file} en attente` : 'file vide'} />
      </div>
      <div className="grid lg:grid-cols-[1fr_1.5fr] gap-4 [&>*]:min-w-0">
        <Card className="px-5 py-4"><h2 className="text-titre-carte font-semibold mb-2">Acheminement, 24 h</h2>
          {[['Délai médian', d.p50 == null ? '' : d.p50 < 1 ? '< 1 s' : `${nombre(d.p50, 1)} s`], ['95e centile', d.p95 == null ? '' : `${nombre(Math.max(d.p95, 0.1), 1)} s`], ['Mesures différées', d.differees_24h]].map(([t, v]) => <p key={t} className="flex justify-between py-1.5 border-t border-ligne"><span className="text-doux">{t}</span><b className="font-medium tabular-nums">{v}</b></p>)}
        </Card>
        <Card><CardHeader title="Mesures par heure" />
          <div className="px-3 pb-4"><ResponsiveContainer width="100%" height={200} minWidth={200}><BarChart data={etat.debit_horaire} margin={{ right: 18, left: 0 }}>
            <CartesianGrid vertical={false} stroke={GRILLE} /><XAxis dataKey="h" tickFormatter={h => `${new Date(h).getHours()} h`} tick={AXE} tickLine={false} axisLine={false} minTickGap={26} /><YAxis allowDecimals={false} tick={AXE} tickLine={false} axisLine={false} width={44} />
            <Tooltip cursor={{ fill: SURVOL }} labelFormatter={h => `De ${heure(h)} à ${heure(new Date(new Date(h).getTime() + 36e5))}`} formatter={v => [v, 'mesures']} /><Bar dataKey="n" fill={cv('bleu-doux')} radius={[3, 3, 0, 0]} maxBarSize={14} isAnimationActive={false} /></BarChart></ResponsiveContainer></div></Card>
      </div>
      <Card className="overflow-hidden">
        <CardHeader title="Ponts"
          action={<div className="flex flex-wrap gap-x-5 gap-y-1 text-aide whitespace-nowrap">{['actif', 'silencieux', 'muet'].map(k => <span key={k} title={LIAISON[k].aide} className="flex items-center gap-2"><i className="w-1.5 h-1.5 rounded-full" style={{ background: LIAISON[k].point }} />{par(k)} {LIAISON[k].mot.toLowerCase()}</span>)}</div>} />
        <Tableau min={560} entetes={['Patient', 'Commune', 'Liaison', 'Dernier récapitulatif', 'Renvoyées']}>
          {etat.ponts.map(p => <tr key={p.patient_id} className="hover:bg-teinte">
            <td><Link to={`/patients/${p.patient_id}`} className="font-medium hover:text-bleu whitespace-nowrap">{nomComplet(p)}</Link></td><td>{COMMUNES[p.commune] ?? ''}</td>
            <td><Liaison etat={p.etat} detail={p.dernier_contact && ilya(p.dernier_contact)} /></td>
            <td>{p.dernier_recap ? <>{ilya(p.dernier_recap)}, {p.manquants_recap > 0 ? <b className="font-semibold text-veille">{pluriel(p.manquants_recap, 'manquante')}</b> : 'complet'}</> : null}</td>
            <td className="tabular-nums">{p.renvoyees_24h || 0}</td></tr>)}
        </Tableau>
      </Card>
    </div>
  )
}
