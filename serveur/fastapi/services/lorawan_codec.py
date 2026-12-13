"""
services/lorawan_codec.py
Format binaire d'une mesure sur LoRaWAN : 8 octets, gros-boutiste.

  octets 0-1 : numéro de séquence du pont (16 bits)
  octet  2   : type (1 = tension, 2 = glycémie)
  octets 3-5 : tension  -> systolique, diastolique, pouls (1 octet chacun)
               glycémie -> centigrammes par litre (2 octets), puis 0
  octets 6-7 : âge de la mesure en minutes (0 = à l'instant ; plus = gardée dans le journal)
"""
from datetime import datetime, timedelta, timezone

PORT_MESURE, PORT_RECAP_DEMANDE, PORT_RECAP = 2, 3, 10
TENSION, GLYCEMIE = 1, 2


def coder(seq, mesures, age_min=0):
    if "systolique" in mesures:
        v = bytes([TENSION, mesures["systolique"], mesures["diastolique"], mesures.get("frequence_cardiaque") or 0])
    else:
        v = bytes([GLYCEMIE]) + round(mesures["glycemie"] * 100).to_bytes(2, "big") + b"\0"
    return seq.to_bytes(2, "big") + v + min(int(age_min), 65535).to_bytes(2, "big")


def decoder(octets, recu=None):
    if len(octets) != 8:
        raise ValueError(f"8 octets attendus, {len(octets)} reçus")
    seq, typ, age = int.from_bytes(octets[:2], "big"), octets[2], int.from_bytes(octets[6:], "big")
    if typ == TENSION:
        capteur, mesures = "tensiometre", {"systolique": octets[3], "diastolique": octets[4]}
        if octets[5]:
            mesures["frequence_cardiaque"] = octets[5]
    elif typ == GLYCEMIE:
        capteur, mesures = "glucometre", {"glycemie": int.from_bytes(octets[3:5], "big") / 100}
    else:
        raise ValueError(f"type de mesure inconnu : {typ}")
    recu = recu or datetime.now(timezone.utc)
    return {"capteur": capteur, "mesures": mesures, "seq": seq, "deferred": age > 0,
            "timestamp_data": recu - timedelta(minutes=age)}
