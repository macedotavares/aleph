import Foundation
import Testing
@testable import Aleph

// A web link's card and its page's title on the phone (backlog #1772): the
// snapshot's `linkPreviews` decoded, or left out by a snapshot from before
// them; a row holding only an address labelled with its page's title, as the
// Mac labels it; and a card for each web link whose page the snapshot carries.

private let gardens = "https://example.org/gardens"
private let signIn = "https://example.org/in"

/// A snapshot of invented rows: a page's address alone, as pasted, and as
/// written without its scheme; a link you labelled; links in a sentence; and an
/// address whose page the snapshot doesn't carry.
private let json = """
{
  "version": 1, "writtenAt": 0, "orgSha256": "", "resultsSha256": "",
  "roots": { "home": "home", "library": "home", "calendar": "home", "tags": "home", "pinned": [] },
  "days": {}, "tags": {}, "fields": {},
  "nodes": {
    "home": { "title": "Home", "created": 0, "updated": 0 },
    "alone": { "title": "\(gardens)", "created": 0, "updated": 0,
      "runs": [{ "t": "web", "s": "\(gardens)", "href": "\(gardens)" }] },
    "noScheme": { "title": "example.org/gardens", "created": 0, "updated": 0,
      "runs": [{ "t": "web", "s": "example.org/gardens", "href": "\(gardens)" }] },
    "labelled": { "title": "My notes", "created": 0, "updated": 0,
      "runs": [{ "t": "web", "s": "My notes", "href": "\(gardens)" }] },
    "sentence": { "title": "Read \(signIn), then \(gardens) and \(gardens)", "created": 0, "updated": 0,
      "runs": [
        { "t": "text", "s": "Read " }, { "t": "web", "s": "\(signIn)", "href": "\(signIn)" },
        { "t": "text", "s": ", then " }, { "t": "web", "s": "\(gardens)", "href": "\(gardens)" },
        { "t": "text", "s": " and " }, { "t": "web", "s": "\(gardens)", "href": "\(gardens)" }
      ] },
    "signInAlone": { "title": "\(signIn)", "created": 0, "updated": 0,
      "runs": [{ "t": "web", "s": "\(signIn)", "href": "\(signIn)" }] },
    "uncarried": { "title": "https://example.org/other", "created": 0, "updated": 0,
      "runs": [{ "t": "web", "s": "https://example.org/other", "href": "https://example.org/other" }] }
  },
  "linkPreviews": {
    "\(gardens)": { "title": "Notes on gardens", "siteName": "Example Journal" },
    "\(signIn)": {}
  }
}
"""

private let snapshot = try! JSONDecoder().decode(GraphSnapshot.self, from: Data(json.utf8))
private let pages = snapshot.linkPreviews ?? [:]
private func row(_ id: String) -> SnapshotNode { snapshot.nodes[id]! }
private func drawn(_ id: String, marks: [Range<Int>] = []) -> String {
    String(RowText.string(of: row(id), tags: [:], marks: marks, pages: pages).characters)
}

@Test func theCardsPagesDecodeByAddress() {
    #expect(snapshot.linkPreviews == [
        gardens: LinkPreview(title: "Notes on gardens", siteName: "Example Journal"),
        signIn: LinkPreview(title: nil, siteName: nil),
    ])
}

@Test func aSnapshotFromBeforeTheCardsDecodesWithNone() throws {
    let root = URL(filePath: #filePath).deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent()
    let fixture = try JSONDecoder().decode(GraphSnapshot.self, from: try Data(contentsOf: root.appending(path: "shared/fixtures/snapshot.json")))
    #expect(fixture.linkPreviews == nil)
    // Its web link draws as before: its own text, no card.
    let step = try #require(fixture.nodes.values.first { $0.title == "See Ana run pnpm backlog and this, on the site" })
    #expect(LinkCards.addresses(of: step, pages: fixture.linkPreviews ?? [:]).isEmpty)
    #expect(String(RowText.string(of: step, tags: fixture.tags, pages: fixture.linkPreviews ?? [:]).characters).hasSuffix("on the site"))
}

@Test func aRowHoldingOnlyAnAddressShowsItsPagesTitleAndKeepsItsIcon() {
    #expect(LinkCards.label(of: row("alone"), pages: pages) == "Notes on gardens")
    #expect(drawn("alone") == "Notes on gardens")
    // The address as written without its scheme is still the address alone.
    #expect(drawn("noScheme") == "Notes on gardens")
    // The site's icon still stands before the link, which still opens the address.
    let pieces = RowText.pieces(of: row("alone"), tags: [:], pages: pages)
    #expect(pieces.first == .icon(href: gardens))
    guard case .text(let link) = pieces[1] else { Issue.record("no link after the icon"); return }
    #expect(link.runs.first?.link == URL(string: gardens))
}

@Test func aLabelledLinkALinkInASentenceAndAPageWithNoTitleKeepTheirText() {
    #expect(drawn("labelled") == "My notes")
    #expect(drawn("sentence") == "Read \(signIn), then \(gardens) and \(gardens)")
    // A page behind a sign-in has no title: its address stays, as on the Mac.
    #expect(drawn("signInAlone") == signIn)
    #expect(drawn("uncarried") == "https://example.org/other")
    // A search's result keeps the address, which its marks count in.
    #expect(drawn("alone", marks: [0..<5]) == gardens)
    // With no pages, as a snapshot from before them, the address alone keeps its text.
    #expect(String(RowText.string(of: row("alone"), tags: [:]).characters) == gardens)
}

@Test func aRowHasACardForEachWebLinkWhosePageIsCarriedOnceInTheTextsOrder() {
    #expect(LinkCards.addresses(of: row("sentence"), pages: pages) == [signIn, gardens])
    #expect(LinkCards.addresses(of: row("alone"), pages: pages) == [gardens])
    #expect(LinkCards.addresses(of: row("labelled"), pages: pages) == [gardens])
    #expect(LinkCards.addresses(of: row("uncarried"), pages: pages).isEmpty)
    #expect(LinkCards.addresses(of: row("home"), pages: pages).isEmpty)
    #expect(LinkCards.addresses(of: row("alone"), pages: [:]).isEmpty)
}

@Test func aCardNamesTheSitesOwnNameOrTheAddressesHost() {
    #expect(LinkCards.site(of: gardens, page: pages[gardens]!) == "Example Journal")
    #expect(LinkCards.site(of: "https://www.example.org/in", page: LinkPreview()) == "example.org")
    #expect(LinkCards.isAddress("example.org/gardens", of: gardens))
    #expect(LinkCards.isAddress(gardens, of: gardens))
    #expect(!LinkCards.isAddress("gardens", of: gardens))
}
