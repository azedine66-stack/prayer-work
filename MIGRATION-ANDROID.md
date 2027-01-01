# Migration Android

La copie mobile conserve l’interface React et le backend web. Le projet natif se trouve dans `frontend/android`. L’identifiant provisoire est `org.prayerwork.mobile`.

## Préparer l’API

Déployer le backend existant sur une URL HTTPS accessible depuis le téléphone. La configuration Vercel du dépôt permet un déploiement web et API sur le même domaine.

Dans le backend, autoriser l’origine Android `https://localhost` via `APP_CORS_ALLOWED_ORIGINS`. Conserver aussi les origines web nécessaires, séparées par des virgules.

Copier `frontend/.env.mobile.example` vers `frontend/.env.mobile` et remplacer la valeur par l’URL réelle du backend. Ne pas ajouter de slash final.

## Générer Android

Depuis la racine, installer les dépendances avec `npm ci`. Puis lancer

```powershell
npm run android:sync --workspace frontend
npm run android:open --workspace frontend
```

Android Studio doit disposer du SDK Android 36 et d’un JDK compatible avec le projet Gradle. Pour compiler un APK de débogage, ouvrir un terminal dans `frontend/android`, puis lancer
************************
.\gradlew --stop
**********************
```powershell
.\gradlew.bat assembleDebug
.\gradlew.bat assembleRelease --stacktrace
.\gradlew.bat compileDebugJavaWithJavac
```


L’APK sera dans `frontend/android/app/build/outputs/apk/debug/app-debug.apk`. Pour une publication, préparer une signature de production dans Android Studio.

## État de la migration

- GPS utilise le plugin Capacitor sur Android et le navigateur sur le web.
- Les rappels locaux du mois courant sont programmés après récupération du calendrier et renouvelés à la reprise de l’application.
- L’adhan est planifié par `AdhanSchedulerPlugin`. Le service Android lit le fichier choisi en arrière-plan, affiche une notification avec une action d’arrêt, puis programme la prochaine prière. Les alarmes sont restaurées après le démarrage du téléphone.
- Android utilise une alarme exacte si l’accès spécial est autorisé, sinon une alarme système pouvant être retardée en mode veille.
- Les annonces vocales en français et en arabe respectent le réglage 12 h / 24 h. Le sélecteur de récitateur est contraint à la largeur disponible sur petit écran.
- Sur Android, l’horloge parlante est planifiée nativement selon l’intervalle choisi et conserve la voix, la langue, le fuseau et le message quand l’application est fermée. L’annonce passe par un service de lecture au premier plan.
- Le widget met en évidence l’horaire en cours et le prochain. Après chaque prière, il remplace l’invocation par le temps écoulé, en minutes, pendant 30 minutes.
- Les horaires Habous restent servis par l’API. Le cache hors ligne et le téléchargement des nouveaux mois restent à intégrer.
- La boussole, la lecture radio en arrière-plan et la synthèse vocale doivent encore être validées sur téléphone.
- Habous utilise UTC et AlAdhan utilise Africa/Casablanca pour les horaires programmés.

Aucun service distant n’a été déployé dans cette étape.
