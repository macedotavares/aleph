// The phone's engine host (M6, docs/plans/m6-phone-peer.md, decision 7): the
// engine's JavaScript bundle runs in JavaScriptCore on one thread of its own,
// with an 8 MB stack, and every JavaScriptCore call happens on that thread.
// Swift reaches it through `call`, which is asynchronous, so SwiftUI never waits
// on the engine. The bundle sees the ports as the globals `__sqlite`, `__fs`,
// `__host` and `__loro`, whose calls are declared once, in TypeScript, in
// packages/desktop/electron/main/phone-engine/ports/host-interface.ts.
//
// The host drains JavaScript's promise jobs when each call returns, and runs
// no timer: the bundle's own `turn()` (ports/globals.ts) runs what
// `setImmediate` and a due `setTimeout` put off, after each call.
import Foundation
import JavaScriptCore

/// Why the host could not answer, other than a JavaScript exception (`ScriptError`).
public enum EngineError: Error, Sendable, CustomStringConvertible {
    /// The bundle's file could not be read.
    case unreadableBundle(path: String, reason: String)
    /// The bundle ran but set no `globalThis.alephEngine.call`.
    case noEntry
    /// `alephEngine.call` answered with a promise; the host takes its answer as text, at once.
    case answeredLater(call: String)
    /// The host was closed.
    case closed

    public var description: String {
        switch self {
        case .unreadableBundle(let path, let reason): "The engine's bundle at \(path) could not be read: \(reason)"
        case .noEntry: "The engine's bundle set no globalThis.alephEngine.call."
        case .answeredLater(let call): "The engine answered the call \(call) with a promise, and the host takes text."
        case .closed: "The engine has been closed."
        }
    }
}

/// A line the engine logged.
public struct EngineLog: Sendable {
    public enum Level: String, Sendable { case debug, info, log, warn, error }

    public let level: Level
    public let text: String

    /// Writes the line to standard error, which a command-line host keeps apart from its answers.
    @Sendable public static func standardError(_ line: EngineLog) {
        let prefix = line.level == .log || line.level == .info ? "" : "[\(line.level.rawValue)] "
        FileHandle.standardError.write(Data("\(prefix)\(line.text)\n".utf8))
    }
}

/// The engine, running its bundle on a thread of its own.
public final class EngineHost: Sendable {
    /// The thread's stack: the engine's recursion (the Org parser, the applier) needs more than a secondary thread's 512 KB.
    public static let stackSize = 8 << 20

    private let worker: EngineWorker

    private init(folder: URL, data: URL, log: @escaping @Sendable (EngineLog) -> Void) {
        let folder = folder.standardizedFileURL.path
        let data = data.standardizedFileURL.path
        worker = EngineWorker { EngineRuntime(folder: folder, data: data, log: log) }
    }

    /// Starts the engine: a context on its own thread, the ports installed, then the bundle at `bundle` run.
    /// `folder` is the workspace folder and `data` the phone's own data folder: the file port serves those two
    /// and refuses any other path. A JavaScript exception while the bundle runs throws a `ScriptError`.
    public static func start(
        bundle: URL,
        folder: URL,
        data: URL,
        log: @escaping @Sendable (EngineLog) -> Void = EngineLog.standardError
    ) async throws -> EngineHost {
        let host = EngineHost(folder: folder, data: data, log: log)
        do {
            try await host.run { try $0.load(bundle: bundle) }
        } catch {
            await host.close()
            throw error
        }
        return host
    }

    /// Calls `alephEngine.call(name, json)` and returns its answer, JSON text. A JavaScript exception
    /// throws a `ScriptError` carrying its name, message and stack.
    public func call(_ name: String, _ json: String) async throws -> String {
        try await run { try $0.call(name, json) }
    }

    /// Finishes the calls already asked, then lets the context, its databases and the thread go.
    public func close() async {
        await worker.stop()
    }

    deinit {
        worker.stopSoon()
    }

    /// Runs `source` in the engine's context and returns its value as text (JSON for an object), for tests.
    func evaluate(_ source: String) async throws -> String {
        try await run { try $0.evaluate(source) }
    }

    private func run<T: Sendable>(_ job: @escaping @Sendable (EngineRuntime) throws -> T) async throws -> T {
        try await withCheckedThrowingContinuation { continuation in
            worker.enqueue { runtime in
                guard let runtime else { return continuation.resume(throwing: EngineError.closed) }
                continuation.resume(with: Result { try job(runtime) })
            }
        }
    }
}

/// The engine's thread and the queue of work it takes, one job at a time.
final class EngineWorker: @unchecked Sendable {
    /// A piece of work for the engine's thread; it gets nil once the engine is closed.
    typealias Job = @Sendable (EngineRuntime?) -> Void

    // All below is guarded by `condition`.
    private let condition = NSCondition()
    private var jobs: [Job] = []
    private var stopping = false
    private var finished = false
    private var waiting: [CheckedContinuation<Void, Never>] = []

    init(make: @escaping @Sendable () -> EngineRuntime) {
        // The thread holds the worker until it ends.
        let thread = Thread { [self] in main(make) }
        thread.stackSize = EngineHost.stackSize
        thread.name = "Aleph engine"
        thread.qualityOfService = .userInitiated
        thread.start()
    }

    func enqueue(_ job: @escaping Job) {
        condition.lock()
        guard !stopping else {
            condition.unlock()
            return job(nil)
        }
        jobs.append(job)
        condition.signal()
        condition.unlock()
    }

    /// Asks the thread to end once its queue is done, and waits until it has.
    func stop() async {
        await withCheckedContinuation { (continuation: CheckedContinuation<Void, Never>) in
            condition.lock()
            if finished {
                condition.unlock()
                return continuation.resume()
            }
            waiting.append(continuation)
            stopping = true
            condition.signal()
            condition.unlock()
        }
    }

    /// Asks the thread to end once its queue is done, without waiting.
    func stopSoon() {
        condition.lock()
        stopping = true
        condition.signal()
        condition.unlock()
    }

    private func main(_ make: () -> EngineRuntime) {
        let runtime = autoreleasepool { make() }
        while let job = next() {
            // Foundation's objects (a file coordinator's, a URL's) are let go after each job, as a run loop would.
            autoreleasepool { job(runtime) }
        }
        autoreleasepool { runtime.close() }
        condition.lock()
        finished = true
        let waiters = waiting
        waiting = []
        condition.unlock()
        for waiter in waiters { waiter.resume() }
    }

    private func next() -> Job? {
        condition.lock()
        defer { condition.unlock() }
        while jobs.isEmpty && !stopping { condition.wait() }
        return jobs.isEmpty ? nil : jobs.removeFirst()
    }
}

/// The context and its ports. It lives on the engine's thread and nowhere else.
final class EngineRuntime {
    let bridge: Bridge
    private let ports: [Port]

    init(folder: String, data: String, log: @escaping @Sendable (EngineLog) -> Void) {
        bridge = Bridge(name: "Aleph engine")
        ports = [
            HostPort(bridge: bridge, log: log),
            FilePort(bridge: bridge, folder: folder, data: data),
            SQLitePort(bridge: bridge),
            LoroPort(bridge: bridge),
        ]
        for port in ports { bridge.install(type(of: port).global, port.functions()) }
    }

    func load(bundle: URL) throws {
        let source: String
        do {
            source = try String(contentsOf: bundle, encoding: .utf8)
        } catch {
            throw EngineError.unreadableBundle(path: bundle.path, reason: error.localizedDescription)
        }
        try bridge.evaluate(source, url: bundle.path)
        guard entry() != nil else { throw EngineError.noEntry }
    }

    /// `globalThis.alephEngine` and its `call`.
    private func entry() -> (engine: JSObjectRef, call: JSObjectRef)? {
        let context = bridge.context
        guard let value = bridge.get(bridge.global, "alephEngine"), JSValueIsObject(context, value),
              let engine = JSValueToObject(context, value, nil),
              let callValue = bridge.get(engine, "call"), JSValueIsObject(context, callValue),
              let call = JSValueToObject(context, callValue, nil), JSObjectIsFunction(context, call)
        else { return nil }
        return (engine, call)
    }

    func call(_ name: String, _ json: String) throws -> String {
        guard let (engine, call) = entry() else { throw EngineError.noEntry }
        let context = bridge.context
        var exception: JSValueRef?
        let answer = withUnsafeTemporaryAllocation(of: JSValueRef?.self, capacity: 2) { arguments in
            // Each value goes straight into the stack's buffer, where the collector finds it.
            arguments.initialize(repeating: nil)
            arguments[0] = bridge.value(name)
            arguments[1] = bridge.value(json)
            return JSObjectCallAsFunction(context, call, engine, 2, arguments.baseAddress, &exception)
        }
        if let exception { throw bridge.failure(exception) }
        return try text(of: answer, call: name)
    }

    /// The value of `source`, run in the context: text as it is, anything else as JSON.
    func evaluate(_ source: String) throws -> String {
        try text(of: bridge.evaluate(source, url: "evaluate.js"), call: "evaluate")
    }

    private func text(of answer: JSValueRef?, call: String) throws -> String {
        let context = bridge.context
        guard let answer, !bridge.isNullish(answer) else { return "null" }
        if JSValueIsString(context, answer) { return bridge.text(answer) }
        if JSValueIsObject(context, answer), let object = JSValueToObject(context, answer, nil),
           let then = bridge.get(object, "then"), JSValueIsObject(context, then),
           let thenObject = JSValueToObject(context, then, nil), JSObjectIsFunction(context, thenObject) {
            throw EngineError.answeredLater(call: call)
        }
        var exception: JSValueRef?
        guard let json = JSValueCreateJSONString(context, answer, 0, &exception) else {
            if let exception { throw bridge.failure(exception) }
            return "null"
        }
        defer { JSStringRelease(json) }
        return bridge.swiftString(json)
    }

    func close() {
        for port in ports.reversed() { port.close() }
        bridge.close()
    }
}

/// A port: a set of Swift functions JavaScript reaches under one global.
protocol Port: AnyObject {
    /// The global the bundle reads the port by, such as `__sqlite`.
    static var global: String { get }
    /// Each function by the name JavaScript calls it.
    func functions() -> [(String, HostBody)]
    /// Lets go of what the port holds, before the context goes.
    func close()
}
