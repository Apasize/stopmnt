"""
routers/lorawan.py
Arrivée des mesures par LoRaWAN. Le connecteur (lorawan/connecteur.py) lit les trames déjà
authentifiées et déchiffrées par le serveur réseau ChirpStack, et les remet ici avec sa clé.
"""
import hmac

import asyncpg
from fastapi import APIRouter, Depends, Header, HTTPException
from pydantic import BaseModel, Field, ValidationError
from typing import Optional

from config import settings
from database import get_db, get_redis
from models.mesure import MesureCreate
from services import lorawan_codec as codec
from services.mesure_service import enregistrer, recapituler

router = APIRouter()


async def verifier_connecteur(x_cle_connecteur: str = Header(default="")):
    if not settings.LORAWAN_CLE or not hmac.compare_digest(x_cle_connecteur, settings.LORAWAN_CLE):
        raise HTTPException(status_code=403, detail="Connecteur non autorisé")


class Trame(BaseModel):
    dev_eui    : str = Field(pattern=r"^[0-9a-f]{16}$")
    octets_hex : str = Field(pattern=r"^([0-9a-f]{2}){1,51}$")
    fcnt       : int = 0
    confirmee  : bool = False
    rssi       : Optional[float] = None
    snr        : Optional[float] = None
    sf         : Optional[int] = None


async def pont(db, dev_eui):
    """Le patient auquel ce pont appartient. Un pont inconnu ou révoqué est refusé."""
    r = await db.fetchrow(
        """SELECT p.patient_id, p.departement FROM ponts_lorawan l JOIN patients p USING (patient_id)
           WHERE l.dev_eui = $1 AND l.actif""", dev_eui)
    if not r:
        raise HTTPException(status_code=403, detail="Pont LoRaWAN inconnu ou révoqué")
    return r


@router.post("/mesures", status_code=201, dependencies=[Depends(verifier_connecteur)])
async def recevoir(t: Trame, db: asyncpg.Connection = Depends(get_db), redis=Depends(get_redis)):
    p = await pont(db, t.dev_eui)
    try:
        d = codec.decoder(bytes.fromhex(t.octets_hex))
        data = MesureCreate(**d, mesure_id=f"{p['patient_id']}-seq-{d['seq']}")
    except (ValueError, ValidationError) as e:
        raise HTTPException(status_code=422, detail=f"Trame refusée : {e}")
    return await enregistrer(db, redis, p["patient_id"], p["departement"], data, voie="lorawan",
                             liaison={"rssi": t.rssi, "snr": t.snr, "sf": t.sf, "fcnt": t.fcnt,
                                      "confirmee": t.confirmee, "octets": len(t.octets_hex) // 2})


@router.get("/recapitulatif/{dev_eui}", dependencies=[Depends(verifier_connecteur)])
async def recapitulatif(dev_eui: str, db: asyncpg.Connection = Depends(get_db)):
    p = await pont(db, dev_eui)
    return await recapituler(db, p["patient_id"], voie="lorawan")
