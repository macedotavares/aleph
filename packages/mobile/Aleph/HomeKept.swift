import SwiftUI

/// What the first screen keeps on the phone (backlog #1887): the day the Calendar tile last
/// showed, for each workspace, and whether the fold under the tiles is open. Both are the
/// phone's own state, in its defaults, and stay after the app is quit.
struct HomeKept {
    var defaults: UserDefaults = .standard

    static let foldKey = "homeFoldOpen"

    private func dayKey(_ workspace: String) -> String { "calendarLastDay:\(workspace)" }

    /// The day the Calendar tile opens on, or nil the first time (then today).
    func day(in workspace: String) -> String? {
        defaults.string(forKey: dayKey(workspace))
    }

    func keep(day: String, in workspace: String) {
        defaults.set(day, forKey: dayKey(workspace))
    }

    var foldOpen: Bool {
        get { defaults.bool(forKey: Self.foldKey) }
        nonmutating set { defaults.set(newValue, forKey: Self.foldKey) }
    }
}

/// The Properties the Mac keeps under its anchor: each field's definition, by its name. The
/// snapshot's `fields` names each by its definition's node, and a name no node backs (a key
/// the formats hold only for a field's use) has no page, so it is left out.
enum PropertyList {
    static func entries(in s: GraphSnapshot) -> [(id: String, name: String)] {
        s.fields.compactMap { id, field in s.nodes[id] == nil ? nil : (id, field.name) }
            .sorted {
                let order = $0.1.localizedCaseInsensitiveCompare($1.1)
                return order == .orderedSame ? $0.0 < $1.0 : order == .orderedAscending
            }
    }
}

/// The page Properties opens: one row for each, opening the definition's page.
struct PropertiesPage: View {
    @Environment(Graph.self) private var graph

    var body: some View {
        if let s = graph.snapshot {
            let entries = PropertyList.entries(in: s)
            List {
                if entries.isEmpty {
                    Text("No properties yet").foregroundStyle(Ink.faint)
                }
                ForEach(entries, id: \.id) { entry in
                    NavigationLink(value: Route.node(entry.id)) { Text(entry.name).lineLimit(1) }
                }
            }
            .navigationTitle("Properties")
            .navigationBarTitleDisplayMode(.inline)
            .bottomBar()
        }
    }
}

/// Calendar and Notebook, side by side, each a button with its icon and name. At the largest
/// text sizes they stack, so a name never wraps.
struct HomeTiles: View {
    let tiles: [(title: LocalizedStringKey, icon: String, route: Route)]
    @Environment(Navigator.self) private var nav
    @Environment(\.dynamicTypeSize) private var size

    var body: some View {
        let layout = size.isAccessibilitySize ? AnyLayout(VStackLayout(spacing: 12)) : AnyLayout(HStackLayout(spacing: 12))
        layout {
            ForEach(Array(tiles.enumerated()), id: \.offset) { _, tile in
                Button { nav.path.append(tile.route) } label: {
                    VStack(alignment: .leading, spacing: 10) {
                        Image(systemName: tile.icon).font(.title2).foregroundStyle(Ink.accent)
                            .frame(height: 32, alignment: .leading)
                        Text(tile.title).font(.headline).foregroundStyle(Ink.ink)
                    }
                    .frame(maxWidth: .infinity, minHeight: 84, alignment: .topLeading)
                    .padding(14)
                    .background(Color(.secondarySystemGroupedBackground), in: RoundedRectangle(cornerRadius: 14, style: .continuous))
                }
                .buttonStyle(.plain)
            }
        }
        .listRowInsets(EdgeInsets())
        .listRowBackground(Color.clear)
    }
}
