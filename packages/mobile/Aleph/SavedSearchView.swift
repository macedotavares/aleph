import SwiftUI

/// A saved search's view as the Mac shows its results (backlog #1778,
/// docs/plans/views.md): each result's path above it when the search shows
/// paths, the values of the fields the view shows at the end of each result's
/// line (`RowDetails` on the Mac), and the view chip under the search, which
/// names the view in the Mac's words (`ViewChip`). The Mac has already sorted,
/// grouped and filtered the results, so the phone draws only what the view adds.
enum SavedSearchView {
    /// The fields each result shows, in order: the view's own list, or the
    /// sort's field when it sorts by one and names none (`shownFieldIds`).
    static func shownFields(_ view: SnapshotView?) -> [String] {
        if let show = view?.show { return show }
        if let sort = view?.sort, sort.by == "field", let field = sort.field { return [field] }
        return []
    }

    /// The view chip's words, `Created ↓ · Paths · Shows Stage`, and the
    /// sentences its tooltip holds on the Mac, which VoiceOver reads.
    struct Chip: Equatable {
        let words: String
        let said: String
    }

    /// What the chip under a search node says, in the Mac's order: its layout,
    /// its sort, its group, done tasks hidden, paths, and the fields it shows.
    /// Nil on any other node, and when the view names nothing.
    static func chip(of node: SnapshotNode, in s: GraphSnapshot) -> Chip? {
        guard node.kind == "search" else { return nil }
        let view = node.view
        var parts: [String] = []
        var said: [String] = []
        if node.layout == "document" {
            parts.append("Document")
            said.append("The rows read as a document: headings and paragraphs.")
        }
        if let sort = view?.sort, let words = sortWords(sort, in: s) {
            parts.append(words.part)
            said.append(words.sentence)
        }
        if let group = view?.group {
            let name = fieldName(group, in: s)
            parts.append("By \(name)")
            said.append("Grouped by \(name).")
        }
        if view?.hideDone == true {
            parts.append("Done hidden")
            said.append("Done tasks are hidden.")
        }
        if view?.paths == true {
            parts.append("Paths")
            said.append("Each result shows its path above it.")
        }
        if let show = view?.show, !show.isEmpty {
            let names = show.map { fieldName($0, in: s) }
            parts.append("Shows \(names.joined(separator: ", "))")
            said.append("Each node shows \(listed(names)) at the end of its line.")
        }
        guard !parts.isEmpty else { return nil }
        return Chip(words: parts.joined(separator: " · "), said: said.joined(separator: " "))
    }

    /// The sort's part of the chip, `Created ↓`, and its sentence; nil for a key this phone doesn't know.
    private static func sortWords(_ sort: SnapshotView.Sort, in s: GraphSnapshot) -> (part: String, sentence: String)? {
        let desc = sort.desc == true
        let arrow = desc ? "↓" : "↑"
        switch sort.by {
        case "text":
            return ("Text \(arrow)", desc ? "Sorted by text, Z to A." : "Sorted by text, A to Z.")
        case "created":
            return ("Created \(arrow)", desc ? "Sorted by date created, newest first." : "Sorted by date created, oldest first.")
        case "edited":
            return ("Edited \(arrow)", desc ? "Sorted by date edited, newest first." : "Sorted by date edited, oldest first.")
        case "field":
            let name = fieldName(sort.field, in: s)
            return ("\(name) \(arrow)", desc ? "Sorted by \(name), high to low." : "Sorted by \(name), low to high.")
        default:
            return nil
        }
    }

    /// A field as the chip names it: its name, or "a property" while it has none, as the Mac's.
    private static func fieldName(_ id: String?, in s: GraphSnapshot) -> String {
        let name = id.flatMap { s.fields[$0]?.name }?.trimmingCharacters(in: .whitespaces) ?? ""
        return name.isEmpty ? "a property" : name
    }

    /// Names in a sentence: `Stage`, `Stage and Due`, `Stage, Due and Owner`.
    private static func listed(_ names: [String]) -> String {
        guard names.count > 1, let last = names.last else { return names.joined() }
        return "\(names.dropLast().joined(separator: ", ")) and \(last)"
    }

    /// A result's values in the fields its search shows, as the Mac's `RowDetails`
    /// reads them: a field's values joined by commas, the fields by middle dots,
    /// a field it holds no value in left out. Nil when it holds none.
    static func details(of node: SnapshotNode, fields: [String], in s: GraphSnapshot) -> String? {
        let parts = fields.compactMap { field -> String? in
            guard s.fields[field] != nil else { return nil }
            let values = (node.fields ?? []).filter { $0.field == field }.flatMap(\.values)
                .map { text(of: $0, field: field, in: s) }
                .filter { !$0.isEmpty }
            return values.isEmpty ? nil : values.joined(separator: ", ")
        }
        return parts.isEmpty ? nil : parts.joined(separator: " · ")
    }

    /// A value as the line shows it: a node as the phone's field table draws it
    /// (`FieldsView.shown`: a Date value by its field's Show setting, a formula
    /// by its result, any other node by its text), a Date field's text by its
    /// label, and any other text as it is.
    static func text(of value: String, field: String, in s: GraphSnapshot) -> String {
        if s.nodes[value] != nil {
            switch FieldsView.shown(value, field: field, in: s) {
            case .result(let t), .error(let t), .node(let t), .text(let t): return t.trimmingCharacters(in: .whitespaces)
            }
        }
        if s.fields[field]?.type == "date", let label = DateLabel.text(value, show: .init(s.fields[field]?.dateShow)) {
            return label
        }
        // A yes/no value in words, as its box reads to VoiceOver (#1782). The Mac
        // shows the stored "true" or "false" here today, which #1793 changes.
        if s.fields[field]?.type == "boolean" {
            return value.trimmingCharacters(in: .whitespaces) == "true" ? "Yes" : "No"
        }
        return value.trimmingCharacters(in: .whitespaces)
    }

    /// The path's line at each length, longest first: whole, then "… › " and
    /// the last crumbs, one fewer each time, never fewer than the last two, as
    /// the phone's search cuts a path (`SearchIndex.pathLine`).
    static func pathLines(_ crumbs: [String]) -> [String] {
        var out = [crumbs.joined(separator: " › ")]
        if crumbs.count > 2 {
            for kept in stride(from: crumbs.count - 1, through: 2, by: -1) {
                out.append("… › " + crumbs.suffix(kept).joined(separator: " › "))
            }
        }
        return out
    }
}

/// Group headings in a grouped search's results, as the Mac's `GroupHead` and
/// `groupOf` (`views.ts`) draw them (backlog #1792). The Mac has already ordered
/// the results by the group's field, so a heading falls before a result whose
/// first value of that field differs from the result before it, in the same list.
enum GroupHeads {
    /// A group: the first value of the field. `key` is the node's id for a node
    /// value, `text:` and its text for any other value, and empty for a result with none.
    struct Heading: Equatable, Sendable {
        let key: String
        let label: String
        /// The node a node value is, which the heading opens; nil for a plain value or none.
        let node: String?
    }

    /// The heading a result's first value in `field` makes. A result with no value
    /// reads "No Stage", or "No value" for a field with no name, as the Mac's.
    static func heading(of node: SnapshotNode, field: String, in s: GraphSnapshot) -> Heading {
        let first = (node.fields ?? []).first { $0.field == field && !$0.values.isEmpty }?.values.first
        guard let value = first else {
            let name = s.fields[field]?.name.trimmingCharacters(in: .whitespaces) ?? ""
            return Heading(key: "", label: "No \(name.isEmpty ? "value" : name)", node: nil)
        }
        let label = SavedSearchView.text(of: value, field: field, in: s)
        // A date's node reads as its text, as a value block of the row's own does on the Mac.
        if let target = s.nodes[value], target.date == nil {
            return Heading(key: value, label: label, node: value)
        }
        return Heading(key: "text:\(label)", label: label, node: nil)
    }

    /// One result as the page lists it: its row's id, its node, the list it
    /// stands in (its row's parent key) and the search it is a result of.
    struct Entry: Equatable, Sendable {
        let id: String
        let node: String
        let parent: String
        let resultOf: String?
    }

    /// The heading before each row that starts a group, by the row's id: the
    /// first result of each list, and each result whose group differs from the one before it.
    static func headings(of entries: [Entry], in s: GraphSnapshot) -> [String: Heading] {
        var out: [String: Heading] = [:]
        var last: [String: String] = [:]
        for e in entries {
            guard let search = e.resultOf, let field = s.nodes[search]?.view?.group, let node = s.nodes[e.node] else { continue }
            let h = heading(of: node, field: field, in: s)
            if last[e.parent] != h.key { out[e.id] = h }
            last[e.parent] = h.key
        }
        return out
    }
}

/// A group's heading: a node value as a row's caption, muted and semibold, a plain
/// value or none as a label, as the Mac's `view-group-head` and `view-group-label`.
/// In a document it reads as a section heading.
struct GroupHeadView: View {
    let heading: GroupHeads.Heading
    var inDocument = false

    @Environment(Navigator.self) private var nav

    var body: some View {
        Text(heading.label)
            .font(inDocument ? DocumentRowView.headingFont(1) : Face.text(.footnote, weight: .semibold))
            .foregroundStyle(inDocument ? Ink.ink : Ink.muted)
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(.top, inDocument ? 22 : 16)
            .padding(.bottom, inDocument ? 2 : 0)
            .padding(.leading, inDocument ? 0 : 28)
            .contentShape(Rectangle())
            .onTapGesture { if let node = heading.node { nav.open(node) } }
            .accessibilityAddTraits(.isHeader)
    }
}

/// A search result's path above it, when its search shows paths: the crumbs in
/// the footnote face, faint, on one line, as the phone's search draws a path. A
/// path too long for the line keeps its last crumbs whole.
struct ResultPathLine: View {
    let crumbs: [String]

    var body: some View {
        let lines = SavedSearchView.pathLines(crumbs)
        ViewThatFits(in: .horizontal) {
            ForEach(lines, id: \.self) { Text($0).lineLimit(1) }
            Text(lines.last ?? "").lineLimit(1).truncationMode(.head)
        }
        .font(Face.text(.footnote))
        .foregroundStyle(Ink.faint)
        .accessibilityLabel(crumbs.joined(separator: ", "))
    }
}

/// A search's view chip, under its open row and its page's title: the Mac's
/// words in the footnote line the phone gives a list's filter (`FilterLine`).
struct ViewChipLine: View {
    let chip: SavedSearchView.Chip

    var body: some View {
        Text(chip.words)
            .font(Face.text(.footnote))
            .foregroundStyle(Ink.muted)
            .accessibilityLabel(chip.said)
    }
}
