import CoreGraphics
import CoreText
import SwiftUI
import Testing
@testable import Aleph

// The Mac's modifier keys in code (backlog #1821): Geist Mono has no ⌃ ⌘ ⌥,
// so the Mac's code face takes them from a subset of JetBrains Mono ('Aleph
// Keys', packages/desktop/src/styles/tokens.css), whose drawings stand near
// a capital's height. The phone draws them from the same glyphs, where the
// system's stand-ins drew them at about two thirds of a letter's height. ⇧ is
// Geist Mono's own, as on the Mac.

private func code(_ s: String) -> SnapshotRun {
    SnapshotRun(s: s, em: nil, kind: .code, formula: nil)
}

// Each key Geist Mono lacks, and only those, takes the keys' face; the rest
// of the run keeps the code face, and the text is the run's, unchanged.
@Test func aCodeRunsKeysTakeTheKeysFace() {
    let a = RowText.attributed(code("⌃⌥Space ⌘⇧2"))
    #expect(String(a.characters) == "⌃⌥Space ⌘⇧2")
    for (i, ch) in a.characters.enumerated() {
        let at = a.characters.index(a.characters.startIndex, offsetBy: i)
        let font = a[at..<a.characters.index(after: at)].font
        let isKey = ["⌃", "⌥", "⌘"].contains(ch)
        #expect(font == (isKey ? Face.keys(.callout) : Face.code(.callout)), "\(ch)")
    }
    // A code block's text, coloured or plain, takes it too, and only on the key.
    let block = Face.keyed(AttributedString("echo ⌘K"), .callout)
    let fonts = block.runs.map { (String(block[$0.range].characters), $0.font) }
    #expect(fonts.map(\.0) == ["echo ", "⌘", "K"])
    #expect(fonts.map(\.1) == [nil, Face.keys(.callout), nil])
}

// The face is bundled: it registers, and it has the three keys.
@Test func theKeysFaceIsBundled() throws {
    Face.register()
    let font = try #require(UIFont(name: Face.keysName, size: 16))
    var glyphs = [CGGlyph](repeating: 0, count: 3)
    let keys: [UniChar] = [0x2303, 0x2318, 0x2325]
    #expect(CTFontGetGlyphsForCharacters(font as CTFont, keys, &glyphs, 3))
    #expect(!glyphs.contains(0))
}

// From the pixels, at three pixels a point: in a code run beside a capital,
// each key's ink is the keys' face's glyph at the code's size, as tall as the
// glyph and standing on the capital's baseline, each within half a point; ⌘
// and ⌥ stand at least four fifths of the capital's height.
@MainActor
@Test func aKeyIsDrawnByTheKeysFace() throws {
    Face.register()
    let size = UIFont.preferredFont(forTextStyle: .callout).pointSize
    let face = try #require(UIFont(name: Face.keysName, size: size)) as CTFont
    for (key, char) in [("⌘", UniChar(0x2318)), ("⌥", UniChar(0x2325)), ("⌃", UniChar(0x2303))] {
        var glyph = CGGlyph(0)
        var c = char
        #expect(CTFontGetGlyphsForCharacters(face, &c, &glyph, 1))
        let box = CTFontGetBoundingRectsForGlyphs(face, .horizontal, &glyph, nil, 1)
        let image = try render(Text(RowText.attributed(code("H \(key)"))))
        let px = KeyPixels(image)
        let white = px.at(0, 0)
        let parts = px.stretches { $0.far(from: white, by: 60) }
        #expect(parts.count == 2, "\(key): the capital and the key, \(parts)")
        guard parts.count == 2 else { continue }
        let capital = try #require(px.rows(in: parts[0]) { $0.far(from: white, by: 60) })
        let ink = try #require(px.rows(in: parts[1]) { $0.far(from: white, by: 60) })
        // The capital's last row is the baseline's; the glyph's box is in points from the baseline, up.
        let tall = Double(ink.count) / 3
        let bottom = Double(capital.upperBound - ink.upperBound) / 3
        #expect(abs(tall - box.height) <= 0.5, "\(key) is \(tall) pt tall, its glyph \(box.height)")
        #expect(abs(bottom - box.minY) <= 0.5, "\(key) stands \(bottom) pt over the baseline, its glyph \(box.minY)")
        if key != "⌃" {
            #expect(Double(ink.count) >= Double(capital.count) * 0.8, "\(key) is \(ink.count) px tall, the capital \(capital.count)")
        }
    }
}

/// `text` drawn black on white at three pixels a point, on the processor.
@MainActor
private func render(_ text: Text) throws -> CGImage {
    let view = text
        .foregroundStyle(Color.black)
        .padding(12)
        .background(Color.white)
        .environment(\.colorScheme, .light)
    var drawn: CGImage?
    ImageRenderer(content: view).render(rasterizationScale: 3) { size, draw in
        guard let context = CGContext(
            data: nil, width: Int(size.width * 3), height: Int(size.height * 3), bitsPerComponent: 8, bytesPerRow: 0,
            space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue
        ) else { return }
        context.scaleBy(x: 3, y: 3)
        draw(context)
        drawn = context.makeImage()
    }
    return try #require(drawn)
}

/// A rendered image's pixels, to read ink from.
private struct KeyPixels {
    let width: Int
    let height: Int
    private let bytes: [UInt8]

    init(_ image: CGImage) {
        width = image.width
        height = image.height
        var bytes = [UInt8](repeating: 0, count: width * height * 4)
        let context = CGContext(
            data: &bytes, width: width, height: height, bitsPerComponent: 8, bytesPerRow: width * 4,
            space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue
        )!
        context.draw(image, in: CGRect(x: 0, y: 0, width: width, height: height))
        self.bytes = bytes
    }

    struct RGB {
        let r, g, b: Double
        func far(from other: RGB, by limit: Double) -> Bool {
            ((r - other.r) * (r - other.r) + (g - other.g) * (g - other.g) + (b - other.b) * (b - other.b)).squareRoot() > limit
        }
    }

    func at(_ x: Int, _ y: Int) -> RGB {
        let i = (y * width + x) * 4
        return RGB(r: Double(bytes[i]), g: Double(bytes[i + 1]), b: Double(bytes[i + 2]))
    }

    /// The first and last rows holding a pixel of `columns` that passes `test`.
    func rows(in columns: ClosedRange<Int>, _ test: (RGB) -> Bool) -> ClosedRange<Int>? {
        let ys = (0..<height).filter { y in columns.contains { test(at($0, y)) } }
        guard let first = ys.first, let last = ys.last else { return nil }
        return first...last
    }

    /// The runs of columns holding a pixel that passes `test`, runs under 3 px apart made one.
    func stretches(_ test: (RGB) -> Bool) -> [ClosedRange<Int>] {
        var out: [ClosedRange<Int>] = []
        for x in 0..<width where (0..<height).contains(where: { test(at(x, $0)) }) {
            if let last = out.last, x - last.upperBound <= 3 { out[out.count - 1] = last.lowerBound...x } else { out.append(x...x) }
        }
        return out
    }
}
