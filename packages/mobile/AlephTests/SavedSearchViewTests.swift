import Foundation
import Testing
@testable import Aleph

// A saved search's results as the Mac shows them (backlog #1778): each result's path
// above it when the search shows paths, the values of the fields its view shows, and
// the view chip in the Mac's words (`ViewChip.tsx`, `RowDetails.tsx`). The snapshot's
// side is held by the desktop's `snapshot-view.test.ts`, which checks these rules
// against the paths and values the Mac draws.

private let favorites = SearchIndex.favoritesId

/// An invented garden: #job rows in a bed under Home, a hedge the Library holds alone,
/// a shed in the Library and pinned, a pot pinned and kept in the shed's corner, and a
/// search for the jobs set to `view`, with Stage, Due and Owner among the fields.
private func garden(view: String? = nil, layout: String? = nil) throws -> GraphSnapshot {
    let viewKey = view.map { #","view":\#($0)"# } ?? ""
    let layoutKey = layout.map { #","layout":"\#($0)""# } ?? ""
    let json = """
    {"version":1,"writtenAt":0,"orgSha256":"","resultsSha256":"",
     "roots":{"home":"home","library":"lib","calendar":"cal","tags":"tags","pinned":["shed","pot"]},"days":{},"tags":{},
     "fields":{"stage":{"name":"Stage","type":"free","multi":false},
               "due":{"name":"Due","type":"date","multi":false,"dateShow":"day"},
               "owner":{"name":"Owner","type":"free","multi":true},
               "blank":{"name":" ","type":"free","multi":false},
               "watered":{"name":"Watered","type":"boolean","multi":false}},
     "nodes":{
       "\(SearchIndex.rootId)":{"title":"Root","created":0,"updated":0,"rows":[{"id":"home"},{"id":"lib"},{"id":"cal"},{"id":"tags"},{"id":"\(favorites)"}]},
       "home":{"title":"Home","created":1,"updated":1,"rows":[{"id":"garden"},{"id":"jobs"}]},
       "lib":{"title":"Library","created":1,"updated":1,"rows":[{"id":"hedge"},{"id":"shed"}]},
       "cal":{"title":"Calendar","created":1,"updated":1},
       "tags":{"title":"Tags","created":1,"updated":1},
       "\(favorites)":{"title":"Favorites","created":1,"updated":1,"rows":[{"id":"shed"},{"id":"pot"}]},
       "garden":{"title":"Garden","created":2,"updated":2,"rows":[{"id":"beds"}]},
       "beds":{"title":"Beds","created":3,"updated":3,"rows":[{"id":"beans"},{"id":"roses"}]},
       "beans":{"title":"Plant the beans","created":4,"updated":4,"task":"todo",
                "fields":[{"field":"stage","values":["doing"]},{"field":"due","values":["2026-10-08"]},{"field":"owner","values":["ana","Rui"]}]},
       "roses":{"title":"Water the roses","created":5,"updated":5,"fields":[{"field":"due","values":["d1"]},{"field":"blank","values":["  "]}]},
       "hedge":{"title":"Trim the hedge","created":6,"updated":6},
       "shed":{"title":"Fix the shed","created":7,"updated":7,"rows":[{"id":"corner"}]},
       "corner":{"title":"The corner","created":8,"updated":8,"rows":[{"id":"pot"}]},
       "pot":{"title":"Repot the fern","created":9,"updated":9},
       "doing":{"title":"Doing","created":10,"updated":10},
       "ana":{"title":"Ana","created":10,"updated":10},
       "d1":{"title":"Thursday, 1 October 2026","date":"2026-10-01","created":10,"updated":10},
       "jobs":{"title":"Jobs","kind":"search","created":11,"updated":11,"results":["beans","roses","hedge","shed","pot"]\(viewKey)\(layoutKey)}
     }}
    """
    return try JSONDecoder().decode(GraphSnapshot.self, from: Data(json.utf8))
}

private func chip(_ view: String?, layout: String? = nil) throws -> SavedSearchView.Chip? {
    let s = try garden(view: view, layout: layout)
    return SavedSearchView.chip(of: try #require(s.nodes["jobs"]), in: s)
}

@Test func aSearchsViewDecodesAndASnapshotFromBeforeItHasNone() throws {
    let s = try garden(view: #"{"sort":{"by":"field","field":"due","desc":true},"group":"stage","hideDone":true,"show":["stage","due"],"paths":true}"#)
    #expect(s.nodes["jobs"]?.view == SnapshotView(
        sort: .init(by: "field", field: "due", desc: true), group: "stage", hideDone: true, show: ["stage", "due"], paths: true
    ))
    #expect(try garden().nodes["jobs"]?.view == nil)
}

@Test func aResultShowsTheViewsFieldsOrElseTheSortsField() {
    #expect(SavedSearchView.shownFields(nil) == [])
    #expect(SavedSearchView.shownFields(SnapshotView(sort: .init(by: "text"))) == [])
    #expect(SavedSearchView.shownFields(SnapshotView(sort: .init(by: "field", field: "due"))) == ["due"])
    #expect(SavedSearchView.shownFields(SnapshotView(sort: .init(by: "field", field: "due"), show: ["stage", "owner"])) == ["stage", "owner"])
    // Sorted by a field and set to show none.
    #expect(SavedSearchView.shownFields(SnapshotView(sort: .init(by: "field", field: "due"), show: [])) == [])
    // A sort by a field in the trash names none.
    #expect(SavedSearchView.shownFields(SnapshotView(sort: .init(by: "field"))) == [])
}

@Test func theChipNamesTheViewInTheMacsWords() throws {
    #expect(try chip(#"{"sort":{"by":"created","desc":true},"paths":true}"#) == .init(
        words: "Created ↓ · Paths",
        said: "Sorted by date created, newest first. Each result shows its path above it."
    ))
    #expect(try chip(#"{"sort":{"by":"text"},"group":"stage","hideDone":true,"show":["stage","due","owner"]}"#) == .init(
        words: "Text ↑ · By Stage · Done hidden · Shows Stage, Due, Owner",
        said: "Sorted by text, A to Z. Grouped by Stage. Done tasks are hidden. Each node shows Stage, Due and Owner at the end of its line."
    ))
    #expect(try chip(#"{"sort":{"by":"field","field":"due"}}"#)?.words == "Due ↑")
    #expect(try chip(#"{"sort":{"by":"field","field":"due","desc":true}}"#)?.said == "Sorted by Due, high to low.")
    #expect(try chip(#"{"sort":{"by":"edited"}}"#)?.said == "Sorted by date edited, oldest first.")
    // A field with no name, or in the trash, as the Mac names one.
    #expect(try chip(#"{"sort":{"by":"field"},"show":["blank"]}"#)?.words == "a property ↑ · Shows a property")
    // The layout first, when the phone draws it; a sort key this phone doesn't know left out.
    #expect(try chip(#"{"sort":{"by":"size"}}"#, layout: "document")?.words == "Document")
    #expect(try chip(nil, layout: "cards") == nil)
    #expect(try chip(#"{"show":[]}"#) == nil)
    // Only a search's view is named: a list's chip is its filter's line.
    let s = try garden(view: #"{"paths":true}"#)
    #expect(SavedSearchView.chip(of: try #require(s.nodes["garden"]), in: s) == nil)
}

@Test func aResultShowsItsValuesInTheShownFieldsAsTheMacsRowDetails() throws {
    let s = try garden()
    let beans = try #require(s.nodes["beans"]), roses = try #require(s.nodes["roses"]), hedge = try #require(s.nodes["hedge"])
    let october8 = try #require(DateLabel.text("2026-10-08", show: .day))
    let october1 = try #require(DateLabel.text("2026-10-01", show: .day))
    // An option by its text, a date written as text by its label, a field's values joined by commas.
    #expect(SavedSearchView.details(of: beans, fields: ["stage", "due", "owner"], in: s) == "Doing · \(october8) · Ana, Rui")
    // In the view's order; a Date value's node by its field's Show; a blank value and a field with none left out.
    #expect(SavedSearchView.details(of: roses, fields: ["owner", "blank", "due"], in: s) == october1)
    #expect(SavedSearchView.details(of: hedge, fields: ["stage", "due"], in: s) == nil)
    // A field the snapshot doesn't list shows nothing, as the Mac's shows nothing for one in the trash.
    #expect(SavedSearchView.details(of: beans, fields: ["gone", "stage"], in: s) == "Doing")
}

@Test func aSearchsRowsKnowTheSearchTheyAreResultsOf() throws {
    let s = try garden(view: #"{"paths":true}"#)
    let rows = Outline.rows(of: "home", in: s, open: ["/1:jobs", "/0:garden"])
    #expect(rows.filter { $0.resultOf == "jobs" }.map(\.node) == ["beans", "roses", "hedge", "shed", "pot"])
    #expect(rows.first { $0.node == "garden" }?.resultOf == nil)
    #expect(rows.first { $0.node == "beds" }?.resultOf == nil)
}

@Test func aResultsPathWalksThroughALibraryAndFavoritesLastAndNamesNeither() throws {
    let index = SearchIndex.build(try garden())
    #expect(index.crumbs(of: "beans") == ["Home", "Garden", "Beds"])
    // In the Library alone, and in the Library and pinned: the path is the Library alone, which draws nothing.
    #expect(index.crumbs(of: "hedge") == nil)
    #expect(index.crumbs(of: "shed") == nil)
    // Pinned and kept under a node of the Library: its place, never Favorites.
    #expect(index.crumbs(of: "pot") == ["Library", "Fix the shed", "The corner"])
}

@Test func aLongPathKeepsItsLastCrumbsWhole() {
    #expect(SavedSearchView.pathLines(["Home", "Garden"]) == ["Home › Garden"])
    #expect(SavedSearchView.pathLines(["Home", "Garden", "Beds", "North"]) == [
        "Home › Garden › Beds › North",
        "… › Garden › Beds › North",
        "… › Beds › North",
    ])
}

// Group headings (backlog #1792), as the Mac's `groupOf` and `GroupHead` make them.

private func entries(_ ids: [String], parent: String = "", resultOf: String? = "jobs") -> [GroupHeads.Entry] {
    ids.enumerated().map { .init(id: "\(parent)/\($0):\($1)", node: $1, parent: parent, resultOf: resultOf) }
}

@Test func aHeadingFallsBeforeTheFirstResultAndWhereTheValueChanges() throws {
    let s = try garden(view: #"{"group":"stage"}"#)
    let list = entries(["beans", "roses", "hedge", "shed", "pot"])
    let heads = GroupHeads.headings(of: list, in: s)
    // Beans hold Stage "doing", a node; the other four hold none and stand in one group.
    #expect(heads.keys.sorted() == [list[0].id, list[1].id])
    #expect(heads[list[0].id] == .init(key: "doing", label: "Doing", node: "doing"))
    #expect(heads[list[1].id] == .init(key: "", label: "No Stage", node: nil))
}

@Test func aSearchWithNoGroupHasNoHeadings() throws {
    let s = try garden(view: #"{"sort":{"by":"text"}}"#)
    #expect(GroupHeads.headings(of: entries(["beans", "roses"]), in: s).isEmpty)
    #expect(GroupHeads.headings(of: entries(["beans"], resultOf: nil), in: s).isEmpty)
}

@Test func aNodeValueHeadsAsItsNodeAndAMultiValueFieldGroupsByItsFirstValue() throws {
    let s = try garden(view: #"{"group":"owner"}"#)
    let heads = GroupHeads.headings(of: entries(["beans", "roses"]), in: s)
    #expect(heads["/0:beans"] == .init(key: "ana", label: "Ana", node: "ana"))
    #expect(heads["/1:roses"]?.label == "No Owner")
}

@Test func aDatesHeadingReadsAsTheFieldsLabelAndGroupsAsText() throws {
    let s = try garden(view: #"{"group":"due"}"#)
    let beans = try #require(s.nodes["beans"])
    let roses = try #require(s.nodes["roses"])
    // A date typed as text reads as its field's Show setting; a date node reads as its text and opens nothing.
    let typed = GroupHeads.heading(of: beans, field: "due", in: s)
    #expect(typed.node == nil)
    #expect(typed.label == DateLabel.text("2026-10-08", show: .day))
    #expect(typed.key == "text:" + typed.label)
    let node = GroupHeads.heading(of: roses, field: "due", in: s)
    let label = try #require(DateLabel.text("2026-10-01", show: .day))
    #expect(node == .init(key: "text:" + label, label: label, node: nil))
}

@Test func aFieldWithNoNameSaysNoValueAndEachListHeadsItsOwnFirstResult() throws {
    let s = try garden(view: #"{"group":"blank"}"#)
    #expect(GroupHeads.heading(of: try #require(s.nodes["hedge"]), field: "blank", in: s).label == "No value")
    // Results of an open search row stand in their own list: a heading for it, none carried over.
    let list = entries(["beans", "hedge"]) + entries(["hedge"], parent: "/0:jobs")
    let heads = GroupHeads.headings(of: list, in: s)
    #expect(heads.count == 2)
    #expect(heads["/0:beans"]?.label == "No value")
    #expect(heads["/0:jobs/0:hedge"]?.label == "No value")
    #expect(heads["/1:hedge"] == nil)
}

@Test func aYesNoValueReadsYesOrNoInAHeadingAndAShownField() throws {
    let s = try garden()
    #expect(SavedSearchView.text(of: "true", field: "watered", in: s) == "Yes")
    #expect(SavedSearchView.text(of: "false", field: "watered", in: s) == "No")
}
