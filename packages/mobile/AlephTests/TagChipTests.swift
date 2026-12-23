import CoreGraphics
import SwiftUI
import Testing
@testable import Aleph

// A tag chip's padding, its round ground and its wrap (backlog #1777): the
// chip stays text, marked so `TagChipGrounds` draws its ground, and a line
// never breaks inside it.

private let tags: [String: Aleph.Tag] = [
    "mono": Aleph.Tag(id: "t1", color: "teal", extends: nil),
    "follow-up": Aleph.Tag(id: "t2", color: "green", extends: nil),
]

// A line may break before each chip and nowhere inside one: not at its
// padding, not after a hyphen or a slash in its name, not between ideographs.
@Test func aChipHoldsNoBreakOpportunity() {
    for name in ["mono", "follow-up", "a/b", "two words", "snake_case", "読書"] {
        var chip = RowText.tagChips([name], tags: tags)
        chip.removeSubrange(chip.startIndex..<chip.characters.index(chip.startIndex, offsetBy: 2))
        #expect(RowText.breaks(in: String(chip.characters)).isEmpty, "\(name)")
    }
    // Two chips: a break before each, after the two spaces that part them.
    let both = String(RowText.tagChips(["mono", "follow-up"], tags: tags).characters)
    let second = both.utf16.count - String(RowText.tagChips(["follow-up"], tags: tags).characters).utf16.count + 2
    #expect(RowText.breaks(in: both) == [2, second])
    // The word joiner only where a line could break: a plain name keeps its letters.
    #expect(RowText.unbroken("mono") == "mono")
    #expect(RowText.unbroken("follow-up") == "follow-\u{2060}up")
    #expect(RowText.unbroken("two words") == "two\u{00A0}words")
}

// Each chip carries its own mark, its index and its ground's colour, over
// its padding, icon and name; the spaces between chips carry none, and no
// chip paints a background of its own any more.
@Test func eachChipIsMarkedForItsGround() {
    let chips = RowText.tagChips(["mono", "follow-up"], tags: tags)
    let marked: [(chip: TagChip, text: String)] = chips.runs[TagChipKey.self].compactMap { mark, range in
        mark.map { (chip: $0, text: String(chips[range].characters)) }
    }
    #expect(marked.map { $0.chip.index } == [0, 1])
    #expect(marked.map { $0.text } == ["\u{E001}\u{E000}mono\u{E001}", "\u{E001}\u{E000}follow-\u{2060}up\u{E001}"])
    #expect(marked.first?.chip.ground == TagColors.paint("teal").ground)
    #expect(chips.runs.allSatisfy { $0.backgroundColor == nil })
}

// On a line, the runs of one chip join into one ground, in order; two chips
// side by side, even of one colour, keep a ground each.
@Test func aChipsRunsJoinIntoOneGround() {
    let a = TagChip(index: 0, ground: .green)
    let b = TagChip(index: 1, ground: .green)
    let grounds = TagChipGrounds.grounds([
        (nil, CGRect(x: 0, y: 0, width: 40, height: 20)),
        (a, CGRect(x: 45, y: 2, width: 7, height: 18)),
        (a, CGRect(x: 52, y: 2, width: 17, height: 18)),
        (a, CGRect(x: 69, y: 2, width: 30, height: 18)),
        (nil, CGRect(x: 99, y: 0, width: 9, height: 20)),
        (b, CGRect(x: 108, y: 2, width: 50, height: 18)),
    ])
    #expect(grounds.map(\.chip) == [a, b])
    #expect(grounds.map(\.rect.minX) == [45, 108])
    #expect(grounds.map(\.rect.maxX) == [99, 158])
}

// The ground spans the chip's runs, the desktop's 19/12 of the chip's text
// size tall, centred on the line's middle.
@Test func aGroundIsTheDesktopsHeightOnTheLinesMiddle() {
    let ground = TagChipGrounds.ground(across: CGRect(x: 45, y: 0, width: 54, height: 17), size: 12, middle: 30)
    #expect(ground.minX == 45 && ground.width == 54)
    #expect(abs(ground.height - 19) < 1e-9)
    #expect(abs(ground.midY - 30) < 1e-9)
}

// From the pixels, at three pixels a point: the ground has round corners
// and padding on both sides, and its middle sits on the row's capitals' and
// digits' middle, with the icon and a lowercase name centred in it, each
// within 0.75 pt.
@MainActor
@Test func aChipSitsOnItsLineByThePixels() throws {
    Face.register()
    var row = AttributedString("HOLD 0123")
    row.font = Face.text(.body)
    let text = RowText.chipText(row + RowText.tagChips(["mono"], tags: tags))
        .foregroundStyle(Color.black)
        .textRenderer(TagChipGrounds())
        .padding(12)
        .background(Color.white)
        .environment(\.colorScheme, .light)
    // Drawn on the processor into a bitmap of our own: the GPU's first
    // render, while the simulator builds its pipelines, can come back blank.
    var drawn: CGImage?
    ImageRenderer(content: text).render(rasterizationScale: 3) { size, draw in
        guard let context = CGContext(
            data: nil, width: Int(size.width * 3), height: Int(size.height * 3), bitsPerComponent: 8, bytesPerRow: 0,
            space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue
        ) else { return }
        context.scaleBy(x: 3, y: 3)
        draw(context)
        drawn = context.makeImage()
    }
    let image = try #require(drawn)
    let px = Pixels(image)
    let white = px.at(0, 0)

    // Columns holding anything; the last stretch is the chip, the rest the row's text.
    let used = (0..<px.width).filter { x in (0..<px.height).contains { px.at(x, $0).far(from: white, by: 8) } }
    var stretches: [ClosedRange<Int>] = []
    for x in used {
        if let last = stretches.last, x - last.upperBound <= 4 { stretches[stretches.count - 1] = last.lowerBound...x } else { stretches.append(x...x) }
    }
    let chip = try #require(stretches.last)
    let words = try #require(px.rows(in: stretches.first!.lowerBound...stretches[stretches.count - 2].upperBound) { $0.far(from: white, by: 60) })

    // The ground: every pixel of the chip's columns that isn't white.
    let ground = try #require(px.rows(in: chip) { $0.far(from: white, by: 8) })
    let tint = px.at(chip.lowerBound + chip.count / 2, ground.lowerBound + 2)
    #expect(!px.at(chip.lowerBound, ground.lowerBound).far(from: white, by: 8), "the top left corner is round")
    #expect(!px.at(chip.upperBound, ground.upperBound).far(from: white, by: 8), "the bottom right corner is round")

    // The ink in the ground: the icon, then the name.
    let ink = (chip.lowerBound...chip.upperBound).filter { x in ground.contains { px.at(x, $0).far(from: tint, by: 60) } }
    var parts: [ClosedRange<Int>] = []
    for x in ink {
        if let last = parts.last, x - last.upperBound <= 1 { parts[parts.count - 1] = last.lowerBound...x } else { parts.append(x...x) }
    }
    let icon = try #require(parts.first)
    let name = parts.dropFirst().first!.lowerBound...parts.last!.upperBound
    let iconRows = try #require(px.rows(in: icon, within: ground) { $0.far(from: tint, by: 60) })
    let nameRows = try #require(px.rows(in: name, within: ground) { $0.far(from: tint, by: 60) })

    func middle(_ r: ClosedRange<Int>) -> Double { Double(r.lowerBound + r.upperBound + 1) / 2 / 3 }
    #expect(abs(middle(ground) - middle(words)) <= 0.75, "the ground on the row's line")
    #expect(abs(middle(iconRows) - middle(ground)) <= 0.75, "the icon centred")
    #expect(abs(middle(nameRows) - middle(ground)) <= 0.75, "the name centred")
    let left = Double(icon.lowerBound - chip.lowerBound) / 3
    let right = Double(chip.upperBound - name.upperBound) / 3
    #expect(left >= 6 && right >= 6 && abs(left - right) <= 1, "padding \(left) and \(right) pt")
}

/// A rendered image's pixels, to read ink from.
private struct Pixels {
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

    /// The pixel at column `x`, row `y` from the top.
    func at(_ x: Int, _ y: Int) -> RGB {
        let i = (y * width + x) * 4
        return RGB(r: Double(bytes[i]), g: Double(bytes[i + 1]), b: Double(bytes[i + 2]))
    }

    /// The first and last rows, within `rows`, holding a pixel of `columns` that passes `test`.
    func rows(in columns: ClosedRange<Int>, within rows: ClosedRange<Int>? = nil, _ test: (RGB) -> Bool) -> ClosedRange<Int>? {
        let ys = (rows ?? 0...(height - 1)).filter { y in columns.contains { test(at($0, y)) } }
        guard let first = ys.first, let last = ys.last else { return nil }
        return first...last
    }
}
