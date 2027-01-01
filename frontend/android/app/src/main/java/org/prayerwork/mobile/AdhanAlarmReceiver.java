package org.prayerwork.mobile;

import android.app.NotificationManager;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

import androidx.core.content.ContextCompat;

public class AdhanAlarmReceiver extends BroadcastReceiver {

    @Override
    public void onReceive(Context context, Intent intent) {
        if (intent == null || intent.getAction() == null) return;
        String action = intent.getAction();

        if (AdhanPlaybackService.ACTION_STOP_ADHAN.equals(action)) {
            context.stopService(new Intent(context, AdhanPlaybackService.class));
            NotificationManager manager = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
            if (manager != null) {
                manager.cancel(AdhanPlaybackService.NOTIFICATION_ID);
            }
            return;
        }

        if (AdhanPlaybackService.ACTION_PLAY_ADHAN.equals(action)) {
            Intent serviceIntent = new Intent(context, AdhanPlaybackService.class);
            serviceIntent.setAction(AdhanPlaybackService.ACTION_PLAY_ADHAN);
            serviceIntent.putExtra(AdhanPlaybackService.EXTRA_ADHAN_FILE, intent.getStringExtra(AdhanPlaybackService.EXTRA_ADHAN_FILE));
            serviceIntent.putExtra(AdhanPlaybackService.EXTRA_TITLE, intent.getStringExtra(AdhanPlaybackService.EXTRA_TITLE));
            serviceIntent.putExtra(AdhanPlaybackService.EXTRA_BODY, intent.getStringExtra(AdhanPlaybackService.EXTRA_BODY));
            serviceIntent.putExtra(AdhanPlaybackService.EXTRA_STOP_LABEL, intent.getStringExtra(AdhanPlaybackService.EXTRA_STOP_LABEL));
            try {
                ContextCompat.startForegroundService(context, serviceIntent);
            } catch (Exception ignored) {
            }
            AdhanSchedulerPlugin.scheduleNextAlarm(context);
            return;
        }

        if (Intent.ACTION_BOOT_COMPLETED.equals(action)
            || Intent.ACTION_MY_PACKAGE_REPLACED.equals(action)
            || Intent.ACTION_TIME_CHANGED.equals(action)
            || Intent.ACTION_TIMEZONE_CHANGED.equals(action)) {
            AdhanSchedulerPlugin.scheduleNextAlarm(context);
        }
    }
}
