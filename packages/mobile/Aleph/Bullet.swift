import SwiftUI

/// A row's bullet, the desktop's (`BulletShape.tsx`): a dot, a diamond for a
/// clone, a reference or a sole link, a line glyph for a search node, a tag
/// or a field's definition. A disc behind it says the row is closed with
/// something under it.
struct Bullet: View {
    enum Glyph: Equatable {
        case dot
        case diamond
        case search
        case formula
        case tag
        case field(type: String)
        case cycle
        /// A capture the Mac hasn't filed yet.
        case pending
        /// A plain value of a formula's list (FX6): the dot at two thirds of its size, in the
        /// faint ink, so a value reads as lighter than a node (the desktop's `.formula-value-row`).
        case value
    }

    let glyph: Glyph
    /// A tagged row's tint, in place of the ghost ink.
    var tint: Color?
    /// A row with several coloured tags: the ring its halo is drawn as, from
    /// 12 o'clock (`TagColors.halo`), in place of the one mixed tint.
    var haloStops: [Gradient.Stop]?
    var closedWithContent = false

    // The glyphs follow the text's size, as the desktop's em-sized bullet does.
    @ScaledMetric(relativeTo: .body) private var dot: CGFloat = 6
    @ScaledMetric(relativeTo: .body) private var disc: CGFloat = 16
    @ScaledMetric(relativeTo: .body) private var mark: CGFloat = 10

    var body: some View {
        ZStack {
            Circle()
                .fill(haloFill)
                .frame(width: disc, height: disc)
                .opacity(closedWithContent ? 0.3 : 0)
            switch glyph {
            case .dot:
                Circle().fill(solid).frame(width: dot, height: dot)
            case .diamond:
                Rectangle().fill(solid).frame(width: dot * 0.943, height: dot * 0.943).rotationEffect(.degrees(45))
            case .search:
                line("magnifyingglass")
            case .formula:
                // The desktop's f(x) (`FormulaGlyph`), one ink step up as the line glyphs are.
                FormulaGlyph()
                    .fill(tint ?? Ink.faint)
                    .frame(width: disc, height: disc)
            case .tag:
                line("tag")
            case .cycle:
                line("arrow.triangle.2.circlepath")
            case .pending:
                line("clock")
            case .value:
                Circle().fill(Ink.faint).frame(width: dot * 2 / 3, height: dot * 2 / 3)
            case .field(let type):
                switch type {
                case "number": Text("#").font(Face.text(size: mark + 1, weight: .medium)).foregroundStyle(Ink.faint)
                case "date": line("calendar")
                case "boolean": line("checkmark.circle")
                default: line("square.on.circle")
                }
            }
        }
        .frame(width: 20, height: 20)
    }

    private var solid: Color { tint ?? Ink.ghost }

    /// The halo's fill: the glyph's colour, or the ring through the row's tags'.
    /// SwiftUI's angle 0 is 3 o'clock; -90 starts the ring at the top.
    private var haloFill: AnyShapeStyle {
        guard let haloStops else { return AnyShapeStyle(solid) }
        return AnyShapeStyle(AngularGradient(stops: haloStops, center: .center, angle: .degrees(-90)))
    }

    private func line(_ symbol: String) -> some View {
        Image(systemName: symbol)
            .font(.system(size: mark, weight: .regular))
            .foregroundStyle(tint ?? Ink.faint)
    }
}

/// A task's box: 14 pt at the default text size, radius 4, continuous; ticked, filled with the accent.
struct TaskBox: View {
    let done: Bool

    @ScaledMetric(relativeTo: .body) private var side: CGFloat = 14

    var body: some View {
        ZStack {
            RoundedRectangle(cornerRadius: 4, style: .continuous)
                .fill(done ? Ink.accent : .clear)
            RoundedRectangle(cornerRadius: 4, style: .continuous)
                .strokeBorder(done ? Ink.accent : Ink.faint, lineWidth: 1.5)
            if done {
                Image(systemName: "checkmark")
                    .font(.system(size: side * 0.57, weight: .bold))
                    .foregroundStyle(Color(light: 0xffffff, dark: 0x14151c))
            }
        }
        .frame(width: side, height: side)
    }
}
