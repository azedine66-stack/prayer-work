package org.prayerwork.mobile

import android.content.Context
import androidx.compose.runtime.Composable
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.glance.GlanceId
import androidx.glance.GlanceModifier
import androidx.glance.appwidget.GlanceAppWidget
import androidx.glance.appwidget.provideContent
import androidx.glance.background
import androidx.glance.layout.*
import androidx.glance.text.FontWeight
import androidx.glance.text.Text
import androidx.glance.text.TextStyle
import androidx.glance.unit.ColorProvider

class PrayerScheduleWidget : GlanceAppWidget() {
    override suspend fun provideGlance(context: Context, id: GlanceId) {
        val prefs = context.getSharedPreferences("PrayerWidgetData", Context.MODE_PRIVATE)
        val currentTime = prefs.getString("current_time", "12:00") ?: "12:00"
        val gregorianDate = prefs.getString("gregorian_date", "5 Mars 2026") ?: ""
        val hijriDate = prefs.getString("hijri_date", "15 Ramadan 1447") ?: ""
        val nextPrayerName = prefs.getString("next_prayer_name", "Asr") ?: "Asr"
        val nextPrayerCountdown = prefs.getString("next_prayer_countdown", "01h 14m") ?: "00h 00m"
        val dailyDua = prefs.getString("daily_dua", "Seigneur, pardonne-moi et fais-moi miséricorde.") ?: ""

        val fajr = prefs.getString("time_fajr", "05:12") ?: ""
        val dhuhr = prefs.getString("time_dhuhr", "12:45") ?: ""
        val asr = prefs.getString("time_asr", "16:15") ?: ""
        val maghrib = prefs.getString("time_maghrib", "18:30") ?: ""
        val isha = prefs.getString("time_isha", "19:55") ?: ""

        provideContent {
            PrayerWidgetContent(
                currentTime, gregorianDate, hijriDate,
                nextPrayerName, nextPrayerCountdown,
                fajr, dhuhr, asr, maghrib, isha,
                dailyDua
            )
        }
    }
}

@Composable
fun PrayerWidgetContent(
    currentTime: String,
    gregorianDate: String,
    hijriDate: String,
    nextPrayer: String,
    countdown: String,
    fajr: String,
    dhuhr: String,
    asr: String,
    maghrib: String,
    isha: String,
    dua: String
) {
    Column(
        modifier = GlanceModifier
            .fillMaxSize()
            .background(androidx.compose.ui.graphics.Color.DarkGray)
            .padding(10.dp)
    ) {
        Row(
            modifier = GlanceModifier.fillMaxWidth(),
            horizontalAlignment = Alignment.Horizontal.Start,
            verticalAlignment = Alignment.Vertical.CenterVertically
        ) {
            Text(
                text = currentTime,
                style = TextStyle(fontWeight = FontWeight.Bold, fontSize = 14.sp, color = ColorProvider(android.graphics.Color.WHITE))
            )
            Spacer(modifier = GlanceModifier.width(6.dp))
            Text(
                text = "$hijriDate • $gregorianDate",
                style = TextStyle(fontSize = 10.sp, color = ColorProvider(android.graphics.Color.LTGRAY))
            )
        }

        Spacer(modifier = GlanceModifier.height(6.dp))

        Box(
            modifier = GlanceModifier
                .fillMaxWidth()
                .background(androidx.compose.ui.graphics.Color.Gray)
                .padding(6.dp)
        ) {
            Column {
                Text(
                    text = "Prochaine : $nextPrayer",
                    style = TextStyle(fontSize = 11.sp, color = ColorProvider(android.graphics.Color.LTGRAY))
                )
                Text(
                    text = "Dans $countdown",
                    style = TextStyle(fontWeight = FontWeight.Bold, fontSize = 13.sp, color = ColorProvider(android.graphics.Color.YELLOW))
                )
            }
        }

        Spacer(modifier = GlanceModifier.height(6.dp))

        Row(modifier = GlanceModifier.fillMaxWidth(), horizontalAlignment = Alignment.Horizontal.CenterHorizontally) {
            PrayerTimeItem("Fajr", fajr)
            PrayerTimeItem("Dhuhr", dhuhr)
            PrayerTimeItem("Asr", asr)
            PrayerTimeItem("Maghrib", maghrib)
            PrayerTimeItem("Isha", isha)
        }

        Spacer(modifier = GlanceModifier.height(6.dp))

        Text(
            text = "🤲 \"$dua\"",
            style = TextStyle(fontSize = 9.sp, color = ColorProvider(android.graphics.Color.WHITE))
        )
    }
}

@Composable
fun PrayerTimeItem(name: String, time: String) {
    Column(
        modifier = GlanceModifier.padding(horizontal = 3.dp),
        horizontalAlignment = Alignment.Horizontal.CenterHorizontally
    ) {
        Text(text = name, style = TextStyle(fontSize = 9.sp, color = ColorProvider(android.graphics.Color.LTGRAY)))
        Text(text = time, style = TextStyle(fontWeight = FontWeight.Bold, fontSize = 10.sp, color = ColorProvider(android.graphics.Color.WHITE)))
    }
}
