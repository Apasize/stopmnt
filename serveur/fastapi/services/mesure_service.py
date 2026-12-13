"""
services/mesure_service.py
Enregistrement d'une mesure et récapitulatif quotidien, quelle que soit la voie d'arrivée
(Internet depuis le téléphone ou le pont, LoRaWAN depuis la passerelle).
"""
import json

from services.alerte_service import notifier, verifier_seuils_et_alerter


async def enregistrer(db, redis, patient_id, departement, data, voie="internet", liaison=None):
    """Mesure d'abord, seuils ensuite, dans une même transaction. Un renvoi ne crée pas de doublon."""
    if data.mesure_id:
        existante = await db.fetchval(
            "SELECT id FROM mesures_discretes WHERE patient_id = $1 AND mesure_uuid = $2", patient_id, data.mesure_id)
        if existante:
            return {"id": existante, "message": "Mesure déjà enregistrée", "anomalie": False, "doublon": True}

    if data.alerte_locale:
        liaison = {**(liaison or {}), "alerte_locale": data.alerte_locale}

    # Jamais d'alerte sans sa mesure, ni de mesure critique sans alerte.
    async with db.transaction():
        mesure_id = await db.fetchval(
            """INSERT INTO mesures_discretes
               (patient_id, departement, capteur, timestamp_data,
                mesures, anomalie, deferred, mesure_uuid, seq, voie, liaison)
               VALUES ($1,$2,$3,$4,$5,FALSE,$6,$7,$8,$9,$10)
               RETURNING id""",
            patient_id, departement, data.capteur, data.timestamp_data, json.dumps(data.mesures),
            data.deferred, data.mesure_id, data.seq, voie, json.dumps(liaison) if liaison else None)
        alerte = await verifier_seuils_et_alerter(db, patient_id, departement, data.capteur, data.mesures)
        if alerte:
            await db.execute("UPDATE mesures_discretes SET anomalie = TRUE WHERE id = $1", mesure_id)
    # L'application compare aussi aux seuils et prévient le patient sur place, même sans réseau.
    # Le serveur ne double pas cette alerte, sauf s'il la juge plus grave.
    deja_montree = alerte and (alerte["niveau"] == data.alerte_locale or data.alerte_locale == "critique")
    if alerte and not deja_montree:
        await notifier(redis, alerte)

    reponse = {"id": mesure_id, "message": "Mesure enregistrée", "anomalie": alerte is not None}
    if alerte:
        reponse["alerte"] = {"niveau": alerte["niveau"], "message": alerte["message"]}
    return reponse


# ── Récapitulatif quotidien ─────────────────────────────────────────
# Mémoire, chapitre 2 : « le serveur transmet quotidiennement au pont un
# récapitulatif indiquant le dernier numéro de séquence reçu ainsi qu'un
# masque des 32 numéros précédents (environ 6 octets). Le pont peut alors
# retransmettre les mesures manquantes. »
# Format : 2 octets (dernier numéro, 16 bits) + 4 octets (masque), gros-boutiste.
# Bit i du masque = 1 si le numéro (dernier - 1 - i) a été enregistré.
# La preuve repose sur les mesures réellement enregistrées, pas sur l'accusé radio.
FENETRE = 32


async def recapituler(db, patient_id, voie="internet"):
    dernier = await db.fetchval(
        "SELECT max(seq) FROM mesures_discretes WHERE patient_id = $1 AND seq IS NOT NULL", patient_id)
    if dernier is None:
        return {"dernier_seq": None, "masque": 0, "octets_hex": None, "manquants": [],
                "message": "Aucune mesure numérotée reçue"}
    premier = await db.fetchval(
        "SELECT min(seq) FROM mesures_discretes WHERE patient_id = $1 AND seq IS NOT NULL", patient_id)
    recus = {r["seq"] for r in await db.fetch(
        "SELECT seq FROM mesures_discretes WHERE patient_id = $1 AND seq BETWEEN $2 AND $3",
        patient_id, dernier - FENETRE, dernier - 1)}

    masque, manquants = 0, []
    for i in range(FENETRE):
        s = dernier - 1 - i
        if s in recus:
            masque |= 1 << i
        elif s >= premier:
            manquants.append(s)
    octets = dernier.to_bytes(2, "big") + masque.to_bytes(4, "big")

    await db.execute(
        """INSERT INTO recapitulatifs (patient_id, dernier_seq, masque, octets_hex, manquants, voie)
           VALUES ($1, $2, $3, $4, $5, $6)""",
        patient_id, dernier, masque, octets.hex(), sorted(manquants), voie)
    return {"dernier_seq": dernier, "masque": masque, "masque_bits": format(masque, "032b"),
            "octets_hex": octets.hex(), "taille_octets": len(octets), "manquants": sorted(manquants)}
