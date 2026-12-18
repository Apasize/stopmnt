// src/contexts/SuiviContext.jsx
// Une seule source de données vivantes pour toutes les pages : l'état de la
// plateforme et les alertes à traiter, relus toutes les 4 s. Toutes les pages
// montrent donc les mêmes chiffres au même moment.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import api from '../api/client'
import { useAuth } from './AuthContext'
import { parPatient } from '../lib/metier'

const Ctx = createContext({})
const PERIODE = 4000

function sonner(critique) {
  try {
    const c = new (window.AudioContext || window.webkitAudioContext)()
    ;(critique ? [740, 587, 740] : [587]).forEach((f, i) => {
      const o = c.createOscillator(), g = c.createGain(), t = c.currentTime + i * 0.2
      o.frequency.value = f; o.connect(g); g.connect(c.destination)
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.2, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.18)
      o.start(t); o.stop(t + 0.2)
    })
  } catch { /* navigateur sans son : le bandeau suffit */ }
}

export function SuiviProvider({ children }) {
  const { user } = useAuth()
  const actif = ['medecin', 'admin'].includes(user?.role)
  const [etat, setEtat] = useState(null)
  const [alertes, setAlertes] = useState(null)
  const [enLigne, setEnLigne] = useState(true)
  const [annonces, setAnnonces] = useState([]), [pris, setPris] = useState(null)
  const vues = useRef(null)

  const recharger = useCallback(async () => {
    try {
      const [e, a] = await Promise.all([api.get('/supervision/etat'), api.get('/alertes?limite=300')])
      setEtat(e.data); setAlertes(a.data); setEnLigne(true)
      if (vues.current) {
        const neuves = a.data.filter(x => !vues.current.has(x.id))
        if (neuves.length) {
          sonner(neuves.some(x => x.niveau === 'critique'))
          setAnnonces(l => [...neuves.map(x => ({ ...x, recue: Date.now() })), ...l].slice(0, 3))
        }
      }
      vues.current = new Set([...(vues.current ?? []), ...a.data.map(x => x.id)])
      // une alerte traitée, ici ou ailleurs, n'a plus à être annoncée
      const ouvertes = new Set(a.data.map(x => x.id))
      setAnnonces(l => l.filter(x => ouvertes.has(x.id) && Date.now() - x.recue < 30000))
    } catch (err) { if (err.response?.status !== 401) setEnLigne(false) }
  }, [])

  useEffect(() => {
    if (!actif) { vues.current = null; return }
    // recharger() n'écrit l'état qu'après la réponse du serveur, jamais pendant l'effet
    recharger() // eslint-disable-line react-hooks/set-state-in-effect
    const id = setInterval(recharger, PERIODE)
    return () => clearInterval(id)
  }, [actif, recharger])

  const prendreEnCharge = useCallback(async ids => {
    const a = (alertes ?? []).find(x => ids.includes(x.id))
    let prevenu = false
    for (const id of ids) prevenu = (await api.put(`/alertes/${id}/acquitter`)).data.patient_prevenu ?? false
    setAlertes(l => (l ?? []).filter(a => !ids.includes(a.id)))
    setAnnonces(l => l.filter(a => !ids.includes(a.id)))
    setPris(a ? { ...a, prevenu } : null)
    recharger()
  }, [alertes, recharger])

  // Hors session (déconnexion, épidémiologiste) : rien de ce qui a été lu n'est montré
  const v = useMemo(() => ({
    etat: actif ? etat : null, alertes: actif ? alertes ?? [] : [], pret: !!(actif && etat && alertes), enLigne, annonces: actif ? annonces : [],
    aVoir: parPatient(actif ? alertes ?? [] : []), patients: actif ? etat?.ponts ?? [] : [],
    fermerAnnonce: id => setAnnonces(l => l.filter(a => a.id !== id)), prendreEnCharge, recharger, pris, fermerPris: () => setPris(null),
  }), [actif, etat, alertes, enLigne, annonces, prendreEnCharge, recharger, pris])
  return <Ctx.Provider value={v}>{children}</Ctx.Provider>
}
export const useSuivi = () => useContext(Ctx)
