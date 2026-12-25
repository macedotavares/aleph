// The host port, `__host`: the clock, random bytes and the log, which the
// engine's TypeScript ports build `Date`, `performance.now`, `crypto` and
// `console` from where JavaScriptCore has none.
import Foundation
import JavaScriptCore

final class HostPort: Port {
    static let global = "__host"

    private unowned let bridge: Bridge
    private let log: @Sendable (EngineLog) -> Void

    init(bridge: Bridge, log: @escaping @Sendable (EngineLog) -> Void) {
        self.bridge = bridge
        self.log = log
    }

    func functions() -> [(String, HostBody)] {
        [
            // now() → the time in ms since 1970, as Date.now() gives it.
            ("now", { [unowned self] _ in bridge.value((Date().timeIntervalSince1970 * 1000).rounded(.down)) }),
            // monotonic() → ms from a clock that only moves forward, with a fraction: what performance.now() reads.
            ("monotonic", { [unowned self] _ in bridge.value(Double(DispatchTime.now().uptimeNanoseconds) / 1_000_000) }),
            // random(count) → a Uint8Array of `count` random bytes, from the system's generator.
            ("random", { [unowned self] arguments in try random(arguments) }),
            // log(text, level?) → nothing; level is "debug", "info", "log" (the default), "warn" or "error".
            ("log", { [unowned self] arguments in
                let level = EngineLog.Level(rawValue: bridge.isNullish(arguments[1]) ? "log" : bridge.text(arguments[1])) ?? .log
                log(EngineLog(level: level, text: bridge.text(arguments[0])))
                return nil
            }),
        ]
    }

    private func random(_ arguments: Arguments) throws -> JSValueRef {
        let count = try bridge.integer(arguments[0], "random's count")
        // The bound crypto.getRandomValues keeps: 65,536 bytes a call.
        guard (0...65_536).contains(count) else { throw PortError.range("random's count must be from 0 to 65,536") }
        let bytes = UnsafeMutableRawPointer.allocate(byteCount: max(count, 1), alignment: 16)
        arc4random_buf(bytes, count)
        return bridge.value(adopting: bytes, count: count)
    }

    func close() {}
}
