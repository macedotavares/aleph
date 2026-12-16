import SwiftUI

/// A formula row at rest (docs/plans/fx2-formula-rows.md, 2.6 and 2.10): its
/// name and its value, or the value alone when it has no name, or an error's
/// token with its words. The Mac worked the value out and the snapshot
/// carries it; the phone works out none. A formula the Mac hasn't worked out
/// yet has no `formula` and shows its title, as any row.
struct FormulaRest: View {
    let formula: SnapshotFormula
    var font: Font = Face.text(.body)

    @ScaledMetric(relativeTo: .body) private var space3: CGFloat = 12
    @ScaledMetric(relativeTo: .body) private var space2: CGFloat = 8

    var body: some View {
        HStack(alignment: .firstTextBaseline, spacing: 0) {
            if let name = formula.name {
                Text(name).foregroundStyle(Ink.ink)
                if formula.error == nil {
                    // The faint `=` the Mac draws between a name and its value (backlog #1511); no screen reader reads it.
                    Spacer().frame(width: space2)
                    Text("=").foregroundStyle(Ink.faint).accessibilityHidden(true)
                }
                Spacer().frame(width: space3)
            }
            if let error = formula.error {
                Text(error.token).foregroundStyle(Ink.danger)
                Spacer().frame(width: space2)
                Text(error.words).foregroundStyle(Ink.muted).fixedSize(horizontal: false, vertical: true)
            } else {
                Text(formula.value ?? "").monospacedDigit().foregroundStyle(Ink.ink)
            }
        }
        .font(font)
    }

    /// What the row shows, in reading order, for the tests: the name, the value or the error's token and words.
    static func parts(_ formula: SnapshotFormula) -> [String] {
        var out: [String] = []
        if let name = formula.name { out.append(name) }
        if let error = formula.error { out += [error.token, error.words] } else { out.append(formula.value ?? "") }
        return out
    }
}
