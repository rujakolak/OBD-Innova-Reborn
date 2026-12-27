import Foundation

/// Jalur kirim data ke scanner (Bluetooth di iPad, tiruan saat pengujian).
protocol ElmTransport: AnyObject {
    var isReady: Bool { get }
    func write(_ text: String)
}

struct ElmError: LocalizedError {
    let message: String
    var errorDescription: String? { message }
}

struct PollPlan: Decodable {
    struct Poll: Decodable { let c: String; let ms: Double; let h: String? }
    let setup: [String]
    let base: String
    let polls: [Poll]
    enum CodingKeys: String, CodingKey { case setup = "init", base, polls }
}

/// Antrean perintah ELM327 dan putaran baca berkala. Semua dipanggil di main queue.
final class ElmEngine {
    weak var transport: ElmTransport?
    var onFrame: ((String, String) -> Void)?
    var onParked: ((Bool) -> Void)?
    /// Jeda saat mobil tidak menjawab (mesin mati).
    var parkedDelay: TimeInterval = 10

    private struct Job { let cmd: String; let timeout: TimeInterval; let done: (Result<String, Error>) -> Void }
    private var queue: [Job] = []
    private var current: Job?
    private var buffer = ""
    private var ticket = 0

    private(set) var plan: PollPlan?
    private var run = 0
    private var last: [String: TimeInterval] = [:]
    private var index = 0
    private var header = ""
    private var bad = 0
    private var parked = false

    // MARK: perintah tunggal

    func exec(_ cmd: String, timeout: TimeInterval = 4, done: @escaping (Result<String, Error>) -> Void) {
        guard ElmEngine.isReadOnly(cmd) else {
            done(.failure(ElmError(message: "Perintah ditolak: hanya perintah baca yang boleh dikirim"))); return
        }
        queue.append(Job(cmd: cmd, timeout: timeout, done: done))
        pump()
    }

    private func pump() {
        guard current == nil, !queue.isEmpty else { return }
        let job = queue.removeFirst()
        guard let link = transport, link.isReady else {
            job.done(.failure(ElmError(message: "Scanner belum tersambung"))); pump(); return
        }
        current = job; buffer = ""; ticket += 1
        let mine = ticket
        link.write(job.cmd + "\r")
        DispatchQueue.main.asyncAfter(deadline: .now() + job.timeout) { [weak self] in
            guard let self, self.ticket == mine, self.current != nil else { return }
            self.finish(.failure(ElmError(message: "Scanner tidak menjawab")))
        }
    }

    func receive(_ text: String) {
        guard current != nil else { return }
        buffer += text
        if buffer.contains(">") { finish(.success(buffer)) }
    }

    private func finish(_ result: Result<String, Error>) {
        let job = current
        current = nil; ticket += 1; buffer = ""
        job?.done(result)
        pump()
    }

    /// Dipanggil saat Bluetooth putus.
    func linkLost() {
        run += 1
        let waiting = queue; queue = []
        if current != nil { finish(.failure(ElmError(message: "Scanner terputus"))) }
        waiting.forEach { $0.done(.failure(ElmError(message: "Scanner terputus"))) }
    }

    // MARK: putaran baca

    func start(_ plan: PollPlan) { self.plan = plan; resume() }

    func stop() { plan = nil; run += 1 }

    /// Mulai atau lanjutkan setelah sambungan pulih, termasuk saat app di latar belakang.
    func resume() {
        guard let plan else { return }
        run += 1; last = [:]; index = 0; bad = 0; header = plan.base
        setup(plan.setup, run)
    }

    private func setup(_ rest: [String], _ mine: Int) {
        guard mine == run else { return }
        guard let first = rest.first else { step(mine); return }
        exec(first) { [weak self] _ in self?.setup(Array(rest.dropFirst()), mine) }
    }

    private func after(_ seconds: TimeInterval, _ mine: Int) {
        DispatchQueue.main.asyncAfter(deadline: .now() + seconds) { [weak self] in self?.step(mine) }
    }

    private func step(_ mine: Int) {
        guard mine == run, let plan, !plan.polls.isEmpty else { return }
        let now = ProcessInfo.processInfo.systemUptime
        for offset in 0..<plan.polls.count {
            let i = (index + offset) % plan.polls.count
            let poll = plan.polls[i]
            if let t = last[poll.c], (now - t) * 1000 < poll.ms { continue }
            index = i + 1
            let want = poll.h ?? plan.base
            if !want.isEmpty, want != header {
                exec("ATSH" + want) { [weak self] _ in
                    guard let self, mine == self.run else { return }
                    self.header = want; self.read(poll.c, mine)
                }
            } else { read(poll.c, mine) }
            return
        }
        after(0.02, mine)
    }

    private func read(_ cmd: String, _ mine: Int) {
        exec(cmd, timeout: 3) { [weak self] result in
            guard let self, mine == self.run else { return }
            self.last[cmd] = ProcessInfo.processInfo.systemUptime
            switch result {
            case .success(let text):
                self.onFrame?(cmd, text)
                if !cmd.hasPrefix("AT") { self.bad = ElmEngine.isError(text) ? self.bad + 1 : 0 }
            case .failure: self.bad += 1
            }
            let quiet = self.bad > 12
            if quiet != self.parked { self.parked = quiet; self.onParked?(quiet) }
            self.after(quiet ? self.parkedDelay : (self.bad > 0 ? 0.1 : 0), mine)
        }
    }

    // MARK: aturan

    static func isError(_ text: String) -> Bool {
        let t = text.uppercased()
        return ["NO DATA", "NODATA", "UNABLE", "ERROR", "STOPPED", "?"].contains { t.contains($0) }
    }

    /// Lapis pengaman kedua (yang pertama ada di pid.js). Hapus kode, tulis, dan kontrol selalu ditolak.
    static func isReadOnly(_ cmd: String) -> Bool {
        let c = cmd.uppercased().replacingOccurrences(of: " ", with: "")
        let ok = [
            "^AT(I|@1|RV|DP|DPN|SH[0-9A-F]{3}|CRA([0-9A-F]{3})?|AR|Z|E0|L0|S0|H0|AT[012]|SP[0-9A-C]|SPA[0-9A-C]|ST[0-9A-F]{2}|CAF1|CFC1)$",
            "^(01|02|06|09|21|22|1A)[0-9A-F]+$", "^(03|07|0A)$",
        ]
        return ok.contains { c.range(of: $0, options: .regularExpression) != nil }
    }
}
