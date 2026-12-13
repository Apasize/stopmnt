import asyncpg
import logging
import redis.asyncio as aioredis
import json
from datetime import datetime, timezone
from config import settings

log = logging.getLogger(__name__)

def fusionner(custom):
    """Seuils par défaut, remplacés par ceux que le médecin a réglés pour ce patient."""
    seuils = dict(settings.SEUILS_DEFAUT)
    if isinstance(custom, str):
        try:
            custom = json.loads(custom)
        except ValueError:
            custom = None
    if isinstance(custom, dict):
        seuils.update(custom)
    return seuils


async def seuils_du_patient(db, patient_id):
    return fusionner(await db.fetchval("SELECT seuils_custom FROM patients WHERE patient_id = $1", patient_id))


def fr(x):
    return f"{x:g}".replace(".", ",")


def evaluer(capteur, mesures, seuils):
    """
    Compare une mesure aux seuils. Rend None si tout est normal, sinon le niveau, la valeur
    qui a déclenché, et le seuil franchi. Sert à l'enregistrement et à l'affichage.
    """
    def franchi(grandeur):
        x, s = mesures.get(grandeur), seuils.get(grandeur) or {}
        if not isinstance(x, (int, float)):
            return None
        for niveau in ("critique", "alerte"):
            haut, bas = s.get(f"{niveau}_haut"), s.get(f"{niveau}_bas")
            if haut is not None and x >= haut:
                return {"niveau": niveau, "compare": fr(x), "seuil": fr(haut)}
            if bas is not None and x <= bas:
                return {"niveau": niveau, "compare": fr(x), "seuil": fr(bas)}
        return None

    if capteur == "tensiometre":                       # l'une des deux valeurs suffit, la plus grave l'emporte
        l = [f for f in (franchi("systolique"), franchi("diastolique")) if f]
    elif capteur == "glucometre":
        l = [f for f in (franchi("glycemie"),) if f]
    else:
        l = []
    return next((f for f in l if f["niveau"] == "critique"), l[0] if l else None)


async def verifier_seuils_et_alerter(
    db, patient_id, departement, capteur, mesures
):
    f = evaluer(capteur, mesures, await seuils_du_patient(db, patient_id))
    if not f:
        return None
    niveau, regle = f["niveau"], f"{f['compare']}, seuil {f['seuil']}"
    if capteur == "tensiometre":
        message = f"{'HTA critique' if niveau == 'critique' else 'HTA'} : {mesures.get('systolique', 0):g}/{mesures.get('diastolique', 0):g} mmHg"
    else:
        message = f"{'Glycémie critique' if niveau == 'critique' else 'Glycémie anormale'} : {mesures['glycemie']:g} g/L"

    alerte_id = await db.fetchval(
        """INSERT INTO alertes
           (patient_id, departement, capteur, niveau, message, regle)
           VALUES ($1, $2, $3, $4, $5, $6)
           RETURNING id""",
        patient_id, departement, capteur, niveau, message, regle
    )

    alerte = {
        'id'          : alerte_id,
        'patient_id'  : patient_id,
        'departement' : departement,
        'capteur'     : capteur,
        'niveau'      : niveau,
        'message'     : message,
        'timestamp'   : datetime.now(timezone.utc).isoformat(),
    }

    return alerte


async def notifier(redis, alerte):
    """
    Met l'alerte en file pour la notification du téléphone. Si la file est en panne,
    l'alerte reste enregistrée et visible par le soignant : on ne perd que la notification.
    """
    try:
        await redis.lpush('queue:alertes', json.dumps(alerte))
    except Exception as e:
        log.error("Notification non mise en file pour l'alerte %s : %s", alerte['id'], e)
