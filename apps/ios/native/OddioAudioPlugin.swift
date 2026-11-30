import Foundation
import Capacitor
import AVFoundation
import MediaPlayer
import UIKit

@objc(OddioAudioPlugin)
public class OddioAudioPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "OddioAudioPlugin"
    public let jsName = "OddioAudio"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "play", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "pause", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "resume", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "seek", returnType: CAPPluginReturnPromise)
    ]
    private let player = AVPlayer()
    private var timer: Any?
    private var endObserver: NSObjectProtocol?
    private var failureObserver: NSKeyValueObservation?
    private var interruptionObserver: NSObjectProtocol?
    private var routeObserver: NSObjectProtocol?
    private var metadata: [String: Any] = [:]
    private var trackId = ""
    private var generation = 0
    private var resumeAfterInterruption = false

    public override func load() {
        DispatchQueue.main.async {
            self.timer = self.player.addPeriodicTimeObserver(forInterval: CMTime(seconds: 0.5, preferredTimescale: 600), queue: .main) { [weak self] _ in self?.publish() }
            let remote = MPRemoteCommandCenter.shared()
            remote.playCommand.addTarget { [weak self] _ in
                DispatchQueue.main.async { self?.start() }; return .success
            }
            remote.pauseCommand.addTarget { [weak self] _ in
                DispatchQueue.main.async { self?.player.pause(); self?.publish() }; return .success
            }
            remote.changePlaybackPositionCommand.addTarget { [weak self] event in
                guard let event = event as? MPChangePlaybackPositionCommandEvent else { return .commandFailed }
                DispatchQueue.main.async { self?.move(event.positionTime) }; return .success
            }
            remote.nextTrackCommand.isEnabled = false
            remote.previousTrackCommand.isEnabled = false
            self.interruptionObserver = NotificationCenter.default.addObserver(forName: AVAudioSession.interruptionNotification, object: nil, queue: .main) { [weak self] note in
                guard let self = self, let raw = note.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt, let type = AVAudioSession.InterruptionType(rawValue: raw) else { return }
                if type == .began {
                    self.resumeAfterInterruption = self.player.rate > 0
                    self.player.pause(); self.publish()
                } else {
                    let options = AVAudioSession.InterruptionOptions(rawValue: note.userInfo?[AVAudioSessionInterruptionOptionKey] as? UInt ?? 0)
                    if self.resumeAfterInterruption && options.contains(.shouldResume) { self.start() }
                    self.resumeAfterInterruption = false
                }
            }
            self.routeObserver = NotificationCenter.default.addObserver(forName: AVAudioSession.routeChangeNotification, object: nil, queue: .main) { [weak self] note in
                if note.userInfo?[AVAudioSessionRouteChangeReasonKey] as? UInt == AVAudioSession.RouteChangeReason.oldDeviceUnavailable.rawValue {
                    self?.player.pause(); self?.publish()
                }
            }
        }
    }

    @objc func play(_ call: CAPPluginCall) {
        guard let raw = call.getString("url"), let url = URL(string: raw), url.scheme == "https", url.host == "oddio.online", let id = call.getString("id") else { call.reject("Invalid stream"); return }
        DispatchQueue.main.async {
            do {
                try AVAudioSession.sharedInstance().setCategory(.playback, mode: .default)
                try AVAudioSession.sharedInstance().setActive(true)
                self.player.pause()
                self.generation += 1
                let current = self.generation
                self.trackId = id
                self.metadata = [MPMediaItemPropertyTitle: call.getString("title") ?? "", MPMediaItemPropertyArtist: call.getString("artist") ?? ""]
                let item = AVPlayerItem(url: url)
                if let old = self.endObserver { NotificationCenter.default.removeObserver(old) }
                self.endObserver = NotificationCenter.default.addObserver(forName: .AVPlayerItemDidPlayToEndTime, object: item, queue: .main) { [weak self] _ in
                    guard let self = self, self.generation == current else { return }
                    self.publish()
                    self.notifyListeners("ended", data: ["id": id])
                }
                self.failureObserver = item.observe(\.status, options: [.new]) { [weak self] item, _ in
                    DispatchQueue.main.async {
                        guard let self = self, self.generation == current else { return }
                        if item.status == .failed { self.notifyListeners("failed", data: ["id": id, "message": item.error?.localizedDescription ?? "Playback failed"]) }
                    }
                }
                self.player.replaceCurrentItem(with: item)
                self.player.play()
                self.publish()
                call.resolve()
            } catch { call.reject(error.localizedDescription) }
        }
    }
    @objc func pause(_ call: CAPPluginCall) { DispatchQueue.main.async { self.resumeAfterInterruption = false; self.player.pause(); self.publish(); call.resolve() } }
    @objc func resume(_ call: CAPPluginCall) { DispatchQueue.main.async { if self.start() { call.resolve() } else { call.reject("Cannot resume playback") } } }
    @objc func seek(_ call: CAPPluginCall) {
        guard let seconds = call.getDouble("seconds"), seconds.isFinite, seconds >= 0 else { call.reject("Invalid position"); return }
        DispatchQueue.main.async { self.move(seconds); call.resolve() }
    }
    @discardableResult private func start() -> Bool {
        guard player.currentItem != nil else { return false }
        do { try AVAudioSession.sharedInstance().setActive(true); player.play(); publish(); return true } catch { return false }
    }
    private func move(_ seconds: Double) {
        let duration = player.currentItem?.duration.seconds ?? 0
        let target = duration.isFinite && duration > 0 ? min(seconds, duration) : seconds
        player.seek(to: CMTime(seconds: max(0, target), preferredTimescale: 600)) { [weak self] _ in DispatchQueue.main.async { self?.publish() } }
    }
    private func publish() {
        guard !trackId.isEmpty else { return }
        let time = player.currentTime().seconds
        let duration = player.currentItem?.duration.seconds ?? 0
        let playing = player.timeControlStatus == .playing
        let position = time.isFinite ? time : 0
        let total = duration.isFinite ? duration : 0
        metadata[MPNowPlayingInfoPropertyElapsedPlaybackTime] = position
        metadata[MPMediaItemPropertyPlaybackDuration] = total
        metadata[MPNowPlayingInfoPropertyPlaybackRate] = playing ? 1.0 : 0.0
        MPNowPlayingInfoCenter.default().nowPlayingInfo = metadata
        notifyListeners("state", data: ["id": trackId, "position": position, "duration": total, "playing": playing])
    }
}
class OddioViewController: CAPBridgeViewController {
    override open func capacitorDidLoad() {
        bridge?.registerPluginInstance(OddioAudioPlugin())
    }
}
