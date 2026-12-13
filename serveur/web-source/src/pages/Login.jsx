// src/pages/Login.jsx
// Connexion des professionnels de santé

import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../contexts/AuthContext'
import { Activity, AlertCircle, Eye, EyeOff, Lock, Mail } from 'lucide-react'

export default function Login() {
  const [email, setEmail]       = useState('')
  const [password, setPassword] = useState('')
  const [voir, setVoir]         = useState(false)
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

  return (
    <div className="min-h-screen bg-fond">
      <main className="min-h-screen flex items-center justify-center p-6">
        <div className="w-full max-w-[340px]">
          <div className="flex items-center gap-2.5 mb-9">
            <span className="w-9 h-9 bg-bleu rounded-lg flex items-center justify-center"><Activity size={19} className="text-white" strokeWidth={2.4} /></span>
            <p className="font-semibold text-[16.5px]">STOP-MNT</p>
          </div>
          <h1 className="text-[20px] font-semibold">Connexion</h1>

          {error && (
            <div className="flex items-start gap-2 bg-red-50 border border-red-100 text-red-700 px-3.5 py-3 rounded-xl mt-6 text-[14px]">
              <AlertCircle size={16} className="mt-0.5 flex-shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-7 space-y-4">
            <div>
              <label htmlFor="email" className="block text-[14px] font-medium text-encre mb-1.5">Adresse email</label>
              <div className="relative">
                <Mail size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-doux" />
                <input id="email" type="email" autoComplete="username" value={email} onChange={e => setEmail(e.target.value)} required
                  className="w-full pl-10 pr-4 py-2.5 bg-white border border-[#cfcabd] rounded-lg text-[14px] focus:ring-2 focus:ring-bleu/20 focus:border-bleu outline-none transition"
                  placeholder="prenom.nom@stopmnt.bj" />
              </div>
            </div>
            <div>
              <label htmlFor="mdp" className="block text-[14px] font-medium text-encre mb-1.5">Mot de passe</label>
              <div className="relative">
                <Lock size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-doux" />
                <input id="mdp" type={voir ? 'text' : 'password'} autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)} required
                  className="w-full pl-10 pr-11 py-2.5 bg-white border border-[#cfcabd] rounded-lg text-[14px] focus:ring-2 focus:ring-bleu/20 focus:border-bleu outline-none transition"
                  placeholder="••••••••" />
                <button type="button" onClick={() => setVoir(v => !v)} aria-label={voir ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 text-doux hover:text-gray-600 rounded-lg">
                  {voir ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
            </div>
            <button type="submit" disabled={loading}
              className="w-full bg-bleu text-white py-2.5 rounded-lg font-medium text-[14px] hover:bg-[#002a85] disabled:opacity-60 disabled:cursor-not-allowed transition">
              {loading ? 'Connexion…' : 'Se connecter'}
            </button>
          </form>

        </div>
      </main>
    </div>
  )
}
