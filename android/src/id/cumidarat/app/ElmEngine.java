package id.cumidarat.app;

import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.regex.Pattern;

/** Antrean perintah ELM327 dan putaran baca berkala. Semua dipanggil di satu thread. Kembaran ElmEngine.swift. */
final class ElmEngine {
    interface Link { boolean ready(); void write(String s); }
    interface Sched { void post(Runnable r, long ms); long now(); }
    interface Done { void ok(String reply); void fail(String why); }
    interface Events { void frame(String cmd, String reply); void parked(boolean yes); }
    static final class Poll { final String c, h; final long ms; Poll(String c, long ms, String h) { this.c = c; this.ms = ms; this.h = h; } }
    static final class Plan { final List<String> init = new ArrayList<String>(); String base = ""; final List<Poll> polls = new ArrayList<Poll>(); }
    private static final class Job { String cmd; long timeout; Done done; }

    private static final Pattern AT = Pattern.compile("^AT(I|@1|RV|DP|DPN|SH[0-9A-F]{3}|CRA([0-9A-F]{3})?|AR|Z|E0|L0|S0|H0|AT[012]|SP[0-9A-C]|SPA[0-9A-C]|ST[0-9A-F]{2}|CAF1|CFC1)$");
    private static final Pattern RD = Pattern.compile("^((01|02|06|09|21|22|1A)[0-9A-F]+|03|07|0A)$");

    private final Link link; private final Sched sched; private final Events events;
    long parkedDelay = 10000;
    private final ArrayDeque<Job> queue = new ArrayDeque<Job>();
    private Job current; private final StringBuilder buffer = new StringBuilder(); private int ticket;
    private Plan plan; private int run, index, bad; private String header = ""; private boolean parked;
    private final Map<String, Long> last = new HashMap<String, Long>();

    ElmEngine(Link l, Sched s, Events e) { link = l; sched = s; events = e; }

    Plan plan() { return plan; }

    /** Hapus kode, tulis, dan kontrol selalu ditolak. */
    static boolean isReadOnly(String cmd) { String c = cmd.toUpperCase().replace(" ", ""); return AT.matcher(c).matches() || RD.matcher(c).matches(); }

    static boolean isError(String r) { String t = r.toUpperCase(); for (String e : new String[] {"NO DATA", "NODATA", "UNABLE", "ERROR", "STOPPED", "?"}) if (t.contains(e)) return true; return false; }

    void exec(String cmd, long timeout, Done done) {
        if (!isReadOnly(cmd)) { done.fail("Perintah ditolak: hanya perintah baca yang boleh dikirim"); return; }
        Job j = new Job(); j.cmd = cmd; j.timeout = timeout; j.done = done; queue.add(j); pump();
    }

    private void pump() {
        while (current == null && !queue.isEmpty()) {
            Job j = queue.poll();
            if (!link.ready()) { j.done.fail("Scanner belum tersambung"); continue; }
            current = j; buffer.setLength(0); final int mine = ++ticket; link.write(j.cmd + "\r");
            sched.post(new Runnable() { @Override public void run() { if (ticket == mine && current != null) finish(null, "Scanner tidak menjawab"); } }, j.timeout);
        }
    }

    void receive(String s) { if (current == null) return; buffer.append(s); if (buffer.indexOf(">") >= 0) finish(buffer.toString(), null); }

    private void finish(String ok, String err) { Job j = current; current = null; ticket++; buffer.setLength(0); if (j != null) { if (ok != null) j.done.ok(ok); else j.done.fail(err); } pump(); }

    void linkLost() { run++; List<Job> w = new ArrayList<Job>(queue); queue.clear(); if (current != null) finish(null, "Scanner terputus"); for (Job j : w) j.done.fail("Scanner terputus"); }

    void start(Plan p) { plan = p; resume(); }
    void stop() { plan = null; run++; }

    /** Mulai, atau lanjutkan setelah Bluetooth pulih. */
    void resume() { if (plan == null) return; run++; last.clear(); index = 0; bad = 0; header = plan.base; setup(0, run); }

    private void setup(final int i, final int mine) {
        if (mine != run || plan == null) return; if (i >= plan.init.size()) { step(mine); return; }
        exec(plan.init.get(i), 4000, new Done() { @Override public void ok(String r) { setup(i + 1, mine); } @Override public void fail(String w) { setup(i + 1, mine); } });
    }

    private void after(long ms, final int mine) { sched.post(new Runnable() { @Override public void run() { step(mine); } }, ms); }

    private void step(final int mine) {
        if (mine != run || plan == null || plan.polls.isEmpty()) return;
        long now = sched.now(); int n = plan.polls.size();
        for (int o = 0; o < n; o++) {
            int i = (index + o) % n; final Poll p = plan.polls.get(i); Long t = last.get(p.c); if (t != null && now - t < p.ms) continue;
            index = i + 1; final String want = p.h != null ? p.h : plan.base;
            if (!want.isEmpty() && !want.equals(header)) exec("ATSH" + want, 3000, new Done() { @Override public void ok(String r) { go(); } @Override public void fail(String w) { go(); } void go() { if (mine != run) return; header = want; read(p.c, mine); } });
            else read(p.c, mine);
            return;
        }
        after(20, mine);
    }

    private void read(final String cmd, final int mine) {
        exec(cmd, 3000, new Done() {
            @Override public void ok(String r) { if (mine != run) return; events.frame(cmd, r); if (!cmd.startsWith("AT")) bad = isError(r) ? bad + 1 : 0; next(); }
            @Override public void fail(String w) { if (mine != run) return; bad++; next(); }
            void next() { last.put(cmd, sched.now()); boolean q = bad > 12; if (q != parked) { parked = q; events.parked(q); } after(q ? parkedDelay : bad > 0 ? 100 : 0, mine); }
        });
    }
}
