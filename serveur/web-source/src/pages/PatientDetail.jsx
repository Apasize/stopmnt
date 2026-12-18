// src/pages/PatientDetail.jsx : la fiche d'un patient
import { useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import { Check, CheckCircle2, UserX } from 'lucide-react'
import { CartesianGrid, Line, LineChart, ReferenceArea, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import clsx from 'clsx'
import { AXE, GRILLE, TEXTE_AXE, cv } from '../lib/charte'
import api from '../api/client'
import { useSuivi } from '../contexts/SuiviContext'
import { Appeler, Avatar, Bouton, Card, CardHeader, EmptyState, Etat, Liaison, PrendreEnCharge, Spinner } from '../components/ui'
import Seuils from '../components/Seuils'
import { COMMUNES, DEPTS, ETATS, heure, ilya, lireAlerte, lireMesure, nombre, nomComplet, pluriel, quand } from '../lib/metier'

const REGLAGES = {
  tension: { titre: 'Tension artérielle', unite: 'mmHg', bas: 50, haut: 220, pas: [60, 100, 140, 180, 220],
    series: [['systolique', 'Systolique', cv('bleu')], ['diastolique', 'Diastolique', cv('bleu-doux')]],
    bandes: ({ systolique: s }) => [[s.alerte_haut, s.critique_haut, cv('veille-voile'), `À surveiller dès ${s.alerte_haut}`], [s.critique_haut, 220, cv('grave-voile'), `Critique dès ${s.critique_haut}`]], cle: 'systolique' },
  glycemie: { titre: 'Glycémie', unite: 'g/L', bas: 0.4, haut: 3, pas: [0.5, 1, 1.5, 2, 2.5, 3],
    series: [['glycemie', 'Glycémie', cv('bleu')]],
    bandes: ({ glycemie: g }) => [[0.4, g.critique_bas, cv('grave-voile'), ''], [g.critique_bas, g.alerte_bas, cv('veille-voile'), ''], [g.alerte_haut, g.critique_haut, cv('veille-voile'), ''], [g.critique_haut, 3, cv('grave-voile'), `Critique dès ${nombre(g.critique_haut, 2)}`]], cle: 'glycemie' },
}
const DEFAUT = { systolique: { alerte_haut: 160, critique_haut: 180 }, diastolique: { alerte_haut: 100, critique_haut: 110 }, glycemie: { critique_bas: 0.7, alerte_bas: 0.8, alerte_haut: 1.8, critique_haut: 2 }
}

function Bulle({ active, payload, r }) {
  if (!active || !payload?.length) return null
  const p = payload[0].payload
  return <div className="bg-white border border-ligne rounded-carte px-4 py-3 shadow-flottant text-aide"><p className="text-doux">{quand(p.t)}</p>
    {r.series.map(([k, n]) => <p key={k}>{n} <b className="font-semibold">{nombre(p[k], 2)}</b> {r.unite}</p>)}<div className="mt-1.5"><Etat niveau={p.niveau} /></div></div>
}

const jour = t => new Date(t).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })
// Graduation de l'axe du temps : l'heure, et le jour quand il change
function Graduation({ x, y, payload, vus }) {
  const p = vus[payload.value]; if (!p) return null
  const neuf = payload.value === 0 || jour(vus[payload.value - 1].t) !== jour(p.t)
  return <g transform={`translate(${x},${y})`}><text dy={15} textAnchor="middle" fontSize={TEXTE_AXE} fill={cv('doux')}>{heure(p.t)}</text>{neuf && <text dy={33} textAnchor="middle" fontSize={TEXTE_AXE} fontWeight={600} fill={cv('encre')}>{jour(p.t)}</text>}</g>
}

function Courbe({ mesures, type, seuils }) {
  const [tout, setTout] = useState(false), r = REGLAGES[type], petit = window.innerWidth < 640, nb = petit ? 6 : 12
  const points = mesures.filter(m => lireMesure(m).type === type).map(m => ({ t: m.timestamp, niveau: lireMesure(m).niveau, ...lireMesure(m).v })).sort((a, b) => new Date(a.t) - new Date(b.t))
  if (!points.length) return null
  const vus = (tout ? points : points.slice(-nb)).map((p, i) => ({ ...p, i }))
  const max = Math.max(r.haut, ...vus.map(p => p[r.cle] * 1.05))
  return (
    <Card>
      <CardHeader title={r.titre} sous={r.unite}
        action={<div className="flex items-center flex-wrap justify-end gap-x-4 sm:gap-x-5 gap-y-1 text-aide">{r.series.length > 1 && r.series.map(([k, n, c]) => <span key={k} className="flex items-center gap-2"><i className="w-5 h-[3px] rounded" style={{ background: c }} />{n}</span>)}
          {points.length > nb && <Bouton variante="discret" taille="sm" onClick={() => setTout(!tout)}>{tout ? `${nb} dernières` : `Toutes (${points.length})`}</Bouton>}</div>} />
      <div className="px-3 pb-4">
        <ResponsiveContainer width="100%" height={240} minWidth={200}>
          <LineChart data={vus} margin={{ top: 22, right: petit ? 14 : 150, bottom: 22, left: petit ? -8 : 6 }}>
            {r.bandes(seuils ?? DEFAUT).filter(([a, b]) => a < b).map(([a, b, c, t]) => <ReferenceArea key={a} y1={a} y2={b === r.haut ? max : b} fill={c} fillOpacity={1} label={t && !petit ? { value: t, position: 'right', ...AXE } : undefined} />)}
            <CartesianGrid vertical={false} stroke={GRILLE} />
            <XAxis dataKey="i" type="number" domain={[-0.4, vus.length - 0.6]} ticks={vus.filter((_, i) => i % Math.ceil(vus.length / nb) === 0).map(p => p.i)} tick={<Graduation vus={vus} />} tickLine={false} axisLine={false} interval={0} />
            <YAxis domain={[r.bas, max]} ticks={r.pas} tick={AXE} tickFormatter={x => nombre(x, 1)} tickLine={false} axisLine={false} width={44} />
            <Tooltip content={<Bulle r={r} />} />
            {type === 'tension' && <ReferenceLine y={140} stroke={cv('discret')} strokeDasharray="5 5" />}
            {r.series.map(([k, , c], j) => <Line key={k} dataKey={k} stroke={c} strokeWidth={j ? 1.5 : 1.8} isAnimationActive={false}
              dot={({ cx, cy, payload }) => {
                const n = payload.niveau, fort = !j && n !== 'normale' && n !== 'elevee'
                return <g key={payload.i}><circle cx={cx} cy={cy} r={fort ? 4.5 : 3} fill={fort ? ETATS[n].point : 'white'} stroke={fort ? 'white' : c} strokeWidth={1.5} />
                  {fort && vus.length <= nb + 2 && <text x={cx} y={cy - 10} textAnchor="middle" fontSize={TEXTE_AXE} fontWeight={600} fill={cv(n === 'critique' ? 'grave' : 'veille')}>{type === 'tension' ? `${nombre(payload.systolique)}/${nombre(payload.diastolique)}` : nombre(payload[k], 2)}</text>}</g>
              }} />)}
          </LineChart>
        </ResponsiveContainer>
      </div>
    </Card>
  )
}

function Tuile({ titre, m }) {
  const l = m && lireMesure(m), e = l?.niveau && ETATS[l.niveau]
  return <Card className="px-5 py-4"><p className="text-aide text-doux">{titre}</p>
    {l ? <><p className={clsx('text-chiffre font-semibold tabular-nums mt-1', l.niveau === 'critique' && 'text-grave')}>{l.valeur} <span className="text-corps font-normal text-doux">{l.unite}</span></p>
      <div className="flex items-center gap-3 mt-2">{e && <Etat niveau={l.niveau} />}<span className="text-aide text-doux">{ilya(m.timestamp)}</span></div></>
      : <p className="text-doux mt-3">Aucune mesure</p>}</Card>
}

// Tant qu'aucune mesure n'est arrivée : où en est le patient dans sa mise en route
function MiseEnRoute({ patient }) {
  const [appareil, setAppareil] = useState(null)
  useEffect(() => {
    let la = true
    api.get('/admin/devices').then(r => la && setAppareil(r.data.some(d => d.patient_id === patient.patient_id && d.actif))).catch(() => {})
    return () => { la = false }
  }, [patient.patient_id])
  const etapes = [
    ['Compte créé', patient.date_inscription ? quand(patient.date_inscription) : null, true],
    ['Téléphone enregistré', appareil ? 'à la première connexion dans l\'application' : 'le patient ne s\'est pas encore connecté dans l\'application', appareil],
    ['Première mesure reçue', 'après l\'appairage du tensiomètre ou de la montre', false],
  ]
  return <Card className="px-5 py-4">
    <h2 className="text-titre-carte font-semibold">Mise en route</h2>
    <p className="text-aide text-doux mt-0.5">Aucune mesure reçue pour l'instant. Identifiant du patient dans l'application : {patient.email ?? 'son adresse email'}.</p>
    <ol className="mt-3 grid sm:grid-cols-3 gap-3">{etapes.map(([t, d, fait]) => <li key={t} className="flex gap-2.5">
      <span className={clsx('mt-0.5 w-5 h-5 flex-shrink-0 rounded-full inline-flex items-center justify-center', fait ? 'bg-ok text-white' : 'border-2 border-ligne-forte')}>{fait && <Check size={12} strokeWidth={3} />}</span>
      <span><b className={clsx('font-medium', !fait && 'text-doux')}>{t}</b>{d && <span className="block text-aide text-doux">{d}</span>}</span></li>)}</ol>
  </Card>
}

export default function PatientDetail() {
  const { id } = useParams(), { alertes, patients, pris } = useSuivi()
  const [patient, setPatient] = useState(), [mesures, setMesures] = useState([]), [faites, setFaites] = useState([]), [continu, setContinu] = useState([]), [dossier, setDossier] = useState(null), [seuilsDe, setSeuilsDe] = useState(null)
  const seuils = seuilsDe?.id === id ? seuilsDe.v : null, setSeuils = v => setSeuilsDe({ id, v })
  const vivant = patients.find(p => p.patient_id === id)
  // On relit la fiche dès qu'une mesure ou une prise en charge change quelque chose pour ce patient
  const signal = `${vivant?.dernier_contact}-${vivant?.alertes_ouvertes}-${alertes.filter(a => a.patient_id === id).length}`
  useEffect(() => {
    let la = true
    api.get(`/admin/patients/${id}`).then(r => la && setPatient(r.data)).catch(() => la && setPatient(p => p ?? null))
    api.get(`/mesures/patient/${id}?limite=200`).then(r => la && setMesures(r.data)).catch(() => {})
    api.get('/alertes?acquittees=true&limite=300').then(r => la && setFaites(r.data.filter(a => a.patient_id === id && a.prise_en_charge).sort((a, b) => new Date(b.prise_en_charge.t) - new Date(a.prise_en_charge.t)))).catch(() => {})
    api.get(`/influx/patients/${id}/continues?heures=24`).then(r => la && setContinu(r.data)).catch(() => {})
    return () => { la = false }
  }, [id, signal, seuils?.le])
  useEffect(() => { api.get(`/admin/patients/${id}/seuils`).then(r => setSeuilsDe({ id, v: r.data })).catch(() => {}) }, [id])
  useEffect(() => { api.get(`/profil-medical/patient/${id}`).then(r => setDossier(r.data)).catch(() => setDossier(null)) }, [id])

  if (patient === undefined) return <Spinner />
  if (patient === null) return <Card><EmptyState icon={UserX} message="Patient introuvable" /></Card>
  const ouvertes = alertes.filter(a => a.patient_id === id).sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp))
  const lues = mesures.map(m => ({ ...m, l: lireMesure(m) })), der = t => lues.find(m => m.l.type === t)
  const pouls = lues.find(m => m.l.v.frequence_cardiaque != null || m.l.v.fc != null), fc = continu.filter(c => c.fc != null)
  const listes = lues.filter(m => m.l.type !== 'activite' && m.l.type !== 'autre').slice(0, 8)
  const recent = ouvertes[0] && lireAlerte(ouvertes[0])
  const suite = recent && lues.find(m => m.l.type === (recent.unite === 'mmHg' ? 'tension' : 'glycemie') && new Date(m.timestamp) - new Date(ouvertes[0].timestamp) > 60000)

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-5 flex-wrap">
        <Avatar {...patient} size="lg" />
        <div className="flex-1 min-w-[200px]"><h1 className="text-titre-page font-semibold">{nomComplet(patient)}</h1>
          <p className="text-doux">{COMMUNES[vivant?.commune ?? patient.commune] ? `${COMMUNES[vivant?.commune ?? patient.commune]}, ` : ''}{DEPTS[patient.departement] ?? patient.departement}, dossier {patient.patient_id}</p></div>
        <Appeler telephone={patient.telephone} />
        {vivant && <Liaison etat={vivant.etat} detail={vivant.dernier_contact ? ilya(vivant.dernier_contact) : null} />}
      </div>

      {(!vivant || vivant.etat === 'jamais') && mesures.length === 0 && <MiseEnRoute patient={patient} />}

      {ouvertes.length > 0 ? (
        <section className={clsx('rounded-carte border border-ligne bg-white shadow-carte px-5 py-4 border-l-[3px]', ouvertes.some(a => a.niveau === 'critique') ? 'border-l-grave' : 'border-l-veille-point')}>
          <div className="flex items-start flex-wrap sm:flex-nowrap justify-between gap-x-6 gap-y-3">
            <div><p className="text-titre-carte font-semibold">{recent.titre} : {recent.valeur} {recent.unite}</p>
              <p className="mt-0.5 text-doux">{quand(ouvertes[0].timestamp)}, {recent.regle}</p>
              {suite && <p className="mt-1.5 flex items-center gap-2.5">Dernière valeur <b className="font-semibold">{suite.l.valeur} {suite.l.unite}</b> <Etat niveau={suite.l.niveau} /></p>}</div>
            <PrendreEnCharge alertes={ouvertes} />
          </div>
          {ouvertes.length > 1 && <p className="mt-4 pt-4 border-t border-ligne">{pluriel(ouvertes.length - 1, 'autre', 'autres')} : {ouvertes.slice(1, 6).map(a => { const l = lireAlerte(a); return `${l.valeur} ${l.unite} (${heure(a.timestamp)})` }).join(', ')}{ouvertes.length > 6 && '…'}</p>}
        </section>
      ) : (
        faites[0] && <p className="flex items-center gap-2.5 text-doux"><CheckCircle2 size={16} className="text-ok" />Pris en charge par {faites[0].prise_en_charge.par ?? 'un soignant'}, {quand(faites[0].prise_en_charge.t)}{pris?.patient_id === id && (pris.prevenu ? ', patient prévenu' : ', patient à appeler')}</p>
      )}

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 sm:gap-4">
        <Tuile titre="Tension" m={der('tension')} /><Tuile titre="Glycémie" m={der('glycemie')} />
        <Tuile titre="Pouls" m={pouls && { timestamp: pouls.timestamp, mesures: { fc: pouls.l.v.frequence_cardiaque ?? pouls.l.v.fc } }} />
        <Tuile titre="Oxygène du sang" m={der('oxymetrie') ?? (continu.filter(c => c.spo2 != null).slice(-1).map(c => ({ timestamp: c.timestamp, mesures: { spo2: c.spo2 } }))[0])} />
      </div>

      <Courbe mesures={mesures} type="tension" seuils={seuils?.seuils} />
      <Courbe mesures={mesures} type="glycemie" seuils={seuils?.seuils} />

      <div className="grid lg:grid-cols-2 gap-5 items-start [&>*]:min-w-0">
        <Card className="overflow-hidden"><CardHeader title="Dernières mesures" />
          {listes.length === 0 ? <p className="px-5 pb-5 text-doux">Aucune</p> : listes.map(m => (
            <div key={m.id} className="flex items-center gap-3 px-5 py-2.5 border-t border-ligne">
              <span className="w-[72px] sm:w-[120px]">{m.l.titre}</span><b className="font-semibold tabular-nums">{m.l.valeur}</b><span className="text-doux text-aide">{m.l.unite}</span>
              {m.l.niveau && m.l.niveau !== 'normale' && <Etat niveau={m.l.niveau} />}
              <span className="ml-auto text-doux text-aide text-right">{quand(m.timestamp)}{m.deferred && <><br />différée</>}</span>
            </div>))}
        </Card>
        <div className="space-y-5">
          <Seuils key={id} id={id} seuils={seuils} onChange={setSeuils} />
          <Card className="overflow-hidden"><CardHeader title="Historique des alertes" />
            {faites.length === 0 ? <p className="px-5 pb-5 text-doux">Aucune</p> : faites.slice(0, 5).map(a => { const l = lireAlerte(a); return (
              <div key={a.id} className="px-5 py-2.5 border-t border-ligne"><p>{l.titre} <b className="font-semibold">{l.valeur}</b> {l.unite}</p><p className="text-aide text-doux">{a.prise_en_charge.par ?? 'Un soignant'}, {quand(a.prise_en_charge.t)}</p></div>) })}
          </Card>
          {fc.length > 1 && <Card><CardHeader title="Pouls, 24 h" />
            <div className="px-3 pb-4"><ResponsiveContainer width="100%" height={150} minWidth={200}><LineChart data={fc.map(c => ({ ...c, h: heure(c.timestamp) }))} margin={{ top: 6, right: 24, left: 6, bottom: 0 }}>
              <CartesianGrid vertical={false} stroke={GRILLE} /><XAxis dataKey="h" tick={AXE} tickLine={false} axisLine={false} minTickGap={30} /><YAxis domain={[40, 120]} ticks={[40, 80, 120]} tick={AXE} tickLine={false} axisLine={false} width={40} />
              <Tooltip formatter={v => [`${nombre(v)} bpm`, 'Pouls']} /><Line dataKey="fc" stroke={cv('bleu')} strokeWidth={2.4} dot={{ r: 2, fill: 'white', strokeWidth: 1.5 }} isAnimationActive={false} /></LineChart></ResponsiveContainer></div></Card>}
          {dossier && <Card className="p-6"><h2 className="text-titre-carte font-semibold mb-2">Dossier médical</h2>
            {[['groupe_sanguin', 'Groupe sanguin'], ['antecedents', 'Antécédents'], ['maladies_chroniques', 'Maladies chroniques'], ['traitements', 'Traitements'], ['allergies', 'Allergies']].filter(([k]) => dossier[k]?.length).map(([k, t]) => <p key={k} className="py-1"><span className="text-doux">{t} : </span>{Array.isArray(dossier[k]) ? dossier[k].join(', ') : String(dossier[k])}</p>)}</Card>}
        </div>
      </div>
    </div>
  )
}
