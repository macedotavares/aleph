import Foundation
import Testing
@testable import Aleph

// A formula row on the phone (docs/plans/fx2-formula-rows.md, 2.10): the Mac
// works out each value and the snapshot carries it. The fixture is the
// desktop's contract; the rows below are the invented household budget in it.

private func fixture() throws -> GraphSnapshot {
    let root = URL(filePath: #filePath).deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent()
    let data = try Data(contentsOf: root.appending(path: "shared/fixtures/snapshot.json"))
    return try JSONDecoder().decode(GraphSnapshot.self, from: data)
}

private func formulaRow(_ snapshot: GraphSnapshot, _ title: String) -> SnapshotNode {
    snapshot.nodes.values.first { $0.title == title }!
}

@Test func aNamedFormulaShowsItsNameAndValue() throws {
    let snapshot = try fixture()
    let monthly = formulaRow(snapshot, "Monthly =SUM(CHILDREN)")
    #expect(monthly.kind == "formula")
    #expect(FormulaRest.parts(monthly.formula!) == ["Monthly", "965"])
    #expect(FormulaRest.parts(formulaRow(snapshot, "Yearly =[[Monthly]]*12").formula!) == ["Yearly", "11\u{202F}580"])
}

@Test func aFormulaInErrorShowsItsTokenAndWords() throws {
    let snapshot = try fixture()
    let loop = FormulaRest.parts(formulaRow(snapshot, "Loop A =[[Loop B]]").formula!)
    #expect(loop == ["Loop A", "#REF!", "This formula reads its own value, through the formulas it links."])
    // No name: the error alone.
    #expect(FormulaRest.parts(formulaRow(snapshot, "=1/0").formula!) == ["#DIV/0!", "This formula divides by zero."])
}

@Test func aNodeWithNoFormulaShowsItsTitle() throws {
    let snapshot = try fixture()
    let plain = formulaRow(snapshot, "45")
    #expect(plain.kind == nil)
    #expect(plain.formula == nil)
    #expect(Outline.hasContent(plain) == false)
}

@Test func theBudgetsRowsAreAllInTheSnapshot() throws {
    let snapshot = try fixture()
    let formulas = snapshot.nodes.values.filter { $0.kind == "formula" }
    #expect(formulas.count == 7)
    #expect(formulas.allSatisfy { $0.formula != nil })
}
