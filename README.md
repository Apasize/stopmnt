# STOP-MNT : architecture IoMT pour la collecte des données de prévention des MNT

Code source associé au mémoire de master de Phoris Andy AGBOZOGNIGBE, Institut de Formation et de Recherche en Informatique (IFRI), Université d'Abomey-Calavi, 2026 : *Conception d'une architecture IoMT pour la collecte des données utiles à la prévention des MNT en environnement à ressources limitées : application au projet STOP-MNT*. Encadrement : Dr Lionel METONGNON et Dr Ratheil HOUNDJI.

| Dossier | Contenu | Chapitre du mémoire |
|---|---|---|
| `simulation/` | Simulation LoRaWAN sous ns-3.48, bilans cellulaires, modèle de coût, optimisation du placement des passerelles ; console de dimensionnement (`console/`) | 2 et 3 |
| `serveur/` | Centre du prototype : FastAPI, PostgreSQL, InfluxDB, Redis, Mosquitto, Nginx, Grafana, sauvegarde, sous Docker Compose ; tests d'intégration | 4 |
| `application/` | Application mobile Flutter pour Android : acquisition BLE, lecture de Health Connect, file d'attente hors connexion | 4 |

Chaque dossier a son propre README. Aucun secret n'est versionné : les mots de passe, jetons, clés privées et certificats sont à générer localement (voir `serveur/.env.example` et `serveur/certs/regenerate.sh`).

Pour développer sans toucher à une plateforme en service : [`CONTRIBUER.md`](CONTRIBUER.md).

## Ajouts postérieurs au dépôt du mémoire (décembre 2026)

Ces éléments ne figurent pas dans le mémoire et le prolongent.

| Ajout | Où |
|---|---|
| Voie LoRaWAN sur matériel (clé LA66, passerelle LPS8v2, ChirpStack) et récapitulatif quotidien de 6 octets par radio | `serveur/lorawan/`, `serveur/demo/pont_radio.py` |
| Seuils d'alerte réglés par le médecin, comparés dans le pont, dans l'application et au serveur | `serveur/fastapi/services/alerte_service.py`, `application/lib/core/services/seuils.dart` |
| Vérification avant démonstration, mesure de la perte d'un mur avec la clé radio | `serveur/demo/verifier.py`, `serveur/demo/mesure_radio.py` |
| Plateforme du soignant (source) | `serveur/web-source/` |
| Vue en direct publique et anonymisée | `serveur/vitrine/` |
| Console de dimensionnement par étapes | `simulation/console/` |

Essais LoRaWAN menés à quelques mètres : ils valident la chaîne, pas la portée. Aucun patient réel.
