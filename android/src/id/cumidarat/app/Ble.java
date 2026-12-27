package id.cumidarat.app;

import android.bluetooth.BluetoothAdapter;
import android.bluetooth.BluetoothDevice;
import android.bluetooth.BluetoothGatt;
import android.bluetooth.BluetoothGattCallback;
import android.bluetooth.BluetoothGattCharacteristic;
import android.bluetooth.BluetoothGattDescriptor;
import android.bluetooth.BluetoothGattService;
import android.bluetooth.BluetoothProfile;
import android.bluetooth.le.BluetoothLeScanner;
import android.bluetooth.le.ScanCallback;
import android.bluetooth.le.ScanResult;
import android.bluetooth.le.ScanSettings;
import android.content.Context;
import android.os.Handler;
import java.util.UUID;

/** Sambungan Bluetooth LE ke Vgate iCar Pro dan scanner ELM327 BLE lain. */
final class Ble implements ElmEngine.Link {
    interface Listener { void state(String state, String name, String id, String message); void found(String id, String name, int rssi); void data(String s); void lost(); }
    private static final UUID CCCD = UUID.fromString("00002902-0000-1000-8000-00805f9b34fb");
    private final Context ctx; private final Handler main; private final Listener on; private final BluetoothAdapter adapter = BluetoothAdapter.getDefaultAdapter();
    private BluetoothGatt gatt; private BluetoothGattCharacteristic writer; private String wanted; private boolean ready, scanning;

    Ble(Context c, Handler h, Listener l) { ctx = c; main = h; on = l; }
    @Override public boolean ready() { return ready; }

    private boolean usable() {
        if (adapter == null) { on.state("error", null, null, "Perangkat ini tidak punya Bluetooth."); return false; }
        if (!adapter.isEnabled()) { on.state("error", null, null, "Bluetooth mati. Nyalakan dulu, lalu hubungkan lagi."); return false; } return true;
    }

    private final ScanCallback cb = new ScanCallback() {
        @Override public void onScanResult(int type, final ScanResult r) {
            String n = r.getDevice().getName(); if (n == null && r.getScanRecord() != null) n = r.getScanRecord().getDeviceName(); if (n == null || n.isEmpty()) return; final String name = n;
            main.post(new Runnable() { @Override public void run() { on.found(r.getDevice().getAddress(), name, r.getRssi()); } });
        }
        @Override public void onScanFailed(int code) { main.post(new Runnable() { @Override public void run() { on.state("error", null, null, "Pencarian Bluetooth gagal. Matikan lalu nyalakan Bluetooth."); } }); }
    };

    void scan() {
        if (!usable()) return; stopScan(); BluetoothLeScanner s = adapter.getBluetoothLeScanner(); if (s == null) return;
        scanning = true; on.state("scanning", null, null, null); s.startScan(null, new ScanSettings.Builder().setScanMode(ScanSettings.SCAN_MODE_LOW_LATENCY).build(), cb);
    }
    void stopScan() { if (!scanning || adapter == null) return; scanning = false; BluetoothLeScanner s = adapter.getBluetoothLeScanner(); if (s != null) s.stopScan(cb); }

    void connect(String id) { if (!usable()) return; if (!BluetoothAdapter.checkBluetoothAddress(id)) { on.state("error", null, null, "Scanner tidak dikenal."); return; } stopScan(); wanted = id; open(false); }

    /** auto=true menunggu tanpa batas waktu, jadi scanner tersambung sendiri begitu mobil menyala. */
    private void open(boolean auto) { close(); BluetoothDevice d = adapter.getRemoteDevice(wanted); on.state("connecting", d.getName(), wanted, null); gatt = d.connectGatt(ctx, auto, gcb, BluetoothDevice.TRANSPORT_LE); }
    private void close() { ready = false; writer = null; if (gatt != null) { gatt.disconnect(); gatt.close(); gatt = null; } }
    void disconnect() { wanted = null; stopScan(); close(); on.lost(); on.state("off", null, null, null); }

    @Override public void write(String s) { if (gatt == null || writer == null) return; writer.setWriteType((writer.getProperties() & BluetoothGattCharacteristic.PROPERTY_WRITE) != 0 ? BluetoothGattCharacteristic.WRITE_TYPE_DEFAULT : BluetoothGattCharacteristic.WRITE_TYPE_NO_RESPONSE); writer.setValue(s); gatt.writeCharacteristic(writer); }

    private final BluetoothGattCallback gcb = new BluetoothGattCallback() {
        @Override public void onConnectionStateChange(final BluetoothGatt g, int status, final int st) {
            main.post(new Runnable() { @Override public void run() {
                if (g != gatt) return;
                if (st == BluetoothProfile.STATE_CONNECTED) { g.requestConnectionPriority(BluetoothGatt.CONNECTION_PRIORITY_HIGH); g.discoverServices(); }
                else if (st == BluetoothProfile.STATE_DISCONNECTED) { close(); on.lost(); if (wanted != null) main.postDelayed(new Runnable() { @Override public void run() { if (wanted != null && gatt == null && adapter.isEnabled()) open(true); } }, 1000); }
            } });
        }
        @Override public void onServicesDiscovered(final BluetoothGatt g, int status) { main.post(new Runnable() { @Override public void run() { if (g == gatt) pick(g); } }); }
        @Override public void onDescriptorWrite(final BluetoothGatt g, BluetoothGattDescriptor d, int status) { main.post(new Runnable() { @Override public void run() { if (g != gatt || ready) return; ready = true; String n = g.getDevice().getName(); on.state("ready", n == null ? "Scanner" : n, g.getDevice().getAddress(), null); } }); }
        @Override public void onCharacteristicChanged(final BluetoothGatt g, BluetoothGattCharacteristic c) { byte[] b = c.getValue(); if (b == null) return; final StringBuilder s = new StringBuilder(); for (byte x : b) if (x != 0) s.append((char) (x & 0x7f)); main.post(new Runnable() { @Override public void run() { if (g == gatt) on.data(s.toString()); } }); }
    };

    /** Vgate iCar Pro: layanan 18F0, notify 2AF0, write 2AF1. Lainnya dicocokkan dari sifatnya. */
    private void pick(BluetoothGatt g) {
        BluetoothGattCharacteristic bn = null, bw = null;
        for (BluetoothGattService s : g.getServices()) {
            String u = s.getUuid().toString().substring(4, 8); if (u.equals("1800") || u.equals("1801") || u.equals("180a") || u.equals("180f")) continue; BluetoothGattCharacteristic n = null, w = null;
            for (BluetoothGattCharacteristic c : s.getCharacteristics()) { int p = c.getProperties(); if (n == null && (p & (BluetoothGattCharacteristic.PROPERTY_NOTIFY | BluetoothGattCharacteristic.PROPERTY_INDICATE)) != 0) n = c; if (w == null && (p & (BluetoothGattCharacteristic.PROPERTY_WRITE | BluetoothGattCharacteristic.PROPERTY_WRITE_NO_RESPONSE)) != 0) w = c; }
            if (n != null && w != null && (bn == null || u.equals("18f0"))) { bn = n; bw = w; }
        }
        BluetoothGattDescriptor d = bn == null ? null : bn.getDescriptor(CCCD);
        if (d == null) { wanted = null; close(); on.state("error", null, null, "Perangkat ini bukan scanner OBD yang dikenali."); return; }
        writer = bw; g.setCharacteristicNotification(bn, true); d.setValue((bn.getProperties() & BluetoothGattCharacteristic.PROPERTY_NOTIFY) != 0 ? BluetoothGattDescriptor.ENABLE_NOTIFICATION_VALUE : BluetoothGattDescriptor.ENABLE_INDICATION_VALUE); g.writeDescriptor(d);
    }
}
