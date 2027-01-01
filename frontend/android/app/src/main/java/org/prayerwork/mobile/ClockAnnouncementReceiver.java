package org.prayerwork.mobile;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import androidx.core.content.ContextCompat;

public class ClockAnnouncementReceiver extends BroadcastReceiver {
    @Override public void onReceive(Context context, Intent intent) {
        if (intent == null || intent.getAction() == null) return;
        String action = intent.getAction();
        if (ClockAnnouncementSchedulerPlugin.getAction().equals(action)) {
            if (ClockAnnouncementSchedulerPlugin.isEnabled(context)) {
                try {
                    ContextCompat.startForegroundService(context, new Intent(context, ClockAnnouncementService.class));
                } catch (Exception ignored) { }
            }
            ClockAnnouncementSchedulerPlugin.scheduleNextAlarm(context);
            return;
        }
        if (Intent.ACTION_BOOT_COMPLETED.equals(action)
            || Intent.ACTION_MY_PACKAGE_REPLACED.equals(action)
            || Intent.ACTION_TIME_CHANGED.equals(action)
            || Intent.ACTION_TIMEZONE_CHANGED.equals(action)) {
            ClockAnnouncementSchedulerPlugin.scheduleNextAlarm(context);
        }
    }
}