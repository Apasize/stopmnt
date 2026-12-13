import { createContext, useContext, useState, useEffect } from 'react'
import api from '../api/client'

const AuthContext = createContext(null)

export function AuthProvider({ children }) {
  const [user, setUser]       = useState(null)
  const [profil, setProfil]   = useState(null)
  const [loading, setLoading] = useState(true)

  const chargerProfil = () => api.get('/auth/me').then(r => setProfil(r.data)).catch(() => {})

  useEffect(() => {
    const token    = localStorage.getItem('token')
    const userData = localStorage.getItem('user')
    if (token && userData) {
      const u = JSON.parse(userData)
      setUser(u)
      if (u.role !== 'patient') chargerProfil()
    }
    setLoading(false)
  }, [])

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
