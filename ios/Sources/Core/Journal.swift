import Foundation

/// Catatan mentah perjalanan yang sedang berjalan, satu baris JSON per jawaban ECU atau titik GPS.
/// Ditulis langsung ke berkas supaya data tidak hilang saat app ditutup iPadOS.
final class Journal {
    private let url: URL
    private var handle: FileHandle?
    /// Posisi absolut dari awal berkas; bertambah setiap kali bagian lama dibuang.
    private(set) var base = 0
    private var length = 0
    var end: Int { base + length }

    init(url: URL) {
        self.url = url
        if !FileManager.default.fileExists(atPath: url.path) {
            _ = FileManager.default.createFile(atPath: url.path, contents: nil)
        }
        open()
    }

    private func open() {
        handle = try? FileHandle(forUpdating: url)
        length = Int((try? handle?.seekToEnd()) ?? 0)
    }

    /// Mengembalikan posisi awal dan akhir baris yang baru ditulis.
    func append(_ object: [String: Any]) -> (Int, Int)? {
        guard var data = try? JSONSerialization.data(withJSONObject: object) else { return nil }
        data.append(0x0A)
        do {
            guard let handle else { return nil }
            _ = try handle.seekToEnd(); try handle.write(contentsOf: data)
        } catch { return nil }
        let start = end; length += data.count
        return (start, end)
    }

    /// Baca baris utuh mulai dari `offset`, paling banyak `max` byte.
    func read(from offset: Int, max: Int) -> (text: String, next: Int) {
        let from = Swift.max(offset, base)
        guard from < end, let handle else { return ("", from) }
        do {
            try handle.seek(toOffset: UInt64(from - base))
            guard let data = try handle.read(upToCount: max), let cut = data.lastIndex(of: 0x0A) else { return ("", from) }
            let whole = data[data.startIndex...cut]
            return (String(decoding: whole, as: UTF8.self), from + whole.count)
        } catch { return ("", from) }
    }

    /// Buang semua yang sudah tersimpan sebagai perjalanan.
    func trim(to offset: Int) {
        let cut = min(offset, end) - base
        guard cut > 0, let handle else { return }
        do {
            try handle.seek(toOffset: UInt64(cut))
            let rest = try handle.readToEnd() ?? Data()
            try handle.close()
            try rest.write(to: url, options: .atomic)
            base += cut
        } catch { /* berkas lama tetap dipakai */ }
        open()
    }
}
