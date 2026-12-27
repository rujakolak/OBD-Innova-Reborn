package id.cumidarat.app;

import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.os.IBinder;
import android.os.PowerManager;

/** Menjaga perekaman tetap hidup saat Google Maps atau app lain dibuka penuh. */
public class RecService extends Service {
    private PowerManager.WakeLock lock;
    @Override public IBinder onBind(Intent i) { return null; }
    @Override public int onStartCommand(Intent i, int f, int id) {
        startForeground(1, Notes.recording(this)); Core.get(this);
        if (lock == null) { lock = ((PowerManager) getSystemService(Context.POWER_SERVICE)).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "cumi:rekam"); lock.acquire(12 * 3600 * 1000L); } return START_NOT_STICKY;
    }
    @Override public void onDestroy() { if (lock != null && lock.isHeld()) lock.release(); super.onDestroy(); }
}
