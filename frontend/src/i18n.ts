// Internationalisation légère : français, anglais, arabe (RTL).
// La langue courante est mémorisée dans ce module (setLang est appelé par App à chaque rendu),
// ce qui permet d'utiliser t() aussi hors des composants (api.ts, time.ts).

export type Lang = 'fr' | 'en' | 'ar';

export const LANGS: { id: Lang; label: string }[] = [
  { id: 'fr', label: 'Français' },
  { id: 'en', label: 'English' },
  { id: 'ar', label: 'العربية' },
];

let current: Lang = 'fr';
export const setLang = (l: Lang) => { current = l; };
export const getLang = (): Lang => current;
export const isRtl = (l: Lang = current) => l === 'ar';

export const detectLang = (): Lang => {
  const n = (typeof navigator !== 'undefined' ? navigator.language : 'fr').toLowerCase();
  return n.startsWith('ar') ? 'ar' : n.startsWith('en') ? 'en' : 'fr';
};

// ar-MA : mois grégoriens à l'usage marocain (يناير، فبراير، … غشت، شتنبر…), chiffres latins.
const LOCALES: Record<Lang, string> = { fr: 'fr-FR', en: 'en-GB', ar: 'ar-MA' };
export const intlLocale = (calendar?: string) => `${LOCALES[current]}-u-${calendar ? `ca-${calendar}-` : ''}nu-latn`;

// [français, anglais, arabe]
const D: Record<string, [string, string, string]> = {
  'app.title': ['Horaires de prière', 'Prayer times', 'أوقات الصلاة'],
  'tab.today': ["Aujourd'hui", 'Today', 'اليوم'],
  'tab.month': ['Calendrier', 'Calendar', 'التقويم'],
  'tab.qibla': ['Qibla', 'Qibla', 'القبلة'],
  'tab.quran': ['Coran', 'Quran', 'القرآن'],
  'tab.weather': ['Météo', 'Weather', 'الطقس'],
  'tab.radio': ['Radio', 'Radio', 'إذاعة'],
  'common.retry': ['Réessayer', 'Retry', 'إعادة المحاولة'],
  'err.source': ['Le service source est momentanément inaccessible.', 'The source service is temporarily unavailable.', 'الخدمة المصدر غير متاحة مؤقتًا.'],
  'err.retryLater': ['Réessayez plus tard.', 'Please try again later.', 'يرجى المحاولة لاحقًا.'],
  'err.server': ['Erreur serveur ({n})', 'Server error ({n})', 'خطأ في الخادم ({n})'],
  'err.network': ['Erreur réseau', 'Network error', 'خطأ في الشبكة'],
  'city.fallback': ['Ville {id}', 'City {id}', 'المدينة {id}'],

  'prayer.fajr': ['Fajr', 'Fajr', 'الفجر'],
  'prayer.sunrise': ['Chourouk', 'Sunrise', 'الشروق'],
  'prayer.dhuhr': ['Dhuhr', 'Dhuhr', 'الظهر'],
  'prayer.asr': ['Asr', 'Asr', 'العصر'],
  'prayer.maghrib': ['Maghrib', 'Maghrib', 'المغرب'],
  'prayer.isha': ['Isha', 'Isha', 'العشاء'],

  'today.loading': ['Chargement des horaires…', 'Loading prayer times…', 'جارٍ تحميل أوقات الصلاة…'],
  'today.next': ['Prochaine prière : {name} ({time})', 'Next prayer: {name} ({time})', 'الصلاة القادمة: {name} ({time})'],
  'today.current': ['en cours', 'current', 'الحالية'],
  'today.since': ["Depuis l'heure de {name} ({time})", 'Since {name} time ({time})', 'منذ دخول وقت {name} ({time})'],
  'today.sinceAria': ['Temps écoulé depuis {name}', 'Time elapsed since {name}', 'الوقت المنقضي منذ {name}'],
  'today.min': ['{n} min', '{n} min', '{n} د'],
  'today.reminder': ['Ne tardez pas à votre prière {name} !', "Don't delay your {name} prayer!", 'لا تؤخّر صلاة {name}!'],
  'banner.now': ["C'est l'heure de {name}", "It's time for {name}", 'حان وقت {name}'],
  'banner.pre': ['{name} dans {n} min', '{name} in {n} min', '{name} بعد {n} دقيقة'],
  'banner.blocked': ['{msg} (son bloqué : touchez la page une fois)', '{msg} (sound blocked: tap the page once)', '{msg} (الصوت محجوب: المس الصفحة مرة واحدة)'],
  'notif.title': ['Horaires de prière', 'Prayer times', 'أوقات الصلاة'],
  'time.am': ['AM', 'AM', 'ص'],
  'time.pm': ['PM', 'PM', 'م'],

  'today.estimated': [
    "Les horaires du {date} sont affichés à titre indicatif par le service de calcul.",
    'The times for {date} are shown as an estimate by the calculation service.',
    'تُعرض أوقات يوم {date} على سبيل التقدير من خدمة الحساب.',
  ],
  'hijri.calculated': [
    "Date hégirienne fournie par le service AlAdhan ; elle peut différer de l'observation locale.",
    'Hijri date supplied by AlAdhan; it may differ from local moon-sighting announcements.',
    'تاريخ هجري مقدم من خدمة AlAdhan وقد يختلف عن إعلان الرؤية المحلية.',
  ],
  'month.byObs': ["Selon l'observation", 'Subject to moon sighting', 'حسب الرؤية'],
  'month.day': ['Jour', 'Day', 'اليوم'],
  'month.date': ['Date', 'Date', 'التاريخ'],
  'month.hijri': ['Hijri', 'Hijri', 'هجري'],
  'month.loading': ['Chargement du calendrier…', 'Loading calendar…', 'جارٍ تحميل التقويم…'],

  // Ajout des traductions pour l'onglet Qibla
  'qibla.title': ['Direction de la Qibla', 'Qibla Direction', 'اتجاه القبلة'],
  'qibla.subtitle': ["Orientez votre appareil pour aligner l'aiguille vers la Kaaba.", 'Point your device to align the needle towards the Kaaba.', 'وجه جهازك لمحاذاة المؤشر نحو الكعبة المشرفة.'],
  'qibla.angle': ['Angle calculé : {value}° par rapport au Nord.', 'Calculated angle: {value}° relative to North.', 'الزاوية المحسوبة: {value}° بالنسبة للشمّال.'],
  'qibla.errorCompass': ["La boussole de l'appareil n'est pas supportée.", 'Device compass is not supported.', 'بوصلة الجهاز غير مدعومة.'],
  'qibla.errorGeo': ['Impossible de récupérer votre position GPS.', 'Unable to retrieve your GPS location.', 'تعذر الحصول على موقعك الجغرافي.'],

  'set.title': ['Paramètres', 'Settings', 'الإعدادات'],
  'set.language': ['Langue', 'Language', 'اللغة'],
  'set.fontFamily': ['Police générale', 'General font', 'الخط العام'],
  'set.fontSystem': ['Sans serif (système)', 'System sans serif', 'بلا زوائد (النظام)'],
  'set.fontSerif': ['Serif', 'Serif', 'بزوائد'],
  'set.radioAutoplay': ['Lecture automatique à l’ouverture de l’onglet', 'Play automatically when opening the tab', 'التشغيل تلقائياً عند فتح علامة التبويب'],
  'set.radioBehavior': ['À la fermeture de l’onglet', 'When leaving the tab', 'عند مغادرة علامة التبويب'],
  'set.radioStop': ['Arrêter la lecture', 'Stop playback', 'إيقاف التشغيل'],
  'set.radioContinue': ['Continuer en arrière-plan', 'Continue in background', 'الاستمرار في الخلفية'],
  'set.radioEffect': ['Effet visuel du lecteur', 'Player visual effect', 'التأثير المرئي للمشغل'],
  'set.radioEffectNone': ['Aucun effet (dégradé du thème)', 'No effect (theme gradient)', 'بدون تأثير (تدرج السمة)'],
  'set.radioEffectLaser': ['Laser', 'Laser', 'ليزر'],
  'set.radioEffectFrosted': ['Verre dépoli', 'Frosted glass', 'زجاج مصنفر'],
  'set.radioEffectLight': ['Halo lumineux', 'Light glow', 'وهج ضوئي'],
  'set.radioEffectAurora': ['Aurore animée', 'Animated aurora', 'شفق متحرك'],
  'set.city': ['Ville', 'City', 'المدينة'],
  'set.prayerSource': ['Source des horaires', 'Prayer-time source', 'مصدر أوقات الصلاة'],
  'set.prayerSourceInfo': ['AlAdhan · méthode Maroc 21.', 'AlAdhan · Morocco method 21.', 'AlAdhan · طريقة المغرب 21.'],
  'set.habousOfficial': ['Conformité aux horaires officiels du ministère des Habous', 'Official Ministry of Habous prayer times', 'مطابقة مواقيت الصلاة الرسمية لوزارة الأوقاف'],
  'set.habousInfo': ['Utilise les fichiers mensuels officiels importés localement. Si le mois ou la ville n’est pas disponible, consultez AlAdhan ou importez le fichier Habous correspondant.', 'Uses locally imported official monthly files. If the month or city is unavailable, use AlAdhan or import the matching Habous file.', 'يستخدم الملفات الشهرية الرسمية المستوردة محلياً. إذا لم يتوفر الشهر أو المدينة، يرجى استيراد ملف الأوقاف المناسب أو اختيار العذان.'],
  'set.hijriAdjustment': ['Correction de la date hijri', 'Hijri date adjustment', 'تعديل التاريخ الهجري'],
  'set.prayerTimeAdjustments': ['Correction des horaires', 'Prayer time adjustments', 'تصحيح أوقات الصلاة'],
  'set.prayerTimeAdjustmentHint': ['Correction individuelle des horaires AlAdhan uniquement.', 'Individual adjustments for AlAdhan times only.', 'تصحيح فردي لأوقات AlAdhan فقط.'],
  'set.days': ['jour(s)', 'day(s)', 'يوم'],
  'set.minutes': ['min', 'min', 'دقيقة'],
  'set.detect': ['Détecter ma position (OpenStreetMap)', 'Detect my location (OpenStreetMap)', 'تحديد موقعي (OpenStreetMap)'],
  'set.detected': ['Lieu détecté : {place}', 'Detected place: {place}', 'المكان المكتشف: {place}'],
  'set.detectedNearest': ['Lieu détecté : {place} — ville la plus proche sélectionnée : {city}', 'Detected place: {place} — selected nearest city: {city}', 'الموقع المكتشف: {place} — تم اختيار أقرب مدينة: {city}'],
  'set.detectedNoMatch': ['Lieu détecté : {place} — aucune ville de la liste à proximité', 'Detected place: {place} — no nearby city in the list', 'الموقع المكتشف: {place} — لا توجد مدينة قريبة في القائمة'],
  'set.geoUnavailable': ['La géolocalisation est indisponible dans ce navigateur', 'Geolocation is unavailable in this browser', 'خدمة تحديد الموقع غير متاحة في هذا المتصفح'],
  'set.positionUnavailable': ['Position introuvable', 'Position unavailable', 'تعذر العثور على الموقع'],
  'set.positionTimeout': ['Délai de détection dépassé', 'Location request timed out', 'انتهت مهلة تحديد الموقع'],
  'set.denied': ['Position refusée', 'Location denied', 'تم رفض تحديد الموقع'],
  'set.detectFail': ['Détection impossible', 'Detection failed', 'تعذّر تحديد الموقع'],
  'set.unknownPlace': ['Lieu inconnu', 'Unknown place', 'مكان غير معروف'],
  'set.tz': ['Fuseau horaire', 'Time zone', 'المنطقة الزمنية'],
  'set.tzHint': [
    "Les horaires AlAdhan sont affichés à l'heure du Maroc : gardez Africa/Casablanca pour un compte à rebours et des dates exacts.",
    'AlAdhan times are displayed in Moroccan time: keep Africa/Casablanca for an accurate countdown and dates.',
    'أوقات الصلاة من خدمة AlAdhan بتوقيت المغرب: أبقِ Africa/Casablanca للحصول على عدّ تنازلي وتواريخ دقيقة.',
  ],
  'set.hour12': ['Format 12 h (AM/PM)', '12-hour format (AM/PM)', 'نظام 12 ساعة (ص/م)'],
  'set.theme': ['Thème', 'Theme', 'السمة'],
  'set.background': ['Arrière-plan', 'Background', 'الخلفية'],
  'set.layoutSpacing': ['Espacement de la mise en page · {n} %', 'Layout spacing · {n}%', 'تباعد التخطيط · {n}٪'],
  'set.pageBodyWidth': ['Largeur du corps de la page · {n} %', 'Page content width · {n}%', 'عرض محتوى الصفحة · {n}٪'],
  'set.none': ['Aucun', 'None', 'بدون'],
  'set.noneAria': ['Aucun fond', 'No background', 'بدون خلفية'],
  'set.ownImage': ['Ou votre propre image :', 'Or your own image:', 'أو صورتك الخاصة:'],
  'set.imgBad': ['Choisissez un fichier image.', 'Choose an image file.', 'اختر ملف صورة.'],
  'set.imgTooBig': ['Image trop lourde pour être enregistrée sur cet appareil.', 'Image too large to be saved on this device.', 'الصورة كبيرة جدًا ولا يمكن حفظها على هذا الجهاز.'],
  'set.imgUnreadable': ['Image illisible.', 'Unreadable image.', 'تعذّرت قراءة الصورة.'],
  'set.overlay': ['Voile de lisibilité : {n} %', 'Readability overlay: {n}%', 'طبقة الوضوح: {n}%'],
  'set.removeBg': ["Retirer l'arrière-plan", 'Remove background', 'إزالة الخلفية'],
  'set.adhan': ["Adhan à l'heure de la prière", 'Adhan at prayer time', 'الأذان عند دخول وقت الصلاة'],
  'set.adhanChoice': ["Choix de l'adhan", 'Adhan choice', 'اختيار الأذان'],
  'set.testAudio': ["▶ Tester l'audio", '▶ Test audio', '▶ تجربة الصوت'],
  'set.audioMissing': ['Fichier audio introuvable ou lecture bloquée.', 'Audio file not found or playback blocked.', 'ملف الصوت غير موجود أو أن التشغيل محجوب.'],
  'set.notif': ['Notifications du navigateur', 'Browser notifications', 'إشعارات المتصفح'],
  'set.preAlert': ['Pré-alerte avant la prière', 'Reminder before prayer', 'تنبيه مسبق قبل الصلاة'],
  'set.preOff': ['Désactivée', 'Off', 'معطّل'],
  'set.preMin': ['{n} min avant', '{n} min before', 'قبل {n} دقيقة'],

  'theme.emeraude': ['Émeraude', 'Emerald', 'زمردي'],
  'theme.indigo': ['Indigo', 'Indigo', 'نيلي'],
  'theme.sable': ['Sable', 'Sand', 'رملي'],
  'theme.nuit': ['Nuit', 'Night', 'ليلي'],
  'theme.prayertimes': ['Vert et or', 'Green & gold', 'مواقيت الص'],
  'theme.brunOr': ['Brun foncé et or', 'Dark brown & gold', 'بني داكن وذهبي'],

  'adhan.takbir': ['Takbir', 'Takbir', 'التكبير'],
  'adhan.makkah': ['Makkah', 'Makkah', 'مكة'],
  'adhan.madinah': ['Madinah', 'Madinah', 'المدينة'],
  'adhan.fajr': ['Fajr', 'Fajr', 'الفجر'],

  'bg.aube': ['Aube', 'Dawn', 'الفجر'],
  'bg.oasis': ['Oasis', 'Oasis', 'واحة'],
  'bg.desert': ['Désert', 'Desert', 'صحراء'],
  'bg.etoiles': ['Étoiles', 'Stars', 'نجوم'],
  'bg.losanges': ['Losanges', 'Diamonds', 'معيّنات'],
  'bg.cercles': ['Cercles', 'Circles', 'دوائر'],
  'bg.hexagones': ['Hexagones', 'Hexagons', 'سداسيات'],
  'bg.mihrab': ['Mihrab', 'Mihrab', 'محراب'],
  'bg.nuit': ['Nuit (sombre)', 'Night (dark)', 'ليل (داكن)'],
  'bg.etoiles-nuit': ['Étoiles (sombre)', 'Stars (dark)', 'نجوم (داكن)'],
  'bg.mihrab-nuit': ['Mihrab (sombre)', 'Mihrab (dark)', 'محراب (داكن)'],

  'dua.title': ['Invocation du jour', 'Daily invocation', 'دعاء اليوم'],
  'dua.titleRandom': ['Invocation au hasard', 'Random invocation', 'دعاء عشوائي'],
  'dua.loading': ["Chargement de l'invocation…", 'Loading invocation…', 'جارٍ تحميل الدعاء…'],
  'dua.src.dhikr': ['Dhikr et tasbih', 'Dhikr and tasbih', 'الذكر والتسبيح'],
  'dua.src.istighfar': ['Istighfar et repentir', 'Istighfar and repentance', 'الاستغفار والتوبة'],
  'dua.src.salawat': ['Prière sur le Prophète ﷺ', 'Prayer upon the Prophet ﷺ', 'الصلاة على النبي ﷺ'],
  'dua.trNote': ['Traduction française', 'English translation', ''],
  'dua.times': ['À répéter {n} fois', 'Repeat {n} times', 'يُكرَّر {n} مرة'],
  'dua.another': ['🔀 Une autre invocation', '🔀 Another invocation', '🔀 دعاء آخر'],
  'dua.back': ["↩ Celle du jour", "↩ Today's invocation", '↩ دعاء اليوم'],
  'dua.viewOn': ['Voir sur Assabile ↗', 'View on Assabile ↗', 'عرض في Assabile ↗'],
  'dua.source': ['Source : Assabile — « La citadelle du musulman » (Hisn al-Muslim)', 'Source: Assabile — "Fortress of the Muslim" (Hisn al-Muslim)', 'المصدر: Assabile — «حصن المسلم»'],

  'q.read': ['Lecture', 'Reading', 'القراءة'],
  'q.search': ['Recherche', 'Search', 'بحث'],
  'q.bookmarks': ['Signets ({n})', 'Bookmarks ({n})', 'العلامات ({n})'],
  'q.prevSurah': ['Sourate précédente', 'Previous surah', 'السورة السابقة'],
  'q.nextSurah': ['Sourate suivante', 'Next surah', 'السورة التالية'],
  'q.surahN': ['Sourate {n}', 'Surah {n}', 'سورة {n}'],
  'q.translation': ['Traduction', 'Translation', 'الترجمة'],
  'q.size': ['Taille', 'Size', 'الحجم'],
  'q.reciter': ['Récitateur', 'Reciter', 'القارئ'],
  'q.version': ['version {n}', 'version {n}', 'نسخة {n}'],
  'q.grpVerse': ['Verset par verset', 'Verse by verse', 'آية بآية'],
  'q.grpSurah': ['Sourate entière', 'Whole surah', 'السورة كاملة'],
  'q.playSurah': ['▶ Écouter la sourate', '▶ Listen to the surah', '▶ الاستماع إلى السورة'],
  'q.surahOnlyNote': ['Récitation de la sourate entière : pas de suivi verset par verset.', 'Whole-surah recitation: no verse-by-verse tracking.', 'تلاوة السورة كاملة: بدون تتبّع الآيات.'],
  'q.loading': ['Chargement de la sourate…', 'Loading surah…', 'جارٍ تحميل السورة…'],
  'q.meccan': ['Mecquoise', 'Meccan', 'مكية'],
  'q.medinan': ['Médinoise', 'Medinan', 'مدنية'],
  'q.versesCount': ['{n} versets', '{n} verses', '{n} آية'],
  'q.playVerse': ['Écouter ce verset', 'Listen to this verse', 'استمع إلى هذه الآية'],
  'q.bookmarkAria': ['Signet', 'Bookmark', 'علامة'],
  'q.audioUnavailable': ['Audio indisponible : {msg}', 'Audio unavailable: {msg}', 'الصوت غير متاح: {msg}'],
  'q.audioBlocked': ['Lecture bloquée ou audio indisponible.', 'Playback blocked or audio unavailable.', 'التشغيل محجوب أو الصوت غير متاح.'],
  'q.verseAudioFail': ['Audio indisponible pour ce verset.', 'Audio unavailable for this verse.', 'الصوت غير متاح لهذه الآية.'],
  'q.prevVerse': ['Verset précédent', 'Previous verse', 'الآية السابقة'],
  'q.nextVerse': ['Verset suivant', 'Next verse', 'الآية التالية'],
  'q.playPause': ['Lecture / pause', 'Play / pause', 'تشغيل / إيقاف مؤقت'],
  'q.stop': ['Arrêter', 'Stop', 'إيقاف'],
  'q.verseOf': ['{name} · verset {i}/{n}', '{name} · verse {i}/{n}', '{name} · الآية {i}/{n}'],
  'q.credit': ["Texte, traductions et audio : Al Quran Cloud (alquran.cloud), d'après le projet Tanzil.", 'Text, translations and audio: Al Quran Cloud (alquran.cloud), based on the Tanzil project.', 'النص والترجمات والصوت: Al Quran Cloud ‏(alquran.cloud)، استنادًا إلى مشروع تنزيل.'],
  'q.searchPlaceholder': ['Mot en arabe, français ou anglais…', 'Word in Arabic, French or English…', 'كلمة بالعربية أو الفرنسية أو الإنجليزية…'],
  'q.searchBtn': ['Chercher', 'Search', 'بحث'],
  'q.scopeAll': ['Arabe + traduction', 'Arabic + translation', 'العربية + الترجمة'],
  'q.scopeAr': ['Texte arabe uniquement', 'Arabic text only', 'النص العربي فقط'],
  'q.scopeTr': ['Traduction uniquement', 'Translation only', 'الترجمة فقط'],
  'q.searchHint': ['Insensible aux accents et aux voyelles arabes. La première recherche peut prendre quelques secondes.', 'Ignores accents and Arabic vowel marks. The first search may take a few seconds.', 'لا يراعي البحث علامات التشكيل. قد يستغرق البحث الأول بضع ثوانٍ.'],
  'q.searching': ['Recherche en cours…', 'Searching…', 'جارٍ البحث…'],
  'q.minChars': ['Saisissez au moins 2 caractères.', 'Enter at least 2 characters.', 'أدخل حرفين على الأقل.'],
  'q.noResult': ['Aucun résultat.', 'No results.', 'لا توجد نتائج.'],
  'q.results': ['{n} résultat(s)', '{n} result(s)', '{n} نتيجة'],
  'q.firstShown': [' ({n} premiers affichés)', ' (first {n} shown)', ' (أول {n} معروضة)'],
  'q.noBookmarks': ["Aucun signet. Touchez ☆ à côté d'un verset pour l'ajouter.", 'No bookmarks. Tap ☆ next to a verse to add one.', 'لا توجد علامات. المس ☆ بجانب الآية لإضافتها.'],
  'q.removeBookmark': ['Supprimer le signet', 'Remove bookmark', 'حذف العلامة'],
};

const IDX: Record<Lang, number> = { fr: 0, en: 1, ar: 2 };

export function t(key: string, params?: Record<string, string | number>): string {
  const entry = D[key];
  let s = entry ? entry[IDX[current]] : key;
  if (params) for (const [k, v] of Object.entries(params)) s = s.split(`{${k}}`).join(String(v));
  return s;
}