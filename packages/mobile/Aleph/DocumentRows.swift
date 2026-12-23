import SwiftUI

/// A row of a node read as a document (docs/plans/document-view.md, part 5): no bullet and no indent,
/// a heading for a row with rows, its size falling with its depth, a paragraph for one without,
/// a task keeping its box. A tap opens the row's node.
struct DocumentRowView: View {
    let row: DocumentRow
    let node: SnapshotNode

    @Environment(Navigator.self) private var nav
    @Environment(Graph.self) private var graph
    /// The first line's height, which a task's box centres on.
    @ScaledMetric(relativeTo: .body) private var line: CGFloat = 22
    @ScaledMetric(relativeTo: .body) private var gap: CGFloat = 6

    /// The type of a heading by its depth: the titles' serif for the first two, then Geist semibold.
    static func headingFont(_ depth: Int) -> Font {
        switch depth {
        case 1: Face.title(.title3)
        case 2: Face.title(.headline)
        case 3: Face.text(.headline, weight: .semibold)
        default: Face.text(.body, weight: .semibold)
        }
    }

    /// The view of the search this row is a result of, when it is one.
    private var resultView: SnapshotView? {
        row.resultOf.flatMap { graph.snapshot?.nodes[$0]?.view }
    }

    private var resultPath: [String]? {
        resultView?.paths == true ? graph.search.crumbs(of: row.node) : nil
    }

    private var resultDetails: String? {
        guard let view = resultView, let s = graph.snapshot else { return nil }
        return SavedSearchView.details(of: node, fields: SavedSearchView.shownFields(view), in: s)
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 3) {
            // A result's path above it, when its search shows paths, as on an outline's result (backlog #1792).
            if let crumbs = resultPath {
                ResultPathLine(crumbs: crumbs)
            }
            HStack(alignment: .top, spacing: 8) {
                if let task = node.task {
                    // Its state is the row's value.
                    TaskBox(done: task == "done").frame(height: line).accessibilityHidden(true)
                }
                VStack(alignment: .leading, spacing: 3) {
                    if let depth = row.heading {
                        speaking(RowContent(id: row.node, node: node, font: Self.headingFont(depth), reference: depth <= 2 ? .title : .geist, spoken: spoken(details: nil)))
                    } else {
                        speaking(RowContent(id: row.node, node: node, details: resultDetails, spoken: spoken(details: resultDetails)))
                    }
                    // Its pictures under its text, as on an outline's row (backlog #1771).
                    RowPictures(node: node)
                }
                Spacer(minLength: 0)
            }
            // A web link's card, where the Mac shows one (backlog #1772).
            LinkCardsView(node: node)
            if let note = node.note, !note.isEmpty {
                Text(note)
                    .font(Face.text(.footnote))
                    .foregroundStyle(Ink.muted)
                    .lineSpacing(2)
                    // Said in the row's label.
                    .accessibilityHidden(true)
            }
        }
        .padding(.top, row.heading == nil ? gap : gap + 14)
        .padding(.bottom, gap)
        .contentShape(Rectangle())
        .onTapGesture { nav.open(row.node) }
    }

    /// What VoiceOver says for the row (`Spoken`): its text, tags, task count, the values its search shows and its note.
    private func spoken(details: String?) -> String {
        Spoken.label(
            text: Spoken.text(of: node, isTag: graph.derived.tagOf[row.node] != nil, calendarName: graph.derived.calendar[row.node]?.name),
            tags: node.tags, count: graph.derived.taskCounts[row.node], details: details, note: node.note
        )
    }

    /// The row as one element for VoiceOver, on its text: a heading for a row with rows, its task's state
    /// as its value, and a double tap that opens its page, as a tap does (backlog #1805).
    private func speaking(_ content: some View) -> some View {
        content
            .accessibilityValue(Spoken.value(task: node.task, open: nil))
            .accessibilityAddTraits(row.heading == nil ? .isButton : [.isHeader, .isButton])
            .accessibilityAction { nav.open(row.node) }
    }
}
