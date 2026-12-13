"""
routers/supervision.py
Vue d'ensemble de la plateforme pour le soignant et l'administrateur :
état des services, débit des mesures, délai de bout en bout, dernier contact
de chaque pont patient.

Un médecin ne voit que son département ; l'administrateur voit tout.
"""
import asyncio
import json
import os
import time
from datetime import datetime, timezone

import asyncpg
from fastapi import APIRouter, Depends

from database import get_db, get_redis
from middleware.security import verifier_role
from services.alerte_service import evaluer, fusionner

router = APIRouter()

# Seuils d'état d'un pont, en minutes depuis le dernier contact.
# Le pont envoie au moins une mesure par jour (récapitulatif quotidien du mémoire).
ACTIF_MIN = 15
SILENCIEUX_MIN = 24 * 60


def _perimetre(user: dict):
    """Clause SQL et paramètre du périmètre : département du médecin, ou tout."""
    if user["role"] == "admin":
        return "TRUE", []
    return "p.departement = $1", [user.get("departement")]


def _influx_continu(departement):
    """Points continus reçus par MQTT sur la dernière heure, par tranche de 5 min."""
    from influxdb_client import InfluxDBClient
    filtre = f'|> filter(fn: (r) => r.departement == "{departement}")' if departement else ""
    q = f'''
from(bucket: "physiological_data")
  |> range(start: -60m)
  {filtre}
  |> filter(fn: (r) => r._field == "fc")
  |> group()
  |> aggregateWindow(every: 5m, fn: count, createEmpty: true)
'''
    t0 = time.perf_counter()
    with InfluxDBClient(url=os.getenv("INFLUXDB_URL", "http://influxdb:8086"),
                        token=os.getenv("INFLUXDB_TOKEN", ""),
                        org=os.getenv("INFLUXDB_ORG", "stopmnt"), timeout=5000) as c:
        ok = c.ping()
        serie = []
        for table in c.query_api().query(q):
            for r in table.records:
                serie.append({"t": r.get_time().isoformat(), "n": int(r.get_value() or 0)})
        # Derniers points du flux continu, un par message MQTT écrit (pour la vue synoptique)
        q2 = f'''
from(bucket: "physiological_data")
  |> range(start: -3m)
  {filtre}
  |> filter(fn: (r) => r._field == "fc")
  |> group()
  |> sort(columns: ["_time"], desc: true)
  |> limit(n: 20)
'''
        recents = []
        for table in c.query_api().query(q2):
            for r in table.records:
                recents.append({"t": r.get_time().isoformat(), "patient_id": r.values.get("patient_id")})
    return ok, round((time.perf_counter() - t0) * 1000, 1), serie, recents


async def _evenements(db, clause, params, limite=20):
    """
    Les derniers événements réellement enregistrés, dans l'ordre où ils ont eu lieu :
    mesure reçue, alerte créée, alerte prise en charge, récapitulatif envoyé au pont.
    """
    async def lire(requete):
        return await db.fetch(requete, *params)

    mesures = await lire(f"""
        SELECT m.id, m.timestamp_store, m.timestamp_data, m.capteur, m.mesures, m.deferred, m.anomalie, m.seq, m.voie, m.liaison,
               (m.voie = 'internet' AND m.mesure_uuid IS NOT NULL AND m.seq IS NULL) AS app,
               EXISTS (SELECT 1 FROM device_registry d WHERE d.patient_id = m.patient_id AND d.actif AND d.fcm_token IS NOT NULL) AS joignable,
               p.patient_id, p.prenom, p.nom, p.commune, p.seuils_custom
        FROM mesures_discretes m JOIN patients p USING (patient_id)
        WHERE {clause} ORDER BY m.id DESC LIMIT {limite}""")
    alertes = await lire(f"""
        SELECT a.id, a.timestamp, a.niveau, a.message, p.patient_id, p.prenom, p.nom, p.commune
        FROM alertes a JOIN patients p USING (patient_id)
        WHERE {clause} ORDER BY a.id DESC LIMIT 10""")
    prises = await lire(f"""
        SELECT a.id, a.timestamp_acquittement, a.niveau, a.message,
               EXISTS (SELECT 1 FROM device_registry d WHERE d.patient_id = a.patient_id AND d.actif AND d.fcm_token IS NOT NULL) AS joignable, p.patient_id, p.prenom, p.nom, p.commune
        FROM alertes a JOIN patients p USING (patient_id)
        WHERE {clause} AND a.acquittee AND a.timestamp_acquittement IS NOT NULL
        ORDER BY a.timestamp_acquittement DESC LIMIT 10""")
    recaps = await lire(f"""
        SELECT r.id, r.horodatage, r.octets_hex, r.dernier_seq, r.manquants, r.voie, p.patient_id, p.prenom, p.nom, p.commune
        FROM recapitulatifs r JOIN patients p USING (patient_id)
        WHERE {clause} ORDER BY r.id DESC LIMIT 10""")
    qui = lambda x: {"patient_id": x["patient_id"], "prenom": x["prenom"], "nom": x["nom"], "commune": x["commune"]}
    return {
        "derniers_messages": [{"id": m["id"], "t": m["timestamp_store"].isoformat(), "t_mesure": m["timestamp_data"].isoformat(),
                               "capteur": m["capteur"], "mesures": json.loads(m["mesures"]), "differe": m["deferred"],
                               "anomalie": m["anomalie"], "niveau": None, "compare": None, "seuil": None,
                               **(evaluer(m["capteur"], json.loads(m["mesures"]), fusionner(m["seuils_custom"])) or {}), "seq": m["seq"],
                               "voie": m["voie"], "app": m["app"], "joignable": m["joignable"], "liaison": json.loads(m["liaison"]) if m["liaison"] else None, **qui(m)} for m in mesures],
        "dernieres_alertes": [{"id": a["id"], "t": a["timestamp"].isoformat(), "niveau": a["niveau"],
                               "message": a["message"], **qui(a)} for a in alertes],
        "prises_en_charge": [{"id": a["id"], "t": a["timestamp_acquittement"].isoformat(), "niveau": a["niveau"], "joignable": a["joignable"],
                              "message": a["message"], **qui(a)} for a in prises],
        "derniers_recapitulatifs": [{"id": r["id"], "voie": r["voie"], "t": r["horodatage"].isoformat(), "octets_hex": r["octets_hex"],
                                     "dernier_seq": r["dernier_seq"], "manquants": list(r["manquants"] or []), **qui(r)} for r in recaps],
    }


@router.get("/evenements")
async def evenements(
    user: dict = Depends(verifier_role("medecin", "admin")),
    db: asyncpg.Connection = Depends(get_db),
):
    """Version légère de /etat, pour suivre les événements à la seconde."""
    clause, params = _perimetre(user)
    return await _evenements(db, clause, params)


@router.get("/etat")
async def etat(
    user: dict = Depends(verifier_role("medecin", "admin")),
    db: asyncpg.Connection = Depends(get_db),
):
    clause, params = _perimetre(user)
    services = {}

    # PostgreSQL
    t0 = time.perf_counter()
    await db.fetchval("SELECT 1")
    services["postgres"] = {"ok": True, "ms": round((time.perf_counter() - t0) * 1000, 1)}

    # Redis : file des alertes en attente de notification
    try:
        r = await get_redis()
        t0 = time.perf_counter()
        await r.ping()
        attente = await r.llen("queue:alertes")
        services["redis"] = {"ok": True, "ms": round((time.perf_counter() - t0) * 1000, 1),
                             "alertes_en_file": attente}
    except Exception as e:
        services["redis"] = {"ok": False, "erreur": str(e)[:120]}

    # InfluxDB et flux continu MQTT
    dep = None if user["role"] == "admin" else user.get("departement")
    try:
        ok, ms, serie, flux_recents = await asyncio.to_thread(_influx_continu, dep)
        services["influxdb"] = {"ok": bool(ok), "ms": ms}
    except Exception as e:
        services["influxdb"] = {"ok": False, "erreur": str(e)[:120]}
        serie, flux_recents = [], []
    recu_10min = sum(p["n"] for p in serie[-2:])
    services["mqtt"] = {"ok": services["influxdb"].get("ok", False),
                        "points_derniere_heure": sum(p["n"] for p in serie),
                        "points_10_min": recu_10min}

    compteurs = await db.fetchrow(f"""
        SELECT
          (SELECT count(*) FROM patients p WHERE {clause} AND p.actif) AS patients,
          (SELECT count(*) FROM mesures_discretes m JOIN patients p USING (patient_id)
             WHERE {clause} AND m.timestamp_store > now() - interval '24 hours') AS mesures_24h,
          (SELECT count(*) FROM alertes a JOIN patients p USING (patient_id)
             WHERE {clause} AND NOT a.acquittee) AS alertes_ouvertes,
          (SELECT count(*) FROM alertes a JOIN patients p USING (patient_id)
             WHERE {clause} AND NOT a.acquittee AND a.niveau = 'critique') AS critiques_ouvertes
    """, *params)

    # Débit des mesures ponctuelles, par heure, sur 24 h
    debit = await db.fetch(f"""
        SELECT g.h, count(m.id) AS n
        FROM generate_series(date_trunc('hour', now()) - interval '23 hours',
                             date_trunc('hour', now()), interval '1 hour') AS g(h)
        LEFT JOIN (mesures_discretes m JOIN patients p USING (patient_id))
          ON date_trunc('hour', m.timestamp_store) = g.h AND {clause}
        GROUP BY g.h ORDER BY g.h
    """, *params)

    # Délai entre la mesure au chevet et son enregistrement au serveur.
    # Les mesures différées (renvoyées après coupure) sont comptées à part.
    delai = await db.fetchrow(f"""
        SELECT
          percentile_cont(0.5)  WITHIN GROUP (ORDER BY d) AS p50,
          percentile_cont(0.95) WITHIN GROUP (ORDER BY d) AS p95,
          count(*) AS n,
          (SELECT count(*) FROM mesures_discretes m JOIN patients p USING (patient_id)
             WHERE {clause} AND m.deferred AND m.timestamp_store > now() - interval '24 hours') AS differees
        FROM (
          SELECT extract(epoch FROM (m.timestamp_store - m.timestamp_data)) AS d
          FROM mesures_discretes m JOIN patients p USING (patient_id)
          WHERE {clause} AND NOT m.deferred
            AND m.timestamp_store > now() - interval '24 hours'
            AND m.timestamp_store >= m.timestamp_data - interval '5 seconds'
        ) s
    """, *params)

    # Dernier contact de chaque pont : dernière mesure ou dernier accès du dispositif
    ponts = await db.fetch(f"""
        SELECT p.patient_id, p.nom, p.prenom, p.commune, p.departement, p.seuils_custom,
               GREATEST(
                 (SELECT max(m.timestamp_store) FROM mesures_discretes m WHERE m.patient_id = p.patient_id),
                 (SELECT max(d.dernier_acces) FROM device_registry d WHERE d.patient_id = p.patient_id AND d.actif)
               ) AS dernier_contact,
               (SELECT count(*) FROM device_registry d WHERE d.patient_id = p.patient_id AND d.actif) AS dispositifs,
               (SELECT max(r.horodatage) FROM recapitulatifs r WHERE r.patient_id = p.patient_id) AS dernier_recap,
               (SELECT coalesce(array_length(r.manquants, 1), 0) FROM recapitulatifs r WHERE r.patient_id = p.patient_id
                  ORDER BY r.horodatage DESC LIMIT 1) AS manquants_recap,
               (SELECT count(*) FROM mesures_discretes m WHERE m.patient_id = p.patient_id AND m.deferred
                  AND m.timestamp_store > now() - interval '24 hours') AS renvoyees_24h,
               (SELECT json_build_object('mesures', m.mesures, 't', m.timestamp_data) FROM mesures_discretes m
                  WHERE m.patient_id = p.patient_id AND m.mesures ? 'systolique' AND m.mesures ? 'diastolique'
                  ORDER BY m.timestamp_data DESC LIMIT 1) AS derniere_tension,
               (SELECT array_agg(s ORDER BY t) FROM (SELECT (m.mesures->>'systolique')::float AS s, m.timestamp_data AS t
                  FROM mesures_discretes m WHERE m.patient_id = p.patient_id AND m.mesures ? 'systolique'
                  ORDER BY m.timestamp_data DESC LIMIT 16) x) AS tendance,
               (SELECT json_build_object('mesures', m.mesures, 't', m.timestamp_data) FROM mesures_discretes m
                  WHERE m.patient_id = p.patient_id AND m.mesures ? 'glycemie'
                  ORDER BY m.timestamp_data DESC LIMIT 1) AS derniere_glycemie,
               (SELECT count(*) FROM alertes a WHERE a.patient_id = p.patient_id AND NOT a.acquittee) AS alertes_ouvertes,
               (SELECT count(*) FROM alertes a WHERE a.patient_id = p.patient_id AND NOT a.acquittee
                  AND a.niveau = 'critique') AS critiques_ouvertes
        FROM patients p
        WHERE {clause} AND p.actif
        ORDER BY dernier_contact DESC NULLS LAST
    """, *params)

    evts = await _evenements(db, clause, params)

    maintenant = datetime.now(timezone.utc)
    liste = []
    for p in ponts:
        d = dict(p)
        for k in ("derniere_tension", "derniere_glycemie"):
            d[k] = json.loads(d[k]) if isinstance(d[k], str) else d[k]
            if d[k]:
                f = evaluer("tensiometre" if k == "derniere_tension" else "glucometre", d[k]["mesures"], fusionner(p["seuils_custom"]))
                d[k]["niveau"] = f and f["niveau"]
        d["seuils_regles"] = d.pop("seuils_custom") not in (None, "{}", {})
        dc = d["dernier_contact"]
        if dc is None:
            d["etat"], d["minutes"] = "jamais", None
        else:
            mn = (maintenant - dc).total_seconds() / 60
            d["minutes"] = round(mn, 1)
            d["etat"] = "actif" if mn <= ACTIF_MIN else ("silencieux" if mn <= SILENCIEUX_MIN else "muet")
        liste.append(d)

    return {
        "horodatage": maintenant.isoformat(),
        "perimetre": "tous" if user["role"] == "admin" else user.get("departement"),
        "services": services,
        "compteurs": dict(compteurs),
        "debit_horaire": [{"h": r["h"].isoformat(), "n": r["n"]} for r in debit],
        "flux_continu": serie,
        "delai_s": {k: (round(float(delai[k]), 2) if delai[k] is not None else None) for k in ("p50", "p95")}
                   | {"n": delai["n"], "differees_24h": delai["differees"]},
        "seuils_minutes": {"actif": ACTIF_MIN, "silencieux": SILENCIEUX_MIN},
        "ponts": liste,
        **evts,
        "derniers_points_flux": [{"t": f["t"], "patient_id": f["patient_id"],
                                  "commune": next((p["commune"] for p in liste if p["patient_id"] == f["patient_id"]), None)}
                                 for f in flux_recents],
    }
