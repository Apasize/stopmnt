#!/usr/bin/env python3
"""
Vitrine publique STOP-MNT, en lecture seule.

Seul point d'entrée publié sur Internet (Tailscale Funnel). Elle sert :
  /            la chaîne de l'architecture en direct, la carte et les résultats ;
  /api/flux    les événements réels, poussés au navigateur dès leur arrivée (SSE) ;
  /api/etat    un état agrégé ;
  /console/    la console de dimensionnement, avec des limites plus strictes.

Tout ce qui sort est ANONYMISÉ : ni nom, ni identifiant, ni fiche. Seules les
tensions, glycémies et oxymétries sont montrées ; les autres données que le
téléphone envoie (activité, poids...) sont signalées sans leur valeur.
Rien de ce que le public envoie n'atteint l'API de santé.

  python3 vitrine.py [--hote 127.0.0.1] [--port 8097]
"""
import os, argparse, hashlib, json, queue, secrets, threading, time, urllib.request, urllib.error
from datetime import datetime, timedelta
from http.server import ThreadingHTTPServer, BaseHTTPRequestHandler
from pathlib import Path

ICI = Path(__file__).resolve().parent
RACINE = ICI.parent
# Appel direct à l'API, sur la machine : par Nginx, la vitrine partagerait le quota
# de requêtes de l'application et de la plateforme.
API = os.environ.get("STOPMNT_API_LOCALE", "http://127.0.0.1:8000/api/v1")
CONSOLE = "http://127.0.0.1:8095"
IDENT = RACINE / "demo" / ".demo" / "identifiants.json"
SEL = RACINE / "demo" / ".demo" / "sel_vitrine"
if not SEL.exists():
    SEL.write_text(secrets.token_hex(16)); SEL.chmod(0o600)
SEL = SEL.read_text().strip()

JETON = {"v": None, "t": 0}
SIMS = {}          # limite des simulations par visiteur
CLIENTS = set()    # une file d'attente par navigateur connecté
VERROU = threading.Lock()
MAX_CLIENTS = 150
DERNIER = {"etat": None, "evenements": [], "t_etat": 0, "ok": False, "vu": 0}


def appel(chemin):
    if not JETON["v"] or time.time() - JETON["t"] > 6 * 3600:
        e = json.loads(IDENT.read_text())["medecin"]
        q = urllib.request.Request(API + "/auth/login", data=json.dumps({"email": e["email"], "password": e["mot_de_passe"]}).encode(),
                                   headers={"Content-Type": "application/json"})
        JETON.update(v=json.load(urllib.request.urlopen(q, timeout=10))["access_token"], t=time.time())
    q = urllib.request.Request(API + chemin, headers={"Authorization": "Bearer " + JETON["v"]})
    try:
        return json.load(urllib.request.urlopen(q, timeout=10))
    except urllib.error.HTTPError as e:
        if e.code == 401:
            JETON["v"] = None
        raise


def empreinte(x, n=10):
    return hashlib.sha256(f"{SEL}:{x}".encode()).hexdigest()[:n]


def fr(x, d=0):
    return f"{float(x):.{d}f}".rstrip("0").rstrip(".").replace(".", ",") if d else str(round(float(x)))


def lire(m):
    """Ce qu'on montre d'une mesure : grandeur, valeur, et le niveau fixé par le serveur avec les seuils du patient."""
    v, al = m["mesures"], {"niveau": m.get("niveau") or "normal", "compare": m.get("compare"), "seuil": m.get("seuil")}
    if v.get("systolique") is not None and v.get("diastolique") is not None:
        return {"grandeur": "tension", "valeur": f"{fr(v['systolique'])}/{fr(v['diastolique'])}", "unite": "mmHg", **al}
    if v.get("glycemie") is not None:
        return {"grandeur": "glycemie", "valeur": fr(v["glycemie"], 2), "unite": "g/L", **al}
    if v.get("spo2") is not None:
        return {"grandeur": "oxygene", "valeur": fr(v["spo2"]), "unite": "%", "niveau": "normal"}
    for cle, grandeur, unite in (("fc", "pouls", "bpm"), ("frequence_cardiaque", "pouls", "bpm"), ("pas", "activite", "pas")):
        if v.get(cle) is not None:
            return {"grandeur": grandeur, "valeur": fr(v[cle]), "unite": unite, "niveau": "normal"}
    return {"grandeur": "autre", "valeur": None, "unite": "", "niveau": "normal"}


def traduire(e, flux):
    """Événements anonymisés, dans l'ordre où ils ont eu lieu."""
    base = lambda x, genre: {"cle": empreinte(f"{genre}{x['id']}"), "genre": genre, "t": x["t"],
                             "code": empreinte(x["patient_id"], 6), "commune": x.get("commune")}
    l = []
    for m in e["derniers_messages"]:
        d = (datetime.fromisoformat(m["t"]) - datetime.fromisoformat(m["t_mesure"])).total_seconds()
        l.append(base(m, "mesure") | lire(m) | {"differe": m["differe"], "delai_s": round(max(d, 0), 2), "voie": m.get("voie", "internet"), "joignable": bool(m.get("joignable")), "app": bool(m.get("app")), "local": (m.get("liaison") or {}).get("alerte_locale"),
                                           "radio": {k: (m.get("liaison") or {}).get(k) for k in ("rssi", "snr", "sf", "octets", "confirmee")} if m.get("voie") == "lorawan" and m.get("liaison") else None})
    for a in e["prises_en_charge"]:
        l.append(base(a, "prise") | {"joignable": bool(a.get("joignable"))})
    for r in e["derniers_recapitulatifs"]:
        l.append(base(r, "recap") | {"octets": r["octets_hex"], "dernier": r["dernier_seq"], "manquants": len(r["manquants"]), "voie": r.get("voie", "internet")})
    for f in flux:
        l.append({"cle": empreinte(f["t"] + (f.get("patient_id") or "")), "genre": "flux", "t": f["t"],
                  "code": empreinte(f.get("patient_id"), 6), "commune": f.get("commune")})
    return sorted(l, key=lambda x: x["t"])


def derniere_sauvegarde():
    """Heure de la dernière copie de PostgreSQL."""
    t = max((f.stat().st_mtime for f in (RACINE / "data" / "backups").glob("postgres_*.dump")), default=None)
    return datetime.fromtimestamp(t).astimezone().isoformat() if t else None


def anonymiser_etat(s):
    ponts = [{"code": empreinte(p["patient_id"], 6), "commune": p.get("commune"), "etat": p["etat"],
              "niveau": "critique" if p["critiques_ouvertes"] else "alerte" if p["alertes_ouvertes"] else "normal"}
             for p in s["ponts"] if p.get("commune")]
    return {"services": {k: bool(v.get("ok")) for k, v in s["services"].items()},
            "patients": len(ponts), "en_liaison": sum(p["etat"] == "actif" for p in ponts),
            "a_voir": sum(p["niveau"] != "normal" for p in ponts), "mesures_24h": s["compteurs"]["mesures_24h"],
            "ponts": ponts, "sauvegarde": derniere_sauvegarde()}


def histoire(evts):
    """Pour un visiteur qui arrive : les derniers événements, et toujours la dernière mesure de chaque voie, à rejouer."""
    l = [e for e in evts if e["genre"] != "flux"]
    garde = l[-8:]
    for voie in ("internet", "lorawan"):
        m = next((e for e in reversed(l) if e["genre"] == "mesure" and e["voie"] == voie), None)
        if m and m not in garde:
            garde.append(m)
    return sorted(garde, key=lambda e: e["t"])


def diffuser(nom, donnees):
    paquet = f"event: {nom}\ndata: {json.dumps(donnees, ensure_ascii=False)}\n\n".encode()
    with VERROU:
        for f in list(CLIENTS):
            try:
                f.put_nowait(paquet)
            except queue.Full:
                CLIENTS.discard(f)


def veilleur():
    """Relit l'API une fois par seconde, quel que soit le nombre de visiteurs, et seulement s'il y en a."""
    vues, flux = None, []
    while True:
        time.sleep(1)
        if not CLIENTS and time.time() - DERNIER["vu"] > 20:
            vues = None
            continue
        try:
            if time.time() - DERNIER["t_etat"] > 3:
                s = appel("/supervision/etat")
                flux = s.get("derniers_points_flux", [])
                DERNIER.update(etat=anonymiser_etat(s), t_etat=time.time())
                diffuser("etat", DERNIER["etat"])
            evts = traduire(appel("/supervision/evenements"), flux)
            if vues is not None:
                limite = datetime.now().astimezone() - timedelta(minutes=2)   # un vieil événement n'est jamais rejoué comme neuf
                neufs = [e for e in evts if e["cle"] not in vues and datetime.fromisoformat(e["t"]) > limite]
                if neufs:
                    diffuser("evenements", neufs)
            else:
                diffuser("historique", histoire(evts))
            vues = {e["cle"] for e in evts} | (vues if vues and len(vues) < 5000 else set())
            DERNIER["evenements"] = evts
            if not DERNIER["ok"]:
                DERNIER["ok"] = True
                diffuser("serveur", {"ok": True})
        except Exception:
            if DERNIER["ok"]:
                DERNIER["ok"] = False
                diffuser("serveur", {"ok": False})


class Gestion(BaseHTTPRequestHandler):
    server_version = "stopmnt-vitrine/1.0"

    def log_message(self, *a):
        pass

    def envoyer(self, code, corps, type_="application/json; charset=utf-8", entetes=None):
        b = corps if isinstance(corps, bytes) else json.dumps(corps, ensure_ascii=False).encode()
        self.send_response(code)
        self.send_header("Content-Type", type_)
        self.send_header("Content-Length", str(len(b)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "no-referrer")
        for k, v in (entetes or {}).items():
            self.send_header(k, v)
        self.end_headers()
        self.wfile.write(b)

    def flux(self):
        f = queue.Queue(maxsize=200)
        with VERROU:
            if len(CLIENTS) >= MAX_CLIENTS:
                plein = True
            else:
                CLIENTS.add(f)
                plein = False
        if plein:
            return self.envoyer(503, {"erreur": "trop de visiteurs en même temps"})
        try:
            self.send_response(200)
            for k, v in (("Content-Type", "text/event-stream; charset=utf-8"), ("Cache-Control", "no-store"),
                         ("X-Accel-Buffering", "no"), ("Connection", "close")):
                self.send_header(k, v)
            self.end_headers()
            debut = {"etat": DERNIER["etat"], "evenements": histoire(DERNIER["evenements"]), "ok": DERNIER["ok"]}
            self.wfile.write(f"event: debut\ndata: {json.dumps(debut, ensure_ascii=False)}\n\n".encode())
            self.wfile.flush()
            while f in CLIENTS:
                try:
                    self.wfile.write(f.get(timeout=15))
                except queue.Empty:
                    self.wfile.write(b": toujours la\n\n")
                self.wfile.flush()
        except (BrokenPipeError, ConnectionResetError, OSError):
            pass
        finally:
            with VERROU:
                CLIENTS.discard(f)

    def visiteur(self):
        return (self.headers.get("X-Forwarded-For") or self.client_address[0]).split(",")[0].strip()

    def console(self, methode):
        chemin = self.path[len("/console"):] or "/"
        corps = None
        if methode == "POST":
            n = min(int(self.headers.get("Content-Length") or 0), 20000)
            corps = self.rfile.read(n)
            if chemin.startswith("/api/simulations"):
                v, t = self.visiteur(), time.time()
                SIMS[v] = [x for x in SIMS.get(v, []) if t - x < 600]
                if len(SIMS[v]) >= 3:
                    return self.envoyer(429, {"erreur": "trois simulations par visiteur toutes les dix minutes"})
                SIMS[v].append(t)
        q = urllib.request.Request(CONSOLE + chemin, data=corps, method=methode,
                                   headers={"Content-Type": self.headers.get("Content-Type", "application/json"),
                                            "X-Stopmnt-Public": "1"})
        try:
            with urllib.request.urlopen(q, timeout=30) as r:
                return self.envoyer(r.status, r.read(), r.headers.get("Content-Type", "application/octet-stream"))
        except urllib.error.HTTPError as e:
            return self.envoyer(e.code, e.read(), e.headers.get("Content-Type", "application/json"))
        except Exception:
            return self.envoyer(502, {"erreur": "console indisponible"})

    def do_GET(self):
        u = self.path.split("?")[0]
        if u == "/console":
            return self.envoyer(301, b"", "text/plain", {"Location": "/console/"})
        if u.startswith("/console/"):
            return self.console("GET")
        if u in ("/", "/index.html"):
            return self.envoyer(200, (ICI / "index.html").read_bytes(), "text/html; charset=utf-8")
        if u.startswith("/polices/") and u.endswith(".woff2"):
            f = (ICI / "polices" / u.rsplit("/", 1)[1])
            if f.is_file():
                return self.envoyer(200, f.read_bytes(), "font/woff2", {"Cache-Control": "public, max-age=604800"})
        if u in ("/carte_reseau.json", "/localisation.json"):
            return self.envoyer(200, (RACINE / "web" / u[1:]).read_bytes(), "application/json",
                                {"Cache-Control": "public, max-age=3600"})
        if u == "/api/flux":
            return self.flux()
        if u == "/api/etat":
            DERNIER["vu"] = time.time()
            if not DERNIER["etat"] or time.time() - DERNIER["t_etat"] > 8:
                try:
                    DERNIER.update(etat=anonymiser_etat(appel("/supervision/etat")), t_etat=time.time())
                except Exception:
                    return self.envoyer(503, {"erreur": "serveur de démonstration momentanément indisponible"})
            return self.envoyer(200, DERNIER["etat"])
        self.envoyer(404, {"erreur": "introuvable"})

    def do_POST(self):
        if self.path.startswith("/console/"):
            return self.console("POST")
        self.envoyer(404, {"erreur": "introuvable"})


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--port", type=int, default=8097)
    ap.add_argument("--hote", default="127.0.0.1")
    a = ap.parse_args()
    print(f"Vitrine sur http://{a.hote}:{a.port}", flush=True)
    threading.Thread(target=veilleur, daemon=True).start()
    serveur = ThreadingHTTPServer((a.hote, a.port), Gestion)
    serveur.daemon_threads = True
    serveur.serve_forever()
