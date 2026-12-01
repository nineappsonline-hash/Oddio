import Foundation
enum OddioQueuePolicy {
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
