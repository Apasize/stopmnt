#!/usr/bin/env python3
"""
Panneau de démonstration STOP-MNT : piloter le pont simulé et la flotte depuis
un navigateur, sans terminal. Il ne fait qu'appeler pont_patient.py et flotte.py,
qui passent par les vraies routes du serveur.

  python3 panneau.py [--hote 127.0.0.1] [--port 8096]
"""
import argparse, json, re, signal, subprocess, sys, threading, time, urllib.parse
from http.server import ThreadingHTTPServer, BaseHTTPRequestHandler
from pathlib import Path

ICI = Path(__file__).resolve().parent
sys.path.insert(0, str(ICI))
ANSI = re.compile(r"\x1b\[[0-9;]*m")
PY = sys.executable

ACTIONS = {
    "normal":   ["normal"],
    "critique": ["critique"],
    "continu":  ["continu", "{duree}"],
    "journee":  ["journee", "{n}", "{perte}", "{coupure}"],
    "recap":    ["recap"],
    "tension":  ["tension", "{sys}", "{dia}", "{fc}"],
    "glycemie": ["glycemie", "{glycemie}"],
}
# Par radio : la même commande, précédée de « lora ». Pas de flux continu : trop de messages pour LoRaWAN.
RADIO = {**{k: ["lora", *v] for k, v in ACTIONS.items() if k != "continu"}, "journee": ["lora", "journee", "5", "0", "3-4"]}

# Smartphone : mesures ponctuelles seulement. Le journal, le récapitulatif et le flux continu sont au pont.
TEL = {k: ["tel", *ACTIONS[k]] for k in ("normal", "critique", "tension", "glycemie")}

FLOTTE = {"proc": None, "journal": [], "debut": None, "duree": None}
VERROU = threading.Lock()
MUR = {"proc": None, "cote": None, "fait": 0, "total": 30, "erreur": None, "signal": None, "eveil": None}


def lire_mur(proc):
    """Avancement de la série : une ligne par trame ; la dernière ligne explique un échec."""
    derniere = ""
    for l in proc.stdout:
        m = re.match(r"\s*(\d+)/(\d+) ", l)
        if m:
            MUR["fait"] = int(m[1])
        if l.startswith("SIGNAL"):
            MUR["signal"] = {"v": None if "rien" in l else int(l.split()[1]), "t": time.time()}
        derniere = l.strip() or derniere
    if proc.wait() > 0:         # arrêt demandé : code négatif, pas une erreur
        MUR["erreur"] = derniere


def nettoyer(t):
    return ANSI.sub("", t)


def lancer_action(nom, p):
    table = {"lorawan": RADIO, "smartphone": TEL}.get(p.get("voie"), ACTIONS)
    if nom not in table:
        raise ValueError("cet envoi n'existe pas pour cette source")
    modele = table[nom]
    args = []
    for a in modele:
        if a.startswith("{"):
            v = str(p.get(a[1:-1], "")).strip()
            if not re.fullmatch(r"[0-9.\-]+", v):
                raise ValueError(f"valeur invalide pour {a[1:-1]}")
            args.append(v)
        else:
            args.append(a)
    t0 = time.time()
    r = subprocess.run([PY, "-I", str(ICI / "pont_patient.py"), *args], capture_output=True, text=True, timeout=180)
    return {"sortie": nettoyer(r.stdout + r.stderr).strip(), "code": r.returncode, "duree_s": round(time.time() - t0, 1)}


def lire_flotte(proc):
    for l in proc.stdout:
        with VERROU:
            FLOTTE["journal"].append(nettoyer(l.rstrip()))
            FLOTTE["journal"] = FLOTTE["journal"][-200:]


def etat_telephone():
    """Joignabilité réelle du téléphone : un ping Tailscale (2 s au plus), pas le statut
    du plan de contrôle, qui met plusieurs minutes à déclarer un appareil hors ligne."""
    t = subprocess.run(["tailscale", "status"], capture_output=True, text=True).stdout
    lignes = [l for l in t.splitlines() if "android" in l]
    if not lignes:
        return {"vu": False, "en_ligne": False, "detail": "téléphone absent du réseau Tailscale"}
    # Plusieurs téléphones peuvent être sur le réseau (celui de la démo, celui d'un patient) : le premier qui répond compte
    m = None
    for ligne in lignes:
        p = subprocess.run(["tailscale", "ping", "--c", "1", "--timeout", "2s", ligne.split()[0]], capture_output=True, text=True)
        m = re.search(r"pong from \S+ \(\S+\) via (\S+(?: \S+)?) in (\d+(?:\.\d+)?)ms", p.stdout)
        if m:
            break
    if not m:
        return {"vu": True, "en_ligne": False, "detail": "injoignable : Tailscale coupé ou téléphone hors réseau"}
    via, ms = m.group(1), float(m.group(2))
    relais = "DERP" in via
    return {"vu": True, "en_ligne": True, "relais": relais, "ms": round(ms),
            "detail": f"joignable, {'par relais ' + via.replace('DERP(', '').rstrip(')') if relais else 'en direct'}, {round(ms)} ms"}


def etat_radio():
    """La clé radio est-elle branchée, et le connecteur voit-il la passerelle ?"""
    cle = any(Path("/dev/serial/by-id").glob("*CP210*")) if Path("/dev/serial/by-id").exists() else False
    try:
        e = json.loads((ICI.parent / "lorawan" / "etat.json").read_text())
        passerelle = bool(e.get("passerelle")) and time.time() - e["t"] < 60
    except (OSError, ValueError):
        passerelle = False
    return {"cle": cle, "passerelle": passerelle, "pret": cle and passerelle}


def etat_serveur():
    r = subprocess.run(["docker", "ps", "--format", "{{.Names}}\t{{.Status}}"], capture_output=True, text=True)
    services = [l.split("\t") for l in r.stdout.splitlines() if l.startswith("stopmnt-")]
    return {"services": [{"nom": n.replace("stopmnt-", ""), "etat": s, "ok": s.startswith("Up") and "unhealthy" not in s} for n, s in services],
            "telephone": etat_telephone(), "lorawan": etat_radio()}


class Gestion(BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def envoyer(self, code, corps, type_="application/json; charset=utf-8"):
        b = corps if isinstance(corps, bytes) else json.dumps(corps, ensure_ascii=False).encode()
        self.send_response(code)
        self.send_header("Content-Type", type_)
        self.send_header("Content-Length", str(len(b)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(b)

    def do_GET(self):
        if self.path == "/":
            return self.envoyer(200, (ICI / "panneau.html").read_bytes(), "text/html; charset=utf-8")
        if re.fullmatch(r"/polices/fira-[4-7]00\.woff2", self.path):
            return self.envoyer(200, (ICI.parent / "vitrine" / self.path[1:]).read_bytes(), "font/woff2")
        if self.path == "/mur":
            return self.envoyer(200, (ICI / "mur.html").read_bytes(), "text/html; charset=utf-8")
        if self.path.startswith("/mur/etat"):
            import mesure_radio
            q = {k: v[0] for k, v in urllib.parse.parse_qs(self.path.partition("?")[2]).items()}; m = MUR["proc"]
            return self.envoyer(200, {"en_cours": MUR["cote"] if m and m.poll() is None else None, "fait": MUR["fait"], "erreur": MUR["erreur"], "signal": MUR["signal"] and {"v": MUR["signal"]["v"], "age": round(time.time() - MUR["signal"]["t"])},
                                      "eveille": bool(MUR["eveil"] and MUR["eveil"].poll() is None),
                                      "total": MUR["total"], "portee": mesure_radio.portee(), **mesure_radio.mur(q.get("lieu", ""), q.get("distance", ""))})
        if self.path == "/etat":
            return self.envoyer(200, etat_serveur())
        if self.path == "/flotte":
            p = FLOTTE["proc"]
            with VERROU:
                return self.envoyer(200, {"en_cours": bool(p and p.poll() is None), "journal": FLOTTE["journal"][-60:],
                                          "debut": FLOTTE["debut"], "duree": FLOTTE["duree"]})
        self.envoyer(404, {"erreur": "introuvable"})

    def do_POST(self):
        n = int(self.headers.get("Content-Length") or 0)
        p = json.loads(self.rfile.read(n) or b"{}")
        try:
            if self.path.startswith("/action/"):
                nom = self.path.rsplit("/", 1)[1]
                if nom not in ACTIONS:
                    return self.envoyer(404, {"erreur": "action inconnue"})
                return self.envoyer(200, lancer_action(nom, p))
            if self.path == "/mur/lancer":
                if MUR["proc"] and MUR["proc"].poll() is None:
                    if MUR["cote"] != "marche":
                        return self.envoyer(409, {"erreur": "une mesure est déjà en cours"})
                    MUR["proc"].terminate(); MUR["proc"].wait(timeout=10)
                if not (MUR["eveil"] and MUR["eveil"].poll() is None):      # écran fermé, l'ordinateur reste allumé : sinon la clé oublie son inscription
                    MUR["eveil"] = subprocess.Popen(["systemd-inhibit", "--what=handle-lid-switch:sleep:idle", "--who=STOP-MNT", "--why=Mesures radio", "sleep", "10800"])
                if p.get("cote") == "marche":
                    MUR.update(cote="marche", fait=0, total=0, erreur=None, signal=None, proc=subprocess.Popen([PY, "-u", str(ICI / "mesure_radio.py"), "marche"], stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True))
                    threading.Thread(target=lire_mur, args=(MUR["proc"],), daemon=True).start()
                    return self.envoyer(200, {"ok": True})
                lieu, d = str(p.get("lieu", "")).strip()[:40], int(p["distance"])
                if not lieu or p.get("cote") not in ("dehors", "dedans") or not 1 <= d <= 20000:
                    raise ValueError("lieu, côté ou distance manquants")
                loin = bool(p.get("loin")); MUR.update(cote=p["cote"], fait=0, total=10 if loin else 30, erreur=None, proc=subprocess.Popen([PY, "-u", str(ICI / "mesure_radio.py"), "serie", lieu, p["cote"], str(d), "30", *(["loin"] if loin else [])],
                           stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True))
                threading.Thread(target=lire_mur, args=(MUR["proc"],), daemon=True).start()
                return self.envoyer(200, {"ok": True})
            if self.path == "/mur/arreter":
                if MUR["proc"] and MUR["proc"].poll() is None:
                    MUR["proc"].terminate()
                if p.get("tout") and MUR["eveil"]:
                    MUR["eveil"].terminate()
                return self.envoyer(200, {"ok": True})
            if self.path == "/flotte/demarrer":
                if FLOTTE["proc"] and FLOTTE["proc"].poll() is None:
                    return self.envoyer(409, {"erreur": "la flotte tourne déjà"})
                duree = int(p.get("duree", 180)); alerte = float(p.get("alerte", 0.02))
                cmd = [PY, "-u", "-I", str(ICI / "flotte.py"), "lancer", str(duree), "--alerte", str(alerte)]
                if p.get("rapide", True):
                    cmd.append("--rapide")
                with VERROU:
                    FLOTTE.update(journal=[], debut=time.time(), duree=duree)
                FLOTTE["proc"] = subprocess.Popen(cmd, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
                threading.Thread(target=lire_flotte, args=(FLOTTE["proc"],), daemon=True).start()
                return self.envoyer(200, {"ok": True})
            if self.path == "/flotte/arreter":
                if FLOTTE["proc"] and FLOTTE["proc"].poll() is None:
                    FLOTTE["proc"].send_signal(signal.SIGINT)   # la flotte fait ses récapitulatifs de fin
                return self.envoyer(200, {"ok": True})
            self.envoyer(404, {"erreur": "introuvable"})
        except Exception as e:
            self.envoyer(400, {"erreur": str(e)})


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--hote", default="127.0.0.1")
    ap.add_argument("--port", type=int, default=8096)
    a = ap.parse_args()
    print(f"Panneau de démonstration sur http://{a.hote}:{a.port}", flush=True)
    if a.hote != "127.0.0.1":      # aussi par http://localhost:8096, qui marche sans aucun réseau
        threading.Thread(target=ThreadingHTTPServer(("127.0.0.1", a.port), Gestion).serve_forever, daemon=True).start()
    ThreadingHTTPServer((a.hote, a.port), Gestion).serve_forever()
