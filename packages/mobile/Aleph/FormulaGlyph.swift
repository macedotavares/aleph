import SwiftUI

/// A formula row's bullet, the desktop's `formula` glyph (`BulletShape.tsx`,
/// D144): Fluent's `math-formula-24-filled`, an f beside an x, drawn at
/// `translate(2 2) scale(.5)` in the 16 pt box, so a 12 pt glyph placed as the
/// field glyphs are, its strokes the field glyphs' 1 pt (#1573). The path is the
/// desktop's, its arcs written as the cubics they flatten to (converted once
/// from the SVG's data by a script; the cubics and the SVG fill the same pixels
/// to within 67 of 43,600 at 20x in Chromium). It is filled
/// with the glyph's ink, as the desktop's SVG fill is.
nonisolated struct FormulaGlyph: Shape {
    /// The glyph's own box (Fluent's 24) in the 16 pt bullet box.
    private static let scale: CGFloat = 0.5
    private static let inset: CGFloat = 2

    func path(in rect: CGRect) -> Path {
        let unit = rect.width / 16
        return Self.drawing.applying(
            CGAffineTransform(translationX: rect.minX + Self.inset * unit, y: rect.minY + Self.inset * unit)
                .scaledBy(x: Self.scale * unit, y: Self.scale * unit)
        )
    }

    private static let drawing: Path = {
        var p = Path()
        p.move(to: CGPoint(x: 12.19, y: 4.14))
        p.addCurve(to: CGPoint(x: 10.6495, y: 3.9817), control1: CGPoint(x: 11.7455, y: 3.8057), control2: CGPoint(x: 11.1526, y: 3.7448))
        p.addCurve(to: CGPoint(x: 9.79, y: 5.27), control1: CGPoint(x: 10.1463, y: 4.2186), control2: CGPoint(x: 9.8155, y: 4.7145))
        p.addLine(to: CGPoint(x: 9.7, y: 7))
        p.addLine(to: CGPoint(x: 12, y: 7))
        p.addCurve(to: CGPoint(x: 13, y: 8), control1: CGPoint(x: 12.5523, y: 7), control2: CGPoint(x: 13, y: 7.4477))
        p.addCurve(to: CGPoint(x: 12, y: 9), control1: CGPoint(x: 13, y: 8.5523), control2: CGPoint(x: 12.5523, y: 9))
        p.addLine(to: CGPoint(x: 9.62, y: 9))
        p.addLine(to: CGPoint(x: 9.23, y: 17.85))
        p.addCurve(to: CGPoint(x: 7.1095, y: 20.913), control1: CGPoint(x: 9.1704, y: 19.1936), control2: CGPoint(x: 8.3461, y: 20.3842))
        p.addCurve(to: CGPoint(x: 3.43, y: 20.33), control1: CGPoint(x: 5.8728, y: 21.4417), control2: CGPoint(x: 4.4426, y: 21.2151))
        p.addLine(to: CGPoint(x: 3.34, y: 20.25))
        p.addCurve(to: CGPoint(x: 3.282, y: 18.8682), control1: CGPoint(x: 2.9539, y: 19.8792), control2: CGPoint(x: 2.9284, y: 19.27))
        p.addCurve(to: CGPoint(x: 4.66, y: 18.75), control1: CGPoint(x: 3.6357, y: 18.4663), control2: CGPoint(x: 4.2431, y: 18.4142))
        p.addLine(to: CGPoint(x: 4.75, y: 18.82))
        p.addCurve(to: CGPoint(x: 7.23, y: 17.76), control1: CGPoint(x: 5.69, y: 19.65), control2: CGPoint(x: 7.18, y: 19.02))
        p.addLine(to: CGPoint(x: 7.63, y: 9))
        p.addLine(to: CGPoint(x: 6, y: 9))
        p.addCurve(to: CGPoint(x: 5, y: 8), control1: CGPoint(x: 5.4477, y: 9), control2: CGPoint(x: 5, y: 8.5523))
        p.addCurve(to: CGPoint(x: 6, y: 7), control1: CGPoint(x: 5, y: 7.4477), control2: CGPoint(x: 5.4477, y: 7))
        p.addLine(to: CGPoint(x: 7.71, y: 7))
        p.addLine(to: CGPoint(x: 7.79, y: 5.18))
        p.addCurve(to: CGPoint(x: 9.794, y: 2.1715), control1: CGPoint(x: 7.8484, y: 3.8831), control2: CGPoint(x: 8.6197, y: 2.7251))
        p.addCurve(to: CGPoint(x: 13.39, y: 2.54), control1: CGPoint(x: 10.9682, y: 1.6179), control2: CGPoint(x: 12.3524, y: 1.7598))
        p.addLine(to: CGPoint(x: 13.6, y: 2.7))
        p.addCurve(to: CGPoint(x: 13.9928, y: 3.6196), control1: CGPoint(x: 13.8858, y: 2.9144), control2: CGPoint(x: 14.0356, y: 3.2649))
        p.addCurve(to: CGPoint(x: 13.3928, y: 4.4196), control1: CGPoint(x: 13.9501, y: 3.9743), control2: CGPoint(x: 13.7214, y: 4.2793))
        p.addCurve(to: CGPoint(x: 12.4, y: 4.3), control1: CGPoint(x: 13.0643, y: 4.56), control2: CGPoint(x: 12.6858, y: 4.5144))
        p.move(to: CGPoint(x: 13.09, y: 13.04))
        p.addCurve(to: CGPoint(x: 13.4846, y: 13.0062), control1: CGPoint(x: 13.2113, y: 12.9749), control2: CGPoint(x: 13.354, y: 12.9627))
        p.addCurve(to: CGPoint(x: 13.78, y: 13.27), control1: CGPoint(x: 13.6152, y: 13.0497), control2: CGPoint(x: 13.722, y: 13.1452))
        p.addLine(to: CGPoint(x: 14.58, y: 15))
        p.addLine(to: CGPoint(x: 11.29, y: 18.3))
        p.addCurve(to: CGPoint(x: 11.3519, y: 19.6574), control1: CGPoint(x: 10.9528, y: 18.6991), control2: CGPoint(x: 10.9798, y: 19.2906))
        p.addCurve(to: CGPoint(x: 12.71, y: 19.7), control1: CGPoint(x: 11.7239, y: 20.0242), control2: CGPoint(x: 12.3157, y: 20.0428))
        p.addLine(to: CGPoint(x: 15.49, y: 16.92))
        p.addLine(to: CGPoint(x: 16.27, y: 18.58))
        p.addCurve(to: CGPoint(x: 17.989, y: 19.957), control1: CGPoint(x: 16.599, y: 19.2803), control2: CGPoint(x: 17.2338, y: 19.7887))
        p.addCurve(to: CGPoint(x: 20.13, y: 19.44), control1: CGPoint(x: 18.7442, y: 20.1253), control2: CGPoint(x: 19.5348, y: 19.9344))
        p.addLine(to: CGPoint(x: 20.63, y: 19.02))
        p.addCurve(to: CGPoint(x: 21.0325, y: 18.0657), control1: CGPoint(x: 20.9313, y: 18.8016), control2: CGPoint(x: 21.0864, y: 18.4339))
        p.addCurve(to: CGPoint(x: 20.3735, y: 17.2666), control1: CGPoint(x: 20.9786, y: 17.6974), control2: CGPoint(x: 20.7248, y: 17.3896))
        p.addCurve(to: CGPoint(x: 19.36, y: 17.48), control1: CGPoint(x: 20.0223, y: 17.1436), control2: CGPoint(x: 19.6318, y: 17.2258))
        p.addLine(to: CGPoint(x: 18.86, y: 17.9))
        p.addCurve(to: CGPoint(x: 18.4276, y: 18.0093), control1: CGPoint(x: 18.741, y: 18.0022), control2: CGPoint(x: 18.5809, y: 18.0427))
        p.addCurve(to: CGPoint(x: 18.08, y: 17.73), control1: CGPoint(x: 18.2744, y: 17.9759), control2: CGPoint(x: 18.1456, y: 17.8725))
        p.addLine(to: CGPoint(x: 17, y: 15.42))
        p.addLine(to: CGPoint(x: 19.7, y: 12.71))
        p.addCurve(to: CGPoint(x: 20.0286, y: 11.719), control1: CGPoint(x: 19.987, y: 12.4676), control2: CGPoint(x: 20.1139, y: 12.0848))
        p.addCurve(to: CGPoint(x: 19.2956, y: 10.9755), control1: CGPoint(x: 19.9433, y: 11.3532), control2: CGPoint(x: 19.6602, y: 11.066))
        p.addCurve(to: CGPoint(x: 18.3, y: 11.29), control1: CGPoint(x: 18.931, y: 10.885), control2: CGPoint(x: 18.5464, y: 11.0065))
        p.addLine(to: CGPoint(x: 16.1, y: 13.49))
        p.addLine(to: CGPoint(x: 15.58, y: 12.42))
        p.addCurve(to: CGPoint(x: 14.094, y: 11.1079), control1: CGPoint(x: 15.2867, y: 11.7965), control2: CGPoint(x: 14.749, y: 11.3218))
        p.addCurve(to: CGPoint(x: 12.12, y: 11.29), control1: CGPoint(x: 13.439, y: 10.8939), control2: CGPoint(x: 12.7248, y: 10.9598))
        p.addLine(to: CGPoint(x: 11.52, y: 11.62))
        p.addCurve(to: CGPoint(x: 11.12, y: 12.98), control1: CGPoint(x: 11.034, y: 11.8851), control2: CGPoint(x: 10.8549, y: 12.494))
        p.addCurve(to: CGPoint(x: 12.48, y: 13.38), control1: CGPoint(x: 11.3851, y: 13.466), control2: CGPoint(x: 11.994, y: 13.6451))
        return p
    }()
}
