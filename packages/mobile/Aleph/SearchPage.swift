import SwiftUI

/// Search (docs/plans/m5-phone-search.md): a field at the foot of the page,
/// focused as it opens, and the nodes whose text, other names or note hold
/// the words typed, in Cmd+F's order, each drawn as its row with what it
/// found marked, its tags and path under it. A tap opens its page; Back
/// returns here with the words kept.
struct SearchPage: View {
    @Environment(Graph.self) private var graph

    #if DEBUG
    @State private var query = UserDefaults.standard.string(forKey: "AlephSearch") ?? ""
    #else
    @State private var query = ""
    #endif
    @State private var presented = false
    @State private var started = false
    /// The results' column, which sets how much a result's four lines hold.
    @State private var width: CGFloat = 0

    var body: some View {
        let typed = query.trimmingCharacters(in: .whitespaces)
        let found = graph.search.search(query)
        ScrollView {
            LazyVStack(alignment: .leading, spacing: 0) {
                if !graph.search.isReady {
                    line(Self.gettingReady(graph.searchProgress, typed: typed))
                } else if typed.isEmpty {
                    line("Nodes whose text, other names or note hold the words you type appear here.")
                } else if found.results.isEmpty {
                    line("No node holds “\(typed)”. Try fewer words, or the start of a word.")
                } else {
                    ForEach(found.results, id: \.id) { r in
                        if let node = graph.snapshot?.nodes[r.id] {
                            RowView(
                                row: VisibleRow(id: "search:\(r.id)", node: r.id, depth: 0, clone: false, cycle: false),
                                node: node, isOpen: false,
                                search: RowSearch(query: query, near: r.near, crumbs: graph.search.shownCrumbs(of: r.id), width: max(0, width - 40))
                            ) {}
                        }
                    }
                    if found.total > found.results.count {
                        Text("\(found.results.count.formatted()) of \(found.total.formatted()) nodes. Add a word to narrow the list.")
                            .font(Face.text(.footnote))
                            .foregroundStyle(Ink.muted)
                            .padding(.top, 16)
                    }
                }
            }
            .padding(.horizontal, 20)
            .padding(.top, 8)
            .padding(.bottom, 40)
            .outlineType()
        }
        .onGeometryChange(for: CGFloat.self) { $0.size.width } action: { width = $0 }
        .navigationTitle("Search")
        .staleLine()
        .navigationBarTitleDisplayMode(.inline)
        .searchable(text: $query, isPresented: $presented, prompt: "Search nodes…")
        .autocorrectionDisabled()
        .textInputAutocapitalization(.never)
        .scrollDismissesKeyboard(.immediately)
        .onAppear {
            if !started {
                started = true
                presented = true
            }
        }
        #if DEBUG
        .task(id: query) {
            let clock = ContinuousClock()
            var result = SearchFound(results: [], total: 0)
            let took = clock.measure { result = graph.search.search(query) }
            let ms = Double(took.components.seconds) * 1000 + Double(took.components.attoseconds) / 1e15
            log(String(format: "search \"%@\": %d of %d, %.2f ms", query, result.results.count, result.total, ms))
        }
        #endif
    }

    /// While search's words are built after the workspace opens (backlog #1812): how far it has come, and what
    /// was typed meanwhile, whose results appear by themselves once it's done.
    static func gettingReady(_ progress: (done: Int, of: Int)?, typed: String) -> String {
        guard let progress else { return "Search is getting ready…" }
        let count = "Search is getting ready: \(progress.done.formatted()) of \(progress.of.formatted()) nodes."
        return typed.isEmpty ? count : count + " The nodes holding “\(typed)” appear once it’s done."
    }

    private func line(_ text: String) -> some View {
        Text(text)
            .font(Face.text(.body))
            .foregroundStyle(Ink.muted)
    }
}
