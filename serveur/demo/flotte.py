#!/usr/bin/env python3
"""
Flotte de ponts patients simulés, répartis sur les huit communes de l'Atlantique
au prorata des patients estimés par l'optimisation du mémoire.

Chaque pont passe par les mêmes chemins que le vrai : inscription, enrôlement
(certificat client), mesures de routine numérotées en HTTPS, flux continu en
MQTT/TLS, récapitulatif quotidien. Il sert à montrer la plateforme en charge.

  python3 flotte.py preparer 16         # crée 16 patients et leurs ponts (une fois, ~6 min : limites de débit de l'API)
  python3 flotte.py lancer 300          # fait vivre la flotte 300 s
  python3 flotte.py lancer 300 --rapide # cadence accélérée pour la démonstration

Options de « lancer » : --alerte P (probabilité qu'une mesure soit critique, défaut 0,01),
--perte P (perte radio, défaut 0,1), --coupure N (N ponts coupés une minute puis récapitulatif, défaut 2).
"""
import os, json, random, ssl, subprocess, sys, threading, time, urllib.request, urllib.error, secrets
from datetime import datetime, timezone
from pathlib import Path

ICI = Path(__file__).resolve().parent
ETAT = ICI / ".demo"
FLOTTE = ETAT / "flotte.json"
CA = ICI.parent / "certs" / "ca" / "ca.crt"
CARTE = ICI.parent / "web" / "carte_reseau.json"
HOTE = os.environ.get("STOPMNT_HOTE", "127.0.0.1")
API = f"https://{HOTE}/api/v1"
CTX = ssl.create_default_context(cafile=str(CA))
CTX.verify_flags &= ~ssl.VERIFY_X509_STRICT   # la CA STOP-MNT n'a pas keyUsage
VERROU = threading.Lock()

PRENOMS = ["Codjo", "Afiavi", "Mahougnon", "Sèna", "Houéfa", "Yaovi", "Sènami", "Fifamè", "Romaric", "Edwige",
           "Prudence", "Gbèto", "Akossiwa", "Dossi", "Hervé", "Mariette", "Comlan", "Bienvenu", "Rachida", "Euloge"]
NOMS = ["ZINSOU", "ADJOVI", "DAHOUNDO", "KPADONOU", "AGOSSOU", "TOSSOU", "HOUNGBO", "SOSSA", "AKPOVI", "DOSSA",
        "ASSOGBA", "AVOCE", "KOUTON", "HOUNKPE", "GNANSOUNOU", "AHOYO", "SOGLO", "VODOUNON", "ALLADAYE", "DJOSSOU"]


def connecter(email, mdp):
    """Les ponts simulés partagent l'adresse de l'ordinateur : ils se connectent par l'accès local,
    pour ne pas épuiser la limite de connexions (10 par minute et par adresse) au détriment du médecin."""
    q = urllib.request.Request(os.environ.get("STOPMNT_API_LOCALE", "http://127.0.0.1:8000/api/v1") + "/auth/login", headers={"Content-Type": "application/json"},
                               data=json.dumps({"email": email, "password": mdp}).encode())
    try:
        with urllib.request.urlopen(q, timeout=20) as r:
            return r.status, json.load(r)
    except urllib.error.HTTPError as e:
        return e.code, None


def api(m, chemin, d=None, jeton=None):
    h = {"Content-Type": "application/json"}
    if jeton:
        h["Authorization"] = "Bearer " + jeton
    q = urllib.request.Request(API + chemin, method=m, headers=h, data=json.dumps(d).encode() if d is not None else None)
    try:
        with urllib.request.urlopen(q, context=CTX, timeout=20) as r:
            b = r.read()
            return r.status, (json.loads(b) if b else None)
    except urllib.error.HTTPError as e:
        b = e.read()
        try:
            return e.code, json.loads(b)
        except Exception:
            return e.code, b.decode(errors="ignore")
    except Exception as e:
        return 0, str(e)


def log(txt):
    with VERROU:
        print(f"{datetime.now():%H:%M:%S}  {txt}", flush=True)


def repartition(n):
    """Nombre de patients par commune, au prorata des patients estimés (méthode du plus fort reste)."""
    c = json.load(open(CARTE))["communes"]
    tot = sum(v["patients_attendus"] for v in c.values())
    q = {k: n * v["patients_attendus"] / tot for k, v in c.items()}
    r = {k: max(1, int(x)) for k, x in q.items()}
    while sum(r.values()) < n:
        k = max(q, key=lambda k: q[k] - r[k]); r[k] += 1
    while sum(r.values()) > n:
        k = max(r, key=lambda k: r[k] - q[k]); r[k] -= 1
    return r


def charger():
    return json.loads(FLOTTE.read_text()) if FLOTTE.exists() else {"ponts": []}


def sauver(f):
    ETAT.mkdir(mode=0o700, exist_ok=True)
    FLOTTE.write_text(json.dumps(f, indent=1)); FLOTTE.chmod(0o600)


def avec_reessai(fn, *a):
    """Respecte les limites de débit de l'API (HTTP 429/503) en attendant."""
    for essai in range(12):
        c, r = fn(*a)
        if c not in (429, 503):
            return c, r
        time.sleep(15)
    return c, r


def preparer(n):
    f = charger()
    deja = len(f["ponts"])
    rep = repartition(n)
    for p in f["ponts"]:
        rep[p["commune"]] = rep.get(p["commune"], 0) - 1
    a_creer = [c for c, k in rep.items() for _ in range(max(0, k))]
    log(f"{deja} ponts existants, {len(a_creer)} à créer : " + ", ".join(f"{c} {k}" for c, k in rep.items() if k > 0))
    rng = random.Random(len(f["ponts"]) + 7)
    for commune in a_creer:
        tag = secrets.token_hex(3)
        email, mdp = f"flotte.{tag}@stopmnt.bj", "Flotte-" + secrets.token_urlsafe(9) + "-a1"
        prenom, nom = rng.choice(PRENOMS), rng.choice(NOMS)
        c, r = avec_reessai(api, "POST", "/auth/register", {
            "email": email, "password": mdp, "nom": nom, "prenom": prenom,
            "date_naissance": f"19{rng.randint(45, 85)}-0{rng.randint(1, 9)}-1{rng.randint(0, 9)}",
            "departement": "atlantique", "commune": commune, "telephone": "+22900000000"})
        if c != 201:
            log(f"inscription refusée ({c}) : {r}"); continue
        pid = r["patient_id"]
        c, r = connecter(email, mdp)
        jeton = r["access_token"]
        c, r = avec_reessai(api, "POST", "/auth/device/enroll", {}, jeton)
        if c not in (200, 201):
            log(f"enrôlement refusé ({c}) : {r}"); continue
        (ETAT / f"pont_{pid}.crt").write_text(r["certificate_pem"])
        (ETAT / f"pont_{pid}.key").write_text(r["private_key_pem"]); (ETAT / f"pont_{pid}.key").chmod(0o600)
        f["ponts"].append({"patient_id": pid, "email": email, "mot_de_passe": mdp, "prenom": prenom, "nom": nom,
                           "commune": commune, "jeton": jeton, "jeton_t": time.time(), "prochain_seq": 1})
        sauver(f)
        log(f"pont prêt : {prenom} {nom} ({pid}), {commune}")
    log(f"flotte : {len(f['ponts'])} ponts")


def jeton_valide(p):
    if time.time() - p.get("jeton_t", 0) > 7 * 3600:
        c, r = connecter(p["email"], p["mot_de_passe"])
        if c == 200:
            p["jeton"], p["jeton_t"] = r["access_token"], time.time()
    return p["jeton"]


def mqtt(p, fc, spo2):
    sujet = f"stopmnt/atlantique/{p['patient_id']}/continu/ppg"
    r = subprocess.run(["mosquitto_pub", "-h", HOTE, "-p", "8883", "--cafile", str(CA),
                        "--cert", str(ETAT / f"pont_{p['patient_id']}.crt"), "--key", str(ETAT / f"pont_{p['patient_id']}.key"),
                        "-q", "1", "-t", sujet, "-m", json.dumps({"mesures": {"fc": fc, "spo2": spo2}})],
                       capture_output=True, text=True)
    return r.returncode == 0


def vivre(p, fin, opt, arret):
    rng = random.Random(p["patient_id"])
    journal, coupe_jusqua = [], 0
    periode_mesure = 20 if opt["rapide"] else 90
    periode_flux = 6 if opt["rapide"] else 30
    prochaine_mesure = time.time() + rng.uniform(0, periode_mesure)
    prochain_flux = time.time() + rng.uniform(0, periode_flux)
    if p.get("coupure"):
        debut = time.time() + rng.uniform(20, 60)
        p["coupure_fenetre"] = (debut, debut + 60)
    while time.time() < fin and not arret.is_set():
        t = time.time()
        fen = p.get("coupure_fenetre")
        coupe = bool(fen and fen[0] <= t <= fen[1])
        if fen and t > fen[1] and not p.get("recap_fait"):
            p["recap_fait"] = True
            log(f"{p['prenom']} {p['nom']} ({p['commune']}) : réseau rétabli, récapitulatif demandé")
            recap(p, journal)
        if t >= prochain_flux:
            prochain_flux = t + periode_flux * rng.uniform(.8, 1.2)
            if not coupe:
                mqtt(p, round(74 + 6 * rng.uniform(-1, 1)), rng.choice([96, 97, 98, 98, 99]))
        if t >= prochaine_mesure:
            prochaine_mesure = t + periode_mesure * rng.uniform(.8, 1.2)
            seq = p["prochain_seq"]; p["prochain_seq"] += 1
            critique = rng.random() < opt["alerte"]
            if seq % 2:
                capteur = "tensiometre"
                mes = ({"systolique": rng.randint(185, 200), "diastolique": rng.randint(112, 125), "frequence_cardiaque": rng.randint(90, 105)}
                       if critique else {"systolique": rng.randint(115, 142), "diastolique": rng.randint(72, 90), "frequence_cardiaque": rng.randint(62, 84)})
            else:
                capteur = "glucometre"
                mes = {"glycemie": round(rng.uniform(2.1, 2.6), 2) if critique else round(rng.uniform(0.85, 1.3), 2)}
            e = {"seq": seq, "mesure_id": f"{p['patient_id']}-seq-{seq}", "capteur": capteur, "mesures": mes,
                 "timestamp_data": datetime.now(timezone.utc).isoformat()}
            journal.append(e); journal[:] = journal[-30:]
            if coupe:
                log(f"{p['prenom']} {p['nom']} ({p['commune']}) : réseau coupé, mesure n°{seq} gardée")
            elif rng.random() < opt["perte"] and not critique:
                pass   # perdue en route, le pont l'ignore ; le récapitulatif la rattrapera
            else:
                c, r = api("POST", "/mesures", {**e, "deferred": False}, jeton_valide(p))
                if isinstance(r, dict) and r.get("alerte"):
                    log(f"ALERTE {r['alerte']['niveau']} : {p['prenom']} {p['nom']} ({p['commune']}) {r['alerte']['message']}")
                elif c not in (200, 201):
                    log(f"{p['patient_id']} : HTTP {c} {str(r)[:80]}")
        time.sleep(0.5)
    # Fin de séance : récapitulatif pour rattraper les pertes
    recap(p, journal)


def recap(p, journal):
    c, r = api("GET", "/mesures/recapitulatif", None, jeton_valide(p))
    if c != 200 or not isinstance(r, dict) or not r.get("octets_hex"):
        return
    o = bytes.fromhex(r["octets_hex"]); dernier, masque = int.from_bytes(o[:2], "big"), int.from_bytes(o[2:], "big")
    prouvees = {dernier} | {dernier - 1 - i for i in range(32) if masque >> i & 1}
    manque = [e for e in journal if e["seq"] not in prouvees]
    for e in manque:
        api("POST", "/mesures", {**e, "deferred": True}, jeton_valide(p))
    if manque:
        log(f"{p['prenom']} {p['nom']} ({p['commune']}) : récapitulatif {r['octets_hex']}, {len(manque)} mesure(s) renvoyée(s)")


def lancer(duree, opt):
    f = charger()
    if not f["ponts"]:
        sys.exit("Aucun pont : lancer d'abord « python3 flotte.py preparer 16 »")
    for p in f["ponts"]:
        p.pop("coupure", None); p.pop("recap_fait", None); p.pop("coupure_fenetre", None)
    for p in random.sample(f["ponts"], min(opt["coupure"], len(f["ponts"]))):
        p["coupure"] = True
    log(f"{len(f['ponts'])} ponts en marche pour {duree} s"
        f" ({'cadence accélérée' if opt['rapide'] else 'cadence normale'}, alerte {opt['alerte']:.0%}, perte {opt['perte']:.0%},"
        f" {opt['coupure']} coupure(s))")
    fin, arret = time.time() + duree, threading.Event()
    fils = [threading.Thread(target=vivre, args=(p, fin, opt, arret), daemon=True) for p in f["ponts"]]
    for t in fils:
        t.start()
    try:
        for t in fils:
            t.join()
    except KeyboardInterrupt:
        arret.set(); log("arrêt demandé, récapitulatifs de fin...")
        for t in fils:
            t.join(timeout=30)
    for p in f["ponts"]:
        p.pop("coupure", None); p.pop("recap_fait", None); p.pop("coupure_fenetre", None)
    sauver(f)
    log("flotte arrêtée")


if __name__ == "__main__":
    a = sys.argv[1:]
    if not a:
        print(__doc__); sys.exit()
    if a[0] == "preparer":
        preparer(int(a[1]) if len(a) > 1 else 16)
    elif a[0] == "lancer":
        opt = {"rapide": "--rapide" in a, "alerte": 0.01, "perte": 0.1, "coupure": 2}
        for k in ("alerte", "perte"):
            if f"--{k}" in a:
                opt[k] = float(a[a.index(f"--{k}") + 1])
        if "--coupure" in a:
            opt["coupure"] = int(a[a.index("--coupure") + 1])
        lancer(int(a[1]) if len(a) > 1 and a[1].isdigit() else 300, opt)
    else:
        print(__doc__)
