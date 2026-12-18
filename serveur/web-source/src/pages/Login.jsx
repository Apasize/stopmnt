// src/pages/Login.jsx
// Connexion des professionnels de santé : à gauche ce qu'est STOP-MNT, à droite le formulaire.
// Sur téléphone, le formulaire seul.

import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../contexts/AuthContext'
import { Activity, AlertCircle, ArrowRight, Eye, EyeOff, Lock, Mail, ShieldCheck, SlidersHorizontal, Siren } from 'lucide-react'
import { Bouton, Champ } from '../components/ui'

// Trois promesses que la plateforme tient vraiment (voir Alertes, Seuils, Profil)
const POINTS = [
  [Siren, "L'urgence d'abord", 'Les alertes critiques passent en tête, avec la règle qui les a déclenchées.'],
  [SlidersHorizontal, 'Des seuils par patient', 'Chaque médecin règle les seuils d\'alerte de ses patients.'],
  [ShieldCheck, 'Des données protégées', 'Connexion chiffrée ; un médecin ne voit que les patients de son département.'],
]

const Logo = ({ clair }) => (
  <span className="flex items-center gap-3">
    <span className={`w-9 h-9 rounded-champ flex items-center justify-center ${clair ? 'bg-white text-bleu' : 'bg-bleu text-white'}`}><Activity size={19} strokeWidth={2.4} /></span>
    <span><b className="block text-titre-carte font-semibold leading-tight">STOP-MNT</b><span className={`text-aide ${clair ? 'text-white/75' : 'text-doux'}`}>Suivi des patients</span></span>
  </span>
)

// Le tracé de pouls du logo, en grand, comme filigrane du bas du panneau (écrans assez hauts seulement)
const Trace = () => (
  <svg viewBox="0 0 600 160" preserveAspectRatio="none" aria-hidden="true" className="hidden [@media(min-height:860px)]:block absolute inset-x-0 bottom-14 w-full h-36 text-white/10">
    <path d="M0 96h150l22-52 34 100 26-72 13 24h95l18-40 28 80 20-44h194" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
  </svg>
)

function Presentation() {
  return (
    <aside className="hidden lg:flex relative overflow-hidden flex-col justify-between gap-10 bg-bleu text-white px-12 xl:px-16 py-12"
      style={{ backgroundImage: 'radial-gradient(circle at 100% 0%, color-mix(in srgb, var(--color-bleu-vif) 60%, transparent) 0, transparent 55%)' }}>
      <Trace />
      <span className="relative"><Logo clair /></span>
      <div className="relative max-w-[460px]">
        <h2 className="text-titre-page font-semibold leading-snug">Le suivi à distance des patients hypertendus et diabétiques.</h2>
        <p className="text-white/75 mt-3">Tension et glycémie mesurées par le patient, transmises par LoRaWAN ou 4G, et comparées aux seuils de chaque patient.</p>
        <ul className="mt-10 space-y-6">
          {POINTS.map(([Icon, titre, texte]) => (
            <li key={titre} className="flex gap-4">
              <span className="w-10 h-10 flex-shrink-0 rounded-champ bg-white/10 flex items-center justify-center"><Icon size={18} strokeWidth={1.9} /></span>
              <span><b className="block font-semibold">{titre}</b><span className="text-aide text-white/75">{texte}</span></span>
            </li>
          ))}
        </ul>
      </div>
      <p className="relative text-legende text-white/60">Master SIRI, IFRI, Université d'Abomey-Calavi</p>
    </aside>
  )
}

export default function Login() {
  const [email, setEmail]       = useState('')
  const [password, setPassword] = useState('')
  const [voir, setVoir]         = useState(false)
  const [majuscules, setMaj]    = useState(false)
  const [error, setError]       = useState('')
  const [loading, setLoading]   = useState(false)
  const { login, logout }       = useAuth()
  const navigate                = useNavigate()

  const handleSubmit = async e => {
    e.preventDefault()
    setError('')
    setLoading(true)
    try {
      const user = await login(email.trim(), password)
      if (user.role === 'patient') {
        logout()
        setError('Cette plateforme est réservée aux professionnels de santé. Les patients utilisent l\'application mobile.')
        return
      }
      navigate('/dashboard')
    } catch (err) {
      setError(err?.response?.status === 429 || err?.response?.status === 503
        ? 'Trop de tentatives. Patientez une minute avant de réessayer.'
        : 'Email ou mot de passe incorrect.')
    } finally {
      setLoading(false)
    }
  }
  const touche = e => setMaj(e.getModifierState?.('CapsLock') ?? false)

  return (
    <div className="min-h-dvh grid lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] bg-fond">
      <Presentation />
      <main className="flex flex-col px-5 sm:px-10 py-8 lg:py-12">
        <div className="lg:hidden"><Logo /></div>
        <div className="flex-1 flex items-center justify-center py-10">
          <div className="w-full max-w-[400px]">
            <h1 className="text-titre-page font-semibold">Connexion</h1>
            <p className="text-doux mt-1">Espace réservé aux professionnels de santé.</p>

            {error && (
              <div role="alert" className="flex items-start gap-2.5 bg-grave-pale border border-grave-trait text-grave px-3.5 py-3 rounded-champ mt-6">
                <AlertCircle size={17} className="mt-0.5 flex-shrink-0" />
                <span className="font-medium">{error}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="mt-7 bg-white border border-ligne rounded-carte shadow-carte p-6 sm:p-7 space-y-5">
              <div>
                <label htmlFor="email" className="block font-medium mb-1.5">Adresse email</label>
                <div className="relative">
                  <Mail size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-doux pointer-events-none" />
                  <Champ id="email" type="email" autoComplete="username" inputMode="email" autoFocus value={email} onChange={e => setEmail(e.target.value)} required
                    aria-invalid={!!error || undefined} taille="lg" className="pl-10 pr-4" placeholder="prenom.nom@stopmnt.bj" />
                </div>
              </div>
              <div>
                <label htmlFor="mdp" className="block font-medium mb-1.5">Mot de passe</label>
                <div className="relative">
                  <Lock size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-doux pointer-events-none" />
                  <Champ id="mdp" type={voir ? 'text' : 'password'} autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)} required
                    onKeyUp={touche} onKeyDown={touche} onBlur={() => setMaj(false)} aria-invalid={!!error || undefined} aria-describedby={majuscules ? 'maj' : undefined}
                    taille="lg" className="pl-10 pr-11" />
                  <button type="button" onClick={() => setVoir(v => !v)} aria-label={voir ? 'Masquer le mot de passe' : 'Afficher le mot de passe'} aria-pressed={voir}
                    className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 text-doux hover:text-encre rounded-champ">
                    {voir ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
                {majuscules && <p id="maj" className="mt-1.5 text-aide text-veille font-medium">Verr. Maj est activé</p>}
              </div>
              <Bouton type="submit" chargement={loading} className="w-full min-h-11">
                {loading ? 'Connexion…' : <>Se connecter<ArrowRight size={16} /></>}
              </Bouton> 
            </form>

            <dl className="mt-6 space-y-3 text-aide">
              {/* <div><dt className="inline font-medium">Mot de passe oublié ? </dt><dd className="inline text-doux">Les comptes sont créés et réinitialisés par l'administrateur du projet.</dd></div> */}
              <div><dt className="inline font-medium">Vous êtes patient ? </dt><dd className="inline text-doux">Connectez-vous dans l'application mobile STOP-MNT.</dd></div>
            </dl>
          </div>
        </div>
        <p className="lg:hidden text-legende text-doux text-center">Master SIRI, IFRI, Université d'Abomey-Calavi</p>
      </main>
    </div>
  )
}
