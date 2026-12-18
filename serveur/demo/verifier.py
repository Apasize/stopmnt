#!/usr/bin/env python3
"""
Tout est-il prêt pour la démonstration ?

  python3 verifier.py             # contrôle tout, ne change rien (environ 20 s)
  python3 verifier.py reparer     # contrôle, puis remet en ordre ce qui peut l'être sans risque
  python3 verifier.py complet     # contrôle, puis une vraie alerte : mesure, prise en charge, notification

« reparer » ne supprime rien : il démarre des services, rattrape l'historique et remet les seuils par défaut de Bernadette.
"""
import json, os, re, shutil, ssl, subprocess, sys, time, urllib.error, urllib.request
from datetime import datetime, timezone
from pathlib import Path

ICI = Path(__file__).resolve().parent; RACINE = ICI.parent; sys.path.insert(0, str(ICI)); os.chdir(RACINE)
PUBLIC, PLATEFORME = "votre-machine.ts.net", "https://127.0.0.1"
SERVICES = ["postgres", "redis", "influxdb", "mosquitto", "fastapi", "worker", "nginx", "grafana", "backup"]
UNITES = {"stopmnt-vitrine": "vue en direct", "stopmnt-console": "console", "stopmnt-panneau": "télécommande", "stopmnt-lorawan": "connecteur LoRaWAN", "stopmnt-publication": "publication"}
V, R, J, G, N = "\033[32m", "\033[31m", "\033[33m", "\033[1m", "\033[0m"
bilan = {"ok": 0, "attention": [], "panne": []}


def sh(c, t=40):
    try:
        r = subprocess.run(c, shell=True, capture_output=True, text=True, timeout=t); return r.returncode, (r.stdout + r.stderr).strip()
    except subprocess.TimeoutExpired:
        return 1, "délai dépassé"


def dire(etat, nom, detail="", aide=""):
    s = {"ok": f"{V}  bon     {N}", "attention": f"{J}  à voir  {N}", "panne": f"{R}  PANNE   {N}"}[etat]
    print(f"{s}{nom}{'  ' + detail if detail else ''}{chr(10) + '            ' + aide if aide and etat != 'ok' else ''}", flush=True)
    if etat == "ok":
        bilan["ok"] += 1
    else:
        bilan[etat].append(nom)
    return etat == "ok"


def page(u, entetes=None, verifier=False):
    c = ssl.create_default_context()
    if not verifier:
        c.check_hostname = False; c.verify_mode = ssl.CERT_NONE
    try:
        with urllib.request.urlopen(urllib.request.Request(u, headers=entetes or {}), context=c, timeout=10) as r:
            return r.status
    except urllib.error.HTTPError as e:
        return e.code
    except Exception:
        return 0


def sql(q):
    return subprocess.run(["docker", "exec", "-i", "stopmnt-postgres", "sh", "-c", "psql -U $POSTGRES_USER -d $POSTGRES_DB -At"], input=q, capture_output=True, text=True).stdout.strip()


def conteneurs():
    etats = dict(l.split("\t") for l in sh("docker ps -a --filter name=stopmnt- --format '{{.Names}}\t{{.Status}}'")[1].splitlines() if "\t" in l)
    return [s for s in SERVICES if not etats.get("stopmnt-" + s, "").startswith("Up") or "unhealthy" in etats.get("stopmnt-" + s, "")]


def reparer():
    print(f"\n{G}Remise en ordre{N}")
    if conteneurs():
        print("  démarrage des services du serveur"); sh("docker compose up -d", 180); time.sleep(12)
    for u in UNITES:
        if sh(f"systemctl --user is-active {u}")[0]:
            print("  démarrage :", UNITES[u]); sh(f"systemctl --user restart {u}", 420)
    if page(PLATEFORME + "/") != 200:
        print("  republication"); sh("systemctl --user restart stopmnt-publication", 420)
    j = sql("SELECT extract(epoch FROM now() - max(timestamp_store))/3600 FROM mesures_discretes")
    if j and float(j) > 10:
        print("  historique prolongé jusqu'à maintenant"); sh(f"{sys.executable} demo/peupler.py actualiser", 180)
    pid = json.loads((ICI / ".demo" / "smartphone.json").read_text())["patient_id"]
    if sql(f"SELECT coalesce(seuils_custom::text,'{{}}') FROM patients WHERE patient_id='{pid}'") not in ("{}", ""):
        print("  seuils de Bernadette remis par défaut"); sql(f"UPDATE patients SET seuils_custom='{{}}' WHERE patient_id='{pid}'; INSERT INTO seuils_historique(patient_id,seuils) VALUES ('{pid}','{{}}');")


def controler():
    import pont_patient as p
    print(f"{G}Ordinateur{N}")
    libre = shutil.disk_usage("/").free / 1e9; dire("ok" if libre > 5 else "attention" if libre > 2 else "panne", "Espace disque", f"{libre:.0f} Go libres", "vider Téléchargements ou les vidéos")
    sect = [f.read_text().strip() for f in Path("/sys/class/power_supply").glob("A*/online")]; dire("ok" if "1" in sect or not sect else "attention", "Alimentation", "sur secteur" if "1" in sect else "sur batterie", "brancher le chargeur")
    v = sh("gsettings get org.gnome.settings-daemon.plugins.power sleep-inactive-ac-type")[1]; dire("ok" if "nothing" in v else "attention", "Mise en veille", "désactivée sur secteur" if "nothing" in v else "active", "gsettings set org.gnome.settings-daemon.plugins.power sleep-inactive-ac-type nothing")
    net = sh("curl -s -m 6 -o /dev/null -w '%{http_code}' https://www.gstatic.com/generate_204")[1] == "204"; dire("ok" if net else "attention", "Internet", "" if net else "absent", "la démo marche sur l'ordinateur ; notifications du serveur et code QR indisponibles")
    ts = sh("tailscale status")[0] == 0; dire("ok" if ts else "panne", "Tailscale", "", "lancer : sudo systemctl restart tailscaled")

    print(f"\n{G}Serveur{N}")
    ko = conteneurs(); dire("ok" if not ko else "panne", "Neuf services", "en marche" if not ko else "arrêtés : " + ", ".join(ko), "python3 demo/verifier.py reparer")
    for u, n in UNITES.items():
        a = sh(f"systemctl --user is-active {u}")[0] == 0; dire("ok" if a else "panne", n[0].upper() + n[1:], "", "python3 demo/verifier.py reparer")
    dire("ok" if page(PLATEFORME + "/") == 200 else "panne", "Plateforme du médecin", PLATEFORME, "python3 demo/verifier.py reparer")
    dire("ok" if page("http://127.0.0.1:8096/") == 200 else "panne", "Télécommande", "http://127.0.0.1:8096")
    dire("ok" if page(f"https://{PUBLIC}/", verifier=True) == 200 else "attention", "Vue en direct, adresse publique", f"https://{PUBLIC}", "secours sur l'ordinateur : http://127.0.0.1:8097")
    dire("ok" if page(f"https://{PUBLIC}/console/", verifier=True) == 200 else "attention", "Console, adresse publique")
    s = page(f"https://{PUBLIC}/api/v1/auth/me", {"Host": "127.0.0.1"}); dire("ok" if s in (421, 404, 0) else "panne", "Plateforme fermée au public", "" if s in (421, 404, 0) else f"réponse {s}", "prévenir avant de publier l'adresse")
    b = sorted((RACINE / "data" / "backups").glob("postgres_*.dump")); h = (time.time() - b[-1].stat().st_mtime) / 3600 if b else 99; dire("ok" if h < 3 else "attention", "Sauvegarde", f"il y a {h * 60:.0f} min" if h < 3 else f"il y a {h:.0f} h")
    for nom, f in (("plateforme", "nginx/certs/nginx.crt"), ("adresse publique", "nginx/certs_publics/stopmnt-demo.crt")):
        c, fin = sh(f"openssl x509 -enddate -noout -in {f}"); jours = (datetime.strptime(fin.split("=")[1].replace(" GMT", ""), "%b %d %H:%M:%S %Y") - datetime.now(timezone.utc).replace(tzinfo=None)).days if c == 0 else 0
        dire("ok" if jours > 7 else "panne", f"Certificat, {nom}", f"encore {jours} jours")

    print(f"\n{G}Comptes et données{N}")
    e = json.loads((ICI / ".demo" / "identifiants.json").read_text()); t = json.loads((ICI / ".demo" / "smartphone.json").read_text()); jeton = None
    try:
        c, r = p.api("POST", "/auth/login", {"email": e["medecin"]["email"], "password": e["medecin"]["mot_de_passe"]}); jeton = r["access_token"] if c == 200 else None; dire("ok" if jeton else "panne", "Connexion du médecin", e["medecin"]["email"])
        for n, x in (("de Bernadette, smartphone", t), ("de Célestin, pont", e)):
            dire("ok" if p.api("POST", "/auth/login", {"email": x["email"], "password": x["mot_de_passe"]})[0] == 200 else "panne", "Connexion " + n)
    except Exception as x:
        dire("panne", "Connexions", type(x).__name__)
    n = sql("SELECT count(*) FROM alertes WHERE NOT acquittee"); dire("ok" if n == "0" else "attention", "Alertes ouvertes", n, "les prendre en charge sur la plateforme avant de commencer")
    s = sql(f"SELECT coalesce(seuils_custom::text,'{{}}') FROM patients WHERE patient_id='{t['patient_id']}'"); dire("ok" if s in ("{}", "") else "attention", "Seuils de Bernadette", "par défaut" if s in ("{}", "") else "personnalisés", "python3 demo/verifier.py reparer")
    h = float(sql("SELECT extract(epoch FROM now() - max(timestamp_store))/3600 FROM mesures_discretes") or 99); dire("ok" if h < 12 else "attention", "Historique", f"dernière mesure il y a {h:.0f} h", "python3 demo/verifier.py reparer")

    print(f"\n{G}Téléphone{N}")
    import panneau
    tel = panneau.etat_telephone(); dire("ok" if tel["en_ligne"] else "attention", "Téléphone joignable", tel["detail"], "ouvrir Tailscale sur le téléphone, même Wi-Fi que l'ordinateur")
    ok = sql(f"SELECT count(*) FROM device_registry WHERE patient_id='{t['patient_id']}' AND actif AND fcm_token IS NOT NULL") != "0"; dire("ok" if ok else "attention", "Application connectée", t["email"], "se connecter dans l'application, puis l'ouvrir une fois")
    f = "Firebase Admin SDK initialisé" in sh("docker logs stopmnt-worker 2>&1")[1]; dire("ok" if f else "attention", "Firebase")

    print(f"\n{G}Radio LoRaWAN{N}")
    r = panneau.etat_radio(); dire("ok" if r["cle"] else "attention", "Clé LA66", "branchée" if r["cle"] else "absente", "la brancher sur l'ordinateur"); dire("ok" if r["passerelle"] else "attention", "Passerelle", "trouvée" if r["passerelle"] else "introuvable", "l'alimenter, sur le même Wi-Fi ; attendre une minute et demie")
    if sh("systemctl --user is-active stopmnt-mesure.timer")[0] == 0:
        dire("attention", "Mesure radio automatique", "active, toutes les 10 minutes", "la couper avant la soutenance : systemctl --user disable --now stopmnt-mesure.timer")
    return jeton


def complet(jeton):
    import pont_patient as p
    print(f"\n{G}Essai réel{N}")
    p.tel("tensiometre", {"systolique": 192, "diastolique": 121}); time.sleep(2); pid = json.loads((ICI / ".demo" / "smartphone.json").read_text())["patient_id"]
    l = [a for a in p.api("GET", "/alertes", None, jeton)[1] if a["patient_id"] == pid]; dire("ok" if l else "panne", "Alerte vue par le médecin", l[0]["message"] if l else "")
    for a in l:
        r = p.api("PUT", f"/alertes/{a['id']}/acquitter", None, jeton)[1]
    time.sleep(3); j = sh("docker logs stopmnt-worker --since 20s 2>&1")[1]
    if l:
        dire("ok" if r.get("patient_prevenu") else "attention", "Prise en charge", "patient prévenu" if r.get("patient_prevenu") else "application non connectée"); dire("ok" if j.count("FCM envoyé") >= 2 else "attention", "Notifications acceptées par Firebase", f"{j.count('FCM envoyé')} sur 2")


if __name__ == "__main__":
    mode = (sys.argv[1:] or ["controler"])[0]
    if mode not in ("controler", "reparer", "complet"):
        sys.exit(__doc__)
    if mode == "reparer":
        reparer(); print()
    jeton = controler()
    if mode == "complet" and jeton:
        complet(jeton)
    print(f"\n{G}{bilan['ok']} points bons{N}" + (f", {J}{len(bilan['attention'])} à voir{N}" if bilan["attention"] else "") + (f", {R}{len(bilan['panne'])} en panne{N} : " + ", ".join(bilan["panne"]) if bilan["panne"] else f". {V}La démonstration peut commencer.{N}"))
    sys.exit(1 if bilan["panne"] else 0)
