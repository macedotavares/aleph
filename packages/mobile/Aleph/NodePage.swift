import SwiftUI

/// A node's page: its title with its tags, its note and fields, its rows as
/// the outline (a search node's results, a formula's list under the rows typed
/// there), and the nodes that link to it.
struct NodePage: View {
    let id: String
    /// The title a day's page takes, in place of the node's.
    var title: String?

    @Environment(Graph.self) private var graph
    @Environment(Navigator.self) private var nav
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var open: Set<String> = []
    /// A search node's results when its last look ended; nil on the first look.
    @State private var seen: Set<String>?
    /// A look is in progress: the page appeared and has not gone. SwiftUI may appear a page twice in a row.
    @State private var looking = false

    var body: some View {
        if let s = graph.snapshot, let node = s.nodes[id] {
            page(node, in: s)
        } else if graph.snapshot != nil {
            ContentUnavailableView("Not in the graph any more", systemImage: "questionmark.circle", description: Text("It was trashed on the Mac, or moved out of reach."))
        }
    }

    private func page(_ node: SnapshotNode, in s: GraphSnapshot) -> some View {
        let rows = Outline.rows(of: id, in: s, open: open)
        let results = node.kind == "search" ? (node.results ?? []) : []
        let fresh = NewResults.fresh(results, seen: seen)
        let backlinks = graph.derived.backlinks[id] ?? []
        let madeHere = graph.derived.madeHere[id] ?? []
        return ScrollView {
            LazyVStack(alignment: .leading, spacing: 0) {
                if title == nil, let cover = node.cover {
                    CoverBand(id: id, path: cover)
                        .padding(.horizontal, -20)
                        .padding(.bottom, 12)
                }
                header(node, in: s)
                    .padding(.bottom, 16)
                if node.layout == "document" {
                    ForEach(Outline.document(of: id, in: s)) { row in
                        if let child = s.nodes[row.node] {
                            DocumentRowView(row: row, node: child)
                        }
                    }
                } else {
                    ForEach(rows) { row in
                        if let values = row.values {
                            // The plain values of a formula's list, under the rows typed there (FX6).
                            FormulaItemsView(row: row, values: values)
                                .transition(reduceMotion ? .opacity : .opacity.combined(with: .move(edge: .top)))
                        } else if let child = s.nodes[row.node] {
                            RowView(row: row, node: child, isOpen: open.contains(row.id), fresh: row.depth == 0 && fresh.contains(row.node)) { toggle(row.id) }
                                .transition(reduceMotion ? .opacity : .opacity.combined(with: .move(edge: .top)))
                        }
                    }
                }
                if let day = graph.derived.dayOf[id] {
                    PendingRows(day: day)
                }
                // A place's notes made there, first of its relations, as on the Mac.
                if !madeHere.isEmpty {
                    Text("Made here")
                        .font(Face.text(.footnote, weight: .semibold))
                        .foregroundStyle(Ink.faint)
                        .padding(.top, 24)
                        .padding(.bottom, 4)
                    ForEach(madeHere, id: \.self) { from in
                        if let node = s.nodes[from] {
                            RowView(row: VisibleRow(id: "made:\(from)", node: from, depth: 0, clone: false, cycle: false), node: node, isOpen: false) {}
                        }
                    }
                }
                if !backlinks.isEmpty {
                    Text("Linked from")
                        .font(Face.text(.footnote, weight: .semibold))
                        .foregroundStyle(Ink.faint)
                        .padding(.top, 24)
                        .padding(.bottom, 4)
                    ForEach(backlinks, id: \.self) { from in
                        if let node = s.nodes[from] {
                            RowView(row: VisibleRow(id: "linked:\(from)", node: from, depth: 0, clone: false, cycle: false), node: node, isOpen: false) {}
                        }
                    }
                }
            }
            .padding(.horizontal, 20)
            .padding(.bottom, 40)
            .outlineType()
        }
        .titleOnceScrolled(title ?? node.title)
        .bottomBar()
        .onAppear {
            openAllForScreenshots(in: s)
            // A look begins as the page shows: the last one's results are read, then these are kept.
            if node.kind == "search", !looking {
                looking = true
                seen = NewResults.read(id)
                NewResults.keep(id, results)
            }
        }
        .onDisappear { looking = false }
        .onChange(of: results) { _, now in NewResults.keep(id, now) }
    }

    private func header(_ node: SnapshotNode, in s: GraphSnapshot) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            if let title {
                Text(title).font(Face.title(.title2)).foregroundStyle(Ink.ink)
            } else {
                RowContent(id: id, node: node, font: Face.title(.title2))
            }
            if let note = node.note, !note.isEmpty {
                Text(note).font(Face.text(.subheadline)).foregroundStyle(Ink.muted)
            }
            if let fields = node.fields, !fields.isEmpty {
                FieldsView(fields: fields).padding(.top, 4)
            }
            if let filter = node.filter, node.kind != "search" {
                FilterLine(filter: filter).padding(.top, 4)
            }
        }
        .padding(.top, 8)
    }

    /// `-AlephOpenAll YES` opens every row three levels down, to check a page by screenshot.
    private func openAllForScreenshots(in s: GraphSnapshot) {
        #if DEBUG
        guard UserDefaults.standard.bool(forKey: "AlephOpenAll"), open.isEmpty else { return }
        for _ in 0..<3 { open.formUnion(Outline.rows(of: id, in: s, open: open).map(\.id)) }
        #endif
    }

    private func toggle(_ key: String) {
        withAnimation(reduceMotion ? .easeInOut(duration: 0.2) : .snappy) {
            if open.contains(key) { open.remove(key) } else { open.insert(key) }
        }
    }
}

/// A day's page title, `Tuesday, 21 October`, from its date.
nonisolated func dayTitle(_ day: String) -> String? {
    let parts = day.split(separator: "-").compactMap { Int($0) }
    guard parts.count == 3,
          let date = Calendar(identifier: .gregorian).date(from: DateComponents(year: parts[0], month: parts[1], day: parts[2]))
    else { return nil }
    return date.formatted(.dateTime.weekday(.wide).day().month(.wide).year())
}

/// The page's title in the bar once the page has scrolled its own title away:
/// the page shows it first, in full, with its tags.
private struct TitleOnceScrolled: ViewModifier {
    let title: String
    @State private var scrolled = false

    func body(content: Content) -> some View {
        content
            .onScrollGeometryChange(for: Bool.self) { geo in
                geo.contentOffset.y + geo.contentInsets.top > 44
            } action: { _, now in
                scrolled = now
            }
            .navigationTitle(scrolled ? title : "")
            .navigationBarTitleDisplayMode(.inline)
    }
}

/// A page's type, a Dynamic Type step above the system's: body 19 pt at the
/// default size, the notes, chips and fields with it. The accessibility sizes
/// stay as they are.
private struct OutlineType: ViewModifier {
    @Environment(\.dynamicTypeSize) private var size

    func body(content: Content) -> some View {
        let sizes = DynamicTypeSize.allCases
        let next = size.isAccessibilitySize ? size : sizes.firstIndex(of: size).map { sizes[$0 + 1] } ?? size
        content.dynamicTypeSize(next)
    }
}

extension View {
    func titleOnceScrolled(_ title: String) -> some View {
        modifier(TitleOnceScrolled(title: title))
    }

    func outlineType() -> some View {
        modifier(OutlineType())
    }
}
