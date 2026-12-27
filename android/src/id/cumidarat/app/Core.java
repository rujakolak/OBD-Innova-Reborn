package id.cumidarat.app;

import android.content.Context;
import android.content.Intent;
import android.location.Location;
import android.location.LocationListener;
import android.location.LocationManager;
import android.media.AudioManager;
import android.media.ToneGenerator;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** Satu untuk seluruh app: scanner, perekaman, dan berkas. Tetap hidup selama layanan rekam berjalan. */
final class Core implements Ble.Listener, ElmEngine.Events, LocationListener {
    interface Ui { void send(String event, String json); }
    interface Reply { void ok(Object v); void fail(String why); }
    private static Core one;
    static Core get(Context c) { if (one == null) one = new Core(c.getApplicationContext()); return one; }

    final Context ctx; final Handler main = new Handler(Looper.getMainLooper()); final Ble ble; final ElmEngine engine; final Music music; private final File dir; private Journal journal; private boolean gps; private JSONObject missed; private Location here;
    private Ui ui;

    private Core(Context c) {
        ctx = c; dir = new File(c.getFilesDir(), "data"); dir.mkdirs(); try { journal = new Journal(new File(dir, "rekaman-berjalan.jsonl")); } catch (IOException e) { throw new RuntimeException(e); }
        ble = new Ble(c, main, this); music = new Music(c);
        engine = new ElmEngine(ble, new ElmEngine.Sched() { @Override public void post(Runnable r, long ms) { main.postDelayed(r, ms); } @Override public long now() { return SystemClock.elapsedRealtime(); } }, this);
    }

    void attach(Ui u) { ui = u; if (u != null) { if (missed != null) { emit("ble", missed.toString()); missed = null; } emit("resume", "true"); } }
    private void emit(String e, String json) { if (ui != null) ui.send(e, json); }
    static JSONObject obj(Object... kv) { JSONObject o = new JSONObject(); try { for (int i = 0; i < kv.length; i += 2) if (kv[i + 1] != null) o.put((String) kv[i], kv[i + 1]); } catch (JSONException e) { throw new RuntimeException(e); } return o; }

    // ---- scanner ----
    @Override public void state(String s, String name, String id, String msg) {
        String st = s; if (s.equals("ready") && engine.plan() != null) st = "live"; JSONObject o = obj("state", st, "name", name, "id", id, "message", msg);
        if (ui == null) missed = o; else emit("ble", o.toString()); if (st.equals("live")) engine.resume(); if (st.equals("off")) { stopGps(); ctx.stopService(new Intent(ctx, RecService.class)); }
    }
    @Override public void found(String id, String name, int rssi) { emit("found", obj("id", id, "name", name, "rssi", rssi).toString()); }
    @Override public void data(String s) { engine.receive(s); }
    @Override public void lost() { engine.linkLost(); }
    @Override public void parked(boolean y) { emit("parked", String.valueOf(y)); }
    @Override public void frame(String c, String r) { record(obj("t", System.currentTimeMillis(), "c", c, "r", r)); }

    /** Tulis ke jurnal dulu, baru tampilkan. */
    private void record(JSONObject f) { try { long o = journal.append(f.toString()); f.put("o", o); f.put("n", journal.end()); emit("frame", f.toString()); } catch (Exception e) { /* penyimpanan penuh: tampilan tetap jalan */ emit("frame", f.toString()); } }

    // ---- GPS ----
    Location here() { return here; }
    private void startGps() {
        if (gps) return; LocationManager m = (LocationManager) ctx.getSystemService(Context.LOCATION_SERVICE);
        for (String p : new String[] {LocationManager.GPS_PROVIDER, LocationManager.NETWORK_PROVIDER}) try { if (m.getProvider(p) == null) continue; Location l = m.getLastKnownLocation(p); if (here == null) here = l; m.requestLocationUpdates(p, 1000, 0, this, Looper.getMainLooper()); gps = true; break; } catch (SecurityException e) { return; }
    }
    private void stopGps() { if (!gps) return; gps = false; ((LocationManager) ctx.getSystemService(Context.LOCATION_SERVICE)).removeUpdates(this); }
    @Override public void onLocationChanged(Location l) { here = l; if (engine.plan() == null || l.getAccuracy() > 60) return; record(obj("t", System.currentTimeMillis(), "g", obj("lat", l.getLatitude(), "lon", l.getLongitude(), "spd", l.getSpeed() * 3.6, "crs", (double) l.getBearing()))); }
    @Override public void onStatusChanged(String p, int s, Bundle b) {} @Override public void onProviderEnabled(String p) {} @Override public void onProviderDisabled(String p) {}

    // ---- turbo timer: hanya alarm, mesin dimatikan pengemudi ----
    private final Runnable turbo = new Runnable() { @Override public void run() { Notes.turboDone(ctx); beep(); } };
    void beep() { try { final ToneGenerator t = new ToneGenerator(AudioManager.STREAM_ALARM, 90); t.startTone(ToneGenerator.TONE_CDMA_ALERT_CALL_GUARD, 700); main.postDelayed(new Runnable() { @Override public void run() { t.release(); } }, 900); } catch (RuntimeException e) { /* kanal suara sibuk */ } }

    // ---- berkas ----
    private File path(String n) throws IOException { if (!n.matches("[A-Za-z0-9_-]+\\.[a-z]+")) throw new IOException("Nama berkas tidak sah"); return new File(dir, n); }
    static String read(File f) throws IOException { InputStream i = new FileInputStream(f); try { ByteArrayOutputStream o = new ByteArrayOutputStream(); byte[] b = new byte[65536]; int n; while ((n = i.read(b)) > 0) o.write(b, 0, n); return o.toString("UTF-8"); } finally { i.close(); } }
    private static void write(File f, String s) throws IOException { File t = new File(f.getPath() + ".tmp"); FileOutputStream o = new FileOutputStream(t); try { o.write(s.getBytes("UTF-8")); o.getFD().sync(); } finally { o.close(); } if (!t.renameTo(f)) throw new IOException("Gagal menyimpan"); }

    /** true kalau permintaan ditangani di sini; sisanya milik layar. */
    boolean handle(String op, JSONObject a, final Reply r) throws Exception {
        if (op.equals("ble.scan")) ble.scan(); else if (op.equals("ble.stopScan")) ble.stopScan(); else if (op.equals("ble.connect")) ble.connect(a.getString("dev"));
        else if (op.equals("ble.disconnect")) { engine.stop(); ble.disconnect(); }
        else if (op.equals("elm.exec")) { engine.exec(a.getString("cmd"), Math.max(500, a.optLong("timeout", 4000)), new ElmEngine.Done() { @Override public void ok(String s) { r.ok(s); } @Override public void fail(String w) { r.fail(w); } }); return true; }
        else if (op.equals("plan.start")) { engine.start(plan(new JSONObject(a.getString("plan")))); startGps(); Notes.startService(ctx); }
        else if (op.equals("plan.stop")) engine.stop();
        else if (op.equals("journal.info")) { r.ok(obj("base", journal.base(), "size", journal.end())); return true; }
        else if (op.equals("journal.read")) { Journal.Part p = journal.read(a.getLong("off"), a.getInt("max")); r.ok(obj("text", p.text, "next", p.next, "size", journal.end())); return true; }
        else if (op.equals("journal.trim")) journal.trim(a.getLong("off"));
        else if (op.equals("file.read")) { File f = path(a.getString("name")); r.ok(f.exists() ? read(f) : null); return true; }
        else if (op.equals("file.write")) write(path(a.getString("name")), a.getString("text")); else if (op.equals("file.delete")) path(a.getString("name")).delete();
        else if (op.equals("file.list")) { JSONArray o = new JSONArray(); String[] l = dir.list(); if (l != null) for (String n : l) if (n.startsWith(a.getString("prefix"))) o.put(n); r.ok(o); return true; }
        else if (op.equals("timer.start")) { main.removeCallbacks(turbo); main.postDelayed(turbo, a.getLong("sec") * 1000); } else if (op.equals("timer.cancel")) main.removeCallbacks(turbo);
        else if (op.equals("alarm")) beep(); else if (op.equals("music.src")) { /* Android selalu mengikuti app yang berbunyi */ } else if (op.equals("music.cmd")) music.command(a.getString("cmd"));
        else return false;
        r.ok(null); return true;
    }
    static ElmEngine.Plan plan(JSONObject j) throws JSONException {
        ElmEngine.Plan p = new ElmEngine.Plan(); p.base = j.optString("base", ""); JSONArray i = j.getJSONArray("init"), q = j.getJSONArray("polls"); for (int k = 0; k < i.length(); k++) p.init.add(i.getString(k));
        for (int k = 0; k < q.length(); k++) { JSONObject o = q.getJSONObject(k); p.polls.add(new ElmEngine.Poll(o.getString("c"), o.getLong("ms"), o.has("h") ? o.getString("h") : null)); } return p;
    }
}
