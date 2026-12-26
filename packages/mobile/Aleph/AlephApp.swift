import SwiftUI
import UIKit

@main
struct AlephApp: App {
    @State private var folder = WorkspaceFolder()
    /// The phone's own engine on the folder (M6): the pages still draw from the snapshot.
    @State private var workspace = Workspace()
    @Environment(\.scenePhase) private var phase

    init() {
        // The desktop's faces (2026-11-14): registered before the first view,
        // the navigation bars' titles in Geist with them, but the large one, which only the
        // workspace's name takes (its scrolled one is `SerifBarTitle`'s), in the titles' serif.
        Face.register()
        let bar = UINavigationBar.appearance()
        bar.largeTitleTextAttributes = [.font: Face.uiTitle(.largeTitle)]
        bar.titleTextAttributes = [.font: Face.uiText(.headline, weight: .semibold)]
    }

    var body: some Scene {
        WindowGroup {
            RootView()
                .environment(folder)
                .environment(workspace)
                .task(id: folder.url) {
                    if let url = folder.url { await workspace.open(url) } else { await workspace.close() }
                }
                .onChange(of: phase) {
                    switch phase {
                    case .active: workspace.foreground()
                    case .background: workspace.left()
                    default: break
                    }
                }
                // Text with no face of its own takes Geist.
                .font(Face.text(.body))
        }
    }
}
