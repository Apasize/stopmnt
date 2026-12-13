#!/usr/bin/env python3
"""
Simulateur de pont patient pour la démonstration en direct de STOP-MNT.

Le pont est le boîtier (ou le téléphone) posé près du patient : il reçoit les
mesures des capteurs en Bluetooth et les relaie au serveur. Ce script joue ce
rôle depuis l'ordinateur, par les mêmes chemins que le vrai pont :
  - API REST en HTTPS (mesures ponctuelles : tension, glycémie), qui déclenche
    les alertes et les notifications au médecin ;
  - MQTT sur TLS avec certificat client (flux continu : fréquence cardiaque,
    SpO2), qui alimente InfluxDB et Grafana.

Usage :
  python3 pont_patient.py preparer        # crée le patient de démo et enrôle le pont (une fois)
  python3 pont_patient.py scenario        # déroule la démo pas à pas (Entrée pour avancer)
  python3 pont_patient.py normal          # une mesure de tension normale
  python3 pont_patient.py critique        # une mesure de tension critique (alerte)
  python3 pont_patient.py continu 30      # 30 s de flux continu par MQTT
  python3 pont_patient.py journee 10 0.2 6-8   # 10 mesures numérotées, 20 % de pertes, coupure de la 6e à la 8e
  python3 pont_patient.py recap           # récapitulatif quotidien : le pont renvoie ce qui manque

Par le smartphone de Bernadette, même requête que l'application :
  python3 pont_patient.py tel normal | critique | tension 165 98 88 | glycemie 2.3

Le pont est celui de Célestin, qui n'a pas de smartphone.

Par radio LoRaWAN (clé LA66 branchée, passerelle allumée, service stopmnt-lorawan en marche) :
  python3 pont_patient.py lora normal | critique | tension 165 98 88 | glycemie 2.3 | journee 5 0 3-4 | recap

Identifiants et certificats de démo : dossier .demo/ à côté du script (droits 600).
"""
import json, os, random, secrets, ssl, subprocess, sys, time, urllib.request, urllib.error
from datetime import datetime, timezone
from pathlib import Path

ICI = Path(__file__).resolve().parent
ETAT = ICI / ".demo"
CA = ICI.parent / "certs" / "ca" / "ca.crt"
HOTE = os.environ.get("STOPMNT_HOTE", "127.0.0.1")
API = f"https://{HOTE}/api/v1"
CTX = ssl.create_default_context(cafile=str(CA))   # même épinglage que l'application
CTX.verify_flags &= ~ssl.VERIFY_X509_STRICT        # la CA STOP-MNT n'a pas keyUsage (accepté par curl et Flutter)

V, R, J, B, G, N = "\033[32m", "\033[31m", "\033[33m", "\033[36m", "\033[1m", "\033[0m"


def api(methode, chemin, donnees=None, jeton=None):
    h = {"Content-Type": "application/json"}
    if jeton:
        h["Authorization"] = "Bearer " + jeton
    corps = json.dumps(donnees).encode() if donnees is not None else None
    req = urllib.request.Request(API + chemin, method=methode, headers=h, data=corps)
    try:
        with urllib.request.urlopen(req, context=CTX, timeout=20) as r:
            b = r.read()
            return r.status, (json.loads(b) if b else None)
    except urllib.error.HTTPError as e:
        b = e.read()
        try:
            return e.code, json.loads(b)
        except Exception:
            return e.code, b.decode(errors="ignore")


def lire_etat():
    f = ETAT / "identifiants.json"
    if not f.exists():
        sys.exit("Lancer d'abord : python3 pont_patient.py preparer")
    return json.loads(f.read_text())


def connexion(etat):
    c, r = api("POST", "/auth/login", {"email": etat["email"], "password": etat["mot_de_passe"]})
    if c != 200:
        sys.exit(f"Connexion refusée ({c}) : {r}")
    return r["access_token"]


def preparer():
    ETAT.mkdir(mode=0o700, exist_ok=True)
    f = ETAT / "identifiants.json"
    if f.exists():
        etat = json.loads(f.read_text())
        print(f"Patient de démo déjà créé : {etat['patient_id']}")
    else:
        etat = {"email": "demo.pont@stopmnt.bj", "mot_de_passe": "Demo-" + secrets.token_urlsafe(9) + "-a1"}
        c, r = api("POST", "/auth/register", {
            "email": etat["email"], "password": etat["mot_de_passe"],
            "nom": "HOUNKPATIN", "prenom": "Bernadette",
            "date_naissance": "1961-04-17", "departement": "atlantique",
            "telephone": "+22900000000"})
        if c != 201:
            sys.exit(f"Inscription refusée ({c}) : {r}")
        etat["patient_id"] = r["patient_id"]
        f.write_text(json.dumps(etat, indent=1)); f.chmod(0o600)
        print(f"{V}Patient de démo créé{N} : Bernadette HOUNKPATIN, {etat['patient_id']}")
    jeton = connexion(etat)
    if not (ETAT / "pont.crt").exists():
        c, r = api("POST", "/auth/device/enroll", {}, jeton)
        if c not in (200, 201):
            sys.exit(f"Enrôlement refusé ({c}) : {r}")
        (ETAT / "pont.crt").write_text(r["certificate_pem"])
        (ETAT / "pont.key").write_text(r["private_key_pem"])
        (ETAT / "pont.key").chmod(0o600)
        print(f"{V}Pont enrôlé{N} : certificat client délivré par l'autorité STOP-MNT")
    print(f"Identifiants (pour se connecter sur le téléphone) : {f}")


def envoyer_tension(sys_v, dia_v, fc):
    etat = lire_etat(); jeton = connexion(etat)
    m = {"capteur": "tensiometre", "timestamp_data": datetime.now(timezone.utc).isoformat(),
         "mesures": {"systolique": sys_v, "diastolique": dia_v, "frequence_cardiaque": fc}}
    m["alerte_locale"] = niveau_local(m["mesures"])
    t0 = time.time()
    c, r = api("POST", "/mesures", m, jeton)
    dt = (time.time() - t0) * 1000
    print(f"  {B}pont -> serveur{N}  tension {sys_v}/{dia_v} mmHg, pouls {fc}  "
          f"[HTTP {c}, {dt:.0f} ms]")
    alerte = (r or {}).get("alerte") if isinstance(r, dict) else None
    if alerte:
        print(f"  {R}{G}ALERTE {alerte.get('niveau','').upper()}{N} {alerte.get('message','')}"
              f" -> alerte visible par le médecin du département")
    elif c in (200, 201):
        print(f"  {V}mesure enregistrée, dans les seuils{N}")
    else:
        print(f"  {J}réponse : {r}{N}")
    return c, r


def envoyer_glycemie(v):
    etat = lire_etat(); jeton = connexion(etat)
    m = {"capteur": "glucometre", "timestamp_data": datetime.now(timezone.utc).isoformat(), "mesures": {"glycemie": v}}
    m["alerte_locale"] = niveau_local(m["mesures"])
    c, r = api("POST", "/mesures", m, jeton)
    print(f"  {B}pont -> serveur{N}  glycémie {v} g/L  [HTTP {c}]")
    alerte = (r or {}).get("alerte") if isinstance(r, dict) else None
    if alerte:
        print(f"  {R}{G}ALERTE {alerte.get('niveau','').upper()}{N} {alerte.get('message','')}")
    elif c in (200, 201):
        print(f"  {V}mesure enregistrée, dans les seuils{N}")
    else:
        print(f"  {J}réponse : {r}{N}")


def flux_continu(duree):
    etat = lire_etat(); pid = etat["patient_id"]
    sujet = f"stopmnt/atlantique/{pid}/continu/ppg"
    print(f"  {B}pont -> MQTT/TLS 1.3 (port 8883, certificat client){N} sujet {sujet}")
    fin = time.time() + duree; n = 0
    while time.time() < fin:
        fc = round(72 + 4 * random.uniform(-1, 1)); spo2 = random.choice([97, 98, 98, 99])
        p = subprocess.run(["mosquitto_pub", "-h", HOTE, "-p", "8883", "--cafile", str(CA),
                            "--cert", str(ETAT / "pont.crt"), "--key", str(ETAT / "pont.key"),
                            "-q", "1", "-t", sujet, "-m", json.dumps({"mesures": {"fc": fc, "spo2": spo2}})],
                           capture_output=True, text=True)
        n += 1
        etat_txt = f"{V}ok{N}" if p.returncode == 0 else f"{R}échec {p.stderr.strip()[:80]}{N}"
        print(f"    fc={fc} bpm  spo2={spo2} %  {etat_txt}")
        time.sleep(2)
    print(f"  {n} messages envoyés, visibles dans Grafana (port 3001) et InfluxDB")


# ── Journal local du pont et récapitulatif quotidien ────────────────
# Le pont numérote chaque mesure de routine et la garde 72 h (30 mesures au
# rythme de dix par jour). Une mesure peut se perdre en route sans que le pont
# le sache (radio non confirmée), ou ne pas partir du tout (coupure). Le
# récapitulatif du serveur, 6 octets, lui dit ce qui est réellement enregistré.
JOURNAL = ETAT / "journal.json"
PROFONDEUR = 30


def lire_journal():
    return json.loads(JOURNAL.read_text()) if JOURNAL.exists() else {"prochain_seq": 1, "mesures": []}


def ecrire_journal(j):
    j["mesures"] = j["mesures"][-PROFONDEUR:]
    JOURNAL.write_text(json.dumps(j, indent=1))


def mesure_routine(seq):
    if seq % 2:
        return "tensiometre", {"systolique": random.randint(118, 138), "diastolique": random.randint(74, 88),
                               "frequence_cardiaque": random.randint(64, 82)}
    return "glucometre", {"glycemie": round(random.uniform(0.85, 1.25), 2)}


def poster(jeton, e, differee=False):
    corps = {"capteur": e["capteur"], "timestamp_data": e["horodatage"], "mesures": e["mesures"],
             "mesure_id": e["mesure_id"], "seq": e["seq"], "deferred": differee}
    return api("POST", "/mesures", corps, jeton)


def journee(n, perte=0.0, coupure=None):
    """n mesures de routine ; perte : probabilité de perte radio ; coupure : (début, fin) en rang."""
    etat = lire_etat(); jeton = connexion(etat); j = lire_journal()
    print(f"  {B}pont : {n} mesures de routine numérotées{N} (perte radio {perte:.0%}"
          + (f", coupure du réseau pour les mesures {coupure[0]} à {coupure[1]}" if coupure else "") + ")")
    for k in range(1, n + 1):
        seq = j["prochain_seq"]; j["prochain_seq"] += 1
        capteur, mes = mesure_routine(seq)
        e = {"seq": seq, "mesure_id": f"{etat['patient_id']}-seq-{seq}", "capteur": capteur, "mesures": mes,
             "horodatage": datetime.now(timezone.utc).isoformat()}
        j["mesures"].append(e)
        txt = ", ".join(f"{a}={b}" for a, b in mes.items())
        if coupure and coupure[0] <= k <= coupure[1]:
            print(f"    n°{seq:<4} {capteur:<12} {txt:<52} {J}réseau coupé : gardée dans le journal{N}")
        elif random.random() < perte:
            print(f"    n°{seq:<4} {capteur:<12} {txt:<52} {R}perdue en route (le pont l'ignore){N}")
        else:
            c, _ = poster(jeton, e)
            print(f"    n°{seq:<4} {capteur:<12} {txt:<52} {V}enregistrée (HTTP {c}){N}")
        time.sleep(0.15)
    ecrire_journal(j)


def recap():
    etat = lire_etat(); jeton = connexion(etat); j = lire_journal()
    c, r = api("GET", "/mesures/recapitulatif", None, jeton)
    if c != 200 or not r.get("octets_hex"):
        print(f"  {J}pas de récapitulatif : {r}{N}"); return
    octets = bytes.fromhex(r["octets_hex"])
    dernier, masque = int.from_bytes(octets[:2], "big"), int.from_bytes(octets[2:], "big")
    print(f"  {B}serveur -> pont : récapitulatif de {len(octets)} octets{N}  {octets.hex(' ')}")
    print(f"    dernier numéro enregistré : {dernier}")
    print(f"    masque des 32 précédents  : {format(masque, '032b')}  (bit à 1 = enregistrée)")
    prouvees = {dernier} | {dernier - 1 - i for i in range(32) if masque >> i & 1}
    a_renvoyer = [e for e in j["mesures"] if e["seq"] not in prouvees]
    if not a_renvoyer:
        print(f"  {V}toutes les mesures du journal sont prouvées au centre{N}"); return
    print(f"  {J}le pont compare à son journal : {len(a_renvoyer)} mesure(s) à renvoyer : "
          f"{', '.join(str(e['seq']) for e in a_renvoyer)}{N}")
    for e in a_renvoyer:
        c, rr = poster(jeton, e, differee=True)
        doublon = isinstance(rr, dict) and rr.get("doublon")
        print(f"    renvoi n°{e['seq']:<4} HTTP {c}" + (" (déjà présente, pas de doublon)" if doublon else " enregistrée"))
    c, r = api("GET", "/mesures/recapitulatif", None, jeton)
    print(f"  {V}nouveau récapitulatif : {r['octets_hex']}, manquants : {r['manquants'] or 'aucun'}{N}")


# ── La même chose, par radio LoRaWAN ────────────────────────────────
# Le pont ne parle plus au serveur : il n'a que sa radio. Chaque mesure tient dans 8 octets.
# Il compare lui-même aux seuils : une alerte part en trame confirmée, la routine sans confirmation
# (mémoire, chapitre 4). Le récapitulatif redescend dans la fenêtre d'écoute qui suit un envoi.
def radio():
    sys.path[:0] = [str(ICI), str(ICI.parent / "fastapi" / "services")]
    import pont_radio
    try:
        rad = pont_radio.Radio()
    except (pont_radio.Absente, OSError) as e:
        sys.exit(f"Radio indisponible : {e}")
    if not rad.inscrite():
        print(f"  {B}inscription sur le réseau LoRaWAN{N}", flush=True)
        if not rad.rejoindre():
            sys.exit("Inscription refusée : passerelle éteinte ou hors de portée")
    return rad


def nouvelle_entree(etat, j, capteur, mes):
    seq = j["prochain_seq"]; j["prochain_seq"] += 1
    e = {"seq": seq, "mesure_id": f"{etat['patient_id']}-seq-{seq}", "capteur": capteur, "mesures": mes,
         "horodatage": datetime.now(timezone.utc).isoformat()}
    j["mesures"].append(e)
    return e


def niveau_local(mes):
    """Premier tri dans le pont, aux seuils par défaut, par LoRaWAN comme par la 4G. Le serveur applique ensuite ceux du patient."""
    s, d, g = mes.get("systolique", 0), mes.get("diastolique", 0), mes.get("glycemie")
    if s >= 180 or d >= 110 or (g is not None and (g <= .7 or g >= 2)):
        return "critique"
    return "alerte" if s >= 160 or d >= 100 or (g is not None and (g <= .8 or g >= 1.8)) else None


def alerte_locale(mes):
    return niveau_local(mes) is not None


def lora_poster(rad, e, differee=False):
    import lorawan_codec as codec
    age = 0
    if differee:
        age = max(1, round((datetime.now(timezone.utc) - datetime.fromisoformat(e["horodatage"])).total_seconds() / 60))
    conf = alerte_locale(e["mesures"]); o = codec.coder(e["seq"], e["mesures"], age)
    for _ in range(3 if conf else 1):          # une alerte sans accusé est renvoyée
        r = rad.envoyer(codec.PORT_MESURE, o, conf)
        if r["accuse"] or not conf:
            break
    return o, conf, r


def lora_mesure(capteur, mes):
    etat = lire_etat(); rad = radio(); j = lire_journal(); e = nouvelle_entree(etat, j, capteur, mes); ecrire_journal(j)
    txt = f"tension {mes['systolique']}/{mes['diastolique']} mmHg" if "systolique" in mes else f"glycémie {mes['glycemie']} g/L"
    o, conf, r = lora_poster(rad, e); rad.fermer()
    print(f"  {B}pont -> passerelle LoRaWAN{N}  {txt}, mesure n°{e['seq']}")
    print(f"    {len(o)} octets : {o.hex(' ')}")
    if not r["emis"]:
        print(f"  {J}émission impossible : la mesure reste dans le journal du pont{N}"); return 1
    if conf:
        print(f"  {V}alerte confirmée : accusé reçu par radio{N}" if r["accuse"] else f"  {R}aucun accusé : le pont prévient sur place et garde la mesure{N}")
    else:
        print("  mesure de routine, envoyée sans confirmation : le récapitulatif du soir dira si elle est arrivée")


def lora_journee(n, coupure=None):
    etat = lire_etat(); rad = radio(); j = lire_journal()
    print(f"  {B}pont LoRaWAN : {n} mesures de routine{N}" + (f", passerelle hors d'atteinte pour les mesures {coupure[0]} à {coupure[1]}" if coupure else ""))
    for k in range(1, n + 1):
        e = nouvelle_entree(etat, j, *mesure_routine(j["prochain_seq"])); ecrire_journal(j)
        txt = ", ".join(f"{a}={b}" for a, b in e["mesures"].items())
        if coupure and coupure[0] <= k <= coupure[1]:
            print(f"    n°{e['seq']:<4} {txt:<52} {J}perdue : le pont la garde{N}", flush=True)
        else:
            _, _, r = lora_poster(rad, e)
            print(f"    n°{e['seq']:<4} {txt:<52} {V + 'émise' if r['emis'] else J + 'non émise, gardée'}{N}", flush=True)
    rad.fermer()


def lora_demander_recap(rad):
    import lorawan_codec as codec
    for _ in range(3):
        r = rad.envoyer(codec.PORT_RECAP_DEMANDE, b"\x01")            # « où en est-on ? »
        for _ in range(3):
            if r["descente"] and r["descente"][0] == codec.PORT_RECAP:
                return r["descente"][1]
            time.sleep(.5); r = rad.envoyer(codec.PORT_RECAP_DEMANDE, b"\x00")   # ouvre une fenêtre d'écoute
    return None


def lora_recap():
    etat = lire_etat(); rad = radio(); j = lire_journal(); o = lora_demander_recap(rad)
    if not o:
        print(f"  {J}pas de récapitulatif reçu par radio{N}"); return 1
    dernier, masque = int.from_bytes(o[:2], "big"), int.from_bytes(o[2:], "big")
    print(f"  {B}passerelle -> pont : récapitulatif de {len(o)} octets, reçu par radio{N}  {o.hex(' ')}")
    print(f"    dernier numéro enregistré : {dernier}")
    prouvees = {dernier} | {dernier - 1 - i for i in range(32) if masque >> i & 1}
    a_renvoyer = [e for e in j["mesures"] if e["seq"] not in prouvees]
    if not a_renvoyer:
        print(f"  {V}rien ne manque : le pont peut vider son journal{N}"); rad.fermer(); return 0
    print(f"  {J}il manque {len(a_renvoyer)} mesure(s) : {', '.join(str(e['seq']) for e in a_renvoyer)}{N}", flush=True)
    for e in a_renvoyer:
        _, _, r = lora_poster(rad, e, differee=True)
        print(f"    renvoi n°{e['seq']:<4} {'émis' if r['emis'] else 'non émis'}", flush=True)
    o = lora_demander_recap(rad); rad.fermer()
    if o:
        d, m = int.from_bytes(o[:2], "big"), int.from_bytes(o[2:], "big"); ok = {d} | {d - 1 - i for i in range(32) if m >> i & 1}
        reste = [e["seq"] for e in j["mesures"] if e["seq"] not in ok]
        print(f"  {V}nouveau récapitulatif : {o.hex(' ')}, manquants : {reste or 'aucun'}{N}")


def pause(texte):
    input(f"\n{G}{texte}{N}  [Entrée]")


def scenario():
    etat = lire_etat()
    print(f"{G}Démonstration STOP-MNT : pont de Célestin AGOSSA ({etat['patient_id']}), Atlantique{N}")
    pause("1. Mesure de routine : tension normale")
    envoyer_tension(128, 82, 74)
    pause("2. Flux continu du bracelet (20 s) par MQTT chiffré")
    flux_continu(20)
    pause("3. Événement : tension critique")
    envoyer_tension(192, 121, 96)
    pause("4. Une journée de routine avec des pertes radio et une coupure du réseau")
    journee(10, perte=0.2, coupure=(6, 8))
    pause("5. Récapitulatif quotidien : le serveur dit au pont ce qu'il a reçu, le pont renvoie le reste")
    recap()
    print(f"\n{V}Fin du scénario.{N}")


# ── Le smartphone de la patiente équipée ─────────────────────────────
def tel(capteur, mes):
    """La requête de l'application : identifiant unique, pas de numéro. Le serveur prévient le vrai téléphone."""
    etat = json.loads((ETAT / "smartphone.json").read_text()); jeton = connexion(etat)
    c, r = api("POST", "/mesures", {"capteur": capteur, "timestamp_data": datetime.now(timezone.utc).isoformat(), "mesures": mes,
                                    "mesure_id": secrets.token_hex(16)}, jeton)
    al = (r or {}).get("alerte") if isinstance(r, dict) else None
    print(f"  {B}smartphone -> serveur{N}  {', '.join(f'{k} {v}' for k, v in mes.items())}  [HTTP {c}]")
    print(f"  {R}{G}ALERTE {al['niveau'].upper()}{N} {al['message']}" if al else f"  {V}mesure enregistrée, dans les seuils{N}" if c == 201 else f"  {J}réponse : {r}{N}")


if __name__ == "__main__":
    a = sys.argv[1:] or ["scenario"]
    if a[0] == "tel":
        b = a[1:]; T = lambda s, d, f: tel("tensiometre", {"systolique": int(s), "diastolique": int(d), "frequence_cardiaque": int(f)})
        sys.exit({"normal": lambda: T(128, 82, 74), "critique": lambda: T(192, 121, 96), "tension": lambda: T(*b[1:4]),
                  "glycemie": lambda: tel("glucometre", {"glycemie": float(b[1])})}[b[0]]())
    if a[0] == "lora":
        b = a[1:]
        sys.exit({"normal": lambda: lora_mesure("tensiometre", {"systolique": 128, "diastolique": 82, "frequence_cardiaque": 74}),
                  "critique": lambda: lora_mesure("tensiometre", {"systolique": 192, "diastolique": 121, "frequence_cardiaque": 96}),
                  "tension": lambda: lora_mesure("tensiometre", {"systolique": int(b[1]), "diastolique": int(b[2]), "frequence_cardiaque": int(b[3])}),
                  "glycemie": lambda: lora_mesure("glucometre", {"glycemie": float(b[1])}),
                  "journee": lambda: lora_journee(int(b[1]), tuple(map(int, b[3].split("-"))) if len(b) > 3 else None),
                  "recap": lora_recap}[b[0]]())
    if a[0] == "preparer":
        preparer()
    elif a[0] == "scenario":
        scenario()
    elif a[0] == "normal":
        envoyer_tension(128, 82, 74)
    elif a[0] == "critique":
        envoyer_tension(192, 121, 96)
    elif a[0] == "tension":
        envoyer_tension(int(a[1]), int(a[2]), int(a[3]) if len(a) > 3 else 75)
    elif a[0] == "glycemie":
        envoyer_glycemie(float(a[1]))
    elif a[0] == "journee":
        journee(int(a[1]) if len(a) > 1 else 10, perte=float(a[2]) if len(a) > 2 else 0.2,
                coupure=tuple(map(int, a[3].split("-"))) if len(a) > 3 else None)
    elif a[0] == "recap":
        recap()
    elif a[0] == "continu":
        flux_continu(int(a[1]) if len(a) > 1 else 30)
    else:
        print(__doc__)
