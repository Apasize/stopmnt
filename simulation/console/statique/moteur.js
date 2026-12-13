// Placement des passerelles, dans un fil à part : glouton, puis échanges locaux, puis affectation des patients.
let X, Y, Z, N, grille, cache = {}
onmessage = ({ data: d }) => {
  if (d.mailles) {
    const k = 111.32 * Math.cos(d.lat * Math.PI / 180); N = d.mailles.length; X = d.mailles.map(m => m[0] * k); Y = d.mailles.map(m => m[1] * 110.574); Z = d.zones; grille = new Map(); cache = {}
    for (let i = 0; i < N; i++) { const c = Math.floor(X[i]) + ',' + Math.floor(Y[i]); (grille.get(c) ?? grille.set(c, []).get(c)).push(i) }
    return
  }
  const t0 = performance.now(), cle = JSON.stringify(d.rayons)
  if (cache.cle !== cle) {
    const V = new Array(N)
    for (let i = 0; i < N; i++) { const r = d.rayons[Z[i]], e = Math.ceil(r), a = Math.floor(X[i]), b = Math.floor(Y[i]), o = []; for (let u = a - e; u <= a + e; u++) for (let v = b - e; v <= b + e; v++) for (const j of grille.get(u + ',' + v) ?? []) if ((X[i] - X[j]) ** 2 + (Y[i] - Y[j]) ** 2 <= r * r) o.push(j); V[i] = o }
    cache = { cle, V }
  }
  const V = cache.V, P = d.P, total = P.reduce((a, b) => a + b, 0), cap = i => d.cap[Z[i]], retraits = new Set(d.retraits)

  // Chaque patient va à la passerelle la plus proche qui a encore de la place
  const affecter = sites => {
    const vus = new Map(), reste = sites.map(i => cap(i)), charge = new Float64Array(sites.length), servi = new Float64Array(N); let sature = false
    sites.forEach((i, s) => { for (const j of V[i]) if (P[j]) (vus.get(j) ?? vus.set(j, []).get(j)).push(s) })
    const dist = (j, s) => (X[j] - X[sites[s]]) ** 2 + (Y[j] - Y[sites[s]]) ** 2
    for (const [j, l] of [...vus].sort((a, b) => a[1].length - b[1].length)) { let q = P[j]; for (const s of l.sort((a, b) => dist(j, a) - dist(j, b))) { const x = Math.min(q, reste[s]); reste[s] -= x; charge[s] += x; q -= x; if (q <= 1e-9) break } servi[j] = P[j] - q; if (q > 1e-6) sature = true }
    return { charge, servi, sature }
  }
  // Tri paresseux : le gain d'un site ne peut que baisser quand on en pose d'autres
  const glouton = (gain, poser, stop) => {
    const h = []; for (let i = 0; i < N; i++) if (d.ok[i]) { const v = gain(i); if (v > 0) h.push([v, i]) } h.sort((a, b) => b[0] - a[0])
    while (h.length) { const x = h.shift(), v = gain(x[1]); if (v <= 1e-9) continue; if (h.length && v < h[0][0] - 1e-9) { x[0] = v; let a = 0, b = h.length; while (a < b) { const m = a + b >> 1; h[m][0] > v ? a = m + 1 : b = m } h.splice(a, 0, x); continue } if (stop(v)) break; if (poser(x[1])) h.unshift([v, x[1]]) }
  }
  let S = []
  if (d.fige) S = [...d.fige]
  else if (d.strategie !== '4g') {
    const rentable = v => v * d.ecart > d.g, c = new Int16Array(N), G = i => { let q = 0; for (const j of V[i]) if (!c[j]) q += P[j]; return q }, E = new Set()
    const poser = i => { E.add(i); for (const j of V[i]) c[j]++ }, oter = i => { E.delete(i); for (const j of V[i]) c[j]-- }
    if (d.ecart > 0) {
      glouton(G, i => { poser(i) }, v => !rentable(v))
      for (let k = 0; k < 4; k++) { let ch = 0; for (const i of [...E]) { oter(i); let m = G(i), bi = i; for (const j of V[i]) if (d.ok[j]) { const v = G(j); if (v > m + 1e-9) { m = v; bi = j } } if (rentable(m)) { poser(bi); ch += bi !== i } else ch++ } for (let i = 0; i < N; i++) if (d.ok[i] && rentable(G(i))) { poser(i); ch++ } if (!ch) break }
    }
    S = [...E]
    const part = () => affecter(S).servi.reduce((a, b) => a + b, 0)
    // Capacité dépassée, ou part minimale exigée : on ajoute des passerelles sur ce qui reste à servir
    let a = affecter(S), reste = P.map((p, j) => p - a.servi[j]), fait = total - reste.reduce((x, y) => x + y, 0)
    if (a.sature || (d.strategie === 'lora' && fait < d.min * total)) {
      const gain = i => { let q = 0; for (const j of V[i]) q += reste[j]; return Math.min(q, cap(i)) }
      const ajouter = i => { let q = cap(i); for (const j of V[i]) { const x = Math.min(reste[j], q); reste[j] -= x; q -= x; fait += x; if (q <= 0) break } S.push(i); return true }
      glouton(gain, ajouter, v => S.length > 4000 || v < .05 || (!rentable(v) && !(d.strategie === 'lora' && fait < d.min * total)))
    }
  }
  const base = [...S]; S = [...S.filter(i => !retraits.has(i)), ...d.ajouts.filter(i => !S.includes(i))]
  const a = affecter(S)
  postMessage({ id: d.id, sites: S, base, charge: [...a.charge], servi: a.servi, sature: a.sature, ms: performance.now() - t0 })
}
