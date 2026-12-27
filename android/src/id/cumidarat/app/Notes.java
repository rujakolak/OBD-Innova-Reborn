package id.cumidarat.app;

import android.app.Notification;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;

/** Notifikasi. Kanal (Android 8+) dibuat lewat refleksi karena SDK pembangunnya lebih tua. */
final class Notes {
    private static final String REC = "rekam", TURBO = "turbo";
    private static void channel(Context c, String id, String name, int importance) {
        try { Class<?> k = Class.forName("android.app.NotificationChannel"); Object ch = k.getConstructor(String.class, CharSequence.class, int.class).newInstance(id, name, importance); NotificationManager.class.getMethod("createNotificationChannel", k).invoke(c.getSystemService(Context.NOTIFICATION_SERVICE), ch); } catch (Exception e) { throw new RuntimeException(e); }
    }
    private static Notification.Builder builder(Context c, String ch) { try { return Notification.Builder.class.getConstructor(Context.class, String.class).newInstance(c, ch); } catch (Exception e) { return new Notification.Builder(c); } }
    private static PendingIntent open(Context c) { return PendingIntent.getActivity(c, 0, new Intent(c, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP), PendingIntent.FLAG_IMMUTABLE); }

    static Notification recording(Context c) { channel(c, REC, "Perekaman perjalanan", 2); return builder(c, REC).setSmallIcon(R.drawable.ic_note).setContentTitle("Cumi Darat merekam").setContentText("Data mesin tetap dicatat di belakang layar.").setContentIntent(open(c)).setOngoing(true).build(); }
    static void turboDone(Context c) { channel(c, TURBO, "Turbo timer", 4); Notification n = builder(c, TURBO).setSmallIcon(R.drawable.ic_note).setContentTitle("Turbo timer selesai").setContentText("Kalau mobil sudah parkir, matikan mesin sekarang.").setContentIntent(open(c)).setAutoCancel(true).build(); ((NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE)).notify(2, n); }
    static void startService(Context c) { try { Context.class.getMethod("startForegroundService", Intent.class).invoke(c, new Intent(c, RecService.class)); } catch (Exception e) { /* dimulai saat app di belakang: rekaman tetap jalan selama proses hidup */ } }
}
