import Foundation
import Testing
@testable import Aleph

// A node's own properties as a table under a Properties heading that folds (backlog #1892): the fold
// is kept for each place on its own, and starts open as the Mac's does.

private func defaults() -> UserDefaults {
    let name = "aleph-test-\(UUID().uuidString)"
    let d = UserDefaults(suiteName: name)!
    d.removePersistentDomain(forName: name)
    return d
}

@Test func aTableStartsOpenAndKeepsItsFold() {
    let d = defaults()
    let place = PropertiesFold.page("n1")
    #expect(!PropertiesFold.isFolded(place, in: d))
    PropertiesFold.set(place, folded: true, in: d)
    #expect(PropertiesFold.isFolded(place, in: d))
    // Kept: a second reader of the same store, as a relaunch is, finds it folded.
    #expect(PropertiesFold.isFolded(place, in: d))
    PropertiesFold.set(place, folded: false, in: d)
    #expect(!PropertiesFold.isFolded(place, in: d))
}

@Test func aNodeInTwoPlacesFoldsInTwo() {
    let d = defaults()
    // The page of a node, and the node's row on two pages, and twice on one: four places.
    let places = [
        PropertiesFold.page("n1"),
        PropertiesFold.row("0:n1", on: "p1"),
        PropertiesFold.row("0:n1", on: "p2"),
        PropertiesFold.row("1:n1", on: "p1"),
    ]
    #expect(Set(places).count == 4)
    PropertiesFold.set(places[1], folded: true, in: d)
    #expect(places.map { PropertiesFold.isFolded($0, in: d) } == [false, true, false, false])
    PropertiesFold.set(places[2], folded: true, in: d)
    PropertiesFold.set(places[1], folded: false, in: d)
    #expect(places.map { PropertiesFold.isFolded($0, in: d) } == [false, false, true, false])
}

@Test func aFieldTakesTheTintOfTheFirstTagThatBringsIt() throws {
    let json = """
    {"version":1,"writtenAt":0,"orgSha256":"","resultsSha256":"",
     "roots":{"home":"h","library":"h","calendar":"h","tags":"h","pinned":[]},"days":{},
     "tags":{"job":{"id":"t1","color":"teal","fields":[{"field":"stage"}]},
             "club":{"id":"t2","color":"red","fields":[{"field":"stage"},{"field":"dues"}]}},
     "fields":{"stage":{"name":"Stage","type":"free","multi":false},"dues":{"name":"Dues","type":"number","multi":false},"own":{"name":"Own","type":"free","multi":false}},
     "nodes":{"h":{"title":"Home","created":0,"updated":0,"tags":["job","club"],"fields":[{"field":"own","values":["x"]}]}}}
    """
    let s = try JSONDecoder().decode(GraphSnapshot.self, from: Data(json.utf8))
    let node = try #require(s.nodes["h"])
    #expect(FieldsView.tag(bringing: "stage", to: node, in: s) == "job")
    #expect(FieldsView.tag(bringing: "dues", to: node, in: s) == "club")
    #expect(FieldsView.tag(bringing: "own", to: node, in: s) == nil)
}
