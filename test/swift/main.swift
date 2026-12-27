import Foundation
// Uji mesin polling & jurnal memakai scanner tiruan. Jalankan: lihat test/README di README.md
var fails = 0
func check(_ ok: Bool, _ name: String) { print(ok ? "ok   " : "GAGAL", name); if !ok { fails += 1 } }
func wait(_ s: Double) { RunLoop.main.run(until: Date().addingTimeInterval(s)) }

final class Fake: ElmTransport {
    var isReady = true, engineOn = true, mute = false, sent: [String] = []
    weak var e: ElmEngine?
    func write(_ t: String) {
        let c = t.trimmingCharacters(in: .whitespacesAndNewlines); sent.append(c); if mute { return }
        let r = c.hasPrefix("AT") ? "OK\r\r>" : engineOn ? "41" + c.dropFirst(2) + "AA\r\r>" : "NO DATA\r\r>"
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.002) { // jawaban datang terpotong seperti paket BLE
            let m = r.index(r.startIndex, offsetBy: min(3, r.count)); self.e?.receive(String(r[..<m])); self.e?.receive(String(r[m...]))
        }
    }
}
let f = Fake(), e = ElmEngine(); f.e = e; e.transport = f; e.parkedDelay = 0.05
var got: [String: Int] = [:], parked: [Bool] = []
e.onFrame = { c, r in got[c, default: 0] += 1; if f.engineOn, !c.hasPrefix("AT") { precondition(r.hasPrefix("41") && r.contains(">")) } }
e.onParked = { parked.append($0) }

let json = #"{"init":["ATE0","ATSP6"],"base":"7DF","polls":[{"c":"010C","ms":0},{"c":"0105","ms":200},{"c":"2101","ms":100,"h":"7E0"}]}"#
let plan = try! JSONDecoder().decode(PollPlan.self, from: Data(json.utf8))
var denied = false; e.exec("04") { if case .failure = $0 { denied = true } }
check(denied && f.sent.isEmpty, "perintah hapus kode (04) tidak pernah sampai ke scanner")
e.start(plan); wait(1)
check(f.sent.prefix(2) == ["ATE0", "ATSP6"], "inisialisasi dikirim lebih dulu")
check((got["010C"] ?? 0) > 60, "PID cepat dibaca terus: \(got["010C"] ?? 0)×/dtk")
check((3...7).contains(got["0105"] ?? 0), "PID lambat mengikuti jadwal: \(got["0105"] ?? 0)×")
if let i = f.sent.firstIndex(of: "2101") { check(f.sent[i-1] == "ATSH7E0" && f.sent[i+1] == "ATSH7DF", "alamat berpindah lalu kembali") } else { check(false, "2101 terbaca") }
f.engineOn = false; wait(1.8); check(parked == [true], "mesin mati terdeteksi"); let n = f.sent.count; wait(0.5); check(f.sent.count - n < 40, "polling melambat saat mesin mati")
f.engineOn = true; wait(0.4); check(parked == [true, false], "bangun lagi saat mesin menyala")
f.isReady = false; e.linkLost(); wait(0.1); f.sent = []; f.isReady = true; e.resume(); wait(0.2); check(f.sent.first == "ATE0" && f.sent.contains("010C"), "lanjut sendiri setelah Bluetooth pulih")
e.stop(); wait(0.1); f.mute = true; var late = ""; e.exec("0100", timeout: 0.1) { if case .failure(let x) = $0 { late = x.localizedDescription } }; wait(0.3); check(late.contains("tidak menjawab"), "batas waktu bekerja")
f.mute = false; var again = false; e.exec("0100") { if case .success = $0 { again = true } }; wait(0.1); check(again, "antrean pulih setelah batas waktu")

let url = FileManager.default.temporaryDirectory.appendingPathComponent("j\(getpid()).jsonl")
let j = Journal(url: url); var off = 0
for i in 0..<100 { let (o, n) = j.append(["t": i, "r": "4\r>"])!; precondition(o == off); off = n }
var pos = 0, lines = 0; while true { let r = j.read(from: pos, max: 200); if r.next == pos { break }; pos = r.next; lines += r.text.split(separator: "\n").count }
check(lines == 100 && pos == j.end, "jurnal terbaca utuh per potongan")
let mid = j.read(from: 0, max: 200).next; j.trim(to: mid); let left = j.read(from: mid, max: 1_000_000)
check(j.base == mid && left.next == off, "jurnal dipangkas tanpa kehilangan baris"); let a = j.append(["t": 1])!; check(a.0 == off, "posisi tetap urut setelah dipangkas")
let k = Journal(url: url); check(k.end == a.1 - mid, "jurnal bertahan setelah app dibuka ulang")
try? FileManager.default.removeItem(at: url)
print(fails == 0 ? "SEMUA LOLOS" : "\(fails) gagal"); exit(fails == 0 ? 0 : 1)
