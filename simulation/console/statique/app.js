// Situer l'étude : le Bénin, l'Atlantique en foncé (contour du Bénin : WorldPop 2020)
function situer(j, h = 92) { const k = Math.cos(9.3 * Math.PI / 180), b = j.benin, xs = b.map(p => p[0]), ys = b.map(p => p[1]), x0 = Math.min(...xs), y1 = Math.max(...ys), s = h / (y1 - Math.min(...ys)), w = (Math.max(...xs) - x0) * k * s, P = l => l.map(([x, y]) => ((x - x0) * k * s).toFixed(1) + ',' + ((y1 - y) * s).toFixed(1)).join(' ')
  return `<svg width="${Math.ceil(w + 4)}" height="${h + 4}" viewBox="-2 -2 ${(w + 4).toFixed(1)} ${h + 4}" aria-hidden="true"><polygon points="${P(b)}" fill="#eef1f5" stroke="#98a1ae" stroke-width="1"/><polygon points="${P(j.atlantique)}" fill="#18212f"/></svg><span>Bénin</span>` }
// Console de dimensionnement STOP-MNT : territoire, exigences, radio, prix, résultat, vérification.
// Tout part de E, la configuration. Elle se partage par lien et s'enregistre dans le navigateur.
const $ = (s, b = document) => b.querySelector(s), $$ = (s, b = document) => [...b.querySelectorAll(s)]
const fmt = (x, d = 0) => x == null || isNaN(x) ? '' : Number(x).toLocaleString('fr-FR', { maximumFractionDigits: d, minimumFractionDigits: d })
const nb = x => Number(x).toLocaleString('fr-FR', { maximumFractionDigits: 2 }), cent = x => fmt(Math.round(x / 100) * 100), km = m => `${fmt(m / 1000, 2)} km`, pl = (n, m, s = m + 's') => `${fmt(n)} ${n >= 2 ? s : m}`
const ech = t => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])
const EUR = 655.957, f = e => Math.round(e * EUR)
const BASE = [['urbain_dense', 'Ville dense'], ['peri_urbain', 'Périurbain'], ['rural_degage', 'Rural dégagé'], ['rural_arbore', 'Rural arboré'], ['lacustre', 'Lacustre']]
let ZONES = BASE, NOMZ = Object.fromEntries(BASE)
const MURS = [[0, 'Pont à l\'extérieur'], [5, 'Près d\'une fenêtre'], [12, 'Toit de tôle'], [14.219, 'Maison courante'], [31, 'Bâtiment isolé']]
const MODES = [['Mixte à récapitulatif', 'Alertes confirmées, et chaque soir le pont sait ce qui manque'], ['Mixte', 'Alertes confirmées, routine sans accusé'], ['Sans accusé', 'Rien n\'est confirmé'], ['Tout confirmé', 'Chaque message est confirmé']]
const STRATEGIES = [['cout', 'Le moins cher', 'LoRaWAN là où une passerelle se rembourse, 4G ailleurs'], ['lora', 'LoRaWAN en priorité', 'Une part minimale de patients hors des opérateurs'], ['4g', '4G seulement', 'Aucune passerelle']]
// Prix : [clé, nom, unité, valeur du mémoire, source]
const PRIX = {
  'Patient': [['montre', 'Montre Bluetooth', 'FCFA', f(34.5), 'Catalogue'], ['pont', 'Pont : carte, boîtier, batterie', 'FCFA', f(51.45), 'RAK4631, catalogue'], ['antl', 'Antenne LoRa du pont', 'FCFA', f(4.5), 'Catalogue'], ['mod4g', 'Module 4G, antenne, SIM', 'FCFA', f(19), 'Quectel EG915U, catalogue'], ['ligne', 'Ligne de l\'opérateur', 'FCFA / mois', 433, 'Milieu de 66 à 800'], ['remp', 'Kits remplacés', '% / an', 15, 'Hypothèse']],
  'Passerelle': [['pmat', 'Passerelle solaire avec batterie', 'FCFA', f(970.14), 'Milesight, RAK, catalogue'], ['pant', 'Antenne', 'FCFA', f(69.9), 'Catalogue'], ['pinst', 'Installation', 'FCFA', f(500), 'Hypothèse'], ['pvis', 'Visites d\'entretien', 'par an', 1.5, 'Hypothèse'], ['pvisc', 'Coût d\'une visite', 'FCFA', f(62.5), 'Hypothèse'], ['pligne', 'Connexion à Internet', 'FCFA / mois', 515, 'Ligne et données']],
  'Projet': [['duree', 'Durée d\'amortissement', 'ans', 5, 'Kerlink'], ['serv', 'Serveur et administration', 'FCFA / an', f(5216), 'Estimation'], ['conv', 'Forfait de convention', 'FCFA / an', 10e6, 'Scénario central']] }
const QUI = { tous: 'Chaque patient', lora: 'Patient en LoRaWAN', g4: 'Patient en 4G', gw: 'Passerelle', projet: 'Projet' }
const TOUSPRIX = Object.values(PRIX).flat()

let C, R0, R, E, REF, P, plan = null, G, V, vise = -1, etape = 0, terres
const defaut = () => ({ nom: '', communes: Object.keys(R0.communes), part: 2, patients: {}, smart: 0, strategie: 'cout', min: 90, couv: 95, msgs: 10, mode: 'Mixte à récapitulatif', secours: false, budget: 0, charge: 100, perso: {}, postes: [], autre: { actif: false, nom: 'NB-IoT', module: f(19), ligne: 433 }, essais: [],
  mur: 14.219, gain: 8, ptx: C.radio.ptx, sens: C.radio.sensibilite, zones: Object.fromEntries(BASE.map(([z]) => { const { n, pl0, sigma, vegetation_db } = C.zones[z]; return [z, { n, pl0, sigma, veg: vegetation_db ?? 0, mur: null, cap: null }] })), prix: Object.fromEntries(TOUSPRIX.map(p => [p[0], p[3]])), ajouts: [], retraits: [] })

// Terrains ajoutés par l'utilisateur : ils gardent la capacité simulée du terrain dont ils partent
const zonesMaj = () => { ZONES = [...BASE, ...Object.entries(E.perso).map(([k, v]) => [k, v.nom])]; NOMZ = Object.fromEntries(ZONES) }
const base = z => E.perso[z]?.base ?? z
// Une configuration peut venir d'un lien ou d'un fichier : textes sans balise, clés simples
const propre = o => typeof o === 'string' ? o.replace(/[<>&"`]/g, '').slice(0, 80) : Array.isArray(o) ? o.slice(0, 20000).map(propre) : o && typeof o === 'object' ? Object.fromEntries(Object.entries(o).filter(([k]) => /^[\w.' -]{1,60}$/.test(k) && k !== '__proto__').map(([k, v]) => [k, propre(v)])) : o

// ───── Calculs ─────
function quantile(p) { let a = -6, b = 6; for (let i = 0; i < 60; i++) { const m = (a + b) / 2, t = 1 / (1 + .2316419 * Math.abs(m)), d = .3989423 * Math.exp(-m * m / 2), q = d * t * (.3193815 + t * (-.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274)))); (m > 0 ? 1 - q : q) < p ? a = m : b = m } return (a + b) / 2 }
function portee(z, e = E) { const p = e.zones[z] ?? E.zones[z]; return 1000 * 10 ** ((e.ptx - e.sens + e.gain - (p.mur ?? e.mur) - p.veg - quantile(e.couv / 100) * p.sigma - p.pl0) / (10 * p.n)) }
const capacite = (z, e = E) => Math.max(1, Math.floor((e.zones[z]?.cap ?? (v => typeof v === 'number' ? v : 3200)(C.memoire.capacite_patients[e.mode][base(z)]) * 10 / e.msgs) * e.charge / 100))
function couts(e = E) {
  const p = e.prix, k = 1 / p.duree + p.remp / 100, plus = q => e.postes.filter(x => x.qui === q).reduce((t, x) => t + (x.achat ? x.montant / p.duree : x.montant), 0), tous = plus('tous')
  const op = (module, ligne) => (p.montre + p.pont + module) * k + ligne * 12 + 20 + plus('g4') + tous, g4b = op(p.mod4g, p.ligne), alt = e.autre.actif ? op(e.autre.module, e.autre.ligne) : Infinity
  return { lora: (p.montre + p.pont + p.antl) * k + 138 + plus('lora') + tous, g4b, g4: Math.min(g4b, alt), voie: alt < g4b ? e.autre.nom : '4G', smart: p.montre * k + tous, gw: ((p.pmat + p.pant + p.pinst) / p.duree + p.pvis * p.pvisc + p.pligne * 12 + plus('gw')) * (e.secours ? 2 : 1), fixe: p.serv + p.conv + plus('projet') }
}
const terrainDe = c => terres[c] ?? 'rural_degage'
function patients(e = E) {       // patients par maille, après part suivie, choix des communes et saisies
  const somme = {}, choix = new Set(e.communes); for (const m of R.mailles) somme[m[5]] = (somme[m[5]] ?? 0) + m[2]
  const k = c => !choix.has(c) ? 0 : e.patients[c] != null ? e.patients[c] / (somme[c] || 1) : R.importe ? 1 : e.part / 2
  const t = Object.fromEntries(Object.keys(somme).map(c => [c, k(c)])); return R.mailles.map(m => m[2] * t[m[5]])
}
const moteur = new Worker('moteur.js'), attente = new Map(); let num = 0
moteur.onmessage = ({ data }) => { attente.get(data.id)?.(data); attente.delete(data.id) }
const charger = () => moteur.postMessage({ mailles: R.mailles, zones: R.mailles.map(m => terrainDe(m[5])), lat: R.mailles[0][1] })
function placer(e, fige) {
  const c = couts(e), tous = patients(e), q = tous.map(x => x * (1 - e.smart / 100)), choix = new Set(e.communes), id = ++num
  return new Promise(r => { attente.set(id, d => r(bilan(e, c, tous, q, d))); moteur.postMessage({ id, P: q, ok: R.mailles.map(m => choix.has(m[5])), rayons: Object.fromEntries(ZONES.map(([z]) => [z, Math.min(30, portee(z, e) / 1000)])), cap: Object.fromEntries(ZONES.map(([z]) => [z, capacite(z, e)])), g: c.gw, ecart: c.g4 - c.lora, strategie: e.strategie, min: e.min / 100, ajouts: e.ajouts, retraits: e.retraits, fige }) })
}
function bilan(e, c, tous, q, d) {
  if (d.servi.length !== R.mailles.length) return null          // le territoire a changé pendant le calcul
  const par = {}, ligne = k => par[k] ??= { p: 0, b: 0, l: 0, n: 0 }; R.mailles.forEach((m, i) => { if (!tous[i]) return; const x = ligne(m[5]); x.p += tous[i]; x.b += q[i]; x.l += d.servi[i] }); for (const i of d.sites) ligne(R.mailles[i][5]).n++
  const prix = (x, g = c.g4) => x.n * c.gw + x.l * c.lora + (x.b - x.l) * g + (x.p - x.b) * c.smart, t = Object.values(par).reduce((a, x) => { for (const k in a) a[k] += x[k]; return a }, { p: 0, b: 0, l: 0, n: 0 })
  for (const x of Object.values(par)) { x.cout = prix(x) / x.p; x.g4 = prix({ ...x, n: 0, l: 0 }, c.g4b) / x.p }
  return { ...d, e, c, q, par, ...t, cout: t.p ? (prix(t) + c.fixe) / t.p : 0, g4: t.p ? (prix({ ...t, n: 0, l: 0 }, c.g4b) + c.fixe) / t.p : 0, an: t.p ? prix(t) + c.fixe : 0, part: t.b ? t.l / t.b : 0, max: Math.max(0, ...d.charge) }
}
let enCours = false, encore = null
async function calculer(fige) {
  if (enCours) { encore = [fige]; return } enCours = true; $('#bas').classList.add('calcul')
  const neuf = await placer(E, fige); if (neuf) plan = neuf; enCours = false; $('#bas').classList.remove('calcul'); garder(); bas(); menu(); if (encore) { const [x] = encore; encore = null; return calculer(x) }
  if (etape === 0) territoireMaj(); if (!V && $('#page #carte')) tailler(); if (etape === 4) resultat(); peindre()
}
function change(fn, net = true) { fn(); if (net) { E.ajouts = []; E.retraits = [] } calculer() }

// ───── Partage et enregistrement ─────
const diff = (a, b) => Object.fromEntries(Object.entries(a).filter(([k, v]) => JSON.stringify(v) !== JSON.stringify(b[k])).map(([k, v]) => [k, v && typeof v === 'object' && !Array.isArray(v) && b[k] ? diff(v, b[k]) : v]))
const fondre = (b, d) => { const o = structuredClone(b); for (const [k, v] of Object.entries(d ?? {})) o[k] = v && typeof v === 'object' && !Array.isArray(v) && o[k] && !Array.isArray(o[k]) ? fondre(o[k], v) : v; return o }
const enc = o => btoa(unescape(encodeURIComponent(JSON.stringify(o)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''), dec = t => JSON.parse(decodeURIComponent(escape(atob(t.replace(/-/g, '+').replace(/_/g, '/')))))
const lire = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d } catch { return d } }, ecrire = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)) } catch { } }
function garder() { const d = R.importe ? {} : diff(E, REF); history.replaceState(null, '', '#' + (etape + 1) + (Object.keys(d).length ? '.' + enc(d) : '')) }

// ───── Cadre : étapes, bas de page ─────
const ETAPES = ['Territoire', 'Exigences', 'Radio', 'Prix', 'Résultat', 'Vérification']
function resumes() {
  const c = couts(), n = E.communes.length, m = MURS.find(x => x[0] === E.mur)
  return [plan ? `${pl(Math.round(plan.p), 'patient')}${R.importe ? '' : `, ${pl(n, 'commune')}`}` : '', `${STRATEGIES.find(s => s[0] === E.strategie)[1]}, ${E.couv} %`, `${m ? m[1] : `${nb(E.mur)} dB`}, ${nb(E.gain)} dBi`, `${cent(c.gw)} FCFA la passerelle`, plan ? `${cent(plan.cout)} FCFA par patient` : '', 'Simulation ns-3']
}
function menu() { const r = resumes(); $('#etapes ol').innerHTML = ETAPES.map((t, i) => `<li class="${i < etape ? 'vu' : ''}"><button ${i === etape ? 'aria-current="step"' : ''} data-e="${i}"><i>${i + 1}</i><b>${t}</b><small>${r[i]}</small></button></li>`).join(''); $$('#etapes button').forEach(b => b.onclick = () => aller(+b.dataset.e)) }
function bas() {
  if (!plan.p) { $('#bas .r').innerHTML = '<div><b>Aucun patient</b><span>choisir une commune</span></div>'; return }
  const e = plan.g4 - plan.cout; $('#bas .r').innerHTML = `<div><b>${cent(plan.cout)} FCFA</b><span>par patient et par an</span></div><div><b>${fmt(plan.n)}</b><span>${plan.n > 1 ? 'passerelles' : 'passerelle'}</span></div><div class="o"><b>${fmt(100 * plan.part)} %</b><span>en LoRaWAN</span></div><div class="o"><b>${Math.abs(e) < 50 ? '0' : `${e > 0 ? '−' : '+'}${fmt(Math.abs(100 * e / plan.g4))}`} %</b><span>face au tout 4G</span></div>`
}
function aller(i) { etape = Math.max(0, Math.min(5, i)); $('#reserve').append($('#carte')); $('#page').innerHTML = ''; [territoire, exigences, radio, prix, resultat, verification][etape](); menu(); $('#retour').disabled = !etape; $('#suite').classList.toggle('cache', etape === 5); $('#suite').textContent = etape === 3 ? 'Résultat' : etape === 4 ? 'Vérifier' : 'Suivant'; $('#page').scrollTop = 0; garder(); $('#etapes [aria-current]').scrollIntoView({ block: 'nearest', inline: 'center' }) }
$('#retour').onclick = () => aller(etape - 1); $('#suite').onclick = () => aller(etape + 1)

// Une ligne de saisie. La valeur du mémoire reste visible dès qu'on s'en écarte.
function champ(nom, val, ref, unite, sous, attrs = '') { return `<label class="champ"><span>${nom}${sous ? `<span class="s">${sous}</span>` : ''}</span><span class="v"><input type="number" value="${val}" class="${(val || 0) !== ref ? 'ch' : ''}" title="Mémoire : ${nb(ref)}" ${attrs}><span>${unite}</span></span></label>` }
function brancher(sel, ecrireVal) { $$(sel).forEach(i => i.onchange = () => { const v = parseFloat(i.value); if (!Number.isFinite(v) || !i.checkValidity()) { i.reportValidity(); return } change(() => ecrireVal(i, v)); i.classList.toggle('ch', v !== +i.title.replace(/[^\d,.-]/g, '').replace(',', '.')) }) }
const cartes = (l, v, k) => `<div class="cartes">${l.map(([id, t, s]) => `<button aria-pressed="${id === v}" data-${k}="${ech(id)}"><b>${t}</b><span>${s}</span></button>`).join('')}</div>`

// ───── 1. Territoire ─────
function territoire() {
  $('#page').innerHTML = `<div class="page large"><div class="g"><h1>Qui suivre, et où ?</h1>
    ${R.importe ? '' : champ('Population suivie', E.part, REF.part, '%', '', 'id="t_part" min="0.1" max="20" step="0.1"')}${champ('Patients avec smartphone', E.smart, REF.smart, '%', '', 'id="t_smart" min="0" max="95" step="1"')}
    <h2>${R.importe ? 'Terrains' : 'Communes'}</h2><table><thead><tr><th>${R.importe ? '' : `<label style="display:inline-flex;gap:10px;align-items:center"><input type="checkbox" id="t_tout"> Toutes</label>`}</th><th>Terrain</th><th>Patients</th></tr></thead><tbody id="t_com"></tbody></table><p class="erreur" id="err"></p>
    <div class="actions"><button class="bt" id="t_imp">Importer un autre territoire</button><button class="lien" id="t_mod">Modèle CSV</button>${R.importe ? '<button class="lien" id="t_ret">Revenir à l\'Atlantique</button>' : ''}</div></div></div>`
  $('.page.large').append($('#carte')); brancher('#t_part', (_, v) => { E.part = v; E.patients = {} }); brancher('#t_smart', (_, v) => E.smart = v)
  $('#t_com').innerHTML = Object.entries(R.communes).map(([k, c]) => `<tr><td><label style="display:flex;gap:10px;align-items:center"><input type="checkbox" data-c="${k}"> ${ech(c.nom)}</label></td><td><select data-z="${k}">${ZONES.map(([z, n]) => `<option value="${z}" ${terrainDe(k) === z ? 'selected' : ''}>${n}</option>`).join('')}</select></td><td><input type="number" min="0" max="2000000" step="1" data-p="${k}"></td></tr>`).join('')
  $$('[data-c]').forEach(b => b.onchange = () => change(() => E.communes = $$('[data-c]').filter(x => x.checked).map(x => x.dataset.c)))
  $$('[data-z]').forEach(s => s.onchange = () => { terres[s.dataset.z] = s.value; E.terres = diff(terres, C.communes); charger(); change(() => { }) })
  $$('[data-p]').forEach(i => i.onchange = () => { const v = parseFloat(i.value); change(() => { if (Number.isFinite(v) && v >= 0) E.patients[i.dataset.p] = v; else delete E.patients[i.dataset.p] }) })
  const tout = $('#t_tout'); if (tout) tout.onchange = () => change(() => E.communes = tout.checked ? Object.keys(R.communes) : [])
  $('#t_imp').onclick = () => fichier(importerTerritoire); $('#t_mod').onclick = () => telecharger('territoire.csv', 'latitude,longitude,patients,terrain\n6.4486,2.3556,12,ville_dense\n6.6653,2.1511,4,rural_degage\n')
  if (R.importe) $('#t_ret').onclick = () => { R = R0; ouvrir({}); aller(0) }
  V = null; tailler(); if (plan) territoireMaj(); peindre()
}
function territoireMaj() { const t = $('#t_tout'), n = E.communes.length, m = Object.keys(R.communes).length; if (t) { t.checked = n === m; t.indeterminate = n > 0 && n < m } $$('[data-c]').forEach(b => b.checked = E.communes.includes(b.dataset.c)); $$('[data-p]').forEach(i => { if (i === document.activeElement) return; i.value = Math.round(plan.par[i.dataset.p]?.p ?? 0); i.disabled = !E.communes.includes(i.dataset.p); i.classList.toggle('ch', E.patients[i.dataset.p] != null) }) }
const aliasTerrain = () => ({ urbain: 'urbain_dense', periurbain: 'peri_urbain', lac: 'lacustre', ...Object.fromEntries(ZONES.map(([z, n]) => [net(n), z])) })
function importerTerritoire(txt) {
  const l = lireCSV(txt), g = new Map(), alias = aliasTerrain()
  for (const p of l) { if (typeof p.latitude !== 'number' || typeof p.longitude !== 'number') throw 'Colonnes attendues : latitude, longitude, patients, terrain'; const z = net(p.terrain ?? 'rural_degage'), t = alias[z] ?? z; if (!NOMZ[t]) throw `Terrain inconnu : ${p.terrain}`; const a = Math.round(p.latitude * 221) / 221, o = Math.round(p.longitude * 221) / 221, k = a + ',' + o, m = g.get(k) ?? [o, a, 0, 0, 0, t]; m[2] += +(p.patients ?? 1); g.set(k, m) }
  const M = [...g.values()]; if (M.length < 2) throw 'Deux lieux au minimum'; if (M.length > 20000) throw 'Plus de 20 000 mailles'; const la = M.map(m => m[1]), lo = M.map(m => m[0]); if (Math.max(...la) - Math.min(...la) > 4 || Math.max(...lo) - Math.min(...lo) > 4) throw 'Territoire trop étendu'
  const com = {}; for (const z of new Set(M.map(m => m[5]))) { const x = M.filter(m => m[5] === z); com[z] = { nom: NOMZ[z], lon: x.reduce((s, m) => s + m[0], 0) / x.length, lat: x.reduce((s, m) => s + m[1], 0) / x.length } }
  R = { importe: true, mailles: M, communes: com }; terres = Object.fromEntries(Object.keys(com).map(z => [z, z])); E.communes = Object.keys(com); E.patients = {}; E.ajouts = []; E.retraits = []; delete E.terres; V = null; charger(); aller(0); calculer()
}

// ───── 2. Exigences ─────
function exigences() {
  const cap = m => { const v = Object.values(C.memoire.capacite_patients[m]).map(x => (typeof x === 'number' ? x : 3200) * 10 / E.msgs); return Math.min(...v) === Math.max(...v) ? `plus de ${fmt(v[0])}` : `${fmt(Math.min(...v))} à ${fmt(Math.max(...v))}` }
  $('#page').innerHTML = `<div class="page"><h1>Qu'exigez-vous du réseau ?</h1><h2>Priorité</h2>${cartes(STRATEGIES, E.strategie, 's')}${E.strategie === 'lora' ? champ('Patients en LoRaWAN, au moins', E.min, REF.min, '%', '', 'id="x_min" min="1" max="99" step="1"') : ''}
    <h2>Confirmation des messages</h2>${cartes(MODES.map(([m, s]) => [m, m, `${s}<br>${cap(m)} patients par passerelle`]), E.mode, 'm')}
    <h2>Qualité</h2>${champ('Patients joints en limite de portée', E.couv, REF.couv, '%', '', 'id="x_couv" min="50" max="99.9" step="0.1"')}${champ('Messages par patient', E.msgs, REF.msgs, 'par jour', '', 'id="x_msgs" min="1" max="200" step="1"')}${champ('Remplissage maximal d\'une passerelle', E.charge, REF.charge, '%', '', 'id="x_charge" min="10" max="100" step="1"')}
    <label class="champ"><span>Seconde passerelle sur chaque site<span class="s">Le service continue si l'une tombe</span></span><span class="v"><input type="checkbox" id="x_sec" ${E.secours ? 'checked' : ''}></span></label>
    <h2>Budget</h2>${champ('Maximum par patient et par an', E.budget || '', REF.budget, 'FCFA', 'Vide : sans limite', 'id="x_bud" min="0" max="10000000" step="100"')}</div>`
  $$('[data-s]').forEach(b => b.onclick = () => { change(() => E.strategie = b.dataset.s); exigences() }); $$('[data-m]').forEach(b => b.onclick = () => { change(() => E.mode = b.dataset.m); exigences() })
  brancher('#x_min', (_, v) => E.min = v); brancher('#x_couv', (_, v) => E.couv = v); brancher('#x_charge', (_, v) => E.charge = v); brancher('#x_msgs', (_, v) => { E.msgs = v; setTimeout(exigences) }); $('#x_sec').onchange = e => change(() => E.secours = e.target.checked); $('#x_bud').onchange = e => { E.budget = parseFloat(e.target.value) || 0; garder(); bas(); menu() }
}

// ───── 3. Radio ─────
let mesures = {}
function radio() {
  const perso = !MURS.some(m => m[0] === E.mur)
  $('#page').innerHTML = `<div class="page"><h1>Dans quelles conditions radio ?</h1><h2>Emplacement du pont</h2>${cartes(MURS.map(([v, n]) => [String(v), n, `${nb(v)} dB`]), String(E.mur), 'w')}${champ('Perte des murs', E.mur, REF.mur, 'dB', perso ? 'Valeur libre' : '', 'id="r_mur" min="0" max="60" step="any"')}
    <h2>Équipements</h2>${champ('Antenne de la passerelle', E.gain, REF.gain, 'dBi', '', 'id="r_gain" min="0" max="15" step="0.5"')}${champ('Puissance du pont', E.ptx, REF.ptx, 'dBm', 'Limite légale en EU868 : 14 dBm', 'id="r_ptx" min="0" max="14" step="1"')}${champ('Sensibilité de la passerelle', E.sens, REF.sens, 'dBm', '', 'id="r_sens" min="-150" max="-100" step="0.1"')}
    <h2>Propagation</h2><div class="defile"><table id="r_prop"></table></div><p class="erreur" id="err"></p><div class="actions"><button class="bt" id="r_plus">Ajouter un terrain</button><button class="bt" id="r_imp">Importer des mesures de terrain</button><button class="lien" id="r_mod">Modèle CSV</button></div><div id="ajust"></div></div>`
  $$('[data-w]').forEach(b => b.onclick = () => { change(() => E.mur = +b.dataset.w); radio() }); brancher('#r_mur', (_, v) => { E.mur = v; setTimeout(radio) }); brancher('#r_gain', (_, v) => { E.gain = v; tableau() }); brancher('#r_ptx', (_, v) => { E.ptx = v; tableau() }); brancher('#r_sens', (_, v) => { E.sens = v; tableau() })
  $('#r_imp').onclick = () => fichier(importerRadio); $('#r_plus').onclick = ajouterTerrain; $('#r_mod').onclick = () => telecharger('mesures_radio.csv', 'terrain,distance_m,rssi_dbm,gain_dbi\nville_dense,120,-96,8\nville_dense,450,-112,8\nrural_degage,800,-109,8\n'); tableau(); droites()
}
function tableau() {
  const COL = [['n', 'Exposant n', 1.4, 6], ['pl0', 'Perte à 1 km, dB', 90, 170], ['sigma', 'Ombrage σ, dB', 0, 20], ['veg', 'Végétation, dB', 0, 40], ['mur', 'Murs, dB', 0, 60], ['cap', 'Patients par passerelle', 1, 100000]], auto = (z, k) => k === 'mur' ? nb(E.mur) : k === 'cap' ? Math.round(capacite(z, { ...E, zones: {} })) : ''
  $('#r_prop').innerHTML = `<tr><th>Terrain</th>${COL.map(c => `<th>${c[1]}</th>`).join('')}<th>Portée</th></tr>` + ZONES.map(([z, n]) => { const o = REF.zones[z] ?? REF.zones[base(z)]; return `<tr><td>${n}${mesures[z] ? `<br><span class="s">${mesures[z].pts.length} mesures</span>` : ''}${E.perso[z] ? `<br><button class="lien" data-ote="${z}" style="padding:0">Retirer</button>` : ''}</td>${COL.map(([k, t, a, b]) => `<td><input type="number" aria-label="${n}, ${t}" data-z="${z}" data-k="${k}" min="${a}" max="${b}" step="any" value="${E.zones[z][k] ?? ''}" placeholder="${auto(z, k)}" class="${E.zones[z][k] !== o[k] ? 'ch' : ''}" title="${o[k] == null ? 'Vide : valeur générale' : `Mémoire : ${nb(o[k])}`}" style="width:${k === 'cap' ? 92 : 78}px"></td>`).join('')}<td style="white-space:nowrap"><b>${km(portee(z))}</b></td></tr>` }).join('')
  $$('#r_prop input').forEach(i => i.onchange = () => { const v = parseFloat(i.value), vide = i.value.trim() === '' && ['mur', 'cap'].includes(i.dataset.k); if (!vide && (!Number.isFinite(v) || !i.checkValidity())) { i.reportValidity(); return } change(() => E.zones[i.dataset.z][i.dataset.k] = vide ? null : v); setTimeout(tableau) })
  $$('[data-ote]').forEach(b => b.onclick = () => { const z = b.dataset.ote, repli = base(z); for (const c in terres) if (terres[c] === z) terres[c] = repli; delete E.perso[z]; delete E.zones[z]; delete mesures[z]; E.terres = diff(terres, C.communes); zonesMaj(); charger(); change(() => { }); tableau(); droites() })
}
function ajouterTerrain() {
  $('#boite').innerHTML = `<h1>Nouveau terrain</h1><form><label class="champ"><span>Nom</span><span class="v"><input type="text" id="n_nom" required maxlength="24" placeholder="Forêt de Lama"></span></label><label class="champ"><span>Partir de</span><span class="v"><select id="n_base">${BASE.map(([z, n]) => `<option value="${z}">${n}</option>`).join('')}</select></span></label><div class="actions"><button class="bt p">Ajouter</button><button type="button" class="bt" onclick="this.closest('dialog').close()">Annuler</button></div></form>`
  $('#boite form').onsubmit = e => { e.preventDefault(); const nom = propre($('#n_nom').value.trim()), b = $('#n_base').value; if (!nom) return; let i = 1; while (E.perso['t' + i]) i++; E.perso['t' + i] = { nom, base: b }; E.zones['t' + i] = { ...E.zones[b] }; zonesMaj(); $('#boite').close(); change(() => { }); tableau() }
  $('#boite').showModal()
}
function importerRadio(txt) {
  const g = {}, alias = aliasTerrain()
  for (const p of lireCSV(txt)) { const t = net(p.terrain ?? ''), z = alias[t] ?? t; if (!NOMZ[z]) throw `Terrain inconnu : ${p.terrain}`; if (!(p.distance_m > 0) || typeof p.rssi_dbm !== 'number') throw 'Colonnes attendues : terrain, distance_m, rssi_dbm'; (g[z] ??= []).push(p) }
  for (const [z, pts] of Object.entries(g)) {          // droite de régression de la perte sur 10·log10(d / 1 km)
    const d = pts.map(p => p.distance_m); if (pts.length < 10) throw `${NOMZ[z]} : ${pts.length} points, 10 au minimum`; if (Math.max(...d) < 3 * Math.min(...d)) throw `${NOMZ[z]} : distances trop proches`
    const x = pts.map(p => 10 * Math.log10(p.distance_m / 1000)), y = pts.map(p => E.ptx + (p.gain_dbi ?? E.gain) - p.rssi_dbm), N = x.length, mx = x.reduce((a, b) => a + b) / N, my = y.reduce((a, b) => a + b) / N, n = x.reduce((s, v, i) => s + (v - mx) * (y[i] - my), 0) / x.reduce((s, v) => s + (v - mx) ** 2, 0), pl0 = my - n * mx
    if (!(n > 1 && n < 6)) throw `${NOMZ[z]} : exposant ${fmt(n, 2)}, mesures à vérifier`; E.zones[z] = { n: +n.toFixed(2), pl0: +pl0.toFixed(1), sigma: +Math.sqrt(x.reduce((s, v, i) => s + (y[i] - pl0 - n * v) ** 2, 0) / Math.max(1, N - 2)).toFixed(1), veg: 0, mur: E.zones[z].mur, cap: E.zones[z].cap }; mesures[z] = { n, pl0, pts: pts.map((p, i) => [p.distance_m, y[i]]) }
  }
  change(() => { }); tableau(); droites()
}
function droites() { $('#ajust').innerHTML = Object.entries(mesures).map(([z, m]) => { const X = d => 46 + 360 * Math.log10(d / 50) / Math.log10(200), ys = m.pts.map(p => p[1]), y0 = Math.floor(Math.min(...ys) / 10) * 10, y1 = Math.ceil(Math.max(...ys) / 10) * 10, Y = v => 12 + 190 * (v - y0) / (y1 - y0), l = d => m.pl0 + 10 * m.n * Math.log10(d / 1000); return `<div><h2>${NOMZ[z]}</h2><svg viewBox="0 0 420 236" font-size="11.500" fill="#5b6676">${[y0, (y0 + y1) / 2, y1].map(v => `<line x1="46" x2="406" y1="${Y(v)}" y2="${Y(v)}" stroke="#e3e8ef"/><text x="40" y="${Y(v) + 4}" text-anchor="end">${v} dB</text>`).join('')}${[100, 1000, 10000].map(d => `<text x="${X(d)}" y="222" text-anchor="middle">${d < 1000 ? d + ' m' : d / 1000 + ' km'}</text>`).join('')}${m.pts.map(([d, v]) => `<circle cx="${X(d)}" cy="${Y(v)}" r="2.600" fill="#7d93c4" opacity=".8"/>`).join('')}<line x1="${X(60)}" y1="${Y(l(60))}" x2="${X(8000)}" y2="${Y(l(8000))}" stroke="#0033a0" stroke-width="1.800"/></svg></div>` }).join('') }

// ───── 4. Prix ─────
function prix() {
  const tot = () => { const c = couts(), s = c.g4 - c.lora; $('#p_tot').innerHTML = `<tr><td>Patient en LoRaWAN</td><td>${fmt(c.lora)} FCFA</td></tr><tr><td>Patient en 4G</td><td>${fmt(c.g4b)} FCFA</td></tr>${E.autre.actif ? `<tr><td>${c.voie === '4G' ? `${ech(E.autre.nom)}, pas moins cher que la 4G` : `Patient en ${ech(c.voie)}`}</td><td>${c.voie === '4G' ? 'non retenu' : `${fmt(c.g4)} FCFA`}</td></tr>` : ''}<tr><td>Passerelle${E.secours ? ', en double' : ''}</td><td>${fmt(c.gw)} FCFA</td></tr><tr class="t"><td>Passerelle remboursée dès</td><td>${s > 0 ? pl(Math.ceil(c.gw / s), 'patient') : 'jamais'}</td></tr>` }
  $('#page').innerHTML = `<div class="page"><h1>À quels prix ?</h1>${Object.entries(PRIX).map(([t, l]) => `<h2>${t}</h2><table>${l.map(([k, n, u, ref, src]) => `<tr><td>${n}</td><td class="s src" style="text-align:left">${src}</td><td style="white-space:nowrap"><input type="number" aria-label="${n}" data-k="${k}" min="${k === 'duree' ? 1 : 0}" max="${u.startsWith('%') ? 100 : k === 'duree' ? 30 : 1e9}" step="any" value="${E.prix[k]}" class="${E.prix[k] !== ref ? 'ch' : ''}" title="Mémoire : ${nb(ref)}"> <span class="s" style="display:inline-block;width:84px;text-align:left">${u}</span></td></tr>`).join('')}</table>`).join('')}<h2>Autre réseau d'opérateur</h2>
    <label class="champ"><span>Comparer avec un réseau à venir<span class="s">Couverture supposée égale à celle de la 4G</span></span><span class="v"><input type="checkbox" id="a_actif" ${E.autre.actif ? 'checked' : ''}></span></label>${E.autre.actif ? `<label class="champ"><span>Nom</span><span class="v"><input type="text" id="a_nom" maxlength="20" value="${ech(E.autre.nom)}" style="width:150px"><span></span></span></label>${champ('Module, antenne, SIM', E.autre.module, REF.autre.module, 'FCFA', '', 'id="a_module" min="0" max="1000000" step="any"')}${champ('Ligne de l\'opérateur', E.autre.ligne, REF.autre.ligne, 'FCFA / mois', '', 'id="a_ligne" min="0" max="100000" step="any"')}` : ''}
    <h2>Vos postes de coût</h2><table id="p_plus">${E.postes.map((x, i) => `<tr><td>${ech(x.nom)}</td><td class="s" style="text-align:left">${QUI[x.qui] ?? ''}, ${x.achat ? 'à l\'achat' : 'par an'}</td><td>${fmt(x.montant)} FCFA</td><td style="width:90px"><button class="lien" data-p="${i}">Retirer</button></td></tr>`).join('')}</table>
    <form id="p_form" class="ajout"><input type="text" id="q_nom" required maxlength="40" placeholder="Formation des agents" aria-label="Nom du poste"><select id="q_qui" aria-label="S'applique à">${Object.entries(QUI).map(([k, n]) => `<option value="${k}">${n}</option>`).join('')}</select><input type="number" id="q_mt" required min="0" max="1000000000" step="any" placeholder="FCFA" aria-label="Montant"><select id="q_achat" aria-label="Fréquence"><option value="">par an</option><option value="1">à l'achat</option></select><button class="bt">Ajouter</button></form>
    <h2>Par an</h2><table id="p_tot"></table></div>`
  brancher('[data-k]', (i, v) => { E.prix[i.dataset.k] = v; tot() }); tot(); const refaire = () => { const y = $('#page').scrollTop; prix(); $('#page').scrollTop = y }
  $('#a_actif').onchange = e => { change(() => E.autre.actif = e.target.checked); refaire() }; if (E.autre.actif) { $('#a_nom').onchange = e => { change(() => E.autre.nom = propre(e.target.value.trim()) || 'Autre'); tot() }; brancher('#a_module', (_, v) => { E.autre.module = v; tot() }); brancher('#a_ligne', (_, v) => { E.autre.ligne = v; tot() }) }
  $$('[data-p]').forEach(b => b.onclick = () => { change(() => E.postes = E.postes.filter((_, i) => i !== +b.dataset.p)); refaire() })
  $('#p_form').onsubmit = e => { e.preventDefault(); change(() => E.postes = [...E.postes, { nom: propre($('#q_nom').value.trim()), qui: $('#q_qui').value, montant: +$('#q_mt').value, achat: !!$('#q_achat').value }]); refaire() }
}

// ───── 5. Résultat ─────
function resultat() {
  if (!plan || etape !== 4) return; if (!plan.p) return aller(0); const p = plan, e = p.g4 - p.cout, capMax = p.sites.length ? Math.min(...p.sites.map(i => capacite(terrainDe(R.mailles[i][5])))) : 0, taux = p.charge.length ? Math.max(...p.charge.map((q, s) => q / capacite(terrainDe(R.mailles[p.sites[s]][5])))) : 0
  const ex = [[!E.budget || p.cout <= E.budget, 'Budget', E.budget ? `${fmt(p.cout)} sur ${fmt(E.budget)} FCFA` : 'sans limite'], ...(E.strategie === 'lora' ? [[p.part >= E.min / 100 - .005, 'Patients en LoRaWAN', `${fmt(100 * p.part)} % pour ${nb(E.min)} % demandés`]] : []), ...(p.n ? [[taux <= 1.0001, 'Passerelle la plus chargée', `${fmt(100 * taux)} % de sa capacité`], [true, 'Panne d\'une passerelle', E.secours ? 'secours sur place' : 'les ponts gardent leurs mesures']] : [])]
  const voie = ech(p.c.voie), tete = p.n === 0 ? `Tout en ${voie}` : p.part > .99 ? 'Tout en LoRaWAN' : `LoRaWAN et ${voie}`, k = E.ajouts.length + E.retraits.length, vieux = $('.page.large>.g')?.scrollTop
  const html = `<div class="verdict"><p>${tete}</p><div class="gros">${cent(p.cout)} FCFA</div><p>par patient et par an, ${p.an >= 1e6 ? `${fmt(p.an / 1e6)} millions` : fmt(p.an)} au total</p></div>
    <div class="kpi"><div><span>Tout en 4G</span><b>${cent(p.g4)}</b></div><div><span>${e >= 0 ? 'Économie' : 'Surcoût'}</span><b>${fmt(Math.abs(100 * e / p.g4), 1)} %</b></div><div><span>Passerelles</span><b>${fmt(p.n)}${E.secours && p.n ? ' × 2' : ''}</b></div><div><span>En LoRaWAN</span><b>${fmt(p.l)}</b></div><div><span>En ${voie}</span><b>${fmt(p.b - p.l)}</b></div><div><span>Smartphone</span><b>${fmt(p.p - p.b)}</b></div></div>
    ${k ? `<p style="margin:12px 0 0">${pl(k, 'passerelle modifiée', 'passerelles modifiées')} à la main <button class="lien" id="annuler">Annuler</button></p>` : ''}
    <h2>Exigences</h2><table>${ex.map(([ok, n, v]) => `<tr><td class="${ok ? 'ok' : 'ko'}">${n}</td><td>${v}</td></tr>`).join('')}</table>
    <h2>${R.importe ? 'Par terrain' : 'Par commune'}</h2><div class="defile"><table><tr><th></th><th>Patients</th><th>Passerelles</th><th>LoRaWAN</th><th>FCFA</th></tr>${Object.entries(p.par).sort((a, b) => b[1].p - a[1].p).map(([c, x]) => `<tr><td>${ech(R.communes[c]?.nom ?? c)}</td><td>${fmt(x.p)}</td><td>${fmt(x.n)}</td><td>${x.b ? fmt(100 * x.l / x.b) : 0} %</td><td>${cent(x.cout)}</td></tr>`).join('')}</table></div>
    <h2>Si une hypothèse change</h2><div class="defile"><table id="r_sensi"><tr><td class="s">…</td></tr></table></div>
    <form id="e_form" class="ajout"><select id="e_k" aria-label="Hypothèse">${Object.entries(LEVIERS()).map(([k, l]) => `<option value="${k}">${l[0]}</option>`).join('')}</select><input type="number" id="e_v" required min="0" step="any" aria-label="Valeur"><span class="s" id="e_u"></span><button class="bt">Essayer</button></form>
    <div class="actions"><button class="bt p" id="r_sauver">Enregistrer</button><button class="bt" id="r_lien" ${R.importe ? 'disabled' : ''}>Copier le lien</button><button class="bt" id="r_csv" ${p.n ? '' : 'disabled'}>Passerelles, CSV</button><button class="bt" id="r_imp">Imprimer</button></div>`
  if (!$('.page.large')) { $('#page').innerHTML = '<div class="page large"><div class="g"></div></div>'; $('.page.large').append($('#carte')); V = null; tailler() }
  $('.page.large>.g').innerHTML = html; if (vieux) $('.page.large>.g').scrollTop = vieux; peindre(); sensibilite()
  if (k) $('#annuler').onclick = () => { E.ajouts = []; E.retraits = []; calculer() }
  const lev = () => { const l = LEVIERS()[$('#e_k').value]; $('#e_u').textContent = l[1]; $('#e_v').placeholder = nb(l[2](E)); $('#e_v').min = l[4] ?? 0; $('#e_v').max = l[5] ?? 1e9 }; $('#e_k').onchange = lev; lev()
  $('#e_form').onsubmit = e => { e.preventDefault(); E.essais = [...E.essais.slice(-7), { k: $('#e_k').value, v: +$('#e_v').value }]; garder(); $('#e_v').value = ''; sensibilite() }
  $('#r_sauver').onclick = sauver; $('#r_imp').onclick = () => print(); $('#r_lien').onclick = async e => { garder(); try { await navigator.clipboard.writeText(location.href); e.target.textContent = 'Lien copié' } catch { $('#boite').innerHTML = `<h1>Lien</h1><code>${ech(location.href)}</code><div class="actions"><button class="bt" onclick="this.closest('dialog').close()">Fermer</button></div>`; $('#boite').showModal() } }
  $('#r_csv').onclick = () => telecharger('passerelles.csv', 'numero,latitude,longitude,lieu,terrain,portee_m,patients\n' + plan.sites.map((i, s) => { const m = R.mailles[i], z = terrainDe(m[5]); return [s + 1, m[1], m[0], R.communes[m[5]].nom, NOMZ[z], Math.round(portee(z)), Math.round(plan.charge[s])].join(',') }).join('\n'))
}
let tour = 0
// Hypothèses que l'on peut essayer : nom, unité, lecture, écriture, bornes
const LEVIERS = () => ({ ...(R.importe ? {} : { part: ['Population suivie', '%', e => e.part, (e, v) => { e.part = v; e.patients = {} }, .1, 20] }), smart: ['Patients avec smartphone', '%', e => e.smart, (e, v) => e.smart = v, 0, 95], couv: ['Patients joints en limite de portée', '%', e => e.couv, (e, v) => e.couv = v, 50, 99.9], msgs: ['Messages par patient', 'par jour', e => e.msgs, (e, v) => e.msgs = v, 1, 200], charge: ['Remplissage maximal', '%', e => e.charge, (e, v) => e.charge = v, 10, 100],
  mur: ['Perte des murs', 'dB', e => e.mur, (e, v) => { e.mur = v; for (const z in e.zones) e.zones[z].mur = null }, 0, 60], gain: ['Antenne de la passerelle', 'dBi', e => e.gain, (e, v) => e.gain = v, 0, 15], ...Object.fromEntries(TOUSPRIX.map(([k, n, u]) => ['prix_' + k, [n, u, e => e.prix[k], (e, v) => e.prix[k] = v, k === 'duree' ? 1 : 0, k === 'duree' ? 30 : u.startsWith('%') ? 100 : 1e9]])) })
async function sensibilite() {
  const t = ++tour, x = (fn) => { const e = structuredClone(E); e.ajouts = []; e.retraits = []; fn(e); return e }, mult = (e, k, m) => { for (const c of k) e.prix[c] *= m }
  const L = [...(R.importe || Object.keys(E.patients).length ? [] : [['Population suivie ÷ 2', x(e => e.part /= 2)], ['Population suivie × 2', x(e => e.part *= 2)]]), ['Passerelle deux fois plus chère', x(e => mult(e, ['pmat', 'pant', 'pinst', 'pvisc'], 2))], ['Ligne 4G à 66 FCFA par mois', x(e => e.prix.ligne = 66)], ['Ligne 4G à 800 FCFA par mois', x(e => e.prix.ligne = 800)], ['29 % de patients avec smartphone', x(e => e.smart = 29)], ['Ponts à l\'extérieur', x(e => { e.mur = 0; for (const z in e.zones) e.zones[z].mur = null })], ...E.essais.map((q, i) => [LEVIERS()[q.k], q, i]).filter(l => l[0] && Number.isFinite(l[1].v)).map(([l, q, i]) => [`${l[0]} : ${nb(q.v)} ${l[1]} <button class="lien" data-e="${i}" style="padding:0 4px">Retirer</button>`, x(e => l[3](e, q.v))])]
  const lignes = []; for (const [n, e] of L) { const p = await placer(e); if (!p || t !== tour || etape !== 4) return; const d = p.cout - plan.cout; lignes.push(`<tr><td>${n}</td><td>${fmt(p.n)}</td><td>${cent(p.cout)}</td><td class="s" style="white-space:nowrap">${Math.abs(d) < 50 ? '=' : `${d > 0 ? '+' : '−'}${cent(Math.abs(d))}`}</td></tr>`) }
  $('#r_sensi').innerHTML = '<tr><th></th><th>Passerelles</th><th>FCFA</th><th>Écart</th></tr>' + lignes.join(''); $$('#r_sensi [data-e]').forEach(b => b.onclick = () => { E.essais = E.essais.filter((_, i) => i !== +b.dataset.e); garder(); sensibilite() })
}

// ───── Scénarios ─────
const resume = p => ({ cout: p.cout, n: p.n, part: p.part, p: p.p })
function sauver() {
  $('#boite').innerHTML = `<h1>Enregistrer le scénario</h1><form><input type="text" id="s_nom" required maxlength="60" style="width:100%" value="${ech(E.nom)}" aria-label="Nom"><div class="actions"><button class="bt p">Enregistrer</button><button type="button" class="bt" onclick="this.closest('dialog').close()">Annuler</button></div></form>`
  $('#boite form').onsubmit = e => { e.preventDefault(); E.nom = $('#s_nom').value.trim(); if (!E.nom) return; const l = lire('stopmnt_scenarios', []).filter(s => s.nom !== E.nom); l.unshift({ nom: E.nom, t: Date.now(), d: diff(E, REF), r: resume(plan), importe: !!R.importe }); ecrire('stopmnt_scenarios', l.slice(0, 20)); scenarios() }; if (!$('#boite').open) $('#boite').showModal(); $('#s_nom').select()
}
async function scenarios() {
  const l = lire('stopmnt_scenarios', []), ref = await (R.importe || Object.keys(E.terres ?? {}).length ? null : placer(REF)); const lg = (n, r, a) => `<tr><td>${n}</td><td>${fmt(r.p)}</td><td>${fmt(r.n)}</td><td>${fmt(100 * r.part)} %</td><td>${cent(r.cout)}</td><td style="white-space:nowrap">${a}</td></tr>`
  $('#boite').innerHTML = `<h1>Scénarios</h1><div class="defile"><table><tr><th></th><th>Patients</th><th>Passerelles</th><th>LoRaWAN</th><th>FCFA</th><th></th></tr>${lg('<b>En cours</b>', resume(plan), '')}${ref ? lg('Scénario central du mémoire', resume(ref), '<button class="lien" data-o="-1">Ouvrir</button>') : ''}${l.map((s, i) => lg(ech(s.nom), s.r, `${s.importe ? '' : `<button class="lien" data-o="${i}">Ouvrir</button>`}<button class="lien" data-x="${i}">Supprimer</button>`)).join('')}</table></div><div class="actions"><button class="bt p" id="s_enr">Enregistrer l'actuel</button><button class="bt" id="s_exp" ${R.importe ? 'disabled' : ''}>Exporter</button><button class="bt" id="s_imp">Importer</button><button class="bt" onclick="this.closest('dialog').close()">Fermer</button></div><p class="erreur" id="err"></p>`
  $('#s_exp').onclick = () => telecharger('dimensionnement.json', JSON.stringify({ stopmnt: 1, nom: E.nom, reglages: diff(E, REF) }, null, 1), 'application/json'); $('#s_imp').onclick = () => fichier(t => { const j = JSON.parse(t); if (!j.stopmnt || typeof j.reglages !== 'object') throw 'Ce fichier ne vient pas de la console'; ouvrir(j.reglages); $('#boite').close(); aller(4) }, '.json,application/json')
  $('#s_enr').onclick = sauver; $$('#boite [data-x]').forEach(b => b.onclick = () => { ecrire('stopmnt_scenarios', l.filter((_, i) => i !== +b.dataset.x)); scenarios() }); $$('#boite [data-o]').forEach(b => b.onclick = () => { ouvrir(+b.dataset.o < 0 ? {} : l[+b.dataset.o].d); $('#boite').close(); aller(4) }); if (!$('#boite').open) $('#boite').showModal()
}
function ouvrir(d) { R = R0; E = fondre(REF, propre(d)); zonesMaj(); terres = { ...C.communes, ...(E.terres ?? {}) }; mesures = {}; V = null; charger(); calculer() }
$('#scenarios').onclick = scenarios; $('#raz').onclick = () => { ouvrir({}); aller(0) }

// ───── Fichiers ─────
const net = s => String(s).trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[ '-]+/g, '_')
function lireCSV(txt) { const l = txt.replace(/^﻿/, '').split(/\r?\n/).filter(x => x.trim() && !x.startsWith('#')); if (l.length < 2) throw 'Fichier vide'; const sep = l[0].includes(';') ? ';' : ',', v = x => /^-?\d+([.,]\d+)?$/.test(x) ? +x.replace(',', '.') : x, e = l[0].split(sep).map(net); return l.slice(1).map(x => Object.fromEntries(x.split(sep).map((c, i) => [e[i], v(c.trim())]))) }
function fichier(fn, type = '.csv,text/csv') { const i = $('#fichier'); i.value = ''; i.accept = type; i.onchange = async () => { if (!i.files[0]) return; const z = $('dialog[open] #err') ?? $('#err'); z.textContent = ''; try { fn(await i.files[0].text()) } catch (e) { z.textContent = typeof e === 'string' ? e : 'Fichier illisible' } }; i.click() }
function telecharger(nom, txt, type = 'text/csv') { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([type === 'text/csv' ? '\ufeff' + txt : txt], { type })); a.download = nom; a.click() }

// ───── Carte ─────
const KX = () => 111.32 * Math.cos(R.mailles[0][1] * Math.PI / 180), KY = 110.574
function cadre() { const s = new Set(E.communes), M = E.communes.length && etape === 4 ? R.mailles.filter(m => s.has(m[5])) : R.mailles; let a = 1e9, b = -1e9, c = 1e9, d = -1e9; for (const m of M) { a = Math.min(a, m[0]); b = Math.max(b, m[0]); c = Math.min(c, m[1]); d = Math.max(d, m[1]) } return { x0: a - .008, x1: b + .008, y0: c - .008, y1: d + .008 } }
function tailler() {
  const b = $('#carte'), W = b.clientWidth, H = b.clientHeight, dpr = devicePixelRatio || 1, cv = $('canvas', b); if (!W || !H) return; V ??= cadre(); cv.width = W * dpr; cv.height = H * dpr; cv.style.width = W + 'px'; cv.style.height = H + 'px'
  const m = 24, k = KX() / KY, s = Math.min((W - 2 * m) / ((V.x1 - V.x0) * k), (H - 2 * m - 20) / (V.y1 - V.y0)), ox = (W - (V.x1 - V.x0) * k * s) / 2, oy = (H - 20 - (V.y1 - V.y0) * s) / 2 + 20
  G = { W, H, dpr, X: o => ox + (o - V.x0) * k * s, Y: a => H - oy - (a - V.y0) * s, lo: x => (x - ox) / (k * s) + V.x0, la: y => (H - oy - y) / s + V.y0, c: Math.max(1.8, 500 / 110574 * s * 1.03), km: s / KY }
}
function peindre() {
  if (!G || !V || !plan || !$('#page #carte') || plan.servi.length !== R.mailles.length) return; const g = $('#carte canvas').getContext('2d'); g.setTransform(G.dpr, 0, 0, G.dpr, 0, 0); g.clearRect(0, 0, G.W, G.H); const choix = new Set(E.communes), res = etape === 4
  R.mailles.forEach((m, i) => { const x = G.X(m[0]), y = G.Y(m[1]); if (x < -20 || y < -20 || x > G.W + 20 || y > G.H + 20) return; const a = choix.has(m[5]); g.globalAlpha = a ? .3 + .7 * Math.min(1, Math.sqrt(m[2] / 25)) : .5; g.fillStyle = !a ? '#e3e8ef' : !res ? '#7d93c4' : plan.q[i] && plan.servi[i] / plan.q[i] > .5 ? '#df9468' : '#a3b8df'; g.fillRect(x - G.c / 2, y - G.c / 2, G.c, G.c) }); g.globalAlpha = 1
  const t = Math.max(3.4, Math.min(7, 70 * G.km / 400 + 3)), man = new Set(E.ajouts); if (res) for (const i of plan.sites) { const m = R.mailles[i], x = G.X(m[0]), y = G.Y(m[1]); g.beginPath(); g.moveTo(x, y - t); g.lineTo(x + t * .9, y + t * .7); g.lineTo(x - t * .9, y + t * .7); g.closePath(); g.fillStyle = man.has(i) ? '#0033a0' : '#7a3208'; g.fill() }
  $('#leg').classList.toggle('cache', !res); if (!R.importe) { g.font = '500 13px Fira'; g.textAlign = 'center'; g.textBaseline = 'middle'; for (const [k, m] of Object.entries(R.communes)) { if (res && !choix.has(k)) continue; const w = g.measureText(m.nom).width + 10, x = G.X(m.lon), y = G.Y(m.lat); g.fillStyle = 'rgba(255,255,255,.88)'; g.beginPath(); g.roundRect(x - w / 2, y - 9, w, 18, 5); g.fill(); g.fillStyle = choix.has(k) ? '#18212f' : '#98a1ae'; g.fillText(m.nom, x, y + 1) } }
  if (res && vise >= 0) { const m = R.mailles[vise]; g.beginPath(); g.arc(G.X(m[0]), G.Y(m[1]), portee(terrainDe(m[5])) / 1000 * G.km, 0, 7); g.fillStyle = 'rgba(0,51,160,.08)'; g.fill(); g.strokeStyle = '#0033a0'; g.lineWidth = 1.4; g.stroke() }
}
function viser(e) { const r = $('#carte').getBoundingClientRect(), lo = G.lo(e.clientX - r.left), la = G.la(e.clientY - r.top), kx = KX(); if (etape === 4) for (const i of plan.sites) { const m = R.mailles[i]; if (Math.hypot((m[0] - lo) * kx, (m[1] - la) * KY) * G.km < 9) return i } let b = -1, d = 1.2; R.mailles.forEach((m, i) => { const q = Math.hypot((m[0] - lo) * kx, (m[1] - la) * KY); if (q < d) { d = q; b = i } }); return b }
{ const cv = $('#carte canvas'), b = $('#bulle'); let att = false
  cv.onpointermove = e => { if (e.pointerType === 'touch' || att || !plan) return; att = true; requestAnimationFrame(() => { att = false; vise = viser(e); if (vise < 0) { b.classList.add('cache'); return peindre() } const m = R.mailles[vise], z = terrainDe(m[5])
    if (etape === 0) b.innerHTML = `<b>${ech(R.communes[m[5]].nom)}</b> <span class="s">${NOMZ[z]}</span>`; else { const s = plan.sites.indexOf(vise), r = portee(z) / 1000, kx = KX(); let n = 0; if (s < 0) R.mailles.forEach((x, i) => { if (Math.hypot((x[0] - m[0]) * kx, (x[1] - m[1]) * KY) <= r) n += plan.q[i] - plan.servi[i] }); b.innerHTML = s >= 0 ? `<b>${pl(plan.charge[s], 'patient')}</b> <span class="s">portée ${km(r * 1000)}</span><br><span class="s">Clic : retirer</span>` : `<b>${fmt(n)} de plus en LoRaWAN</b><br><span class="s">Clic : poser une passerelle</span>` }
    b.classList.remove('cache'); const r = cv.getBoundingClientRect(); b.style.left = Math.min(e.clientX - r.left + 16, G.W - b.offsetWidth - 8) + 'px'; b.style.top = Math.min(e.clientY - r.top + 14, G.H - b.offsetHeight - 8) + 'px'; peindre() }) }
  cv.onpointerleave = () => { vise = -1; b.classList.add('cache'); peindre() }
  cv.onclick = e => { if (!plan) return; const i = viser(e); if (i < 0) return; if (etape === 0) { const c = R.mailles[i][5]; return change(() => E.communes = E.communes.includes(c) ? E.communes.filter(x => x !== c) : [...E.communes, c]) }
    const ote = (l, x) => l.filter(y => y !== x); if (plan.sites.includes(i)) E.ajouts.includes(i) ? E.ajouts = ote(E.ajouts, i) : E.retraits.push(i); else E.retraits.includes(i) ? E.retraits = ote(E.retraits, i) : E.ajouts.push(i); calculer(plan.base) } }
addEventListener('resize', () => { if ($('#page #carte')) { tailler(); peindre() } if (etape === 5) nuage() })

// ───── 6. Vérification ─────
const faites = []; let vue = null, S = { zone: 'urbain_dense', reps: 30, ponts: 400 }
function verification() {
  const util = plan ? [...new Set(E.communes.map(terrainDe))] : []; if (util.length && !util.includes(S.zone)) S.zone = util[0]
  $('#page').innerHTML = `<div class="page"><h1>La portée calculée tient-elle en simulation ?</h1><div style="display:flex;gap:12px;flex-wrap:wrap;align-items:center"><select id="v_zone" aria-label="Terrain">${ZONES.map(([z, n]) => `<option value="${z}" ${z === S.zone ? 'selected' : ''}>${n}</option>`).join('')}</select><label class="v" style="display:flex;gap:8px;align-items:center"><input type="number" id="v_ponts" min="20" max="${C.public ? 400 : 2000}" step="1" value="${S.ponts}" style="width:86px"><span class="s">ponts</span></label><label style="display:flex;gap:8px;align-items:center"><input type="number" id="v_reps" min="5" max="${C.public ? 30 : 100}" step="1" value="${S.reps}" style="width:74px"><span class="s">tirages</span></label><button class="bt p" id="lancer" ${C.ns3.disponible ? '' : 'disabled'}>Lancer ns-3</button></div><div id="v_etat" aria-live="polite"></div>
    <table id="v_res" style="margin-top:18px"></table><div id="cadre" style="margin-top:22px"><canvas id="nuage"></canvas></div><details><summary>Commande</summary><code id="v_cmd"></code></details><details id="v_mem"><summary>Écart avec le mémoire</summary></details></div>`
  $('#v_zone').onchange = e => { S.zone = e.target.value; accorder() }; for (const [id, k] of [['v_reps', 'reps'], ['v_ponts', 'ponts']]) $('#' + id).onchange = e => { if (e.target.value && e.target.reportValidity()) S[k] = Math.round(+e.target.value) }
  $('#lancer').onclick = async () => { if (!$('#v_reps').reportValidity() || !$('#v_ponts').reportValidity()) return; const z = E.zones[S.zone], r = await fetch('api/simulations', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ zone: base(S.zone), n: z.n, pl0: z.pl0, sigma: z.sigma, gain: E.gain, perte_batiment: z.mur ?? E.mur, noeuds: S.ponts, repetitions: S.reps, bootstrap: S.reps >= 60 ? 200 : 100, jobs: 6 }) }).then(r => r.json()); if (r.erreur) { $('#v_etat').textContent = r.erreur; return } $('#lancer').disabled = true; suivre(r.id) }
  accorder(); ecarts()
}
function accorder() {
  const z = E.zones[S.zone], eg = (a, b) => Math.abs(a - b) < .006; vue = faites.find(j => { const q = j.params; return q.zone === base(S.zone) && eg(q.gain, E.gain) && eg(q.perte_batiment, z.mur ?? E.mur) && eg(q.n, z.n) && eg(q.pl0, z.pl0) && eg(q.sigma, z.sigma) }) ?? null
  const r = vue?.resultat, m = r?.reference_memoire_km; $('#v_res').innerHTML = `<tr><td>Calcul de la console, à ${nb(E.couv)} %</td><td>${km(portee(S.zone))}</td></tr>` + (r ? `<tr><td>ns-3, ${pl(vue.params.repetitions, 'tirage')}, à 95 %</td><td>${km(r.probit.rayon_95_m)}</td></tr><tr><td>ns-3, borne basse</td><td>${km(r.probit.rayon_fiable_m)}</td></tr>` : '<tr><td class="s">ns-3</td><td class="s">pas encore lancé</td></tr>') + (m ? `<tr><td>Mémoire, borne basse, 100 tirages</td><td>${km(m * 1000)}</td></tr>` : ''); $('#v_cmd').textContent = vue?.commande ?? ''; nuage()
}
async function suivre(id) {
  const j = await fetch('api/simulations/' + id).then(r => r.json()).catch(() => null); if (!j) return setTimeout(() => suivre(id), 1500); const ici = etape === 5
  if (['en attente', 'en cours'].includes(j.etat)) { if (ici) { const l = (j.journal ?? []).join('\n'), m = [...l.matchAll(/(\d+)\/(\d+) runs/g)].at(-1), b = /probit/.test(l), s = j.debut ? Date.now() / 1000 - j.debut : 0; $('#lancer').disabled = true; $('#v_etat').innerHTML = `<div class="prog"><i style="width:${j.etat === 'en attente' ? 3 : b ? Math.min(97, 35 + s * (S.reps >= 60 ? .8 : 2.8)) : 5 + 28 * (m ? m[1] / m[2] : 0)}%"></i></div>` } return setTimeout(() => suivre(id), 700) }
  if (j.etat === 'terminé') faites.unshift(j); if (ici) { $('#lancer').disabled = false; $('#v_etat').textContent = j.etat === 'échec' ? `Échec : ${j.erreur}` : ''; accorder() }
}
function nuage() {
  const b = $('#cadre'); if (!b) return; const r = vue?.resultat; b.classList.toggle('cache', !r); if (!r) return; const T = Math.min(b.clientWidth, 560), dpr = devicePixelRatio || 1, cv = $('#nuage'); cv.width = cv.height = T * dpr; cv.style.width = cv.style.height = T + 'px'; const g = cv.getContext('2d'); g.scale(dpr, dpr); const c = T / 2, ray = portee(S.zone), s = (c - 10) / Math.max(...r.echantillon.map(e => e[0]))
  let a = 7; for (const [d, t] of r.echantillon) { a = a * 16807 % 2147483647; const o = a / 2147483647 * 6.2832; g.globalAlpha = .8; g.fillStyle = t >= .95 ? '#7d93c4' : t > 0 ? '#df9468' : '#b3161b'; g.beginPath(); g.arc(c + Math.cos(o) * d * s, c + Math.sin(o) * d * s, 2.7, 0, 7); g.fill() } g.globalAlpha = 1
  const txt = [], cercle = (d, col, n, tir, y) => { g.setLineDash(tir ? [6, 5] : []); g.strokeStyle = col; g.lineWidth = 1.6; g.beginPath(); g.arc(c, c, d * s, 0, 7); g.stroke(); g.setLineDash([]); txt.push(() => { g.font = '500 13.5px Fira'; g.textAlign = 'center'; g.textBaseline = 'middle'; const w = g.measureText(n).width + 14; g.fillStyle = '#f4f6f9'; g.fillRect(c - w / 2, c + y * d * s - 10, w, 20); g.fillStyle = col; g.fillText(n, c, c + y * d * s + 1) }) }
  cercle(ray, '#0033a0', `calcul ${km(ray)}`, 1, -1); cercle(r.probit.rayon_95_m, '#18212f', `ns-3 ${km(r.probit.rayon_95_m)}`, 0, 1); txt.forEach(f => f())
}
async function ecarts() {
  if (R.importe || Object.keys(E.terres ?? {}).length) return $('#v_mem').classList.add('cache'); const c = await placer(REF), lg = (t, a, b) => `<tr><td>${t}</td><td>${a}</td><td>${b}</td></tr>`, tete = `<tr><th></th>${BASE.map(z => `<th>${z[1]}</th>`).join('')}</tr>`; if (etape !== 5) return
  $('#v_mem').insertAdjacentHTML('beforeend', `<h2>Réseau, scénario central</h2><table><tr><th></th><th>Console</th><th>Mémoire</th></tr>${lg('Passerelles', fmt(c.n), '193')}${lg('Patients en LoRaWAN', `${fmt(100 * c.part)} %`, '77 %')}${lg('Coût par patient et par an', `${cent(c.cout)} FCFA`, `${cent(38.6 * EUR)} FCFA`)}${lg('Tout en 4G', `${cent(c.g4)} FCFA`, `${cent(45.6 * EUR)} FCFA`)}</table>
    <h2>Portée en intérieur, console / mémoire, km</h2><div class="defile"><table>${tete}${[5, 8, 9].map(g => `<tr><td>${g} dBi</td>${BASE.map(([z]) => `<td>${fmt(portee(z, { ...REF, gain: g }) / 1000, 2)} <span class="s">/ ${fmt(C.memoire.rayon_km[g][z], 2)}</span></td>`).join('')}</tr>`).join('')}</table></div>
    <h2>Méthode</h2><p class="s">Console : placement glouton, échanges locaux, bilan de liaison. Mémoire : programme linéaire en nombres entiers et 100 simulations ns-3 par zone. Capacité ramenée au nombre de messages par une règle de proportion.</p>`)
}

// ───── Départ ─────
;(async () => {
  fetch('localisation.json').then(r => r.json()).then(j => { $('#situer').innerHTML = situer(j) }).catch(() => {});
  [C, R0] = await Promise.all([fetch('api/contexte').then(r => r.json()), fetch('carte_reseau.json').then(r => r.json()), document.fonts.load('500 13px Fira')])
  R = R0; terres = { ...C.communes }; REF = defaut(); E = fondre(REF, {}); const [e, d] = location.hash.slice(1).split('.'); if (d) try { E = fondre(REF, propre(dec(d))); zonesMaj(); terres = { ...terres, ...(E.terres ?? {}) } } catch { }
  charger(); plan = await placer(E); bas(); aller((+e || 1) - 1)
  faites.push(...(await fetch('api/simulations').then(r => r.json())).filter(j => j.etat === 'terminé' && j.resultat?.echantillon)); if (etape === 5) accorder()
})()
