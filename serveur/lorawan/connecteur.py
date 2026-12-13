#!/usr/bin/env python3
"""
Connecteur LoRaWAN de STOP-MNT : de ChirpStack vers le serveur, et retour.

  clé radio du pont --LoRa--> passerelle --> ChirpStack --MQTT--> ce programme --> API

La passerelle du kit (Dragino LPS8v2) héberge ChirpStack : il vérifie l'intégrité et le compteur
anti-rejeu de chaque trame, la déchiffre, et renvoie les accusés. Ce programme ne fait que :
  - remettre chaque mesure au serveur, avec la qualité du signal ;
  - quand le pont demande son récapitulatif (port 3), le mettre en file de descente (port 10).

  python3 connecteur.py            # tourne en continu (service stopmnt-lorawan)
  python3 connecteur.py chercher   # affiche l'adresse de la passerelle
"""
import base64, json, socket, subprocess, sys, threading, time, urllib.request, urllib.error
from datetime import datetime
from pathlib import Path

ICI = Path(__file__).resolve().parent
API = "http://127.0.0.1:8000/api/v1/lorawan"
CONF = ICI / "passerelle.json"          # adresse MAC et dernière adresse IP connue (hors dépôt)
ETAT = ICI / "etat.json"                # lu par la télécommande et la vue en direct (hors dépôt)
RELEVE = ICI.parent / "data" / "mesures_radio" / "passerelle.csv"
CLE = next((l.split("=", 1)[1].strip() for l in (ICI.parent / ".env").read_text().splitlines() if l.startswith("LORAWAN_CLE=")), "")


def journal(*a):
    print(datetime.now().strftime("%H:%M:%S"), *a, flush=True)


def ouvert(ip, port=1883, t=1.5):
    try:
        socket.create_connection((ip, port), timeout=t).close(); return True
    except OSError:
        return False


def voisins():
    s = subprocess.run(["ip", "-4", "neigh"], capture_output=True, text=True).stdout
    return {m[m.index("lladdr") + 1].lower(): m[0] for m in (l.split() for l in s.splitlines()) if "lladdr" in m}


def chercher():
    """Son adresse IP change avec le réseau Wi-Fi : on la retrouve par son adresse MAC."""
    c = json.loads(CONF.read_text())
    if c.get("ip") and ouvert(c["ip"]):
        return c["ip"]
    if c["mac"] not in voisins():
        for l in subprocess.run(["ip", "-4", "-o", "addr"], capture_output=True, text=True).stdout.splitlines():
            m = l.split()
            if m[1].startswith(("wl", "en", "eth")) and m[3].endswith("/24"):   # réveille la table des voisins
                base = m[3].rsplit(".", 1)[0]; s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM); s.setblocking(False)
                for i in range(1, 255):
                    try:
                        s.sendto(b"", (f"{base}.{i}", 9))
                    except OSError:
                        pass
        time.sleep(3)
    ip = voisins().get(c["mac"])
    if ip and ouvert(ip):
        CONF.write_text(json.dumps({**c, "ip": ip})); return ip
    return None


def api(methode, chemin, d=None):
    q = urllib.request.Request(API + chemin, method=methode, data=json.dumps(d).encode() if d is not None else None,
                               headers={"Content-Type": "application/json", "X-Cle-Connecteur": CLE})
    try:
        with urllib.request.urlopen(q, timeout=10) as r:
            return r.status, json.load(r)
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode(errors="ignore")[:200]


def traiter(ip, sujet, e):
    dev, app = e["deviceInfo"]["devEui"], e["deviceInfo"]["applicationId"]
    octets = base64.b64decode(e.get("data") or "")
    radio = max(e.get("rxInfo") or [{}], key=lambda r: r.get("snr", -99))
    sf = ((e.get("txInfo") or {}).get("modulation") or {}).get("lora", {}).get("spreadingFactor")
    journal(f"trame {e.get('fCnt', 0)} de {dev}, port {e.get('fPort')}, {len(octets)} octets, "
            f"{radio.get('rssi')} dBm, SNR {radio.get('snr')} dB, SF{sf}")
    try:    # relevé radio de chaque trame, exploité par demo/mesure_radio.py
        neuf = not RELEVE.exists(); RELEVE.parent.mkdir(parents=True, exist_ok=True)
        with RELEVE.open("a") as f:
            f.write(("t,fcnt,port,rssi,snr,sf\n" if neuf else "") + f"{time.time():.1f},{e.get('fCnt', 0)},{e.get('fPort')},{radio.get('rssi')},{radio.get('snr')},{sf}\n")
    except OSError:
        pass
    if e.get("fPort") == 2:
        c, r = api("POST", "/mesures", {"dev_eui": dev, "octets_hex": octets.hex(), "fcnt": e.get("fCnt", 0), "confirmee": e.get("confirmed", False),
                                        "rssi": radio.get("rssi"), "snr": radio.get("snr"), "sf": sf})
        journal("  mesure", c, r if c != 201 else ("doublon" if r.get("doublon") else "enregistrée" + (", ALERTE " + r["alerte"]["niveau"] if r.get("alerte") else "")))
    elif e.get("fPort") == 3 and octets[:1] == b"\x01":
        c, r = api("GET", f"/recapitulatif/{dev}")
        if c == 200 and r.get("octets_hex"):
            d = {"devEui": dev, "confirmed": False, "fPort": 10, "data": base64.b64encode(bytes.fromhex(r["octets_hex"])).decode()}
            subprocess.run(["mosquitto_pub", "-h", ip, "-t", f"application/{app}/device/{dev}/command/down", "-m", json.dumps(d)], timeout=10)
            journal("  récapitulatif en descente :", r["octets_hex"], "manquants", r["manquants"])
        else:
            journal("  récapitulatif impossible", c, r)


def noter(**k):
    ETAT.write_text(json.dumps({"t": time.time(), **k}))


def tourner():
    if not CLE:
        sys.exit("LORAWAN_CLE absente de .env")
    absent = False
    while True:
        ip = chercher()
        if not ip:
            if not absent:
                journal("passerelle introuvable, nouvel essai toutes les 15 s"); absent = True
            noter(passerelle=False); time.sleep(15); continue
        absent = False
        journal("passerelle trouvée, écoute de ChirpStack"); noter(passerelle=True)
        p = subprocess.Popen(["mosquitto_sub", "-h", ip, "-k", "30", "-v", "-t", "application/+/device/+/event/up"],
                             stdout=subprocess.PIPE, stderr=subprocess.DEVNULL)
        # La surveillance est à part, pour ne jamais retarder une trame. Un Wi-Fi lent n'est pas une panne :
        # on ne coupe l'écoute qu'après cinq contrôles manqués de suite.
        def surveiller():
            manques = 0
            while p.poll() is None:
                if ouvert(ip, t=4):
                    manques = 0; noter(passerelle=True)
                else:
                    manques += 1
                    if manques >= 5:
                        noter(passerelle=False); p.kill()
                time.sleep(8)
        threading.Thread(target=surveiller, daemon=True).start()
        for l in p.stdout:
            sujet, _, corps = l.partition(b" ")
            try:
                traiter(ip, sujet.decode(), json.loads(corps))
            except Exception as x:
                journal("erreur :", type(x).__name__, x)
        p.kill(); journal("liaison avec la passerelle perdue"); noter(passerelle=False); time.sleep(3)


if __name__ == "__main__":
    print(chercher() or "introuvable") if sys.argv[1:] == ["chercher"] else tourner()
