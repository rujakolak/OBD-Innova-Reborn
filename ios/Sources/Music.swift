import AVFoundation
import MediaPlayer
import UIKit

/// Kendali musik. Suara dari app lain tidak pernah dihentikan kecuali pemutar file lokal dinyalakan.
@MainActor final class Music: NSObject, AVAudioPlayerDelegate {
    var onState: (([String: Any]) -> Void)?
    private var source = "apple"
    private let apple = MPMusicPlayerController.systemMusicPlayer
    private var allowed = false
    private var artId: MPMediaEntityPersistentID = 0
    private var art = ""

    private let folder: URL
    private var files: [URL] = []
    private var index = 0
    private var player: AVAudioPlayer?

    init(folder: URL) {
        self.folder = folder; super.init()
        try? FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
    }

    func select(_ s: String) {
        source = s
        if s != "file" { player?.pause() }
        if s == "apple" {
            MPMediaLibrary.requestAuthorization { status in
                DispatchQueue.main.async { [weak self] in self?.allowed = status == .authorized; self?.publish() }
            }
        } else { publish() }
    }

    func command(_ c: String) {
        if source == "apple", allowed {
            switch c {
            case "next": apple.skipToNextItem()
            case "prev": if apple.currentPlaybackTime > 4 { apple.skipToBeginning() } else { apple.skipToPreviousItem() }
            default:
                if apple.playbackState == .playing { apple.pause() } else {
                    if apple.nowPlayingItem == nil { apple.setQueue(with: MPMediaQuery.songs()); apple.shuffleMode = .songs }
                    apple.play()
                }
            }
        } else if source == "file" { local(c) }
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.25) { [weak self] in self?.publish() }
    }

    private func local(_ c: String) {
        if c == "toggle", let player { if player.isPlaying { player.pause() } else { player.play() }; return }
        let all = (try? FileManager.default.contentsOfDirectory(at: folder, includingPropertiesForKeys: nil)) ?? []
        files = all.filter { ["mp3", "m4a", "aac", "wav", "flac"].contains($0.pathExtension.lowercased()) }
            .sorted { $0.lastPathComponent.localizedStandardCompare($1.lastPathComponent) == .orderedAscending }
        guard !files.isEmpty else { return }
        if c == "next" { index += 1 } else if c == "prev" { index -= 1 }
        index = (index + files.count) % files.count
        try? AVAudioSession.sharedInstance().setCategory(.playback)
        try? AVAudioSession.sharedInstance().setActive(true)
        player = try? AVAudioPlayer(contentsOf: files[index]); player?.delegate = self; player?.play()
    }

    func audioPlayerDidFinishPlaying(_ p: AVAudioPlayer, successfully flag: Bool) { local("next"); publish() }

    func publish() {
        if source == "apple", allowed, let item = apple.nowPlayingItem {
            if item.persistentID != artId {
                artId = item.persistentID
                let data = item.artwork?.image(at: CGSize(width: 160, height: 160))?.jpegData(compressionQuality: 0.75)
                art = data.map { "data:image/jpeg;base64," + $0.base64EncodedString() } ?? ""
            }
            let pos = apple.currentPlaybackTime
            onState?(["title": item.title ?? "", "artist": item.artist ?? "", "dur": item.playbackDuration,
                      "pos": pos.isFinite ? pos : 0, "playing": apple.playbackState == .playing, "art": art])
        } else if source == "file", let player, files.indices.contains(index) {
            onState?(["title": files[index].deletingPathExtension().lastPathComponent, "artist": "File lokal",
                      "dur": player.duration, "pos": player.currentTime, "playing": player.isPlaying, "art": ""])
        } else {
            let hint = source == "apple" && !allowed ? "Izinkan akses Apple Music di Pengaturan" : ""
            onState?(["title": hint, "artist": "", "playing": false, "art": ""])
        }
    }
}
