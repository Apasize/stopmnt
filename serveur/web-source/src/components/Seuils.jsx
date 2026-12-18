// src/components/Seuils.jsx : les seuils d'alerte d'un patient, réglés par son médecin
import { useState } from 'react'
import clsx from 'clsx'
import api from '../api/client'
import { useAuth } from '../contexts/AuthContext'
import { nombre, quand } from '../lib/metier'
import { Bouton, Card, CardHeader, Champ } from './ui'

const LIGNES = [
  ['systolique', 'Systolique', 'mmHg', 'alerte_haut', 'critique_haut', 'dès'],
  ['diastolique', 'Diastolique', 'mmHg', 'alerte_haut', 'critique_haut', 'dès'],
  ['glycemie', 'Glycémie haute', 'g/L', 'alerte_haut', 'critique_haut', 'dès'],
  ['glycemie', 'Glycémie basse', 'g/L', 'alerte_bas', 'critique_bas', 'sous'],
]
const lire = t => { const x = parseFloat(String(t).replace(',', '.')); return Number.isFinite(x) ? x : null }

export default function Seuils({ id, seuils, onChange }) {
  const { user } = useAuth(), [saisie, setSaisie] = useState(null), [envoi, setEnvoi] = useState(false), [erreur, setErreur] = useState('')
  if (!seuils) return null
  const ouvrir = s => setSaisie(Object.fromEntries(LIGNES.flatMap(([g, , , a, c]) => [a, c].map(k => [`${g}.${k}`, nombre(s[g][k], 2)]))))
  async function enregistrer(e) {
    e.preventDefault(); setErreur('')
    const corps = structuredClone(seuils.defaut)
    for (const [k, v] of Object.entries(saisie)) { const [g, c] = k.split('.'), x = lire(v); if (x === null) return setErreur('Une valeur manque'); corps[g][c] = x }
    for (const [g, nom, , a, c, sens] of LIGNES) if (sens === 'dès' ? corps[g][a] >= corps[g][c] : corps[g][a] <= corps[g][c]) return setErreur(`${nom} : « critique » doit être ${sens === 'dès' ? 'au-dessus' : 'au-dessous'} de « à surveiller »`)
    setEnvoi(true)
    try { onChange((await api.put(`/admin/patients/${id}/seuils`, corps)).data); setSaisie(null) } catch (x) { setErreur(x.response?.status === 422 ? 'Valeur hors des bornes admises' : 'Enregistrement impossible') }
    setEnvoi(false)
  }
  const change = (g, k) => seuils.seuils[g][k] !== seuils.defaut[g][k]
  const case_ = (g, k, nom) => saisie
    ? <Champ inputMode="decimal" aria-label={nom} value={saisie[`${g}.${k}`]} onChange={e => setSaisie({ ...saisie, [`${g}.${k}`]: e.target.value })} taille="sm" className="w-[76px]! px-2.5 text-right tabular-nums" />
    : <b className={clsx('tabular-nums', change(g, k) ? 'font-semibold text-bleu' : 'font-medium')}>{nombre(seuils.seuils[g][k], 2)}</b>
  return (
    <Card className="overflow-hidden"><form onSubmit={enregistrer}>
      <CardHeader title="Seuils d'alerte" sous={seuils.personnalises && seuils.par ? `${seuils.par}, ${quand(seuils.le)}` : 'Valeurs par défaut'}
        action={!saisie && user?.role === 'medecin' && <Bouton type="button" variante="discret" onClick={() => ouvrir(seuils.seuils)}>Modifier</Bouton>} />
      <table className="w-full"><thead><tr className="text-doux text-aide text-left"><th className="font-medium pl-5 py-1.5" /><th className="font-medium text-right py-1.5 pr-4">À surveiller</th><th className="font-medium text-right py-1.5 pr-5">Critique</th></tr></thead>
        <tbody>{LIGNES.map(([g, nom, u, a, c]) => <tr key={nom} className="border-t border-ligne"><td className="pl-5 py-2">{nom} <span className="text-doux text-aide">{u}</span></td><td className="text-right py-2 pr-4">{case_(g, a, `${nom}, à surveiller`)}</td><td className="text-right py-2 pr-5">{case_(g, c, `${nom}, critique`)}</td></tr>)}</tbody></table>
      {erreur && <p role="alert" className="px-5 pt-3 text-grave">{erreur}</p>}
      {saisie && <div className="flex items-center flex-wrap gap-x-3 gap-y-2 px-5 py-3.5 border-t border-ligne">
        <Bouton chargement={envoi}>Enregistrer</Bouton>
        <Bouton type="button" variante="secondaire" onClick={() => { setSaisie(null); setErreur('') }}>Annuler</Bouton>
        <Bouton type="button" variante="discret" className="ml-auto" onClick={() => ouvrir(seuils.defaut)}>Valeurs par défaut</Bouton></div>}
    </form></Card>
  )
}
