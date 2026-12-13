"""
routers/alertes.py
Gestion des alertes — consultation et acquittement.
"""

from fastapi import APIRouter, Depends, HTTPException
import asyncpg

from database import get_db, get_redis
from middleware.security import get_utilisateur_courant, verifier_role
from services.alerte_service import notifier

router = APIRouter()


@router.get("")
async def lister_alertes(
    acquittees : bool = False,
    limite     : int  = 50,
    user       : dict = Depends(verifier_role("medecin", "admin")),
    db         : asyncpg.Connection = Depends(get_db)
):
    """
    Liste les alertes — médecin et admin uniquement.
    Par défaut retourne les alertes non acquittées.
    Un médecin ne voit que les alertes de son département.
    """
    # Un médecin sans département rattaché ne voit rien, plutôt que tout.
    if user["role"] != "admin" and not user.get("departement"):
        raise HTTPException(status_code=403, detail="Aucun département rattaché à ce compte")
    rows = await db.fetch(
        """SELECT a.id, a.patient_id, p.prenom, p.nom, p.commune, p.telephone, a.departement, a.capteur,
                  a.niveau, a.message, a.regle, a.timestamp, a.acquittee, a.timestamp_acquittement,
                  u.prenom AS par_prenom, u.nom AS par_nom, u.role AS par_role
           FROM alertes a
           LEFT JOIN patients p USING (patient_id)
           LEFT JOIN utilisateurs u ON u.id = a.acquittee_par
           WHERE a.acquittee = $1 AND ($2::text IS NULL OR a.departement = $2)
           ORDER BY a.timestamp DESC
           LIMIT $3""",
        acquittees, None if user["role"] == "admin" else user["departement"], min(limite, 500)
    )

    return [
        {
            "id"          : r["id"],
            "patient_id"  : r["patient_id"],
            "prenom"      : r["prenom"],
            "nom"         : r["nom"],
            "commune"     : r["commune"],
            "telephone"   : r["telephone"],
            "departement" : r["departement"],
            "capteur"     : r["capteur"],
            "niveau"      : r["niveau"],
            "message"     : r["message"],
            "regle"       : r["regle"],
            "timestamp"   : r["timestamp"].isoformat(),
            "acquittee"   : r["acquittee"],
            "prise_en_charge": {
                "t"  : r["timestamp_acquittement"].isoformat(),
                "par": " ".join(x for x in ("Dr" if r["par_role"] == "medecin" else None, r["par_prenom"], r["par_nom"]) if x) or None,
            } if r["timestamp_acquittement"] else None,
        }
        for r in rows
    ]


@router.put("/{alerte_id}/acquitter")
async def acquitter_alerte(
    alerte_id : int,
    user      : dict = Depends(verifier_role("medecin", "admin")),
    db        : asyncpg.Connection = Depends(get_db),
    redis            = Depends(get_redis)
):
    """
    Prend une alerte en charge : le nom du soignant et l'heure sont enregistrés. Quand le
    patient n'a plus d'alerte en attente, son téléphone l'apprend, une seule fois.
    """
    alerte = await db.fetchrow(
        "SELECT id, acquittee, departement, patient_id FROM alertes WHERE id = $1",
        alerte_id
    )
    if not alerte:
        raise HTTPException(status_code=404, detail="Alerte introuvable")
    if user["role"] != "admin" and alerte["departement"] != user.get("departement"):
        raise HTTPException(status_code=403, detail="Alerte hors de votre département")
    if alerte["acquittee"]:
        return {"message": "Alerte déjà acquittée"}

    await db.execute(
        """UPDATE alertes
           SET acquittee = TRUE,
               acquittee_par = $1,
               timestamp_acquittement = NOW()
           WHERE id = $2""",
        user["user_id"], alerte_id
    )

    restantes = await db.fetchval(
        "SELECT count(*) FROM alertes WHERE patient_id = $1 AND NOT acquittee", alerte["patient_id"])
    if restantes == 0:
        await notifier(redis, {"type": "prise_en_charge", "id": alerte_id, "patient_id": alerte["patient_id"],
                               "niveau": "prise", "message": "Un médecin a vu votre alerte."})

    # Sans application connectée, aucun message ne part : la plateforme le dit au médecin
    joignable = await db.fetchval(
        """SELECT EXISTS (SELECT 1 FROM device_registry d WHERE d.patient_id = $1 AND d.actif AND d.fcm_token IS NOT NULL)""", alerte["patient_id"])
    return {"message": f"Alerte {alerte_id} acquittée", "patient_prevenu": restantes == 0 and joignable}


@router.get("/mes-alertes")
async def mes_alertes(
    user : dict = Depends(get_utilisateur_courant),
    db   : asyncpg.Connection = Depends(get_db)
):
    """
    Alertes du patient connecté — pour l'app mobile.
    """
    patient_id = user.get("patient_id")
    if not patient_id:
        raise HTTPException(status_code=400, detail="Pas un patient")

    rows = await db.fetch(
        """SELECT id, capteur, niveau, message, timestamp, acquittee, timestamp_acquittement
           FROM alertes
           WHERE patient_id = $1
           ORDER BY timestamp DESC
           LIMIT 500""",
        patient_id
    )

    return [
        {
            "id"      : r["id"],
            "capteur" : r["capteur"],
            "niveau"  : r["niveau"],
            "message" : r["message"],
            "timestamp": r["timestamp"].isoformat(),
            "acquittee": r["acquittee"],
            "vue_le"   : r["timestamp_acquittement"].isoformat() if r["timestamp_acquittement"] else None,
        }
        for r in rows
    ]
