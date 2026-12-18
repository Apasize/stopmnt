// src/pages/NouveauPatient.jsx : inscrire un patient, puis lui remettre de quoi se connecter.
// La chaîne : identité et contact → compte créé avec un mot de passe provisoire →
// fiche de remise (à lire ou imprimer) → le patient se connecte dans l'application,
// son téléphone s'enregistre seul → première mesure (suivie sur la fiche du patient).
// Route serveur attendue : POST /admin/patients (voir docs/api-creation-patient.md).
import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Check, Copy, Printer } from 'lucide-react'
import clsx from 'clsx'
import api from '../api/client'
import { useAuth } from '../contexts/AuthContext'
import { useSuivi } from '../contexts/SuiviContext'
import { Bouton, Card, CardHeader, Champ, Libelle, Liste, Titre } from '../components/ui'
import { classeBouton } from '../lib/charte'
import { COMMUNES, DEPTS, SEUILS, nombre, nomComplet, numero } from '../lib/metier'

const VIDE = { prenom: '', nom: '', email: '', telephone: '', departement: '', commune: '' }
const ETAPES = ['Identité et contact', 'Compte créé', 'Remise au patient', 'Première mesure']

// Lisible à voix haute : sans 0/O, 1/l/i ; 12 signes en trois groupes
function motDePasse() {
  const a = 'abcdefghjkmnpqrstuvwxyz23456789', v = crypto.getRandomValues(new Uint32Array(12))
  return [0, 4, 8].map(d => [...v.slice(d, d + 4)].map(x => a[x % a.length]).join('')).join('-')
}
// +229 suivi de 8 ou 10 chiffres ; vide accepté
function telephoneNormal(t) {
  const c = t.replace(/[^\d+]/g, '').replace(/^\+?229/, '')
  if (!c) return ''
  return /^\d{8}$|^\d{10}$/.test(c) ? `+229${c}` : null
}

function Etapes({ ici }) {
  return <ol className="flex flex-wrap gap-x-6 gap-y-2 print:hidden">
    {ETAPES.map((t, i) => <li key={t} className={clsx('flex items-center gap-2 text-aide', i <= ici ? 'text-encre font-medium' : 'text-doux')}>
      <span className={clsx('w-6 h-6 rounded-full inline-flex items-center justify-center text-legende font-semibold',
        i < ici ? 'bg-ok text-white' : i === ici ? 'bg-bleu text-white' : 'bg-neutre-pale text-doux')}>{i < ici ? <Check size={13} strokeWidth={3} /> : i + 1}</span>{t}</li>)}
  </ol>
}

function Formulaire({ onCree }) {
  const { user, profil } = useAuth(), { recharger } = useSuivi()
  const medecin = user?.role === 'medecin', deptFixe = medecin ? profil?.departement : null
  const [f, setF] = useState(VIDE), [erreurs, setErreurs] = useState({}), [generale, setGenerale] = useState(''), [envoi, setEnvoi] = useState(false)
  const dept = deptFixe ?? f.departement
  const maj = k => e => { setF({ ...f, [k]: e.target.value }); setErreurs({ ...erreurs, [k]: undefined }) }

  async function creer(e) {
    e.preventDefault(); setGenerale('')
    const tel = telephoneNormal(f.telephone), err = {}
    if (!f.prenom.trim()) err.prenom = 'Le prénom manque'
    if (!f.nom.trim()) err.nom = 'Le nom manque'
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.email.trim())) err.email = 'Adresse invalide'
    if (tel === null) err.telephone = '8 ou 10 chiffres après +229'
    if (!dept) err.departement = 'Choisir un département'
    setErreurs(err)
    if (Object.keys(err).length) return
    const corps = { prenom: f.prenom.trim(), nom: f.nom.trim(), email: f.email.trim().toLowerCase(), telephone: tel || null,
      departement: dept, commune: dept === 'atlantique' && f.commune ? f.commune : null, password: motDePasse() }
    setEnvoi(true)
    try {
      const r = await api.post('/admin/patients', corps)
      recharger()
      onCree({ ...corps, patient_id: r.data?.patient_id ?? null })
    } catch (x) {
      const s = x.response?.status, d = x.response?.data?.detail
      if (s === 409) setErreurs({ email: 'Cette adresse est déjà utilisée par un compte' })
      else if (s === 403) setGenerale('Vous ne pouvez inscrire que des patients de votre département.')
      else if (s === 404 || s === 405) setGenerale("Le serveur ne sait pas encore créer de patient (route POST /admin/patients). Rien n'a été enregistré.")
      else setGenerale(typeof d === 'string' ? d : 'Création impossible pour le moment. Rien n\'a été enregistré ; réessayez.')
    }
    setEnvoi(false)
  }

  const champ = (k, nom, { aide, ...p } = {}) => <div><Libelle nom={nom}><Champ id={`np-${k}`} name={k} value={f[k]} onChange={maj(k)} aria-invalid={!!erreurs[k]} {...p} /></Libelle>
    {erreurs[k] ? <p className="text-legende text-grave mt-1">{erreurs[k]}</p> : aide && <p className="text-legende text-doux mt-1">{aide}</p>}</div>
  const S = SEUILS
  return (
    <form onSubmit={creer} noValidate>
      <Card>
        <CardHeader title="Identité" />
        <div className="grid sm:grid-cols-2 gap-4 px-5 pb-5">{champ('prenom', 'Prénom', { autoComplete: 'off' })}{champ('nom', 'Nom', { autoComplete: 'off' })}</div>
        <div className="border-t border-ligne" />
        <CardHeader title="Contact et connexion" sous="L'adresse sert d'identifiant dans l'application mobile." />
        <div className="grid sm:grid-cols-2 gap-4 px-5 pb-5">
          {champ('email', 'Adresse email', { type: 'email', autoComplete: 'off', inputMode: 'email' })}
          {champ('telephone', 'Téléphone', { type: 'tel', inputMode: 'tel', placeholder: '+229 01 97 00 00 00', aide: 'Facultatif ; sert au bouton « Appeler » de la fiche' })}
        </div>
        <div className="border-t border-ligne" />
        <CardHeader title="Suivi" />
        <div className="grid sm:grid-cols-2 gap-4 px-5 pb-4">
          {deptFixe ? <Libelle nom="Département"><p className="py-2 text-encre">{DEPTS[deptFixe] ?? deptFixe}</p></Libelle>
            : <div><Libelle nom="Département"><Liste id="np-departement" value={f.departement} onChange={maj('departement')} aria-invalid={!!erreurs.departement}>
                <option value="">Choisir</option>{Object.entries(DEPTS).map(([k, n]) => <option key={k} value={k}>{n}</option>)}</Liste></Libelle>
              {erreurs.departement && <p className="text-legende text-grave mt-1">{erreurs.departement}</p>}</div>}
          {dept === 'atlantique' && <Libelle nom="Commune"><Liste id="np-commune" value={f.commune} onChange={maj('commune')}>
            <option value="">Non renseignée</option>{Object.entries(COMMUNES).map(([k, n]) => <option key={k} value={k}>{n}</option>)}</Liste></Libelle>}
        </div>
        <p className="px-5 pb-5 text-aide text-doux">Seuils d'alerte par défaut : tension à surveiller dès {S.systolique.alerte}, critique dès {S.systolique.critique} mmHg de systolique ; glycémie entre {nombre(S.glycemie.alerte_bas, 2)} et {nombre(S.glycemie.alerte_haut, 2)} g/L. Ils se règlent ensuite sur la fiche du patient.</p>
        {generale && <p role="alert" className="mx-5 mb-4 px-4 py-3 rounded-champ bg-grave-pale border border-grave-trait text-grave">{generale}</p>}
        <div className="flex flex-wrap items-center gap-3 px-5 py-4 border-t border-ligne bg-teinte rounded-b-carte">
          <Bouton type="submit" chargement={envoi}>Créer le compte</Bouton>
          <Link to="/patients" className={classeBouton('secondaire')}>Annuler</Link>
          <span className="text-aide text-doux">Un mot de passe provisoire sera généré.</span>
        </div>
      </Card>
    </form>
  )
}

function Remise({ p }) {
  const navigate = useNavigate(), [copie, setCopie] = useState('')
  const copier = async () => {
    try { await navigator.clipboard.writeText(`Application STOP-MNT\nIdentifiant : ${p.email}\nMot de passe : ${p.password}`); setCopie('Copié') } catch { setCopie('Copie refusée') }
    setTimeout(() => setCopie(''), 2000)
  }
  const etapes = [
    ['Installer l\'application STOP-MNT', 'Sur le téléphone du patient.'],
    ['Se connecter', 'Avec l\'identifiant et le mot de passe ci-dessus.'],
    ['Laisser le téléphone s\'enregistrer', 'Il le fait seul à la première connexion, il faut du réseau.'],
    ['Appairer le tensiomètre ou la montre', 'Dans l\'application : scanner le QR code de l\'appareil.'],
    ['Faire une première mesure', 'Elle doit apparaître sur la plateforme dans la minute.'],
  ]
  return (
    <div className="space-y-5">
      <p className="flex items-center gap-2.5 px-4 py-3 rounded-carte bg-ok-pale border border-ok-trait text-ok font-medium print:hidden"><Check size={17} strokeWidth={2.4} />Compte créé pour {nomComplet(p)}.</p>
      <Card className="print:border-0 print:shadow-none">
        <p className="hidden print:block px-5 pt-4 text-titre-carte font-semibold text-bleu">STOP-MNT, suivi des patients</p>
        <CardHeader title={`Votre compte STOP-MNT, ${nomComplet(p)}`} sous="À remettre au patient. Le mot de passe ne sera plus affiché après cette page." />
        <dl className="grid sm:grid-cols-2 gap-4 px-5 pb-5">
          <div className="rounded-champ bg-teinte border border-ligne px-4 py-3"><dt className="text-aide text-doux">Identifiant</dt><dd className="text-titre-carte font-semibold break-all">{p.email}</dd></div>
          <div className="rounded-champ bg-teinte border border-ligne px-4 py-3"><dt className="text-aide text-doux">Mot de passe provisoire</dt><dd className="text-titre-carte font-semibold tabular-nums tracking-wide">{p.password}</dd></div>
        </dl>
        <ol className="px-5 pb-5 space-y-3">
          {etapes.map(([t, d], i) => <li key={t} className="flex gap-3"><span className="w-6 h-6 flex-shrink-0 rounded-full bg-bleu-pale text-bleu text-legende font-semibold inline-flex items-center justify-center">{i + 1}</span>
            <span><b className="font-medium">{t}</b><span className="block text-aide text-doux">{d}</span></span></li>)}
        </ol>
        {p.telephone && <p className="px-5 pb-5 text-aide text-doux">Numéro enregistré pour vous joindre : {numero(p.telephone)}</p>}
        <div className="flex flex-wrap items-center gap-3 px-5 py-4 border-t border-ligne bg-teinte rounded-b-carte print:hidden">
          <Bouton onClick={() => window.print()}><Printer size={15} />Imprimer la fiche</Bouton>
          <Bouton variante="secondaire" onClick={copier}><Copy size={15} />{copie || 'Copier les identifiants'}</Bouton>
          {p.patient_id && <Bouton variante="discret" className="sm:ml-auto" onClick={() => navigate(`/patients/${p.patient_id}`)}>Ouvrir la fiche du patient</Bouton>}
        </div>
      </Card>
    </div>
  )
}

export default function NouveauPatient() {
  const [cree, setCree] = useState(null)
  return (
    <div className="space-y-5 max-w-[880px]">
      <div className="print:hidden"><Titre>Nouveau patient</Titre></div>
      <Etapes ici={cree ? 2 : 0} />
      {cree ? <Remise p={cree} /> : <Formulaire onCree={setCree} />}
    </div>
  )
}
