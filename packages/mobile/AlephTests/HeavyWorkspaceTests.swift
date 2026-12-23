import Foundation
import Testing
@testable import Aleph

// What lets a heavy workspace fit in the phone's memory (backlog #1812): a read holds each id once, and a node
// keeps its rare keys in boxes.

// MARK: Each id held once

private let child = "0f0e0d0c-0b0a-4000-8000-000000000001"
private let page = "0f0e0d0c-0b0a-4000-8000-000000000002"
private let field = "0f0e0d0c-0b0a-4000-8000-000000000003"

private func snapshotJSON() -> String {
    """
    {"version":1,"writtenAt":0,"orgSha256":"","resultsSha256":"",
     "roots":{"home":"\(page)","library":"\(page)","calendar":"\(page)","tags":"\(page)","pinned":[]},
     "days":{},"tags":{"task":{"id":"\(page)"}},"fields":{"\(field)":{"name":"about","type":"free","multi":false}},
     "nodes":{
      "\(page)":{"title":"Page","created":0,"updated":0,"tags":["task"],"rows":[{"id":"\(child)"}]},
      "\(child)":{"title":"See Page","created":0,"updated":0,"tags":["task"],
        "runs":[{"t":"text","s":"See "},{"t":"link","s":"Page","id":"\(page)","em":["bold"]}],
        "fields":[{"field":"\(field)","values":["\(page)"]}]}}}
    """
}

/// Where a string's bytes live: two strings that share them are one string held twice.
private func storage(_ s: String) -> UnsafeRawPointer? {
    s.utf8.withContiguousStorageIfAvailable { UnsafeRawPointer($0.baseAddress) } ?? nil
}

private func listStorage(_ list: [String]?) -> UnsafeRawPointer? {
    list?.withUnsafeBufferPointer { UnsafeRawPointer($0.baseAddress) } ?? nil
}

@Test func aReadHoldsEachIdOnceAndEachTagListOnce() async throws {
    let folder = FileManager.default.temporaryDirectory.appending(path: "aleph-heavy-\(UUID().uuidString)")
    defer { try? FileManager.default.removeItem(at: folder) }
    try FileManager.default.createDirectory(at: SnapshotReader.url(in: folder).deletingLastPathComponent(), withIntermediateDirectories: true)
    try Data(snapshotJSON().utf8).write(to: SnapshotReader.url(in: folder))
    let s = try await SnapshotReader.read(folder: folder).snapshot

    let key = try #require(s.nodes.keys.first { $0 == page })
    let row = try #require(s.nodes[page]?.rows?.first?.id)
    let runs = try #require(s.nodes[child]?.runs)
    guard case .link(let target) = runs[1].kind else { Issue.record("no link"); return }
    let value = try #require(s.nodes[child]?.fields?.first?.values.first)
    // The page's id as a key, a link's target and a value's node: one string.
    #expect(storage(key) != nil)
    #expect(storage(target) == storage(key))
    #expect(storage(value) == storage(key))
    // The child's id as its key and as its parent's row.
    #expect(storage(s.nodes.keys.first { $0 == child }!) == storage(row))
    // Two nodes' tags, one list.
    #expect(listStorage(s.nodes[page]?.tags) == listStorage(s.nodes[child]?.tags))
}

@Test func aDecodeWithNoInternerReadsTheSameValues() throws {
    let plain = try JSONDecoder().decode(GraphSnapshot.self, from: Data(snapshotJSON().utf8))
    let decoder = JSONDecoder()
    decoder.userInfo[.interner] = Interner()
    let interned = try decoder.decode(GraphSnapshot.self, from: Data(snapshotJSON().utf8))
    #expect(Set(plain.nodes.keys) == Set(interned.nodes.keys))
    for (id, node) in plain.nodes {
        let other = try #require(interned.nodes[id])
        #expect(node.title == other.title)
        #expect(node.rows?.map(\.id) == other.rows?.map(\.id))
        #expect(node.runs?.map(\.kind) == other.runs?.map(\.kind))
        #expect(node.runs?.map(\.em) == other.runs?.map(\.em))
        #expect(node.fields?.map(\.values) == other.fields?.map(\.values))
        #expect(node.tags == other.tags)
    }
    // Without one, the page's key and its child's link are two strings of the same characters.
    let key = plain.nodes.keys.first { $0 == page }!
    guard case .link(let target) = plain.nodes[child]!.runs![1].kind else { Issue.record("no link"); return }
    #expect(target == key)
    #expect(storage(key) != nil)
    #expect(storage(target) != storage(key))
}

@Test func anInternerPassesAShortStringAsItIs() {
    let intern = Interner()
    // Fifteen bytes or fewer sit inside the string's own value: nothing to share.
    #expect(intern("task") == "task")
    let long = String(repeating: "a", count: 36)
    let again = String(repeating: "a", count: 36)
    #expect(storage(intern(long)) == storage(intern(again)))
    #expect(storage(Interner.off(long)) == storage(long))
}

// MARK: A node's rare keys in boxes

@Test func aNodeHoldsItsCommonKeysInEightyBytesAndARunItsFormulaInABox() {
    #expect(MemoryLayout<SnapshotNode>.size <= 80)
    #expect(MemoryLayout<SnapshotRun>.stride <= 56)
}

private func everyKey() -> SnapshotNode {
    SnapshotNode(
        title: "All", runs: [SnapshotRun(s: "All", em: ["bold"], kind: .text, formula: SnapshotFormula(name: nil, value: "2", error: nil))],
        kind: "formula", note: "A note", task: "done", closedAt: 5, created: 1, updated: 2, tags: ["task"], aliases: ["Every"],
        fields: [FieldValues(field: "f", values: ["v"])], rows: [Row(id: "r", clone: true)], results: ["x"], orphan: true,
        madeAt: "place", places: ["a", "b"], coordinates: [38.7, -9.1], filter: SnapshotFilter(matched: 1, total: 2, shown: [:]),
        formula: SnapshotFormula(name: "Total", value: "3", error: nil), icon: "🌿", cover: "assets/c.png", layout: "document",
        date: "2026-12-23", implied: ["day"], hidden: ["g"], view: SnapshotView(hideDone: true), codeLanguage: "swift",
        cards: SnapshotCards(fit: true), templateSource: "t", templateDeleted: ["u"], hiddenRows: ["w"]
    )
}

@Test func aNodeReadsBackEveryKeyItWasGiven() {
    let n = everyKey()
    #expect(n.title == "All" && n.runs?.first?.formula?.value == "2" && n.kind == "formula" && n.note == "A note")
    #expect(n.task == "done" && n.closedAt == 5 && n.created == 1 && n.updated == 2 && n.tags == ["task"])
    #expect(n.aliases == ["Every"] && n.fields?.first?.values == ["v"] && n.rows?.first?.clone == true)
    #expect(n.results == ["x"] && n.orphan == true && n.madeAt == "place" && n.places == ["a", "b"])
    #expect(n.coordinates == [38.7, -9.1] && n.filter?.total == 2 && n.formula?.name == "Total" && n.icon == "🌿")
    #expect(n.cover == "assets/c.png" && n.layout == "document" && n.date == "2026-12-23" && n.implied == ["day"])
    #expect(n.hidden == ["g"] && n.view?.hideDone == true && n.codeLanguage == "swift" && n.cards?.fit == true)
    #expect(n.templateSource == "t" && n.templateDeleted == ["u"] && n.hiddenRows == ["w"])
}

@Test func aKeyWrittenOnACopyLeavesTheNodeItCameFromAsItWas() {
    let original = everyKey()
    var copy = original
    copy.icon = nil
    copy.madeAt = "elsewhere"
    copy.view = nil
    #expect(original.icon == "🌿" && original.madeAt == "place" && original.view?.hideDone == true)
    #expect(copy.icon == nil && copy.madeAt == "elsewhere" && copy.view == nil)
    // Every rare key taken off: the node reads as one that never had them.
    var bare = SnapshotNode(
        title: "Bare", runs: nil, kind: nil, note: nil, task: nil, closedAt: nil, created: 0, updated: 0,
        tags: nil, aliases: nil, fields: nil, rows: nil, results: nil, orphan: nil
    )
    bare.icon = "🌿"
    bare.icon = nil
    #expect(bare.icon == nil && bare.madeAt == nil && bare.note == nil)
}

@Test func aTaskWithAWordThePhoneDoesntKnowKeepsIt() throws {
    let built = SnapshotNode(
        title: "Waiting", runs: nil, kind: nil, note: nil, task: "waiting", closedAt: nil, created: 0, updated: 0,
        tags: nil, aliases: nil, fields: nil, rows: nil, results: nil, orphan: nil
    )
    #expect(built.task == "waiting")
    let read = try JSONDecoder().decode(SnapshotNode.self, from: Data(#"{"title":"W","created":0,"updated":0,"task":"waiting"}"#.utf8))
    #expect(read.task == "waiting")
    #expect(try JSONDecoder().decode(SnapshotNode.self, from: Data(#"{"title":"T","created":0,"updated":0,"task":"todo"}"#.utf8)).task == "todo")
}
