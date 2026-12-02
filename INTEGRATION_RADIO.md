# Intégration Radio Mohammed VI du Saint Coran

## Contrat du fournisseur de token
Le endpoint renvoie du texte de type `application/x-www-form-urlencoded` (et non du JSON), avec les champs `token`, `token_path` et `expires`. Le backend parse ces trois champs, valide le chemin et renvoie au frontend une réponse JSON `{ "url": "...m3u8?token=...", "expires": 123 }`.

## Configuration backend
Les valeurs par défaut du backend TypeScript sont déjà renseignées. Elles peuvent être remplacées par les variables d'environnement :

- `RADIO_STREAM_BASE`
- `RADIO_TOKEN_ENDPOINT`

Le token n'est jamais stocké dans le dépôt ni dans le navigateur en stockage persistant. L'endpoint `/api/radio/token` en demande un nouveau au fournisseur.

## Dépendance frontend
La dépendance `hls.js` a été ajoutée à `frontend/package.json`. Depuis le dossier `frontend`, exécuter `npm install` afin de mettre à jour `package-lock.json` puis `npm run build`.

## Lecteur
L'onglet Radio utilise HLS.js lorsqu'il est supporté et le lecteur HLS natif en repli (Safari). Le composant renouvelle le token toutes les cinq minutes et retente la lecture après trois secondes en cas d'erreur fatale. La lecture reste en pause si l'utilisateur la met manuellement en pause.

## Limite de validation
Le build du frontend et du backend doit être vérifié après `npm install` dans chaque dossier.
