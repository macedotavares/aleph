import SwiftUI
import UniformTypeIdentifiers

/// Where the app is: the list at the root, then the pages pushed over it.
enum Route: Hashable {
    case today
    /// The Calendar tile: a day's page, on the day last shown there.
    case calendar
    case properties
    case node(String)
    case diagnostics
    case search
    #if DEBUG
    /// `-AlephDay 2026-11-18`: a day's page, to check it by screenshot.
    case day(String)
    #endif
}

@Observable
final class Navigator {
    /// The app opens on Today, pushed over the list.
    var path: [Route] = [.today]
    var choosingFolder = false
    var capturing = false

    init() {
        #if DEBUG
        // `-AlephRoute <id>` opens on a node's page, and `-AlephChooseFolder YES`
        // with the folder's picker up, to check them by screenshot.
        // `-AlephRoute root` opens on the list itself, its footer in view.
        // `-AlephRoute calendar` and `properties` open those two pages.
        if let id = UserDefaults.standard.string(forKey: "AlephRoute") {
            path = switch id { case "root": []; case "calendar": [.calendar]; case "properties": [.properties]; default: [.node(id)] }
        }
        if let day = UserDefaults.standard.string(forKey: "AlephDay") { path = [.day(day)] }
        if UserDefaults.standard.bool(forKey: "AlephChooseFolder") { path = []; choosingFolder = true }
        // `-AlephSearch <words>` opens on Search with those words, to check it by screenshot.
        if UserDefaults.standard.string(forKey: "AlephSearch") != nil { path = [.today, .search] }
        // `-AlephCapture YES` opens the capture sheet.
        if UserDefaults.standard.bool(forKey: "AlephCapture") { capturing = true }
        #endif
    }

    /// A node's page over the stack; on that page already, nothing: a chip of the page's own tag opens no second copy of it.
    func open(_ id: String) {
        if path.last == .node(id) { return }
        path.append(.node(id))
    }

    /// Search: back to the Search page already in the stack, its words kept, or a new one.
    func search() {
        if let i = path.lastIndex(of: .search) {
            path.removeSubrange((i + 1)...)
        } else {
            path.append(.search)
        }
    }
}

/// The app: the folder, the graph's states, and the navigation stack.
struct RootView: View {
    /// Past the limit the desktop stops writing what the phone reads (EA15b part 13).
    static func grownPast(_ stopped: SnapshotStopped) -> String {
        "The workspace has grown past \(stopped.limit.formatted()) nodes, the most the phone reads until a later version of Aleph."
    }

    @Environment(WorkspaceFolder.self) private var folder
    @Environment(\.scenePhase) private var phase
    @State private var graph = Graph()
    @State private var nav = Navigator()

    var body: some View {
        @Bindable var nav = nav
        content
            .environment(graph)
            .environment(nav)
            .environment(\.openURL, OpenURLAction { url in
                if let id = RowText.node(of: url) {
                    nav.open(id)
                    return .handled
                }
                return .systemAction
            })
            .fileImporter(isPresented: $nav.choosingFolder, allowedContentTypes: [.folder]) { result in
                switch result {
                case .success(let url): folder.choose(url)
                case .failure(let error): log("picker failed: \(error.localizedDescription)")
                }
            }
            .task(id: folder.url) {
                if let url = folder.url { await graph.open(url) }
            }
            .onChange(of: phase) {
                if phase == .active { graph.foreground() }
            }
            #if ALEPH_PROBE
            .task { await PageOpenProbe.run(graph: graph, nav: nav) }
            #endif
    }

    @ViewBuilder private var content: some View {
        @Bindable var nav = nav
        if folder.url == nil {
            ContentUnavailableView {
                Label("No workspace", systemImage: "folder")
            } description: {
                Text(folder.failure ?? "Choose the workspace folder in iCloud Drive.")
            } actions: {
                Button("Choose Folder") { nav.choosingFolder = true }
                    .buttonStyle(.borderedProminent)
            }
        } else if graph.snapshot == nil, let stopped = graph.stopped {
            ContentUnavailableView {
                Label("Workspace too large for the phone", systemImage: "iphone.slash")
            } description: {
                Text(Self.grownPast(stopped))
            } actions: {
                Button("Choose Folder") { nav.choosingFolder = true }
            }
        } else if graph.snapshot == nil {
            switch graph.state {
            case .failed(let error):
                // Plain words; the detail is in the log (backlog #1808).
                ContentUnavailableView {
                    Label(ReadWords.title(error), systemImage: ReadWords.canTryAgain(error) ? "exclamationmark.triangle" : "arrow.down.app")
                } description: {
                    Text(ReadWords.sentence(error))
                } actions: {
                    if ReadWords.canTryAgain(error) {
                        Button("Try Again") { Task { await graph.refresh(force: true) } }
                    }
                    Button("Choose Folder") { nav.choosingFolder = true }
                }
            case .reading(let state):
                OpeningView(name: folder.url?.lastPathComponent ?? "your workspace", state: state, percent: graph.downloadPercent)
            default:
                OpeningView(name: folder.url?.lastPathComponent ?? "your workspace", state: nil, percent: nil)
            }
        } else {
            NavigationStack(path: $nav.path) {
                SidebarView()
                    .navigationDestination(for: Route.self) { route in
                        switch route {
                        case .today: DayPage()
                        case .calendar: CalendarTilePage()
                        case .properties: PropertiesPage()
                        case .node(let id):
                            // A day opened from the Calendar is a day's page, with its controls.
                            if let day = graph.derived.dayOf[id] { DayPage(start: day) } else { NodePage(id: id) }
                        case .diagnostics: DiagnosticsView()
                        case .search: SearchPage()
                        #if DEBUG
                        case .day(let day): DayPage(start: day)
                        #endif
                        }
                    }
            }
            // Its own level: two presentations on one view can keep one from showing.
            .sheet(isPresented: $nav.capturing) {
                CaptureSheet()
                    .environment(graph)
                    .presentationDetents([.medium, .large])
            }
        }
    }
}

/// The list at the root, the desktop's sidebar: the Calendar and Notebook tiles, the pins,
/// then Library, Tags and Properties folded away until opened (backlog #1887). Today is the
/// Calendar page's own button.
struct SidebarView: View {
    @Environment(Graph.self) private var graph
    @Environment(WorkspaceFolder.self) private var folder
    @Environment(Navigator.self) private var nav
    @State private var foldOpen = HomeKept().foldOpen

    private var foldBinding: Binding<Bool> {
        Binding(get: { foldOpen }, set: { foldOpen = $0; HomeKept().foldOpen = $0 })
    }

    var body: some View {
        if let s = graph.snapshot {
            List {
                Section {
                    HomeTiles(tiles: [
                        ("Calendar", "calendar", .calendar),
                        ("Notebook", "book.closed", .node(s.roots.home)),
                    ])
                }
                if !s.roots.pinned.isEmpty {
                    Section("Pinned") {
                        ForEach(s.roots.pinned, id: \.self) { id in
                            if let node = s.nodes[id] {
                                NavigationLink(value: Route.node(id)) {
                                    Text(RowText.titled(graph.derived.calendar[id]?.name ?? node.title, icon: node.icon)).lineLimit(1)
                                }
                            }
                        }
                    }
                }
                Section {
                    DisclosureGroup("More", isExpanded: foldBinding) {
                        NavigationLink(value: Route.node(s.roots.library)) { Label { Text("Library") } icon: { Image(systemName: "books.vertical").foregroundStyle(Ink.accent) } }
                        NavigationLink(value: Route.node(s.roots.tags)) { Label { Text("Tags") } icon: { Image(systemName: "tag").foregroundStyle(Ink.accent) } }
                        NavigationLink(value: Route.properties) { Label { Text("Properties") } icon: { Image(systemName: "list.bullet.rectangle").foregroundStyle(Ink.accent) } }
                    }
                }
                Section {
                    NavigationLink(value: Route.diagnostics) { Label { Text("Diagnostics") } icon: { Image(systemName: "stethoscope").foregroundStyle(Ink.accent) } }
                } footer: {
                    footer(s)
                }
            }
            .navigationTitle(folder.url?.lastPathComponent ?? "Aleph")
            .background(SerifBarTitle())
            .toolbar {
                ToolbarItem(placement: .topBarTrailing) {
                    Button("Workspace Folder", systemImage: "folder") { nav.choosingFolder = true }
                }
            }
            .refreshable { await graph.refresh(force: true) }
            .bottomBar()
        }
    }

    /// When the Mac wrote what the list shows. Why it may be out of date is the quiet line under every page.
    private func footer(_ s: GraphSnapshot) -> some View {
        VStack(alignment: .leading, spacing: 4) {
            Text("As of \(s.written.formatted(date: .abbreviated, time: .shortened))")
            if let stopped = graph.stopped {
                Text("\(RootView.grownPast(stopped)) It shows the workspace as it was then. Captures still reach the Mac.")
            }
            Text(Self.versionLine).textSelection(.enabled)
        }
    }

    /// Aleph's version, as the desktop shows it (2026-11-14): 0.phase.stage,
    /// then this build's count of commits and its commit, which the build's
    /// Version phase writes into the bundle from the repo's root package.json.
    static var versionLine: String {
        let info = Bundle.main.infoDictionary ?? [:]
        let version = info["CFBundleShortVersionString"] as? String ?? "?"
        let build = info["CFBundleVersion"] as? String ?? "?"
        guard let commit = info["AlephCommit"] as? String else { return "Aleph \(version) (\(build))" }
        return "Aleph \(version) (\(build) · \(commit))"
    }
}

/// The bottom bar of every screen: Search at its leading end, Capture at its
/// trailing end. A capture lands under today whatever the screen. Above it, the
/// quiet line while the workspace shown may be out of date.
private struct BottomBar: ViewModifier {
    @Environment(Navigator.self) private var nav

    func body(content: Content) -> some View {
        content.staleLine().toolbar {
            ToolbarItem(placement: .bottomBar) {
                Button("Search", systemImage: "magnifyingglass") { nav.search() }
            }
            ToolbarSpacer(.flexible, placement: .bottomBar)
            ToolbarItem(placement: .bottomBar) {
                Button("Capture", systemImage: "square.and.pencil") { nav.capturing = true }
            }
        }
    }
}

extension View {
    func bottomBar() -> some View {
        modifier(BottomBar())
    }
}

/// The workspace's name stays in the titles' serif when it shrinks into the bar on scrolling
/// (backlog #1881): the small style is the app-wide Geist, so the first screen gives its own
/// navigation item an appearance with the serif. A node's page, Search and Capture keep Geist.
struct SerifBarTitle: UIViewControllerRepresentable {
    func makeUIViewController(context: Context) -> Carrier { Carrier() }
    func updateUIViewController(_ controller: Carrier, context: Context) {}

    final class Carrier: UIViewController {
        override func didMove(toParent parent: UIViewController?) {
            super.didMove(toParent: parent)
            apply()
        }

        override func viewWillAppear(_ animated: Bool) {
            super.viewWillAppear(animated)
            apply()
        }

        override func traitCollectionDidChange(_ previous: UITraitCollection?) {
            super.traitCollectionDidChange(previous)
            apply()
        }

        private func apply() {
            guard let item = parent?.navigationItem else { return }
            let large = UINavigationBarAppearance()
            large.configureWithTransparentBackground()
            let small = UINavigationBarAppearance()
            small.configureWithDefaultBackground()
            for appearance in [large, small] {
                appearance.largeTitleTextAttributes = [.font: Face.uiTitle(.largeTitle)]
                appearance.titleTextAttributes = [.font: Face.uiTitle(.headline)]
            }
            item.standardAppearance = small
            item.scrollEdgeAppearance = large
        }
    }
}

/// What the Calendar tile opens: a day's page on the day last shown there, or today the first
/// time, keeping each day it shows for this workspace.
struct CalendarTilePage: View {
    @Environment(WorkspaceFolder.self) private var folder

    var body: some View {
        let workspace = folder.url?.path ?? ""
        DayPage(start: HomeKept().day(in: workspace), keepsIn: workspace)
    }
}
