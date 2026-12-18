#!/usr/bin/env python3
"""
Mesures radio avec la clé LA66 et la passerelle : combien un mur fait perdre, et si la liaison tient dans le temps.

  python3 mesure_radio.py serie "maison" exterieur 80 30      # 30 trames : lieu, exterieur ou interieur, distance en m, nombre
  python3 mesure_radio.py serie "maison" interieur 80 30      # même endroit, de l'autre côté du mur
  python3 mesure_radio.py serie "marché" exterieur 2500 10 loin   # longue portée : SF12, 10 trames au plus (limite légale d'émission)
  python3 mesure_radio.py bilan                           # moyennes, perte des murs, tenue dans le temps
  python3 mesure_radio.py veille                          # une trame ; lancée toutes les 10 minutes par un minuteur

Chaque trame est confirmée. La clé mesure la puissance de l'accusé qui lui revient (marche sans Wi-Fi) ;
la passerelle mesure celle de la trame montante (si l'ordinateur la joint). Port 3 : aucune mesure de patient créée.
"""
import csv, json, math, statistics as st, sys, time
from datetime import datetime
from pathlib import Path

ICI = Path(__file__).resolve().parent; sys.path.insert(0, str(ICI))
DOSSIER = ICI.parent / "data" / "mesures_radio"; CLE = DOSSIER / "cle.csv"; GW = DOSSIER / "passerelle.csv"
MEMOIRE_DB = 14.2        # perte des bâtiments retenue par le mémoire (UIT-R P.2109, bâtiment traditionnel)
NOM = {"dehors": "extérieur", "dedans": "intérieur"}; COTE = {"exterieur": "dehors", "extérieur": "dehors", "interieur": "dedans", "intérieur": "dedans", "dehors": "dehors", "dedans": "dedans"}
TROP_PRES = -45          # au-dessus, la clé et la passerelle sont trop proches : la mesure n'apprend rien sur un mur


def noter(lieu, cote, distance, r):
    DOSSIER.mkdir(parents=True, exist_ok=True); neuf = not CLE.exists()
    with CLE.open("a", newline="") as f:
        w = csv.writer(f)
        if neuf:
            w.writerow(["t", "date", "lieu", "cote", "distance_m", "emise", "accuse", "rssi_accuse_dbm"])
        w.writerow([f"{time.time():.1f}", datetime.now().isoformat(timespec="seconds"), lieu, cote, distance, int(r["emis"]), int(r["accuse"]), r.get("rssi") if r.get("rssi") is not None else ""])


def envoyer(n, lieu, cote, distance, pause=2.5, dire=True, loin=False):
    import pont_radio
    try:
        rad = pont_radio.Radio()
    except (pont_radio.Absente, OSError) as e:
        sys.exit(f"Radio indisponible : {e}")
    if not rad.inscrite() and not rad.rejoindre():
        noter(lieu, cote, distance, {"emis": False, "accuse": False}); sys.exit("La clé n'arrive pas à s'inscrire : passerelle éteinte ou hors de portée")
    if loin:
        rad.at("AT+DR=0")          # SF12 : le réglage qui porte le plus loin, celui du rayon calculé dans le mémoire
    perdus = 0
    for k in range(1, n + 1):
        if not rad.inscrite():      # alimentation coupée, par exemple par la mise en veille : elle ne peut plus rien envoyer
            rad.fermer(); sys.exit("La clé a perdu son inscription : revenir près de la passerelle, appuyer sur Partir, et garder l'ordinateur allumé")
        r = rad.envoyer(3, b"\x00", True); noter(lieu, cote, distance, r); perdus = 0 if r["accuse"] else perdus + 1
        if perdus >= 6:
            rad.fermer(); sys.exit(f"Aucune réponse sur {perdus} envois : trop loin ou trop d'obstacles ici. C'est un résultat, il est noté")
        if dire:
            print(f"  {k:>3}/{n}  " + (f"accusé reçu à {r['rssi']} dBm" if r["accuse"] else "pas d'accusé" if r["emis"] else "non émise"), flush=True)
        if k < n:
            time.sleep(pause)
    if loin:
        rad.at("AT+DR=5")
    rad.fermer()


def marche(duree=5400):
    """Pendant qu'on s'éloigne : un envoi toutes les 8 s (moins de 1 % d'émission), et la puissance de la réponse."""
    import pont_radio
    rad = pont_radio.Radio()
    if not rad.inscrite() and not rad.rejoindre():
        sys.exit("La clé n'arrive pas à s'inscrire : se rapprocher de la passerelle")
    f = DOSSIER / "marche.csv"; fin = time.time() + duree
    while time.time() < fin:
        t = time.time()
        if not rad.inscrite():
            rad.fermer(); sys.exit("La clé a perdu son inscription : revenir près de la passerelle et appuyer sur Partir")
        r = rad.envoyer(3, b"\x00", True)
        with f.open("a") as g:
            g.write(f"{t:.1f},{int(r['accuse'])},{r['rssi'] if r['rssi'] is not None else ''}\n")
        print("SIGNAL", r["rssi"] if r["accuse"] and r["rssi"] is not None else "rien", flush=True)
        time.sleep(max(0, 8 - (time.time() - t)))


def lire(f):
    return list(csv.DictReader(f.open())) if f.exists() else []


def bilan():
    L, G = lire(CLE), lire(GW)
    if not L:
        sys.exit("Aucune mesure")
    T = [(float(g["t"]), float(g["rssi"]), float(g["snr"])) for g in G if g["port"] == "3" and g["rssi"] not in ("", "None")]
    groupes = {}
    for x in L:
        g = groupes.setdefault((x["lieu"], x["cote"], x["distance_m"]), {"n": 0, "ok": 0, "bas": [], "haut": []}); t = float(x["t"])
        g["n"] += int(x["emise"]); g["ok"] += int(x["accuse"])
        if x["rssi_accuse_dbm"]:
            g["bas"].append(float(x["rssi_accuse_dbm"]))
        v = [r for a, r, _ in T if -8 < a - t < 2]
        if v:
            g["haut"].append(v[-1])
    m = lambda l: f"{st.mean(l):.1f} ± {st.stdev(l):.1f}" if len(l) > 1 else f"{l[0]:.1f}" if l else ""
    print(f"{'Lieu':<24}{'Côté':<11}{'Distance':>9}{'Trames':>8}{'Accusés':>9}{'Clé, dBm':>16}{'Passerelle, dBm':>18}")
    for (lieu, cote, d), g in groupes.items():
        print(f"{lieu[:23]:<24}{NOM[cote]:<11}{d + ' m':>9}{g['n']:>8}{(100 * g['ok'] / g['n'] if g['n'] else 0):>8.0f}%{m(g['bas']):>16}{m(g['haut']):>18}")
    print()
    for (lieu, cote, d), a in groupes.items():
        b = groupes.get((lieu, "dedans", d))
        if cote != "dehors" or not b:
            continue
        for nom, k in (("par la clé", "bas"), ("par la passerelle", "haut")):
            x, y = a[k], b[k]
            if len(x) < 10 or len(y) < 10:
                print(f"{lieu}, {nom} : 10 trames reçues au minimum de chaque côté ({len(x)} à l'extérieur, {len(y)} à l'intérieur)"); continue
            p = st.mean(x) - st.mean(y); e = 1.96 * math.sqrt(st.variance(x) / len(x) + st.variance(y) / len(y))
            print(f"{lieu}, {d} m, {nom} : le bâtiment fait perdre {p:.1f} dB (± {e:.1f}), contre {MEMOIRE_DB} dB dans le mémoire")
            if st.mean(x) > TROP_PRES:
                print("   trop près de la passerelle : s'éloigner et recommencer")
            if b["ok"] < .9 * b["n"]:
                print("   des trames sont perdues à l'intérieur : la vraie perte est sans doute plus grande")
    print("\nUn seul bâtiment ne fait pas une campagne : le dire en présentant ce chiffre.")


def portee():
    """Un point par lieu mesuré à l'extérieur, du plus proche au plus lointain."""
    g = {}
    for x in lire(CLE):
        if x["emise"] == "1" and x["cote"] == "dehors" and x["distance_m"].isdigit() and not x["lieu"].startswith("essai"):
            g.setdefault((x["lieu"], int(x["distance_m"])), []).append(x)
    l = []
    for (lieu, d), v in g.items():
        if len(v) < 5:
            continue
        v = v[-30:]; r = [float(x["rssi_accuse_dbm"]) for x in v if x["rssi_accuse_dbm"]]
        l.append({"lieu": lieu, "distance": d, "envois": len(v), "recus": sum(int(x["accuse"]) for x in v), "moyenne": round(st.mean(r), 1) if r else None})
    return sorted(l, key=lambda x: x["distance"])


def stable(v):
    """Faux si le niveau change en cours de série : on a bougé, ou quelqu'un est passé. La série ne vaut alors rien."""
    if len(v) < 10:
        return True
    saut = max(abs(st.mean(v[:k]) - st.mean(v[k:])) for k in range(5, len(v) - 4))
    return saut < 7 and st.stdev(v) < 6


def mur(lieu, distance):
    """Ce que la page « Perte d'un mur » affiche : les deux côtés, puis la différence."""
    r = {"memoire": MEMOIRE_DB}
    for cote in ("dehors", "dedans"):
        l = [x for x in lire(CLE) if (x["lieu"], x["cote"], x["distance_m"]) == (lieu, cote, str(distance))][-30:]; v = [float(x["rssi_accuse_dbm"]) for x in l if x["rssi_accuse_dbm"]]
        r[cote] = {"trames": sum(int(x["emise"]) for x in l), "recues": len(v), "moyenne": round(st.mean(v), 1) if v else None, "v": v, "stable": stable(v)}
    a, b = r["dehors"].pop("v"), r["dedans"].pop("v")
    if len(a) >= 10 and len(b) >= 10:
        r["perte"] = round(st.mean(a) - st.mean(b), 1); r["marge"] = round(1.96 * math.sqrt(st.variance(a) / len(a) + st.variance(b) / len(b)), 1)
    r["trop_pres"] = bool(a) and st.mean(a) > TROP_PRES
    return r


if __name__ == "__main__":
    a = sys.argv[1:] or ["aide"]
    if a[0] == "serie" and len(a) >= 5 and a[2] in COTE:
        loin = "loin" in a[5:]; a[2] = COTE[a[2]]; n = min(int(a[4]), 10 if loin else 200); print(f"{n} trames, {a[1]}, {NOM[a[2]]}, {a[3]} m, environ {n * 5 // 60 + 1} min"); envoyer(n, a[1], a[2], str(int(a[3])), loin=loin); print(); bilan()
    elif a[0] == "bilan":
        bilan()
    elif a[0] == "marche":
        marche()
    elif a[0] == "veille":
        envoyer(1, "liaison fixe", "dedans", "?", dire=False)
    else:
        print(__doc__)
