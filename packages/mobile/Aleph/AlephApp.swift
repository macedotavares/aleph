import SwiftUI
import UIKit

@main
struct AlephApp: App {
    @State private var folder = WorkspaceFolder()

    init() {
        // The desktop's faces (2026-11-14): registered before the first view,
        // the navigation bars' titles in Geist with them.
        Face.register()
        let bar = UINavigationBar.appearance()
        bar.largeTitleTextAttributes = [.font: Face.uiText(.largeTitle, weight: .bold)]
        bar.titleTextAttributes = [.font: Face.uiText(.headline, weight: .semibold)]
    }

    var body: some Scene {
        WindowGroup {
            RootView()
                .environment(folder)
                // Text with no face of its own takes Geist.
                .font(Face.text(.body))
        }
    }
}
