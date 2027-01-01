package org.prayerwork.mobile;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.media.AudioAttributes;
import android.os.Build;
import android.os.Bundle;
import android.os.IBinder;
import android.os.PowerManager;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import android.speech.tts.Voice;

import androidx.annotation.Nullable;
import androidx.core.app.NotificationCompat;

import java.text.SimpleDateFormat;
import java.util.Calendar;
import java.util.Locale;
import java.util.Set;
import java.util.TimeZone;

public class ClockAnnouncementService extends Service {
    private static final String CHANNEL_ID = "clock_announcement";
    private static final int NOTIFICATION_ID = 9002;
    private static final long WAKE_LOCK_TIMEOUT_MS = 45_000L;
    private TextToSpeech tts;
    private PowerManager.WakeLock wakeLock;
    private boolean stopped = false;

    @Override public void onCreate() {
        super.onCreate();
        ensureNotificationChannel();
    }

    @Override public int onStartCommand(Intent intent, int flags, int startId) {
        if (!ClockAnnouncementSchedulerPlugin.isEnabled(this)) {
            stopSelf();
            return START_NOT_STICKY;
        }
        SharedData data = readSettings();
        String speech = buildAnnouncement(data);
        Notification notification = new NotificationCompat.Builder(this, CHANNEL_ID)
            .setSmallIcon(getApplicationInfo().icon)
            .setContentTitle(notificationTitle(data.lang))
            .setContentText(speech)
            .setCategory(NotificationCompat.CATEGORY_SERVICE)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .build();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            startForeground(NOTIFICATION_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK);
        } else {
            startForeground(NOTIFICATION_ID, notification);
        }
        acquireWakeLock();
        initializeAndSpeak(data, speech);
        return START_NOT_STICKY;
    }

    private void initializeAndSpeak(SharedData data, String speech) {
        try {
            tts = new TextToSpeech(getApplicationContext(), status -> {
                if (stopped) return;
                if (status != TextToSpeech.SUCCESS || tts == null) {
                    stopSelf();
                    return;
                }
                try {
                    configureVoice(data);
                    tts.setAudioAttributes(new AudioAttributes.Builder()
                        .setUsage(AudioAttributes.USAGE_MEDIA)
                        .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
                        .build());
                    tts.setSpeechRate(data.rate);
                    tts.setPitch(data.pitch);
                    tts.setOnUtteranceProgressListener(new UtteranceProgressListener() {
                        @Override public void onStart(String utteranceId) { }
                        @Override public void onDone(String utteranceId) { stopSelf(); }
                        @Override public void onStop(String utteranceId, boolean interrupted) { stopSelf(); }
                        @Override public void onError(String utteranceId) { stopSelf(); }
                        @Override public void onError(String utteranceId, int errorCode) { stopSelf(); }
                    });
                    Bundle params = new Bundle();
                    params.putFloat(TextToSpeech.Engine.KEY_PARAM_VOLUME, data.volume);
                    int result = tts.speak(speech, TextToSpeech.QUEUE_FLUSH, params, "clock-" + System.currentTimeMillis());
                    if (result == TextToSpeech.ERROR) stopSelf();
                } catch (Exception ignored) {
                    stopSelf();
                }
            });
        } catch (Exception ignored) {
            stopSelf();
        }
    }

    private void configureVoice(SharedData data) {
        Set<Voice> voices = tts.getVoices();
        if (voices != null && !voices.isEmpty()) {
            for (Voice voice : voices) {
                if (voice != null && data.voiceURI.equals(voice.getName())) {
                    tts.setVoice(voice);
                    return;
                }
            }
        }
        Locale locale = Locale.forLanguageTag(localeTag(data.lang));
        int result = tts.setLanguage(locale);
        if (result == TextToSpeech.LANG_MISSING_DATA || result == TextToSpeech.LANG_NOT_SUPPORTED) {
            tts.setLanguage(Locale.forLanguageTag(locale.getLanguage()));
        }
    }

    private String buildAnnouncement(SharedData data) {
        String time = formatClock(Calendar.getInstance(TimeZone.getTimeZone(data.timeZone)), data.lang, data.hour12);
        String template = data.template.trim();
        if (template.isEmpty()) {
            if ("en".equals(data.lang)) template = "It is {time}.";
            else if ("ar".equals(data.lang)) template = "{time}.";
            else template = "Il est {time}.";
        }
        return template.contains("{time}") ? template.replace("{time}", time) : template + " " + time;
    }

    private String formatClock(Calendar calendar, String lang, boolean hour12) {
        int hour = calendar.get(Calendar.HOUR_OF_DAY);
        int minute = calendar.get(Calendar.MINUTE);
        if ("en".equals(lang)) {
            SimpleDateFormat formatter = new SimpleDateFormat("h:mm a", Locale.UK);
            formatter.setTimeZone(calendar.getTimeZone());
            return formatter.format(calendar.getTime());
        }
        if ("fr".equals(lang)) {
            if (hour == 0 && minute == 0) return "minuit pile";
            if (hour == 12 && minute == 0) return "midi pile";
            int spokenHour = hour12 ? (hour % 12 == 0 ? 12 : hour % 12) : hour;
            String period = hour12 ? (hour < 12 ? "du matin" : hour < 18 ? "de l’après-midi" : "du soir") : "";
            String base = hour == 0 ? "minuit" : hour == 12 ? "midi" : spokenHour + (spokenHour == 1 ? " heure" : " heures");
            String minuteText = minute == 0 ? (hour12 ? "" : " pile") : " " + minute + (minute == 1 ? " minute" : " minutes");
            String result = base + minuteText;
            return period.isEmpty() ? result : result + " " + period;
        }
        int spokenHour = hour12 ? (hour % 12 == 0 ? 12 : hour % 12) : hour;
        if (hour12 && hour == 0 && minute == 0) return "منتصف الليل";
        if (hour12 && hour == 12 && minute == 0) return "الظهر";
        String period = hour12 ? (hour < 12 ? "صباحًا" : "مساءً") : "";
        String result = minute == 0
            ? "الساعة " + spokenHour + " تمامًا"
            : "الساعة " + spokenHour + " و " + minute + (minute == 1 ? " دقيقة" : " دقائق");
        return period.isEmpty() ? result : result + " " + period;
    }

    private SharedData readSettings() {
        android.content.SharedPreferences prefs = getSharedPreferences(ClockAnnouncementSchedulerPlugin.PREFS_NAME, Context.MODE_PRIVATE);
        SharedData data = new SharedData();
        data.lang = prefs.getString("lang", "fr");
        data.timeZone = prefs.getString("timeZone", "UTC");
        data.hour12 = prefs.getBoolean("hour12", false);
        data.template = prefs.getString("template", "");
        data.voiceURI = prefs.getString("voiceURI", "");
        data.rate = Math.max(0.5f, Math.min(2.0f, prefs.getFloat("rate", 1.0f)));
        data.pitch = Math.max(0.0f, Math.min(2.0f, prefs.getFloat("pitch", 1.0f)));
        data.volume = Math.max(0.0f, Math.min(1.0f, prefs.getFloat("volume", 1.0f)));
        return data;
    }

    private String localeTag(String lang) {
        if ("en".equals(lang)) return "en-GB";
        if ("ar".equals(lang)) return "ar-MA";
        return "fr-FR";
    }

    private String notificationTitle(String lang) {
        if ("en".equals(lang)) return "Talking clock";
        if ("ar".equals(lang)) return "الساعة الناطقة";
        return "Horloge parlante";
    }

    private void ensureNotificationChannel() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        NotificationManager manager = getSystemService(NotificationManager.class);
        if (manager == null) return;
        NotificationChannel channel = new NotificationChannel(CHANNEL_ID, "Horloge parlante", NotificationManager.IMPORTANCE_LOW);
        channel.setDescription("Annonce vocale de l’heure programmée");
        channel.setSound(null, null);
        manager.createNotificationChannel(channel);
    }

    private void acquireWakeLock() {
        PowerManager manager = (PowerManager) getSystemService(Context.POWER_SERVICE);
        if (manager == null) return;
        wakeLock = manager.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "prayerwork:clock_tts");
        wakeLock.setReferenceCounted(false);
        wakeLock.acquire(WAKE_LOCK_TIMEOUT_MS);
    }

    @Override public void onDestroy() {
        stopped = true;
        if (tts != null) {
            try { tts.stop(); tts.shutdown(); } catch (Exception ignored) { }
            tts = null;
        }
        if (wakeLock != null && wakeLock.isHeld()) {
            try { wakeLock.release(); } catch (Exception ignored) { }
            wakeLock = null;
        }
        stopForeground(STOP_FOREGROUND_REMOVE);
        NotificationManager manager = getSystemService(NotificationManager.class);
        if (manager != null) manager.cancel(NOTIFICATION_ID);
        super.onDestroy();
    }

    @Nullable @Override public IBinder onBind(Intent intent) { return null; }

    private static class SharedData {
        String lang;
        String timeZone;
        String template;
        String voiceURI;
        boolean hour12;
        float rate;
        float pitch;
        float volume;
    }
}