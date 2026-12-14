# Contribuer

La plateforme de la démonstration tourne sur la machine du projet. On n'y touche pas : chacun développe dans son atelier.

## Démarrer

```bash
cd serveur
python3 atelier.py demarrer
source atelier.env
```

La première fois, comptez quelques minutes. L'atelier a ses propres ports, données, mots de passe et certificats.

| Partie | Dossier | Lancer dans l'atelier | Adresse |
|---|---|---|---|
| API et traitement des messages | `serveur/fastapi`, `serveur/worker` | `python3 atelier.py maj` après une modification | http://127.0.0.1:9000/docs |
| Plateforme du soignant | `serveur/web-source` | `npm install`, puis `npm run dev -- --port 9173` | http://127.0.0.1:9173 |
| Vue en direct | `serveur/vitrine` | `python3 vitrine.py --port 9097` | http://127.0.0.1:9097 |
| Console de dimensionnement | `simulation/console` | `python3 serveur.py --port 9095` (numpy requis) | http://127.0.0.1:9095 |
| Application mobile | `application` | Flutter, avec `--dart-define=API_BASE_URL=...` | téléphone ou émulateur |

Comptes d'essai : `serveur/.atelier/comptes.json`. Depuis un autre ordinateur, ouvrir un tunnel : `ssh -L 9443:127.0.0.1:9443 -L 9000:127.0.0.1:9000 -L 9173:127.0.0.1:9173 compte@machine`.

Toujours faire `source atelier.env` avant de lancer la plateforme ou la vue en direct : sans lui, ils visent les ports habituels, donc la démonstration si elle tourne sur la même machine.

Les ponts simulés, la télécommande et la passerelle LoRaWAN restent réservés à la machine de démonstration.

## Proposer une modification

1. Une branche par sujet : `git switch -c sujet-court`
2. Des commits courts, en français
3. `git push -u origin sujet-court`, puis une demande de fusion sur GitHub
4. Le responsable relit, essaie et fusionne. Personne ne pousse directement sur `main`.

## À ne jamais publier

Mots de passe, clés, jetons, certificats, adresses de machines, données de patients. Le dossier `serveur/.atelier/` est ignoré par git.
