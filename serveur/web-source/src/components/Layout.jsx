// src/components/Layout.jsx : navigation, état du serveur, annonces d'alerte
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { Activity, BarChart3, HeartPulse, Home, LogOut, Map, Server, Settings, Users, X, BellRing } from 'lucide-react'
import clsx from 'clsx'
import { useAuth } from '../contexts/AuthContext'
import { useSuivi } from '../contexts/SuiviContext'
import { COMMUNES, DEPTS, ETATS, ROLES, lireAlerte, nomComplet, nomSoignant } from '../lib/metier'

const NAV = [
  { to: '/dashboard',   label: 'Tableau de bord', court: 'Accueil', Icon: Home,      roles: ['medecin', 'admin'] },
  { to: '/alertes',     label: 'Alertes',         Icon: BellRing,  roles: ['medecin', 'admin'], compteur: true },
  { to: '/patients',    label: 'Patients',        Icon: Users,     roles: ['medecin', 'admin'] },
  { to: '/carte',       label: 'Carte',           Icon: Map,       roles: ['medecin', 'admin'] },
  { to: '/rapports',    label: 'Rapports',        Icon: BarChart3, roles: ['admin', 'epidemio', 'medecin'] },
  { to: '/supervision', label: 'État du système', court: 'Système', Icon: Server,    roles: ['medecin', 'admin'], bas: true },
  { to: '/admin',       label: 'Administration', court: 'Admin', Icon: Settings,  roles: ['admin'], bas: true },
]

function Annonces() {
  const { annonces, fermerAnnonce } = useSuivi()
  const navigate = useNavigate()
  return (
    <div className="fixed top-3 right-3 left-3 sm:left-auto sm:top-5 sm:right-5 z-50 space-y-3 sm:w-[330px]" role="alert" aria-live="assertive">
      {annonces.map(a => {
        const l = lireAlerte(a), e = ETATS[a.niveau]
        return (
          <div key={a.id} className="entrer bg-white rounded-xl border border-ligne shadow-[0_16px_40px_-20px_rgba(35,40,48,.4)] p-4" style={{ borderLeft: `3px solid ${e.hex}` }}>
            <div className="flex items-start gap-3">
              <HeartPulse size={18} className={clsx('mt-0.5 flex-shrink-0', e.texte)} />
              <div className="flex-1 min-w-0">
                <p className="text-[15px] font-semibold leading-snug">{nomComplet(a)}</p>
                <p className={clsx('text-[14px] font-medium', e.texte)}>{l.titre} : {l.valeur} {l.unite}</p>
                <p className="text-[13.5px] text-doux">{COMMUNES[a.commune] ?? ''}, à l'instant</p>
              </div>
              <button onClick={() => fermerAnnonce(a.id)} aria-label="Fermer" className="text-doux hover:text-encre p-1"><X size={18} /></button>
            </div>
            <button onClick={() => { fermerAnnonce(a.id); navigate(`/patients/${a.patient_id}`) }}
              className="mt-3 w-full rounded-lg bg-bleu text-white py-2 text-[14px] font-medium hover:bg-[#002a85]">Ouvrir la fiche</button>
          </div>)
      })}
    </div>
  )
}

export default function Layout({ children }) {
  const { user, profil, logout } = useAuth()
  const { aVoir, enLigne } = useSuivi()
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const liens = NAV.filter(n => n.roles.includes(user?.role))
  const Lien = ({ to, label, Icon, compteur }) => {
    const ici = pathname.startsWith(to)
    return <Link to={to} aria-current={ici ? 'page' : undefined}
      className={clsx('flex items-center gap-2.5 px-3 py-2 rounded-lg text-[14.5px] transition-colors', ici ? 'bg-bleu-pale text-bleu font-semibold' : 'text-encre hover:bg-fond')}>
      <Icon size={17} strokeWidth={ici ? 2.1 : 1.7} />{label}
      {compteur && aVoir.length > 0 && <span className="ml-auto text-grave text-[13px] font-semibold tabular-nums">{aVoir.length}</span>}
    </Link>
  }
  return (
    <div className="flex flex-col lg:flex-row h-dvh overflow-hidden">
      <Annonces />
      <header className="lg:hidden flex items-center gap-3 px-4 py-2.5 bg-white border-b border-ligne">
        <Link to="/dashboard" className="flex items-center gap-2.5"><span className="w-7 h-7 rounded-lg bg-bleu text-white flex items-center justify-center"><Activity size={15} strokeWidth={2.4} /></span><b className="text-[15px] font-semibold">STOP-MNT</b></Link>
        <Link to="/profil" className="ml-auto text-[13.5px] text-doux truncate">{profil ? nomSoignant(profil, true) : 'Mon compte'}</Link>
        <button onClick={() => { logout(); navigate('/login') }} aria-label="Se déconnecter" className="p-2 -mr-2 text-doux"><LogOut size={16} /></button>
      </header>
      <aside className="hidden lg:flex w-[216px] flex-shrink-0 bg-white border-r border-ligne flex-col">
        <Link to="/dashboard" className="flex items-center gap-3 px-5 py-5">
          <span className="w-8 h-8 rounded-lg bg-bleu text-white flex items-center justify-center"><Activity size={17} strokeWidth={2.4} /></span>
          <span><b className="block text-[15px] font-semibold leading-none">STOP-MNT</b><span className="text-[12.5px] text-doux">Suivi des patients</span></span>
        </Link>
        <nav className="flex-1 px-3 pt-2 flex flex-col gap-1 overflow-y-auto">
          {liens.filter(l => !l.bas).map(l => <Lien key={l.to} {...l} />)}
          <div className="mt-auto pt-4 pb-2 flex flex-col gap-1">{liens.filter(l => l.bas).map(l => <Lien key={l.to} {...l} />)}</div>
        </nav>
        <div className="border-t border-ligne p-3 flex items-center gap-1">
          <Link to="/profil" className="flex-1 min-w-0 px-2.5 py-2 rounded-xl hover:bg-fond">
            <p className="text-[14px] font-semibold truncate">{profil ? nomSoignant(profil, true) : 'Mon compte'}</p>
            <p className="text-[12.5px] text-doux truncate">{ROLES[user?.role] ?? ''}{profil?.departement ? `, ${DEPTS[profil.departement] ?? profil.departement}` : ''}</p>
          </Link>
          <button onClick={() => { logout(); navigate('/login') }} title="Se déconnecter" aria-label="Se déconnecter" className="p-2.5 rounded-xl text-doux hover:bg-fond hover:text-encre"><LogOut size={16} /></button>
        </div>
      </aside>
      <main className="flex-1 min-h-0 overflow-y-auto">
        {!enLigne && <p className="bg-veille-pale text-veille text-center text-[14px] font-medium py-2.5">Serveur injoignable, données figées</p>}
        <div key={pathname} className="page max-w-[1120px] mx-auto px-4 py-5 sm:px-8 sm:py-7">{children}</div>
      </main>
      <nav className="lg:hidden flex bg-white border-t border-ligne pb-[env(safe-area-inset-bottom)]">
        {liens.map(({ to, label, court, Icon, compteur }) => {
          const ici = pathname.startsWith(to)
          return <Link key={to} to={to} aria-current={ici ? 'page' : undefined} className={clsx('flex-1 min-w-0 flex flex-col items-center gap-0.5 pt-2 pb-1.5 text-[11.5px]', ici ? 'text-bleu font-medium' : 'text-doux')}>
            <span className="relative"><Icon size={19} strokeWidth={ici ? 2.1 : 1.7} />{compteur && aVoir.length > 0 && <i className="absolute -top-1.5 left-3.5 min-w-4 h-4 px-1 rounded-full bg-grave text-white text-[10.5px] leading-4 text-center not-italic font-medium">{aVoir.length}</i>}</span>
            <span className="truncate max-w-full px-0.5">{court ?? label}</span></Link>
        })}
      </nav>
    </div>
  )
}
