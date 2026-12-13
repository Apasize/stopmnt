// src/pages/Admin.jsx : comptes professionnels et appareils des patients, pour l'administrateur
import { useCallback, useEffect, useState } from 'react'
import clsx from 'clsx'
import { Eye, EyeOff, Loader2 } from 'lucide-react'
import api from '../api/client'
import { COMMUNES, DEPTS, ROLES, ilya, nomComplet } from '../lib/metier'
import { Card, CardHeader, Spinner, Titre } from '../components/ui'

const VIDE = { prenom: '', nom: '', email: '', password: '', role: 'medecin', departement: 'atlantique' }
const CHAMP = 'w-full px-3 py-2 text-[14px] bg-white border border-[#cfcabd] rounded-lg'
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
  const texte = (k, nom, type = 'text') => <label className="block text-[13.5px] text-doux">{nom}<input required type={type} value={f[k]} onChange={e => setF({ ...f, [k]: e.target.value })} autoComplete="off" className={clsx(CHAMP, 'mt-1 text-encre')} /></label>
  if (!liste) return <Spinner />
  return (
    <Card className="overflow-hidden">
      <CardHeader title="Comptes professionnels" action={!f && <button onClick={() => { setF(VIDE); setErreur('') }} className="text-bleu text-[14px] font-medium hover:underline">Créer un compte</button>} />
      {f && <form onSubmit={creer} className="px-5 py-4 border-t border-ligne bg-fond">
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {texte('prenom', 'Prénom')}{texte('nom', 'Nom')}{texte('email', 'Adresse email', 'email')}
          <label className="block text-[13.5px] text-doux">Mot de passe<span className="relative block mt-1"><input required minLength={8} type={voir ? 'text' : 'password'} autoComplete="new-password" value={f.password} onChange={e => setF({ ...f, password: e.target.value })} className={clsx(CHAMP, 'pr-10 text-encre')} /><button type="button" aria-label={voir ? 'Masquer' : 'Afficher'} onClick={() => setVoir(!voir)} className="absolute right-3 top-1/2 -translate-y-1/2">{voir ? <EyeOff size={15} /> : <Eye size={15} />}</button></span></label>
          <label className="block text-[13.5px] text-doux">Rôle<select value={f.role} onChange={e => setF({ ...f, role: e.target.value })} className={clsx(CHAMP, 'mt-1 text-encre')}>{Object.entries(ROLES).map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></label>
          <label className="block text-[13.5px] text-doux">Département<select value={f.departement} onChange={e => setF({ ...f, departement: e.target.value })} className={clsx(CHAMP, 'mt-1 text-encre')}>{Object.entries(DEPTS).map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></label>
        </div>
        {erreur && <p role="alert" className="text-[14px] text-grave mt-3">{erreur}</p>}
        <div className="flex gap-4 mt-4 text-[14px]"><button disabled={envoi} className="inline-flex items-center gap-2 rounded-lg bg-bleu text-white px-3.5 py-2 font-medium hover:bg-[#002a85] disabled:opacity-50">{envoi && <Loader2 size={14} className="animate-spin" />}Créer</button><button type="button" onClick={() => setF(null)} className="text-doux hover:text-encre">Annuler</button></div>
      </form>}
      <div className="overflow-x-auto"><table className="w-full min-w-[620px] text-[14px]"><thead><tr className="text-doux text-left">{['Nom', 'Rôle', 'Département', 'Adresse', 'Dernière connexion'].map(t => <th key={t} className="font-normal px-5 py-2 text-[13.5px]">{t}</th>)}</tr></thead>
        <tbody>{liste.map(u => <tr key={u.id} className="border-t border-ligne"><td className="px-5 py-2.5 font-medium">{nomComplet(u)}</td><td className="px-5 py-2.5">{ROLES[u.role]}</td><td className="px-5 py-2.5">{DEPTS[u.departement] ?? 'Tous'}</td><td className="px-5 py-2.5 text-doux">{u.email}</td><td className="px-5 py-2.5 text-doux">{u.derniere_connexion ? ilya(u.derniere_connexion) : 'jamais'}</td></tr>)}</tbody></table></div>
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
      {erreur && <p role="alert" className="px-5 pb-3 text-[14px] text-grave">{erreur}</p>}
      <div className="overflow-x-auto"><table className="w-full min-w-[760px] text-[14px]"><thead><tr className="text-doux text-left">{['Patient', 'Appareil', 'Identité', 'Valable jusqu\'au', 'Dernier contact', ''].map((t, i) => <th key={i} className="font-normal px-5 py-2 text-[13.5px]">{t}</th>)}</tr></thead>
        <tbody>{liste.map(d => { const k = d.genre + d.device_id; return (
          <tr key={k} className={clsx('border-t border-ligne', !d.actif && 'text-doux')}>
            <td className="px-5 py-2.5"><span className="font-medium">{nomComplet(d)}</span><br /><span className="text-doux text-[13px]">{COMMUNES[d.commune] ?? ''}</span></td>
            <td className="px-5 py-2.5">{d.genre === 'lorawan' ? 'Pont LoRaWAN' : d.telephone ? 'Smartphone' : 'Pont ou téléphone'}</td>
            <td className="px-5 py-2.5 text-doux text-[13px]">{d.genre === 'lorawan' ? `clé radio ${d.device_id.slice(-6)}` : `certificat ${d.cert_cn}`}</td>
            <td className="px-5 py-2.5 text-doux">{jour(d.date_expiration)}</td><td className="px-5 py-2.5 text-doux">{d.dernier_acces ? ilya(d.dernier_acces) : 'jamais'}</td>
            <td className="px-5 py-2.5 text-right whitespace-nowrap">{choisi === k
              ? <><button onClick={() => changer(d)} className={clsx('font-medium hover:underline', d.actif ? 'text-grave' : 'text-bleu')}>Confirmer</button><button onClick={() => setChoisi(null)} className="text-doux hover:text-encre ml-4">Annuler</button></>
              : <button onClick={() => setChoisi(k)} className="text-bleu hover:underline">{d.actif ? 'Révoquer' : 'Rétablir'}</button>}</td>
          </tr>) })}</tbody></table></div></Card>
  )
}

export default function Admin() {
  const [vue, setVue] = useState('comptes')
  return (
    <div className="space-y-5"><Titre>Administration</Titre>
      <div className="flex gap-0.5 -ml-3">{[['comptes', 'Comptes'], ['appareils', 'Appareils']].map(([k, n]) => <button key={k} aria-pressed={vue === k} onClick={() => setVue(k)} className={clsx('px-3 py-1.5 rounded-lg text-[14px]', vue === k ? 'bg-[#f1efe8] text-encre' : 'text-doux hover:text-encre')}>{n}</button>)}</div>
      {vue === 'comptes' ? <Comptes /> : <Appareils />}
    </div>
  )
}
