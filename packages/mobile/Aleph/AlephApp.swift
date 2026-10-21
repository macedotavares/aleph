import SwiftUI

@main
struct AlephApp: App {
    @State private var folder = WorkspaceFolder()

    var body: some Scene {
        WindowGroup {
            RootView()
                .environment(folder)
        }
    }
}
