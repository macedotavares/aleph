import Foundation
import Testing
@testable import Aleph

// The lines under a page's title: "Also" the node's other names, and "Made in" its place (backlog #1776).

private func snapshot() throws -> GraphSnapshot {
    let json = """
    {"version":1,"writtenAt":0,"orgSha256":"","resultsSha256":"","roots":{"home":"a","library":"a","calendar":"a","tags":"a","pinned":[]},
     "days":{},"tags":{},"fields":{},"nodes":{
      "a":{"title":"Ana","created":0,"updated":0,"aliases":["Anna","","A."],"madeAt":"p"},
      "b":{"title":"Plain","created":0,"updated":0},
      "c":{"title":"Lost","created":0,"updated":0,"madeAt":"gone"},
      "p":{"title":"Harbour","created":0,"updated":0}}}
    """
    return try JSONDecoder().decode(GraphSnapshot.self, from: Data(json.utf8))
}

@Test func otherNamesKeepTheirOrderAndLeaveOutEmptyOnes() throws {
    let s = try snapshot()
    #expect(PageLines.otherNames(of: try #require(s.nodes["a"])) == ["Anna", "A."])
    #expect(PageLines.otherNames(of: try #require(s.nodes["b"])).isEmpty)
}

@Test func theAlsoLineReadsAlsoThenTheNamesSeparatedByDots() {
    #expect(PageLines.alsoWords(["Anna", "A."]) == "Also  Anna  ·  A.")
    #expect(PageLines.alsoWords(["Anna"]) == "Also  Anna")
}

@Test func madeInNamesThePlaceWhenTheSnapshotHoldsIt() throws {
    let s = try snapshot()
    let place = try #require(PageLines.madeIn(try #require(s.nodes["a"]), in: s))
    #expect(place.id == "p" && place.name == "Harbour")
    #expect(PageLines.madeIn(try #require(s.nodes["b"]), in: s) == nil)
    #expect(PageLines.madeIn(try #require(s.nodes["c"]), in: s) == nil)
}
