import { createContext, useContext, useState, useEffect } from 'react'
import api from '../api/client'

const AuthContext = createContext(null)

export function AuthProvider({ children }) {
  // La session gardée dans le navigateur se lit dès le premier rendu
  const [user, setUser]       = useState(() => localStorage.getItem('token') && JSON.parse(localStorage.getItem('user') ?? 'null'))
  const [profil, setProfil]   = useState(null)
  const loading = false

  const chargerProfil = () => api.get('/auth/me').then(r => setProfil(r.data)).catch(() => {})

  useEffect(() => {
    if (user && user.role !== 'patient') chargerProfil()
  }, []) // eslint-disable-line react-hooks/exhaustive-deps -- une fois, au chargement ; login() recharge ensuite

  const login = async (email, password) => {
    const res = await api.post('/auth/login', { email, password })
    const { access_token, role } = res.data
    const userData = { email, role }
    localStorage.setItem('token', access_token)
    localStorage.setItem('user', JSON.stringify(userData))
    setUser(userData)
    if (role !== 'patient') chargerProfil()
    return userData
  }

  const logout = () => {
    localStorage.removeItem('token')
    localStorage.removeItem('user')
    setUser(null)
    setProfil(null)
  }

  return (
    <AuthContext.Provider value={{ user, profil, login, logout, loading }}>
      {children}
    </AuthContext.Provider>
  )
}

export const useAuth = () => useContext(AuthContext)
