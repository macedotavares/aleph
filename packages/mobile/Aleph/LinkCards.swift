import SwiftUI

// A web link's card under its row, as the Mac shows one (docs/plans/web-link-pill.md,
// backlog #1772): the page's title, two lines at most, and its site; a tap opens the
// address. The snapshot carries the pages of the cards the Mac shows, by address, and
// the phone draws a card for each web link of a row whose page it carries, in the order
// the text names them, as the Mac lists a row's cards. A row holding only an address
// takes its page's title as its label, as the Mac labels it. The page's picture stays
// on the Mac.

nonisolated enum LinkCards {
    /// The web addresses a row's text names whose pages the snapshot carries, each once, in the text's order.
    static func addresses(of node: SnapshotNode, pages: [String: LinkPreview]) -> [String] {
        guard !pages.isEmpty else { return [] }
        var seen = Set<String>()
        return (node.runs ?? []).compactMap { run in
            guard case .web(let href) = run.kind, pages[href] != nil, seen.insert(href).inserted else { return nil }
            return href
        }
    }

    /// The title a row holding only an address shows for its link, as the Mac labels such a
    /// row: its whole text one web link whose text is its own address, and its page carried
    /// with a title. Nil for any other row: a link you labelled, or one inside a sentence.
    static func label(of node: SnapshotNode, pages: [String: LinkPreview]) -> String? {
        guard !pages.isEmpty, let runs = node.runs else { return nil }
        let shown = runs.filter { !($0.kind == .text && $0.s.allSatisfy(\.isWhitespace)) }
        guard shown.count == 1, case .web(let href) = shown[0].kind, isAddress(shown[0].s, of: href),
              let title = pages[href]?.title?.trimmingCharacters(in: .whitespacesAndNewlines),
              !title.isEmpty, title != href else { return nil }
        return title
    }

    /// Whether a link's text is its own address as written: the address, or the address without its scheme.
    static func isAddress(_ text: String, of href: String) -> Bool {
        let written = text.trimmingCharacters(in: .whitespaces)
        if written == href { return true }
        return ["https://", "http://"].contains { href.lowercased().hasPrefix($0) && String(href.dropFirst($0.count)) == written }
    }

    /// The site a card names under its title: the site's own name, or the address's host, `www.` off, as on the Mac.
    static func site(of href: String, page: LinkPreview) -> String {
        page.siteName ?? RowText.site(of: href) ?? href
    }
}

/// The cards under a row: one for each web link whose page the snapshot carries.
struct LinkCardsView: View {
    let node: SnapshotNode

    @Environment(Graph.self) private var graph

    var body: some View {
        let pages = graph.snapshot?.linkPreviews ?? [:]
        let hrefs = LinkCards.addresses(of: node, pages: pages)
        if !hrefs.isEmpty {
            VStack(alignment: .leading, spacing: 6) {
                ForEach(hrefs, id: \.self) { href in
                    if let page = pages[href] {
                        LinkCardView(href: href, page: page)
                    }
                }
            }
            .padding(.vertical, 4)
        }
    }
}

/// One page's card: its title, or for a page behind a sign-in its address, then its
/// site, in a box with the Mac's hairline and corner. A tap opens the address.
struct LinkCardView: View {
    let href: String
    let page: LinkPreview

    @Environment(\.openURL) private var openURL

    /// The Mac's card corner, `--radius-sm`.
    static let corner: CGFloat = 11

    var body: some View {
        Button {
            if let url = URL(string: href) { openURL(url) }
        } label: {
            VStack(alignment: .leading, spacing: 3) {
                if let title = page.title {
                    Text(title)
                        .font(Face.text(.subheadline, weight: .semibold))
                        .foregroundStyle(Ink.ink)
                        .lineLimit(2)
                } else {
                    Text(href)
                        .font(Face.text(.footnote))
                        .foregroundStyle(Ink.muted)
                        .lineLimit(2)
                        .truncationMode(.middle)
                }
                Text(LinkCards.site(of: href, page: page))
                    .font(Face.text(.footnote))
                    .foregroundStyle(Ink.faint)
                    .lineLimit(1)
            }
            .multilineTextAlignment(.leading)
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(.horizontal, 12)
            .padding(.vertical, 10)
            .contentShape(RoundedRectangle(cornerRadius: Self.corner, style: .continuous))
        }
        .buttonStyle(CardPress())
        .accessibilityElement(children: .combine)
        .accessibilityAddTraits(.isLink)
        .accessibilityHint("Opens the page")
    }
}

/// The card's box: the Mac's hairline, and the pressed ground the Mac's card takes under the pointer.
private struct CardPress: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        let shape = RoundedRectangle(cornerRadius: LinkCardView.corner, style: .continuous)
        configuration.label
            .background(configuration.isPressed ? Ink.surfaceActive : Color.clear, in: shape)
            .overlay(shape.strokeBorder(Ink.rule, lineWidth: 1))
    }
}
