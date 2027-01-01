package org.prayerwork.mobile;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.content.res.AssetFileDescriptor;
import android.media.AudioAttributes;
import android.media.MediaPlayer;
import android.os.Build;
import android.os.IBinder;
import android.os.PowerManager;

import androidx.annotation.Nullable;
import androidx.core.app.NotificationCompat;

import java.util.Arrays;
import java.util.HashSet;
import java.util.Set;

public class AdhanPlaybackService extends Service {

    static final String ACTION_PLAY_ADHAN = "org.prayerwork.mobile.ACTION_PLAY_ADHAN";
    static final String ACTION_STOP_ADHAN = "org.prayerwork.mobile.ACTION_STOP_ADHAN";
    static final String EXTRA_ADHAN_FILE = "adhan_file";
    static final String EXTRA_TITLE = "title";
    static final String EXTRA_BODY = "body";
    static final String EXTRA_STOP_LABEL = "stop_label";
    static final String CHANNEL_ID = "adhan_playback_channel";
    static final int NOTIFICATION_ID = 9001;

    private static final long WAKE_LOCK_TIMEOUT_MS = 5 * 60 * 1000L;
    private static final Set<String> ALLOWED_FILES = new HashSet<>(Arrays.asList(
        "takbir.mp3",
        "makkah.mp3",
        "madinah.mp3",
        "fajr.mp3"
    ));

    private MediaPlayer mediaPlayer;
    private PowerManager.WakeLock wakeLock;

    @Override
    public void onCreate() {
        super.onCreate();
        ensureNotificationChannel();
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        String action = intent != null ? intent.getAction() : ACTION_PLAY_ADHAN;
        if (ACTION_STOP_ADHAN.equals(action)) {
            stopPlaybackAndFinish();
            return START_NOT_STICKY;
        }

        String rawFile = intent != null ? intent.getStringExtra(EXTRA_ADHAN_FILE) : null;
        String adhanFile = sanitizeAdhanFile(rawFile);
        String title = nonEmpty(intent != null ? intent.getStringExtra(EXTRA_TITLE) : null, "Horaires de prière");
        String body = nonEmpty(intent != null ? intent.getStringExtra(EXTRA_BODY) : null, "C'est l'heure de la prière");
        String stopLabel = nonEmpty(intent != null ? intent.getStringExtra(EXTRA_STOP_LABEL) : null, "Arrêter l'adhan");

        Notification notification = buildNotification(title, body, stopLabel);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            startForeground(NOTIFICATION_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK);
        } else {
            startForeground(NOTIFICATION_ID, notification);
        }

        acquireWakeLock();
        startAdhanAudio(adhanFile);
        return START_NOT_STICKY;
    }

    private void startAdhanAudio(String fileName) {
        releaseMediaPlayer();
        try {
            AssetFileDescriptor afd = getAssets().openFd("public/adhan/" + fileName);
            MediaPlayer player = new MediaPlayer();
            player.setAudioAttributes(
                new AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_ALARM)
                    .setContentType(AudioAttributes.CONTENT_TYPE_MUSIC)
                    .build()
            );
            player.setDataSource(afd.getFileDescriptor(), afd.getStartOffset(), afd.getLength());
            afd.close();
            player.setVolume(1f, 1f);
            player.setOnCompletionListener(mp -> stopPlaybackAndFinish());
            player.setOnErrorListener((mp, what, extra) -> {
                stopPlaybackAndFinish();
                return true;
            });
            player.prepare();
            player.start();
            mediaPlayer = player;
        } catch (Exception e) {
            stopPlaybackAndFinish();
        }
    }

    private Notification buildNotification(String title, String body, String stopLabel) {
        Intent openIntent = new Intent(this, MainActivity.class);
        openIntent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent openPendingIntent = PendingIntent.getActivity(
            this,
            9002,
            openIntent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        Intent stopIntent = new Intent(this, AdhanAlarmReceiver.class);
        stopIntent.setAction(ACTION_STOP_ADHAN);
        PendingIntent stopPendingIntent = PendingIntent.getBroadcast(
            this,
            9003,
            stopIntent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        return new NotificationCompat.Builder(this, CHANNEL_ID)
            .setSmallIcon(R.mipmap.ic_launcher)
            .setContentTitle(title)
            .setContentText(body)
            .setCategory(NotificationCompat.CATEGORY_ALARM)
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setOngoing(true)
            .setAutoCancel(false)
            .setContentIntent(openPendingIntent)
            .setDeleteIntent(stopPendingIntent)
            .addAction(android.R.drawable.ic_menu_close_clear_cancel, stopLabel, stopPendingIntent)
            .build();
    }

    private void ensureNotificationChannel() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        NotificationManager manager = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        if (manager == null) return;
        NotificationChannel channel = new NotificationChannel(
            CHANNEL_ID,
            "Adhan",
            NotificationManager.IMPORTANCE_HIGH
        );
        channel.setDescription("Lecture de l'adhan et contrôle d'arrêt");
        channel.setSound(null, null);
        channel.enableVibration(true);
        channel.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
        manager.createNotificationChannel(channel);
    }

    private void acquireWakeLock() {
        releaseWakeLock();
        PowerManager powerManager = (PowerManager) getSystemService(Context.POWER_SERVICE);
        if (powerManager == null) return;
        wakeLock = powerManager.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "prayerwork:adhan_wakelock");
        wakeLock.setReferenceCounted(false);
        wakeLock.acquire(WAKE_LOCK_TIMEOUT_MS);
    }

    private void releaseWakeLock() {
        if (wakeLock != null && wakeLock.isHeld()) {
            try {
                wakeLock.release();
            } catch (Exception ignored) {
            }
        }
        wakeLock = null;
    }

    private void releaseMediaPlayer() {
        if (mediaPlayer != null) {
            try {
                if (mediaPlayer.isPlaying()) {
                    mediaPlayer.stop();
                }
            } catch (Exception ignored) {
            }
            try {
                mediaPlayer.release();
            } catch (Exception ignored) {
            }
            mediaPlayer = null;
        }
    }

    private void stopPlaybackAndFinish() {
        releaseMediaPlayer();
        releaseWakeLock();
        stopForeground(STOP_FOREGROUND_REMOVE);
        NotificationManager manager = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        if (manager != null) {
            manager.cancel(NOTIFICATION_ID);
        }
        stopSelf();
    }

    @Override
    public void onDestroy() {
        releaseMediaPlayer();
        releaseWakeLock();
        super.onDestroy();
    }

    @Nullable
    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    static String sanitizeAdhanFile(@Nullable String raw) {
        if (raw == null || raw.trim().isEmpty()) return "takbir.mp3";
        String value = raw.trim();
        int slash = value.lastIndexOf('/');
        if (slash >= 0) {
            value = value.substring(slash + 1);
        }
        return ALLOWED_FILES.contains(value) ? value : "takbir.mp3";
    }

    private static String nonEmpty(@Nullable String value, String fallback) {
        return (value != null && !value.trim().isEmpty()) ? value.trim() : fallback;
    }
}
