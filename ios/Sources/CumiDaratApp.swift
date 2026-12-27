import SwiftUI

@main
struct CumiDaratApp: App {
    var body: some Scene {
        WindowGroup { HostView().ignoresSafeArea().persistentSystemOverlays(.hidden) }
    }
}

struct HostView: UIViewControllerRepresentable {
    func makeUIViewController(context: Context) -> HostController { HostController() }
    func updateUIViewController(_ controller: HostController, context: Context) {}
}
