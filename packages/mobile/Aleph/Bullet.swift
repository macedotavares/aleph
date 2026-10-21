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
        case tag
        case field(type: String)
        case cycle
        /// A capture the Mac hasn't filed yet.
        case pending
    }

    let glyph: Glyph
    /// A tagged row's tint, in place of the ghost ink.
    var tint: Color?
    var closedWithContent = false

    var body: some View {
        ZStack {
            Circle()
                .fill(solid.opacity(0.3))
                .frame(width: 16, height: 16)
                .opacity(closedWithContent ? 1 : 0)
            switch glyph {
            case .dot:
                Circle().fill(solid).frame(width: 6, height: 6)
            case .diamond:
                Rectangle().fill(solid).frame(width: 5.657, height: 5.657).rotationEffect(.degrees(45))
            case .search:
                line("magnifyingglass")
            case .tag:
                line("tag")
            case .cycle:
                line("arrow.triangle.2.circlepath")
            case .pending:
                line("clock")
            case .field(let type):
                switch type {
                case "text": Text("T").font(.system(size: 11, weight: .medium)).foregroundStyle(Ink.faint)
                case "number": Text("#").font(.system(size: 11, weight: .medium)).foregroundStyle(Ink.faint)
                case "date": line("calendar")
                case "boolean": line("checkmark.circle")
                default: line("line.3.horizontal.decrease")
                }
            }
        }
        .frame(width: 20, height: 20)
    }

    private var solid: Color { tint ?? Ink.ghost }

    private func line(_ symbol: String) -> some View {
        Image(systemName: symbol)
            .font(.system(size: 10, weight: .regular))
            .foregroundStyle(tint ?? Ink.faint)
    }
}

/// A task's box: 14 pt, radius 4; ticked, filled with the accent.
struct TaskBox: View {
    let done: Bool

    var body: some View {
        ZStack {
            RoundedRectangle(cornerRadius: 4)
                .fill(done ? Ink.accent : .clear)
            RoundedRectangle(cornerRadius: 4)
                .strokeBorder(done ? Ink.accent : Ink.faint, lineWidth: 1.5)
            if done {
                Image(systemName: "checkmark")
                    .font(.system(size: 8, weight: .bold))
                    .foregroundStyle(Color(light: 0xffffff, dark: 0x14151c))
            }
        }
        .frame(width: 14, height: 14)
    }
}
