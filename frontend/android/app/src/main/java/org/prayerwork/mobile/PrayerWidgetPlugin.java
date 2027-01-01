package org.prayerwork.mobile;

import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import android.content.Context;
import android.content.SharedPreferences;

import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "PrayerWidget")
public class PrayerWidgetPlugin extends Plugin {

    @PluginMethod
    public void updateWidgetData(PluginCall call) {
        Context context = getContext();
        SharedPreferences prefs = context.getSharedPreferences(PrayerWidgetProvider.PREFS_NAME, Context.MODE_PRIVATE);
        SharedPreferences.Editor editor = prefs.edit();

        putStringIfPresent(call, editor, "city", "selected_city");
        putStringIfPresent(call, editor, "timezone", "timezone");
        putStringIfPresent(call, editor, "lang", "lang");
        putStringIfPresent(call, editor, "data_date", "data_date");
        putStringIfPresent(call, editor, "currentTime", "current_time");
        putStringIfPresent(call, editor, "gregorian_date", "gregorian_date");
        putStringIfPresent(call, editor, "hijri_date", "hijri_date");
        putStringIfPresent(call, editor, "next_prayer_name", "next_prayer_name");
        putStringIfPresent(call, editor, "next_prayer_countdown", "next_prayer_countdown");
        putStringIfPresent(call, editor, "fajr", "time_fajr");
        putStringIfPresent(call, editor, "dhuhr", "time_dhuhr");
        putStringIfPresent(call, editor, "asr", "time_asr");
        putStringIfPresent(call, editor, "maghrib", "time_maghrib");
        putStringIfPresent(call, editor, "isha", "time_isha");
        putStringIfPresent(call, editor, "label_fajr", "label_fajr");
        putStringIfPresent(call, editor, "label_dhuhr", "label_dhuhr");
        putStringIfPresent(call, editor, "label_asr", "label_asr");
        putStringIfPresent(call, editor, "label_maghrib", "label_maghrib");
        putStringIfPresent(call, editor, "label_isha", "label_isha");
        putStringIfPresent(call, editor, "daily_dua", "daily_dua");

        Boolean hour12 = call.getBoolean("hour12");
        if (hour12 != null) {
            editor.putBoolean("hour12", hour12);
        }

        Integer hijriAdjustment = call.getInt("hijri_adjustment");
        if (hijriAdjustment != null) {
            editor.putInt("hijri_adjustment", hijriAdjustment);
        }

        String scheduleMeta = call.getString("schedule_meta");
        String monthSchedule = call.getString("month_schedule");
        if (scheduleMeta != null) {
            String previousMeta = prefs.getString("schedule_meta", "");
            boolean metaChanged = !scheduleMeta.equals(previousMeta);
            editor.putString("schedule_meta", scheduleMeta);
            if (monthSchedule != null) {
                editor.putString("month_schedule", monthSchedule);
                editor.putString("month_schedule_meta", scheduleMeta);
            } else if (metaChanged) {
                editor.remove("month_schedule");
                editor.remove("month_schedule_meta");
                if (call.getString("fajr") == null && !citySourceKey(scheduleMeta).equals(citySourceKey(previousMeta))) {
                    editor.remove("data_date");
                    editor.remove("gregorian_date");
                    editor.remove("hijri_date");
                    editor.remove("time_fajr");
                    editor.remove("time_dhuhr");
                    editor.remove("time_asr");
                    editor.remove("time_maghrib");
                    editor.remove("time_isha");
                }
            }
        } else if (monthSchedule != null) {
            editor.putString("month_schedule", monthSchedule);
        }

        editor.apply();

        // Update all widget instances
        AppWidgetManager appWidgetManager = AppWidgetManager.getInstance(context);
        ComponentName thisWidget = new ComponentName(context, PrayerWidgetProvider.class);
        int[] appWidgetIds = appWidgetManager.getAppWidgetIds(thisWidget);
        if (appWidgetIds != null && appWidgetIds.length > 0) {
            for (int appWidgetId : appWidgetIds) {
                PrayerWidgetProvider.updateAppWidget(context, appWidgetManager, appWidgetId);
            }
        }

        call.resolve();
    }

    private static void putStringIfPresent(PluginCall call, SharedPreferences.Editor editor, String callKey, String prefKey) {
        String value = call.getString(callKey);
        if (value != null) {
            editor.putString(prefKey, value);
        }
    }

    private static String citySourceKey(String meta) {
        if (meta == null || meta.isEmpty()) return "";
        int first = meta.indexOf('|');
        if (first < 0) return meta;
        int second = meta.indexOf('|', first + 1);
        return second < 0 ? meta : meta.substring(0, second);
    }
}
