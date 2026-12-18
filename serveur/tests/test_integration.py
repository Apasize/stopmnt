#!/usr/bin/env python3
"""
Tests d'integration du serveur STOP-MNT, sur le systeme deploye (Docker Compose).
A lancer sur le serveur. Les comptes de test sont crees puis supprimes.
Sortie : un resultat par test et resultats_tests.json.
"""
import json, os, ssl, statistics, subprocess, time, urllib.request, urllib.error, uuid
from concurrent.futures import ThreadPoolExecutor

os.chdir(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))   # les chemins partent de la racine du dépôt
BASE = "https://127.0.0.1/api/v1"
CTX = ssl._create_unverified_context()
R = []


def api(m, p, d=None, t=None):
    h = {"Content-Type": "application/json"}
    if t:
        h["Authorization"] = "Bearer " + t
    q = urllib.request.Request(BASE + p, method=m, headers=h, data=json.dumps(d).encode() if d is not None else None)
    try:
        with urllib.request.urlopen(q, context=CTX, timeout=20) as r:
            b = r.read()
            return r.status, json.loads(b) if b else None
    except urllib.error.HTTPError as e:
        b = e.read()
        try:
            return e.code, json.loads(b)
        except Exception:
            return e.code, b.decode(errors="ignore")


def sh(c):
    return subprocess.run(c, shell=True, capture_output=True, text=True).stdout.strip()


def sql(q):
    return subprocess.run("docker exec -i stopmnt-postgres sh -c 'psql -U $POSTGRES_USER -d $POSTGRES_DB -At'", shell=True, input=q + ";", capture_output=True, text=True).stdout.strip()


def ok(nom, cond, detail=""):
    R.append({"test": nom, "ok": bool(cond), "detail": str(detail)})
    print(("OK   " if cond else "ECHEC"), nom, detail, flush=True)


tag = uuid.uuid4().hex[:8]
ep, em1, em2 = f"pat{tag}@stopmnt-test.org", f"med{tag}@stopmnt-test.org", f"mex{tag}@stopmnt-test.org"
mdp = "Test-" + tag + "-Aa1!"
pid = None
try:
    ok("accès sans jeton refusé", api("GET", "/mesures/historique")[0] in (401, 403))
    c, r = api("POST", "/auth/register", {"email": ep, "password": mdp, "nom": "Test", "prenom": "Patient", "date_naissance": "1970-01-01", "departement": "atlantique", "telephone": "+22900000000"})
    pid = (r or {}).get("patient_id") if isinstance(r, dict) else None
    ok("inscription d'un patient", c == 201 and pid, c)
    c, r = api("POST", "/auth/login", {"email": ep, "password": "mauvais"})
    ok("mauvais mot de passe refusé", c == 401, c)
    c, r = api("POST", "/auth/login", {"email": ep, "password": mdp})
    tp = r.get("access_token") if isinstance(r, dict) else None
    ok("connexion du patient", c == 200 and tp, c)
    ms = {"capteur": "tensiometre", "timestamp_data": "2026-11-03T08:00:00Z", "mesures": {"systolique": 120, "diastolique": 80}}
    ok("mesure refusée sans dispositif enrôlé", api("POST", "/mesures", ms, tp)[0] == 403)
    c, enr = api("POST", "/auth/device/enroll", {}, tp)
    ok("enrôlement du dispositif : certificat délivré", c in (200, 201) and "certificate_pem" in enr, c)
    inv = {"capteur": "tensiometre", "timestamp_data": "2026-11-03T08:01:00Z", "mesures": {"systolique": 80, "diastolique": 120}}
    ok("tension incohérente refusée", api("POST", "/mesures", inv, tp)[0] == 422)
    for nom_f, cle in (("c.pem", "certificate_pem"), ("k.pem", "private_key_pem")):
        subprocess.run(f"docker exec -i stopmnt-mosquitto sh -c 'cat > /tmp/{nom_f}'", shell=True, input=enr[cle], text=True)
    ok("mesure enregistrée", api("POST", "/mesures", ms, tp)[0] == 201)
    mid = uuid.uuid4().hex
    m2 = dict(ms, mesure_id=mid)
    c1, r1 = api("POST", "/mesures", m2, tp)
    c2, r2 = api("POST", "/mesures", dict(m2, deferred=True), tp)
    n = sql(f"select count(*) from mesures_discretes where patient_id='{pid}' and mesure_uuid='{mid}'")
    ok("renvoi d'une mesure : aucun doublon", c1 == 201 and c2 == 201 and n == "1" and r2.get("doublon"), f"lignes={n}")
    # Récapitulatif quotidien : numéros 1 et 3 reçus, 2 manquant
    for sq in (1, 3):
        api("POST", "/mesures", dict(ms, mesure_id=f"rq-{tag}-{sq}", seq=sq), tp)
    c, rc = api("GET", "/mesures/recapitulatif", None, tp)
    ok("récapitulatif : 6 octets, le manquant est désigné", c == 200 and rc.get("taille_octets") == 6 and rc.get("manquants") == [2] and rc.get("octets_hex") == "000300000002", rc.get("octets_hex") if isinstance(rc, dict) else c)
    api("POST", "/mesures", dict(ms, mesure_id=f"rq-{tag}-2", seq=2, deferred=True), tp)
    c, rc = api("GET", "/mesures/recapitulatif", None, tp)
    ok("récapitulatif : après renvoi, plus rien ne manque", c == 200 and rc.get("manquants") == [], rc.get("octets_hex") if isinstance(rc, dict) else c)
    ok("oxymètre accepté", api("POST", "/mesures", {"capteur": "oxymetre", "timestamp_data": "2026-11-03T08:01:00Z", "mesures": {"spo2": 97}}, tp)[0] == 201)
    ok("nom de montre accepté", api("POST", "/mesures", {"capteur": "Oraimo Watch 2", "timestamp_data": "2026-11-03T08:02:00Z", "mesures": {"fc": 70}}, tp)[0] == 201)
    ok("nom de capteur malformé refusé", api("POST", "/mesures", {"capteur": "a'; DROP", "timestamp_data": "2026-11-03T08:02:00Z", "mesures": {}}, tp)[0] == 422)
    c, r = api("POST", "/mesures", {"capteur": "tensiometre", "timestamp_data": "2026-11-03T08:03:00Z", "mesures": {"systolique": 190, "diastolique": 125}}, tp)
    # Valeurs limites : chaque seuil, juste en dessous et dessus ; systolique ou diastolique suffit
    faux = []
    for v, attendu in (((159, 99), None), ((160, 95), "alerte"), ((179, 99), "alerte"), ((180, 95), "critique"), ((150, 100), "alerte"), ((150, 110), "critique"),
                       (.70, "critique"), (.71, "alerte"), (.80, "alerte"), (.81, None), (1.79, None), (1.80, "alerte"), (1.99, "alerte"), (2.0, "critique")):
        m = {"capteur": "tensiometre", "mesures": {"systolique": v[0], "diastolique": v[1]}} if isinstance(v, tuple) else {"capteur": "glucometre", "mesures": {"glycemie": v}}
        _, x = api("POST", "/mesures", dict(m, timestamp_data="2026-11-03T08:04:00Z"), tp)
        if not isinstance(x, dict) or (x.get("alerte") or {}).get("niveau") != attendu: faux.append((v, attendu, x))
    # L'application lit ses seuils ; une alerte qu'elle a déjà montrée n'est pas renvoyée, une plus grave l'est
    cs, x = api("GET", "/mesures/seuils", None, tp)
    if cs != 200 or x["diastolique"]["critique_haut"] != 110: faux.append(("seuils", cs))
    for sys_, loc in ((201, "critique"), (202, "alerte")):
        api("POST", "/mesures", {"capteur": "tensiometre", "timestamp_data": "2026-11-03T08:05:00Z", "mesures": {"systolique": sys_, "diastolique": 90}, "alerte_locale": loc}, tp)
    time.sleep(2); journal = sh("docker logs --since 30s stopmnt-worker 2>&1")
    if f"{pid} — HTA critique : 201" in journal or f"{pid} — HTA critique : 202" not in journal: faux.append("alerte locale")
    # Une seule alerte doit rester ouverte : le patient n'est prévenu que lorsque toutes sont prises en charge
    sql(f"delete from alertes where patient_id='{pid}' and id <> (select min(id) from alertes where patient_id='{pid}')")
    ok("valeur critique : alerte créée, seuils exacts", c == 201 and r.get("anomalie") and not faux, faux or r.get("alerte"))
    c, r = api("PUT", "/profil-medical/moi", {"groupe_sanguin": "O+", "antecedents": ["hta"], "maladies_chroniques": [], "traitements": []}, tp)
    ok("dossier médical : écriture", c == 200, c)
    c, r = api("GET", "/profil-medical/moi", t=tp)
    ok("dossier médical : lecture", c == 200 and r.get("groupe_sanguin") == "O+", c)
    # Medecins de test
    h = sh(f"""docker exec stopmnt-fastapi python -c "from services.auth_service import hacher_password as h;print(h('{mdp}'))" """)
    for e, dep in ((em1, "atlantique"), (em2, "littoral")):
        sql(f"insert into utilisateurs (email,password_hash,nom,prenom,role,departement) values ('{e}','{h}','Test','Med','medecin','{dep}')")
    t1 = api("POST", "/auth/login", {"email": em1, "password": mdp})[1]["access_token"]
    t2 = api("POST", "/auth/login", {"email": em2, "password": mdp})[1]["access_token"]
    ok("patient : pas d'accès aux routes médecin", api("GET", f"/mesures/patient/{pid}", t=tp)[0] == 403)
    ok("médecin du département : lecture permise", api("GET", f"/mesures/patient/{pid}", t=t1)[0] == 200)
    ok("médecin d'un autre département : mesures refusées", api("GET", f"/mesures/patient/{pid}", t=t2)[0] == 403)
    ok("médecin d'un autre département : dossier refusé", api("GET", f"/profil-medical/patient/{pid}", t=t2)[0] == 403)
    # Périmètre : la liste et la fiche d'identité s'arrêtent au département du médecin
    c1l, l1 = api("GET", "/admin/patients?limite=500", t=t1)
    c2l, l2 = api("GET", "/admin/patients?limite=500", t=t2)
    ok("liste des patients : limitée au département du médecin",
       c1l == 200 and c2l == 200 and pid in [x["patient_id"] for x in l1] and {x["departement"] for x in l1} == {"atlantique"}
       and pid not in [x["patient_id"] for x in l2] and {x["departement"] for x in l2} <= {"littoral"}, f"{len(l1)} et {len(l2)} patients")
    ok("liste des patients : autre département demandé, refusé", api("GET", "/admin/patients?departement=atlantique", t=t2)[0] == 403)
    ok("fiche d'identité : permise dans le département, refusée ailleurs",
       api("GET", f"/admin/patients/{pid}", t=t1)[0] == 200 and api("GET", f"/admin/patients/{pid}", t=t2)[0] == 403)
    c, r = api("GET", "/alertes", t=t1)
    al = [a for a in (r or []) if a.get("patient_id") == pid] if c == 200 else []
    ok("alerte visible par le médecin du département", al, len(al))
    if al:
        # Seuils réglés par le médecin du patient : appliqués à la mesure suivante, refusés à un autre département
        u = f"/admin/patients/{pid}/seuils"; d0 = api("GET", u, None, t1)[1]["defaut"]; neuf = json.loads(json.dumps(d0)); neuf["systolique"] = {"alerte_haut": 140, "critique_haut": 150}
        inverse = json.loads(json.dumps(d0)); inverse["systolique"] = {"alerte_haut": 180, "critique_haut": 160}
        seuils_ok = api("PUT", u, neuf, t2)[0] == 403 and api("PUT", u, inverse, t1)[0] == 422 and api("PUT", u, neuf, t1)[0] == 200
        _, x = api("POST", "/mesures", {"capteur": "tensiometre", "timestamp_data": "2026-11-03T08:06:00Z", "mesures": {"systolique": 151, "diastolique": 80}}, tp)
        seuils_ok = seuils_ok and (x.get("alerte") or {}).get("niveau") == "critique" and api("PUT", u, d0, t1)[1]["personnalises"] is False
        sql(f"delete from alertes where patient_id='{pid}' and id <> {al[0]['id']}")
        ok("autre département : acquittement refusé ; seuils du patient réglés par son médecin", seuils_ok and api("PUT", f"/alertes/{al[0]['id']}/acquitter", t=t2)[0] == 403)
        ok("médecin du département : acquittement", api("PUT", f"/alertes/{al[0]['id']}/acquitter", t=t1)[0] == 200)
        _, mienne = api("GET", "/alertes/mes-alertes", t=tp)
        ok("prise en charge : le patient voit que son alerte a été vue", any(a["id"] == al[0]["id"] and a["vue_le"] for a in mienne), "")
        time.sleep(2)
        ok("prise en charge : message au patient traité par le worker", "Prise en charge : patient " + al[0]["patient_id"] in sh("docker logs --since 30s stopmnt-worker 2>&1"), "")
    # Limite de debit de Nginx
    with ThreadPoolExecutor(20) as p:
        cs = list(p.map(lambda i: api("GET", "/auth/me", t=tp)[0], range(300)))
    public = sh("curl -s -m 8 -o /dev/null -w '%{http_code}' -H 'Host: 127.0.0.1' https://votre-machine.ts.net/api/v1/auth/me")
    ok("Nginx : les rafales sont limitées, la plateforme est fermée depuis l'adresse publique", (429 in cs or 503 in cs) and public in ("421", "000"), {"public": public, **{x: cs.count(x) for x in set(cs)}})
    time.sleep(40)
    # Charge sur l'API, derriere Nginx dont la limite par client ne s'applique pas ici.
    def une(i):
        d = json.dumps({"capteur": "tensiometre", "timestamp_data": "2026-11-03T09:00:00Z", "mesures": {"systolique": 120, "diastolique": 80}, "mesure_id": uuid.uuid4().hex}).encode()
        q = urllib.request.Request("http://127.0.0.1:8000/api/v1/mesures", method="POST", data=d, headers={"Content-Type": "application/json", "Authorization": "Bearer " + tp})
        t0 = time.time()
        try:
            with urllib.request.urlopen(q, timeout=30) as r:
                c = r.status
        except urllib.error.HTTPError as e:
            c = e.code
        return c, (time.time() - t0) * 1000
    t0 = time.time()
    with ThreadPoolExecutor(20) as p:
        res = list(p.map(une, range(1000)))
    du = time.time() - t0
    lat = sorted(x[1] for x in res)
    err = sum(1 for x in res if x[0] != 201)
    det = {"requetes": len(res), "concurrence": 20, "erreurs": err, "debit_par_s": round(len(res) / du, 1), "p50_ms": round(lat[len(lat) // 2], 1), "p95_ms": round(lat[int(.95 * len(lat))], 1), "p99_ms": round(lat[int(.99 * len(lat))], 1)}
    ok("charge : 1 000 envois directs à l'API", err == 0, det)
    # Deconnexion
    ok("avant déconnexion : jeton valable", api("GET", "/auth/me", t=tp)[0] == 200)
    ok("déconnexion", api("POST", "/auth/logout", t=tp)[0] == 200)
    ok("après déconnexion : jeton refusé", api("GET", "/auth/me", t=tp)[0] == 401)
    # MQTT : ecriture puis panne d'InfluxDB
    _q = lambda m: f"""docker exec stopmnt-influxdb sh -c 'influx query --hide-headers "from(bucket:\\"physiological_data\\") |> range(start:-30m) |> filter(fn:(r)=>r.patient_id==\\"{pid}\\" and r.valeur_test==\\"{m}\\" or r.patient_id==\\"{pid}\\") |> count()"'"""
    def pub(v):
        r = subprocess.run(f"""docker exec stopmnt-mosquitto mosquitto_pub -h localhost -p 8883 --cafile /mosquitto/certs/ca.crt --cert /tmp/c.pem --key /tmp/k.pem --insecure -q 1 -t stopmnt/atlantique/{pid}/continu/ppg -m '{{"mesures": {{"fc": {v}, "spo2": 98}}}}'""", shell=True, capture_output=True, text=True)
        return r.returncode, r.stderr[:120]
    def compte():
        o = sh(f"""docker exec stopmnt-influxdb sh -c 'influx query --raw "from(bucket:\\"physiological_data\\") |> range(start:-30m) |> filter(fn:(r)=>r.patient_id==\\"{pid}\\" and r._field==\\"fc\\") |> count()"' """)
        vals = [l.split(",")[-3] if False else l for l in o.splitlines() if l and not l.startswith("#") and "_value" not in l]
        import csv, io
        tot = 0
        for row in csv.reader(io.StringIO("\n".join(o.splitlines()))):
            pass
        rows = [r for r in csv.reader(io.StringIO(o)) if r and not r[0].startswith("#")]
        if len(rows) >= 2:
            i = rows[0].index("_value")
            tot = sum(int(r[i]) for r in rows[1:])
        return tot
    print(pub(71)); time.sleep(4)
    n1 = compte()
    ok("MQTT : message écrit dans InfluxDB", n1 >= 1, n1)
    sh("docker stop stopmnt-influxdb"); time.sleep(2)
    print(pub(72), pub(73)); time.sleep(6)
    sh("docker start stopmnt-influxdb"); time.sleep(25)
    n2 = compte()
    ok("MQTT : messages reçus pendant une panne d'InfluxDB non perdus", n2 >= n1 + 2, f"avant={n1} apres={n2}")
    # Liste d'accès : le pont ne publie que sous son propre patient
    r = subprocess.run("""docker exec stopmnt-mosquitto mosquitto_pub -V mqttv5 -h localhost -p 8883 --cafile /mosquitto/certs/ca.crt --cert /tmp/c.pem --key /tmp/k.pem --insecure -q 1 -t stopmnt/atlantique/ATL-00000/continu/ppg -m '{"mesures": {"fc": 30}}'""", shell=True, capture_output=True, text=True)
    ok("MQTT : publication au nom d'un autre patient refusée", "Not authorized" in (r.stderr + r.stdout), (r.stderr + r.stdout).strip()[:80])
    # Révocation : l'API refuse, et le worker rejette le flux MQTT du pont révoqué
    _, rl = api("POST", "/auth/login", {"email": ep, "password": mdp})
    tr = rl.get("access_token") if isinstance(rl, dict) else None   # le jeton tp a été révoqué par la déconnexion
    cr, _ = api("POST", "/auth/device/revoke", {}, tr)
    ok("révocation : mesure HTTPS refusée", cr == 200 and api("POST", "/mesures", dict(ms, mesure_id=uuid.uuid4().hex), tr)[0] == 403, cr)
    time.sleep(12)   # cache du registre dans le worker : 10 s
    n3 = compte()
    pub(55); time.sleep(6)
    n4 = compte()
    ok("révocation : flux MQTT du pont révoqué non écrit", n4 == n3, f"avant={n3} apres={n4}")
    # Voie LoRaWAN : le connecteur remet des trames, le serveur sait à quel patient est chaque pont
    cle = next((l.split("=", 1)[1].strip() for l in open(".env") if l.startswith("LORAWAN_CLE=")), "")
    eui = uuid.uuid4().hex[:16]; sql(f"insert into ponts_lorawan(dev_eui, patient_id) values ('{eui}', '{pid}')")

    def trame(hexa, k=cle, d=eui):
        q = urllib.request.Request("http://127.0.0.1:8000/api/v1/lorawan/mesures", method="POST", data=json.dumps({"dev_eui": d, "octets_hex": hexa, "rssi": -90, "snr": 5, "sf": 9}).encode(),
                                   headers={"Content-Type": "application/json", "X-Cle-Connecteur": k})
        try:
            with urllib.request.urlopen(q, timeout=10) as r:
                return r.status, json.load(r)
        except urllib.error.HTTPError as e:
            return e.code, None
    ok("LoRaWAN : trame refusée sans la clé du connecteur", trame("01f40180524a0000", k="")[0] == 403 and trame("01f40180524a0000", k="x")[0] == 403)
    ok("LoRaWAN : pont inconnu refusé", trame("01f40180524a0000", d="0" * 16)[0] == 403)
    ok("LoRaWAN : trame mal formée ou incohérente refusée", trame("01f401")[0] == 422 and trame("01f4097a7a7a0000")[0] == 422 and trame("01f40150784a0000")[0] == 422)
    c1r, r1r = trame("01f40180524a0000"); c2r, r2r = trame("01f40180524a0000")
    ok("LoRaWAN : mesure de 8 octets enregistrée, une seule fois", c1r == 201 and not r1r["anomalie"] and r2r.get("doublon")
       and sql(f"select voie||(mesures->>'systolique') from mesures_discretes where patient_id='{pid}' and seq=500") == "lorawan128")
    c3r, r3r = trame("01f501c079600000")
    ok("LoRaWAN : valeur critique, alerte créée", c3r == 201 and (r3r.get("alerte") or {}).get("niveau") == "critique")
    sql(f"update ponts_lorawan set actif=false where dev_eui='{eui}'")
    ok("LoRaWAN : pont révoqué refusé", trame("01f60180524a0000")[0] == 403)
    # Sauvegarde et restauration
    sh("docker exec stopmnt-backup /backup/backup.sh")
    d = sh("ls -t data/backups/postgres_*.dump | head -1")
    n_ref = sql("select count(*) from mesures_discretes")
    sql("drop database if exists restau_test"); sql("create database restau_test")
    sh(f"docker exec -i stopmnt-postgres sh -c 'pg_restore -U $POSTGRES_USER -d restau_test --no-owner' < {d}")
    n_res = sh("""docker exec stopmnt-postgres sh -c 'psql -U $POSTGRES_USER -d restau_test -Atc "select count(*) from mesures_discretes"' """)
    sql("drop database if exists restau_test")
    ok("sauvegarde restaurée : même nombre de mesures", n_res == n_ref and n_ref != "", f"base={n_ref} restaurée={n_res}")
finally:
    sql("delete from utilisateurs where email like '%@stopmnt-test.org'")
    for ancien in sql("select patient_id from patients where email like '%@stopmnt-test.org'").split():
        for t in ("mesures_discretes", "alertes", "device_registry", "profil_medical", "audit_logs", "recapitulatifs"):
            sql(f"delete from {t} where patient_id='{ancien}'")
        sql(f"delete from patients where patient_id='{ancien}'")
    if False:
        for t in ("mesures_discretes", "alertes", "device_registry", "profil_medical", "audit_logs", "recapitulatifs"):
            sql(f"delete from {t} where patient_id='{pid}'")
        sql(f"delete from patients where patient_id='{pid}'")
    sql(f"delete from utilisateurs where email in ('{em1}','{em2}')")
    json.dump(R, open("resultats_tests.json", "w"), ensure_ascii=False, indent=1)
    print(sum(x["ok"] for x in R), "réussis sur", len(R))
