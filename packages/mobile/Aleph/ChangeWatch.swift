import Foundation

/// The ways iOS says the snapshot changed: a file presenter on `.aleph/`,
/// and the app coming to the front. M1 found the presenter fires for a
/// folder picked in Files, and a metadata query finds nothing there.
/// Given `every`, it also ticks at that interval while the app is in front
/// (M6, docs/plans/m6-phone-peer.md, step 10), so a change the presenter
/// doesn't announce still reaches the engine within that interval.
final class ChangeWatch {
    enum Mechanism: String, Sendable {
        case presenter = "File presenter"
        case foreground = "Came to the front"
        case timer = "Timer"
    }

    private let notice: (Mechanism, String) -> Void
    private let every: Duration?
    private var presenter: FolderPresenter?
    private var ticking: Task<Void, Never>?

    init(every: Duration? = nil, notice: @escaping (Mechanism, String) -> Void) {
        self.every = every
        self.notice = notice
    }

    func start(folder: URL) {
        stop()

        let presenter = FolderPresenter(url: folder.appending(path: ".aleph", directoryHint: .isDirectory)) { [weak self] detail in
            Task { @MainActor in self?.notice(.presenter, detail) }
        }
        NSFileCoordinator.addFilePresenter(presenter)
        self.presenter = presenter
        tick()
    }

    /// The app came to the front.
    func foreground() {
        notice(.foreground, "")
        tick()
    }

    /// The app left the screen: the ticks stop until it comes back.
    func background() {
        ticking?.cancel()
        ticking = nil
    }

    func stop() {
        if let presenter { NSFileCoordinator.removeFilePresenter(presenter) }
        presenter = nil
        background()
    }

    private func tick() {
        guard let every, presenter != nil else { return }
        ticking?.cancel()
        ticking = Task { [weak self] in
            while !Task.isCancelled {
                try? await Task.sleep(for: every)
                if Task.isCancelled { return }
                self?.notice(.timer, "")
            }
        }
    }
}

/// Watches `.aleph/` for the snapshot's change.
nonisolated private final class FolderPresenter: NSObject, NSFilePresenter, @unchecked Sendable {
    let presentedItemURL: URL?
    let presentedItemOperationQueue = OperationQueue()
    private let changed: @Sendable (String) -> Void

    init(url: URL, changed: @escaping @Sendable (String) -> Void) {
        presentedItemURL = url
        self.changed = changed
        presentedItemOperationQueue.maxConcurrentOperationCount = 1
    }

    func presentedSubitemDidChange(at url: URL) {
        changed("subitem \(url.lastPathComponent)")
    }

    func presentedSubitemDidAppear(at url: URL) {
        changed("appeared \(url.lastPathComponent)")
    }

    func presentedItemDidChange() {
        changed(".aleph changed")
    }
}
