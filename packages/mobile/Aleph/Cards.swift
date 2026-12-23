import CoreGraphics
import Foundation

/// A Cards list's cards as the Mac lays them out (backlog #1773, docs/plans/page-layouts.md): how many fit
/// a line, the size a picture is decoded at for its band, and the text of a card's fields. The pictures and
/// the fields a card shows come in the snapshot's `cards`, worked out on the Mac; the phone draws them.
nonisolated enum Cards {
    /// The space between cards, in points.
    static let gap: CGFloat = 12

    /// A card's least width on the Mac, with the gap beside it: the 232 in its column rule.
    static let pitch: CGFloat = 232

    /// The cards in a line over `width` points: the Mac's rule, `max(1, floor((width + 12) / 232))`.
    /// One column at the phone's 353 pt inside its padding.
    static func columns(width: CGFloat) -> Int {
        guard width.isFinite else { return 1 }
        return max(1, Int(((width + gap) / pitch).rounded(.down)))
    }

    /// The pixels a picture is decoded at, along its longer side, for a card's band `band` points across:
    /// the picture scaled by the larger of the band's ratios to it (it fills the band, cropped), or the
    /// smaller with `fit` (it shows whole), on a screen of `scale` pixels a point, and never more than its own.
    /// Zero for a size it can't read.
    static func decodedPixels(of picture: CGSize, band: CGSize, scale: CGFloat, fit: Bool) -> Int {
        guard picture.width > 0, picture.height > 0, band.width > 0, band.height > 0, scale > 0 else { return 0 }
        let across = band.width / picture.width, down = band.height / picture.height
        let s = fit ? min(across, down) : max(across, down)
        let side = (max(picture.width, picture.height) * s * scale).rounded(.up)
        return Int(min(side, max(picture.width, picture.height)))
    }

    /// A field a card shows: its name and its values as the phone reads them.
    struct Field: Equatable, Sendable {
        let field: String
        let name: String
        let text: String
    }

    /// The text of one of a card's fields: its values joined by commas, each as a search result shows it
    /// (a Date by its field's setting, a formula by its result, a node by its title, a yes/no as Yes or No),
    /// or the time Aleph fills in for a field it sets. Nil when the field is unknown or the card holds no
    /// value in it, and never "Required".
    @MainActor static func fieldText(_ field: String, of node: SnapshotNode, in s: GraphSnapshot) -> String? {
        guard let definition = s.fields[field] else { return nil }
        if let setBy = definition.setBy {
            guard let stamp = FieldTable.time(setBy, of: node, zone: .current) else { return nil }
            return DateLabel.text(stamp, show: .init(definition.dateShow)) ?? stamp
        }
        let values = (node.fields ?? []).filter { $0.field == field }.flatMap(\.values)
            .map { SavedSearchView.text(of: $0, field: field, in: s) }
            .filter { !$0.isEmpty }
        return values.isEmpty ? nil : values.joined(separator: ", ")
    }

    /// The fields a card shows under its text, in the order the snapshot names them, each with a value.
    @MainActor static func fields(of node: SnapshotNode, shown ids: [String], in s: GraphSnapshot) -> [Field] {
        ids.compactMap { id in
            guard let text = fieldText(id, of: node, in: s), let name = s.fields[id]?.name else { return nil }
            return Field(field: id, name: name, text: text)
        }
    }
}
