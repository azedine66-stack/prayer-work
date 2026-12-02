# Intégration Habous / AlAdhan

## Choix de la source
Dans Paramètres > Source des horaires, choisir :
- AlAdhan · Maroc 21 (source historique)
- « Conformité aux horaires officiels du ministère des Habous » (fichiers mensuels officiels locaux)

Le choix est conservé dans les réglages du navigateur. Le réglage Hijri de -2 à +2 jours est transmis au backend ; pour Habous, il décale uniquement la date Hijri officielle, pas les horaires de prière.

## Import des fichiers Habous
Les fichiers mensuels présents dans `backend/data/habous/` servent de repli lorsqu'aucun dossier externe `HABOUS_DATA_DIRECTORY` n'est configuré. Les fichiers présents sont :
- `horaires-AAAA-MM.js`
- `hijri.js`

L'archive fournie contient `horaires-2026-10.js`, `horaires-2026-11.js` et `hijri.js`. Leur structure est contrôlée au chargement (190 villes, nombre de jours du mois, six horaires par jour), mais leur provenance officielle n'a pas pu être authentifiée indépendamment lors de cette livraison. Pour utiliser des exports officiels vérifiés, les déposer dans `backend/data/habous/` ou indiquer un répertoire externe avec `HABOUS_DATA_DIRECTORY`.

Exemple PowerShell depuis la racine du projet :
```powershell
New-Item -ItemType Directory -Force backend\data\habous
Copy-Item .\horaires-2026-11.js .\backend\data\habous\
Copy-Item .\hijri.js .\backend\data\habous\
```

La variable `HABOUS_DATA_DIRECTORY` permet de choisir un autre dossier. Par défaut : `backend/data/habous`.

## API
- `GET /api/cities?source=HABOUS` : villes du dernier fichier mensuel local.
- `GET /api/prayertimes?ville=58&source=HABOUS&hijriAdjustment=0`
- `GET /api/prayertimes/month?ville=58&source=HABOUS&hijriAdjustment=0`

Pour AlAdhan, les mêmes routes restent disponibles avec `source=ALADHAN` (valeur par défaut).

## Fuseau horaire
Les fichiers fournis déclarent `fuseau: "GMT"`. Les horaires Habous sont servis tels quels, sans conversion ni ajout d'une heure. La date de référence du calendrier Habous est UTC/GMT.

## Calendrier Hijri
Le backend utilise les débuts de mois du fichier `hijri.js`. Une durée `null` reste inconnue : le jour 30 n'est pas annoncé comme certain. Si aucune date officielle n'est disponible, le jour Hijri est retourné à 0 (non renseigné), sans conversion astronomique de substitution.

## Radio
`RadioPlayer.tsx` est conservé dans cette intégration. Le point d'accès radio est fourni par le backend TypeScript.

## Limites des données et validation
Les deux fichiers mensuels inclus passent les contrôles structurels décrits ci-dessus, mais les archives source précédentes et une copie de référence officielle pour comparer chaque valeur n'étaient pas disponibles dans l'espace de travail. L'exactitude des horaires et leur provenance ne sont donc pas certifiées ici. L'index `backend/data/habous/index.txt` identifie les mois intégrés pour le choix des villes. Pour un autre mois, déposer son export mensuel dans le dossier Habous ; aucune ligne n'est générée ni extrapolée. Si un mois manque, l'API renvoie une erreur explicite et AlAdhan reste disponible comme source distincte.

Le backend cherche d'abord dans `HABOUS_DATA_DIRECTORY` (par défaut `backend/data/habous`), puis dans les données livrées avec le backend. Le calendrier Hijri suit le même ordre. Si `hijri.js` est absent des deux emplacements, le jour/mois Hijri est renvoyé comme non renseigné (0 / chaîne vide).

Commandes de compilation sur Windows :
```powershell
cd backend
npm install
npm run build
cd ..\frontend
npm install
npm run build
```
