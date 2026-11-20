import Foundation
import Testing
@testable import Aleph

// The search rule's port (SearchWords.swift) held to the cases the desktop's
// rule answers, `packages/shared/fixtures/search-words.json`: a case the two
// answer differently fails here.

/// A file in the repo, read from the Mac's disk: the simulator runs on it.
private func repoFile(_ path: String) throws -> Data {
    let root = URL(filePath: #filePath).deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent()
    return try Data(contentsOf: root.appending(path: path))
}

private struct Fixture: Decodable {
    struct Words: Decodable { let text: String; let words: [String] }
    struct Match: Decodable { let text: String; let query: String; let match: Bool }
    struct Variants: Decodable { let word: String; let variants: [String] }
    struct Kind: Decodable { let text: String; let query: String; let kind: Int? }
    struct Ranked: Decodable {
        struct Item: Decodable, Equatable { let item: String; let match: Int? }
        let items: [String]
        let query: String
        let ranked: [Item]
    }
    struct Marks: Decodable { let text: String; let query: String; let near: [String]?; let ranges: [[Int]] }

    let words: [Words]
    let matches: [Match]
    let variants: [Variants]
    let kinds: [Kind]
    let ranked: [Ranked]
    let marks: [Marks]
}

private func fixture() throws -> Fixture {
    try JSONDecoder().decode(Fixture.self, from: try repoFile("shared/fixtures/search-words.json"))
}

@Test func theRuleCutsATextIntoTheFixturesWords() throws {
    for c in try fixture().words {
        #expect(SearchWords.searchWords(c.text) == c.words, "\(c.text)")
    }
}

@Test func theRuleFindsWhatTheFixtureSays() throws {
    for c in try fixture().matches {
        #expect(SearchWords.matchesWords(SearchWords.searchWords(c.text), SearchWords.typedWords(c.query)) == c.match, "\"\(c.query)\" in \"\(c.text)\"")
    }
}

@Test func theRuleGivesEachWordTheFixturesOtherForms() throws {
    for c in try fixture().variants {
        #expect(SearchWords.wordVariants(c.word).sorted { $0.utf8.lexicographicallyPrecedes($1.utf8) } == c.variants, "\(c.word)")
    }
}

@Test func theRuleReadsHowATextAnswersAsTheFixtureSays() throws {
    for c in try fixture().kinds {
        let kind = SearchWords.wordMatchOf(SearchWords.searchWords(c.text), SearchWords.typedWords(c.query))?.rawValue
        #expect(kind == c.kind, "\"\(c.query)\" in \"\(c.text)\"")
    }
}

@Test func theRuleRanksAListAsTheFixtureSays() throws {
    for c in try fixture().ranked {
        let ranked = SearchWords.rankByWords(c.items, c.query, { $0 }).map { Fixture.Ranked.Item(item: $0.item, match: $0.match?.rawValue) }
        #expect(ranked == c.ranked, "\(c.query)")
    }
}

@Test func theRuleMarksATextWhereTheFixtureSays() throws {
    for c in try fixture().marks {
        let ranges = SearchWords.matchRanges(c.text, c.query, c.near ?? []).map { [$0.lowerBound, $0.upperBound] }
        #expect(ranges == c.ranges, "\"\(c.query)\" in \"\(c.text)\"")
    }
}

@Test func eachWordKeepsWhereItStandsInUTF16() {
    let text = "Zé, a Reunião"
    let units = Array(text.utf16)
    let words = SearchWords.wordsAt(text).map { String(decoding: units[$0.start..<$0.end], as: UTF16.self) }
    #expect(words == ["Zé", "a", "Reunião"])
}
