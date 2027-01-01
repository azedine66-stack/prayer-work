package org.prayerwork.mobile;

import android.app.AlarmManager;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;

import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import org.json.JSONArray;
import org.json.JSONObject;

@CapacitorPlugin(name = "AdhanScheduler")
public class AdhanSchedulerPlugin extends Plugin {

    private static final String PREFS_NAME = "AdhanSchedulerData";
    private static final String KEY_ENABLED = "enabled";
    private static final String KEY_ADHAN_FILE = "adhan_file";
    private static final String KEY_ALARMS = "alarms";
    private static final String KEY_SKIPPED = "skipped_alarms";
    private static final int ALARM_REQUEST_CODE = 8801;
    private static final int SHOW_APP_REQUEST_CODE = 8802;

    @PluginMethod
    public void syncAlarms(PluginCall call) {
        Boolean enabled = call.getBoolean("enabled", false);
        String adhanFile = AdhanPlaybackService.sanitizeAdhanFile(call.getString("adhanFile"));
        String alarmsJson = call.getString("alarms", "[]");

        Context context = getContext();
        SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        long now = System.currentTimeMillis();
        java.util.HashSet<Long> skipped = new java.util.HashSet<>();
        JSONArray oldSkipped;
        JSONArray cleanSkipped = new JSONArray();
        try {
            oldSkipped = new JSONArray(prefs.getString(KEY_SKIPPED, "[]"));
            for (int i = 0; i < oldSkipped.length(); i++) {
                long at = oldSkipped.optLong(i, 0L);
                if (at > now - 86400000L) {
                    skipped.add(at);
                    cleanSkipped.put(at);
                }
            }
        } catch (Exception ignored) { }
        JSONArray incoming;
        JSONArray filtered = new JSONArray();
        try {
            incoming = new JSONArray(alarmsJson != null ? alarmsJson : "[]");
            for (int i = 0; i < incoming.length(); i++) {
                JSONObject item = incoming.optJSONObject(i);
                if (item != null && !skipped.contains(item.optLong("atMillis", 0L))) filtered.put(item);
            }
        } catch (Exception ignored) {
            filtered = new JSONArray();
        }
        prefs.edit()
            .putBoolean(KEY_ENABLED, Boolean.TRUE.equals(enabled))
            .putString(KEY_ADHAN_FILE, adhanFile)
            .putString(KEY_ALARMS, filtered.toString())
            .putString(KEY_SKIPPED, cleanSkipped.toString())
            .apply();

        scheduleNextAlarm(context);
        call.resolve();
    }

    @PluginMethod
    public void stopAdhan(PluginCall call) {
        Context context = getContext();
        context.stopService(new Intent(context, AdhanPlaybackService.class));
        NotificationManager manager = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (manager != null) {
            manager.cancel(AdhanPlaybackService.NOTIFICATION_ID);
        }
        call.resolve();
    }

    @PluginMethod
    public void skipAlarm(PluginCall call) {
        long atMillis = call.getLong("atMillis", -1L);
        if (atMillis <= 0L) {
            call.reject("A valid prayer time is required");
            return;
        }
        Context context = getContext();
        SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        JSONArray current;
        JSONArray updated = new JSONArray();
        JSONArray skipped;
        try {
            current = new JSONArray(prefs.getString(KEY_ALARMS, "[]"));
            skipped = new JSONArray(prefs.getString(KEY_SKIPPED, "[]"));
            boolean alreadySkipped = false;
            for (int i = 0; i < skipped.length(); i++) {
                if (skipped.optLong(i, 0L) == atMillis) alreadySkipped = true;
            }
            if (!alreadySkipped) skipped.put(atMillis);
            for (int i = 0; i < current.length(); i++) {
                JSONObject item = current.optJSONObject(i);
                if (item != null && item.optLong("atMillis", 0L) != atMillis) updated.put(item);
            }
        } catch (Exception error) {
            call.reject("Could not update scheduled prayer alarms", error);
            return;
        }
        prefs.edit().putString(KEY_ALARMS, updated.toString()).putString(KEY_SKIPPED, skipped.toString()).apply();
        scheduleNextAlarm(context);
        call.resolve();
    }

    static void scheduleNextAlarm(Context context) {
        AlarmManager alarmManager = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (alarmManager == null) return;

        cancelPendingAlarm(context, alarmManager);

        SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        if (!prefs.getBoolean(KEY_ENABLED, false)) return;

        String defaultFile = AdhanPlaybackService.sanitizeAdhanFile(prefs.getString(KEY_ADHAN_FILE, "takbir.mp3"));
        String alarmsJson = prefs.getString(KEY_ALARMS, "[]");
        long now = System.currentTimeMillis();

        JSONObject next = null;
        long nextAt = Long.MAX_VALUE;
        try {
            JSONArray array = new JSONArray(alarmsJson);
            for (int i = 0; i < array.length(); i++) {
                JSONObject item = array.optJSONObject(i);
                if (item == null) continue;
                long atMillis = item.optLong("atMillis", 0L);
                if (atMillis > now + 1000L && atMillis < nextAt) {
                    nextAt = atMillis;
                    next = item;
                }
            }
        } catch (Exception ignored) {
            return;
        }

        if (next == null) return;

        Intent alarmIntent = new Intent(context, AdhanAlarmReceiver.class);
        alarmIntent.setAction(AdhanPlaybackService.ACTION_PLAY_ADHAN);
        alarmIntent.putExtra(AdhanPlaybackService.EXTRA_ADHAN_FILE, AdhanPlaybackService.sanitizeAdhanFile(next.optString("adhanFile", defaultFile)));
        alarmIntent.putExtra(AdhanPlaybackService.EXTRA_TITLE, next.optString("title", "Horaires de prière"));
        alarmIntent.putExtra(AdhanPlaybackService.EXTRA_BODY, next.optString("body", "C'est l'heure de la prière"));
        alarmIntent.putExtra(AdhanPlaybackService.EXTRA_STOP_LABEL, next.optString("stopLabel", "Arrêter l'adhan"));

        PendingIntent alarmPendingIntent = PendingIntent.getBroadcast(
            context,
            ALARM_REQUEST_CODE,
            alarmIntent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        Intent showIntent = new Intent(context, MainActivity.class);
        showIntent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent showPendingIntent = PendingIntent.getActivity(
            context,
            SHOW_APP_REQUEST_CODE,
            showIntent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        try {
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S || alarmManager.canScheduleExactAlarms()) {
                alarmManager.setAlarmClock(new AlarmManager.AlarmClockInfo(nextAt, showPendingIntent), alarmPendingIntent);
            } else {
                alarmManager.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, nextAt, alarmPendingIntent);
            }
        } catch (SecurityException ignored) {
            alarmManager.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, nextAt, alarmPendingIntent);
        }
    }

    private static void cancelPendingAlarm(Context context, AlarmManager alarmManager) {
        Intent alarmIntent = new Intent(context, AdhanAlarmReceiver.class);
        alarmIntent.setAction(AdhanPlaybackService.ACTION_PLAY_ADHAN);
        PendingIntent existing = PendingIntent.getBroadcast(
            context,
            ALARM_REQUEST_CODE,
            alarmIntent,
            PendingIntent.FLAG_NO_CREATE | PendingIntent.FLAG_IMMUTABLE
        );
        if (existing != null) {
            alarmManager.cancel(existing);
            existing.cancel();
        }
    }
}
