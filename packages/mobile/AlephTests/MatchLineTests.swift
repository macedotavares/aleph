import Foundation
import Testing
@testable import Aleph

// Where a search result's text starts (MatchLine.swift), held to the Mac's
// answers in `packages/shared/fixtures/match-line.json`, and the cut a row's
// links and site icons allow (docs/plans/m5-phone-search.md, step 3b).

/// A file in the repo, read from the Mac's disk: the simulator runs on it.
private func repoFile(_ path: String) throws -> Data {
    let root = URL(filePath: #filePath).deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent()
    return try Data(contentsOf: root.appending(path: path))
}

private struct Fixture: Decodable {
    struct Phrase: Decodable { let text: String; let query: String; let ranges: [[Int]] }
    struct Start: Decodable { let text: String; let query: String; let near: [String]?; let ranges: [[Int]]; let start: Int }
    let line: Int
    let before: Int
    let phrases: [Phrase]
    let starts: [Start]
}

private func fixture() throws -> Fixture {
    try JSONDecoder().decode(Fixture.self, from: try repoFile("shared/fixtures/match-line.json"))
}

private func pairs(_ ranges: [Range<Int>]) -> [[Int]] {
    ranges.map { [$0.lowerBound, $0.upperBound] }
}

/// A plain row: its text, nothing else.
private func plain(_ title: String, kind: String? = nil) -> SnapshotNode {
    SnapshotNode(
        title: title, runs: nil, kind: kind, note: nil, task: nil, closedAt: nil, created: 0, updated: 0,
        tags: nil, aliases: nil, fields: nil, rows: nil, results: nil, orphan: nil
    )
}

/// A row of runs, as the snapshot writes them: `SnapshotRun` decodes alone.
private func row(_ runs: [[String: String]]) throws -> SnapshotNode {
    let decoded = try JSONDecoder().decode([SnapshotRun].self, from: try JSONSerialization.data(withJSONObject: runs))
    return SnapshotNode(
        title: decoded.map(\.s).joined(), runs: decoded, kind: nil, note: nil, task: nil, closedAt: nil, created: 0, updated: 0,
        tags: nil, aliases: nil, fields: nil, rows: nil, results: nil, orphan: nil
    )
}

private func cut(_ node: SnapshotNode, _ query: String) -> Int {
    MatchLine.cut(node, query: query, ranges: SearchWords.matchRanges(node.title, query, []), line: 60, before: 16)
}

/// The text of each stretch a search marked.
private func markedText(_ a: AttributedString) -> [String] {
    a.runs.filter { $0.backgroundColor != nil }.map { String(a[$0.range].characters) }
}

private let linkRow: [[String: String]] = [
    ["t": "text", "s": "Na reunião de ontem, depois do almoço, falámos com "],
    ["t": "link", "s": "Marta Miranda Pereira", "id": "marta"],
    ["t": "text", "s": " e a Lusomar abre a loja."],
]
private let linkMatchRow: [[String: String]] = [
    ["t": "text", "s": "Uma frase comprida sobre o fornecedor, ver "],
    ["t": "link", "s": "Notas soltas das encomendas da Lusomar", "id": "notas"],
    ["t": "text", "s": " para os detalhes."],
]
private let webRow: [[String: String]] = [
    ["t": "text", "s": "Na reunião de ontem, depois do almoço, falámos com "],
    ["t": "web", "s": "Artigo do Público sobre o porto", "href": "https://www.publico.pt/porto"],
    ["t": "text", "s": " e a Lusomar responde."],
]
private let webMatchRow: [[String: String]] = [
    ["t": "text", "s": "Uma frase comprida sobre o fornecedor e o porto, "],
    ["t": "web", "s": "Artigo do Público sobre a Lusomar", "href": "https://www.publico.pt/porto"],
    ["t": "text", "s": " para ler."],
]
private let deferred = "Depois do fecho do mês, as faturas seguem para a contabilidade com uma semana. A Lusomar só abre a loja depois da feira."

@Test func thePhrasesAreTheMacs() throws {
    for c in try fixture().phrases {
        #expect(pairs(MatchLine.phraseRanges(c.text, c.query)) == c.ranges, "\(c.text)")
    }
}

@Test func theLineStartsAreTheMacs() throws {
    let f = try fixture()
    #expect(MatchLine.line == f.line)
    #expect(MatchLine.before == f.before)
    for c in f.starts {
        #expect(pairs(SearchWords.matchRanges(c.text, c.query, c.near ?? [])) == c.ranges, "\(c.text)")
        let ranges = c.ranges.map { $0[0]..<$0[1] }
        #expect(MatchLine.start(c.text, c.query, ranges, line: f.line, before: f.before) == c.start, "\(c.text)")
    }
}

@Test func theCountFollowsTheWidthAndTheTextSize() {
    #expect(MatchLine.budget(lines: 4, width: 334, size: 17) == 128)
    #expect(MatchLine.budget(lines: 2, width: 334, size: 13) == 84)
    #expect(MatchLine.budget(lines: 4, width: 334, size: 53) == 40)
    #expect(MatchLine.budget(lines: 4, width: 0, size: 17) == 60)
    #expect(MatchLine.lead(budget: 128) == 16)
    #expect(MatchLine.lead(budget: 40) == 10)
}

@Test func aMatchAtTheStartKeepsTheRowWhole() throws {
    let first = "Lusomar, o projecto antigo, que ficou parado quando a loja abriu e ninguém voltou a ele durante o verão inteiro."
    #expect(cut(plain(first), "lusomar") == 0)
    let long = try fixture().starts[2].text
    #expect(long.utf16.count == 440)
    #expect(cut(plain(long, kind: "code"), "lusomar") == 0)
}

@Test func aRowShorterThanItsLinesIsNeverCut() {
    #expect(cut(plain("Uma linha que termina no carácter sessenta com a ....Lusomar"), "lusomar") == 0)
    #expect(cut(plain("Uma linha que termina no carácter sessenta com a .....Lusomar"), "lusomar") == 34)
}

@Test func aMatchInTheMiddleOrAtTheEndStartsJustBeforeIt() throws {
    let middle = try fixture().starts[1].text
    #expect(middle.utf16.count == 189)
    #expect(cut(plain(middle), "lusomar") == 95)
    #expect(cut(plain("Uma linha longa sobre muitas coisas, com calma, antes de chegar ao fim onde diz Lusomar"), "lusomar") == 64)
}

@Test func aCutInsideALinkMovesPastItOrToItsStart() throws {
    let past = try row(linkRow)
    #expect(MatchLine.start(past.title, "lusomar", SearchWords.matchRanges(past.title, "lusomar")) == 57)
    #expect(cut(past, "lusomar") == 73)
    let inside = try row(linkMatchRow)
    #expect(MatchLine.start(inside.title, "lusomar", SearchWords.matchRanges(inside.title, "lusomar")) == 56)
    #expect(cut(inside, "lusomar") == 43)
}

@Test func aSitesIconStaysWithItsLink() throws {
    let past = try row(webRow)
    #expect(MatchLine.start(past.title, "lusomar", SearchWords.matchRanges(past.title, "lusomar")) == 69)
    #expect(cut(past, "lusomar") == 83)
    let inside = try row(webMatchRow)
    #expect(MatchLine.start(inside.title, "lusomar", SearchWords.matchRanges(inside.title, "lusomar")) == 59)
    #expect(cut(inside, "lusomar") == 49)
}

@Test func severalMatchesStartBeforeThePhraseOrBeforeTheFirst() {
    let text = "Uma reunião longa com a equipa inteira sobre o calendário do ano, e depois as Reuniões de equipa"
    #expect(cut(plain(text), "reunioes de equipa") == 61)
    #expect(cut(plain(deferred), "loja lusomar") == 63)
}

/// Each piece as the test reads it: a text's characters, or an icon's address.
private func shape(_ pieces: [RowText.Piece]) -> [String] {
    pieces.map { piece in
        switch piece {
        case .text(let a): String(a.characters)
        case .icon(let href): "icon:\(href)"
        }
    }
}

@Test func aCutRowDrawsFromAnEllipsisItsLinksWhole() throws {
    let inside = RowText.pieces(of: try row(webMatchRow), tags: [:], marks: [75..<82], from: 49)
    #expect(shape(inside) == ["…", "icon:https://www.publico.pt/porto", "Artigo do Público sobre a Lusomar", " para ler."])
    if inside.count == 4, case .text(let link) = inside[2] { #expect(markedText(link) == ["Lusomar"]) }

    let past = try row(webRow)
    let pieces = RowText.pieces(of: past, tags: [:], marks: [87..<94], from: 83)
    #expect(!pieces.contains { if case .icon = $0 { true } else { false } })
    #expect(String(RowText.string(of: past, tags: [:], marks: [87..<94], from: 83).characters) == "…e a Lusomar responde.")

    let link = try row(linkRow)
    #expect(String(RowText.string(of: link, tags: [:], from: 73).characters) == "…e a Lusomar abre a loja.")
}

@Test func aCutKeepsEveryLaterMarkOnItsLetters() throws {
    let cut = RowText.string(of: plain(deferred), tags: [:], marks: [81..<88, 99..<103], from: 63)
    #expect(String(cut.characters) == "…com uma semana. A Lusomar só abre a loja depois da feira.")
    #expect(markedText(cut) == ["Lusomar", "loja"])
    for node in [plain(deferred), try row(linkRow), try row(webRow), try row(webMatchRow)] {
        #expect(RowText.pieces(of: node, tags: [:], marks: [], from: 0) == RowText.pieces(of: node, tags: [:]))
    }
}

@Test func aCutNoteKeepsItsMatch() {
    let note = "Ligar ao fornecedor antes de sexta, confirmar as quantidades do pedido e depois avisar a Lusomar do prazo."
    let marked = RowText.marked(note, [89..<96], from: 73)
    #expect(String(marked.characters) == "…depois avisar a Lusomar do prazo.")
    #expect(markedText(marked) == ["Lusomar"])
    #expect(MatchLine.start(note, "lusomar", SearchWords.matchRanges(note, "lusomar")) == 73)
}
