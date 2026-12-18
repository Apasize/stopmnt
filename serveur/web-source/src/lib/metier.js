// src/lib/metier.js
// Le vocabulaire et les règles de la plateforme, à un seul endroit.
import { cv } from './charte'

// Les seuils sont ceux du serveur (fastapi/config.py, SEUILS_DEFAUT) : la tension
// se juge sur la systolique. 140 n'est pas un seuil d'alerte, seulement un repère.

export const SEUILS = {
  systolique: { repere: 140, alerte: 160, critique: 180 },
  glycemie: { critique_bas: 0.7, alerte_bas: 0.8, alerte_haut: 1.8, critique_haut: 2.0 },
}

export const COMMUNES = {
  abomey_calavi: 'Abomey-Calavi', allada: 'Allada', kpomasse: 'Kpomassè', ouidah: 'Ouidah',
  so_ava: 'Sô-Ava', toffo: 'Toffo', tori_bossito: 'Tori-Bossito', ze: 'Zè',
}
export const DEPTS = { atlantique: 'Atlantique', littoral: 'Littoral', mono: 'Mono', oueme: 'Ouémé', plateau: 'Plateau' }
export const ROLES = { medecin: 'Médecin', admin: 'Administrateur', epidemio: 'Épidémiologiste' }

// État clinique : un mot, une couleur, toujours les mêmes.
export const ETATS = {
  critique: { mot: 'Critique',      texte: 'text-grave',  fond: 'bg-grave-pale',  trait: 'border-grave-trait',  point: cv('grave') },
  alerte:   { mot: 'À surveiller',  texte: 'text-veille', fond: 'bg-veille-pale', trait: 'border-veille-trait', point: cv('veille-point') },
  elevee:   { mot: 'Un peu élevée', texte: 'text-veille', fond: 'bg-veille-pale', trait: 'border-veille-trait', point: cv('veille-point') },
  normale:  { mot: 'Normale',       texte: 'text-ok',     fond: 'bg-ok-pale',     trait: 'border-ok-trait',     point: cv('ok') },
  inconnu:  { mot: 'Sans mesure',   texte: 'text-doux',   fond: 'bg-neutre-pale', trait: 'border-ligne',        point: cv('discret') },
}

export const niveauTension = (sys, dia = 0) => sys >= 180 || dia >= 110 ? 'critique' : sys >= 160 || dia >= 100 ? 'alerte' : sys >= 140 ? 'elevee' : 'normale'
export const niveauGlycemie = g => (g <= 0.7 || g >= 2) ? 'critique' : (g <= 0.8 || g >= 1.8) ? 'alerte' : 'normale'

export const nombre = (x, d = 0) => Number(x).toLocaleString('fr-FR', { maximumFractionDigits: d })
export const pluriel = (n, mot, pl = mot + 's') => `${n} ${n > 1 ? pl : mot}`
export const nomComplet = p => [p?.prenom, p?.nom?.toUpperCase()].filter(Boolean).join(' ') || p?.patient_id || 'Patient'

// Le serveur donne le niveau avec les seuils du patient ; à défaut, les seuils communs
const niveauServeur = (m, secours) => m?.niveau === undefined ? secours : m.niveau ?? (['critique', 'alerte'].includes(secours) ? 'normale' : secours)

// Une mesure, telle qu'un soignant la lit
export function lireMesure(m) {
  const v = typeof m?.mesures === 'string' ? JSON.parse(m.mesures) : (m?.mesures ?? {})
  if (v.systolique != null && v.diastolique != null)
    return { type: 'tension', titre: 'Tension', valeur: `${nombre(v.systolique)}/${nombre(v.diastolique)}`, unite: 'mmHg', niveau: niveauServeur(m, niveauTension(v.systolique, v.diastolique)), v }
  if (v.glycemie != null)
    return { type: 'glycemie', titre: 'Glycémie', valeur: nombre(v.glycemie, 2), unite: 'g/L', niveau: niveauServeur(m, niveauGlycemie(v.glycemie)), v }
  if (v.spo2 != null)
    return { type: 'oxymetrie', titre: 'Oxygène du sang', valeur: nombre(v.spo2), unite: '%', niveau: null, v }
  if (v.temperature != null) return { type: 'temperature', titre: 'Température', valeur: nombre(v.temperature, 1), unite: '°C', niveau: null, v }
  if (v.poids != null) return { type: 'poids', titre: 'Poids', valeur: nombre(v.poids, 1), unite: 'kg', niveau: null, v }
  if (v.taille != null) return { type: 'taille', titre: 'Taille', valeur: nombre(v.taille), unite: 'cm', niveau: null, v }
  if (v.pas != null || v.calories != null) return { type: 'activite', titre: 'Activité', valeur: nombre(v.pas ?? 0), unite: 'pas', niveau: null, v }
  if (v.frequence_cardiaque != null || v.fc != null) return { type: 'pouls', titre: 'Pouls', valeur: nombre(v.frequence_cardiaque ?? v.fc), unite: 'bpm', niveau: null, v }
  return { type: 'autre', titre: 'Autre mesure', valeur: Object.keys(v).length ? nombre(Object.values(v)[0], 1) : 'vide', unite: '', niveau: null, v }
}

// Une alerte du serveur (« HTA critique : 198.0/140.0 mmHg ») en clair, avec la règle qui l'a déclenchée
export function lireAlerte(a) {
  const txt = a?.message ?? ''
  const t = txt.match(/([\d.]+)\s*\/\s*([\d.]+)/)
  if (t) {
    const sys = +t[1], crit = a.niveau === 'critique'
    return { titre: crit ? 'Tension très élevée' : 'Tension élevée', valeur: `${nombre(sys)}/${nombre(+t[2])}`, unite: 'mmHg', regle: a.regle ?? `seuil : ${crit ? 180 : 160} mmHg de systolique` }
  }
  const g = txt.match(/Glyc[^:]*:\s*([\d.]+)/)
  if (g) {
    const x = +g[1], crit = a.niveau === 'critique', bas = x < 1.2
    return { titre: `Glycémie ${crit ? 'très ' : ''}${bas ? 'basse' : 'élevée'}`, valeur: nombre(x, 2), unite: 'g/L',
      regle: a.regle ?? `seuil : ${nombre(bas ? (crit ? 0.7 : 0.8) : (crit ? 2 : 1.8), 2)} g/L` }
  }
  return { titre: txt, valeur: '', unite: '', regle: '' }
}

export function ilya(t) {
  if (!t) return 'jamais'
  const s = (Date.now() - new Date(t)) / 1000
  if (s < 45) return "à l'instant"
  if (s < 3600) return `il y a ${Math.max(1, Math.round(s / 60))} min`
  if (s < 86400) return `il y a ${Math.round(s / 3600)} h`
  return `il y a ${pluriel(Math.round(s / 86400), 'jour')}`
}
export const heure = t => new Date(t).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })
export function quand(t) {
  const d = new Date(t), a = new Date(), h = new Date(); h.setDate(a.getDate() - 1)
  if (d.toDateString() === a.toDateString()) return `aujourd'hui à ${heure(t)}`
  if (d.toDateString() === h.toDateString()) return `hier à ${heure(t)}`
  return `le ${d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })} à ${heure(t)}`
}
export function duree(ms) {
  const s = Math.max(0, ms / 1000)
  return s < 60 ? `${Math.round(s)} s` : s < 3600 ? `${Math.round(s / 60)} min` : s < 86400 ? `${Math.round(s / 3600)} h` : pluriel(Math.round(s / 86400), 'jour')
}

// Liaison avec le pont (boîtier ou téléphone qui relaie les mesures)
export const LIAISON = {
  actif:      { mot: 'En liaison',    aide: 'a donné des nouvelles il y a moins de 15 min', point: cv('ok') },
  silencieux: { mot: 'En veille',     aide: 'dernières nouvelles il y a moins de 24 h', point: cv('discret') },
  muet:       { mot: 'Sans nouvelles', aide: 'rien reçu depuis plus de 24 h', point: cv('veille-point') },
  jamais:     { mot: 'Jamais vu',     aide: 'aucune mesure reçue', point: cv('ligne-forte') },
}

export function nomSoignant(p, court = false) {
  if (!p) return ''
  const n = court ? `${p.prenom ? p.prenom[0] + '. ' : ''}${p.nom?.toUpperCase() ?? ''}` : nomComplet(p)
  return p.role === 'medecin' ? `Dr ${n}` : n
}

// Regroupe les alertes ouvertes par patient : le médecin soigne des personnes, pas des lignes.
export function parPatient(alertes) {
  const g = new Map()
  for (const a of alertes) {
    const x = g.get(a.patient_id) ?? { patient_id: a.patient_id, prenom: a.prenom, nom: a.nom, commune: a.commune, alertes: [] }
    x.alertes.push(a); g.set(a.patient_id, x)
  }
  return [...g.values()].map(x => {
    x.alertes.sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp))
    return { ...x, niveau: x.alertes.some(a => a.niveau === 'critique') ? 'critique' : 'alerte', derniere: x.alertes[0] }
  }).sort((a, b) => (b.niveau === 'critique') - (a.niveau === 'critique') || new Date(b.derniere.timestamp) - new Date(a.derniere.timestamp))
}

// Numéro lisible : +229 01 97 00 00 00
export const numero = t => { const c = (t ?? '').replace(/[^\d+]/g, ''), l = c.replace(/^\+?229(?=\d{8})/, ''); return l === c ? c : `+229 ${l.match(/.{1,2}/g).join(' ')}` }
