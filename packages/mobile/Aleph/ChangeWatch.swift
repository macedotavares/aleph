import Foundation

/// The ways iOS says the snapshot changed: a file presenter on `.aleph/`,
/// and the app coming to the front. M1 found the presenter fires for a
/// folder picked in Files, and a metadata query finds nothing there.
final class ChangeWatch {
    enum Mechanism: String, Sendable {
        case presenter = "File presenter"
        case foreground = "Came to the front"
    }

    private let notice: (Mechanism, String) -> Void
    private var presenter: FolderPresenter?

    init(notice: @escaping (Mechanism, String) -> Void) {
        self.notice = notice
    }

    func start(folder: URL) {
        stop()

        let presenter = FolderPresenter(url: folder.appending(path: ".aleph", directoryHint: .isDirectory)) { [weak self] detail in
            Task { @MainActor in self?.notice(.presenter, detail) }
        }
        NSFileCoordinator.addFilePresenter(presenter)
        self.presenter = presenter
    }

    /// The app came to the front.
    func foreground() {
        notice(.foreground, "")
    }

    func stop() {
        if let presenter { NSFileCoordinator.removeFilePresenter(presenter) }
        presenter = nil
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
