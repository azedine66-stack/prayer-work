package org.prayerwork.mobile;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.icu.text.SimpleDateFormat;
import android.icu.util.ULocale;
import android.os.SystemClock;
import android.view.View;
import android.widget.RemoteViews;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.Arrays;
import java.util.Calendar;
import java.util.HashSet;
import java.util.Locale;
import java.util.Random;
import java.util.Set;
import java.util.TimeZone;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

public class PrayerWidgetProvider extends AppWidgetProvider {

    static final String PREFS_NAME = "PrayerWidgetData";
    private static final String ACTION_NEXT_PRAYER_REFRESH = "org.prayerwork.mobile.ACTION_NEXT_PRAYER_REFRESH";
    private static final int REFRESH_ALARM_REQUEST_CODE = 4201;
    private static final Pattern HH_MM_PATTERN = Pattern.compile("(\\d{1,2}):(\\d{2})");
    private static final Set<String> AVAILABLE_TIME_ZONES = new HashSet<>(Arrays.asList(TimeZone.getAvailableIDs()));

    private static final String[] TASBIH_VALUES = {
        "سبحان الله وبحمده",
        "سبحان الله العظيم",
        "الحمد لله",
        "الله أكبر",
        "لا إله إلا الله",
        "لا حول ولا قوة إلا بالله",
        "استغفر الله",
        "تبارك الله ذو الجلال والاكرام",
        "اللهم صل على رسول الله محمد"
    };

    private static class DaySchedule {
        final String gregorianDate;
        final String hijriDate;
        final String fajr;
        final String dhuhr;
        final String asr;
        final String maghrib;
        final String isha;

        DaySchedule(String gregorianDate, String hijriDate, String fajr, String dhuhr, String asr, String maghrib, String isha) {
            this.gregorianDate = gregorianDate;
            this.hijriDate = hijriDate;
            this.fajr = fajr;
            this.dhuhr = dhuhr;
            this.asr = asr;
            this.maghrib = maghrib;
            this.isha = isha;
        }
    }

    @Override
    public void onReceive(Context context, Intent intent) {
        super.onReceive(context, intent);
        String action = intent.getAction();
        if (ACTION_NEXT_PRAYER_REFRESH.equals(action)
            || Intent.ACTION_TIME_CHANGED.equals(action)
            || Intent.ACTION_TIMEZONE_CHANGED.equals(action)) {
            AppWidgetManager appWidgetManager = AppWidgetManager.getInstance(context);
            ComponentName thisWidget = new ComponentName(context, PrayerWidgetProvider.class);
            int[] appWidgetIds = appWidgetManager.getAppWidgetIds(thisWidget);
            if (appWidgetIds != null) {
                for (int appWidgetId : appWidgetIds) {
                    updateAppWidget(context, appWidgetManager, appWidgetId);
                }
            }
        }
    }

    @Override
    public void onUpdate(Context context, AppWidgetManager appWidgetManager, int[] appWidgetIds) {
        for (int appWidgetId : appWidgetIds) {
            updateAppWidget(context, appWidgetManager, appWidgetId);
        }
    }

    @Override
    public void onDisabled(Context context) {
        super.onDisabled(context);
        cancelNextPrayerRefresh(context);
    }

    public static void updateAppWidget(Context context, AppWidgetManager appWidgetManager, int appWidgetId) {
        SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);

        String selectedCity = prefs.getString("selected_city", "").trim();
        String lang = prefs.getString("lang", "fr");
        boolean hour12 = prefs.getBoolean("hour12", false);
        int hijriAdjustment = prefs.getInt("hijri_adjustment", 0);
        String tzId = prefs.getString("timezone", "UTC");
        TimeZone timeZone = resolveTimeZone(tzId);

        Calendar now = Calendar.getInstance(timeZone);
        long nowMillis = now.getTimeInMillis();
        String todayIso = formatIsoDate(now, timeZone);

        Calendar tomorrow = (Calendar) now.clone();
        tomorrow.add(Calendar.DAY_OF_MONTH, 1);
        String tomorrowIso = formatIsoDate(tomorrow, timeZone);

        String scheduleMeta = prefs.getString("schedule_meta", "");
        String monthScheduleMeta = prefs.getString("month_schedule_meta", "");
        String monthScheduleJson = scheduleMeta.equals(monthScheduleMeta)
            ? prefs.getString("month_schedule", null)
            : null;

        DaySchedule todayFromMonth = findDayInSchedule(monthScheduleJson, todayIso);
        DaySchedule tomorrowFromMonth = findDayInSchedule(monthScheduleJson, tomorrowIso);

        String dataDate = prefs.getString("data_date", "");
        boolean savedMatchesToday = !dataDate.isEmpty() && dataDate.equals(todayIso);

        String fajr;
        String dhuhr;
        String asr;
        String maghrib;
        String isha;
        String gregorianDate;
        String hijriDate;

        if (todayFromMonth != null) {
            fajr = normalizeTime(todayFromMonth.fajr);
            dhuhr = normalizeTime(todayFromMonth.dhuhr);
            asr = normalizeTime(todayFromMonth.asr);
            maghrib = normalizeTime(todayFromMonth.maghrib);
            isha = normalizeTime(todayFromMonth.isha);
            gregorianDate = nonEmptyOrFallback(todayFromMonth.gregorianDate, formatGregorianDate(now, timeZone, lang));
            hijriDate = nonEmptyOrFallback(todayFromMonth.hijriDate, formatApproxHijriDate(now, timeZone, lang, hijriAdjustment));
        } else {
            fajr = normalizeTime(prefs.getString("time_fajr", ""));
            dhuhr = normalizeTime(prefs.getString("time_dhuhr", ""));
            asr = normalizeTime(prefs.getString("time_asr", ""));
            maghrib = normalizeTime(prefs.getString("time_maghrib", ""));
            isha = normalizeTime(prefs.getString("time_isha", ""));

            if (savedMatchesToday) {
                gregorianDate = nonEmptyOrFallback(prefs.getString("gregorian_date", ""), formatGregorianDate(now, timeZone, lang));
                hijriDate = nonEmptyOrFallback(prefs.getString("hijri_date", ""), formatApproxHijriDate(now, timeZone, lang, hijriAdjustment));
            } else {
                gregorianDate = formatGregorianDate(now, timeZone, lang);
                hijriDate = formatApproxHijriDate(now, timeZone, lang, hijriAdjustment);
            }
        }

        String dates = combineDates(hijriDate, gregorianDate);

        String labelFajr = prefs.getString("label_fajr", defaultPrayerLabel("fajr", lang));
        String labelDhuhr = prefs.getString("label_dhuhr", defaultPrayerLabel("dhuhr", lang));
        String labelAsr = prefs.getString("label_asr", defaultPrayerLabel("asr", lang));
        String labelMaghrib = prefs.getString("label_maghrib", defaultPrayerLabel("maghrib", lang));
        String labelIsha = prefs.getString("label_isha", defaultPrayerLabel("isha", lang));

        String[] prayerNames = {labelFajr, labelDhuhr, labelAsr, labelMaghrib, labelIsha};
        String[] prayerTimes = {fajr, dhuhr, asr, maghrib, isha};
        boolean hasTimes = isValidTime(fajr) || isValidTime(dhuhr) || isValidTime(asr) || isValidTime(maghrib) || isValidTime(isha);

        String nextPrayerName;
        long targetMillis = -1;
        int nextPrayerIndex = -1;
        int currentPrayerIndex = -1;
        long currentPrayerMillis = -1;

        if (!hasTimes) {
            nextPrayerName = syncNeededText(lang);
        } else {
            String foundNextName = labelFajr;
            for (int i = 0; i < prayerTimes.length; i++) {
                int[] hm = parseHourMinute(prayerTimes[i]);
                if (hm == null) continue;
                Calendar pCal = (Calendar) now.clone();
                pCal.set(Calendar.HOUR_OF_DAY, hm[0]);
                pCal.set(Calendar.MINUTE, hm[1]);
                pCal.set(Calendar.SECOND, 0);
                pCal.set(Calendar.MILLISECOND, 0);
                long prayerMillis = pCal.getTimeInMillis();
                if (prayerMillis > nowMillis) {
                    if (targetMillis < 0) {
                        targetMillis = prayerMillis;
                        nextPrayerIndex = i;
                        foundNextName = prayerNames[i];
                    }
                } else {
                    currentPrayerIndex = i;
                    currentPrayerMillis = prayerMillis;
                }
            }
            if (targetMillis == -1) {
                foundNextName = labelFajr + tomorrowSuffix(lang);
                nextPrayerIndex = 0;
                String nextFajr = tomorrowFromMonth != null ? normalizeTime(tomorrowFromMonth.fajr) : fajr;
                int[] hm = parseHourMinute(nextFajr);
                if (hm != null) {
                    Calendar pCal = (Calendar) now.clone();
                    pCal.add(Calendar.DAY_OF_MONTH, 1);
                    pCal.set(Calendar.HOUR_OF_DAY, hm[0]);
                    pCal.set(Calendar.MINUTE, hm[1]);
                    pCal.set(Calendar.SECOND, 0);
                    pCal.set(Calendar.MILLISECOND, 0);
                    targetMillis = pCal.getTimeInMillis();
                }
            }
            if (currentPrayerIndex < 0) {
                currentPrayerIndex = prayerTimes.length - 1;
                int[] previousIsha = parseHourMinute(isha);
                if (previousIsha != null) {
                    Calendar pCal = (Calendar) now.clone();
                    pCal.add(Calendar.DAY_OF_MONTH, -1);
                    pCal.set(Calendar.HOUR_OF_DAY, previousIsha[0]);
                    pCal.set(Calendar.MINUTE, previousIsha[1]);
                    pCal.set(Calendar.SECOND, 0);
                    pCal.set(Calendar.MILLISECOND, 0);
                    currentPrayerMillis = pCal.getTimeInMillis();
                }
            }
            nextPrayerName = nextPrefix(lang) + foundNextName;
        }

        boolean showSincePrayer = false;
        long elapsedSincePrayerMillis = currentPrayerMillis > 0 ? nowMillis - currentPrayerMillis : -1;
        if (hasTimes && elapsedSincePrayerMillis >= 0 && elapsedSincePrayerMillis < 30L * 60L * 1000L) {
            showSincePrayer = true;
        }
        int countdownProgress = 0;
        if (hasTimes && currentPrayerMillis > 0 && targetMillis > currentPrayerMillis) {
            long prayerInterval = targetMillis - currentPrayerMillis;
            long elapsedInterval = Math.max(0L, Math.min(prayerInterval, nowMillis - currentPrayerMillis));
            countdownProgress = (int) Math.min(1000L, (elapsedInterval * 1000L) / prayerInterval);
        }
        long refreshAtMillis = targetMillis > nowMillis ? targetMillis + 1000L : Long.MAX_VALUE;
        if (targetMillis > nowMillis) {
            long progressRefreshMillis = ((nowMillis / 300000L) + 1L) * 300000L;
            refreshAtMillis = Math.min(refreshAtMillis, progressRefreshMillis);
        }
        if (showSincePrayer) {
            long nextMinuteMillis = ((nowMillis / 60000L) + 1L) * 60000L;
            long timerEndMillis = currentPrayerMillis + 30L * 60L * 1000L + 1000L;
            refreshAtMillis = Math.min(refreshAtMillis, Math.min(nextMinuteMillis, timerEndMillis));
        }
        // Tasbih rotation every 30 minutes
        long lastRotateTime = prefs.getLong("last_rotate_time", 0);
        long currentTimeMillis = System.currentTimeMillis();
        String currentDua = prefs.getString("daily_dua", TASBIH_VALUES[0]);

        if (currentTimeMillis - lastRotateTime > 1800000 || lastRotateTime == 0) {
            Random random = new Random();
            currentDua = TASBIH_VALUES[random.nextInt(TASBIH_VALUES.length)];
            prefs.edit()
                .putString("daily_dua", currentDua)
                .putLong("last_rotate_time", currentTimeMillis)
                .apply();
        }

        String dua = "🤲 " + currentDua;

        int layoutId = "ar".equals(lang) ? R.layout.prayer_widget_layout_rtl : R.layout.prayer_widget_layout;
        RemoteViews views = new RemoteViews(context.getPackageName(), layoutId);

        if (selectedCity.isEmpty()) {
            views.setViewVisibility(R.id.widget_city, View.GONE);
            views.setViewVisibility(R.id.widget_city_sep, View.GONE);
        } else {
            views.setViewVisibility(R.id.widget_city, View.VISIBLE);
            views.setViewVisibility(R.id.widget_city_sep, View.VISIBLE);
            views.setTextViewText(R.id.widget_city, selectedCity);
        }

        String clockPattern = hour12 ? "hh:mm:ss a" : "HH:mm:ss";
        views.setString(R.id.widget_time, "setTimeZone", timeZone.getID());
        views.setCharSequence(R.id.widget_time, "setFormat24Hour", clockPattern);
        views.setCharSequence(R.id.widget_time, "setFormat12Hour", clockPattern);

        views.setTextViewText(R.id.widget_dates, dates);
        views.setTextViewText(R.id.widget_next_prayer_name, nextPrayerName);

        if (targetMillis > nowMillis) {
            long remainingMillis = targetMillis - nowMillis;
            long base = SystemClock.elapsedRealtime() + remainingMillis;
            views.setViewVisibility(R.id.widget_next_prayer_countdown, View.VISIBLE);
            views.setViewVisibility(R.id.widget_next_prayer_countdown_fallback, View.GONE);
            views.setChronometerCountDown(R.id.widget_next_prayer_countdown, true);
            views.setChronometer(R.id.widget_next_prayer_countdown, base, countdownFormat(lang), true);
        } else {
            views.setViewVisibility(R.id.widget_next_prayer_countdown, View.GONE);
            views.setViewVisibility(R.id.widget_next_prayer_countdown_fallback, View.VISIBLE);
            views.setChronometer(R.id.widget_next_prayer_countdown, SystemClock.elapsedRealtime(), countdownFormat(lang), false);
            views.setTextViewText(R.id.widget_next_prayer_countdown_fallback, "--");
        }
        views.setProgressBar(R.id.widget_prayer_progress, 1000, countdownProgress, false);
        if (refreshAtMillis != Long.MAX_VALUE) scheduleNextPrayerRefresh(context, refreshAtMillis);
        else cancelNextPrayerRefresh(context);
        int[] labelIds = {R.id.widget_label_fajr, R.id.widget_label_dhuhr, R.id.widget_label_asr, R.id.widget_label_maghrib, R.id.widget_label_isha};
        int[] timeIds = {R.id.widget_time_fajr, R.id.widget_time_dhuhr, R.id.widget_time_asr, R.id.widget_time_maghrib, R.id.widget_time_isha};
        String[] displayTimes = {displayTime(fajr), displayTime(dhuhr), displayTime(asr), displayTime(maghrib), displayTime(isha)};
        int defaultLabelColor = 0xFFAAAAAA;
        int defaultTimeColor = 0xFFFFFFFF;
        int currentPrayerColor = 0xFF00E676;
        int nextPrayerColor = 0xFFFFD700;
        for (int i = 0; i < prayerNames.length; i++) {
            views.setTextViewText(labelIds[i], prayerNames[i]);
            views.setTextViewText(timeIds[i], displayTimes[i]);
            int color = i == currentPrayerIndex ? currentPrayerColor : i == nextPrayerIndex ? nextPrayerColor : defaultTimeColor;
            views.setTextColor(labelIds[i], color == defaultTimeColor ? defaultLabelColor : color);
            views.setTextColor(timeIds[i], color);
        }
        views.setTextViewText(R.id.widget_daily_dua, dua);
        if (showSincePrayer) {
            long minutes = elapsedSincePrayerMillis / 60000L;
            views.setTextViewText(R.id.widget_since_prayer, elapsedPrayerText(lang, minutes, prayerNames[currentPrayerIndex]));
            views.setViewVisibility(R.id.widget_daily_dua, View.GONE);
            views.setViewVisibility(R.id.widget_since_prayer, View.VISIBLE);
        } else {
            views.setViewVisibility(R.id.widget_since_prayer, View.GONE);
            views.setViewVisibility(R.id.widget_daily_dua, View.VISIBLE);
        }
        Intent intent = new Intent(context, MainActivity.class);
        PendingIntent pendingIntent = PendingIntent.getActivity(
            context,
            0,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
        views.setOnClickPendingIntent(R.id.widget_root_layout, pendingIntent);

        appWidgetManager.updateAppWidget(appWidgetId, views);
    }

    private static PendingIntent createRefreshPendingIntent(Context context) {
        Intent refreshIntent = new Intent(context, PrayerWidgetProvider.class);
        refreshIntent.setAction(ACTION_NEXT_PRAYER_REFRESH);
        return PendingIntent.getBroadcast(
            context,
            REFRESH_ALARM_REQUEST_CODE,
            refreshIntent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
    }

    private static void scheduleNextPrayerRefresh(Context context, long triggerAtMillis) {
        AlarmManager alarmManager = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (alarmManager == null) return;
        PendingIntent pendingIntent = createRefreshPendingIntent(context);
        alarmManager.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAtMillis, pendingIntent);
    }

    private static void cancelNextPrayerRefresh(Context context) {
        AlarmManager alarmManager = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (alarmManager == null) return;
        alarmManager.cancel(createRefreshPendingIntent(context));
    }

    private static TimeZone resolveTimeZone(String tzId) {
        if (tzId != null && !tzId.trim().isEmpty() && AVAILABLE_TIME_ZONES.contains(tzId.trim())) {
            return TimeZone.getTimeZone(tzId.trim());
        }
        return TimeZone.getTimeZone("UTC");
    }

    private static String formatIsoDate(Calendar cal, TimeZone tz) {
        java.text.SimpleDateFormat fmt = new java.text.SimpleDateFormat("yyyy-MM-dd", Locale.US);
        fmt.setTimeZone(tz);
        return fmt.format(cal.getTime());
    }

    private static String formatGregorianDate(Calendar cal, TimeZone tz, String lang) {
        ULocale locale = new ULocale(baseLocaleTag(lang) + "-u-nu-latn");
        SimpleDateFormat fmt = new SimpleDateFormat("EEEE d MMMM yyyy", locale);
        fmt.setTimeZone(android.icu.util.TimeZone.getTimeZone(tz.getID()));
        String formatted = fmt.format(cal.getTime());
        if (!"ar".equals(lang) && !formatted.isEmpty()) {
            return formatted.substring(0, 1).toUpperCase(Locale.forLanguageTag(lang)) + formatted.substring(1);
        }
        return formatted;
    }

    private static String formatApproxHijriDate(Calendar cal, TimeZone tz, String lang, int adjustment) {
        try {
            Calendar adjusted = (Calendar) cal.clone();
            int safeAdj = Math.max(-2, Math.min(2, adjustment));
            adjusted.add(Calendar.DAY_OF_MONTH, safeAdj);
            ULocale locale = new ULocale(baseLocaleTag(lang) + "-u-ca-islamic-umalqura-nu-latn");
            SimpleDateFormat fmt = new SimpleDateFormat("d MMMM yyyy", locale);
            fmt.setTimeZone(android.icu.util.TimeZone.getTimeZone(tz.getID()));
            return "≈ " + fmt.format(adjusted.getTime());
        } catch (Exception ignored) {
            return "";
        }
    }

    private static String baseLocaleTag(String lang) {
        if ("ar".equals(lang)) return "ar-MA";
        if ("en".equals(lang)) return "en-GB";
        return "fr-FR";
    }

    private static String combineDates(String hijri, String gregorian) {
        String h = hijri == null ? "" : hijri.trim();
        String g = gregorian == null ? "" : gregorian.trim();
        if (!h.isEmpty() && !g.isEmpty()) return h + " • " + g;
        return !h.isEmpty() ? h : g;
    }

    private static DaySchedule findDayInSchedule(String json, String dateIso) {
        if (json == null || json.isEmpty()) return null;
        try {
            JSONArray array = new JSONArray(json);
            for (int i = 0; i < array.length(); i++) {
                JSONObject item = array.optJSONObject(i);
                if (item != null && dateIso.equals(item.optString("date"))) {
                    return new DaySchedule(
                        item.optString("gregorianDate", ""),
                        item.optString("hijriDate", ""),
                        item.optString("fajr", ""),
                        item.optString("dhuhr", ""),
                        item.optString("asr", ""),
                        item.optString("maghrib", ""),
                        item.optString("isha", "")
                    );
                }
            }
        } catch (Exception ignored) {
        }
        return null;
    }

    private static String normalizeTime(String raw) {
        int[] hm = parseHourMinute(raw);
        if (hm == null) return "";
        return String.format(Locale.US, "%02d:%02d", hm[0], hm[1]);
    }

    private static int[] parseHourMinute(String raw) {
        if (raw == null || raw.isEmpty()) return null;
        Matcher matcher = HH_MM_PATTERN.matcher(raw.trim());
        if (!matcher.find()) return null;
        try {
            int hour = Integer.parseInt(matcher.group(1));
            int minute = Integer.parseInt(matcher.group(2));
            if (hour < 0 || hour > 23 || minute < 0 || minute > 59) return null;
            return new int[]{hour, minute};
        } catch (Exception ignored) {
            return null;
        }
    }

    private static boolean isValidTime(String value) {
        return value != null && !value.isEmpty();
    }

    private static String displayTime(String value) {
        return isValidTime(value) ? value : "--:--";
    }

    private static String nonEmptyOrFallback(String value, String fallback) {
        return (value != null && !value.trim().isEmpty()) ? value.trim() : fallback;
    }

    private static String elapsedPrayerText(String lang, long minutes, String prayerName) {
        if ("ar".equals(lang)) {
            if (minutes < 1) return "أقل من دقيقة منذ " + prayerName;
            return minutes + " دقيقة منذ " + prayerName;
        }
        if ("en".equals(lang)) {
            return (minutes < 1 ? "<1 min since " : minutes + " min since ") + prayerName;
        }
        return (minutes < 1 ? "Moins d’1 min depuis " : minutes + " min depuis ") + prayerName;
    }
    private static String countdownFormat(String lang) {
        if ("ar".equals(lang)) return "بعد \u2066%s\u2069";
        if ("en".equals(lang)) return "In %s";
        return "Dans %s";
    }

    private static String nextPrefix(String lang) {
        if ("ar".equals(lang)) return "الصلاة القادمة: ";
        if ("en".equals(lang)) return "Next: ";
        return "Prochaine : ";
    }

    private static String tomorrowSuffix(String lang) {
        if ("ar".equals(lang)) return " (غداً)";
        if ("en".equals(lang)) return " (tomorrow)";
        return " (demain)";
    }

    private static String syncNeededText(String lang) {
        if ("ar".equals(lang)) return "افتح التطبيق لمزامنة الأوقات";
        if ("en".equals(lang)) return "Open app to sync times";
        return "Ouvrez l'app pour synchroniser";
    }

    private static String defaultPrayerLabel(String key, String lang) {
        if ("ar".equals(lang)) {
            switch (key) {
                case "fajr": return "الفجر";
                case "dhuhr": return "الظهر";
                case "asr": return "العصر";
                case "maghrib": return "المغرب";
                case "isha": return "العشاء";
            }
        }
        switch (key) {
            case "fajr": return "Fajr";
            case "dhuhr": return "Dhuhr";
            case "asr": return "Asr";
            case "maghrib": return "Maghrib";
            case "isha": return "Isha";
            default: return key;
        }
    }
}
