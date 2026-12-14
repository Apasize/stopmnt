#!/usr/bin/env python3
"""Plateforme de développement, séparée de la démonstration : autres ports, autres données, autres clés.

  python3 atelier.py demarrer    prépare tout au premier lancement, puis démarre et remplit avec deux comptes d'essai
  python3 atelier.py maj         reconstruit l'API et le worker après une modification
  python3 atelier.py etat        services en marche, adresses
  python3 atelier.py journal     derniers messages de l'API et du worker
  python3 atelier.py arreter     arrête, garde les données
  python3 atelier.py effacer     arrête et efface les données d'essai

Fonctionne avec Podman (sans droit d'administration) ou Docker. Rien n'est partagé avec une autre plateforme de la même machine.
Tout ce qui est propre à l'atelier (mots de passe, certificats, configuration) est dans serveur/.atelier/, jamais versionné."""
import json, os, pathlib, secrets, shutil, subprocess, sys, time, urllib.error, urllib.request
import yaml

ICI = pathlib.Path(__file__).resolve().parent
A = ICI / ".atelier"
PROJET = "stopmnt-atelier"
RESEAU = "172.31.7"
PORTS = {"nginx": [(9443, 443)], "fastapi": [(9000, 8000)], "mosquitto": [(9883, 8883)], "postgres_primary": [(9433, 5432)], "influxdb": [(9086, 8086)], "redis": [(9379, 6379)], "grafana": [(9301, 3000)]}
# Grafana n'est pas nécessaire pour développer : l'ajouter ici si besoin
SANS = {"backup", "grafana"}
API = "http://127.0.0.1:9000/api/v1"

MOTEUR = os.environ.get("ATELIER_MOTEUR") or ("podman" if shutil.which("podman") else "docker")
COMPOSE = (["podman-compose"] if MOTEUR == "podman" else ["docker", "compose"]) + ["-p", PROJET, "-f", str(A / "compose.yml")]


def lancer(cmd, **k):
    return subprocess.run(cmd, check=k.pop("check", True), **k)


def openssl(*a):
    lancer(["openssl", *map(str, a)], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)


def certificats():
    """Autorité et certificats propres à l'atelier : ceux de la démonstration n'y servent à rien, et inversement."""
    c = A / "certs"; ca = c / "ca"
    for d in (ca, c / "nginx", c / "mosquitto" / "server", c / "worker", c / "publics"):
        d.mkdir(parents=True, exist_ok=True)
    if (ca / "ca.crt").exists():
        return
    openssl("req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", 365, "-subj", "/CN=STOP-MNT atelier", "-keyout", ca / "ca.key", "-out", ca / "ca.crt")

    def signer(nom, sortie, cn, sans=""):
        ext = A / "ext.cnf"; ext.write_text(f"subjectAltName={sans}\n" if sans else "basicConstraints=CA:FALSE\n")
        openssl("req", "-newkey", "rsa:2048", "-nodes", "-subj", f"/CN={cn}", "-keyout", sortie / f"{nom}.key", "-out", A / "x.csr")
        openssl("x509", "-req", "-in", A / "x.csr", "-CA", ca / "ca.crt", "-CAkey", ca / "ca.key", "-CAcreateserial", "-days", 365, "-extfile", ext, "-out", sortie / f"{nom}.crt")
    noms = "DNS:localhost,DNS:mosquitto,IP:127.0.0.1"
    signer("nginx", c / "nginx", "localhost", noms)
    signer("mosquitto", c / "mosquitto" / "server", "mosquitto", noms)
    signer("worker", c / "worker", "stopmnt-worker")
    signer("vitrine", c / "publics", "vitrine.localhost", "DNS:vitrine.localhost")
    for d in ("nginx", "mosquitto"):
        shutil.copy(ca / "ca.crt", c / d)
    for k in c.rglob("*.key"):      # lisibles par les services, qui tournent sous un autre compte ; le dossier .atelier, lui, est fermé
        k.chmod(0o644)


def preparer():
    A.mkdir(mode=0o700, exist_ok=True); A.chmod(0o700); certificats()
    env = A / "env.json"
    if not env.exists():
        s = secrets.token_urlsafe
        env.write_text(json.dumps({"POSTGRES_USER": "atelier", "POSTGRES_PASSWORD": s(18), "POSTGRES_DB": "stopmnt", "INFLUXDB_USERNAME": "atelier", "INFLUXDB_PASSWORD": s(18), "INFLUXDB_TOKEN": s(32), "INFLUXDB_ORG": "stopmnt", "INFLUXDB_BUCKET": "stopmnt",
                                   "REDIS_PASSWORD": s(18), "JWT_SECRET_KEY": s(48), "JWT_ALGORITHM": "HS256", "JWT_EXPIRE_HOURS": "8", "LORAWAN_CLE": s(24), "GRAFANA_ADMIN_USER": "atelier", "GRAFANA_ADMIN_PASSWORD": s(18)}, indent=1)); env.chmod(0o600)
    V = json.loads(env.read_text())
    n = (ICI / "nginx" / "nginx.conf").read_text()
    n = n.replace("http://172.30.0.1:8097", f"http://{RESEAU}.1:9097").replace("certs_publics/stopmnt-demo", "certs_publics/vitrine")
    if MOTEUR == "podman":          # le serveur de noms interne n'a pas la même adresse
        n = n.replace("resolver 127.0.0.11", f"resolver {RESEAU}.1")
    (A / "nginx.conf").write_text(n)
    t = (ICI / "docker-compose.yml").read_text()
    for k, v in V.items():
        t = t.replace("${%s}" % k, v).replace("${%s:-}" % k, v)
    y = yaml.safe_load(t); remplace = {"./nginx/nginx.conf": A / "nginx.conf", "./nginx/certs": A / "certs/nginx", "./nginx/certs_publics": A / "certs/publics", "./mosquitto/certs": A / "certs/mosquitto", "./certs/ca": A / "certs/ca",
                                       "./certs/ca/ca.crt": A / "certs/ca/ca.crt", "./certs/clients/worker/worker.crt": A / "certs/worker/worker.crt", "./certs/clients/worker/worker.key": A / "certs/worker/worker.key"}
    volumes = {}
    for nom, s in list(y["services"].items()):
        if nom in SANS:
            del y["services"][nom]; continue
        s["container_name"] = f"atelier-{nom.replace('_primary', '')}"; s["restart"] = "no"
        s["ports"] = [f"127.0.0.1:{a}:{b}" for a, b in PORTS.get(nom, [])]
        if not s["ports"]:
            del s["ports"]
        if "image" in s and "." not in s["image"].split("/")[0]:
            s["image"] = "docker.io/" + (s["image"] if "/" in s["image"] else "library/" + s["image"])
        if "build" in s:
            s["build"]["context"] = str(ICI / s["build"]["context"]); s["image"] = f"localhost/atelier-{nom}"
        L = []
        for v in s.get("volumes", []):
            src, dst = v.split(":", 1)
            if "firebase" in src:                       # pas de compte Firebase dans l'atelier : aucune notification réelle ne part
                continue
            if src in remplace:
                L.append(f"{remplace[src]}:{dst}")
            elif src.endswith(("/data", "/log", "/logs", "influxdb/config")):     # données : volumes propres à l'atelier
                vol = "atelier" + src[1:].replace("/", "_"); volumes[vol] = {}; L.append(f"{vol}:{dst}")
            else:
                L.append(f"{(ICI / src).resolve()}:{dst}")
        s["volumes"] = L
    y["services"]["nginx"]["healthcheck"]["test"] = ["CMD", "curl", "-fk", "https://localhost/health"]
    y["volumes"] = volumes; y["networks"]["stopmnt-internal"]["ipam"]["config"][0]["subnet"] = f"{RESEAU}.0/24"
    (A / "compose.yml").write_text(yaml.safe_dump(y, sort_keys=False, allow_unicode=True)); (A / "compose.yml").chmod(0o600)


def api(methode, chemin, corps=None, jeton=None):
    q = urllib.request.Request(API + chemin, method=methode, data=None if corps is None else json.dumps(corps).encode(), headers={"Content-Type": "application/json", **({"Authorization": "Bearer " + jeton} if jeton else {})})
    try:
        with urllib.request.urlopen(q, timeout=20) as r:
            return r.status, json.loads(r.read() or b"null")
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode(errors="ignore")[:300]


def attendre():
    for _ in range(90):
        try:
            if urllib.request.urlopen("http://127.0.0.1:9000/health", timeout=3).status == 200:
                return
        except Exception:
            time.sleep(1)
    sys.exit("L'API ne répond pas : python3 atelier.py journal")


def remplir():
    """Un administrateur, un médecin, deux patients fictifs et quelques mesures, dont une critique."""
    f = A / "comptes.json"
    if f.exists():
        return
    C = {r: {"email": f"{r}@atelier.bj", "password": "Atelier-" + secrets.token_hex(4)} for r in ("admin", "medecin", "patient.un", "patient.deux")}
    code = ("import asyncio,asyncpg,os,sys\nfrom services.auth_service import hacher_password as h\nasync def m():\n c=await asyncpg.connect(host=os.environ['POSTGRES_HOST'],user=os.environ['POSTGRES_USER'],password=os.environ['POSTGRES_PASSWORD'],database=os.environ['POSTGRES_DB'])\n"
            " await c.execute(\"UPDATE utilisateurs SET email=$1,password_hash=$2 WHERE role='admin'\",sys.argv[1],h(sys.argv[2]))\nasyncio.run(m())")
    lancer([MOTEUR, "exec", "atelier-fastapi", "python", "-c", code, C["admin"]["email"], C["admin"]["password"]])

    def jeton(r):
        c, x = api("POST", "/auth/login", C[r]); assert c == 200, (r, c, x); return x["access_token"]
    c, x = api("POST", "/admin/users", {**C["medecin"], "nom": "ESSAI", "prenom": "Médecin", "role": "medecin", "departement": "atlantique"}, jeton("admin")); assert c == 201, (c, x)
    for r, commune, T in (("patient.un", "so_ava", [(128, 82), (134, 85), (186, 112)]), ("patient.deux", "allada", [(122, 78), (126, 80)])):
        c, x = api("POST", "/auth/register", {**C[r], "nom": r.split(".")[1].upper(), "prenom": "Patient", "date_naissance": "1970-01-01", "departement": "atlantique", "commune": commune}); assert c == 201, (c, x)
        C[r]["patient_id"] = x["patient_id"]; j = jeton(r); api("POST", "/auth/device/enroll", {}, j)
        for k, (a, b) in enumerate(T):
            t = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime(time.time() - 3600 * (len(T) - k)))
            c, x = api("POST", "/mesures", {"capteur": "tensiometre", "timestamp_data": t, "mesures": {"systolique": a, "diastolique": b}}, j); assert c in (200, 201), (c, x)
    f.write_text(json.dumps(C, indent=1, ensure_ascii=False)); f.chmod(0o600)
    # les outils de démonstration et la vue en direct lisent leurs comptes ici ; on n'écrase jamais ceux d'une autre plateforme
    d = ICI / "demo" / ".demo"; g = d / "identifiants.json"
    if not g.exists():
        d.mkdir(mode=0o700, exist_ok=True)
        g.write_text(json.dumps({"email": C["patient.deux"]["email"], "mot_de_passe": C["patient.deux"]["password"], "patient_id": C["patient.deux"]["patient_id"], "medecin": {"email": C["medecin"]["email"], "mot_de_passe": C["medecin"]["password"]}}, indent=1)); g.chmod(0o600)


def etat():
    lancer([MOTEUR, "ps", "--filter", "name=atelier-", "--format", "{{.Names}}  {{.Status}}"])
    print("\nPlateforme  https://127.0.0.1:9443   (certificat de l'atelier : accepter l'avertissement)\nAPI         http://127.0.0.1:9000/docs\nComptes     " + str(A / "comptes.json"))


if __name__ == "__main__":
    quoi = sys.argv[1] if len(sys.argv) > 1 else ""
    if quoi == "demarrer":
        preparer(); lancer([*COMPOSE, "up", "-d", "--build"]); attendre(); remplir(); etat()
    elif quoi == "maj":
        preparer(); lancer([*COMPOSE, "up", "-d", "--build", "fastapi", "worker"]); attendre(); etat()
    elif quoi == "etat":
        etat()
    elif quoi == "journal":
        for s in ("fastapi", "worker"):
            print("──", s, flush=True); lancer([MOTEUR, "logs", "--tail", "40", f"atelier-{s}"], check=False)
    elif quoi == "arreter":
        lancer([*COMPOSE, "stop"])
    elif quoi == "effacer":
        if input("Effacer toutes les données d'essai de l'atelier ? (oui) ") == "oui":
            lancer([*COMPOSE, "down", "-v"]); (A / "comptes.json").unlink(missing_ok=True)
    else:
        print(__doc__)
