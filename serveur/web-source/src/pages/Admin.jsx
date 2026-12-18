// src/pages/Admin.jsx : comptes professionnels et appareils des patients, pour l'administrateur
import { useCallback, useEffect, useState } from 'react'
import clsx from 'clsx'
import { Eye, EyeOff } from 'lucide-react'
import api from '../api/client'
import { COMMUNES, DEPTS, ROLES, ilya, nomComplet } from '../lib/metier'
import { Bouton, Card, CardHeader, Champ, Libelle, Liste, Onglets, Spinner, Tableau } from '../components/ui'

const VIDE = { prenom: '', nom: '', email: '', password: '', role: 'medecin', departement: 'atlantique' }
const jour = t => t ? new Date(t).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' }) : ''

function Comptes() {
  const [liste, setListe] = useState(null), [f, setF] = useState(null), [erreur, setErreur] = useState(''), [envoi, setEnvoi] = useState(false), [voir, setVoir] = useState(false)
  const lire = useCallback(() => api.get('/admin/users').then(r => setListe(r.data)).catch(() => setListe([])), [])
  useEffect(() => { lire() }, [lire])
  async function creer(e) {
    e.preventDefault(); setErreur(''); setEnvoi(true)
    try { await api.post('/admin/users', f); setF(null); lire() } catch (x) { const d = x.response?.data?.detail; setErreur(typeof d === 'string' ? d : 'Vérifier les champs : mot de passe de 8 caractères au moins, adresse valide') }
    setEnvoi(false)
  }
  const texte = (k, nom, type = 'text') => <Libelle nom={nom}><Champ required type={type} value={f[k]} onChange={e => setF({ ...f, [k]: e.target.value })} autoComplete="off" /></Libelle>
  if (!liste) return <Spinner />
  return (
    <Card className="overflow-hidden">
      <CardHeader title="Comptes professionnels" action={!f && <Bouton variante="secondaire" taille="sm" onClick={() => { setF(VIDE); setErreur('') }}>Créer un compte</Bouton>} />
      {f && <form onSubmit={creer} className="px-5 py-4 border-t border-ligne bg-teinte">
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {texte('prenom', 'Prénom')}{texte('nom', 'Nom')}{texte('email', 'Adresse email', 'email')}
          <Libelle nom="Mot de passe"><span className="relative block"><Champ required minLength={8} type={voir ? 'text' : 'password'} autoComplete="new-password" value={f.password} onChange={e => setF({ ...f, password: e.target.value })} className="pr-10" /><button type="button" aria-label={voir ? 'Masquer' : 'Afficher'} onClick={() => setVoir(!voir)} className="absolute right-3 top-1/2 -translate-y-1/2 text-doux hover:text-encre">{voir ? <EyeOff size={15} /> : <Eye size={15} />}</button></span></Libelle>
          <Libelle nom="Rôle"><Liste value={f.role} onChange={e => setF({ ...f, role: e.target.value })}>{Object.entries(ROLES).map(([k, n]) => <option key={k} value={k}>{n}</option>)}</Liste></Libelle>
          <Libelle nom="Département"><Liste value={f.departement} onChange={e => setF({ ...f, departement: e.target.value })}>{Object.entries(DEPTS).map(([k, n]) => <option key={k} value={k}>{n}</option>)}</Liste></Libelle>
        </div>
        {erreur && <p role="alert" className="text-grave mt-3">{erreur}</p>}
        <div className="flex gap-3 mt-4"><Bouton chargement={envoi}>Créer</Bouton><Bouton type="button" variante="secondaire" onClick={() => setF(null)}>Annuler</Bouton></div>
      </form>}
      <Tableau min={620} entetes={['Nom', 'Rôle', 'Département', 'Adresse', 'Dernière connexion']}>
        {liste.map(u => <tr key={u.id}><td className="font-medium">{nomComplet(u)}</td><td>{ROLES[u.role]}</td><td>{DEPTS[u.departement] ?? 'Tous'}</td><td className="text-doux">{u.email}</td><td className="text-doux">{u.derniere_connexion ? ilya(u.derniere_connexion) : 'jamais'}</td></tr>)}
      </Tableau>
    </Card>
  )
}

function Appareils() {
  const [liste, setListe] = useState(null), [choisi, setChoisi] = useState(null), [erreur, setErreur] = useState('')
  const lire = useCallback(() => api.get('/admin/devices').then(r => setListe(r.data)).catch(() => setListe([])), [])
  useEffect(() => { lire() }, [lire])
  async function changer(d) { setErreur(''); try { await api.put(`/admin/devices/${d.genre}/${d.device_id}/actif?actif=${!d.actif}`); setChoisi(null); lire() } catch { setErreur('Changement impossible') } }
  if (!liste) return <Spinner />
  return (
    <Card className="overflow-hidden"><CardHeader title={`Appareils des patients, ${liste.filter(d => d.actif).length} actifs`} />
      {erreur && <p role="alert" className="px-5 pb-3 text-grave">{erreur}</p>}
      <Tableau min={760} entetes={['Patient', 'Appareil', 'Identité', 'Valable jusqu\'au', 'Dernier contact', ' ']}>
        {liste.map(d => { const k = d.genre + d.device_id; return (
          <tr key={k} className={clsx(!d.actif && 'text-doux')}>
            <td><span className="font-medium">{nomComplet(d)}</span><br /><span className="text-doux text-aide">{COMMUNES[d.commune] ?? ''}</span></td>
            <td>{d.genre === 'lorawan' ? 'Pont LoRaWAN' : d.telephone ? 'Smartphone' : 'Pont ou téléphone'}</td>
            <td className="text-doux text-aide">{d.genre === 'lorawan' ? `clé radio ${d.device_id.slice(-6)}` : `certificat ${d.cert_cn}`}</td>
            <td className="text-doux">{jour(d.date_expiration)}</td><td className="text-doux">{d.dernier_acces ? ilya(d.dernier_acces) : 'jamais'}</td>
            <td className="text-right whitespace-nowrap">{choisi === k
              ? <span className="inline-flex gap-2"><Bouton taille="sm" variante={d.actif ? 'danger' : 'primaire'} onClick={() => changer(d)}>Confirmer</Bouton><Bouton taille="sm" variante="secondaire" onClick={() => setChoisi(null)}>Annuler</Bouton></span>
              : <Bouton taille="sm" variante="discret" onClick={() => setChoisi(k)}>{d.actif ? 'Révoquer' : 'Rétablir'}</Bouton>}</td>
          </tr>) })}
      </Tableau></Card>
  )
}

export default function Admin() {
  const [vue, setVue] = useState('comptes')
  return (
    <div className="space-y-5">
      <Onglets label="Administration" valeur={vue} onChange={setVue} options={[['comptes', 'Comptes'], ['appareils', 'Appareils']]} />
      {vue === 'comptes' ? <Comptes /> : <Appareils />}
    </div>
  )
}
