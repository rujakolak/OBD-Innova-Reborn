package id.cumidarat.app;

import java.io.File;
import java.io.IOException;
import java.io.RandomAccessFile;
import java.nio.charset.Charset;

/** Catatan mentah perjalanan yang sedang berjalan. Posisi bersifat absolut dan tidak mundur setelah dipangkas. */
final class Journal {
    private static final Charset U = Charset.forName("UTF-8");
    private final File file; private RandomAccessFile f; private long base, length;

    Journal(File file) throws IOException { this.file = file; open(); }
    private void open() throws IOException { f = new RandomAccessFile(file, "rw"); length = f.length(); }
    synchronized long base() { return base; }
    synchronized long end() { return base + length; }

    /** Menulis satu baris, mengembalikan posisi awalnya. */
    synchronized long append(String line) throws IOException { byte[] b = (line + "\n").getBytes(U); f.seek(length); f.write(b); long at = base + length; length += b.length; return at; }

    static final class Part { final String text; final long next; Part(String t, long n) { text = t; next = n; } }

    synchronized Part read(long off, int max) throws IOException {
        long from = Math.max(off, base); if (from >= base + length) return new Part("", from);
        byte[] b = new byte[(int) Math.min(max, base + length - from)]; f.seek(from - base); f.readFully(b); int n = b.length; while (n > 0 && b[n - 1] != '\n') n--;
        return new Part(new String(b, 0, n, U), from + n);
    }

    synchronized void trim(long off) throws IOException {
        long cut = Math.min(off, base + length) - base; if (cut <= 0) return;
        byte[] rest = new byte[(int) (length - cut)]; f.seek(cut); f.readFully(rest); File tmp = new File(file.getPath() + ".tmp");
        RandomAccessFile o = new RandomAccessFile(tmp, "rw"); o.setLength(0); o.write(rest); o.close(); f.close();
        if (tmp.renameTo(file)) base += cut; open();
    }
}
