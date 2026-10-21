import Foundation
import SwiftUI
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
        tags: nil, aliases: nil, fields: nil, rows: [Row(id: "child", ref: nil, clone: nil)], results: nil, orphan: nil
    )
    let page = SnapshotNode(
        title: "Page", runs: nil, kind: nil, note: nil, task: nil, closedAt: nil, created: 0, updated: 0,
        tags: nil, aliases: nil, fields: nil, rows: [Row(id: "twice", ref: nil, clone: nil), Row(id: "twice", ref: nil, clone: true)],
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
        rows: [Row(id: page, ref: nil, clone: true)], results: nil, orphan: nil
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
    let text = RowText.text(of: step, tags: fixture.tags)
    #expect(String(text.characters) == "See Ana run pnpm backlog and this, on the site\u{00A0}↗")
    let ana = text.runs.first { $0.link != nil && $0.link?.scheme == "aleph-node" }!
    #expect(RowText.node(of: ana.link!) == node(titled: "Ana"))
    #expect(ana.inlinePresentationIntent == .stronglyEmphasized)
    let web = text.runs.first { $0.link?.scheme == "https" }!
    #expect(web.link == URL(string: "https://example.com"))
}

@Test func aTaggedRowEndsWithItsTags() {
    let write = fixture.nodes[node(titled: "Write the thing")]!
    let text = String(RowText.text(of: write, tags: fixture.tags).characters)
    #expect(text.hasPrefix("Write the thing"))
    #expect(text.hasSuffix("\u{2009}#task\u{2009}"))
}
