import CoreGraphics
import Foundation

// Where a search result's text starts so its match shows: the Mac's rule
// (`packages/desktop/src/lib/match-line.ts`, `matchLineStart`) and the
// phrase it reads (`packages/shared/src/word-match.ts`, `phraseRanges`),
// ported whole, with the phone's own line length as a parameter, and the cut
// a row's runs allow (docs/plans/m5-phone-search.md, decisions 22 to 31).
// `packages/shared/fixtures/match-line.json` holds both apps to the same
// answers (MatchLineTests.swift). Offsets are UTF-16, as JavaScript's.

nonisolated enum MatchLine {
    /// The Mac's `LINE`: about this many characters fit a result's line in Cmd+F's box.
    static let line = 60

    /// The Mac's `BEFORE`: about this many characters lead to the match.
    static let before = 16

    /// The width counted per character, in ems: Geist averages 0.46, so a match
    /// counted inside the lines is inside them (decision 24).
    static let em: CGFloat = 0.6

    /// JavaScript's `\s` on one UTF-16 unit.
    static func isSpace(_ u: UInt16) -> Bool {
        switch u {
        case 0x09...0x0D, 0x20, 0xA0, 0x1680, 0x2000...0x200A, 0x2028, 0x2029, 0x202F, 0x205F, 0x3000, 0xFEFF: true
        default: false
        }
    }

    /// A text's words as JavaScript's `[\p{L}\p{N}]+` finds them: a mark ends a word.
    private static func words(_ text: String) -> [Range<Int>] {
        var out: [Range<Int>] = []
        var start = -1
        var offset = 0
        for s in text.unicodeScalars {
            let letter = SearchWords.isLetterOrNumber(s)
            if letter, start < 0 { start = offset }
            if !letter, start >= 0 {
                out.append(start..<offset)
                start = -1
            }
            offset += s.utf16.count
        }
        if start >= 0 { out.append(start..<offset) }
        return out
    }

    /// Where `text` holds the whole of a query of two words or more, its words
    /// in order, accents, case and a plural aside. Twin of `phraseRanges`.
    static func phraseRanges(_ text: String, _ query: String) -> [Range<Int>] {
        let qu = Array(query.utf16)
        let wanted = words(query).map { String(decoding: qu[$0], as: UTF16.self) }
        let n = wanted.count
        if n < 2 { return [] }
        let tu = Array(text.utf16)
        let found = words(text)
        let shown = found.map { String(decoding: tu[$0], as: UTF16.self) }
        var out: [Range<Int>] = []
        var i = 0
        while i + n <= found.count {
            if (0..<n).allSatisfy({ SearchWords.sameWord(shown[i + $0], wanted[$0]) }) {
                out.append(found[i].lowerBound..<found[i + n - 1].upperBound)
                i += n
            } else {
                i += 1
            }
        }
        return out
    }

    /// Where `text`'s line starts for `query`: before the query found whole,
    /// else before the first of `ranges`, at a word's start; 0 when that match
    /// ends inside the line, or `text` holds none. Twin of `matchLineStart`.
    static func start(_ text: String, _ query: String, _ ranges: [Range<Int>], line: Int = line, before: Int = before) -> Int {
        let u = Array(text.utf16)
        guard let match = phraseRanges(text, query).first ?? ranges.first, match.upperBound > line else { return 0 }
        let anchor = match.lowerBound
        let from = anchor - before
        if from <= 0 { return 0 }
        var at = from
        while at >= anchor - 2 * before && at > 0 {
            if isSpace(u[at - 1]) { return at }
            at -= 1
        }
        at = from + 1
        while at < anchor {
            if isSpace(u[at - 1]) { return at }
            at += 1
        }
        return anchor
    }

    /// How many characters `lines` lines hold in a column `width` points wide
    /// at text `size`: the Mac's line while the width is unknown (decision 24).
    static func budget(lines: Int, width: CGFloat, size: CGFloat) -> Int {
        width <= 0 ? line : lines * max(1, Int(width / (size * em)))
    }

    /// What leads to the match: the Mac's, or a quarter of a small budget (decision 25).
    static func lead(budget: Int) -> Int {
        min(before, budget / 4)
    }

    /// Where a row's shown text starts: the line's start, moved out of a link,
    /// a file link, inline code or a formula in a sentence it lands in (decision 26). A code block
    /// shows from its start (decision 30).
    static func cut(_ node: SnapshotNode, query: String, ranges: [Range<Int>], line: Int, before: Int) -> Int {
        if node.kind == "code" || ranges.isEmpty { return 0 }
        let s = start(node.title, query, ranges, line: line, before: before)
        if s == 0 { return 0 }
        guard let runs = node.runs else { return s }
        let anchor = phraseRanges(node.title, query).first?.lowerBound ?? ranges[0].lowerBound
        let u = Array(node.title.utf16)
        var o = 0
        for run in runs {
            let l = run.s.utf16.count
            if o < s && s < o + l {
                // A formula draws its value, which a cut can't split.
                if run.kind == .text && run.formula == nil { return s }
                if anchor >= o + l {
                    var t = o + l
                    while t < anchor && t < u.count && isSpace(u[t]) { t += 1 }
                    return t
                }
                return o
            }
            o += l
        }
        return s
    }
}
