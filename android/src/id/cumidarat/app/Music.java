package id.cumidarat.app;

import android.content.ComponentName;
import android.content.Context;
import android.graphics.Bitmap;
import android.media.AudioManager;
import android.media.MediaMetadata;
import android.media.session.MediaController;
import android.media.session.MediaSessionManager;
import android.media.session.PlaybackState;
import android.os.SystemClock;
import android.util.Base64;
import android.view.KeyEvent;
import java.io.ByteArrayOutputStream;
import java.util.List;
import org.json.JSONObject;

/** Mengikuti app musik apa pun yang sedang berbunyi: Spotify, YouTube Music, dan lainnya. */
final class Music {
    private final Context c; private String artKey = "", art = "";
    Music(Context c) { this.c = c; }

    private MediaController now() throws SecurityException {
        List<MediaController> l = ((MediaSessionManager) c.getSystemService(Context.MEDIA_SESSION_SERVICE)).getActiveSessions(new ComponentName(c, MediaAccess.class));
        for (MediaController m : l) if (playing(m)) return m; return l.isEmpty() ? null : l.get(0);
    }
    private static boolean playing(MediaController m) { PlaybackState s = m.getPlaybackState(); return s != null && s.getState() == PlaybackState.STATE_PLAYING; }

    JSONObject state() {
        try {
            MediaController m = now(); if (m == null || m.getMetadata() == null) return Core.obj("title", "", "artist", "", "playing", false, "access", true, "art", "");
            MediaMetadata d = m.getMetadata(); PlaybackState s = m.getPlaybackState(); String t = str(d, MediaMetadata.METADATA_KEY_TITLE), a = str(d, MediaMetadata.METADATA_KEY_ARTIST); long pos = 0;
            if (s != null) { pos = s.getPosition(); if (playing(m)) pos += SystemClock.elapsedRealtime() - s.getLastPositionUpdateTime(); }
            Bitmap b = d.getBitmap(MediaMetadata.METADATA_KEY_ALBUM_ART); if (b == null) b = d.getBitmap(MediaMetadata.METADATA_KEY_ART); String k = t + a + (b != null); if (!k.equals(artKey)) { artKey = k; art = b == null ? "" : encode(b); }
            return Core.obj("title", t, "artist", a, "dur", d.getLong(MediaMetadata.METADATA_KEY_DURATION) / 1000.0, "pos", Math.max(0, pos) / 1000.0, "playing", playing(m), "access", true, "art", art);
        } catch (SecurityException e) { return Core.obj("title", "", "artist", "", "playing", ((AudioManager) c.getSystemService(Context.AUDIO_SERVICE)).isMusicActive(), "access", false, "art", ""); }
    }
    private static String str(MediaMetadata d, String k) { String s = d.getString(k); return s == null ? "" : s; }
    private static String encode(Bitmap b) { ByteArrayOutputStream o = new ByteArrayOutputStream(); Bitmap.createScaledBitmap(b, 160, 160, true).compress(Bitmap.CompressFormat.JPEG, 75, o); return "data:image/jpeg;base64," + Base64.encodeToString(o.toByteArray(), Base64.NO_WRAP); }

    void command(String cmd) {
        try { MediaController m = now(); if (m != null) { MediaController.TransportControls t = m.getTransportControls(); if (cmd.equals("next")) t.skipToNext(); else if (cmd.equals("prev")) t.skipToPrevious(); else if (playing(m)) t.pause(); else t.play(); return; } } catch (SecurityException e) { /* tanpa izin: pakai tombol media umum */ }
        int k = cmd.equals("next") ? KeyEvent.KEYCODE_MEDIA_NEXT : cmd.equals("prev") ? KeyEvent.KEYCODE_MEDIA_PREVIOUS : KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE; AudioManager a = (AudioManager) c.getSystemService(Context.AUDIO_SERVICE); a.dispatchMediaKeyEvent(new KeyEvent(KeyEvent.ACTION_DOWN, k)); a.dispatchMediaKeyEvent(new KeyEvent(KeyEvent.ACTION_UP, k));
    }
}
