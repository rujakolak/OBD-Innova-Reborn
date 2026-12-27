import CoreBluetooth
import Foundation

/// Sambungan Bluetooth LE ke Vgate iCar Pro (dan scanner ELM327 BLE lain).
final class Scanner: NSObject, CBCentralManagerDelegate, CBPeripheralDelegate, ElmTransport {
    let engine = ElmEngine()
    var onState: (([String: Any]) -> Void)?
    var onFound: (([String: Any]) -> Void)?

    private var central: CBCentralManager?
    private var known: [UUID: CBPeripheral] = [:]
    private var device: CBPeripheral?
    private var writer: CBCharacteristic?
    private var listener: CBCharacteristic?
    private var pendingServices = 0
    private var wanted: UUID?
    private var wantScan = false
    var isReady: Bool { writer != nil && device?.state == .connected }

    override init() { super.init(); engine.transport = self }

    private func boot() {
        if central == nil { central = CBCentralManager(delegate: self, queue: .main) }
    }

    func scan() {
        wantScan = true; boot()
        guard let central, central.state == .poweredOn else { return }
        onState?(["state": "scanning"])
        central.scanForPeripherals(withServices: nil)
    }

    func stopScan() { wantScan = false; if central?.state == .poweredOn { central?.stopScan() } }

    func connect(_ id: UUID) {
        wanted = id; boot()
        guard let central, central.state == .poweredOn else { return }
        guard let p = known[id] ?? central.retrievePeripherals(withIdentifiers: [id]).first else { scan(); return }
        stopScan()
        device = p; p.delegate = self
        onState?(["state": "connecting", "name": p.name ?? "Scanner"])
        // Permintaan ini menunggu tanpa batas waktu, jadi scanner tersambung sendiri begitu mobil menyala.
        central.connect(p)
    }

    func disconnect() {
        wanted = nil; stopScan(); engine.stop(); engine.linkLost()
        if let device { central?.cancelPeripheralConnection(device) }
        writer = nil; device = nil
        onState?(["state": "off"])
    }

    func write(_ text: String) {
        guard let device, let writer else { return }
        let type: CBCharacteristicWriteType = writer.properties.contains(.write) ? .withResponse : .withoutResponse
        let data = Data(text.utf8), size = max(20, device.maximumWriteValueLength(for: type))
        var i = 0
        while i < data.count {
            device.writeValue(data.subdata(in: i..<min(i + size, data.count)), for: writer, type: type); i += size
        }
    }

    // MARK: central

    func centralManagerDidUpdateState(_ central: CBCentralManager) {
        switch central.state {
        case .poweredOn: if let wanted { connect(wanted) } else if wantScan { scan() }
        case .unauthorized: onState?(["state": "error", "message": "Izin Bluetooth dimatikan. Buka Pengaturan iPad, pilih Cumi Darat, lalu nyalakan Bluetooth."])
        case .poweredOff: engine.linkLost(); writer = nil; onState?(["state": "error", "message": "Bluetooth iPad mati. Nyalakan dulu, scanner akan tersambung sendiri."])
        default: break
        }
    }

    func centralManager(_ central: CBCentralManager, didDiscover p: CBPeripheral, advertisementData: [String: Any], rssi: NSNumber) {
        guard let name = p.name ?? advertisementData[CBAdvertisementDataLocalNameKey] as? String, !name.isEmpty else { return }
        known[p.identifier] = p
        if p.identifier == wanted { connect(p.identifier); return }
        onFound?(["id": p.identifier.uuidString, "name": name, "rssi": rssi.intValue])
    }

    func centralManager(_ central: CBCentralManager, didConnect p: CBPeripheral) {
        writer = nil; listener = nil; p.discoverServices(nil)
    }

    func centralManager(_ central: CBCentralManager, didFailToConnect p: CBPeripheral, error: Error?) { retry(p) }
    func centralManager(_ central: CBCentralManager, didDisconnectPeripheral p: CBPeripheral, error: Error?) {
        writer = nil; listener = nil; engine.linkLost(); retry(p)
    }

    private func retry(_ p: CBPeripheral) {
        guard wanted == p.identifier else { return }
        onState?(["state": "connecting", "name": p.name ?? "Scanner"])
        DispatchQueue.main.asyncAfter(deadline: .now() + 1) { [weak self] in
            guard let self, self.wanted == p.identifier, p.state == .disconnected else { return }
            self.central?.connect(p)
        }
    }

    // MARK: peripheral

    func peripheral(_ p: CBPeripheral, didDiscoverServices error: Error?) {
        let list = p.services ?? []
        pendingServices = list.count
        list.forEach { p.discoverCharacteristics(nil, for: $0) }
    }

    func peripheral(_ p: CBPeripheral, didDiscoverCharacteristicsFor service: CBService, error: Error?) {
        pendingServices -= 1
        guard pendingServices <= 0, writer == nil else { return }
        // Vgate iCar Pro: layanan 18F0, notify 2AF0, write 2AF1. Lainnya dicocokkan dari sifatnya.
        let services = (p.services ?? []).sorted { a, _ in a.uuid == CBUUID(string: "18F0") }
        for s in services where !["180A", "180F", "1800", "1801"].contains(s.uuid.uuidString) {
            let cs = s.characteristics ?? []
            let n = cs.first { $0.properties.contains(.notify) || $0.properties.contains(.indicate) }
            let w = cs.first { $0.properties.contains(.write) || $0.properties.contains(.writeWithoutResponse) }
            if let n, let w { listener = n; writer = w; p.setNotifyValue(true, for: n); return }
        }
        wanted = nil
        central?.cancelPeripheralConnection(p)
        onState?(["state": "error", "message": "Perangkat ini bukan scanner OBD yang dikenali."])
    }

    func peripheral(_ p: CBPeripheral, didUpdateNotificationStateFor c: CBCharacteristic, error: Error?) {
        guard c.isNotifying, c.uuid == listener?.uuid else { return }
        let info: [String: Any] = ["name": p.name ?? "Scanner", "id": p.identifier.uuidString]
        if engine.plan != nil {
            onState?(info.merging(["state": "live"]) { $1 }); engine.resume()
        } else { onState?(info.merging(["state": "ready"]) { $1 }) }
    }

    func peripheral(_ p: CBPeripheral, didUpdateValueFor c: CBCharacteristic, error: Error?) {
        guard let d = c.value else { return }
        engine.receive(String(decoding: d.filter { $0 != 0 }, as: UTF8.self))
    }
}
