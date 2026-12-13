// src/pages/Carte.jsx
// Les patients sur la carte du réseau dimensionné par le mémoire : chaque carré de
// 500 m est servi en LoRaWAN (orange) ou en 4G (bleu). Aucun fond de carte externe :
// la page fonctionne sans Internet. La position d'un patient dans sa commune est
// fictive (tirée de façon stable parmi les mailles habitées).
import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import clsx from 'clsx'
import { useSuivi } from '../contexts/SuiviContext'
import { Card, Etat, Spinner, Titre } from '../components/ui'
import { COMMUNES, ilya, lireMesure, nomComplet, pluriel } from '../lib/metier'

const LORA = '#df9468', G4 = '#a3b8df'
const etatDe = p => p.critiques_ouvertes > 0 ? 'critique' : p.alertes_ouvertes > 0 ? 'alerte' : ['muet', 'jamais'].includes(p.etat) ? 'inconnu' : 'normale'
const COULEUR = { critique: '#b3161b', alerte: '#c98a12', normale: '#232830', inconnu: '#a9a594' }
const MOT = { critique: 'alerte critique', alerte: 'à surveiller', normale: 'sans alerte', inconnu: 'sans nouvelles' }
function hacher(id) { let h = 2166136261; for (const c of id) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619) >>> 0 } return h / 4294967296 }

export default function Carte() {
  const { pret, patients } = useSuivi(), navigate = useNavigate()
  const [res, setRes] = useState(null), [choix, setChoix] = useState(null), [survol, setSurvol] = useState(null), [taille, setTaille] = useState({ W: 0, H: 0 })
  const cv = useRef(null), boite = useRef(null), cibles = useRef([])
  useEffect(() => { Promise.all([fetch('/carte_reseau.json').then(r => r.json()), document.fonts.load('500 13.5px "Fira Sans"', 'Aô').catch(() => {})]).then(([j]) => setRes(j)) }, [])

  const geo = useMemo(() => {
    if (!res) return null
    const lo = res.mailles.map(m => m[0]), la = res.mailles.map(m => m[1]), k = Math.cos(6.6 * Math.PI / 180)
    const x0 = Math.min(...lo), x1 = Math.max(...lo), y0 = Math.min(...la), y1 = Math.max(...la), cumul = {}
    for (const m of res.mailles) { const l = (cumul[m[5]] ??= { tot: 0, l: [] }); if (m[2] > 0) { l.tot += m[2]; l.l.push([l.tot, m]) } }
    return { x0, y0, k, larg: (x1 - x0) * k, haut: y1 - y0, cumul }
  }, [res])
  useEffect(() => {
    if (!geo || !pret) return
    const mesurer = () => { const l = boite.current.clientWidth - 40, H = Math.min(l * geo.haut / geo.larg, Math.max(460, window.innerHeight - 250)); setTaille({ W: Math.round(H * geo.larg / geo.haut), H: Math.round(H) }) }
    mesurer(); window.addEventListener('resize', mesurer); return () => window.removeEventListener('resize', mesurer)
  }, [geo, pret])

  const points = useMemo(() => !geo ? [] : patients.filter(p => geo.cumul[p.commune]).map(p => {
    const l = geo.cumul[p.commune], m = (l.l.find(([c]) => c >= hacher(p.patient_id) * l.tot) ?? l.l.at(-1))[1]
    return { ...p, lon: m[0], lat: m[1], lora: m[3], e: etatDe(p) }
  }), [patients, geo])

  useEffect(() => {
    const c = cv.current; if (!c || !geo || !taille.W) return
    const { W, H } = taille, dpr = window.devicePixelRatio || 1, s = W / geo.larg
    const X = lo => (lo - geo.x0) * geo.k * s, Y = la => H - (la - geo.y0) * s
    c.width = W * dpr; c.height = H * dpr
    const fond = document.createElement('canvas'); fond.width = c.width; fond.height = c.height
    const f = fond.getContext('2d'); f.scale(dpr, dpr); const cote = Math.max(1.6, 500 / 111320 * s * 1.04)
    for (const [lo, la, pat, lora, , com] of res.mailles) { f.globalAlpha = (choix && choix !== com ? .12 : 1) * (.3 + .7 * Math.min(1, Math.sqrt(pat / 25))); f.fillStyle = lora ? LORA : G4; f.fillRect(X(lo) - cote / 2, Y(la) - cote / 2, cote, cote) }
    f.globalAlpha = 1
    for (const [lo, la, , , site, com] of res.mailles) if (site && (!choix || choix === com)) { const x = X(lo), y = Y(la); f.beginPath(); f.moveTo(x, y - 3.2); f.lineTo(x + 2.9, y + 2.2); f.lineTo(x - 2.9, y + 2.2); f.closePath(); f.fillStyle = '#7a3208'; f.fill(); f.strokeStyle = '#fff'; f.lineWidth = .5; f.stroke() }
    // Chaque nom de commune prend la place la plus dégagée autour de son centre
    const pts = points.map(p => [X(p.lon), Y(p.lat)])
    const place = (cx, cy, w) => [[0, -17], [0, 19], [0, -38], [0, 40], [-52, 0], [52, 0], [-56, -26], [56, -26], [-56, 28], [56, 28]].map(([dx, dy]) => [Math.min(Math.max(cx + dx, w / 2 + 2), W - w / 2 - 2), cy + dy])
      .map(([x, y], i) => [x, y, i + 100 * pts.filter(([a, b]) => Math.abs(a - x) < w / 2 + 11 && Math.abs(b - y) < 23).length]).sort((a, b) => a[2] - b[2])[0]
    f.font = '500 13.5px "Fira Sans"'; f.textAlign = 'center'; f.textBaseline = 'middle'
    for (const [id, m] of Object.entries(res.communes)) { const w = f.measureText(m.nom).width + 10, [x, y] = place(X(m.lon), Y(m.lat), w); f.globalAlpha = choix && choix !== id ? .35 : .93; f.fillStyle = '#fff'; f.beginPath(); f.roundRect(x - w / 2, y - 9, w, 18, 5); f.fill(); f.fillStyle = '#232830'; f.fillText(m.nom, x, y + 1) }
    let raf; const g = c.getContext('2d'), calme = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const tour = t => {
      g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, c.width, c.height); g.drawImage(fond, 0, 0); g.scale(dpr, dpr)
      const ph = (t % 1800) / 1800; cibles.current = []
      for (const p of [...points].sort((a, b) => (a.e === 'critique') - (b.e === 'critique'))) {
        if (choix && p.commune !== choix) continue
        const x = X(p.lon), y = Y(p.lat), col = COULEUR[p.e]
        if (p.e === 'critique' && !calme) { g.globalAlpha = (1 - ph) * .7; g.strokeStyle = col; g.lineWidth = 1.5; g.beginPath(); g.arc(x, y, 6 + ph * 12, 0, 7); g.stroke(); g.globalAlpha = 1 }
        g.beginPath(); g.arc(x, y, 5.8, 0, 7); g.fillStyle = '#fff'; g.fill(); g.beginPath(); g.arc(x, y, 4.2, 0, 7); g.fillStyle = col; g.fill(); cibles.current.push({ x, y, p })
      }
      raf = requestAnimationFrame(tour)
    }
    raf = requestAnimationFrame(tour); return () => cancelAnimationFrame(raf)
  }, [geo, res, points, choix, taille])

  if (!res || !pret) return <Spinner />
  const viser = ev => { const r = cv.current.getBoundingClientRect(), x = ev.clientX - r.left, y = ev.clientY - r.top; return cibles.current.find(c => (c.x - x) ** 2 + (c.y - y) ** 2 < 260) }
  const com = Object.entries(res.communes), z = com.filter(([id]) => !choix || id === choix).reduce((a, [, v]) => ({ m: a.m + v.mailles, l: a.l + v.mailles_lora, g: a.g + v.passerelles }), { m: 0, l: 0, g: 0 })
  // Part des patients, comme dans le mémoire, et non des zones : les zones en LoRaWAN sont les plus peuplées
  const pat = res.mailles.reduce((a, m) => { if (!choix || m[5] === choix) { a.t += m[2]; if (m[3]) a.l += m[2] } return a }, { t: 0, l: 0 }), part = pat.t ? pat.l / pat.t : 0
  const liste = points.filter(p => !choix || p.commune === choix).sort((a, b) => ['critique', 'alerte', 'inconnu', 'normale'].indexOf(a.e) - ['critique', 'alerte', 'inconnu', 'normale'].indexOf(b.e))
  return (
    <div className="space-y-4">
      <Titre>Carte</Titre>
      <div className="flex gap-0.5 flex-wrap -ml-3">{[[null, 'Tout le département'], ...com.map(([id, v]) => [id, v.nom])].map(([id, n]) => <button key={n} onClick={() => setChoix(id)} className={clsx('px-3 py-1.5 rounded-lg text-[14px]', choix === id ? 'bg-[#f1efe8] text-encre' : 'text-doux hover:text-encre')}>{n}</button>)}</div>
      <div className="grid lg:grid-cols-[minmax(0,1fr)_290px] gap-5 items-start">
        <div ref={boite}><Card className="p-3 sm:p-5">
          <div className="relative mx-auto" style={{ width: taille.W }}>
            <canvas ref={cv} style={{ width: taille.W, height: taille.H, cursor: survol ? 'pointer' : 'default' }} onMouseMove={e => setSurvol(viser(e) ?? null)} onMouseLeave={() => setSurvol(null)} onClick={e => { const t = viser(e); if (t) navigate(`/patients/${t.p.patient_id}`) }} />
            {survol && <div className="absolute pointer-events-none bg-white border border-ligne rounded-xl shadow-lg px-4 py-3 w-[250px] text-[13.5px] z-10" style={{ left: survol.x > taille.W - 270 ? survol.x - 268 : survol.x + 18, top: Math.max(0, survol.y - 20) }}>
              <p className="text-[14.5px] font-semibold">{nomComplet(survol.p)}</p><p className="text-doux">{COMMUNES[survol.p.commune]}</p><div className="my-1.5"><Etat niveau={survol.p.e} mot={MOT[survol.p.e]} /></div>
              {survol.p.derniere_tension && <p>Tension {lireMesure(survol.p.derniere_tension).valeur}</p>}<p className="text-doux">Zone servie en {survol.p.lora ? 'LoRaWAN' : '4G'}, vu {ilya(survol.p.dernier_contact)}</p></div>}
          </div>
          <div className="flex gap-x-6 gap-y-2 flex-wrap justify-center text-[13.5px] mt-4">
            <span className="flex items-center gap-2"><i className="w-2.5 h-2.5 rounded-sm" style={{ background: LORA }} />LoRaWAN</span><span className="flex items-center gap-2"><i className="w-2.5 h-2.5 rounded-sm" style={{ background: G4 }} />4G</span><span><b style={{ color: '#7a3208' }}>▲</b> passerelle</span>
            {Object.entries(MOT).map(([k, t]) => <span key={k} className="flex items-center gap-2"><i className="w-2 h-2 rounded-full" style={{ background: COULEUR[k] }} />{t}</span>)}
          </div></Card></div>
        <div className="space-y-4">
          <Card className="p-5 text-[14px]"><p className="text-[15px] font-semibold">{choix ? COMMUNES[choix] : 'Le département'}</p>
            <div className="flex h-1.5 rounded-full overflow-hidden gap-[2px] my-3"><i style={{ flex: part, background: LORA }} /><i style={{ flex: 1 - part, background: G4 }} /></div>
            <p className="flex justify-between"><span>Patients en LoRaWAN</span><b className="font-medium">{Math.round(100 * part)} %</b></p><p className="flex justify-between"><span>Patients en 4G</span><b className="font-medium">{100 - Math.round(100 * part)} %</b></p><p className="flex justify-between"><span>Passerelles</span><b className="font-medium">{z.g}</b></p>
            <p className="text-[12.5px] text-doux mt-3">Positions approximatives</p></Card>
          <Card className="overflow-hidden"><p className="text-[15px] font-semibold px-5 pt-4 pb-2">{pluriel(liste.length, 'patient')}</p>
            <div className="max-h-[380px] overflow-y-auto">{liste.map(p => <button key={p.patient_id} onClick={() => navigate(`/patients/${p.patient_id}`)} className="w-full text-left flex items-center gap-3 px-5 py-2 border-t border-ligne hover:bg-fond"><i className="w-1.5 h-1.5 rounded-full flex-shrink-0" style={{ background: COULEUR[p.e] }} /><span className="flex-1 truncate text-[14px]">{nomComplet(p)}</span><span className="text-[12.5px] text-doux">{COMMUNES[p.commune]}</span></button>)}</div></Card>
        </div>
      </div>
    </div>
  )
}
