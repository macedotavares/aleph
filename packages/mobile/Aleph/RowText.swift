import SwiftUI

// A row's text as the phone draws it: the snapshot's runs, with their
// emphasis, links and code, each web link with its site's icon before it,
// and the row's tags after it.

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
    /// A web link has its site's icon before it, from `icons`, or a globe
    /// (docs/plans/web-link-pill.md).
    static func text(of node: SnapshotNode, tags: [String: Tag], icons: [String: UIImage] = [:], isTag: Bool = false, showTags: Bool = true) -> Text {
        pieces(of: node, tags: tags, isTag: isTag, showTags: showTags).reduce(Text("")) { out, piece in
            switch piece {
            case .text(let a): out + Text(a)
            case .icon(let href): out + icon(for: href, icons: icons)
            }
        }
    }

    /// What a row's text is drawn from, in order: its text, and a mark
    /// before each web link.
    enum Piece: Equatable {
        case text(AttributedString)
        case icon(href: String)
    }

    static func pieces(of node: SnapshotNode, tags: [String: Tag], isTag: Bool = false, showTags: Bool = true) -> [Piece] {
        let done = node.task == "done"
        func styled(_ run: AttributedString) -> Piece {
            var a = run
            if done {
                a.strikethroughStyle = Text.LineStyle(pattern: .solid, color: Ink.faint)
                a.foregroundColor = Ink.muted
            }
            return .text(a)
        }
        var out: [Piece] = []
        if isTag {
            out.append(styled(AttributedString(node.title.replacingOccurrences(of: "_", with: " "))))
        } else if let runs = node.runs {
            for run in runs {
                if case .web(let href) = run.kind { out.append(.icon(href: href)) }
                out.append(styled(attributed(run)))
            }
        } else {
            out.append(styled(AttributedString(node.title)))
        }
        if showTags, let names = node.tags, !names.isEmpty {
            out.append(.text(tagChips(names, tags: tags)))
        }
        return out
    }

    /// The row's text alone, its marks left out.
    static func string(of node: SnapshotNode, tags: [String: Tag], isTag: Bool = false, showTags: Bool = true) -> AttributedString {
        pieces(of: node, tags: tags, isTag: isTag, showTags: showTags).reduce(into: AttributedString()) { out, piece in
            if case .text(let a) = piece { out += a }
        }
    }

    /// The site a web link's address names, its host with `www.` off: the
    /// snapshot's `siteIcons` key, as the desktop's `previewSiteOf`.
    static func site(of href: String) -> String? {
        guard let url = URL(string: href), let scheme = url.scheme?.lowercased(), scheme == "https" || scheme == "http",
              let host = url.host?.lowercased() else { return nil }
        return host.hasPrefix("www.") ? String(host.dropFirst(4)) : host
    }

    /// A web link's mark before its text: its site's icon, its centre on the
    /// capitals' as the desktop's, or a globe in the link's ink a step lighter.
    static func icon(for href: String, icons: [String: UIImage]) -> Text {
        let gap = Text("\u{2009}")
        if let site = site(of: href), let image = icons[site] {
            return Text(Image(uiImage: image)).baselineOffset(-2) + gap
        }
        return Text(Image(systemName: "globe")).foregroundColor(Ink.accent.opacity(0.7)) + gap
    }

    /// The snapshot's icons as images 16 points across, decoded once a read; one
    /// the phone can't draw (a drawing in SVG) is left out, and its links show the globe.
    static func icons(of snapshot: GraphSnapshot) -> [String: UIImage] {
        var out: [String: UIImage] = [:]
        for (site, url) in snapshot.siteIcons ?? [:] {
            guard let comma = url.firstIndex(of: ","), url[..<comma].hasSuffix(";base64"),
                  let data = Data(base64Encoded: String(url[url.index(after: comma)...])),
                  let image = UIImage(data: data), let cg = image.cgImage else { continue }
            out[site] = UIImage(cgImage: cg, scale: CGFloat(max(cg.width, cg.height)) / 16, orientation: .up)
        }
        return out
    }

    /// The tags as chips after the text: the tag icon and the name in its
    /// colour on its ground, as the desktop's chip draws them (# is only the
    /// key that starts a tag; your Inbox of 2026-11-13). The icon is a glyph
    /// of a font of its own, so a chip stays text and wraps with the row
    /// (your answer of 2026-11-15).
    static func tagChips(_ names: [String], tags: [String: Tag]) -> AttributedString {
        var out = AttributedString()
        for name in names {
            out += AttributedString("  ")
            let paint = TagColors.paint(tags[name]?.color)
            let shown = name.replacingOccurrences(of: "_", with: "\u{00A0}").replacingOccurrences(of: " ", with: "\u{00A0}")
            var lead = AttributedString("\u{2009}")
            lead.font = Face.text(.footnote, weight: .medium)
            var icon = AttributedString(Face.tagGlyph)
            icon.font = Face.tagIcon(.footnote)
            var label = AttributedString("\(shown)\u{2009}")
            label.font = Face.text(.footnote, weight: .medium)
            var chip = lead + icon + label
            chip.foregroundColor = paint.text
            chip.backgroundColor = paint.ground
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
            a.font = Face.code(.callout)
            a.backgroundColor = Ink.codeGround
        case .link(let id):
            a = AttributedString(run.s)
            a.link = url(of: id)
            a.underlineStyle = Text.LineStyle(pattern: .solid, color: Ink.accentEdge)
        case .web(let href):
            // Its site's icon goes before it (`icon`), where the ↗ went after.
            a = AttributedString(run.s)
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
