import Foundation
import Capacitor
import AVFoundation
import AVKit
import MediaPlayer
import UIKit
import ImageIO

@objc(OddioAudioPlugin)
public class OddioAudioPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "OddioAudioPlugin"
    public let jsName = "OddioAudio"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "play", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "pause", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "resume", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "seek", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "setQueue", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "skip", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "setModes", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "resetPlayback", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "apiRequest", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "backendConfiguration", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "share", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "haptic", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "showAudioOutput", returnType: CAPPluginReturnPromise)
    ]
    private let player = AVPlayer()
    #if DEBUG
    #if targetEnvironment(simulator)
    private var simulatorReportedPlayback = false
    // Simulator-only playback control E2E state machine.
    private var simulatorControlPhase = 0
    private var simulatorPausedAt = 0.0
    private let simulatorFirstId = "50000000-0000-4000-8000-000000000001"
    private let simulatorSecondId = "50000000-0000-4000-8000-000000000002"
    #endif
    #endif
    private var timer: Any?
    private var endObserver: NSObjectProtocol?
    private var failureObserver: NSKeyValueObservation?
    private var endFailureObserver: NSObjectProtocol?
    private var retryWork: DispatchWorkItem?
    private var retryCount = 0
    // Keep an audible resume position across repeated authorization failures.
    private var recoveryPosition: Double?
    private var interruptionObserver: NSObjectProtocol?
    private var routeObserver: NSObjectProtocol?
    private var metadata: [String: Any] = [:]
    private struct Track {
        let id: String
        let title: String
        let artist: String
        let artwork: URL?
        var podcast = false
        var durationMs = 0
        var resume = 0.0
    }
    private var queue: [Track] = []
    private var originalQueue: [Track] = []
    private var shuffleEnabled = false
    private var repeatMode = "off"
    private var index = -1
    private var request: URLSessionDataTask?
    private var artworkRequest: URLSessionDataTask?
    private var wantsPlayback = false
    private let telemetry = OddioPlaybackTelemetry()
    private var seeking = false
    private var lastPodcastSave = 0.0
    private var podcastFinished = false
    private var activeTrack: Track?
    private var trackId = ""
    private var generation = 0
    private var interruption = OddioInterruptionPolicy()
    private var interrupted: Bool { interruption.interrupted }
    private var terminalItem = false
    private var lastMetadataUpdate = 0.0
    private var lastPublishedPlaying: Bool?
    private var playbackStatusObserver: NSKeyValueObservation?
    private let artworkCache = NSCache<NSURL, UIImage>()

    public override func load() {
        DispatchQueue.main.async {
            self.player.allowsExternalPlayback = true
            self.artworkCache.totalCostLimit = 12 * 1024 * 1024
            self.artworkCache.countLimit = 12
            self.timer = self.player.addPeriodicTimeObserver(forInterval: CMTime(seconds: 0.5, preferredTimescale: 600), queue: .main) { [weak self] _ in self?.samplePlayback(); self?.publish(periodic: true) }
            self.playbackStatusObserver = self.player.observe(\.timeControlStatus, options: [.new]) { [weak self] _, _ in
                DispatchQueue.main.async { self?.publish() }
            }
            let remote = MPRemoteCommandCenter.shared()
            remote.playCommand.isEnabled = false
            remote.pauseCommand.isEnabled = false
            remote.togglePlayPauseCommand.isEnabled = false
            remote.changePlaybackPositionCommand.isEnabled = false
            // Handle remote commands on the player queue and report the
            // actual outcome; never acknowledge an action merely because it
            // was queued for later execution.
            remote.togglePlayPauseCommand.addTarget { [weak self] _ in
                guard let self = self else { return .commandFailed }
                return self.onPlayerQueue {
                    guard !self.interrupted, !self.trackId.isEmpty else { return .noActionableNowPlayingItem }
                    if self.wantsPlayback { self.stopIntent(); return .success }
                    return self.start() ? .success : .commandFailed
                }
            }
            remote.playCommand.addTarget { [weak self] _ in
                guard let self = self else { return .commandFailed }
                return self.onPlayerQueue {
                    guard !self.interrupted, !self.trackId.isEmpty else { return .noActionableNowPlayingItem }
                    return self.start() ? .success : .commandFailed
                }
            }
            remote.pauseCommand.addTarget { [weak self] _ in
                guard let self = self else { return .commandFailed }
                return self.onPlayerQueue {
                    guard !self.trackId.isEmpty else { return .noActionableNowPlayingItem }
                    self.stopIntent()
                    return .success
                }
            }
            remote.changePlaybackPositionCommand.addTarget { [weak self] event in
                guard let self = self, let event = event as? MPChangePlaybackPositionCommandEvent else { return .commandFailed }
                return self.onPlayerQueue {
                    guard self.player.currentItem != nil, !self.terminalItem,
                          event.positionTime.isFinite, event.positionTime >= 0 else { return .commandFailed }
                    self.move(event.positionTime)
                    return .success
                }
            }
            remote.nextTrackCommand.isEnabled = false
            remote.previousTrackCommand.isEnabled = false
            remote.nextTrackCommand.addTarget { [weak self] _ in
                guard let self = self else { return .commandFailed }
                return self.onPlayerQueue {
                    guard !self.interrupted, self.canAdvance(1) else { return .noActionableNowPlayingItem }
                    self.advance(1)
                    return .success
                }
            }
            remote.previousTrackCommand.addTarget { [weak self] _ in
                guard let self = self else { return .commandFailed }
                return self.onPlayerQueue {
                    guard !self.interrupted, self.canAdvance(-1) else { return .noActionableNowPlayingItem }
                    self.advance(-1)
                    return .success
                }
            }
            self.interruptionObserver = NotificationCenter.default.addObserver(forName: AVAudioSession.interruptionNotification, object: nil, queue: .main) { [weak self] note in
                guard let self = self, let raw = note.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt, let type = AVAudioSession.InterruptionType(rawValue: raw) else { return }
                if type == .began {
                    guard self.interruption.begin(wantsPlayback: self.wantsPlayback) else { return }
                    self.wantsPlayback = false
                    self.telemetry.pause(); self.player.pause(); self.publish()
                } else {
                    let options = AVAudioSession.InterruptionOptions(rawValue: note.userInfo?[AVAudioSessionInterruptionOptionKey] as? UInt ?? 0)
                    guard self.interrupted else { return }
                    let resume = self.interruption.end(shouldResume: options.contains(.shouldResume))
                    if resume { self.start() } else { self.publish() }
                }
            }
            self.routeObserver = NotificationCenter.default.addObserver(forName: AVAudioSession.routeChangeNotification, object: nil, queue: .main) { [weak self] note in
                if note.userInfo?[AVAudioSessionRouteChangeReasonKey] as? UInt == AVAudioSession.RouteChangeReason.oldDeviceUnavailable.rawValue {
                    self?.stopIntent()
                }
                self?.publish()
            }
            #if DEBUG
            #if targetEnvironment(simulator)
            if OddioAPITransport.origin.absoluteString == "http://127.0.0.1:4317",
               (Bundle.main.object(forInfoDictionaryKey: "OddioSimulatorAudioQA") as? Bool) == true {
                // The iOS CI test needs to distinguish AVPlayer networking/decoding
                // from a potentially lost Capacitor JS deep-link event.
                NSLog("[OddioSimQA] Native audio test scheduled")
                DispatchQueue.main.asyncAfter(deadline: .now() + 3) { [weak self] in
                    guard let self = self else { return }
                    let item = Track(id: self.simulatorFirstId, title: "Oddio simulator audio test 1", artist: "Oddio", artwork: nil)
                    let next = Track(id: self.simulatorSecondId, title: "Oddio simulator audio test 2", artist: "Oddio", artwork: nil)
                    self.originalQueue = [item, next]
                    self.queue = [item, next]
                    self.loadTrack(0)
                }
            }
            #endif
            #endif
        }
    }

    // AVPlayer and queue state are main-thread confined. Respond to lock-screen
    // commands synchronously so iOS receives an accurate handler status.
    private func onPlayerQueue(_ action: () -> MPRemoteCommandHandlerStatus) -> MPRemoteCommandHandlerStatus {
        if Thread.isMainThread { return action() }
        return DispatchQueue.main.sync(execute: action)
    }

    @objc func showAudioOutput(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard let host = self.bridge?.viewController, host.presentedViewController == nil else {
                call.reject("Audio output picker unavailable"); return
            }
            let sheet = OddioAudioOutputController()
            sheet.arabic = call.getBool("arabic") ?? false
            sheet.modalPresentationStyle = .pageSheet
            if #available(iOS 15.0, *), let presentation = sheet.sheetPresentationController {
                presentation.detents = [.medium()]
                presentation.prefersGrabberVisible = true
            }
            host.present(sheet, animated: true) { call.resolve() }
        }
    }
    @objc func share(_ call: CAPPluginCall) {
        guard let raw = call.getString("url"), let url = URL(string: raw),
              url.scheme == "https", url.host == "oddio.online", url.user == nil,
              url.password == nil else { call.reject("Invalid share link"); return }
        DispatchQueue.main.async {
            guard let controller = self.bridge?.viewController, controller.presentedViewController == nil else {
                call.reject("Share sheet unavailable"); return
            }
            let sheet = UIActivityViewController(activityItems: [url], applicationActivities: nil)
            if let popover = sheet.popoverPresentationController {
                popover.sourceView = controller.view
                popover.sourceRect = CGRect(x: controller.view.bounds.midX, y: controller.view.bounds.midY, width: 1, height: 1)
                popover.permittedArrowDirections = []
            }
            sheet.completionWithItemsHandler = { _, completed, _, error in
                if let error = error { call.reject(error.localizedDescription) }
                else { call.resolve(["completed": completed]) }
            }
            controller.present(sheet, animated: true)
        }
    }
    @objc func haptic(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            UISelectionFeedbackGenerator().selectionChanged()
            call.resolve()
        }
    }
    @objc func backendConfiguration(_ call: CAPPluginCall) {
        var config: [String: Any] = ["origin": OddioAPITransport.origin.absoluteString]
        #if DEBUG
        #if targetEnvironment(simulator)
        config["allowLocalDebug"] = OddioAPITransport.origin.absoluteString == "http://127.0.0.1:4317"
        #endif
        #endif
        call.resolve(config)
    }

    @objc func apiRequest(_ call: CAPPluginCall) {
        guard let path = call.getString("path"), path.hasPrefix("/api/"),
              let url = URL(string: path, relativeTo: OddioAPITransport.origin)?.absoluteURL,
              OddioAPITransport.allowed(url) else { call.reject("Invalid API path"); return }
        let method = call.getString("method") ?? "GET"
        guard ["GET", "POST", "DELETE", "PATCH", "PUT"].contains(method) else { call.reject("Invalid method"); return }
        var req = URLRequest(url: url, timeoutInterval: 20)
        req.httpMethod = method
        req.setValue("application/json", forHTTPHeaderField: "Accept")
        req.setValue(OddioPlaybackTelemetry.userAgent, forHTTPHeaderField: "User-Agent")
        if let body = call.getString("body"), method != "GET" {
            req.httpBody = body.data(using: .utf8)
            req.setValue("application/json", forHTTPHeaderField: "Content-Type")
        }
        OddioAPITransport.shared.session.dataTask(with: req) { data, response, error in
            guard error == nil, let http = response as? HTTPURLResponse,
                  let data = data, let json = try? JSONSerialization.jsonObject(with: data) as? [String: Any] else {
                call.reject("Unable to connect to Oddio"); return
            }
            guard (200..<300).contains(http.statusCode), json["error"] is NSNull else {
                let message = (json["error"] as? [String: Any])?["message"] as? String ?? "Request failed"
                call.reject(message); return
            }
            call.resolve(["data": json["data"] ?? NSNull()])
        }.resume()
    }
    @objc func resetPlayback(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            self.savePodcastProgress()
            self.activeTrack = nil
            self.telemetry.finish("pause")
            self.generation += 1
            self.retryWork?.cancel()
            self.retryWork = nil
            self.retryCount = 0
            self.recoveryPosition = nil
            if let old = self.endFailureObserver { NotificationCenter.default.removeObserver(old); self.endFailureObserver = nil }
            self.request?.cancel()
            self.request = nil
            self.artworkRequest?.cancel()
            self.artworkRequest = nil
            self.failureObserver = nil
            if let old = self.endObserver { NotificationCenter.default.removeObserver(old); self.endObserver = nil }
            self.player.pause()
            self.player.replaceCurrentItem(with: nil)
            self.queue = []
            self.originalQueue = []
            self.index = -1
            self.trackId = ""
            self.wantsPlayback = false
            self.interruption.cancelResume()
            self.metadata = [:]
            self.terminalItem = false
            self.seeking = false
            try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
            MPNowPlayingInfoCenter.default().nowPlayingInfo = nil
            self.lastPublishedPlaying = nil
            let remote = MPRemoteCommandCenter.shared()
            remote.nextTrackCommand.isEnabled = false
            remote.previousTrackCommand.isEnabled = false
            remote.playCommand.isEnabled = false
            remote.pauseCommand.isEnabled = false
            remote.togglePlayPauseCommand.isEnabled = false
            remote.changePlaybackPositionCommand.isEnabled = false
            self.notifyListeners("reset", data: [:])
            call.resolve()
        }
    }
    @objc func setQueue(_ call: CAPPluginCall) {
        #if DEBUG
        #if targetEnvironment(simulator)
        if OddioAPITransport.origin.absoluteString == "http://127.0.0.1:4317" {
            NSLog("[OddioSimQA] Native setQueue invoked")
        }
        #endif
        #endif
        guard let rows = call.getArray("tracks", JSObject.self), let startId = call.getString("startId") else { call.reject("Invalid queue"); return }
        let parsedTracks: [Track] = rows.prefix(100).compactMap { row in
            guard let id = row["id"] as? String, !id.isEmpty else { return nil }
            let art = (row["artwork"] as? String).flatMap(URL.init(string:))
            return Track(id: id, title: row["title"] as? String ?? "", artist: row["artist"] as? String ?? "", artwork: art?.scheme == "https" ? art : nil, podcast: row["podcast"] as? Bool ?? false, durationMs: max(0, min(86_400_000, (row["durationMs"] as? NSNumber)?.intValue ?? 0)), resume: max(0, min(86400, (row["resume"] as? NSNumber)?.doubleValue ?? 0)))
        }
        let tracks = OddioQueuePolicy.uniqueById(parsedTracks) { $0.id }
        guard let startIndex = tracks.firstIndex(where: { $0.id == startId }) else { call.reject("Track not in queue"); return }
        DispatchQueue.main.async {
            self.originalQueue = tracks
            self.queue = tracks
            if self.shuffleEnabled {
                if let order = OddioQueuePolicy.order(Array(tracks.indices), current: startIndex, shuffle: true) {
                    self.queue = order.items.map { tracks[$0] }
                }
            }
            self.loadTrack(self.shuffleEnabled ? 0 : startIndex)
            call.resolve()
        }
    }
    @objc func skip(_ call: CAPPluginCall) {
        let offset = call.getInt("offset") ?? 0
        guard offset == 1 || offset == -1 else { call.reject("Invalid direction"); return }
        DispatchQueue.main.async { self.advance(offset); call.resolve() }
    }
    @objc func play(_ call: CAPPluginCall) {
        // Legacy single-track entry point uses the same fresh authorization path.
        guard let id = call.getString("id"), !id.isEmpty else { call.reject("Invalid track"); return }
        DispatchQueue.main.async {
            self.queue = [Track(id: id, title: call.getString("title") ?? "", artist: call.getString("artist") ?? "", artwork: nil)]
            self.originalQueue = self.queue
            self.loadTrack(0)
            call.resolve()
        }
    }
    @objc func setModes(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            let mode = call.getString("repeatMode") ?? self.repeatMode
            guard ["off", "all", "one"].contains(mode) else { call.reject("Invalid repeat mode"); return }
            let shuffle = call.getBool("shuffle") ?? self.shuffleEnabled
            if shuffle != self.shuffleEnabled, self.queue.indices.contains(self.index) {
                let current = self.queue[self.index]
                if let order = OddioQueuePolicy.order(self.originalQueue.map { $0.id }, current: current.id, shuffle: shuffle) {
                    let byID = Dictionary(self.originalQueue.map { ($0.id, $0) }, uniquingKeysWith: { first, _ in first })
                    self.queue = order.items.compactMap { byID[$0] }
                    self.index = order.index
                }
            }
            self.shuffleEnabled = shuffle
            self.repeatMode = mode
            self.publish()
            call.resolve()
        }
    }
    private func canAdvance(_ offset: Int) -> Bool {
        OddioQueuePolicy.next(index: index, count: queue.count, offset: offset, repeatMode: repeatMode) != nil
    }
    private func advance(_ offset: Int) {
        if let target = OddioQueuePolicy.next(index: index, count: queue.count, offset: offset, repeatMode: repeatMode) { loadTrack(target) }
    }
    private func loadTrack(_ target: Int, retry: Bool = false, retryPosition: Double? = nil) {
        guard queue.indices.contains(target) else { return }
        #if DEBUG
        #if targetEnvironment(simulator)
        simulatorReportedPlayback = false
        #endif
        #endif
        retryWork?.cancel()
        retryWork = nil
        if !retry {
            retryCount = 0
            // A normal track change supplies no retryPosition and clears stale
            // recovery state. Explicit Play on the same interrupted track
            // carries its saved position into the fresh authorization attempt.
            recoveryPosition = retryPosition
        }
        if let old = endFailureObserver { NotificationCenter.default.removeObserver(old); endFailureObserver = nil }
        savePodcastProgress()
        telemetry.finish("pause")
        seeking = false
        generation += 1
        let current = generation
        request?.cancel()
        artworkRequest?.cancel()
        failureObserver = nil
        if let old = endObserver { NotificationCenter.default.removeObserver(old); endObserver = nil }
        player.pause()
        player.replaceCurrentItem(with: nil)
        index = target
        let track = queue[target]
        #if DEBUG
        #if targetEnvironment(simulator)
        if OddioAPITransport.origin.absoluteString == "http://127.0.0.1:4317" {
            NSLog("[OddioSimQA] loadTrack selected id=%@", track.id)
        }
        #endif
        #endif
        activeTrack = track
        lastPodcastSave = 0
        podcastFinished = false
        trackId = track.id
        terminalItem = false
        wantsPlayback = !interrupted
        interruption.requestPlayback()
        metadata = [MPMediaItemPropertyTitle: track.title, MPMediaItemPropertyArtist: track.artist, MPNowPlayingInfoPropertyMediaType: MPNowPlayingInfoMediaType.audio.rawValue, MPNowPlayingInfoPropertyIsLiveStream: false]
        publish()
        fetchArtwork(track, current)
        if track.podcast {
            guard UUID(uuidString: track.id) != nil, let url = OddioAPITransport.endpoint("/api/podcasts/episodes/\(track.id)/audio") else { fail(current, "Invalid episode"); return }
            install(track, url: url, sessionId: UUID().uuidString, durationMs: track.durationMs, current: current, retryPosition: retryPosition)
            return
        }
        var endpoint = OddioAPITransport.endpoint("/api/tracks")!
        endpoint.appendPathComponent(track.id)
        endpoint.appendPathComponent("playback")
        var auth = URLRequest(url: endpoint, timeoutInterval: 20)
        auth.httpMethod = "POST"
        auth.setValue("application/json", forHTTPHeaderField: "Accept")
        auth.setValue(OddioPlaybackTelemetry.userAgent, forHTTPHeaderField: "User-Agent")
        request = OddioAPITransport.shared.session.dataTask(with: auth) { [weak self] data, response, error in
            DispatchQueue.main.async {
                guard let self = self, self.generation == current else { return }
                self.request = nil
                #if DEBUG
                #if targetEnvironment(simulator)
                if OddioAPITransport.origin.absoluteString == "http://127.0.0.1:4317" {
                    NSLog("[OddioSimQA] Playback authorization response=%d error=%@", (response as? HTTPURLResponse)?.statusCode ?? -1, error?.localizedDescription ?? "none")
                }
                #endif
                #endif
                if OddioQueuePolicy.transientFailure(code: (error as? URLError)?.code.rawValue, status: (response as? HTTPURLResponse)?.statusCode) {
                    self.recover(current, "Connection interrupted"); return
                }
                guard let response = response as? HTTPURLResponse, (200..<300).contains(response.statusCode),
                      let data = data, let envelope = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
                      let payload = envelope["data"] as? [String: Any], let sessionId = payload["sessionId"] as? String, let raw = payload["streamUrl"] as? String,
                      let url = URL(string: raw, relativeTo: OddioAPITransport.origin)?.absoluteURL,
                      OddioAPITransport.allowed(url), url.path.hasPrefix("/api/stream/") else {
                    self.fail(current, "Playback authorization failed"); return
                }
                self.install(track, url: url, sessionId: sessionId, durationMs: (payload["durationMs"] as? NSNumber)?.intValue ?? 0, current: current, retryPosition: retryPosition)
            }
        }
        request?.resume()
    }
    private func install(_ track: Track, url: URL, sessionId: String, durationMs: Int, current: Int, retryPosition: Double? = nil) {
    do {
        try AVAudioSession.sharedInstance().setCategory(.playback, mode: .default)
        if self.wantsPlayback { try AVAudioSession.sharedInstance().setActive(true) }
        self.telemetry.begin(sessionId: sessionId, trackId: track.id, durationMs: durationMs, podcast: track.podcast)
        let item = AVPlayerItem(url: url)
        #if DEBUG
        #if targetEnvironment(simulator)
        if OddioAPITransport.origin.absoluteString == "http://127.0.0.1:4317" {
            NSLog("[OddioSimQA] Installing AVPlayerItem url=%@", url.path)
        }
        #endif
        #endif
        self.endObserver = NotificationCenter.default.addObserver(forName: .AVPlayerItemDidPlayToEndTime, object: item, queue: .main) { [weak self] _ in
            guard let self = self, self.generation == current else { return }
            self.savePodcastProgress(completed: true)
            self.terminalItem = true
            self.telemetry.finish("complete")
            self.notifyListeners("ended", data: ["id": track.id])
            if let target = OddioQueuePolicy.ended(index: self.index, count: self.queue.count, repeatMode: self.repeatMode) { self.loadTrack(target) }
            else { self.wantsPlayback = false; self.publish() }
        }
        self.endFailureObserver = NotificationCenter.default.addObserver(forName: .AVPlayerItemFailedToPlayToEndTime, object: item, queue: .main) { [weak self] note in
            // A queued failure from a superseded item must not affect the new track.
            guard let self = self, self.generation == current, self.player.currentItem === item else { return }
            let error = note.userInfo?[AVPlayerItemFailedToPlayToEndTimeErrorKey] as? URLError
            if OddioQueuePolicy.transientFailure(code: error?.code.rawValue, status: nil) { self?.recover(current, "Connection interrupted") }
            else { self?.fail(current, "Track unavailable") }
        }
        self.failureObserver = item.observe(\.status, options: [.initial, .new]) { [weak self] item, _ in
            DispatchQueue.main.async {
                guard let self = self, self.generation == current, self.player.currentItem === item else { return }
                #if DEBUG
                #if targetEnvironment(simulator)
                if OddioAPITransport.origin.absoluteString == "http://127.0.0.1:4317" {
                    NSLog("[OddioSimQA] AVPlayerItem status=%d error=%@", item.status.rawValue, item.error?.localizedDescription ?? "none")
                }
                #endif
                #endif
                guard item.status == .failed else { return }
                if OddioQueuePolicy.transientFailure(code: (item.error as? URLError)?.code.rawValue, status: nil) { self?.recover(current, "Connection interrupted") }
                else { self?.fail(current, "Track unavailable") }
            }
        }
        self.player.replaceCurrentItem(with: item)
        let playbackResume = retryPosition ?? (track.podcast ? track.resume : 0)
        if playbackResume > 0 {
            self.seeking = true
            self.player.seek(to: CMTime(seconds: playbackResume, preferredTimescale: 600)) { [weak self] _ in
                DispatchQueue.main.async {
                    guard let self = self, self.generation == current else { return }
                    self.seeking = false
                    if self.wantsPlayback { self.player.play() }
                }
            }
        } else if self.wantsPlayback { self.player.play() }
        self.publish()
    } catch { self.fail(current, "Audio session unavailable") }
    }
    private func recover(_ current: Int, _ message: String) {
        guard generation == current, !terminalItem, retryWork == nil else { return }
        guard wantsPlayback, !interrupted, retryCount < 2 else {
            fail(current, message, skip: false); return
        }
        retryCount += 1
        let target = index
        let playbackSeconds = player.currentTime().seconds
        let itemDuration = player.currentItem?.duration.seconds ?? 0
        let durationMs = itemDuration.isFinite && itemDuration > 0
            ? Int(min(itemDuration, 86_400) * 1000) : (activeTrack?.durationMs ?? 0)
        let resumeAt = OddioQueuePolicy.retryResumePosition(playbackSeconds, durationMs: durationMs, fallback: recoveryPosition)
        recoveryPosition = resumeAt
        player.pause()
        telemetry.finish("error")
        let work = DispatchWorkItem { [weak self] in
            guard let self = self, self.generation == current, self.wantsPlayback, !self.interrupted else { return }
            self.retryWork = nil
            self.loadTrack(target, retry: true, retryPosition: resumeAt)
        }
        retryWork = work
        DispatchQueue.main.asyncAfter(deadline: .now() + Double(retryCount), execute: work)
        publish()
    }
    private func fail(_ current: Int, _ message: String, skip: Bool = true) {
        guard generation == current, !terminalItem else { return }
        retryWork?.cancel()
        retryWork = nil
        terminalItem = true
        recoveryPosition = nil
        telemetry.finish("error")
        notifyListeners("failed", data: ["id": trackId, "message": message])
        if let target = OddioQueuePolicy.failed(index: index, count: queue.count, wantsPlayback: wantsPlayback && skip) { loadTrack(target) }
        else { stopIntent() }
    }
    private func fetchArtwork(_ track: Track, _ current: Int) {
        guard let url = track.artwork else { return }
        if let image = artworkCache.object(forKey: url as NSURL) {
            metadata[MPMediaItemPropertyArtwork] = MPMediaItemArtwork(boundsSize: image.size) { _ in image }
            publish(); return
        }
        artworkRequest = URLSession.shared.dataTask(with: url) { [weak self] data, _, _ in
            guard let data = data, data.count <= 8_000_000, let source = CGImageSourceCreateWithData(data as CFData, nil), let thumbnail = CGImageSourceCreateThumbnailAtIndex(source, 0, [kCGImageSourceCreateThumbnailFromImageAlways: true, kCGImageSourceThumbnailMaxPixelSize: 600, kCGImageSourceCreateThumbnailWithTransform: true] as CFDictionary) else { return }
            DispatchQueue.main.async {
                guard let self = self, self.generation == current else { return }
                let image = UIImage(cgImage: thumbnail)
                self.artworkCache.setObject(image, forKey: url as NSURL, cost: thumbnail.bytesPerRow * thumbnail.height)
                self.metadata[MPMediaItemPropertyArtwork] = MPMediaItemArtwork(boundsSize: image.size) { _ in image }
                self.publish()
            }
        }
        artworkRequest?.resume()
    }
    private func stopIntent() {
        if retryWork != nil { retryWork?.cancel(); retryWork = nil; terminalItem = true }
        savePodcastProgress()
        telemetry.pause()
        wantsPlayback = false
        interruption.cancelResume()
        player.pause()
        publish()
    }
    @objc func pause(_ call: CAPPluginCall) { DispatchQueue.main.async { self.stopIntent(); call.resolve() } }
    @objc func resume(_ call: CAPPluginCall) { DispatchQueue.main.async { if self.start() { call.resolve() } else { call.reject("Cannot resume playback") } } }
    @objc func seek(_ call: CAPPluginCall) {
        guard let seconds = call.getDouble("seconds"), seconds.isFinite, seconds >= 0 else { call.reject("Invalid position"); return }
        DispatchQueue.main.async { self.move(seconds); call.resolve() }
    }
    @discardableResult private func start() -> Bool {
        guard !interrupted else { return false }
        if terminalItem, queue.indices.contains(index) {
            // Pausing while a transient retry is pending cancels the timer but
            // must not discard the last audible position on explicit resume.
            let resumePoint = recoveryPosition
            loadTrack(index, retryPosition: resumePoint)
            return true
        }
        if player.currentItem == nil, request != nil, queue.indices.contains(index) { wantsPlayback = true; publish(); return true }
        guard player.currentItem != nil else { return false }
        do { try AVAudioSession.sharedInstance().setActive(true); wantsPlayback = true; player.play(); publish(); return true }
        catch { wantsPlayback = false; publish(); return false }
    }
    private func move(_ seconds: Double) {
        let duration = player.currentItem?.duration.seconds ?? 0
        let target = duration.isFinite && duration > 0 ? min(seconds, duration) : seconds
        seeking = true
        telemetry.discontinuity()
        let current = generation
        player.seek(to: CMTime(seconds: max(0, target), preferredTimescale: 600)) { [weak self] _ in
            DispatchQueue.main.async {
                guard let self = self, self.generation == current else { return }
                self.seeking = false
                self.telemetry.discontinuity()
                self.publish()
            }
        }
    }
    private func savePodcastProgress(completed: Bool = false) {
        guard let track = activeTrack, track.podcast, !podcastFinished else { return }
        let duration = player.currentItem?.duration.seconds ?? 0
        let seconds = player.currentTime().seconds
        guard duration.isFinite, duration > 0, duration <= 86400, seconds.isFinite, seconds >= 0 else { return }
        if completed { podcastFinished = true }
        lastPodcastSave = ProcessInfo.processInfo.systemUptime
        let entry: [String: Any] = ["episodeId": track.id, "seconds": min(seconds,duration), "duration": duration, "updatedAt": Int64(Date().timeIntervalSince1970 * 1000), "completed": completed]
        var req = URLRequest(url: OddioAPITransport.endpoint("/api/podcasts/progress")!, timeoutInterval: 15)
        req.httpMethod = "PUT"
        req.setValue("application/json", forHTTPHeaderField: "Content-Type")
        req.setValue(OddioPlaybackTelemetry.userAgent, forHTTPHeaderField: "User-Agent")
        req.httpBody = try? JSONSerialization.data(withJSONObject: ["entries": [entry]])
        OddioAPITransport.shared.session.dataTask(with: req).resume()
    }
    private func samplePlayback() {
        #if DEBUG
        #if targetEnvironment(simulator)
        // Evidence of real decoded AVPlayer playback, not only a successful stream request.
        let seconds = player.currentTime().seconds
        if OddioAPITransport.origin.absoluteString == "http://127.0.0.1:4317" &&
           !simulatorReportedPlayback && seconds.isFinite && seconds >= 2 &&
           player.timeControlStatus == .playing {
            simulatorReportedPlayback = true
            NSLog("[OddioSimQA] AVPlayer advanced past 2 seconds track=%@ position=%.2f", trackId, seconds)
        }
        if OddioAPITransport.origin.absoluteString == "http://127.0.0.1:4317",
           (Bundle.main.object(forInfoDictionaryKey: "OddioSimulatorAudioQA") as? Bool) == true,
           seconds.isFinite, player.timeControlStatus == .playing {
            if simulatorControlPhase == 0, trackId == simulatorFirstId, seconds >= 2 {
                simulatorControlPhase = 1
                stopIntent()
                simulatorPausedAt = player.currentTime().seconds
                NSLog("[OddioSimQA] Pause requested position=%.2f", simulatorPausedAt)
                DispatchQueue.main.asyncAfter(deadline: .now() + 1.3) { [weak self] in
                    guard let self = self, self.simulatorControlPhase == 1 else { return }
                    let pausedPosition = self.player.currentTime().seconds
                    guard self.player.timeControlStatus != .playing,
                          pausedPosition.isFinite,
                          abs(pausedPosition - self.simulatorPausedAt) < 0.2 else {
                        NSLog("[OddioSimQA] FAIL pause validation position=%.2f", pausedPosition)
                        return
                    }
                    NSLog("[OddioSimQA] Pause verified")
                    if self.start() {
                        self.simulatorControlPhase = 2
                        NSLog("[OddioSimQA] Resume requested")
                    } else {
                        NSLog("[OddioSimQA] FAIL resume rejected")
                    }
                }
            } else if simulatorControlPhase == 2, trackId == simulatorFirstId,
                      seconds >= simulatorPausedAt + 0.8 {
                simulatorControlPhase = 3
                NSLog("[OddioSimQA] Resume verified")
                advance(1)
                NSLog("[OddioSimQA] Next requested")
            } else if simulatorControlPhase == 3, trackId == simulatorSecondId,
                      seconds >= 1.3 {
                simulatorControlPhase = 4
                NSLog("[OddioSimQA] Next verified")
                advance(-1)
                NSLog("[OddioSimQA] Previous requested")
            } else if simulatorControlPhase == 4, trackId == simulatorFirstId,
                      seconds >= 1.3 {
                simulatorControlPhase = 5
                NSLog("[OddioSimQA] Previous verified")
            }
        }
        #endif
        #endif
        if player.timeControlStatus == .playing && !seeking && ProcessInfo.processInfo.systemUptime - lastPodcastSave >= 15 { savePodcastProgress() }
        telemetry.sample(position: player.currentTime().seconds,
                         playing: !seeking && player.timeControlStatus == .playing && !player.isMuted && player.volume > 0 && AVAudioSession.sharedInstance().outputVolume > 0)
    }
    private func publish(periodic: Bool = false) {
        guard !trackId.isEmpty else { return }
        let time = player.currentTime().seconds
        let duration = player.currentItem?.duration.seconds ?? 0
        let playing = player.timeControlStatus == .playing
        let total = duration.isFinite && duration > 0 ? duration : 0
        let position = time.isFinite ? max(0, total > 0 ? min(time, total) : time) : 0
        metadata[MPNowPlayingInfoPropertyElapsedPlaybackTime] = position
        metadata[MPMediaItemPropertyPlaybackDuration] = total
        metadata[MPNowPlayingInfoPropertyPlaybackRate] = playing ? 1.0 : 0.0
        let now = ProcessInfo.processInfo.systemUptime
        if !periodic || lastPublishedPlaying != playing || now - lastMetadataUpdate >= 5 {
            MPNowPlayingInfoCenter.default().nowPlayingInfo = metadata
            lastMetadataUpdate = now
            lastPublishedPlaying = playing
        }
        let remote = MPRemoteCommandCenter.shared()
        let controls = OddioQueuePolicy.remoteAvailability(
            hasTrack: !trackId.isEmpty, interrupted: interrupted,
            wantsPlayback: wantsPlayback, canNext: canAdvance(1),
            canPrevious: canAdvance(-1), hasItem: player.currentItem != nil,
            terminal: terminalItem, hasDuration: total > 0)
        remote.playCommand.isEnabled = controls.play
        remote.pauseCommand.isEnabled = controls.pause
        remote.togglePlayPauseCommand.isEnabled = controls.toggle
        remote.changePlaybackPositionCommand.isEnabled = controls.seek
        remote.nextTrackCommand.isEnabled = controls.next
        remote.previousTrackCommand.isEnabled = controls.previous
        if periodic && UIApplication.shared.applicationState != .active { return }
        notifyListeners("state", data: ["id": trackId, "position": position, "duration": total, "playing": playing, "title": metadata[MPMediaItemPropertyTitle] as? String ?? "", "artist": metadata[MPMediaItemPropertyArtist] as? String ?? "", "index": index, "count": queue.count, "shuffle": shuffleEnabled, "repeatMode": repeatMode, "canNext": canAdvance(1), "canPrevious": canAdvance(-1), "artwork": queue.indices.contains(index) ? (queue[index].artwork?.absoluteString ?? "") : "", "intent": wantsPlayback, "podcast": activeTrack?.podcast ?? false, "outputName": AVAudioSession.sharedInstance().currentRoute.outputs.first?.portName ?? "", "airPlay": AVAudioSession.sharedInstance().currentRoute.outputs.contains { $0.portType == .airPlay }])
    }
}
class OddioViewController: CAPBridgeViewController {
    override open func capacitorDidLoad() {
        bridge?.registerPluginInstance(OddioAudioPlugin())
    }
}
