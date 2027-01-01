package org.prayerwork.mobile

import android.content.Context
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import androidx.glance.appwidget.updateAll
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch

@CapacitorPlugin(name = "PrayerWidget")
class PrayerWidgetPlugin : Plugin() {

    @PluginMethod
    fun updateWidgetData(call: PluginCall) {
        val currentTime = call.getString("currentTime")
        val gregorianDate = call.getString("gregorian_date")
        val hijriDate = call.getString("hijri_date")
        val nextPrayerName = call.getString("next_prayer_name")
        val nextPrayerCountdown = call.getString("next_prayer_countdown")
        val fajr = call.getString("fajr")
        val dhuhr = call.getString("dhuhr")
        val asr = call.getString("asr")
        val maghrib = call.getString("maghrib")
        val isha = call.getString("isha")
        val dailyDua = call.getString("daily_dua")

        val context = context
        val prefs = context.getSharedPreferences("PrayerWidgetData", Context.MODE_PRIVATE)
        prefs.edit().apply {
            currentTime?.let { putString("current_time", it) }
            gregorianDate?.let { putString("gregorian_date", it) }
            hijriDate?.let { putString("hijri_date", it) }
            nextPrayerName?.let { putString("next_prayer_name", it) }
            nextPrayerCountdown?.let { putString("next_prayer_countdown", it) }
            fajr?.let { putString("time_fajr", it) }
            dhuhr?.let { putString("time_dhuhr", it) }
            asr?.let { putString("time_asr", it) }
            maghrib?.let { putString("time_maghrib", it) }
            isha?.let { putString("time_isha", it) }
            dailyDua?.let { putString("daily_dua", it) }
            apply()
        }

        CoroutineScope(Dispatchers.IO).launch {
            try {
                PrayerScheduleWidget().updateAll(context)
            } catch (e: Exception) {
                e.printStackTrace()
            }
        }

        call.resolve()
    }
}
