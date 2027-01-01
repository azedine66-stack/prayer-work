# Prayer App — intégration AlAdhan, Open-Meteo et Radio Mohammed VI

## Changements inclus

- Horaires quotidiens et calendrier mensuel fournis par l'API AlAdhan, méthode `21` (Morocco), école `0`.
- Catalogue local de villes marocaines avec coordonnées, partagé par les horaires et la météo.
- Horaires AlAdhan par défaut et calendriers mensuels Habous locaux en source alternative.
- Correction manuelle de la date hijri de `-2` à `+2` jours dans les paramètres.
- Module météo Open-Meteo : météo actuelle, maximum/minimum du jour, humidité, vent, direction, et température horaire rapprochée des heures de prière. Actualisation toutes les 30 minutes et au changement de ville.
- Onglet Radio Mohammed VI du Saint Coran : HLS.js, token obtenu côté backend, renouvellement au plus tard toutes les 5 minutes et avant l'expiration annoncée, reconnexion après 3 secondes, volume et indicateur LIVE.
- Les nouvelles interfaces météo et radio sont disponibles en français, anglais et arabe.

## Radio : format de la réponse EasyBroadcast

Le backend accepte la réponse `application/x-www-form-urlencoded` / texte de la forme :

`token=...&token_path=%2Flive%2Fradio_med_VI&expires=...`

Le token d'exemple fourni pendant la conversation n'est pas stocké dans le projet. L'endpoint `GET /api/radio/token` interroge le service EasyBroadcast à chaque demande et renvoie au navigateur l'URL HLS signée, le chemin d'autorisation et l'expiration. Le lecteur n'enregistre pas le token dans le stockage local.

Le lecteur HLS ajoute également le token aux requêtes de playlists/segments enfants qui se trouvent sous le `token_path`, si le serveur CDN l'exige.

## Configuration backend

Le backend TypeScript accepte les variables d'environnement suivantes (valeurs par défaut indiquées) :

- `ALADHAN_BASE_URL=https://api.aladhan.com/v1`, `ALADHAN_METHOD=21`, `ALADHAN_SCHOOL=0`
- `RADIO_STREAM_BASE=https://cdn.live.easybroadcast.io/live/radio_med_VI/chunks.m3u8`
- `RADIO_TOKEN_ENDPOINT=https://token.easybroadcast.io/all`
- `APP_CORS_ALLOWED_ORIGINS=http://localhost:5173`

Le frontend appelle les routes relatives `/api/*`. En développement, Vite les relaie vers `http://localhost:8080`; pour un backend distant, définir `VITE_API_URL` dans un fichier `.env` du dossier `frontend`.

## Déploiement sur Vercel

Le dépôt est configuré pour un déploiement Vercel monodomaine :

- Le build Vite produit `frontend/dist`.
- Le build racine copie le frontend compilé dans `dist`, le répertoire de sortie attendu par Vercel.
- Le build compile aussi le backend TypeScript dans `backend/dist`, importé par la fonction serverless ESM `api/index.mjs`.
- Les routes `/api/*` sont réécrites vers cette fonction Express; les données Habous sont incluses avec `functions.includeFiles`.
- Les fichiers Habous locaux sont inclus dans le déploiement.
- Le frontend utilise les routes relatives `/api/*` sans `VITE_API_URL`.

Importer le dépôt directement dans Vercel avec les paramètres par défaut du fichier `vercel.json`. Pour les domaines personnalisés ou les prévisualisations, aucune origine CORS n’est nécessaire lorsque frontend et API sont servis sous le même domaine.

Les variables optionnelles restent celles décrites ci-dessus (`ALADHAN_BASE_URL`, `RADIO_STREAM_BASE`, `RADIO_TOKEN_ENDPOINT`, etc.).

HLS.js est chargé depuis jsDelivr (`hls.js@1.6.15`) dans `frontend/index.html`; une connexion internet est nécessaire pour charger cette bibliothèque, comme pour les API météo et horaires.

## Lancement local

Backend (Node.js 22.19+ ou 24.6+, npm) :

```powershell
cd backend
npm install
npm run dev
```

Les scripts backend activent le magasin de certificats système et ajoutent le certificat Sectigo fourni dans `backend/certs/` (`--use-system-ca` et `NODE_EXTRA_CA_CERTS`). La vérification TLS reste activée.

Frontend (Node.js 20+ et npm) :

```powershell
cd frontend
npm install
npm run dev
```

Laisser le backend démarré dans un autre terminal pendant l’utilisation du frontend. Le proxy Vite transmet les appels `/api/*` au backend local sur le port `8080`; sans lui, Vite renverrait sa page HTML et le navigateur signalerait une erreur JSON `Unexpected token '<'`.

## Limites et vérifications à effectuer au premier lancement

- AlAdhan méthode 21 applique la méthode marocaine de calcul, mais ne garantit pas une concordance minute par minute avec chaque calendrier mensuel publié par le Ministère des Habous.
- Les données Habous sont chargées depuis les fichiers mensuels fournis, avec synchronisation validée en arrière-plan.
- La réponse de token fournie confirme le format de paramètres. Le lecteur devra être testé depuis le navigateur contre le CDN réel pour confirmer si le token doit être propagé aux segments enfants ; le code le fait pour le chemin `token_path`.
- Les navigateurs peuvent bloquer la lecture automatique. L'écoute démarre après action explicite sur le bouton « Écouter ».
- Les builds TypeScript backend et frontend se lancent avec `npm run build` depuis chaque dossier.
