import Foundation

/// A read of the snapshot, with what it cost.
nonisolated struct SnapshotReading: Sendable {
    let snapshot: GraphSnapshot
    let bytes: Int
    /// The wait before the read: iCloud bringing the file down, if it held it remotely.
    let downloadMs: Double
    let readMs: Double
    let decodeMs: Double
}

nonisolated enum SnapshotError: LocalizedError {
    case missing
    case unreadable(String)
    case undecodable(String)

    var errorDescription: String? {
        switch self {
        case .missing: "The folder has no snapshot. Open it in Aleph on the Mac first."
        case .unreadable(let why): "The snapshot can't be read: \(why)"
        case .undecodable(let why): "The snapshot can't be read: \(why)"
        }
    }
}

nonisolated enum SnapshotReader {
    static func url(in folder: URL) -> URL {
        folder.appending(path: snapshotPath, directoryHint: .notDirectory)
    }

    /// The desktop's marker that it writes no snapshot (EA15b part 13), or
    /// nil: none, or one that can't be read. A few bytes, read coordinated.
    @concurrent static func stopped(folder: URL) async -> SnapshotStopped? {
        let file = folder.appending(path: snapshotStoppedPath, directoryHint: .notDirectory)
        var data: Data?
        var coordinationError: NSError?
        NSFileCoordinator().coordinate(readingItemAt: file, options: [], error: &coordinationError) { url in
            data = try? Data(contentsOf: url, options: .uncached)
        }
        guard coordinationError == nil, let data else { return nil }
        return try? JSONDecoder().decode(SnapshotStopped.self, from: data)
    }

    /// The snapshot's download state as iCloud reports it, or nil for a file iCloud doesn't hold.
    static func downloadStatus(in folder: URL) -> String? {
        let values = try? url(in: folder).resourceValues(forKeys: [.isUbiquitousItemKey, .ubiquitousItemDownloadingStatusKey])
        guard values?.isUbiquitousItem == true, let status = values?.ubiquitousItemDownloadingStatus else { return nil }
        switch status {
        case .current: return "current"
        case .downloaded: return "downloaded, older than iCloud's"
        case .notDownloaded: return "not downloaded"
        default: return status.rawValue
        }
    }

    /// Reads and decodes the snapshot off the main actor. The coordinated
    /// read waits for iCloud to download a file it holds remotely.
    @concurrent static func read(folder: URL) async throws -> SnapshotReading {
        let file = url(in: folder)
        let clock = ContinuousClock()
        let start = clock.now
        var opened: ContinuousClock.Instant?
        var data: Data?
        var readError: Error?
        var coordinationError: NSError?
        NSFileCoordinator().coordinate(readingItemAt: file, options: [], error: &coordinationError) { url in
            opened = clock.now
            do { data = try Data(contentsOf: url, options: .uncached) } catch { readError = error }
        }
        let read = clock.now
        if let error = coordinationError ?? (readError as NSError?) {
            if error.domain == NSCocoaErrorDomain, error.code == NSFileReadNoSuchFileError || error.code == NSFileNoSuchFileError {
                throw SnapshotError.missing
            }
            throw SnapshotError.unreadable(error.localizedDescription)
        }
        guard let data, let opened else { throw SnapshotError.missing }
        let snapshot: GraphSnapshot
        do {
            snapshot = try JSONDecoder().decode(GraphSnapshot.self, from: data)
        } catch {
            throw SnapshotError.undecodable(String(describing: error))
        }
        let decoded = clock.now
        return SnapshotReading(
            snapshot: snapshot,
            bytes: data.count,
            downloadMs: (opened - start).ms,
            readMs: (read - opened).ms,
            decodeMs: (decoded - read).ms
        )
    }
}

nonisolated extension Duration {
    var ms: Double {
        let (s, atto) = components
        return Double(s) * 1000 + Double(atto) / 1e15
    }
}
