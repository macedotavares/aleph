import AlephEngine
import Foundation
import Observation
import UIKit

/// The workspace as the phone's own engine holds it (M6, docs/plans/m6-phone-peer.md,
/// step 10): the Mac's engine, run in JavaScriptCore by `EngineHost`, reads the
/// workspace's document from the folder into an index of the phone's own.
///
/// When the folder is known it opens the engine there, then calls `step` while more
/// work waits; a change in the folder (`ChangeWatch`'s notices, and a tick every
/// 5 s while the app is in front) has it call `folderChanged` and step again. Every
/// call runs on the engine's thread, so the screen never waits on it.
///
/// The pages still draw from the snapshot (`Graph`) while the engine reads
/// (decision 23); for now Diagnostics alone shows what the engine holds.
@Observable
final class Workspace {
    /// The engine's last state; nil until it answers its first call.
    private(set) var state: PhoneState?
    /// The first read's progress, from the engine's log: the first read is one call, so
    /// its state can't be asked while it runs.
    private(set) var firstRead: (done: Int, of: Int)?
    /// Why the engine couldn't start or answer, in its own words.
    private(set) var failure: String?
    /// A folder is open in the engine, or opening.
    var started: Bool { folder != nil }

    /// How often the folder is looked at while the app is in front.
    static let tick: Duration = .seconds(5)

    private var folder: URL?
    private var host: EngineHost?
    private var watch: ChangeWatch?
    /// A loop of steps runs; a change meanwhile sets `again`.
    private var busy = false
    private var again = false
    /// The time iOS gave to finish a step that was running when the app left the screen.
    private var background: UIBackgroundTaskIdentifier = .invalid
    private var readStarted: ContinuousClock.Instant?

    /// Opens the engine on `folder`, and reads until nothing more waits.
    func open(_ folder: URL) async {
        await close()
        self.folder = folder
        failure = nil
        firstRead = nil
        state = nil
        let data: URL
        do {
            data = try Self.dataFolder(for: folder)
        } catch {
            fail("the phone's data folder: \(error.localizedDescription)")
            return
        }
        guard let bundle = Bundle.main.url(forResource: "engine", withExtension: "js") else {
            fail("the app holds no engine.js")
            return
        }
        do {
            let host = try await EngineHost.start(bundle: bundle, folder: folder, data: data) { [weak self] line in
                // On the engine's thread: to the app's log, and the first read's progress to the screen.
                log("engine \(line.level.rawValue): \(line.text)")
                guard let progress = FirstReadLine.parse(line.text) else { return }
                Task { @MainActor in self?.firstRead = progress }
            }
            guard self.folder == folder else { return await host.close() }
            self.host = host
            let ask = PhoneOpen(
                folder: folder.standardizedFileURL.path,
                data: data.standardizedFileURL.path,
                zone: TimeZone.current.identifier,
                // iOS names the phone "iPhone" (decision 17); the engine makes the device's id and keeps it.
                device: .init(id: nil, name: UIDevice.current.name)
            )
            state = try await call(.open, Self.json(ask), as: PhoneState.self, on: host)
            log("engine opened \(folder.lastPathComponent): \(state?.phase.rawValue ?? "?")")
        } catch {
            fail(String(describing: error))
            return
        }
        let watch = ChangeWatch(every: Self.tick) { [weak self] mechanism, _ in
            self?.changed(mechanism)
        }
        watch.start(folder: folder)
        self.watch = watch
        await run()
    }

    func close() async {
        watch?.stop()
        watch = nil
        folder = nil
        readStarted = nil
        if let host {
            self.host = nil
            _ = try? await host.call(PhoneCall.close.rawValue, "")
            await host.close()
        }
    }

    /// The app came to the front.
    func foreground() {
        watch?.foreground()
    }

    /// The app left the screen: the ticks stop, and a step that runs asks iOS for the time to finish.
    func left() {
        watch?.background()
        guard busy, background == .invalid else { return }
        background = UIApplication.shared.beginBackgroundTask(withName: "Reading the workspace") { [weak self] in
            // iOS takes the time back: the step goes on when the app returns, and a first
            // read cut short starts again at the next open (decision 14).
            self?.endBackground()
        }
    }

    private func changed(_ mechanism: ChangeWatch.Mechanism) {
        guard host != nil else { return }
        // A loop that runs takes the change at its end: a call made meanwhile would wait for its step anyway.
        again = true
        if !busy { Task { await run() } }
    }

    /// Steps while more waits, then again after each change noticed meanwhile.
    private func run() async {
        guard let host, !busy else { return }
        busy = true
        defer {
            busy = false
            endBackground()
        }
        do {
            repeat {
                if again {
                    again = false
                    state = try await call(.folderChanged, as: PhoneState.self, on: host)
                }
                while let s = state, s.more, self.host === host {
                    if s.phase == .reading, readStarted == nil { readStarted = .now }
                    let step = try await call(.step, as: PhoneStep.self, on: host)
                    state = step.state
                    if step.state.phase == .ready, let started = readStarted {
                        readStarted = nil
                        firstRead = nil
                        log(String(format: "the engine holds %d nodes, read in %.1f s", step.state.blocks, (ContinuousClock.now - started).seconds))
                    }
                }
            } while again && self.host === host
            if let s = state, s.phase == .failed { log("engine failed: \(s.failure ?? "no reason given")") }
        } catch {
            fail(String(describing: error))
        }
    }

    /// One call of the engine, its argument and its answer JSON text (decision 8).
    private func call<Answer: Decodable>(_ name: PhoneCall, _ json: String = "", as: Answer.Type, on host: EngineHost) async throws -> Answer {
        let answer = try await host.call(name.rawValue, json)
        return try JSONDecoder().decode(Answer.self, from: Data(answer.utf8))
    }

    private static func json(_ value: some Encodable) throws -> String {
        String(decoding: try JSONEncoder().encode(value), as: UTF8.self)
    }

    private func fail(_ why: String) {
        failure = why
        log("engine: \(why)")
    }

    private func endBackground() {
        guard background != .invalid else { return }
        UIApplication.shared.endBackgroundTask(background)
        background = .invalid
    }

    /// `Application Support/workspace/`, the phone's own data for one folder, left out of the
    /// device's backup since it is derived and grows to hundreds of megabytes (decision 16).
    /// Another folder than the one it was made for deletes it first.
    nonisolated static func dataFolder(for folder: URL) throws -> URL {
        let files = FileManager.default
        let support = try files.url(for: .applicationSupportDirectory, in: .userDomainMask, appropriateFor: nil, create: true)
        var data = support.appending(path: "workspace", directoryHint: .isDirectory)
        let key = "engineFolder"
        let path = folder.standardizedFileURL.path
        if UserDefaults.standard.string(forKey: key) != path, files.fileExists(atPath: data.path) {
            try files.removeItem(at: data)
        }
        try files.createDirectory(at: data, withIntermediateDirectories: true)
        var values = URLResourceValues()
        values.isExcludedFromBackup = true
        try data.setResourceValues(values)
        UserDefaults.standard.set(path, forKey: key)
        return data
    }
}

/// The engine's log line for the first read's progress, `[phone] the first read: N of M`
/// (`phone-engine/calls.ts`).
nonisolated enum FirstReadLine {
    static func parse(_ text: String) -> (done: Int, of: Int)? {
        let prefix = "[phone] the first read: "
        guard text.hasPrefix(prefix) else { return nil }
        let parts = text.dropFirst(prefix.count).split(separator: " ")
        guard parts.count == 3, parts[1] == "of", let done = Int(parts[0]), let of = Int(parts[2]), of > 0 else { return nil }
        return (done, of)
    }
}

/// The line Diagnostics shows: what this iPhone holds of the workspace, or what it waits for
/// (docs/voice-and-words.md). The engine's own words for a failure follow the sentence.
enum HoldsWords {
    static func line(
        state: PhoneState?,
        firstRead: (done: Int, of: Int)?,
        failure: String?,
        now: Date,
        locale: Locale = .current,
        timeZone: TimeZone = .current
    ) -> String {
        if let failure { return "This iPhone couldn’t read the workspace. \(sentence(failure))" }
        guard let state else { return "Starting to read the workspace…" }
        switch state.phase {
        case .noBase:
            return "Open Aleph on your Mac once, so this iPhone can read the workspace."
        case .waiting:
            guard let w = state.waiting else { return "Waiting for the workspace’s files to reach this iPhone…" }
            return "Waiting for the workspace’s files to reach this iPhone: \(number(w.here, locale)) of \(number(w.of, locale))…"
        case .reading:
            guard let r = firstRead ?? state.reading.map({ ($0.done, $0.of) }) else { return "Reading the workspace onto this iPhone…" }
            let percent = min(99, r.done * 100 / max(1, r.of))
            return "Reading the workspace onto this iPhone: \(percent)%…"
        case .ready:
            let nodes = "\(number(state.blocks, locale)) \(state.blocks == 1 ? "node" : "nodes")"
            guard let heard = state.heard else { return "This iPhone holds the workspace: \(nodes)." }
            let when = ReadWords.when(heard, now: now, locale: locale, timeZone: timeZone)
            return "This iPhone holds the workspace: \(nodes), with your other devices’ changes up to \(when)."
        case .failed:
            return "This iPhone couldn’t read the workspace. \(sentence(state.failure ?? "Aleph gave no reason."))"
        }
    }

    private static func number(_ n: Int, _ locale: Locale) -> String {
        n.formatted(.number.locale(locale))
    }

    /// The engine's words as a sentence: a capital first and a full stop last.
    private static func sentence(_ text: String) -> String {
        let trimmed = text.trimmingCharacters(in: .whitespacesAndNewlines)
        guard let first = trimmed.first else { return "" }
        let capital = first.uppercased() + trimmed.dropFirst()
        return capital.hasSuffix(".") ? capital : capital + "."
    }
}

private extension Duration {
    var seconds: Double { Double(components.seconds) + Double(components.attoseconds) / 1e18 }
}
