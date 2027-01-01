package org.prayerwork.mobile;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.Calendar;
import java.util.TimeZone;

@CapacitorPlugin(name = "ClockAnnouncementScheduler")
public class ClockAnnouncementSchedulerPlugin extends Plugin {
    static final String PREFS_NAME = "ClockAnnouncementData";
    private static final int ALARM_REQUEST_CODE = 8811;
    private static final String ACTION_CLOCK_ANNOUNCEMENT = "org.prayerwork.mobile.ACTION_CLOCK_ANNOUNCEMENT";

    @PluginMethod
    public void syncSchedule(PluginCall call) {
        boolean enabled = Boolean.TRUE.equals(call.getBoolean("enabled", false));
        int interval = call.getInt("interval", 0);
        SharedPreferences prefs = getContext().getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        prefs.edit()
            .putBoolean("enabled", enabled && interval > 0)
            .putInt("interval", Math.max(0, interval))
            .putString("timeZone", call.getString("timeZone", "UTC"))
            .putString("lang", call.getString("lang", "fr"))
            .putBoolean("hour12", Boolean.TRUE.equals(call.getBoolean("hour12", false)))
            .putString("template", call.getString("template", ""))
            .putString("voiceURI", call.getString("voiceURI", ""))
            .putFloat("rate", call.getFloat("rate", 1.0f))
            .putFloat("pitch", call.getFloat("pitch", 1.0f))
            .putFloat("volume", call.getFloat("volume", 1.0f))
            .apply();
        scheduleNextAlarm(getContext());
        call.resolve();
    }

    static void scheduleNextAlarm(Context context) {
        AlarmManager manager = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (manager == null) return;
        PendingIntent existing = pendingIntent(context, PendingIntent.FLAG_NO_CREATE);
        if (existing != null) {
            manager.cancel(existing);
            existing.cancel();
        }
        SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        if (!prefs.getBoolean("enabled", false)) return;
        int interval = prefs.getInt("interval", 0);
        if (interval <= 0) return;
        String zoneId = prefs.getString("timeZone", "UTC");
        Calendar next = Calendar.getInstance(TimeZone.getTimeZone(zoneId == null ? "UTC" : zoneId));
        int remainder = next.get(Calendar.MINUTE) % interval;
        next.add(Calendar.MINUTE, remainder == 0 ? interval : interval - remainder);
        next.set(Calendar.SECOND, 0);
        next.set(Calendar.MILLISECOND, 0);
        PendingIntent alarm = pendingIntent(context, PendingIntent.FLAG_UPDATE_CURRENT);
        if (alarm == null) return;
        try {
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S || manager.canScheduleExactAlarms()) {
                manager.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, next.getTimeInMillis(), alarm);
            } else {
                manager.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, next.getTimeInMillis(), alarm);
            }
        } catch (SecurityException ignored) {
            manager.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, next.getTimeInMillis(), alarm);
        }
    }

    static boolean isEnabled(Context context) {
        return context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE).getBoolean("enabled", false);
    }

    static String getAction() { return ACTION_CLOCK_ANNOUNCEMENT; }

    private static PendingIntent pendingIntent(Context context, int mode) {
        Intent intent = new Intent(context, ClockAnnouncementReceiver.class).setAction(ACTION_CLOCK_ANNOUNCEMENT);
        return PendingIntent.getBroadcast(context, ALARM_REQUEST_CODE, intent, mode | PendingIntent.FLAG_IMMUTABLE);
    }
}