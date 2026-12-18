// src/components/Layout.jsx : navigation, état du serveur, annonces d'alerte
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { Activity, ArrowLeft, BarChart3, HeartPulse, Home, LogOut, Map, Server, Settings, Users, X, BellRing } from 'lucide-react'
import clsx from 'clsx'
import { useAuth } from '../contexts/AuthContext'
import { useSuivi } from '../contexts/SuiviContext'
import { COMMUNES, DEPTS, ETATS, ROLES, lireAlerte, nomComplet, nomSoignant } from '../lib/metier'
import { classeBouton } from '../lib/charte'
import { Avatar } from './ui'

const NAV = [
  { to: '/dashboard',   label: 'Tableau de bord', court: 'Accueil', Icon: Home,      roles: ['medecin', 'admin'] },
  { to: '/alertes',     label: 'Alertes',         Icon: BellRing,  roles: ['medecin', 'admin'], compteur: true },
  { to: '/patients',    label: 'Patients',        Icon: Users,     roles: ['medecin', 'admin'] },
  { to: '/carte',       label: 'Carte',           Icon: Map,       roles: ['medecin', 'admin'] },
  { to: '/rapports',    label: 'Rapports',        Icon: BarChart3, roles: ['admin', 'epidemio', 'medecin'] },
  { to: '/supervision', label: 'État du système', court: 'Système', Icon: Server,    roles: ['medecin', 'admin'], bas: true },
  { to: '/admin',       label: 'Administration', court: 'Admin', Icon: Settings,  roles: ['admin'], bas: true },
]

// Ce que dit la barre du haut : le nom de la rubrique, ou un retour depuis une sous-page
// (la sous-page porte alors son propre titre : nom du patient, « Nouveau patient »)
function enTete(pathname) {
  if (pathname === '/patients/nouveau') return { retour: 'Patients', vers: '/patients' }
  if (pathname.startsWith('/patients/')) return { retour: 'Retour', vers: '/patients', historique: true }
  if (pathname.startsWith('/profil')) return { titre: 'Mon compte' }
  return { titre: NAV.find(n => pathname.startsWith(n.to))?.label ?? 'STOP-MNT' }
}

const Logo = ({ petit }) => <span className={clsx('rounded-champ bg-bleu text-white flex items-center justify-center flex-shrink-0', petit ? 'w-7 h-7' : 'w-8 h-8')}><Activity size={petit ? 15 : 17} strokeWidth={2.4} /></span>

function Annonces() {
  const { annonces, fermerAnnonce } = useSuivi()
  const navigate = useNavigate()
  return (
    <div className="print:hidden fixed top-3 right-3 left-3 sm:left-auto sm:top-5 sm:right-5 z-50 space-y-3 sm:w-[330px]" role="alert" aria-live="assertive">
      {annonces.map(a => {
        const l = lireAlerte(a), e = ETATS[a.niveau]
        return (
          <div key={a.id} className="entrer bg-white rounded-carte border border-ligne shadow-flottant p-4" style={{ borderLeft: `3px solid ${e.point}` }}>
            <div className="flex items-start gap-3">
              <HeartPulse size={18} className={clsx('mt-0.5 flex-shrink-0', e.texte)} />
              <div className="flex-1 min-w-0">
                <p className="text-titre-carte font-semibold">{nomComplet(a)}</p>
                <p className={clsx('font-medium', e.texte)}>{l.titre} : {l.valeur} {l.unite}</p>
                <p className="text-aide text-doux">{COMMUNES[a.commune] ?? ''}, à l'instant</p>
              </div>
              <button onClick={() => fermerAnnonce(a.id)} aria-label="Fermer" className="text-doux hover:text-encre p-1"><X size={18} /></button>
            </div>
            <button onClick={() => { fermerAnnonce(a.id); navigate(`/patients/${a.patient_id}`) }}
              className={clsx(classeBouton(), 'mt-3 w-full')}>Ouvrir la fiche</button>
          </div>)
      })}
    </div>
  )
}

function Lien({ to, label, Icon, compteur, ici, nombre }) {
  return <Link to={to} aria-current={ici ? 'page' : undefined}
    className={clsx('flex items-center gap-2.5 px-3 py-2 rounded-champ transition-colors', ici ? 'bg-bleu text-white font-medium' : 'text-encre hover:bg-teinte')}>
    <Icon size={17} strokeWidth={ici ? 2.1 : 1.7} />{label}
    {compteur && nombre > 0 && <span className="ml-auto min-w-5 rounded-full bg-grave text-white text-legende font-semibold tabular-nums text-center px-1.5">{nombre}</span>}
  </Link>
}

export default function Layout({ children }) {
  const { user, profil, logout } = useAuth()
  const { aVoir, enLigne } = useSuivi()
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const liens = NAV.filter(n => n.roles.includes(user?.role))
  const lien = l => <Lien key={l.to} {...l} ici={pathname.startsWith(l.to)} nombre={aVoir.length} />

  const t = enTete(pathname)
  const sortir = () => { logout(); navigate('/login') }
  const revenir = () => t.historique && window.history.state?.idx > 0 ? navigate(-1) : navigate(t.vers)
  return (
    <div className="flex h-dvh overflow-hidden print:h-auto print:overflow-visible print:block">
      <Annonces />
      <aside className="print:hidden hidden lg:flex w-[216px] flex-shrink-0 bg-white border-r border-ligne flex-col">
        <Link to="/dashboard" className="flex items-center gap-3 px-5 h-16">
          <Logo />
          <span><b className="block text-titre-carte font-semibold leading-none">STOP-MNT</b><span className="text-legende text-doux">Suivi des patients</span></span>
        </Link>
        <nav className="flex-1 px-3 pt-3 pb-3 flex flex-col gap-1 overflow-y-auto">
          {liens.filter(l => !l.bas).map(lien)}
          <div className="mt-auto pt-4 flex flex-col gap-1">{liens.filter(l => l.bas).map(lien)}</div>
        </nav>
      </aside>
      <div className="flex-1 min-w-0 min-h-0 flex flex-col print:block">
        <header className="print:hidden flex items-center gap-3 h-14 lg:h-16 px-4 sm:px-6 bg-white border-b border-ligne flex-shrink-0">
          {!t.retour && <Link to="/dashboard" className="lg:hidden" aria-label="STOP-MNT, accueil"><Logo petit /></Link>}
          {t.retour
            ? <button onClick={revenir} className="inline-flex items-center gap-2 -ml-1 px-1 py-1 rounded-champ text-doux hover:text-bleu"><ArrowLeft size={17} />{t.retour}</button>
            : <h1 className="text-titre-page font-semibold truncate">{t.titre}</h1>}
          <div className="ml-auto flex items-center gap-1 min-w-0">
            <Link to="/profil" className="flex items-center gap-3 min-w-0 pl-2 pr-1 py-1 rounded-champ hover:bg-teinte" aria-label="Mon compte">
              <span className="hidden sm:block min-w-0 text-right">
                <b className="block font-medium leading-tight truncate">{profil ? nomSoignant(profil, true) : 'Mon compte'}</b>
                <span className="block text-aide text-doux truncate">{ROLES[user?.role] ?? ''}{profil?.departement ? `, ${DEPTS[profil.departement] ?? profil.departement}` : ''}</span>
              </span>
              {profil ? <Avatar {...profil} /> : <Avatar patient_id="…" />}
            </Link>
            <button onClick={sortir} title="Se déconnecter" aria-label="Se déconnecter" className="p-2.5 -mr-2 sm:mr-0 rounded-champ text-doux hover:bg-teinte hover:text-encre"><LogOut size={16} /></button>
          </div>
        </header>
        <main className="flex-1 min-h-0 overflow-y-auto print:overflow-visible">
          {!enLigne && <p role="status" className="bg-veille-pale text-veille text-center font-medium py-2.5 border-b border-veille-trait">Serveur injoignable, données figées</p>}
          <div key={pathname} className="page max-w-[1440px] mx-auto px-4 py-5 sm:px-6 sm:py-6">{children}</div>
        </main>
        <nav className="print:hidden lg:hidden flex bg-white border-t border-ligne pb-[env(safe-area-inset-bottom)]">
          {liens.map(({ to, label, court, Icon, compteur }) => {
            const ici = pathname.startsWith(to)
            return <Link key={to} to={to} aria-current={ici ? 'page' : undefined} className={clsx('flex-1 min-w-0 flex flex-col items-center gap-0.5 pt-2 pb-1.5 text-legende', ici ? 'text-bleu font-medium' : 'text-doux')}>
              <span className="relative"><Icon size={19} strokeWidth={ici ? 2.1 : 1.7} />{compteur && aVoir.length > 0 && <i className="absolute -top-2 left-3.5 min-w-[18px] h-[18px] px-1 rounded-full bg-grave text-white text-legende leading-[18px] text-center not-italic font-medium">{aVoir.length}</i>}</span>
              <span className="truncate max-w-full px-0.5">{court ?? label}</span></Link>
          })}
        </nav>
      </div>
    </div>
  )
}
