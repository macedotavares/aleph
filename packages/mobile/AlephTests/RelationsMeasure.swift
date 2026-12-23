import Foundation
import Testing
@testable import Aleph

// What a page's relations cost the phone at 100,000 blocks (backlog #1801, step 0): the time `Derived.of`
// and `SearchIndex.of` take over an invented snapshot built here, which the steps after this one measure
// against, the time the heaviest page's groups take (step 3), and its Unlinked mentions, its name the word
// the rows say most (step 4). It runs only when asked, since it takes seconds:
//
//   TEST_RUNNER_ALEPH_MEASURE=1 xcodebuild … -only-testing:AlephTests/RelationsMeasure test
//
// The snapshot holds 100,000 nodes: 1,000 pages under the Library, each with 97 rows, 365 Calendar
// days, 12 tags, the roots, and short notes on the pages to make up the rest. One row in five links to a
// page, 5,000 of them to the heaviest page, which 5,000 more rows name as a value of one of two fields
// that take an inverse name; 500 rows are cloned into a second page; one row in ten carries a tag, one in
// ten was made on its page, and one in a hundred holds a Date.

nonisolated private let measuring = ProcessInfo.processInfo.environment["ALEPH_MEASURE"] == "1"

/// The words the rows' text is made of, picked by the row's number so every run builds the same snapshot.
private let words = [
    "river", "lantern", "orchard", "copper", "meadow", "harbour", "violet", "granite", "willow", "ember",
    "falcon", "pebble", "tundra", "cinder", "saffron", "quarry", "marble", "thistle", "glacier", "juniper",
]

private func node(
    _ title: String, created: Double, runs: [SnapshotRun]? = nil, tags: [String]? = nil,
    fields: [FieldValues]? = nil, rows: [Row]? = nil, madeAt: String? = nil
) -> SnapshotNode {
    var n = SnapshotNode(
        title: title, runs: runs, kind: nil, note: nil, task: nil, closedAt: nil, created: created, updated: created + 1,
        tags: tags, aliases: nil, fields: fields, rows: rows, results: nil, orphan: nil
    )
    n.madeAt = madeAt
    return n
}

/// A page's title: the heaviest page's is a word the rows say most, so its Unlinked mentions are the costliest (step 4).
private func pageTitle(_ p: Int) -> String {
    p == 0 ? words[0] : "Page \(words[p % 20]) \(p)"
}

/// The invented snapshot of 100,000 nodes.
func relationsMeasureSnapshot() -> GraphSnapshot {
    let pages = 1_000, rowsPerPage = 97, heavy = "p0"
    var nodes: [String: SnapshotNode] = [:]
    nodes.reserveCapacity(100_000)

    let tagNames = (0 ..< 12).map { "topic\($0)" }
    var tags: [String: Aleph.Tag] = [:]
    for (i, name) in tagNames.enumerated() {
        tags[name] = Aleph.Tag(id: "t\(i)", color: nil, extends: i > 0 && i % 4 == 0 ? [tagNames[i - 1]] : nil)
        nodes["t\(i)"] = node(name, created: Double(i))
    }
    nodes["tagsroot"] = node("Tags", created: 0, rows: (0 ..< 12).map { Row(id: "t\($0)", clone: nil) })

    var days: [String: String] = [:]
    var dayRows: [Row] = []
    for d in 0 ..< 365 {
        let date = Calendar(identifier: .gregorian).date(byAdding: .day, value: d, to: Date(timeIntervalSince1970: 1_767_225_600))!
        let parts = Calendar(identifier: .gregorian).dateComponents(in: TimeZone(identifier: "UTC")!, from: date)
        let key = String(format: "%04d-%02d-%02d", parts.year!, parts.month!, parts.day!)
        days[key] = "d\(d)"
        dayRows.append(Row(id: "d\(d)", clone: nil))
        nodes["d\(d)"] = node(key, created: Double(d))
    }
    nodes["cal"] = node("Calendar", created: 0, rows: dayRows)

    let fields: [String: Field] = [
        "f-part": Field(name: "Part of", type: "free", multi: true),
        "f-author": Field(name: "Author", type: "free", multi: true),
        "f-due": Field(name: "Due", type: "date", multi: false),
    ]
    for id in fields.keys { nodes[id] = node(fields[id]!.name, created: 0) }

    var row = 0
    var named = 0
    var cloned: [String] = []
    var pageRows: [String: [Row]] = [:]
    for p in 0 ..< pages {
        let page = "p\(p)"
        var rows: [Row] = []
        for _ in 0 ..< rowsPerPage {
            let id = "r\(row)"
            let text = "\(words[row % 20]) \(words[(row / 20) % 20]) \(words[(row / 400) % 20]) \(row)"
            var runs: [SnapshotRun]? = nil
            var values: [FieldValues]? = nil
            if row % 5 == 0 {
                // One row in five links: the first 5,000 to the heaviest page, the rest to a page by their number.
                let target = row < 25_000 ? heavy : "p\((row / 5) % pages)"
                runs = [
                    SnapshotRun(s: text + " see ", em: nil, kind: .text, formula: nil),
                    SnapshotRun(s: "page \(target)", em: nil, kind: .link(id: target), formula: nil),
                ]
            } else if named < 5_000, row % 5 == 1 {
                named += 1
                values = [FieldValues(field: named % 2 == 0 ? "f-part" : "f-author", values: [heavy])]
            } else if row % 100 == 2 {
                values = [FieldValues(field: "f-due", values: ["d\((row / 100) % 365)"])]
            }
            nodes[id] = node(
                text, created: Double(1_000 + row), runs: runs,
                tags: row % 10 == 3 ? [tagNames[row % 12]] : nil, fields: values,
                madeAt: row % 10 == 7 ? page : nil
            )
            rows.append(Row(id: id, clone: nil))
            if row % 194 == 0, cloned.count < 500 { cloned.append(id) }
            row += 1
        }
        pageRows[page] = rows
    }
    // 500 rows cloned into the page after their own.
    for (i, id) in cloned.enumerated() {
        let into = "p\((i * 2 + 1) % pages)"
        pageRows[into, default: []].append(Row(id: id, clone: true))
    }
    for p in 0 ..< pages {
        nodes["p\(p)"] = node(pageTitle(p), created: Double(500 + p), rows: pageRows["p\(p)"])
    }
    nodes["lib"] = node("Library", created: 0, rows: (0 ..< pages).map { Row(id: "p\($0)", clone: nil) })
    nodes["home"] = node("Home", created: 0, rows: [Row(id: "lib", clone: nil), Row(id: "cal", clone: nil)])

    // The roots, the Tags' node, the days, the fields and the pages fill what the rows leave to 100,000.
    var extra = 0
    while nodes.count < 100_000 {
        let id = "x\(extra)"
        nodes[id] = node("\(words[extra % 20]) note \(extra)", created: Double(200_000 + extra))
        pageRows["p\(extra % pages)", default: []].append(Row(id: id, clone: nil))
        extra += 1
    }
    if extra > 0 {
        for p in 0 ..< min(pages, extra) {
            nodes["p\(p)"] = node(pageTitle(p), created: Double(500 + p), rows: pageRows["p\(p)"])
        }
    }
    return GraphSnapshot(
        version: 1, writtenAt: 0, orgSha256: "", resultsSha256: "",
        roots: Roots(home: "home", library: "lib", calendar: "cal", tags: "tagsroot", pinned: []),
        days: days, tags: tags, fields: fields, nodes: nodes
    )
}

/// The median of `runs` timings of `work`, in ms.
private func median(_ runs: Int, _ work: () async -> Void) async -> Double {
    let clock = ContinuousClock()
    var times: [Double] = []
    for _ in 0 ..< runs {
        let began = clock.now
        await work()
        let took = clock.now - began
        times.append(Double(took.components.seconds) * 1000 + Double(took.components.attoseconds) / 1e15)
    }
    return times.sorted()[runs / 2]
}

@Suite struct RelationsMeasure {
    @Test(.enabled(if: measuring, "set TEST_RUNNER_ALEPH_MEASURE=1 to measure"))
    func baselinesAtAHundredThousandBlocks() async {
        let s = relationsMeasureSnapshot()
        #expect(s.nodes.count == 100_000)
        var derived = Derived.empty
        let derivedMs = await median(5) { derived = await Derived.of(s) }
        var index: SearchIndex? = nil
        let searchMs = await median(5) { index = await SearchIndex.of(s) }
        // The heaviest page's groups, as its page asks for them each time it draws (step 3's budget: 2 ms).
        var groups: [RelationIndex.Group] = []
        let groupsMs = await median(21) { groups = derived.relations.groups(of: "p0", cameThrough: nil) }
        #expect(groups.reduce(0) { $0 + $1.entries.count } >= 10_000)
        #expect(index != nil)
        // The heaviest page's Unlinked mentions, its name the commonest word (step 4's budget: 50 ms).
        var mentions: [RelationIndex.Entry] = []
        let unlinkedMs = await median(5) { mentions = index!.unlinked(of: "p0", in: derived.relations) }
        #expect(mentions.count > 1_000)
        // The paths above the first forty rows of the page's biggest group, a screen's worth (step 5: drawn as a row comes on screen).
        let screen = Array((groups.max { $0.entries.count < $1.entries.count }?.entries ?? []).prefix(40))
        var drawn = 0
        let pathsMs = await median(21) { drawn = screen.filter { index!.crumbItems(of: $0.node, trail: true, through: $0.place) != nil }.count }
        #expect(drawn > 0)
        print(String(format: "[measure] 100,000 nodes: Derived.of %.0f ms, SearchIndex.of %.0f ms (medians of 5); groups(of:) on the heaviest page %.3f ms (median of 21); its Unlinked mentions %.1f ms, %d entries (median of 5); the paths of 40 rows %.3f ms, %d drawn (median of 21)", derivedMs, searchMs, groupsMs, unlinkedMs, mentions.count, pathsMs, drawn))
    }
}
