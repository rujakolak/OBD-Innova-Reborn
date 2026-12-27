package id.cumidarat.app;

import java.io.File;
import java.util.*;

/** Uji ElmEngine & Journal versi Java di JVM biasa, dengan jam tiruan. */
public class EngineTest {
    static int fails; static void check(boolean ok, String n) { System.out.println((ok ? "ok    " : "GAGAL ") + n); if (!ok) fails++; }
    static final class T { long at; int seq; Runnable r; }
    static long clock; static int seq; static final PriorityQueue<T> q = new PriorityQueue<T>(64, new Comparator<T>() { public int compare(T a, T b) { return a.at != b.at ? Long.compare(a.at, b.at) : a.seq - b.seq; } });
    static void post(Runnable r, long ms) { T t = new T(); t.at = clock + ms; t.seq = seq++; t.r = r; q.add(t); }
    static void run(long ms) { long end = clock + ms; while (!q.isEmpty() && q.peek().at <= end) { T t = q.poll(); clock = t.at; t.r.run(); } clock = end; }

    public static void main(String[] a) throws Exception {
        final List<String> sent = new ArrayList<String>(), parked = new ArrayList<String>(); final Map<String, Integer> got = new HashMap<String, Integer>(); final boolean[] s = {true, true, false}; final ElmEngine[] e = new ElmEngine[1];
        e[0] = new ElmEngine(new ElmEngine.Link() {
            public boolean ready() { return s[0]; }
            public void write(String x) { final String c = x.trim(); sent.add(c); if (s[2]) return; final String r = c.startsWith("AT") ? "OK\r\r>" : s[1] ? "41" + c.substring(2) + "AA\r\r>" : "NO DATA\r\r>"; post(new Runnable() { public void run() { e[0].receive(r.substring(0, 3)); e[0].receive(r.substring(3)); } }, 40); }
        }, new ElmEngine.Sched() { public void post(Runnable r, long ms) { EngineTest.post(r, ms); } public long now() { return clock; } }, new ElmEngine.Events() { public void frame(String c, String r) { got.put(c, (got.containsKey(c) ? got.get(c) : 0) + 1); } public void parked(boolean y) { parked.add("" + y); } });
        final String[] res = {""}; ElmEngine.Done d = new ElmEngine.Done() { public void ok(String r) { res[0] = "ok"; } public void fail(String w) { res[0] = w; } };
        for (String c : new String[] {"04", "14FFFFFF", "2E0101FF", "2F0101", "3101", "1003", "ATMA"}) { res[0] = ""; e[0].exec(c, 1000, d); check(res[0].contains("ditolak"), "ditolak: " + c); } check(sent.isEmpty(), "tidak ada perintah tulis yang sampai ke scanner");
        ElmEngine.Plan p = new ElmEngine.Plan(); p.base = "7DF"; p.init.add("ATE0"); p.init.add("ATSP6"); p.polls.add(new ElmEngine.Poll("010C", 0, null)); p.polls.add(new ElmEngine.Poll("0105", 2000, null)); p.polls.add(new ElmEngine.Poll("2101", 1000, "7E0"));
        e[0].start(p); run(10000); check(sent.get(0).equals("ATE0") && sent.get(1).equals("ATSP6"), "inisialisasi lebih dulu"); check(got.get("010C") > 150, "PID cepat " + got.get("010C") + "× dalam 10 dtk"); check(got.get("0105") >= 4 && got.get("0105") <= 6, "PID lambat sesuai jadwal");
        int i = sent.indexOf("2101"); check(sent.get(i - 1).equals("ATSH7E0") && sent.get(i + 1).equals("ATSH7DF"), "alamat berpindah lalu kembali");
        s[1] = false; run(10000); check(parked.equals(Arrays.asList("true")), "mesin mati terdeteksi"); int n = sent.size(); run(60000); check(sent.size() - n < 20, "melambat saat mesin mati"); s[1] = true; run(12000); check(parked.size() == 2, "bangun lagi");
        s[0] = false; e[0].linkLost(); run(500); sent.clear(); s[0] = true; e[0].resume(); run(500); check(sent.get(0).equals("ATE0") && sent.contains("010C"), "lanjut setelah Bluetooth pulih");
        e[0].stop(); run(200); s[2] = true; e[0].exec("0100", 1000, d); run(1500); check(res[0].contains("tidak menjawab"), "batas waktu"); s[2] = false; e[0].exec("0100", 1000, d); run(200); check(res[0].equals("ok"), "antrean pulih");
        File f = File.createTempFile("jurnal", ".jsonl"); Journal j = new Journal(f); for (int k = 0; k < 100; k++) j.append("{\"t\":" + k + ",\"x\":\"é\"}"); long pos = 0; int lines = 0; while (true) { Journal.Part r = j.read(pos, 200); if (r.next == pos) break; pos = r.next; lines += r.text.split("\n").length; }
        check(lines == 100 && pos == j.end(), "jurnal utuh per potongan"); long mid = j.read(0, 200).next, end = j.end(); j.trim(mid); check(j.base() == mid && j.end() == end && j.read(mid, 1 << 20).next == end, "jurnal dipangkas tanpa kehilangan baris"); check(j.append("{}") == end, "posisi tetap urut"); check(new Journal(f).end() == j.end() - mid, "bertahan setelah app dibuka ulang"); f.delete();
        System.out.println(fails == 0 ? "SEMUA LOLOS" : fails + " gagal"); System.exit(fails);
    }
}
