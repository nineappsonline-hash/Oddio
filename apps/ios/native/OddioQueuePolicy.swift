import Foundation
enum OddioQueuePolicy {
    static func order<T: Equatable>(_ original: [T], current: T, shuffle: Bool) -> (items: [T], index: Int)? {
        guard let index = original.firstIndex(of: current) else { return nil }
        if !shuffle { return (original, index) }
        var remaining = original
        remaining.remove(at: index)
        return ([current] + remaining.shuffled(), 0)
    }
    // Preserve the first occurrence of each track. Duplicate IDs otherwise
    // make shuffle restoration lose items and desynchronize the native queue.
    static func uniqueById<T>(_ items: [T], id: (T) -> String) -> [T] {
        var seen = Set<String>()
        return items.filter { seen.insert(id($0)).inserted }
    }
    // A transport retry should resume close to the previous audible position,
    // not restart music/podcasts from zero. A small rewind masks cut-off words.
    static func retryResumePosition(_ seconds: Double, durationMs: Int, fallback: Double? = nil) -> Double? {
        let lastKnown = fallback.flatMap { $0.isFinite && $0 > 0 ? $0 : nil }
        if durationMs > 0 {
            let duration = Double(durationMs) / 1000
            if duration.isFinite && duration > 0 {
                let limit = max(0, duration - 0.5)
                let current = seconds.isFinite && seconds > 1 ? max(0, seconds - 1) : 0
                // A freshly replaced item can briefly report a small timestamp
                // before failing again. Never let it erase the previous point.
                let best = min(max(current, lastKnown ?? 0), limit)
                return best > 0 ? best : nil
            }
        }
        // Authorization can fail before a new AVPlayerItem exists.
        return lastKnown
    }
    static func transientFailure(code: Int?, status: Int?) -> Bool {
        // A definitive HTTP response outranks a transport error attached to
        // the same request. Never retry expired/forbidden playback tokens.
        if let status = status {
            return [408, 429, 500, 502, 503, 504].contains(status)
        }
        if let code = code {
            return [NSURLErrorTimedOut, NSURLErrorCannotFindHost, NSURLErrorCannotConnectToHost, NSURLErrorNetworkConnectionLost, NSURLErrorDNSLookupFailed, NSURLErrorNotConnectedToInternet].contains(code)
        }
        return false
    }
    static func remoteAvailability(hasTrack: Bool, interrupted: Bool, wantsPlayback: Bool, canNext: Bool, canPrevious: Bool, hasItem: Bool, terminal: Bool, hasDuration: Bool) -> (play: Bool, pause: Bool, toggle: Bool, next: Bool, previous: Bool, seek: Bool) {
        let active = hasTrack && !interrupted
        return (active && !wantsPlayback, hasTrack && wantsPlayback, active, active && canNext, active && canPrevious, active && hasItem && !terminal && hasDuration)
    }
    static func audibleIncrement(delta: Double, elapsed: Double) -> Double {
        guard delta.isFinite, elapsed.isFinite, elapsed > 0, elapsed <= 2,
              delta > 0, delta <= elapsed + 0.15 else { return 0 }
        return min(delta, elapsed) * 1000
    }
    static func next(index: Int, count: Int, offset: Int, repeatMode: String) -> Int? {
        guard count > 0, index >= 0, index < count, offset == 1 || offset == -1 else { return nil }
        let target = index + offset
        if target >= 0 && target < count { return target }
        if repeatMode == "all" && count > 1 { return offset > 0 ? 0 : count - 1 }
        return nil
    }
    static func ended(index: Int, count: Int, repeatMode: String) -> Int? {
        guard index >= 0 && index < count else { return nil }
        if repeatMode == "one" || (repeatMode == "all" && count == 1) { return index }
        return next(index: index, count: count, offset: 1, repeatMode: repeatMode)
    }
    static func failed(index: Int, count: Int, wantsPlayback: Bool) -> Int? {
        guard wantsPlayback else { return nil }
        return next(index: index, count: count, offset: 1, repeatMode: "off")
    }
}

struct OddioInterruptionPolicy {
    private(set) var interrupted = false
    private var pendingResume = false
    mutating func begin(wantsPlayback: Bool) -> Bool {
        guard !interrupted else { return false }
        interrupted = true
        pendingResume = wantsPlayback
        return true
    }
    mutating func cancelResume() { pendingResume = false }
    mutating func requestPlayback() { if interrupted { pendingResume = true } }
    mutating func end(shouldResume: Bool) -> Bool {
        guard interrupted else { return false }
        let resume = pendingResume && shouldResume
        interrupted = false
        pendingResume = false
        return resume
    }
}
