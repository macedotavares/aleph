import Foundation
import Observation
import UIKit

/// The graph the phone shows: the snapshot read from the picked folder,
/// read again on each change notice, with what the phone works out from it.
/// It keeps M1's measurements for Diagnostics: the reads' costs, the
/// notices, and the captures' round trips.
@Observable
final class Graph {
    enum State {
        case idle
        case reading(DownloadState?)
        case read
        case failed(String)
    }

    struct Notice: Identifiable {
        let id = UUID()
        let mechanism: ChangeWatch.Mechanism
        let detail: String
        let at: Date
        /// Behind the Mac's write, once a read finds the snapshot it announced.
        var lagMs: Double?
    }

    /// A capture the snapshot holds since this session wrote it.
    struct Filed: Identifiable {
        let id: String
        let content: String
        let roundTrip: TimeInterval
    }

    private(set) var state: State = .idle
    private(set) var reading: SnapshotReading?
    private(set) var derived: Derived = .empty
    /// The words of every node the search finds, built at each read (docs/plans/m5-phone-search.md).
    private(set) var search: SearchIndex = .empty
    /// The sites' icons the snapshot carries, decoded once a read, 16 points each.
    private(set) var siteIcons: [String: UIImage] = [:]
    /// When the snapshot in `reading` reached the phone.
    private(set) var readAt: Date?
    private(set) var notices: [Notice] = []
    /// The captures in `captures/` the snapshot doesn't hold yet: written on this
    /// phone or another, waiting for the Mac to file them.
    private(set) var pending: [PhoneCapture] = []
    private(set) var filed: [Filed] = []
    /// The app's memory once the snapshot is decoded, in MB.
    private(set) var footprintMB: Double?

    var snapshot: GraphSnapshot? { reading?.snapshot }
    /// The desktop writes no snapshot: the workspace grew past what the phone
    /// reads (EA15b part 13). The snapshot read last stays.
    private(set) var stopped: SnapshotStopped?

    private var folder: URL?
    /// The workspace folder, for the files a page draws from it (a cover).
    var workspace: URL? { folder }
    private var watch: ChangeWatch?
    private var busy = false
    private var again = false

    func open(_ folder: URL) async {
        self.folder = folder
        reading = nil
        derived = .empty
        search = .empty
        let watch = ChangeWatch { [weak self] mechanism, detail in
            self?.notice(mechanism, detail)
        }
        watch.start(folder: folder)
        self.watch = watch
        log("opened \(folder.lastPathComponent)")
        await refresh()
    }

    func foreground() {
        watch?.foreground()
    }

    private func notice(_ mechanism: ChangeWatch.Mechanism, _ detail: String) {
        log("notice \(mechanism.rawValue) \(detail)")
        notices.insert(Notice(mechanism: mechanism, detail: detail, at: .now), at: 0)
        if notices.count > 200 { notices.removeLast() }
        Task { await refresh() }
    }

    /// Reads the snapshot, once at a time: a notice during a read reads again after it.
    func refresh() async {
        guard let folder else { return }
        if busy {
            again = true
            return
        }
        busy = true
        defer { busy = false }
        repeat {
            again = false
            await readOnce(folder)
        } while again
    }

    private func readOnce(_ folder: URL) async {
        // Every way out of the read stops iCloud's watcher, the early returns too.
        defer { stopWatchingDownload() }
        if reading == nil {
            state = .reading(SnapshotReader.downloadState(in: folder))
            watchDownload(of: SnapshotReader.url(in: folder))
            // `-AlephOpenPause <ms>` holds the first read, to see the opening state.
            if let pause = OpeningWords.debugPause() { try? await Task.sleep(for: pause) }
        }
        stopped = await SnapshotReader.stopped(folder: folder)
        do {
            let next = try await SnapshotReader.read(folder: folder)
            let now = Date.now
            guard next.snapshot.writtenAt != reading?.snapshot.writtenAt else {
                state = .read
                return
            }
            let written = Date(timeIntervalSince1970: next.snapshot.writtenAt / 1000)
            log(String(
                format: "snapshot written %@, %.0f ms ago; %d bytes; download %.0f ms, read %.0f ms, decode %.0f ms; %d nodes",
                written.formatted(date: .omitted, time: .standard),
                now.timeIntervalSince(written) * 1000,
                next.bytes, next.downloadMs, next.readMs, next.decodeMs, next.snapshot.nodes.count
            ))
            for i in notices.indices where notices[i].lagMs == nil && notices[i].at >= written {
                notices[i].lagMs = notices[i].at.timeIntervalSince(written) * 1000
            }
            async let built = SearchIndex.of(next.snapshot)
            let derived = await Derived.of(next.snapshot)
            let search = await built
            let listed = await CaptureWriter.pending(folder: folder)
            reading = next
            self.derived = derived
            self.search = search
            siteIcons = RowText.icons(of: next.snapshot)
            readAt = now
            footprintMB = memoryFootprintMB()
            settle(listed, in: next.snapshot, at: now)
            state = .read
        } catch {
            log("read failed: \(error.localizedDescription)")
            // No snapshot and the desktop's marker: the workspace grew past what the phone reads before it read one.
            if stopped != nil, reading == nil, let missing = error as? SnapshotError, case .missing = missing {
                state = .read
                return
            }
            state = .failed(error.localizedDescription)
        }
    }

    /// iCloud's percentage of the snapshot downloaded, while the first read waits.
    private(set) var downloadPercent: Double?
    private var download: DownloadProgress?

    private func watchDownload(of file: URL) {
        download?.stop()
        downloadPercent = nil
        let progress = DownloadProgress()
        progress.start(file: file) { [weak self] percent in self?.downloadPercent = percent }
        download = progress
    }

    private func stopWatchingDownload() {
        download?.stop()
        download = nil
    }

    /// Writes a capture for the Mac to file: nil once written, or why not.
    func capture(_ capture: PhoneCapture) async -> String? {
        guard let folder else { return "No workspace folder." }
        do {
            try await CaptureWriter.write(capture, folder: folder)
            pending.append(capture)
            log("capture \(capture.draft.id) written for \(capture.day)")
            return nil
        } catch {
            log("capture failed: \(error.localizedDescription)")
            return error.localizedDescription
        }
    }

    /// The pending captures of a day, `2026-10-21`, in the order made.
    func pending(on day: String) -> [PhoneCapture] {
        pending.filter { $0.day == day }
    }

    /// Pending: the captures in the folder and the ones this session wrote,
    /// less those the snapshot holds, each of those a round trip.
    private func settle(_ listed: [PhoneCapture], in snapshot: GraphSnapshot, at now: Date) {
        var byId: [String: PhoneCapture] = [:]
        for c in pending + listed { byId[c.draft.id] = c }
        for c in pending where snapshot.nodes[c.draft.id] != nil {
            let trip = now.timeIntervalSince1970 - c.draft.createdAt / 1000
            filed.insert(Filed(id: c.draft.id, content: c.draft.content, roundTrip: trip), at: 0)
            log(String(format: "capture %@ filed, round trip %.1f s", c.draft.id, trip))
        }
        pending = byId.values
            .filter { snapshot.nodes[$0.draft.id] == nil }
            .sorted { $0.draft.createdAt < $1.draft.createdAt }
    }
}

/// The app's physical footprint, as Xcode's memory gauge shows it.
nonisolated func memoryFootprintMB() -> Double? {
    var info = task_vm_info_data_t()
    var count = mach_msg_type_number_t(MemoryLayout<task_vm_info_data_t>.size / MemoryLayout<natural_t>.size)
    let result = withUnsafeMutablePointer(to: &info) {
        $0.withMemoryRebound(to: integer_t.self, capacity: Int(count)) {
            task_info(mach_task_self_, task_flavor_t(TASK_VM_INFO), $0, &count)
        }
    }
    return result == KERN_SUCCESS ? Double(info.phys_footprint) / 1_048_576 : nil
}
