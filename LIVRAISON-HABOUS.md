# Livraison corrigée — intégration Habous

## Correction

Le service dépendait du répertoire courant du processus pour trouver `./data/habous`. Cela rendait le chargement fragile selon la commande de démarrage et le déploiement en JAR. Le backend lit maintenant les fichiers externes en UTF-8, puis utilise les ressources Habous embarquées dans le JAR en repli. `index.txt` permet de retrouver le mois intégré le plus récent lorsque les horaires sont chargés depuis les ressources. Les erreurs de lecture indiquent désormais aussi le chemin résolu.

L'erreur exacte de l'environnement de production n'a pas pu être reproduite : le ZIP ne contient pas sa commande de lancement ni une trace complète avec exception racine. La correction couvre le cas de lancement depuis un répertoire différent et le backend empaqueté.

## Données

- `horaires-2026-10.js` : 190 villes, 31 lignes de jours par ville.
- `horaires-2026-11.js` : 190 villes, 30 lignes de jours par ville.
- Chaque ligne de ces deux mois contient six heures au format `HH:mm`.
- `hijri.js` est inclus. En son absence dans le dossier externe et dans le JAR, le service renvoie Hijri non renseigné.
- L'archive source antérieure et une copie officielle indépendante ne sont pas disponibles. La structure a été contrôlée, mais la provenance officielle et l'exactitude de chaque horaire n'ont pas été authentifiées. Aucun jour ni horaire manquant n'a été inventé.
- Aucun autre mois n'est fourni dans le projet.

## Vérifications effectuées

- Contrôle structurel PowerShell des deux mois : 190 villes chacun, 31/30 jours, six valeurs par ligne.
- Comparaison SHA-256 entre les fichiers de l'archive reçue et ceux inclus dans cette livraison : RadioController.java, RadioTokenResponse.java, RadioTokenService.java, Radio.tsx, RadioPlayer.tsx, INTEGRATION_RADIO.md et takbir.mp3 sont identiques.
- Tests/compilation backend non exécutables : Maven et `mvnw` ne sont pas présents.
- Build frontend non exécuté : les dépendances ne sont pas installées (`tsc` absent). Aucune compilation ou suite de tests ne peut donc être déclarée réussie.
