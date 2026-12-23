import SwiftUI

// A tag chip's ground, drawn as the desktop's chip (`.block-tag--readonly`
// in primitives.css): a rounded rectangle round the icon and the name, with
// their padding. The chip stays text, so it wraps with the row, grows with
// Dynamic Type, and VoiceOver reads it; the ground is drawn under it by
// `TagChipGrounds`, since an attributed string's background can have
// neither padding nor round corners (backlog #1777).

/// Which chip a stretch of text belongs to, and its ground's colour: the
/// index keeps two chips of one colour side by side apart.
nonisolated struct TagChip: TextAttribute, Sendable {
    let index: Int
    let ground: Color
}

/// The chip's mark in an attributed string, which `RowText.chipText` turns
/// into `TagChip` on the text it makes.
nonisolated enum TagChipKey: AttributedStringKey {
    typealias Value = TagChip
    static let name = "AlephTagChip"
}

/// Draws each chip's ground on its line, then the text: the chip's text
/// raised so its middle sits on the line's middle, and the ground centred
/// on it.
nonisolated struct TagChipGrounds: TextRenderer {
    /// The desktop's chip at its 12 px caption: 19 px tall, its corners 7 px.
    static let height: CGFloat = 19 / 12
    static let radius: CGFloat = 7 / 12
    /// Geist's line, ascent and descent, in ems (`Fonts/Geist-Variable.ttf`):
    /// a chip's runs give their size by it, and the tag icon's font has the same line.
    static let geistLine: CGFloat = 1.3
    /// The chip's middle above its baseline, in ems: between the middle of
    /// a lowercase name's ink (half Geist's x-height, 0.265, where the tag
    /// icon centres too) and the middle of a name in digits or capitals
    /// (0.36, where the desktop centres the name, its icon a pixel low).
    /// Measured from the simulator's pixels, the chip's text at 14 pt, the
    /// icon, a lowercase name and a name in digits each sit within 0.75 pt of
    /// the ground's middle.
    static let middle: CGFloat = 0.30

    /// Room past the text's frame: a chip on a line of its own is taller than its line.
    var displayPadding: EdgeInsets { EdgeInsets(top: 6, leading: 0, bottom: 6, trailing: 0) }

    func draw(layout: Text.Layout, in ctx: inout GraphicsContext) {
        for line in layout {
            let bounds = line.typographicBounds
            // The line's middle: for Geist, its capitals' and digits' middle.
            let middle = bounds.origin.y - (bounds.ascent - bounds.descent) / 2
            let runs = line.map { (chip: $0[TagChip.self], bounds: $0.typographicBounds) }
            var lift: [Int: CGFloat] = [:]
            for g in Self.grounds(runs.map { ($0.chip, $0.bounds.rect) }) {
                let size = runs.filter { $0.chip == g.chip }.map { ($0.bounds.ascent + $0.bounds.descent) / Self.geistLine }.max() ?? 0
                let rect = Self.ground(across: g.rect, size: size, middle: middle)
                ctx.fill(Path(roundedRect: rect, cornerRadius: Self.radius * size, style: .continuous), with: .color(g.chip.ground))
                lift[g.chip.index] = middle - (bounds.origin.y - Self.middle * size)
            }
            for run in line {
                if let chip = run[TagChip.self], let dy = lift[chip.index] {
                    var raised = ctx
                    raised.translateBy(x: 0, y: dy)
                    raised.draw(run)
                } else {
                    ctx.draw(run)
                }
            }
        }
    }

    /// One line's chips: the runs each chip marks, joined into one
    /// rectangle, in the order of their first run.
    static func grounds(_ runs: [(TagChip?, CGRect)]) -> [(chip: TagChip, rect: CGRect)] {
        var out: [(chip: TagChip, rect: CGRect)] = []
        for case let (chip?, rect) in runs {
            if let i = out.firstIndex(where: { $0.chip == chip }) {
                out[i].rect = out[i].rect.union(rect)
            } else {
                out.append((chip, rect))
            }
        }
        return out
    }

    /// A chip's ground: across its runs, the desktop's height at the chip's
    /// text size, centred on `middle`.
    static func ground(across runs: CGRect, size: CGFloat, middle: CGFloat) -> CGRect {
        let height = Self.height * size
        return CGRect(x: runs.minX, y: middle - height / 2, width: runs.width, height: height)
    }
}

nonisolated extension RowText {
    /// Text from an attributed string whose chips carry `TagChipKey`: each
    /// chip's text marked with its `TagChip`, for `TagChipGrounds` to draw.
    static func chipText(_ a: AttributedString) -> Text {
        let runs = a.runs[TagChipKey.self]
        guard runs.contains(where: { $0.0 != nil }) else { return Text(a) }
        return runs.reduce(Text(verbatim: "")) { out, run in
            var part = AttributedString(a[run.1])
            part[TagChipKey.self] = nil
            let text = Text(part)
            return run.0.map { Text("\(out)\(text.customAttribute($0))") } ?? Text("\(out)\(text)")
        }
    }
}
