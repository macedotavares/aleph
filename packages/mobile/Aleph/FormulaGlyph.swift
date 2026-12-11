import SwiftUI

/// A formula row's bullet, the desktop's `formula` glyph (`BulletShape.tsx`,
/// D144): Fluent's `math-formula-20-regular`, an f beside an x, drawn at
/// `translate(2 2) scale(.6)` in the 16 pt box, so a 12 pt glyph placed as the
/// field glyphs are. The path is the desktop's, its arcs written as the cubics
/// they flatten to (converted once from the SVG's data by a script; the cubics
/// and the SVG fill the same pixels to within 4 of 19,000 at 20x). It is filled
/// with the glyph's ink, as the desktop's SVG fill is.
nonisolated struct FormulaGlyph: Shape {
    /// The glyph's own box (Fluent's 20) in the 16 pt bullet box.
    private static let scale: CGFloat = 0.6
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
        p.move(to: CGPoint(x: 9.68, y: 3.09))
        p.addQuadCurve(to: CGPoint(x: 8.98, y: 3.09), control: CGPoint(x: 9.42, y: 3.03))
        p.addQuadCurve(to: CGPoint(x: 7.86, y: 3.77), control: CGPoint(x: 8.22, y: 3.23))
        p.addQuadCurve(to: CGPoint(x: 7.4, y: 5.22), control: CGPoint(x: 7.47, y: 4.34))
        p.addCurve(to: CGPoint(x: 7.31, y: 7), control1: CGPoint(x: 7.4, y: 5.42), control2: CGPoint(x: 7.36, y: 6.09))
        p.addLine(to: CGPoint(x: 9.5, y: 7))
        p.addCurve(to: CGPoint(x: 10, y: 7.5), control1: CGPoint(x: 9.7761, y: 7), control2: CGPoint(x: 10, y: 7.2239))
        p.addCurve(to: CGPoint(x: 9.5, y: 8), control1: CGPoint(x: 10, y: 7.7761), control2: CGPoint(x: 9.7761, y: 8))
        p.addLine(to: CGPoint(x: 7.26, y: 8))
        p.addCurve(to: CGPoint(x: 6.9, y: 13.94), control1: CGPoint(x: 7.13, y: 10.25), control2: CGPoint(x: 6.96, y: 13.15))
        p.addLine(to: CGPoint(x: 6.9, y: 14.01))
        p.addCurve(to: CGPoint(x: 6.59, y: 15.89), control1: CGPoint(x: 6.85, y: 14.58), control2: CGPoint(x: 6.79, y: 15.26))
        p.addCurve(to: CGPoint(x: 5.26, y: 17.63), control1: CGPoint(x: 6.38, y: 16.56), control2: CGPoint(x: 5.99, y: 17.19))
        p.addCurve(to: CGPoint(x: 2.28, y: 17.55), control1: CGPoint(x: 4.24, y: 18.26), control2: CGPoint(x: 3.13, y: 17.97))
        p.addCurve(to: CGPoint(x: 2.05, y: 16.88), control1: CGPoint(x: 2.0315, y: 17.4285), control2: CGPoint(x: 1.9285, y: 17.1285))
        p.addCurve(to: CGPoint(x: 2.72, y: 16.65), control1: CGPoint(x: 2.1715, y: 16.6315), control2: CGPoint(x: 2.4715, y: 16.5285))
        p.addCurve(to: CGPoint(x: 4.74, y: 16.78), control1: CGPoint(x: 3.47, y: 17.03), control2: CGPoint(x: 4.16, y: 17.14))
        p.addLine(to: CGPoint(x: 4.74, y: 16.77))
        p.addCurve(to: CGPoint(x: 5.64, y: 15.59), control1: CGPoint(x: 5.21, y: 16.5), control2: CGPoint(x: 5.47, y: 16.09))
        p.addCurve(to: CGPoint(x: 5.9, y: 13.89), control1: CGPoint(x: 5.8, y: 15.07), control2: CGPoint(x: 5.84, y: 14.49))
        p.addLine(to: CGPoint(x: 5.9, y: 13.86))
        p.addCurve(to: CGPoint(x: 6.26, y: 8), control1: CGPoint(x: 5.96, y: 13.06), control2: CGPoint(x: 6.13, y: 10.22))
        p.addLine(to: CGPoint(x: 4.5, y: 8))
        p.addCurve(to: CGPoint(x: 4, y: 7.5), control1: CGPoint(x: 4.2239, y: 8), control2: CGPoint(x: 4, y: 7.7761))
        p.addCurve(to: CGPoint(x: 4.5, y: 7), control1: CGPoint(x: 4, y: 7.2239), control2: CGPoint(x: 4.2239, y: 7))
        p.addLine(to: CGPoint(x: 6.31, y: 7))
        p.addLine(to: CGPoint(x: 6.41, y: 5.16))
        p.addCurve(to: CGPoint(x: 7.04, y: 3.2), control1: CGPoint(x: 6.46, y: 4.46), control2: CGPoint(x: 6.65, y: 3.76))
        p.addCurve(to: CGPoint(x: 8.82, y: 2.1), control1: CGPoint(x: 7.44, y: 2.63), control2: CGPoint(x: 8.04, y: 2.23))
        p.addQuadCurve(to: CGPoint(x: 9.87, y: 2.11), control: CGPoint(x: 9.41, y: 2.02))
        p.addQuadCurve(to: CGPoint(x: 10.76, y: 2.47), control: CGPoint(x: 10.34, y: 2.21))
        p.addCurve(to: CGPoint(x: 10.93, y: 3.16), control1: CGPoint(x: 10.9975, y: 2.6136), control2: CGPoint(x: 11.0736, y: 2.9225))
        p.addCurve(to: CGPoint(x: 10.24, y: 3.33), control1: CGPoint(x: 10.7864, y: 3.3975), control2: CGPoint(x: 10.4775, y: 3.4736))
        p.addQuadCurve(to: CGPoint(x: 9.68, y: 3.09), control: CGPoint(x: 9.92, y: 3.14))
        p.move(to: CGPoint(x: 16.85, y: 9.15))
        p.addCurve(to: CGPoint(x: 16.85, y: 9.85), control1: CGPoint(x: 17.05, y: 9.35), control2: CGPoint(x: 17.05, y: 9.65))
        p.addLine(to: CGPoint(x: 13.63, y: 13.07))
        p.addLine(to: CGPoint(x: 15.03, y: 15.54))
        p.addLine(to: CGPoint(x: 15.07, y: 15.61))
        p.addQuadCurve(to: CGPoint(x: 15.22, y: 15.86), control: CGPoint(x: 15.16, y: 15.79))
        p.addQuadCurve(to: CGPoint(x: 15.47, y: 16.08), control: CGPoint(x: 15.29, y: 15.98))
        p.addCurve(to: CGPoint(x: 15.77, y: 16.05), control1: CGPoint(x: 15.68, y: 16.11), control2: CGPoint(x: 15.75, y: 16.07))
        p.addLine(to: CGPoint(x: 15.9, y: 15.92))
        p.addLine(to: CGPoint(x: 16, y: 15.78))
        p.addLine(to: CGPoint(x: 16.1, y: 15.65))
        p.addCurve(to: CGPoint(x: 16.8, y: 15.55), control1: CGPoint(x: 16.2657, y: 15.4291), control2: CGPoint(x: 16.5791, y: 15.3843))
        p.addCurve(to: CGPoint(x: 16.9, y: 16.25), control1: CGPoint(x: 17.0209, y: 15.7157), control2: CGPoint(x: 17.0657, y: 16.0291))
        p.addLine(to: CGPoint(x: 16.84, y: 16.33))
        p.addCurve(to: CGPoint(x: 16.34, y: 16.87), control1: CGPoint(x: 16.73, y: 16.49), control2: CGPoint(x: 16.56, y: 16.72))
        p.addQuadCurve(to: CGPoint(x: 15.2, y: 17.04), control: CGPoint(x: 15.88, y: 17.19))
        p.addLine(to: CGPoint(x: 15.08, y: 17))
        p.addQuadCurve(to: CGPoint(x: 14.41, y: 16.44), control: CGPoint(x: 14.65, y: 16.79))
        p.addQuadCurve(to: CGPoint(x: 14.21, y: 16.11), control: CGPoint(x: 14.29, y: 16.28))
        p.addLine(to: CGPoint(x: 14.16, y: 16.03))
        p.addLine(to: CGPoint(x: 13.97, y: 15.71))
        p.addLine(to: CGPoint(x: 12.9, y: 13.81))
        p.addLine(to: CGPoint(x: 9.85, y: 16.85))
        p.addCurve(to: CGPoint(x: 9.1964, y: 16.8036), control1: CGPoint(x: 9.6509, y: 16.9993), control2: CGPoint(x: 9.3724, y: 16.9795))
        p.addCurve(to: CGPoint(x: 9.15, y: 16.15), control1: CGPoint(x: 9.0205, y: 16.6276), control2: CGPoint(x: 9.0007, y: 16.3491))
        p.addLine(to: CGPoint(x: 12.39, y: 12.9))
        p.addLine(to: CGPoint(x: 10.92, y: 10.33))
        p.addCurve(to: CGPoint(x: 10.6, y: 10.01), control1: CGPoint(x: 10.8392, y: 10.2003), control2: CGPoint(x: 10.7297, y: 10.0908))
        p.addQuadCurve(to: CGPoint(x: 10.39, y: 10.05), control: CGPoint(x: 10.51, y: 9.98))
        p.addQuadCurve(to: CGPoint(x: 10, y: 10.45), control: CGPoint(x: 10.21, y: 10.17))
        p.addCurve(to: CGPoint(x: 9.3, y: 10.55), control1: CGPoint(x: 9.8343, y: 10.6709), control2: CGPoint(x: 9.5209, y: 10.7157))
        p.addCurve(to: CGPoint(x: 9.2, y: 9.85), control1: CGPoint(x: 9.0791, y: 10.3843), control2: CGPoint(x: 9.0343, y: 10.0709))
        p.addCurve(to: CGPoint(x: 9.86, y: 9.2), control1: CGPoint(x: 9.36, y: 9.65), control2: CGPoint(x: 9.58, y: 9.38))
        p.addCurve(to: CGPoint(x: 11.02, y: 9.1), control1: CGPoint(x: 10.2035, y: 8.9688), control2: CGPoint(x: 10.642, y: 8.931))
        p.addCurve(to: CGPoint(x: 11.72, y: 9.73), control1: CGPoint(x: 11.32, y: 9.26), control2: CGPoint(x: 11.55, y: 9.5))
        p.addQuadCurve(to: CGPoint(x: 12.14, y: 10.41), control: CGPoint(x: 11.98, y: 10.09))
        p.addLine(to: CGPoint(x: 13.13, y: 12.17))
        p.addLine(to: CGPoint(x: 16.15, y: 9.15))
        p.addCurve(to: CGPoint(x: 16.85, y: 9.15), control1: CGPoint(x: 16.35, y: 8.95), control2: CGPoint(x: 16.65, y: 8.95))
        return p
    }()
}
