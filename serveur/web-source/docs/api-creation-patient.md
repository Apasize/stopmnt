# Création d'un patient depuis la plateforme soignant

La plateforme a maintenant un parcours « Nouveau patient » (page Patients, bouton en haut à droite). Il appelle une route que le serveur n'a peut-être pas encore. Tant qu'elle manque, la plateforme affiche « Le serveur ne sait pas encore créer de patient » et n'enregistre rien.

## Route attendue

`POST /api/v1/admin/patients`, avec le jeton du soignant connecté.

Corps envoyé :

```json
{
  "prenom": "Gisèle",
  "nom": "Kpadonou",
  "email": "gisele.kpadonou@exemple.bj",
  "telephone": "+2290196123456",
  "departement": "atlantique",
  "commune": "ouidah",
  "password": "c3ht-7a6f-fqf9"
}
```

- `email` est en minuscules ; c'est l'identifiant de connexion du patient dans l'application mobile, qui se connecte déjà par `/auth/login`.
- `telephone` vaut `null` ou `+229` suivi de 8 ou 10 chiffres.
- `commune` vaut `null` hors du département Atlantique, ou si elle n'est pas renseignée. Les clés sont celles de `COMMUNES` dans `src/lib/metier.js`.
- `password` est un mot de passe provisoire de 14 signes, généré par la plateforme et remis au patient sur une fiche imprimée. Il n'est jamais réaffiché.

Réponse attendue : `201` avec au moins `{ "patient_id": "…" }`. La plateforme ouvre ensuite la fiche du patient avec `GET /admin/patients/{patient_id}`.

## Droits

- Médecin : seulement dans son département. La plateforme envoie toujours le département du médecin, mais le serveur doit le vérifier.
- Administrateur : tout département.
- Épidémiologiste : refusé.

## Erreurs que la plateforme sait afficher

| Code | Cas | Message affiché |
|---|---|---|
| 409 | adresse déjà utilisée par un compte | sous le champ email |
| 403 | médecin hors de son département | message général |
| 404 ou 405 | route absente | « le serveur ne sait pas encore créer de patient » |
| 422 | autre refus | le texte de `detail` s'il est une chaîne |

## Ce que la fiche du patient lit ensuite

L'encadré « Mise en route » s'affiche tant que le patient n'a envoyé aucune mesure :

- `date_inscription` et `email` dans `GET /admin/patients/{id}`, pour « Compte créé » et le rappel de l'identifiant ;
- `GET /admin/devices` : l'étape « Téléphone enregistré » est cochée si un appareil actif porte ce `patient_id`. Si un médecin n'a pas accès à cette route, l'étape reste simplement « en attente ».

## À décider plus tard

- Obliger le patient à changer le mot de passe provisoire à la première connexion dans l'application.
- Réinitialiser le mot de passe d'un patient depuis sa fiche, s'il a perdu la feuille.
- Associer un pont LoRaWAN à la création, pour les patients sans smartphone.
