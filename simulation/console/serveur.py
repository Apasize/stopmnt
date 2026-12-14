#!/usr/bin/env python3
"""
Console de dimensionnement STOP-MNT : une interface au-dessus de la chaîne
config.json -> orchestrateur ns-3 -> analyse.

On y injecte les paramètres d'un terrain (affaiblissement, ombrage, perte des
bâtiments, antenne, coûts) et on obtient :
  - le bilan de liaison et le rayon de dimensionnement, calculés à l'instant ;
  - une vraie simulation ns-3 (module lorawan 0.3.7, modèle du mémoire), lancée
    en file d'attente, analysée par la même fonction que le mémoire
    (analyse/analyse_portee.analyser : bandes de distance, borne basse de l'IC 95 %) ;
  - le coût par patient et le seuil de bascule entre LoRaWAN et 4G ;
  - une comparaison systématique avec les valeurs publiées dans le mémoire.

Aucune dépendance hors de la bibliothèque standard et de numpy.
Lancement : .venv/bin/python console/serveur.py [--port 8095] [--hote 0.0.0.0]
"""
import argparse, copy, glob, json, math, os, subprocess, sys, threading, time, traceback, uuid
from http.server import ThreadingHTTPServer, BaseHTTPRequestHandler
from pathlib import Path

RACINE = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(RACINE / "analyse"))
import analyse_portee as AP   # noqa: E402  bandes de distance (graphique)
import rayon_fiable as RF     # noqa: E402  probit + bootstrap : méthode retenue par le mémoire

CONFIG = RACINE / "config" / "config.json"
STATIQUE = Path(__file__).resolve().parent / "statique"
TRAVAUX = Path(os.environ.get("CONSOLE_TRAVAUX", "/tmp/stopmnt-console"))
NS3 = Path(os.path.expanduser(os.environ.get("NS3_DIR", "~/ns-3.48")))
BINAIRE = os.environ.get("NS3_BINAIRE", "stopmnt-production")
PYTHON = str(RACINE / ".venv" / "bin" / "python")

# Valeurs publiées dans le mémoire (chapitre 3), pour la comparaison.
MEMOIRE = {
    "rayon_km": {  # tableau « Rayon fiable selon la zone et l'antenne », 14,2 dB dans les bâtiments, 100 répétitions
        "5": {"urbain_dense": 0.65, "peri_urbain": 1.29, "rural_degage": 1.44, "rural_arbore": 0.57, "lacustre": 2.19},
        "8": {"urbain_dense": 1.01, "peri_urbain": 1.74, "rural_degage": 1.94, "rural_arbore": 0.75, "lacustre": 3.26},
        "9": {"urbain_dense": 1.16, "peri_urbain": 1.93, "rural_degage": 2.14, "rural_arbore": 0.82, "lacustre": 3.70},
    },
    "rayon_sans_batiment_8dbi_km": {"urbain_dense": 7.84, "rural_degage": 8.07, "lacustre": 20.16},
    "capacite_patients": {  # tableau des capacités par passerelle et par mode
        "Sans accusé": {"urbain_dense": "≥ 3 200", "peri_urbain": "≥ 3 200", "rural_degage": "≥ 3 200", "rural_arbore": "≥ 3 200", "lacustre": "≥ 3 200"},
        "Mixte": {"urbain_dense": 1607, "peri_urbain": 1925, "rural_degage": 1913, "rural_arbore": 2021, "lacustre": 1621},
        "Mixte à récapitulatif": {"urbain_dense": 2003, "peri_urbain": 1781, "rural_degage": 1720, "rural_arbore": 1747, "lacustre": 1591},
        "Tout confirmé": {"urbain_dense": 331, "peri_urbain": 273, "rural_degage": 242, "rural_arbore": 260, "lacustre": 232},
    },
    # 411,2 ; 31,85 et 44,70 euros par an (structure détaillée, valeurs centrales)
    "cout_central_fcfa": {"passerelle_an": round(411.2 * 655.957), "patient_lorawan_an": round(31.85 * 655.957),
                          "patient_4g_an": round(44.70 * 655.957), "ecart_redevance": 5200, "ecart_module": 3330},
    "seuil_bascule_patients": [32, 76],
}


LIBELLES = {"urbain_dense": "Urbain dense", "peri_urbain": "Péri-urbain", "rural_degage": "Rural dégagé",
            "rural_arbore": "Rural arboré", "lacustre": "Lacustre"}


# Le bilan simple ignore la végétation, que la simulation inclut. Cette perte de
# 9,8 dB est CALÉE pour retrouver les rayons du mémoire en rural arboré : elle donne
# 0,56, 0,75 et 0,83 km à 5, 8 et 9 dBi, contre 0,57, 0,75 et 0,82 dans le mémoire.
VEGETATION_DB = 9.8


def lire_config():
    return json.load(open(CONFIG, encoding="utf-8"))


def zones(cfg):
    z = {}
    for k, v in cfg["zones"].items():
        if k.startswith("_"):
            continue
        z[k] = {"libelle": LIBELLES.get(k, v.get("libelle", k)), "n": v["path_loss_exponent"], "pl0": v["perte_reference_db"],
                "d0": v["distance_reference_m"], "sigma": v["shadowing_sigma_db"],
                "n_plage": v.get("path_loss_exponent_plage"), "sigma_plage": v.get("shadowing_sigma_db_plage"),
                "vegetation_db": VEGETATION_DB if v.get("vegetation", {}).get("actif") else 0}
    return z


# ── Bilan de liaison ────────────────────────────────────────────────
def RF_phi(x):
    return phi(x)


def phi(x):
    return 0.5 * (1 + math.erf(x / math.sqrt(2)))


def bilan(p):
    """Rayon où la probabilité de dépasser la sensibilité vaut la couverture visée,
    avec le log-distance de la zone et un ombrage gaussien (mémoire, chapitre 2)."""
    ptx, sens, g = float(p["ptx"]), float(p["sensibilite"]), float(p["gain"])
    l_bat, sigma, n, pl0, d0 = float(p["perte_batiment"]) + float(p.get("vegetation", 0)), float(p["sigma"]), float(p["n"]), float(p["pl0"]), float(p["d0"])
    couv = float(p.get("couverture", 0.95))
    z = {0.9: 1.2816, 0.95: 1.6449, 0.99: 2.3263}.get(couv)
    if z is None:  # quantile de la loi normale par bissection
        lo, hi = 0.0, 5.0
        for _ in range(60):
            m = (lo + hi) / 2
            lo, hi = (m, hi) if phi(m) < couv else (lo, m)
        z = (lo + hi) / 2
    mcl = ptx - sens + g - l_bat           # perte tolérable en moyenne
    marge = z * sigma
    d = d0 * 10 ** ((mcl - marge - pl0) / (10 * n))
    d_sans = d0 * 10 ** ((mcl + l_bat - marge - pl0) / (10 * n))
    courbe = []
    dmax = max(3 * d, 0.5 * d_sans if d_sans < 3 * d else 3 * d)
    for i in range(1, 121):
        x = dmax * i / 120
        pl = pl0 + 10 * n * math.log10(x / d0)
        courbe.append([round(x, 1), round(phi((mcl - pl) / sigma), 4)])
    return {"mcl_db": round(mcl, 2), "marge_ombrage_db": round(marge, 2), "z": round(z, 4),
            "rayon_m": round(d, 1), "rayon_sans_batiment_m": round(d_sans, 1),
            "facteur_batiment": round(d_sans / d, 2) if d > 0 else None, "courbe": courbe,
            "etapes": [
                f"Perte tolérable : {ptx:g} − ({sens:g}) + {g:g} − {l_bat:g} = {mcl:.1f} dB",
                f"Marge d'ombrage pour {couv:.0%} : {z:.3f} × {sigma:g} = {marge:.1f} dB",
                f"Perte disponible pour la distance : {mcl:.1f} − {marge:.1f} = {mcl - marge:.1f} dB",
                f"Log-distance : PL(d) = {pl0:g} + 10 × {n:g} × log10(d / {d0:g} m)",
                f"d = {d0:g} × 10^(({mcl - marge:.1f} − {pl0:g}) / {10 * n:.1f}) = {d:.0f} m",
            ]}


# ── Coût et seuil de bascule ────────────────────────────────────────
def cout(p):
    g, cl, cc = float(p["passerelle_an"]), float(p["patient_lorawan_an"]), float(p["patient_4g_an"])
    ecart = cc - cl
    seuil = g / ecart if ecart > 0 else None
    courbe = []
    for n in [1, 2, 5, 10, 15, 20, 25, 30, 35, 40, 50, 60, 80, 100, 150, 200]:
        courbe.append({"patients": n, "lorawan_par_patient": round(g / n + cl), "g4_par_patient": round(cc)})
    return {"ecart_fcfa": round(ecart), "seuil_patients": round(seuil, 1) if seuil else None, "courbe": courbe,
            "etapes": [f"Écart par patient : {cc:,.0f} − {cl:,.0f} = {ecart:,.0f} FCFA/an".replace(",", " "),
                       (f"Une passerelle se paie dès que ses patients économisent son coût : "
                        f"N* = {g:,.0f} / {ecart:,.0f} ≈ {seuil:.1f} patients".replace(",", " ")) if seuil
                       else "La 4G n'est pas plus chère par patient : le LoRaWAN ne se justifie jamais"]}


def optimiser_jouet(p):
    """Petit exemple du modèle de placement, résolu par énumération : chaque site
    ouvert coûte g, chaque maille vue par un site ouvert passe en LoRaWAN si c'est moins cher."""
    g, cl, cc = float(p["passerelle_an"]), float(p["patient_lorawan_an"]), float(p["patient_4g_an"])
    mailles = p["mailles"]            # [{"nom": "A", "patients": 60, "sites": [1]}, ...]
    sites = sorted({s for m in mailles for s in m["sites"]})
    meilleurs = []
    for masque in range(1 << len(sites)):
        ouverts = {s for i, s in enumerate(sites) if masque >> i & 1}
        total, choix = g * len(ouverts), []
        for m in mailles:
            lora = bool(ouverts & set(m["sites"])) and cl < cc
            total += m["patients"] * (cl if lora else cc)
            choix.append({"maille": m["nom"], "voie": "LoRaWAN" if lora else "4G"})
        meilleurs.append({"sites_ouverts": sorted(ouverts), "cout_total": round(total), "choix": choix})
    meilleurs.sort(key=lambda x: x["cout_total"])
    return {"solutions": meilleurs, "optimum": meilleurs[0]}


# ── Simulations ns-3 en file d'attente ──────────────────────────────
TRAV = {}
FILE = []
VERROU = threading.Lock()


def nouvelle_simulation(p):
    j = {"id": uuid.uuid4().hex[:10], "etat": "en attente", "params": p, "cree": time.time(), "journal": [],
         "resultat": None}
    with VERROU:
        TRAV[j["id"]] = j
        FILE.append(j["id"])
    return j


def executer(j):
    p = j["params"]
    zone = p["zone"]
    dossier = TRAVAUX / j["id"]
    dossier.mkdir(parents=True, exist_ok=True)
    cfg = lire_config()
    z = cfg["zones"][zone]
    z["path_loss_exponent"] = float(p["n"])
    z["perte_reference_db"] = float(p["pl0"])
    z["shadowing_sigma_db"] = float(p["sigma"])
    z["gain_passerelle_dbi"] = float(p["gain"])
    z["interieur_perte_db"] = float(p["perte_batiment"])
    e = cfg["experiences"]["portee_v6"]
    e["balayage_gain_antenne_dbi"] = [float(p["gain"])]
    e["interieur_simule_db"] = float(p["perte_batiment"])
    e["balayer_densite_vegetation"] = False
    chemin_cfg = dossier / "config.json"
    json.dump(cfg, open(chemin_cfg, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    cmd = [PYTHON, str(RACINE / "orchestrateur" / "run_experiences.py"), "--config", str(chemin_cfg),
           "--ns3-dir", str(NS3), "--out", str(dossier), "--exp", "portee_v6", "--zones", zone,
           "--repetitions", str(int(p["repetitions"])), "--nb-noeuds", str(int(p["noeuds"])),
           "--shadow-bin", BINAIRE, "--jobs", str(int(p.get("jobs", 4)))]
    j["commande"] = " ".join(cmd[1:]).replace(str(RACINE) + "/", "")
    t0 = time.time()
    proc = subprocess.Popen(cmd, cwd=str(RACINE), stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True,
                            preexec_fn=(lambda: os.nice(15)) if p.get("public") else None)   # les visiteurs passent après la démonstration
    for ligne in proc.stdout:
        ligne = ligne.rstrip()
        if ligne:
            j["journal"].append(ligne)
            j["journal"] = j["journal"][-40:]
    proc.wait()
    if proc.returncode != 0:
        raise RuntimeError(f"orchestrateur : code {proc.returncode}")
    noeuds = sorted(glob.glob(str(dossier / "noeuds_portee_v6_*.csv")))
    if not noeuds:
        raise RuntimeError("aucun fichier de résultats par nœud")
    lignes = AP.lire_noeuds(noeuds)
    for r in lignes:          # une seule variante par travail : on regroupe sous la zone
        r["zone"] = r["zone_cle"]
    bandes, rayons = AP.analyser(lignes, cfg, [zone])
    r = rayons[0]
    # Rayon fiable du mémoire : probit sur les données par nœud, IC par bootstrap
    # sur les répétitions (analyse/rayon_fiable.py, main_probit).
    import random as _rnd
    seuil = float(cfg["methode"]["seuil_acceptabilite_pdr"])
    dh = AP.d_horizon_m(cfg)
    par_run = {}
    for l in lignes:
        if l["distance_m"] <= dh:
            par_run.setdefault(l["runNumber"], []).append((l["distance_m"], int(l["received"]), int(l["newSent"])))
    runs = list(par_run.values())
    j["journal"].append("Ajustement probit et bootstrap sur les répétitions...")
    pm, aa, ss = RF.ajuste_probit([q for pts in runs for q in pts])
    r95 = min(RF.rayon_probit(pm, aa, ss, seuil), dh)
    rng, boots = _rnd.Random(1), []
    nb = int(p.get("bootstrap", 200))
    for _ in range(nb):
        tir = [q for _ in runs for q in runs[rng.randrange(len(runs))]]
        boots.append(min(RF.rayon_probit(*RF.ajuste_probit(tir), seuil), dh))
    boots.sort()
    probit = {"plafond": round(pm, 4), "rayon_95_m": round(r95), "rayon_fiable_m": round(boots[int(0.025 * nb)]),
              "ic_haut_m": round(boots[int(0.975 * nb) - 1]), "bootstrap": nb,
              "courbe": [[round(d), round(pm * RF_phi((aa - math.log10(d)) / ss), 4)]
                         for d in [r["rayon_test_m"] * i / 80 for i in range(1, 81)]]}
    pas = max(1, len(lignes) // 900)
    ref = MEMOIRE["rayon_km"].get(str(int(float(p["gain"])))) if abs(float(p["perte_batiment"]) - 14.219) < 0.1 else None
    j["resultat"] = {
        "duree_s": round(time.time() - t0, 1),
        "probit": probit,
        "rayon_fiable_m": probit["rayon_fiable_m"],
        "rayon_bandes_m": r["rayon_fiable_m"], "limite": r["limite"], "critere": r["critere"],
        "seuil": r["seuil"], "repetitions": r["repetitions"], "rayon_test_m": r["rayon_test_m"],
        "noeuds_total": len(lignes),
        "echantillon": [[round(l["distance_m"]), round(l["taux"], 2)] for l in lignes[::pas]],
        "bandes": [{k: (None if isinstance(v, float) and math.isnan(v) else v) for k, v in b.items()
                    if k in ("d_centre_m", "d_min_m", "d_max_m", "noeuds", "taux_moyen", "ic95_bas", "p5", "frac_sous_seuil")}
                   for b in bandes if b["noeuds"] > 0],
        "reference_memoire_km": ref.get(zone) if ref else None,
        "analytique": bilan({**p, "vegetation": zones(cfg)[zone]["vegetation_db"], "ptx": cfg["radio"]["puissance_emission_dbm"],
                             "sensibilite": cfg["passerelle"]["sensibilite_dbm_sf7_a_sf12"][-1],
                             "d0": cfg["zones"][zone]["distance_reference_m"]})["rayon_m"],
    }


def boucle_file():
    while True:
        jid = None
        with VERROU:
            if FILE:
                jid = FILE.pop(0)
        if not jid:
            time.sleep(0.3)
            continue
        j = TRAV[jid]
        j["etat"] = "en cours"
        j["debut"] = time.time()
        try:
            executer(j)
            j["etat"] = "terminé"
        except Exception as e:
            j["etat"] = "échec"
            j["erreur"] = str(e)
            j["journal"].append(traceback.format_exc()[-600:])
        j["fin"] = time.time()


# ── Serveur HTTP ────────────────────────────────────────────────────
class Gestion(BaseHTTPRequestHandler):
    server_version = "stopmnt-console/1.0"

    def log_message(self, fmt, *a):
        pass

    def envoyer(self, code, corps, type_="application/json; charset=utf-8"):
        b = corps if isinstance(corps, bytes) else json.dumps(corps, ensure_ascii=False).encode()
        self.send_response(code)
        self.send_header("Content-Type", type_)
        self.send_header("Content-Length", str(len(b)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(b)

    def corps(self):
        n = int(self.headers.get("Content-Length") or 0)
        return json.loads(self.rfile.read(n) or b"{}")

    def do_GET(self):
        u = self.path.split("?")[0]
        if u == "/api/contexte":
            cfg = lire_config()
            return self.envoyer(200, {
                "zones": zones(cfg),
                "public": self.headers.get("X-Stopmnt-Public") == "1",
                "communes": {k: v["zone"] for k, v in cfg["cout"]["communes"].items() if not k.startswith("_")},
                "radio": {"ptx": cfg["radio"]["puissance_emission_dbm"],
                          "sensibilite": cfg["passerelle"]["sensibilite_dbm_sf7_a_sf12"][-1],
                          "gain": cfg["passerelle"]["gain_antenne_dbi"],
                          "perte_batiment": cfg["noeud"]["interieur"]["perte_dimensionnement_db"],
                          "frequence_mhz": cfg["radio"]["frequence_mhz"]},
                "pertes_batiment": [
                    {"libelle": "Aucune (pont dehors)", "db": 0},
                    {"libelle": "Tôle (Akanni et al.)", "db": 12},
                    {"libelle": "Bâtiment traditionnel, UIT-R P.2109 (mémoire)", "db": 14.219},
                    {"libelle": "Bâtiment thermiquement efficace, UIT-R P.2109", "db": 31},
                    {"libelle": "Chaume (Akanni et al.)", "db": 2.6}],
                # capacité avec récapitulatif : recalcul qui compte les six octets (config), et non 1 591 à 2 003 du mémoire
                "memoire": MEMOIRE | {"capacite_patients": MEMOIRE["capacite_patients"] | {"Mixte à récapitulatif": cfg["cout"]["optimisation"]["capacite_recap_par_zone"]}},
                "ns3": {"binaire": BINAIRE, "disponible": (NS3 / "ns3").exists()}})
        if u == "/api/simulations":
            with VERROU:
                l = sorted(TRAV.values(), key=lambda j: -j["cree"])[:20]
            return self.envoyer(200, [{k: v for k, v in j.items() if k != "journal"} | {"position": (FILE.index(j["id"]) + 1) if j["id"] in FILE else 0}
                                      for j in l])
        if u.startswith("/api/simulations/"):
            j = TRAV.get(u.rsplit("/", 1)[1])
            return self.envoyer(200, j) if j else self.envoyer(404, {"erreur": "inconnue"})
        fichier = STATIQUE / ("index.html" if u in ("/", "") else u.lstrip("/"))
        if fichier.resolve().is_relative_to(STATIQUE.resolve()) and fichier.is_file():
            types = {".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".woff2": "font/woff2", ".json": "application/json"}
            return self.envoyer(200, fichier.read_bytes(), types.get(fichier.suffix, "application/octet-stream"))
        self.envoyer(404, {"erreur": "introuvable"})

    def do_POST(self):
        u = self.path.split("?")[0]
        try:
            p = self.corps()
            if u == "/api/bilan":
                return self.envoyer(200, bilan(p))
            if u == "/api/cout":
                return self.envoyer(200, cout(p))
            if u == "/api/placement-jouet":
                return self.envoyer(200, optimiser_jouet(p))
            if u == "/api/simulations":
                n, r = int(p.get("noeuds", 400)), int(p.get("repetitions", 5))
                public = self.headers.get("X-Stopmnt-Public") == "1"   # posé par la vitrine pour les visiteurs
                nmax, rmax = (400, 30) if public else (2000, 100)
                p["bootstrap"] = min(int(p.get("bootstrap", 100)), 100 if public else 400)
                p["jobs"], p["public"] = min(int(p.get("jobs", 4)), 2 if public else 6), public
                if not (20 <= n <= nmax and 1 <= r <= rmax) or p.get("zone") not in zones(lire_config()):
                    return self.envoyer(400, {"erreur": f"paramètres hors bornes (20 à {nmax} ponts, 1 à {rmax} répétitions)"})
                if sum(1 for j in TRAV.values() if j["etat"] in ("en attente", "en cours") and (not public or j["params"].get("public"))) >= (2 if public else 6):
                    return self.envoyer(429, {"erreur": "file pleine, réessayer dans un instant"})
                return self.envoyer(201, nouvelle_simulation(p))
            self.envoyer(404, {"erreur": "introuvable"})
        except Exception as e:
            self.envoyer(400, {"erreur": str(e)})


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--port", type=int, default=8095)
    ap.add_argument("--hote", default="127.0.0.1")
    a = ap.parse_args()
    TRAVAUX.mkdir(parents=True, exist_ok=True)
    threading.Thread(target=boucle_file, daemon=True).start()
    print(f"Console STOP-MNT sur http://{a.hote}:{a.port}", flush=True)
    ThreadingHTTPServer((a.hote, a.port), Gestion).serve_forever()
