# Données officielles du ministère des Habous

Déposer ici les fichiers JavaScript officiels, sans les convertir ni modifier leurs valeurs :

- `horaires-AAAA-MM.js` (ex. `horaires-2026-11.js`) contenant `window.HORAIRES = {...};`
- `hijri.js` contenant `window.HIJRI = {...};`

Sources observées :
- https://habous.gov.ma/data/horaires-AAAA-MM.js
- https://habous.gov.ma/data/hijri.js

Le backend TypeScript télécharge automatiquement au démarrage, puis chaque jour à 03:15 (heure `Africa/Casablanca`), le fichier du mois courant et `hijri.js`. Il ne fait aucun scraping HTML. Avant remplacement, chaque fichier est contrôlé (mois/année, villes, jours, six horaires `HH:mm` et structure hégirienne), puis écrit de façon atomique. Si le site est indisponible ou renvoie un contenu invalide, la dernière copie valide reste en place et les fichiers présents dans `backend/data/habous` servent de repli hors ligne. Les téléchargements sont limités à 5 Mio par fichier.

Réglages par variables d'environnement : `HABOUS_AUTO_SYNC` (défaut `true`), `HABOUS_DATA_DIRECTORY` (défaut `backend/data/habous`), `HABOUS_BASE_URL`, `HABOUS_REQUEST_TIMEOUT_MS`, `HABOUS_MAX_FILE_BYTES` et `HABOUS_TIME_ZONE`. Le processus doit avoir accès réseau sortant vers Habous et les droits d'écriture sur le dossier de données.

**Données présentes dans cette archive :** `horaires-2026-10.js` (190 villes, 31 jours par ville) et `horaires-2026-11.js` (190 villes, 30 jours par ville), ainsi que `hijri.js`. Les contrôles structurels confirment six valeurs horaires `HH:mm` sur chaque ligne. Les archives source antérieures et une copie officielle de référence n'étaient pas disponibles pour comparer les valeurs ; l'authenticité et l'exactitude officielle des horaires restent donc non vérifiées. `index.txt` répertorie les mois fournis.

Les exports officiels vérifiés d'autres mois peuvent être déposés dans ce dossier. N'ajoutez pas de lignes construites ou extrapolées pour compléter un mois.

Les noms français et anglais des villes Habous sont associés par code dans `backend/habous-city-names.ts`. Toute nouvelle ville ajoutée aux fichiers mensuels doit aussi recevoir ses deux libellés dans ce catalogue; l'API signale explicitement un code non référencé.

Les fichiers officiels ne sont jamais corrigés silencieusement. En cas de données manquantes, le backend renvoie une erreur explicite plutôt que de substituer Casablanca ou AlAdhan.
