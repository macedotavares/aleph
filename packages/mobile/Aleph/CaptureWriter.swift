import Foundation

// A capture made on the phone: `captures/<id>.json` in the workspace folder,
// which the desktop files at the end of its day and then deletes (M2). The
// contract is `PhoneCapture` in `packages/shared/src/types/capture.ts`.

/// The folder in the workspace the phone writes its captures to.
nonisolated let capturesFolder = "captures"

nonisolated struct PhoneCapture: Codable, Sendable, Equatable {
    var version = 1
    /// The day it was made, `2026-10-20`, on the phone's clock: the day it lands under.
    let day: String
    let draft: CaptureDraft
}

nonisolated struct CaptureDraft: Codable, Sendable, Equatable {
    /// A lowercase UUID: the row's `:ID:` once filed.
    let id: String
    let content: String
    let note: String
    /// By name, in the order given.
    let tags: [String]
    /// `todo`, `done`, or none. Written as `null` when none, as the desktop reads it.
    let task: String?
    /// In ms.
    let createdAt: Double

    private enum Key: String, CodingKey { case id, content, note, tags, task, createdAt }

    init(id: String, content: String, note: String, tags: [String], task: String?, createdAt: Double) {
        self.id = id
        self.content = content
        self.note = note
        self.tags = tags
        self.task = task
        self.createdAt = createdAt
    }

    func encode(to encoder: Encoder) throws {
        var c = encoder.container(keyedBy: Key.self)
        try c.encode(id, forKey: .id)
        try c.encode(content, forKey: .content)
        try c.encode(note, forKey: .note)
        try c.encode(tags, forKey: .tags)
        try c.encode(task, forKey: .task)
        try c.encode(createdAt, forKey: .createdAt)
    }
}

nonisolated extension PhoneCapture {
    /// A capture of `content` made at `now`, under the day the phone's clock reads.
    static func make(content: String, note: String = "", tags: [String] = [], task: String? = nil, now: Date = .now) -> PhoneCapture {
        PhoneCapture(
            day: dayString(now),
            draft: CaptureDraft(
                id: UUID().uuidString.lowercased(),
                content: content,
                note: note,
                tags: tags,
                task: task,
                createdAt: (now.timeIntervalSince1970 * 1000).rounded()
            )
        )
    }

    /// The JSON the desktop reads, its keys in a fixed order.
    func encoded() throws -> Data {
        let encoder = JSONEncoder()
        encoder.outputFormatting = [.sortedKeys, .prettyPrinted]
        return try encoder.encode(self)
    }
}

/// `2026-10-20` for `date`, in the Gregorian calendar and the phone's time zone.
nonisolated func dayString(_ date: Date, in zone: TimeZone = .current) -> String {
    var calendar = Calendar(identifier: .gregorian)
    calendar.timeZone = zone
    let c = calendar.dateComponents([.year, .month, .day], from: date)
    return String(format: "%04d-%02d-%02d", c.year!, c.month!, c.day!)
}

nonisolated enum CaptureWriter {
    /// Writes the capture in one coordinated, atomic write, making `captures/` when it is missing.
    @concurrent static func write(_ capture: PhoneCapture, folder: URL) async throws {
        let data = try capture.encoded()
        let dir = folder.appending(path: capturesFolder, directoryHint: .isDirectory)
        let file = dir.appending(path: "\(capture.draft.id).json", directoryHint: .notDirectory)
        var coordinationError: NSError?
        var writeError: Error?
        NSFileCoordinator().coordinate(writingItemAt: file, options: .forReplacing, error: &coordinationError) { url in
            do {
                try FileManager.default.createDirectory(at: url.deletingLastPathComponent(), withIntermediateDirectories: true)
                try data.write(to: url, options: .atomic)
            } catch {
                writeError = error
            }
        }
        if let error = coordinationError ?? writeError { throw error }
    }

    /// The captures waiting in `captures/`: the ones on this phone's disk. A
    /// file iCloud hasn't brought down yet is left for the next read.
    @concurrent static func pending(folder: URL) async -> [PhoneCapture] {
        let dir = folder.appending(path: capturesFolder, directoryHint: .isDirectory)
        guard let files = try? FileManager.default.contentsOfDirectory(at: dir, includingPropertiesForKeys: nil) else { return [] }
        return files
            .filter { $0.pathExtension == "json" && !$0.lastPathComponent.hasPrefix(".") }
            .compactMap { try? JSONDecoder().decode(PhoneCapture.self, from: Data(contentsOf: $0)) }
    }
}
