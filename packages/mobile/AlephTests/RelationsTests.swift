import Foundation
import Testing
@testable import Aleph

// A page's relations: "Tagged with this" and "Held by", worked out from the snapshot (backlog #1775).

/// Tags `person` (extends `being`) and `being`; `person` gives field `age` through its Fields row.
/// `a` carries person (edited at 5), `b` carries being (7), `c` carries none; `a` and `c` hold `age`, and `c` holds `city` too.
private func snapshot() throws -> GraphSnapshot {
    func n(_ title: String, updated: Int = 0, extra: String = "") -> String { "{\"title\":\"\(title)\",\"created\":0,\"updated\":\(updated)\(extra)}" }
    let json = """
    {"version":1,"writtenAt":0,"orgSha256":"","resultsSha256":"","roots":{"home":"a","library":"a","calendar":"a","tags":"a","pinned":[]},
     "days":{},"tags":{"person":{"id":"tp","extends":["being"]},"being":{"id":"tb"}},
     "fields":{"age":{"name":"age","type":"number","multi":false},"city":{"name":"city","type":"free","multi":false}},
     "nodes":{
      "tp":\(n("person", extra: ",\"rows\":[{\"id\":\"fs\"}]")),
      "fs":\(n("Fields", extra: ",\"kind\":\"fields\",\"rows\":[{\"id\":\"age\"}]")),
      "tb":\(n("being")),
      "age":\(n("age")), "city":\(n("city")),
      "a":\(n("Zed", updated: 5, extra: ",\"tags\":[\"person\"],\"fields\":[{\"field\":\"age\",\"values\":[\"3\"]}]")),
      "b":\(n("Bea", updated: 7, extra: ",\"tags\":[\"being\"]")),
      "c":\(n("Cy", updated: 9, extra: ",\"fields\":[{\"field\":\"age\",\"values\":[\"4\"]},{\"field\":\"city\",\"values\":[\"Faro\"]},{\"field\":\"age\",\"values\":[]}]")),
      "d":\(n("Al", updated: 1, extra: ",\"fields\":[{\"field\":\"age\",\"values\":[\"9\"]}]"))}}
    """
    return try JSONDecoder().decode(GraphSnapshot.self, from: Data(json.utf8))
}

@Test func aTagsCarriersIncludeThoseOfTheTagsExtendingItNewestEditFirst() throws {
    let tagged = Derived.tagged(in: try snapshot())
    #expect(tagged["being"] == ["b", "a"])
    #expect(tagged["person"] == ["a"])
}

@Test func aTagThatExtendsItselfIsWalkedOnce() throws {
    let s = try JSONDecoder().decode(GraphSnapshot.self, from: Data("""
    {"version":1,"writtenAt":0,"orgSha256":"","resultsSha256":"","roots":{"home":"a","library":"a","calendar":"a","tags":"a","pinned":[]},
     "days":{},"tags":{"x":{"id":"tx","extends":["y"]},"y":{"id":"ty","extends":["x"]}},"fields":{},
     "nodes":{"a":{"title":"A","created":0,"updated":0,"tags":["x"]}}}
    """.utf8))
    #expect(Derived.lineage(of: "x", in: s) == ["x", "y"])
    #expect(Derived.tagged(in: s)["y"] == ["a"])
}

@Test func aFieldIsHeldByTheNodesWithAValueAndNoTagGivingIt() throws {
    let held = Derived.held(in: try snapshot())
    // `a` is tagged person, which gives age, so it is left out; Al and Cy hold it ad hoc, by name.
    #expect(held["age"] == ["d", "c"])
    #expect(held["city"] == ["c"])
}

@Test func aTagGivesTheFieldsOfTheTagsItExtends() throws {
    let s = try snapshot()
    #expect(Derived.givenFields(by: "person", in: s) == ["age"])
    #expect(Derived.givenFields(by: "being", in: s).isEmpty)
}
