import SwiftUI

// A row's text as the phone draws it: the snapshot's runs, with their
// emphasis, links and code, and the row's tags after it.

nonisolated enum RowText {
    private static let scheme = "aleph-node"

    /// The link a run to a node carries; the root view opens its node.
    static func url(of id: String) -> URL {
        URL(string: "\(scheme):\(id)")!
    }

    static func node(of url: URL) -> String? {
        url.scheme == scheme ? String(url.absoluteString.dropFirst(scheme.count + 1)) : nil
    }

    /// The node's text, its runs when it has markup, struck through when it is
    /// a done task. A tag's own row shows its name as the desktop does, `_` as a space.
    static func text(of node: SnapshotNode, tags: [String: Tag], isTag: Bool = false, showTags: Bool = true) -> AttributedString {
        var out = AttributedString()
        if isTag {
            out = AttributedString(node.title.replacingOccurrences(of: "_", with: " "))
        } else if let runs = node.runs {
            for run in runs { out += attributed(run) }
        } else {
            out = AttributedString(node.title)
        }
        if node.task == "done" {
            out.strikethroughStyle = Text.LineStyle(pattern: .solid, color: Ink.faint)
            out.foregroundColor = Ink.muted
        }
        if showTags, let names = node.tags, !names.isEmpty {
            out += tagChips(names, tags: tags)
        }
        return out
    }

    /// The tags as chips: the name in its colour on its ground, after the text.
    static func tagChips(_ names: [String], tags: [String: Tag]) -> AttributedString {
        var out = AttributedString()
        for name in names {
            out += AttributedString("  ")
            let paint = TagColors.paint(tags[name]?.color)
            let shown = name.replacingOccurrences(of: "_", with: "\u{00A0}").replacingOccurrences(of: " ", with: "\u{00A0}")
            var chip = AttributedString("\u{2009}#\(shown)\u{2009}")
            chip.foregroundColor = paint.text
            chip.backgroundColor = paint.ground
            chip.font = .footnote.weight(.medium)
            out += chip
        }
        return out
    }

    static func attributed(_ run: SnapshotRun) -> AttributedString {
        var a: AttributedString
        switch run.kind {
        case .text:
            a = AttributedString(run.s)
        case .code:
            a = AttributedString(run.s)
            // The desktop's 0.92 em.
            a.font = .system(.callout, design: .monospaced)
            a.backgroundColor = Ink.codeGround
        case .link(let id):
            a = AttributedString(run.s)
            a.link = url(of: id)
            a.underlineStyle = Text.LineStyle(pattern: .solid, color: Ink.accentEdge)
        case .web(let href):
            a = AttributedString(run.s + "\u{00A0}↗")
            a.link = URL(string: href)
            a.underlineStyle = Text.LineStyle(pattern: .solid, color: Ink.accentEdge)
        case .file:
            a = AttributedString(run.s)
            a.foregroundColor = Ink.muted
        }
        var intent: InlinePresentationIntent = []
        for em in run.em ?? [] {
            switch em {
            case "bold": intent.insert(.stronglyEmphasized)
            case "italic": intent.insert(.emphasized)
            case "strike": intent.insert(.strikethrough)
            case "underline": a.underlineStyle = .single
            case "highlight": a.backgroundColor = Ink.highlight
            default: break
            }
        }
        if !intent.isEmpty { a.inlinePresentationIntent = intent }
        return a
    }

    /// Whether the row's whole text is one link to a node: the desktop's sole-link row, a diamond.
    static func isSoleLink(_ node: SnapshotNode) -> Bool {
        guard let runs = node.runs, runs.count == 1, case .link = runs[0].kind else { return false }
        return true
    }
}
