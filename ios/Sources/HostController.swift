import AudioToolbox
import CoreLocation
import UIKit
import UserNotifications
import WebKit

/// Menampilkan antarmuka (folder web) dan melayani permintaannya: Bluetooth, GPS, berkas, peta, musik.
final class HostController: UIViewController, WKScriptMessageHandlerWithReply, WKUIDelegate, WKNavigationDelegate, CLLocationManagerDelegate {
    private var web: WKWebView!
    private var map: WKWebView?
    private let scanner = Scanner()
    private let gps = CLLocationManager()
    private var here: CLLocation?
    private var missed: Any?
    private let docs = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0]
    private lazy var data = docs.appendingPathComponent("Data")
    private lazy var journal = Journal(url: data.appendingPathComponent("rekaman-berjalan.jsonl"))
    private lazy var music = Music(folder: docs.appendingPathComponent("Musik"))
    private var active: Bool { UIApplication.shared.applicationState != .background }

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .systemBackground
        try? FileManager.default.createDirectory(at: data, withIntermediateDirectories: true)
        UIApplication.shared.isIdleTimerDisabled = true

        let cfg = WKWebViewConfiguration()
        cfg.userContentController.addScriptMessageHandler(self, contentWorld: .page, name: "cumi")
        web = WKWebView(frame: view.bounds, configuration: cfg)
        web.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        web.scrollView.contentInsetAdjustmentBehavior = .never
        web.scrollView.bounces = false
        web.uiDelegate = self; web.navigationDelegate = self
        view.addSubview(web)
        loadApp()

        scanner.onState = { [weak self] in
            self?.send("ble", $0)
            if $0["state"] as? String == "off" { self?.gps.stopUpdatingLocation() }
        }
        scanner.onFound = { [weak self] in self?.send("found", $0) }
        scanner.engine.onParked = { [weak self] in self?.send("parked", $0) }
        scanner.engine.onFrame = { [weak self] cmd, reply in self?.record(["c": cmd, "r": reply]) }
        music.onState = { [weak self] in self?.send("music", $0) }
        Timer.scheduledTimer(timeInterval: 1, target: self, selector: #selector(everySecond), userInfo: nil, repeats: true)
        NotificationCenter.default.addObserver(self, selector: #selector(wake), name: UIApplication.didBecomeActiveNotification, object: nil)
        gps.delegate = self
        gps.desiredAccuracy = kCLLocationAccuracyBestForNavigation
        gps.activityType = .automotiveNavigation
        gps.pausesLocationUpdatesAutomatically = false
    }

    @objc private func everySecond() { if active { music.publish() } }

    /// Kabar sambungan yang datang saat app di latar belakang disampaikan begitu layar kembali.
    @objc private func wake() {
        if let m = missed { missed = nil; send("ble", m) }
        send("resume", true)
    }

    private func loadApp() {
        let dir = Bundle.main.bundleURL.appendingPathComponent("web")
        web.loadFileURL(dir.appendingPathComponent("index.html"), allowingReadAccessTo: dir)
    }

    // MARK: kirim ke antarmuka

    private func send(_ event: String, _ value: Any) {
        if !active, event == "ble" { missed = value }
        guard active, let d = try? JSONSerialization.data(withJSONObject: [value]) else { return }
        web.evaluateJavaScript("window.cumiNative&&cumiNative('\(event)',\(String(decoding: d, as: UTF8.self))[0])", completionHandler: nil)
    }

    /// Simpan ke jurnal dulu, baru tampilkan. Di latar belakang hanya jurnal yang bertambah.
    private func record(_ body: [String: Any]) {
        var f = body; f["t"] = Int(Date().timeIntervalSince1970 * 1000)
        guard let (o, n) = journal.append(f) else { return }
        f["o"] = o; f["n"] = n
        send("frame", f)
    }

    // MARK: permintaan dari antarmuka

    func userContentController(_ c: WKUserContentController, didReceive message: WKScriptMessage) async -> (Any?, String?) {
        guard message.frameInfo.isMainFrame, let a = message.body as? [String: Any], let op = a["op"] as? String else { return (nil, "Permintaan tidak dikenal") }
        do { return (try await handle(op, a), nil) } catch { return (nil, error.localizedDescription) }
    }

    @MainActor private func handle(_ op: String, _ a: [String: Any]) async throws -> Any? {
        let text = { (k: String) in a[k] as? String ?? "" }
        let number = { (k: String) in (a[k] as? NSNumber)?.doubleValue ?? 0 }
        switch op {
        case "ble.scan": scanner.scan()
        case "ble.stopScan": scanner.stopScan()
        case "ble.connect":
            guard let id = UUID(uuidString: text("dev")) else { throw ElmError(message: "Scanner tidak dikenal") }
            scanner.connect(id)
        case "ble.disconnect": scanner.disconnect()
        case "elm.exec":
            let cmd = text("cmd"), wait = max(0.5, number("timeout") / 1000)
            return try await withCheckedThrowingContinuation { (k: CheckedContinuation<String, Error>) in
                scanner.engine.exec(cmd, timeout: wait) { k.resume(with: $0) }
            }
        case "plan.start":
            scanner.engine.start(try JSONDecoder().decode(PollPlan.self, from: Data(text("plan").utf8)))
            startGps()
        case "plan.stop": scanner.engine.stop()
        case "journal.info": return ["base": journal.base, "size": journal.end]
        case "journal.read":
            let r = journal.read(from: Int(number("off")), max: Int(number("max")))
            return ["text": r.text, "next": r.next, "size": journal.end] as [String: Any]
        case "journal.trim": journal.trim(to: Int(number("off")))
        case "file.read": return try? String(contentsOf: try path(text("name")), encoding: .utf8)
        case "file.write": try text("text").write(to: try path(text("name")), atomically: true, encoding: .utf8)
        case "file.delete": try? FileManager.default.removeItem(at: try path(text("name")))
        case "file.list":
            let p = text("prefix")
            return ((try? FileManager.default.contentsOfDirectory(atPath: data.path)) ?? []).filter { $0.hasPrefix(p) }
        case "share": try share(text("name"), text("text"))
        case "map.show": showMap(CGRect(x: number("x"), y: number("y"), width: number("w"), height: number("h")))
        case "map.hide": map?.isHidden = true
        case "map.route": loadMap("https://www.google.com/maps/dir/?api=1&travelmode=driving&destination=" + escape(text("q")))
        case "map.nav": navigate(text("q"))
        case "music.src": music.select(text("src"))
        case "music.cmd": music.command(text("cmd"))
        case "open":
            let apps = ["spotify": "https://open.spotify.com", "youtubemusic": "https://music.youtube.com"]
            if let s = apps[text("app")], let u = URL(string: s) { await UIApplication.shared.open(u) }
        case "timer.start": await startTimer(max(1, number("sec")))
        case "timer.cancel": UNUserNotificationCenter.current().removePendingNotificationRequests(withIdentifiers: ["turbo"])
        case "alarm": AudioServicesPlayAlertSound(1005)
        case "ui.dark":
            overrideUserInterfaceStyle = (a["on"] as? Bool ?? false) ? .dark : .light
        default: throw ElmError(message: "Permintaan tidak dikenal: " + op)
        }
        return nil
    }

    private func path(_ name: String) throws -> URL {
        guard name.range(of: "^[A-Za-z0-9_-]+\\.[a-z]+$", options: .regularExpression) != nil else { throw ElmError(message: "Nama berkas tidak sah") }
        return data.appendingPathComponent(name)
    }

    private func share(_ name: String, _ text: String) throws {
        let u = FileManager.default.temporaryDirectory.appendingPathComponent(name)
        try text.write(to: u, atomically: true, encoding: .utf8)
        let s = UIActivityViewController(activityItems: [u], applicationActivities: nil)
        s.popoverPresentationController?.sourceView = view
        s.popoverPresentationController?.sourceRect = CGRect(x: view.bounds.midX, y: view.bounds.midY, width: 1, height: 1)
        present(s, animated: true)
    }

    /// Alarm turbo timer tetap berbunyi walau layar sedang di app lain. Mesin dimatikan oleh pengemudi.
    private func startTimer(_ seconds: Double) async {
        let center = UNUserNotificationCenter.current()
        _ = try? await center.requestAuthorization(options: [.alert, .sound])
        let note = UNMutableNotificationContent()
        note.title = "Turbo timer selesai"
        note.body = "Kalau mobil sudah parkir, matikan mesin sekarang."
        note.sound = .default
        let when = UNTimeIntervalNotificationTrigger(timeInterval: seconds, repeats: false)
        try? await center.add(UNNotificationRequest(identifier: "turbo", content: note, trigger: when))
    }

    // MARK: Google Maps

    private func escape(_ s: String) -> String { s.addingPercentEncoding(withAllowedCharacters: .alphanumerics) ?? "" }

    private func showMap(_ r: CGRect) {
        if map == nil {
            let cfg = WKWebViewConfiguration()
            cfg.defaultWebpagePreferences.preferredContentMode = .mobile
            let m = WKWebView(frame: r, configuration: cfg)
            m.layer.cornerRadius = 22; m.clipsToBounds = true
            m.uiDelegate = self; m.navigationDelegate = self
            view.addSubview(m); map = m
            if gps.authorizationStatus == .notDetermined { gps.requestWhenInUseAuthorization() }
            let spot = here ?? gps.location
            let at = spot.map { "@\($0.coordinate.latitude),\($0.coordinate.longitude),16z" } ?? ""
            loadMap("https://www.google.com/maps/" + at)
        }
        map?.frame = r; map?.isHidden = false
    }

    private func loadMap(_ s: String) { if let u = URL(string: s) { map?.load(URLRequest(url: u)) } }

    private func navigate(_ q: String) {
        let app = URL(string: "comgooglemaps://" + (q.isEmpty ? "" : "?daddr=\(escape(q))&directionsmode=driving"))!
        let site = URL(string: "https://www.google.com/maps/dir/?api=1&travelmode=driving&dir_action=navigate" + (q.isEmpty ? "" : "&destination=\(escape(q))"))!
        UIApplication.shared.open(UIApplication.shared.canOpenURL(app) ? app : site)
    }

    func webView(_ w: WKWebView, decidePolicyFor action: WKNavigationAction) async -> WKNavigationActionPolicy {
        let scheme = action.request.url?.scheme?.lowercased() ?? ""
        if w === web { return ["file", "about", "blob", "data"].contains(scheme) ? .allow : .cancel }
        return ["https", "http", "about", "blob", "data"].contains(scheme) ? .allow : .cancel
    }

    func webView(_ w: WKWebView, createWebViewWith cfg: WKWebViewConfiguration, for action: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        if w === map, let u = action.request.url { map?.load(URLRequest(url: u)) }
        return nil
    }

    func webViewWebContentProcessDidTerminate(_ w: WKWebView) { if w === web { loadApp() } else { w.reload() } }

    // MARK: GPS

    private func startGps() {
        if gps.authorizationStatus == .notDetermined { gps.requestWhenInUseAuthorization() }
        // Lokasi latar belakang menjaga perekaman tetap jalan saat Google Maps dibuka penuh.
        gps.allowsBackgroundLocationUpdates = true
        gps.startUpdatingLocation()
    }

    func locationManager(_ m: CLLocationManager, didUpdateLocations list: [CLLocation]) {
        guard let l = list.last else { return }
        here = l
        guard scanner.engine.plan != nil, l.horizontalAccuracy >= 0, l.horizontalAccuracy < 60 else { return }
        record(["g": ["lat": l.coordinate.latitude, "lon": l.coordinate.longitude, "spd": max(0, l.speed) * 3.6, "crs": max(0, l.course)]])
    }

    func locationManager(_ m: CLLocationManager, didFailWithError error: Error) {}
}
