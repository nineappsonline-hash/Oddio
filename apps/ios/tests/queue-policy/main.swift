import Foundation
func check(_ actual: Int?, _ expected: Int?, _ label: String) {
    guard actual == expected else { fatalError(label) }
}
check(OddioQueuePolicy.next(index: 0,count: 3,offset: 1,repeatMode: "off"),1,"next")
check(OddioQueuePolicy.next(index: 0,count: 3,offset: -1,repeatMode: "off"),nil,"first")
check(OddioQueuePolicy.next(index: 2,count: 3,offset: 1,repeatMode: "all"),0,"wrap forward")
check(OddioQueuePolicy.next(index: 0,count: 3,offset: -1,repeatMode: "all"),2,"wrap backward")
check(OddioQueuePolicy.ended(index: 1,count: 3,repeatMode: "one"),1,"repeat one")
check(OddioQueuePolicy.ended(index: 0,count: 1,repeatMode: "all"),0,"single repeat")
check(OddioQueuePolicy.ended(index: 2,count: 3,repeatMode: "off"),nil,"end")
check(OddioQueuePolicy.failed(index: 0,count: 3,wantsPlayback: true),1,"skip failed")
check(OddioQueuePolicy.failed(index: 2,count: 3,wantsPlayback: true),nil,"no endless loop")
check(OddioQueuePolicy.failed(index: 0,count: 3,wantsPlayback: false),nil,"paused")
// A failed song should never loop forever even when repeat is enabled.
check(OddioQueuePolicy.failed(index: 1,count: 3,wantsPlayback: true),2,"skip after bad song")
check(OddioQueuePolicy.failed(index: 2,count: 3,wantsPlayback: true),nil,"stop at last bad song")
check(OddioQueuePolicy.failed(index: 0,count: 1,wantsPlayback: true),nil,"one bad song does not replay")
check(OddioQueuePolicy.failed(index: -1,count: 3,wantsPlayback: true),nil,"invalid queue cannot skip")

check(OddioQueuePolicy.next(index: -1,count: 3,offset: 1,repeatMode: "all"),nil,"invalid index")
print("Native queue policy passed")

let original = ["a","b","c","d"]
for _ in 0..<100 {
    guard let shuffled = OddioQueuePolicy.order(original, current: "c", shuffle: true) else { fatalError("shuffle missing") }
    precondition(shuffled.index == 0 && shuffled.items.first == "c")
    precondition(shuffled.items.sorted() == original.sorted())
}
let restored = OddioQueuePolicy.order(original, current: "c", shuffle: false)!
precondition(restored.items == original && restored.index == 2)
precondition(OddioQueuePolicy.order(original, current: "missing", shuffle: true) == nil)
precondition(OddioQueuePolicy.order(["a"], current: "a", shuffle: true)?.items == ["a"])
print("Native shuffle policy passed")

var interruption = OddioInterruptionPolicy()
precondition(interruption.begin(wantsPlayback: true))
precondition(!interruption.begin(wantsPlayback: false))
precondition(interruption.end(shouldResume: true))
precondition(!interruption.end(shouldResume: true))
precondition(interruption.begin(wantsPlayback: true))
interruption.cancelResume()
precondition(!interruption.end(shouldResume: true))
precondition(interruption.begin(wantsPlayback: true))
precondition(!interruption.end(shouldResume: false))
precondition(interruption.begin(wantsPlayback: false))
precondition(!interruption.end(shouldResume: true))
precondition(interruption.begin(wantsPlayback: false))
interruption.requestPlayback()
precondition(interruption.end(shouldResume: true))
print("Native interruption policy passed")

// Simulate headphone removal or an explicit pause while a phone call is active.
// Even if iOS later reports "shouldResume", the player must remain paused.
var headphonesDuringCall = OddioInterruptionPolicy()
precondition(headphonesDuringCall.begin(wantsPlayback: true))
headphonesDuringCall.cancelResume()
precondition(!headphonesDuringCall.end(shouldResume: true))
precondition(!headphonesDuringCall.interrupted)
// Repeated interruption notifications must not reset the user's original intent.
var nestedNotice = OddioInterruptionPolicy()
precondition(nestedNotice.begin(wantsPlayback: false))
precondition(!nestedNotice.begin(wantsPlayback: true))
precondition(!nestedNotice.end(shouldResume: true))
// A positive resume suggestion must not override an explicitly paused player.
var pausedByUser = OddioInterruptionPolicy()
precondition(pausedByUser.begin(wantsPlayback: true))
pausedByUser.cancelResume()
precondition(!pausedByUser.end(shouldResume: true))
print("Native audio route and interruption intent passed")


precondition(OddioQueuePolicy.transientFailure(code: NSURLErrorNotConnectedToInternet, status: nil))
precondition(OddioQueuePolicy.transientFailure(code: NSURLErrorTimedOut, status: nil))
precondition(OddioQueuePolicy.transientFailure(code: nil, status: 503))
precondition(!OddioQueuePolicy.transientFailure(code: nil, status: 403))
precondition(!OddioQueuePolicy.transientFailure(code: nil, status: 404))
precondition(!OddioQueuePolicy.transientFailure(code: NSURLErrorCancelled, status: nil))
precondition(!OddioQueuePolicy.transientFailure(code: NSURLErrorTimedOut, status: 401))
precondition(!OddioQueuePolicy.transientFailure(code: NSURLErrorNetworkConnectionLost, status: 403))
precondition(!OddioQueuePolicy.transientFailure(code: NSURLErrorTimedOut, status: 404))
precondition(OddioQueuePolicy.transientFailure(code: NSURLErrorTimedOut, status: 503))
precondition(OddioQueuePolicy.transientFailure(code: nil, status: 429))
precondition(!OddioQueuePolicy.transientFailure(code: nil, status: 410))
precondition(!OddioQueuePolicy.transientFailure(code: nil, status: 416))

// URLSession supplies no HTTP status when transport fails. Preserve nil
// so transient network failures can be retried by telemetry delivery.
precondition(OddioQueuePolicy.transientFailure(code: NSURLErrorNotConnectedToInternet, status: nil))
precondition(OddioQueuePolicy.transientFailure(code: NSURLErrorNetworkConnectionLost, status: nil))
precondition(OddioQueuePolicy.transientFailure(code: NSURLErrorTimedOut, status: nil))
// A real HTTP denial must never be overridden by an accompanying URL error.
precondition(!OddioQueuePolicy.transientFailure(code: NSURLErrorTimedOut, status: 401))
precondition(!OddioQueuePolicy.transientFailure(code: NSURLErrorNetworkConnectionLost, status: 403))
precondition(!OddioQueuePolicy.transientFailure(code: nil, status: 200))
print("Network classification passed")

precondition(OddioQueuePolicy.audibleIncrement(delta: 0.5, elapsed: 0.5) == 500)
precondition(OddioQueuePolicy.audibleIncrement(delta: 0, elapsed: 0.5) == 0)
precondition(OddioQueuePolicy.audibleIncrement(delta: -10, elapsed: 0.5) == 0)
precondition(OddioQueuePolicy.audibleIncrement(delta: 20, elapsed: 0.5) == 0)
precondition(OddioQueuePolicy.audibleIncrement(delta: 3, elapsed: 3) == 0)
precondition(OddioQueuePolicy.audibleIncrement(delta: 0.6, elapsed: 0.5) == 500)
precondition(OddioQueuePolicy.audibleIncrement(delta: .nan, elapsed: 0.5) == 0)
precondition((0..<60).reduce(0.0) { sum, _ in sum + OddioQueuePolicy.audibleIncrement(delta: 0.5, elapsed: 0.5) } == 30000)
print("Audible time sampling passed")

let readyControls = OddioQueuePolicy.remoteAvailability(hasTrack: true, interrupted: false, wantsPlayback: false, canNext: true, canPrevious: false, hasItem: true, terminal: false, hasDuration: true)
precondition(readyControls.play && !readyControls.pause && readyControls.toggle && readyControls.next && !readyControls.previous && readyControls.seek)
let interruptedControls = OddioQueuePolicy.remoteAvailability(hasTrack: true, interrupted: true, wantsPlayback: true, canNext: true, canPrevious: true, hasItem: true, terminal: false, hasDuration: true)
precondition(!interruptedControls.play && interruptedControls.pause && !interruptedControls.toggle && !interruptedControls.next && !interruptedControls.previous && !interruptedControls.seek)
let emptyControls = OddioQueuePolicy.remoteAvailability(hasTrack: false, interrupted: false, wantsPlayback: false, canNext: false, canPrevious: false, hasItem: false, terminal: true, hasDuration: false)
precondition(!emptyControls.play && !emptyControls.pause && !emptyControls.toggle && !emptyControls.next && !emptyControls.previous && !emptyControls.seek)
let loadingControls = OddioQueuePolicy.remoteAvailability(hasTrack: true, interrupted: false, wantsPlayback: true, canNext: true, canPrevious: false, hasItem: false, terminal: false, hasDuration: false)
precondition(!loadingControls.play && loadingControls.pause && loadingControls.next && !loadingControls.seek)
print("Remote command eligibility passed")

let repeatedIds = ["song-a", "song-b", "song-a", "song-c", "song-b"]
let cleanIds = OddioQueuePolicy.uniqueById(repeatedIds) { $0 }
precondition(cleanIds == ["song-a", "song-b", "song-c"])
precondition(OddioQueuePolicy.uniqueById([String]()) { $0 }.isEmpty)
let shuffleAfterDedup = OddioQueuePolicy.order(cleanIds, current: "song-b", shuffle: true)!
precondition(shuffleAfterDedup.items.count == 3)
precondition(shuffleAfterDedup.items.sorted() == cleanIds.sorted())
precondition(shuffleAfterDedup.items[shuffleAfterDedup.index] == "song-b")
print("Native queue de-duplication passed")

precondition(OddioQueuePolicy.retryResumePosition(42.0, durationMs: 120_000) == 41)
precondition(OddioQueuePolicy.retryResumePosition(0.5, durationMs: 120_000) == nil)
precondition(OddioQueuePolicy.retryResumePosition(-1, durationMs: 120_000) == nil)
precondition(OddioQueuePolicy.retryResumePosition(.nan, durationMs: 120_000) == nil)
precondition(OddioQueuePolicy.retryResumePosition(.infinity, durationMs: 120_000) == nil)
precondition(OddioQueuePolicy.retryResumePosition(42.0, durationMs: 0) == nil)
// A one-second rewind from 59.9s is 58.9s; duration clamping only applies above the end.
precondition(abs((OddioQueuePolicy.retryResumePosition(59.9, durationMs: 60_000) ?? -1) - 58.9) < 0.00001)
precondition(OddioQueuePolicy.retryResumePosition(70.0, durationMs: 60_000) == 59.5)
precondition(OddioQueuePolicy.retryResumePosition(2.0, durationMs: 1_500) == 1)
print("Transient stream resume policy passed")

precondition(OddioQueuePolicy.retryResumePosition(0, durationMs: 120_000, fallback: 41) == 41)
precondition(OddioQueuePolicy.retryResumePosition(.nan, durationMs: 0, fallback: 41) == 41)
precondition(OddioQueuePolicy.retryResumePosition(0, durationMs: 0, fallback: nil) == nil)
precondition(OddioQueuePolicy.retryResumePosition(0, durationMs: 0, fallback: .nan) == nil)
precondition(OddioQueuePolicy.retryResumePosition(0, durationMs: 0, fallback: -1) == nil)
precondition(OddioQueuePolicy.retryResumePosition(48, durationMs: 120_000, fallback: 41) == 47)
print("Multi-retry resume position retention passed")

precondition(OddioQueuePolicy.retryResumePosition(2, durationMs: 120_000, fallback: 41) == 41)
precondition(OddioQueuePolicy.retryResumePosition(42, durationMs: 120_000, fallback: 41) == 41)
precondition(OddioQueuePolicy.retryResumePosition(50, durationMs: 120_000, fallback: 41) == 49)
precondition(OddioQueuePolicy.retryResumePosition(0, durationMs: 60_000, fallback: 90) == 59.5)
precondition(OddioQueuePolicy.retryResumePosition(.nan, durationMs: 0, fallback: 20) == 20)
print("Repeated recovery never rewinds to the beginning passed")
