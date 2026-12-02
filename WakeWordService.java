package com.cyrus.app.wake;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;
import android.speech.RecognitionListener;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;

import com.cyrus.app.MainActivity;
import com.cyrus.app.R;

import java.util.ArrayList;
import java.util.Locale;

/**
 * Low-power-ish always-on wake word. Android has no public always-on hotword
 * API for third-party apps, so this loops SpeechRecognizer inside a
 * foreground service. OEM battery policy can still throttle it — the app
 * therefore asks for a battery-optimization exemption.
 */
public class WakeWordService extends Service implements RecognitionListener {
    public static volatile boolean running = false;
    public static volatile boolean woken = false;
    public static volatile String lastKeyword = "";
    private static final String CHANNEL = "cyrus_wake";
    private SpeechRecognizer recognizer;
    private PowerManager.WakeLock wakeLock;
    private final Handler main = new Handler(Looper.getMainLooper());
    private boolean restarting = false;

    @Override public IBinder onBind(Intent intent) { return null; }

    @Override public void onCreate() {
        super.onCreate();
        running = true;
        createChannel();
        Notification notification = new Notification.Builder(this, CHANNEL)
            .setContentTitle("CYRUS عم يسمع")
            .setContentText("قول «سايروس» بأي وقت عشان أفيق")
            .setSmallIcon(R.drawable.ic_stat_cyrus)
            .setContentIntent(PendingIntent.getActivity(this, 0, new Intent(this, MainActivity.class), PendingIntent.FLAG_IMMUTABLE))
            .setOngoing(true)
            .build();
        if (Build.VERSION.SDK_INT >= 34) {
            startForeground(42, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE);
        } else {
            startForeground(42, notification);
        }
        PowerManager pm = (PowerManager) getSystemService(POWER_SERVICE);
        if (pm != null) {
            wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "cyrus:wake");
            wakeLock.setReferenceCounted(false);
            wakeLock.acquire(10 * 60 * 1000L);
        }
        startListening();
    }

    @Override public int onStartCommand(Intent intent, int flags, int startId) { return START_STICKY; }

    @Override public void onDestroy() {
        running = false;
        main.removeCallbacksAndMessages(null);
        if (recognizer != null) { try { recognizer.destroy(); } catch (Exception ignored) {} recognizer = null; }
        if (wakeLock != null && wakeLock.isHeld()) wakeLock.release();
        super.onDestroy();
    }

    private void createChannel() {
        NotificationManager nm = getSystemService(NotificationManager.class);
        if (nm != null) nm.createNotificationChannel(new NotificationChannel(CHANNEL, "CYRUS Wake Word", NotificationManager.IMPORTANCE_LOW));
    }

    private void startListening() {
        main.post(() -> {
            if (!running) return;
            try {
                if (recognizer == null) {
                    if (!SpeechRecognizer.isRecognitionAvailable(this)) return;
                    recognizer = SpeechRecognizer.createSpeechRecognizer(this);
                    recognizer.setRecognitionListener(this);
                }
                Intent intent = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
                intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_FREE_FORM);
                intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE, "ar-JO");
                intent.putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true);
                intent.putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 3);
                intent.putExtra(RecognizerIntent.EXTRA_CALLING_PACKAGE, getPackageName());
                recognizer.startListening(intent);
            } catch (Exception ignored) { scheduleRestart(1500); }
        });
    }

    private void scheduleRestart(long delay) {
        if (!running || restarting) return;
        restarting = true;
        main.postDelayed(() -> { restarting = false; startListening(); }, delay);
    }

    private static String normalize(String s) {
        if (s == null) return "";
        return s.toLowerCase(Locale.ROOT)
            .replace("أ", "ا").replace("إ", "ا").replace("آ", "ا")
            .replace("ى", "ي").replace("ة", "ه").replaceAll("[^a-z\\u0600-\\u06FF ]", " ");
    }

    private void check(ArrayList<String> results) {
        if (results == null) return;
        for (String r : results) {
            String n = normalize(r);
            if (n.contains("cyrus") || n.contains("syrus") || n.contains("سايروس") || n.contains("سيروس") || n.contains("صايروس")) {
                onWake(n.contains("cyrus") || n.contains("syrus") ? "Cyrus" : "سايروس");
                return;
            }
        }
    }

    private void onWake(String keyword) {
        woken = true;
        lastKeyword = keyword;
        PowerManager pm = (PowerManager) getSystemService(POWER_SERVICE);
        if (pm != null) {
            PowerManager.WakeLock screen = pm.newWakeLock(
                PowerManager.SCREEN_BRIGHT_WAKE_LOCK | PowerManager.ACQUIRE_CAUSES_WAKEUP | PowerManager.ON_AFTER_RELEASE,
                "cyrus:screen");
            screen.acquire(15_000L);
        }
        Intent launch = new Intent(this, MainActivity.class);
        launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        launch.putExtra("cyrus_wake", true);
        launch.putExtra("cyrus_keyword", keyword);
        startActivity(launch);
        scheduleRestart(1200);
    }

    @Override public void onResults(Bundle results) { check(results.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)); scheduleRestart(350); }
    @Override public void onPartialResults(Bundle partialResults) { check(partialResults.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)); }
    @Override public void onError(int error) { scheduleRestart(error == SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS ? 8000 : 900); }
    @Override public void onReadyForSpeech(Bundle params) {}
    @Override public void onBeginningOfSpeech() {}
    @Override public void onRmsChanged(float rmsdB) {}
    @Override public void onBufferReceived(byte[] buffer) {}
    @Override public void onEndOfSpeech() {}
    @Override public void onEvent(int eventType, Bundle params) {}
}
