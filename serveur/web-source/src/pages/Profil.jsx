// src/pages/Profil.jsx
// Profil du soignant connecté : identité, rôle, périmètre, sécurité du compte.
import { useAuth } from '../contexts/AuthContext'
import { Mail, MapPin, ShieldCheck, Users, Clock, CalendarDays, Stethoscope } from 'lucide-react'
import { Avatar, Card, Spinner } from '../components/ui'
import { DEPTS, ROLES, nomSoignant } from '../lib/metier'

const date = iso => iso ? new Date(iso).toLocaleString('fr-FR', { dateStyle: 'long', timeStyle: 'short' }) : '—'

function Ligne({ Icon, titre, valeur }) {
  return (
    <div className="flex items-center gap-4 py-4 border-b border-ligne last:border-0">
      <div className="w-10 h-10 rounded-xl bg-fond flex items-center justify-center"><Icon size={18} className="text-doux" /></div>
      <div><p className="text-[13.5px] text-doux">{titre}</p><p className="text-[15px] font-medium">{valeur}</p></div>
    </div>
  )
}

export default function Profil() {
  const { profil } = useAuth()
  if (!profil) return <Spinner />
  return (
    <div className="space-y-6">
      <div className="flex items-center gap-5">
        <Avatar {...profil} size="lg" />
        <div><h1 className="text-[21px] font-semibold leading-tight">{nomSoignant(profil)}</h1>
          <p className="text-[14.5px] text-doux">{ROLES[profil.role] ?? profil.role}{profil.departement ? `, département ${DEPTS[profil.departement] ?? profil.departement}` : ', tous les départements'}</p></div>
      </div>
      <div className="grid md:grid-cols-2 gap-6">
        <Card className="px-6 py-2">
          <Ligne Icon={Stethoscope} titre="Rôle" valeur={ROLES[profil.role] ?? profil.role} />
          <Ligne Icon={Mail} titre="Adresse email" valeur={profil.email} />
          <Ligne Icon={MapPin} titre="Périmètre" valeur={profil.departement ? `Patients du département ${DEPTS[profil.departement] ?? profil.departement}` : 'Tous les départements'} />
          <Ligne Icon={Users} titre="Patients suivis dans ce périmètre" valeur={profil.patients_suivis} />
        </Card>
        <Card className="px-6 py-2">
          <Ligne Icon={CalendarDays} titre="Compte créé le" valeur={date(profil.date_creation)} />
          <Ligne Icon={Clock} titre="Dernière connexion" valeur={date(profil.derniere_connexion)} />
          <Ligne Icon={ShieldCheck} titre="Sécurité" valeur="Connexion chiffrée, mot de passe jamais stocké en clair" />
        </Card>
      </div>
      <p className="text-[14px] text-doux">Les comptes des soignants sont créés par l'administrateur du projet ; un médecin ne voit que les patients de son département.</p>
    </div>
  )
}
