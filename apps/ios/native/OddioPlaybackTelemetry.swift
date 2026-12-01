import Foundation

// All sampling and state transitions run on the main queue.
final class OddioPlaybackTelemetry {
    static let userAgent = "Oddio-iOS/0.1"
    private var sessionId: String?
    private var trackId: String?
    private var threshold = 30_000
    private var accumulated = 0.0
    private var lastPosition: Double?
    private var lastClock: TimeInterval?
    private var lastSent = 0
    private var qualifiedSent = false
    private var started = false
    private var podcast = false

    func begin(sessionId: String, trackId: String, durationMs: Int, podcast: Bool = false) {
        self.podcast = podcast
        self.sessionId = sessionId
        self.trackId = trackId
        threshold = durationMs > 0 ? min(30_000, durationMs) : 30_000
        if podcast { threshold = max(1000, threshold) }
        accumulated = 0
        lastSent = 0
        qualifiedSent = false
        started = false
        discontinuity()
    }
    func discontinuity() {
        lastPosition = nil
        lastClock = nil
    }
    func sample(position: Double, playing: Bool) {
        guard sessionId != nil, position.isFinite, position >= 0, playing else { discontinuity(); return }
        let now = ProcessInfo.processInfo.systemUptime
        if !started { started = true; send("start") }
        if let previous = lastPosition, let clock = lastClock {
            let delta = position - previous
            let elapsed = now - clock
            // Reject large jumps, stalls and seeks; never count faster than wall time.
            accumulated = min(86_400_000, accumulated + OddioQueuePolicy.audibleIncrement(delta: delta, elapsed: elapsed))
        }
        lastPosition = position
        lastClock = now
        let audible = Int(accumulated.rounded(.down))
        if !qualifiedSent && audible >= threshold {
            qualifiedSent = true
            send("qualified")
        }
        if audible - lastSent >= 15_000 {
            lastSent = audible
            send("progress")
        }
    }
    func pause() {
        if started { send("pause") }
        discontinuity()
    }
    func finish(_ event: String) {
        if started { send(event) }
        sessionId = nil
        trackId = nil
        discontinuity()
        started = false
    }
    private func send(_ event: String) {
        guard let sessionId = sessionId, let trackId = trackId else { return }
        if podcast && event != "qualified" { return }
        let payload: [String: Any] = podcast ? ["episodeId": trackId, "sessionId": sessionId, "audibleMs": min(86_400_000, Int(accumulated.rounded(.down)))] : [
            "sessionId": sessionId, "trackId": trackId,
            "eventType": event, "audibleMs": min(86_400_000, Int(accumulated.rounded(.down))),
            "requestId": UUID().uuidString
        ]
        guard let body = try? JSONSerialization.data(withJSONObject: payload) else { return }
        var request = URLRequest(url: OddioAPITransport.endpoint(podcast ? "/api/podcasts/listens" : "/api/playback/events")!, timeoutInterval: 15)
        request.httpMethod = "POST"
        request.httpBody = body
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.setValue("application/json", forHTTPHeaderField: "Accept")
        request.setValue(Self.userAgent, forHTTPHeaderField: "User-Agent")
        Self.deliver(request, attempt: 0)
    }
    private static func deliver(_ request: URLRequest, attempt: Int) {
        OddioAPITransport.shared.session.dataTask(with: request) { _, response, error in
            // No HTTP response means a transport failure, not status 0.
            // Passing 0 would suppress retries for offline/timeouts.
            let status = (response as? HTTPURLResponse)?.statusCode
            guard attempt < 2, OddioQueuePolicy.transientFailure(code: (error as? URLError)?.code.rawValue, status: status) else { return }
            DispatchQueue.global(qos: .utility).asyncAfter(deadline: .now() + Double(attempt + 1) * 1.5) {
                deliver(request, attempt: attempt + 1)
            }
        }.resume()
    }
}
