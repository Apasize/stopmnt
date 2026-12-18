"""
routers/admin.py
Endpoints d'administration — accès admin uniquement.
"""

from fastapi import APIRouter, Depends, HTTPException, status
import asyncpg
import json
from typing import Literal

from config import settings
from database import get_db, get_redis
from models.patient import PatientRegister
from models.seuils import SeuilsPatient
from models.utilisateur import UtilisateurCreate
from services.alerte_service import notifier, seuils_du_patient
from services.auth_service import hacher_password, generer_patient_id
from middleware.security import verifier_role, verifier_perimetre_patient

router = APIRouter()


@router.post("/users", status_code=status.HTTP_201_CREATED)
async def creer_utilisateur(
    data : UtilisateurCreate,
    user : dict = Depends(verifier_role("admin")),
    db   : asyncpg.Connection = Depends(get_db)
):
    """
    Crée un compte médecin ou admin.
    Seul un admin peut créer des comptes professionnels.
    """
    existant = await db.fetchrow(
        "SELECT id FROM utilisateurs WHERE email = $1", data.email
    )
    if existant:
        raise HTTPException(status_code=409, detail="Email déjà utilisé")

    if data.role not in ["medecin", "admin", "epidemio"]:
        raise HTTPException(status_code=400, detail="Rôle invalide")

    user_id = await db.fetchval(
        """INSERT INTO utilisateurs
           (email, password_hash, nom, prenom, role, departement)
           VALUES ($1,$2,$3,$4,$5,$6)
           RETURNING id""",
        data.email, hacher_password(data.password),
        data.nom, data.prenom, data.role, data.departement
    )

    return {
        "message" : "Utilisateur créé",
        "user_id" : user_id,
        "email"   : data.email,
        "role"    : data.role,
    }


@router.get("/patients")
async def lister_patients(
    departement : str  = None,
    limite      : int  = 50,
    user        : dict = Depends(verifier_role("admin", "medecin")),
    db          : asyncpg.Connection = Depends(get_db)
):
    """
    Liste les patients — filtrables par département.
    Un médecin ne reçoit que les patients de son département ; l'admin voit tout.
    """
    if user["role"] != "admin":
        sien = user.get("departement")
        if not sien or (departement and departement != sien):
            raise HTTPException(status_code=403, detail="Patients hors de votre département")
        departement = sien
    if departement:
        rows = await db.fetch(
            """SELECT patient_id, email, nom, prenom, departement,
                      commune, date_inscription, actif
               FROM patients WHERE departement = $1
               ORDER BY date_inscription DESC LIMIT $2""",
            departement, min(limite, 500)
        )
    else:
        rows = await db.fetch(
            """SELECT patient_id, email, nom, prenom, departement,
                      commune, date_inscription, actif
               FROM patients
               ORDER BY date_inscription DESC LIMIT $1""",
            min(limite, 500)
        )

    return [dict(r) for r in rows]

@router.post("/patients", status_code=status.HTTP_201_CREATED)
async def inscrire_patient(
    data : PatientRegister,
    user : dict = Depends(verifier_role("admin", "medecin")),
    db   : asyncpg.Connection = Depends(get_db)
):
    """
    Inscription d'un patient par son soignant (parcours « Nouveau patient » de la plateforme).
    Le médecin n'inscrit que dans son département ; l'administrateur partout.
    Le mot de passe est provisoire : la plateforme le remet au patient une seule fois.
    """
    if user["role"] != "admin" and data.departement != user.get("departement"):
        raise HTTPException(status_code=403, detail="Patients hors de votre département")
    email = data.email.lower()
    if await db.fetchval("SELECT 1 FROM patients WHERE lower(email) = $1 UNION SELECT 1 FROM utilisateurs WHERE lower(email) = $1", email):
        raise HTTPException(status_code=409, detail="Email déjà utilisé")
    patient_id = generer_patient_id(data.departement)
    async with db.transaction():
        await db.execute(
            """INSERT INTO patients (patient_id, email, password_hash, nom, prenom, date_naissance, departement, telephone, commune)
               VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)""",
            patient_id, email, hacher_password(data.password), data.nom, data.prenom,
            data.date_naissance, data.departement, data.telephone, data.commune)
        await db.execute("INSERT INTO audit_logs (utilisateur_id, patient_id, action, details) VALUES ($1, $2, $3, $4)",
                         user["user_id"], patient_id, "patient_created", json.dumps({"par": user["role"]}))
    return {"message": "Patient inscrit", "patient_id": patient_id}


@router.get("/rapport/{departement}")
async def rapport_departement(
    departement : str,
    user        : dict = Depends(verifier_role("admin", "epidemio", "medecin")),
    db          : asyncpg.Connection = Depends(get_db)
):
    """Rapport épidémiologique agrégé par département."""
    stats = await db.fetchrow(
        """SELECT
           COUNT(DISTINCT patient_id)                              AS nb_patients,
           COUNT(*)                                               AS nb_mesures,
           SUM(CASE WHEN anomalie = TRUE  THEN 1 ELSE 0 END)     AS nb_anomalies,
           SUM(CASE WHEN deferred = TRUE  THEN 1 ELSE 0 END)     AS nb_deferred
           FROM mesures_discretes WHERE departement = $1""",
        departement
    )

    alertes = await db.fetch(
        """SELECT niveau, COUNT(*) AS n
           FROM alertes WHERE departement = $1
           GROUP BY niveau""",
        departement
    )

    return {
        "departement"       : departement,
        "nb_patients"       : stats["nb_patients"],
        "nb_mesures"        : stats["nb_mesures"],
        "nb_anomalies"      : stats["nb_anomalies"],
        "nb_deferred"       : stats["nb_deferred"],
        "alertes_par_niveau": {r["niveau"]: r["n"] for r in alertes},
    }


@router.get("/users")
async def lister_utilisateurs(
    user : dict = Depends(verifier_role("admin")),
    db   : asyncpg.Connection = Depends(get_db)
):
    """Comptes professionnels, sans leurs mots de passe."""
    return [dict(r) for r in await db.fetch(
        """SELECT id, email, nom, prenom, role, departement, actif, date_creation, derniere_connexion
           FROM utilisateurs ORDER BY role, nom""")]


@router.get("/devices")
async def lister_devices(
    user : dict = Depends(verifier_role("admin")),
    db   : asyncpg.Connection = Depends(get_db)
):
    """Tous les appareils des patients : ponts et téléphones à certificat, ponts LoRaWAN."""
    rows = await db.fetch(
        """SELECT d.device_id, 'certificat' AS genre, d.patient_id, p.prenom, p.nom, p.commune, d.cert_cn,
                  d.date_enrolement, d.date_expiration, d.actif,
                  GREATEST(d.dernier_acces, (SELECT max(timestamp_store) FROM mesures_discretes m WHERE m.patient_id = d.patient_id AND m.voie = 'internet')) AS dernier_acces, d.fcm_token IS NOT NULL AS telephone
           FROM device_registry d JOIN patients p USING (patient_id)
           UNION ALL
           SELECT l.dev_eui, 'lorawan', l.patient_id, p.prenom, p.nom, p.commune, NULL,
                  l.ajoute_le, NULL, l.actif,
                  (SELECT max(timestamp_store) FROM mesures_discretes m WHERE m.patient_id = l.patient_id AND m.voie = 'lorawan'), FALSE
           FROM ponts_lorawan l JOIN patients p USING (patient_id)
           ORDER BY nom, prenom""")
    return [dict(r) for r in rows]


@router.put("/devices/{genre}/{device_id}/actif")
async def changer_etat_device(
    genre     : Literal["certificat", "lorawan"],
    device_id : str,
    actif     : bool,
    user      : dict = Depends(verifier_role("admin")),
    db        : asyncpg.Connection = Depends(get_db)
):
    """Révoque un appareil volé ou perdu, ou le rétablit. Seul cet appareil est coupé."""
    table, cle = ("device_registry", "device_id") if genre == "certificat" else ("ponts_lorawan", "dev_eui")
    patient = await db.fetchval(f"UPDATE {table} SET actif = $1 WHERE {cle} = $2 RETURNING patient_id", actif, device_id)
    if not patient:
        raise HTTPException(status_code=404, detail="Appareil introuvable")
    await db.execute("INSERT INTO audit_logs (utilisateur_id, patient_id, action, details) VALUES ($1, $2, $3, $4)",
                     user["user_id"], patient, "device_restored" if actif else "device_revoked", json.dumps({"device_id": device_id, "genre": genre}))
    return {"device_id": device_id, "actif": actif}


@router.get("/patients/{patient_id}")
async def get_patient(
    patient_id : str,
    user       : dict = Depends(verifier_role("admin", "medecin")),
    db         : asyncpg.Connection = Depends(get_db)
):
    await verifier_perimetre_patient(db, user, patient_id)
    row = await db.fetchrow(
        """SELECT patient_id, email, nom, prenom, departement, telephone,
                  date_inscription, actif
           FROM patients WHERE patient_id = $1""",
        patient_id
    )
    if not row:
        from fastapi import HTTPException
        raise HTTPException(status_code=404, detail="Patient introuvable")
    return dict(row)


# ── Seuils d'un patient ───────────────────────────────
async def _seuils(db, patient_id):
    qui = await db.fetchrow(
        """SELECT h.seuils, h.regle_le, u.prenom, u.nom, u.role FROM seuils_historique h LEFT JOIN utilisateurs u ON u.id = h.regle_par
           WHERE h.patient_id = $1 ORDER BY h.regle_le DESC LIMIT 1""", patient_id)
    noms = ("systolique", "diastolique", "glycemie")
    s = await seuils_du_patient(db, patient_id)
    return {"seuils": {k: s[k] for k in noms}, "defaut": {k: settings.SEUILS_DEFAUT[k] for k in noms},
            "personnalises": any(s[k] != settings.SEUILS_DEFAUT[k] for k in noms),
            "le": qui["regle_le"].isoformat() if qui else None,
            "par": " ".join(x for x in ("Dr" if qui["role"] == "medecin" else None, qui["prenom"], qui["nom"]) if x) if qui else None}


@router.get("/patients/{patient_id}/seuils")
async def lire_seuils(
    patient_id : str,
    user       : dict = Depends(verifier_role("admin", "medecin")),
    db         : asyncpg.Connection = Depends(get_db)
):
    await verifier_perimetre_patient(db, user, patient_id)
    return await _seuils(db, patient_id)


@router.put("/patients/{patient_id}/seuils")
async def regler_seuils(
    patient_id : str,
    data       : SeuilsPatient,
    user       : dict = Depends(verifier_role("medecin")),
    db         : asyncpg.Connection = Depends(get_db),
    redis             = Depends(get_redis)
):
    """
    Le médecin règle les seuils de son patient. Le serveur les applique dès la mesure suivante ;
    le téléphone est prévenu par Firebase et relit ses seuils en HTTPS.
    """
    await verifier_perimetre_patient(db, user, patient_id)
    neufs = {k: v for k, v in data.model_dump().items() if v != settings.SEUILS_DEFAUT[k]}
    async with db.transaction():
        n = await db.execute("UPDATE patients SET seuils_custom = $1 WHERE patient_id = $2", json.dumps(neufs), patient_id)
        if n == "UPDATE 0":
            raise HTTPException(status_code=404, detail="Patient introuvable")
        await db.execute("INSERT INTO seuils_historique (patient_id, seuils, regle_par) VALUES ($1, $2, $3)",
                         patient_id, json.dumps(neufs), user["user_id"])
    await notifier(redis, {"type": "seuils", "id": "", "patient_id": patient_id, "niveau": "seuils", "message": ""})
    return await _seuils(db, patient_id)
