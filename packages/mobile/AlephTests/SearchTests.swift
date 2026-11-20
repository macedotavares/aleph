import Foundation
import Testing
@testable import Aleph

// The phone's search (SearchIndex.swift) over a small graph built here, the
// cases of the desktop's `global-search.test.ts`: Cmd+F's order with its
// meaning half removed, what it leaves out, and the path under a result.

private let ROOT = "00000000-0000-0000-0000-000000000001"
private let HOME = "00000000-0000-0000-0000-000000000008"
private let LIBRARY = "00000000-0000-0000-0000-000000000002"
private let CALENDAR = "00000000-0000-0000-0000-000000000003"
private let TAGS = "00000000-0000-0000-0000-000000000004"

private let SHOP = "shop"
private let MEETING = "meeting"
private let COD = "cod"
private let OLD = "old"
private let NAMED = "named"
private let TWICE = "twice"
private let NOEMI_SAYS = "noemi-says"
private let NOEMI = "noemi"
private let NOEMI_BARE = "noemi-bare"
private let NOELIA = "noelia"
private let NICKNAMED = "nicknamed"
private let COLEGA = "tag-colega"
private let YEAR = "year-2026"
private let MONTH = "month-2026-11"
private let DAY = "day-2026-11-19"
private let DAYROW = "dayrow"
private let WEEKLY = "weekly"
private let VALUE = "value"
private let DATE = "date"
private let LINK = "link"
private let SNIPPET = "snippet"
private let NOVROW = "novrow"
private let VALUE2 = "value2"
private let PROJECTO = "field-projecto"
private let PRAZO = "field-prazo"

private func filler(_ n: Int) -> String { "filler-\(n)" }

private func node(
    _ title: String, kind: String? = nil, updated: Double = 1000, note: String? = nil, tags: [String]? = nil, aliases: [String]? = nil,
    fields: [FieldValues]? = nil, rows: [String]? = nil, runs: [SnapshotRun]? = nil
) -> SnapshotNode {
    SnapshotNode(
        title: title, runs: runs, kind: kind, note: note, task: nil, closedAt: nil, created: 0, updated: updated,
        tags: tags, aliases: aliases, fields: fields, rows: rows?.map { Row(id: $0, clone: nil) }, results: nil, orphan: nil
    )
}

private let graph: GraphSnapshot = {
    let link = try! JSONDecoder().decode([SnapshotRun].self, from: Data(#"[{"t":"link","s":"Loja online Lusomar","id":"shop"}]"#.utf8))
    var nodes: [String: SnapshotNode] = [
        ROOT: node("Root", rows: [HOME, LIBRARY, CALENDAR, TAGS]),
        LIBRARY: node("Library", rows: [NOELIA]),
        CALENDAR: node("Calendar", rows: [YEAR]),
        TAGS: node("Tags", rows: [COLEGA]),
        YEAR: node("2026", rows: [MONTH]),
        MONTH: node("2026-11 November", rows: [DAY]),
        DAY: node("2026-11-19 Thursday", rows: [DAYROW]),
        DAYROW: node("Ligar à Marta", updated: 1001, fields: [FieldValues(field: PROJECTO, values: [VALUE2])]),
        VALUE2: node("Pedido de Março", updated: 1019),
        COLEGA: node("colega", updated: 1002),
        SHOP: node("Loja online Lusomar", updated: 1003),
        MEETING: node("Reunião com a Lusomar", updated: 1004, note: "Decidimos as acções da próxima semana"),
        COD: node("Receita de bacalhau", updated: 1005),
        OLD: node("Lusomar, o projecto antigo", updated: 1006),
        NAMED: node("Lusomar", updated: 1007),
        TWICE: node("Notas da Lusomar: a Lusomar paga, a Lusomar decide", updated: 1008, aliases: ["Pasabahçe"]),
        NOEMI_SAYS: node("Noemi: anything else? No? Thanks everyone.", updated: 1009),
        NOEMI: node("Noemi Sandoval", updated: 1010, tags: ["colega"]),
        NOEMI_BARE: node("Noémia", updated: 1011),
        NOELIA: node("Noelia Ruiz", updated: 1010, tags: ["colega"]),
        NICKNAMED: node("A colleague from the Lisbon office", updated: 1012, aliases: ["Nuno P."]),
        WEEKLY: node(
            "Weekly Lusomar (2 Mar)", updated: 1013,
            fields: [FieldValues(field: PROJECTO, values: [VALUE]), FieldValues(field: PRAZO, values: [DATE])]
        ),
        VALUE: node("Loja online Lusomar", updated: 1014),
        DATE: node("Monday, 12 October", updated: 1015),
        LINK: node("Loja online Lusomar", updated: 1016, runs: link),
        SNIPPET: node("SELECT * FROM encomendas", kind: "code", updated: 1017, aliases: ["Consulta das encomendas"]),
        NOVROW: node("Plan for the November offsite", updated: 1018),
    ]
    var home = [SHOP, MEETING, COD, OLD, NAMED, TWICE, NOEMI_SAYS, NOEMI, NOEMI_BARE, NICKNAMED, WEEKLY, LINK, SNIPPET, NOVROW]
    for n in 0..<60 {
        nodes[filler(n)] = node("Nota número \(n)", updated: Double(n))
        home.append(filler(n))
    }
    nodes[HOME] = node("Home", rows: home)
    return GraphSnapshot(
        version: 1, writtenAt: 0, orgSha256: "", resultsSha256: "",
        roots: Roots(home: HOME, library: LIBRARY, calendar: CALENDAR, tags: TAGS, pinned: []),
        days: ["2026-11-19": DAY], tags: ["colega": Tag(id: COLEGA, color: nil, extends: nil)],
        fields: [
            PROJECTO: Field(name: "projecto", type: "search-result", multi: false),
            PRAZO: Field(name: "prazo", type: "date", multi: false),
        ],
        nodes: nodes
    )
}()

private let index = SearchIndex.build(graph)

private func ids(_ query: String) -> [String] { index.search(query).results.map(\.id) }

@Test func aNameTypedWholeComesFirst() {
    #expect(ids("loja online").first == SHOP)
}

@Test func aNodeNamedExactlyLeadsItsNamesakes() {
    let found = ids("lusomar")
    #expect(found.first == NAMED)
    for id in [SHOP, MEETING, OLD, TWICE] { #expect(found.contains(id)) }
    #expect(!found.contains(COD))
    #expect(!found.contains(LINK))
}

@Test func anOtherNameFindsItsNode() {
    #expect(ids("pasabahce") == [TWICE])
}

@Test func aTypoFindsItsNeighbours() {
    let found = index.search("lusomra").results
    for id in [SHOP, MEETING] {
        let r = found.first { $0.id == id }
        #expect(r?.tier == .near)
        #expect(r?.near == ["lusomar"])
    }
    #expect(ids("bacalahu").contains(COD))
}

@Test func aSpellingFromBeforeTheAgreementFindsANote() {
    #expect(ids("accoes") == [MEETING])
}

@Test func namesStartingWithTheWordsComeInCmdFsOrder() {
    let named = index.search("noe").results.filter { $0.tier == .named }.map(\.id)
    #expect(named == [NOELIA, NOEMI, NOEMI_BARE, NOEMI_SAYS])
    #expect(ids("noemia").first == NOEMI_BARE)
}

@Test func aWordPastTheStartIsInOrder() {
    #expect(index.search("sandoval").results.first { $0.id == NOEMI }?.tier == .inOrder)
    // "Reunião" holds "reunioes" only as another form of it: every word, never in order.
    let found = index.search("reunioes").results
    #expect(found.map(\.id) == [MEETING])
    #expect(found.first?.tier == .everyWord)
}

@Test func anOtherNameAloneFindsItsNode() {
    #expect(ids("nuno") == [NICKNAMED])
    // A code block is named by its other name; its own text names nothing.
    let consulta = index.search("consulta").results
    #expect(consulta.map(\.id) == [SNIPPET])
    #expect(consulta.first?.tier == .named)
    let select = index.search("select").results
    #expect(select.map(\.id) == [SNIPPET])
    #expect(select.first?.tier == .inOrder)
}

@Test func aTagsNameFindsTheNodesCarryingIt() {
    let found = index.search("colega").results
    #expect(found.first?.id == COLEGA)
    #expect(found.first?.tier == .named)
    #expect(found.dropFirst().map(\.id).sorted() == [NOELIA, NOEMI].sorted())
    #expect(found.dropFirst().allSatisfy { $0.tier == .tag })
}

@Test func theSectionsAreLeftOutAndTheCalendarFound() {
    for q in ["home", "calendar", "library", "tags", "october"] {
        #expect(ids(q) == [], "\(q)")
    }
    let year = index.search("2026").results
    #expect(year.map(\.id) == [YEAR, MONTH, DAY])
    #expect(year.map(\.tier) == [.exactly, .inOrder, .inOrder])
    // The month leads its tier though the row was edited later.
    let november = index.search("november").results
    #expect(november.map(\.id) == [MONTH, NOVROW])
    #expect(november.allSatisfy { $0.tier == .inOrder })
    for q in ["thursday", "2026-11-19"] {
        let day = index.search(q).results
        #expect(day.map(\.id) == [DAY], "\(q)")
        #expect(day.first?.tier == .inOrder, "\(q)")
    }
}

@Test func aLongListShowsFiftyOfItsTotal() {
    let found = index.search("nota")
    #expect(found.results.count == 50)
    // The 60 fillers and TWICE, whose "Notas" starts with "nota": shorter names first, then newer.
    #expect(found.total == 61)
    #expect(found.results.allSatisfy { $0.tier == .named })
    #expect(found.results.map(\.id) == (0...9).reversed().map(filler) + (20...59).reversed().map(filler))
}

@Test func eachResultHasTheDesktopsPathItsEndKept() {
    let day = dayTitle("2026-11-19")!
    for id in [SHOP, NAMED, TWICE, WEEKLY] { #expect(index.crumbs(of: id) == ["Home"]) }
    #expect(index.crumbs(of: NOELIA) == nil)
    #expect(index.crumbs(of: DAYROW) == ["Calendar", "2026", "November", day])
    #expect(index.crumbs(of: VALUE) == ["Home", "Weekly Lusomar (2 Mar)", "projecto"])
    #expect(index.crumbs(of: VALUE2) == ["Calendar", "2026", "November", day, "Ligar à Marta", "projecto"])

    #expect(SearchIndex.pathLine(index.crumbs(of: VALUE)!, limit: 42) == "Home › Weekly Lusomar (2 Mar) › projecto")
    let dayRow = index.crumbs(of: DAYROW)!
    #expect(SearchIndex.pathLine(dayRow, limit: 60) == dayRow.joined(separator: " › "))
    #expect(SearchIndex.pathLine(dayRow, limit: 42) == "… › November › " + day)
    let value2 = index.crumbs(of: VALUE2)!
    #expect(SearchIndex.pathLine(value2, limit: 60) == "… › " + day + " › Ligar à Marta › projecto")
    #expect(SearchIndex.pathLine(value2, limit: 42) == "… › Ligar à Marta › projecto")
    // The last two crumbs stay whatever their length, the line's head
    // truncation showing their end: a value under a long meeting title
    // names its meeting (your screenshots of 2026-11-20).
    let long = "A very long meeting title that runs well past the limit of the line"
    #expect(SearchIndex.pathLine(["Calendar", long], limit: 42) == "Calendar › " + long)
    #expect(SearchIndex.pathLine(["Calendar", "2026", "March", "Revisão do checkout Lusomar (23 Mar)", "projecto"], limit: 42)
        == "… › Revisão do checkout Lusomar (23 Mar) › projecto")
}
