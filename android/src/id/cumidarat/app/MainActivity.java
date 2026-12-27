package id.cumidarat.app;

import android.Manifest;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Outline;
import android.location.Location;
import android.net.Uri;
import android.os.Bundle;
import android.view.View;
import android.view.ViewOutlineProvider;
import android.view.WindowManager;
import android.webkit.GeolocationPermissions;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import java.io.OutputStream;
import org.json.JSONObject;

/** Menampilkan folder web dan panel Google Maps di atasnya. */
public class MainActivity extends Activity implements Core.Ui {
    private static final int PICK = 1, SAVE = 2;
    private FrameLayout root; private WebView web, map; private Core core; private ValueCallback<Uri[]> picker; private String csv; private boolean live;

    @Override protected void onCreate(Bundle b) {
        super.onCreate(b); getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON); core = Core.get(this); root = new FrameLayout(this); setContentView(root); web = new WebView(this); root.addView(web, new FrameLayout.LayoutParams(-1, -1));
        WebSettings s = web.getSettings(); s.setJavaScriptEnabled(true); s.setTextZoom(100); s.setMediaPlaybackRequiresUserGesture(false); web.addJavascriptInterface(new Bridge(), "CumiAndroid");
        web.setWebViewClient(new WebViewClient() { @SuppressWarnings("deprecation") @Override public boolean shouldOverrideUrlLoading(WebView w, String u) { return !u.startsWith("file:///android_asset/"); } });
        web.setWebChromeClient(new WebChromeClient() { @Override public boolean onShowFileChooser(WebView w, ValueCallback<Uri[]> cb, FileChooserParams p) { if (picker != null) picker.onReceiveValue(null); picker = cb; try { startActivityForResult(new Intent(Intent.ACTION_GET_CONTENT).addCategory(Intent.CATEGORY_OPENABLE).setType("image/*"), PICK); } catch (ActivityNotFoundException e) { picker = null; return false; } return true; } });
        web.loadUrl("file:///android_asset/web/index.html");
        if (checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) != PackageManager.PERMISSION_GRANTED) requestPermissions(new String[] {Manifest.permission.ACCESS_FINE_LOCATION}, 1);
    }

    @Override protected void onResume() { super.onResume(); live = true; core.attach(this); core.main.post(second); full(); }
    @Override protected void onPause() { live = false; core.main.removeCallbacks(second); core.attach(null); super.onPause(); }
    @Override protected void onDestroy() { root.removeAllViews(); web.destroy(); if (map != null) map.destroy(); super.onDestroy(); }
    @Override public void onWindowFocusChanged(boolean f) { super.onWindowFocusChanged(f); if (f) full(); }
    @Override public void onBackPressed() { if (map != null && map.getVisibility() == View.VISIBLE && map.canGoBack()) map.goBack(); else moveTaskToBack(true); }
    private void full() { root.setSystemUiVisibility(View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY | View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_LAYOUT_STABLE | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION); }
    private final Runnable second = new Runnable() { @Override public void run() { if (!live) return; send("music", core.music.state().toString()); core.main.postDelayed(this, 1000); } };

    @Override public void send(String e, String json) { web.evaluateJavascript("window.cumiNative&&cumiNative('" + e + "'," + safe(json) + ")", null); }
    private static String safe(String j) { return j.replace("\u2028", "\\u2028").replace("\u2029", "\\u2029"); }

    private final class Bridge {
        @JavascriptInterface public void post(final int id, final String json) { core.main.post(new Runnable() { @Override public void run() { dispatch(id, json); } }); }
    }
    private void reply(int id, boolean ok, Object v) { String j = v == null ? "null" : v instanceof String ? JSONObject.quote((String) v) : v.toString(); web.evaluateJavascript("cumiReply(" + id + "," + ok + "," + safe(j) + ")", null); }

    private void dispatch(final int id, String json) {
        Core.Reply r = new Core.Reply() { @Override public void ok(Object v) { reply(id, true, v); } @Override public void fail(String w) { reply(id, false, w); } };
        try {
            JSONObject a = new JSONObject(json); String op = a.getString("op"); if (core.handle(op, a, r)) return;
            if (op.equals("map.show")) showMap(a); else if (op.equals("map.hide")) { if (map != null) map.setVisibility(View.GONE); }
            else if (op.equals("map.route")) loadMap("https://www.google.com/maps/dir/?api=1&travelmode=driving&destination=" + Uri.encode(a.getString("q"))); else if (op.equals("map.nav")) navigate(a.optString("q"));
            else if (op.equals("share")) { csv = a.getString("text"); startActivityForResult(new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("text/csv").putExtra(Intent.EXTRA_TITLE, a.getString("name")), SAVE); }
            else if (op.equals("open")) { if (a.getString("app").equals("access")) startActivity(new Intent("android.settings.ACTION_NOTIFICATION_LISTENER_SETTINGS")); } else if (!op.equals("ui.dark")) { r.fail("Permintaan tidak dikenal: " + op); return; }
            r.ok(null);
        } catch (Exception e) { r.fail(e.getMessage() == null ? "Terjadi kesalahan" : e.getMessage()); }
    }

    // ---- Google Maps ----
    private void showMap(JSONObject a) throws Exception {
        float d = getResources().getDisplayMetrics().density; FrameLayout.LayoutParams p = new FrameLayout.LayoutParams(Math.round((float) a.getDouble("w") * d), Math.round((float) a.getDouble("h") * d)); p.leftMargin = Math.round((float) a.getDouble("x") * d); p.topMargin = Math.round((float) a.getDouble("y") * d);
        if (map == null) {
            map = new WebView(this); WebSettings s = map.getSettings(); s.setJavaScriptEnabled(true); s.setDomStorageEnabled(true); s.setGeolocationEnabled(true); s.setAllowFileAccess(false); final float r = 22 * d;
            map.setOutlineProvider(new ViewOutlineProvider() { @Override public void getOutline(View v, Outline o) { o.setRoundRect(0, 0, v.getWidth(), v.getHeight(), r); } }); map.setClipToOutline(true);
            map.setWebViewClient(new WebViewClient() { @SuppressWarnings("deprecation") @Override public boolean shouldOverrideUrlLoading(WebView w, String u) { return !u.startsWith("https://"); } });
            map.setWebChromeClient(new WebChromeClient() { @Override public void onGeolocationPermissionsShowPrompt(String origin, GeolocationPermissions.Callback cb) { String h = Uri.parse(origin).getHost(); cb.invoke(origin, h != null && (h.equals("www.google.com") || h.equals("www.google.co.id") || h.equals("maps.google.com")), true); } });
            root.addView(map, p); Location l = core.here(); loadMap("https://www.google.com/maps/" + (l == null ? "" : "@" + l.getLatitude() + "," + l.getLongitude() + ",16z"));
        }
        map.setLayoutParams(p); map.setVisibility(View.VISIBLE);
    }
    private void loadMap(String u) { if (map != null) map.loadUrl(u); }
    private void navigate(String q) {
        Uri app = Uri.parse(q.isEmpty() ? "geo:0,0" : "google.navigation:q=" + Uri.encode(q));
        try { startActivity(new Intent(Intent.ACTION_VIEW, app).setPackage("com.google.android.apps.maps")); } catch (ActivityNotFoundException e) { startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse("https://www.google.com/maps/dir/?api=1&travelmode=driving&destination=" + Uri.encode(q)))); }
    }

    @Override protected void onActivityResult(int req, int res, Intent d) {
        if (req == PICK && picker != null) { picker.onReceiveValue(res == RESULT_OK && d != null && d.getData() != null ? new Uri[] {d.getData()} : null); picker = null; }
        if (req == SAVE && res == RESULT_OK && d != null && d.getData() != null && csv != null) try { OutputStream o = getContentResolver().openOutputStream(d.getData()); o.write(csv.getBytes("UTF-8")); o.close(); } catch (Exception e) { android.widget.Toast.makeText(this, "Berkas gagal disimpan", android.widget.Toast.LENGTH_LONG).show(); }
        csv = null;
    }
}
