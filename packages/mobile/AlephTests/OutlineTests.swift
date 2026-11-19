import Foundation
import SwiftUI
import CoreText
import Testing
@testable import Aleph

// The outline a page shows and the text a row draws, over the snapshot
// fixture the desktop writes (`snapshot.test.ts`, ALEPH_WRITE_FIXTURES).

private let fixture: GraphSnapshot = {
    let root = URL(filePath: #filePath).deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent()
    let data = try! Data(contentsOf: root.appending(path: "shared/fixtures/snapshot.json"))
    return try! JSONDecoder().decode(GraphSnapshot.self, from: data)
}()

private func node(titled title: String) -> String {
    fixture.nodes.first { $0.value.title == title }!.key
}

@Test func aClosedPageShowsItsRowsAlone() {
    let home = fixture.roots.home
    let rows = Outline.rows(of: home, in: fixture, open: [])
    #expect(rows.map(\.node) == fixture.nodes[home]!.rows!.map(\.id))
    #expect(rows.allSatisfy { $0.depth == 0 })
}

@Test func anOpenedRowShowsItsRowsUnderIt() {
    // The project's page: its step, opened, shows the detail under it.
    let project = node(titled: "Project")
    let step = node(titled: "See Ana run pnpm backlog and this, on the site")
    let stepKey = Outline.rows(of: project, in: fixture, open: []).first { $0.node == step }!.id
    let opened = Outline.rows(of: project, in: fixture, open: [stepKey])
    let at = opened.firstIndex { $0.id == stepKey }!
    #expect(opened[at + 1].node == node(titled: "A detail"))
    #expect(opened[at + 1].depth == 1)
    #expect(opened[at + 1].clone)
    #expect(opened.count == Outline.rows(of: project, in: fixture, open: []).count + 1)
}

@Test func aNodeShownTwiceOpensInEachPlaceOnItsOwn() {
    let twice = SnapshotNode(
        title: "Twice", runs: nil, kind: nil, note: nil, task: nil, closedAt: nil, created: 0, updated: 0,
        tags: nil, aliases: nil, fields: nil, rows: [Row(id: "child", clone: nil)], results: nil, orphan: nil
    )
    let page = SnapshotNode(
        title: "Page", runs: nil, kind: nil, note: nil, task: nil, closedAt: nil, created: 0, updated: 0,
        tags: nil, aliases: nil, fields: nil, rows: [Row(id: "twice", clone: nil), Row(id: "twice", clone: true)],
        results: nil, orphan: nil
    )
    let child = SnapshotNode(
        title: "Child", runs: nil, kind: nil, note: nil, task: nil, closedAt: nil, created: 0, updated: 0,
        tags: nil, aliases: nil, fields: nil, rows: nil, results: nil, orphan: nil
    )
    let s = GraphSnapshot(
        version: 1, writtenAt: 0, orgSha256: "", resultsSha256: "", roots: fixture.roots,
        days: [:], tags: [:], fields: [:], nodes: ["page": page, "twice": twice, "child": child]
    )
    let top = Outline.rows(of: "page", in: s, open: [])
    #expect(top.count == 2)
    #expect(top[0].id != top[1].id)
    let opened = Outline.rows(of: "page", in: s, open: [top[1].id])
    #expect(opened.map(\.node) == ["twice", "twice", "child"])
}

@Test func aSearchNodeListsItsResults() {
    let search = fixture.nodes.first { $0.value.kind == "search" }!
    let rows = Outline.rows(of: search.key, in: fixture, open: [])
    #expect(rows.map(\.node) == search.value.results!)
}

@Test func aRowThatHoldsItsOwnPageStops() {
    // A node whose row holds the page's own node: no deeper, and marked.
    var nodes = fixture.nodes
    let page = node(titled: "Project")
    let child = fixture.nodes[page]!.rows!.first!.id
    let looped = SnapshotNode(
        title: nodes[child]!.title, runs: nil, kind: nil, note: nil, task: nil, closedAt: nil,
        created: 0, updated: 0, tags: nil, aliases: nil, fields: nil,
        rows: [Row(id: page, clone: true)], results: nil, orphan: nil
    )
    nodes[child] = looped
    let s = GraphSnapshot(
        version: 1, writtenAt: 0, orgSha256: "", resultsSha256: "", roots: fixture.roots,
        days: [:], tags: [:], fields: [:], nodes: nodes
    )
    let key = Outline.rows(of: page, in: s, open: []).first { $0.node == child }!.id
    let rows = Outline.rows(of: page, in: s, open: [key, "\(key)/0:\(page)"])
    let back = rows.first { $0.node == page }!
    #expect(back.cycle)
    #expect(back.depth == 1)
    #expect(rows.count == fixture.nodes[page]!.rows!.count + 1)
}

@Test func backlinksComeFromRunsAndFieldValues() async {
    let derived = await Derived.of(fixture)
    let person = node(titled: "Ana")
    let lunch = node(titled: "Lunch with Ana")
    let step = node(titled: "See Ana run pnpm backlog and this, on the site")
    #expect(Set(derived.backlinks[person]!).isSuperset(of: [lunch, step]))
    let done = node(titled: "Done")
    #expect(derived.backlinks[done]!.contains(node(titled: "Project")))
}

@Test func aRowsRunsBecomeItsText() {
    let step = fixture.nodes[node(titled: "See Ana run pnpm backlog and this, on the site")]!
    let text = RowText.string(of: step, tags: fixture.tags)
    #expect(String(text.characters) == "See Ana run pnpm backlog and this, on the site")
    let ana = text.runs.first { $0.link != nil && $0.link?.scheme == "aleph-node" }!
    #expect(RowText.node(of: ana.link!) == node(titled: "Ana"))
    #expect(ana.inlinePresentationIntent == .stronglyEmphasized)
    let web = text.runs.first { $0.link?.scheme == "https" }!
    #expect(web.link == URL(string: "https://example.com"))
    // The site's icon, or a globe, goes right before the web link (docs/plans/web-link-pill.md).
    let pieces = RowText.pieces(of: step, tags: fixture.tags)
    let mark = pieces.firstIndex(of: .icon(href: "https://example.com"))!
    guard case .text(let after) = pieces[mark + 1] else { Issue.record("no text after the mark"); return }
    #expect(after.runs.first?.link == URL(string: "https://example.com"))
}

@Test func aSitesIconIsReadFromTheSnapshotBySite() throws {
    #expect(RowText.site(of: "https://www.Example.com/a?b") == "example.com")
    #expect(RowText.site(of: "http://figma.com") == "figma.com")
    #expect(RowText.site(of: "file:///x") == nil)
    // A one-pixel PNG, 16 points across once decoded; an SVG the phone can't draw is left out.
    let png = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=="
    let data = try JSONSerialization.data(withJSONObject: [
        "version": 1, "writtenAt": 0, "orgSha256": "", "resultsSha256": "",
        "roots": ["home": "h", "library": "l", "calendar": "c", "tags": "t", "pinned": [String]()],
        "days": [String: String](), "tags": [String: String](), "fields": [String: String](),
        "nodes": [String: String](),
        "siteIcons": ["example.com": "data:image/png;base64,\(png)", "drawn.org": "data:image/svg+xml;base64,PHN2Zy8+"],
    ])
    let snapshot = try JSONDecoder().decode(GraphSnapshot.self, from: data)
    let icons = RowText.icons(of: snapshot)
    #expect(Set(icons.keys) == ["example.com"])
    #expect(icons["example.com"]!.size == CGSize(width: 16, height: 16))
}

@Test func aTaggedRowEndsWithItsTags() {
    let write = fixture.nodes[node(titled: "Write the thing")]!
    let text = String(RowText.string(of: write, tags: fixture.tags).characters)
    #expect(text.hasPrefix("Write the thing"))
    // The tag icon, a glyph of a font of its own, then the name: no #.
    #expect(text.hasSuffix("\u{2009}\u{E000}task\u{2009}"))
    #expect(!text.contains("#"))
}

// The tag icon's font (`Fonts/AlephTag.ttf`) is bundled and holds the glyph.
@Test func theTagIconsFontHoldsItsGlyph() {
    Face.register()
    let font = CTFontCreateWithName("AlephTag-Regular" as CFString, 13, nil)
    #expect(CTFontCopyPostScriptName(font) as String == "AlephTag-Regular")
    var glyph: CGGlyph = 0
    var char: UniChar = 0xE000
    #expect(CTFontGetGlyphsForCharacters(font, &char, &glyph, 1))
    #expect(glyph != 0)
}

// A colour of your own (the snapshot's `#3a7bd5`) takes its hue and strength
// at the lightness the palette's names take: 0.5 light, 0.74 dark.
@Test func aColourOfYourOwnTakesThePalettesLightness() {
    #expect(fixture.tags["idea"]?.color == "#3a7bd5")
    let own = TagColors.tint("#3a7bd5")!
    let picked = OKLCH(hex: 0x3a7bd5)
    #expect(abs(own.light.l - 0.5) < 1e-9 && abs(own.dark.l - 0.74) < 1e-9)
    #expect(abs(own.light.h - picked.h) < 1e-9 && own.light.c <= 0.2)
    #expect(TagColors.tint("#zzzzzz") == nil)
    #expect(OKLCH(hex: 0x3c4ac4).hex == 0x3c4ac4)
}

// Several coloured tags mix in oklch, the hue the shorter way round: a
// yellow and a blue make a green, strong enough to read as a colour (your
// answer of 2026-11-13). Tags with no colour take no share.
@Test func aRowsTagsMixTheirColoursIntoAGreen() {
    let yellow = TagColors.tint("yellow")!.light
    let blue = TagColors.tint("blue")!.light
    let mixed = OKLCH.mix(yellow, 0.5, blue)
    #expect(mixed.h > 120 && mixed.h < 200)
    #expect(mixed.c > 0.08)
    #expect(TagColors.tint("nonsense") == nil)
}

// A place's page lists Made here, the notes made there, newest first, as the
// Mac's does (backlog 01a1ec4c-d1e4): the fixture's step was made at Project,
// which stands in for a place.
@Test func aPlacesPageListsTheNotesMadeThere() async {
    let derived = await Derived.of(fixture)
    let project = node(titled: "Project")
    let step = node(titled: "See Ana run pnpm backlog and this, on the site")
    #expect(derived.madeHere[project] == [step])
    #expect(derived.madeHere[step] == nil)
}

@Test func aFilteredListShowsTheRowsItsFilterShowsUnderTheirParents() throws {
    // The Mac's filter, run into the snapshot (docs/plans/view-filter.md):
    // Plans shows Review and Meetings, and Meetings its budget call alone.
    let json = """
    {"version":1,"writtenAt":0,"orgSha256":"","resultsSha256":"",
     "roots":{"home":"plans","library":"plans","calendar":"plans","tags":"plans","pinned":[]},
     "days":{},"tags":{},"fields":{},
     "nodes":{
      "plans":{"title":"Plans","created":0,"updated":0,
        "rows":[{"id":"review"},{"id":"holidays"},{"id":"meetings"}],
        "filter":{"matched":2,"total":6,"shown":{"plans":["review","meetings"],"meetings":["call"]}}},
      "review":{"title":"Q1 budget review","created":0,"updated":0,"rows":[{"id":"detail"}]},
      "detail":{"title":"a detail of it","created":0,"updated":0},
      "holidays":{"title":"Holidays","created":0,"updated":0},
      "meetings":{"title":"Meetings","created":0,"updated":0,"rows":[{"id":"call"},{"id":"standup"}]},
      "call":{"title":"the budget call","created":0,"updated":0},
      "standup":{"title":"standup","created":0,"updated":0}
     }}
    """
    let s = try JSONDecoder().decode(GraphSnapshot.self, from: Data(json.utf8))
    #expect(s.nodes["plans"]?.filter == SnapshotFilter(matched: 2, total: 6, shown: ["plans": ["review", "meetings"], "meetings": ["call"]]))
    let top = Outline.rows(of: "plans", in: s, open: [])
    #expect(top.map(\.node) == ["review", "meetings"])
    // Review matched with its rows left out: nothing to open. Meetings opens on its call.
    #expect(top[0].holds == false)
    #expect(top[1].holds == true)
    let opened = Outline.rows(of: "plans", in: s, open: Set(top.map(\.id)))
    #expect(opened.map(\.node) == ["review", "meetings", "call"])
    // Its own page, opened from the list, shows all of its rows.
    #expect(Outline.rows(of: "meetings", in: s, open: []).map(\.node) == ["call", "standup"])
}
