import Foundation

// The phone's search over its copy of the graph (docs/plans/m5-phone-search.md,
// step 4): every node's words as the rule cuts them (SearchWords.swift), a
// sorted list of the distinct words each with the nodes holding it, the
// lookup the Mac's full-text index makes, and Cmd+F's order with its meaning
// half removed (`global-search.ts`). Built off the main thread at each read
// of the snapshot, beside `Derived`, keeping what a keystroke needs so it
// allocates nothing per match (decision 33); M6 builds it from the phone's store.

/// How a result answers what was typed, best first: Cmd+F's tiers.
nonisolated enum SearchTier: Int, Sendable {
    case named, exactly, inOrder, otherName, tag, everyWord, near
}

/// A node a search found, how, and the words a typo was read as.
nonisolated struct SearchResult: Sendable, Equatable {
    let id: String
    let tier: SearchTier
    let near: [String]
}

/// The results shown, and how many matched in all.
nonisolated struct SearchFound: Sendable {
    let results: [SearchResult]
    let total: Int
}

nonisolated struct SearchIndex: Sendable {
    /// Root, which no path names: the desktop's `ROOT_BLOCK_ID`.
    static let rootId = "00000000-0000-0000-0000-000000000001"
    /// Favorites, whose pins hold a node without being where it stands: a path
    /// walks through it last and names it nowhere, the desktop's `FAVORITES_BLOCK_ID`.
    static let favoritesId = "00000000-0000-0000-0000-000000000006"
    /// The results a page shows.
    static let limit = 50
    /// With fewer found, a typo's neighbours and a word inside another join.
    static let room = 12
    /// A near tier larger than this says nothing, and joins none.
    static let nearCap = 400

    struct Holder: Sendable {
        let node: String
        let field: String
    }

    static let empty = SearchIndex()

    private(set) var snapshot: GraphSnapshot?

    // Each indexed node, by entry.
    private var ids: [String] = []
    private var titles: [[String]] = []
    private var aliases: [[[String]]] = []
    private var notes: [[String]] = []
    private var tagged: [Bool] = []
    private var updated: [Double] = []
    /// What can name it: 0 a calendar node, nothing; 1 a code block, its other names alone; 2 its text too.
    private var nameable: [UInt8] = []
    /// The UTF-16 length of its title's words, and of each alias's, joined by spaces.
    private var titleUnits: [Int32] = []
    private var aliasUnits: [[Int32]] = []
    /// Every entry in decision 32's order: years, months, days, then newest first.
    private var order: [Int32] = []
    /// Each entry's place in `order`.
    private var rankOf: [Int32] = []
    /// The entry a row stands for: the node its sole link names, past `ids` when that node isn't indexed.
    private var foldKey: [Int32] = []
    private var extraIds: [String] = []
    /// The rows the entries leave out, a few: the roots, and each tag's Fields, Options and Template.
    private var unindexed: [String] = []
    /// What Unlinked mentions ask of each entry, kept so a page's list reads no node it can leave out: 1, it can
    /// be listed (a row of a list, neither code nor a field's definition); 2, its text holds a link, an address or a file.
    private var mentionable: [UInt8] = []

    /// The distinct words, sorted by their UTF-8 bytes, and the ascending entries holding each.
    private var vocab: [String] = []
    private var postings: [[Int32]] = []
    private var vocabIndex: [String: Int] = [:]

    private var tagNames: [String] = []
    /// Each tag's name as words, `_` as a space, and the entries carrying it, by its place in `tagNames`.
    private var tagWords: [[String]] = []
    private var carrying: [[Int32]] = []

    /// Each node's parents: the nodes whose rows hold it, search nodes aside.
    private var parents: [String: [String]] = [:]
    /// A value's holder, the newest edited: what a value with no place shows as its path.
    private var holder: [String: Holder] = [:]
    /// Each tag block's name, by its id.
    private var tagOf: [String: String] = [:]
    /// Each calendar day's date, by its id.
    private var dayOf: [String: String] = [:]
    /// Each Calendar node's name as the Mac shows it, by its id.
    private var calendar: [String: CalendarNames.Entry] = [:]

    private init() {}

    @concurrent static func of(_ s: GraphSnapshot) async -> SearchIndex {
        let clock = ContinuousClock()
        let began = clock.now
        let index = build(s)
        let took = clock.now - began
        let ms = Double(took.components.seconds) * 1000 + Double(took.components.attoseconds) / 1e15
        log(String(format: "search index %.0f ms, %d nodes, %d words", ms, index.ids.count, index.vocab.count))
        return index
    }

    static func build(_ s: GraphSnapshot) -> SearchIndex {
        var x = SearchIndex()
        x.snapshot = s

        // Parents, holders, and what the index leaves out (decision 10).
        var parents: [String: [String]] = [:]
        var holders: [String: [(node: String, field: String, updated: Double)]] = [:]
        for (id, node) in s.nodes {
            if node.kind != "search" {
                for row in node.rows ?? [] { parents[row.id, default: []].append(id) }
            }
            for f in node.fields ?? [] {
                for v in f.values where s.nodes[v] != nil {
                    holders[v, default: []].append((id, f.field, node.updated))
                }
            }
        }
        x.parents = parents
        for (value, list) in holders {
            let newest = list.min { a, b in a.updated != b.updated ? a.updated > b.updated : a.node < b.node }!
            x.holder[value] = Holder(node: newest.node, field: newest.field)
        }
        var left: Set<String> = [rootId, s.roots.home, s.roots.library, s.roots.calendar, s.roots.tags]
        for (id, list) in holders where parents[id] == nil {
            if list.allSatisfy({ ["date", "number"].contains(s.fields[$0.field]?.type) }) { left.insert(id) }
        }
        x.dayOf = Dictionary(s.days.map { ($1, $0) }, uniquingKeysWith: { a, _ in a })
        x.calendar = CalendarNames.entries(in: s)
        x.tagOf = Dictionary(s.tags.map { ($1.id, $0) }, uniquingKeysWith: { a, _ in a })

        // The calendar's nodes, found and never named.
        let years = (s.nodes[s.roots.calendar]?.rows ?? []).map(\.id)
        let yearSet = Set(years)
        var monthSet = Set<String>()
        for year in years { monthSet.formUnion((s.nodes[year]?.rows ?? []).map(\.id)) }
        let daySet = Set(s.days.values)

        // The entries and their words.
        var byWord: [String: [Int32]] = [:]
        func hold(_ words: [String], _ e: Int32) {
            for w in words where byWord[w]?.last != e { byWord[w, default: []].append(e) }
        }
        func units(_ words: [String]) -> Int32 {
            Int32(words.reduce(0) { $0 + $1.utf16.count } + max(0, words.count - 1))
        }
        var tagIndex: [String: Int] = [:]
        x.tagNames = Array(s.tags.keys)
        for (i, name) in x.tagNames.enumerated() { tagIndex[name] = i }
        x.tagWords = x.tagNames.map { SearchWords.searchWords($0.replacingOccurrences(of: "_", with: " ")) }
        x.carrying = Array(repeating: [], count: x.tagNames.count)
        var calendarRank: [Int32: Int] = [:]
        var entryOf: [String: Int32] = [:]
        for (id, node) in s.nodes {
            if left.contains(id) || ["fields", "options", "template"].contains(node.kind ?? "") {
                // A row search leaves out can still say a page's name: the Mac's Unlinked mentions list it.
                if parents[id] != nil { x.unindexed.append(id) }
                continue
            }
            let e = Int32(x.ids.count)
            entryOf[id] = e
            let title = SearchWords.searchWords(node.title)
            let names = (node.aliases ?? []).map(SearchWords.searchWords)
            let note = SearchWords.searchWords(node.note ?? "")
            x.ids.append(id)
            x.titles.append(title)
            x.aliases.append(names)
            x.notes.append(note)
            x.tagged.append(!(node.tags ?? []).isEmpty)
            x.updated.append(node.updated)
            x.mentionable.append(Self.mentionable(id, node, in: s, parents: parents))
            x.titleUnits.append(units(title))
            x.aliasUnits.append(names.map(units))
            if yearSet.contains(id) {
                calendarRank[e] = 0
                x.nameable.append(0)
            } else if monthSet.contains(id) {
                calendarRank[e] = 1
                x.nameable.append(0)
            } else if daySet.contains(id) {
                calendarRank[e] = 2
                x.nameable.append(0)
            } else {
                x.nameable.append(node.kind == "code" ? 1 : 2)
            }
            hold(title, e)
            for n in names { hold(n, e) }
            hold(note, e)
            for t in node.tags ?? [] {
                if let i = tagIndex[t], x.carrying[i].last != e { x.carrying[i].append(e) }
            }
        }
        let n = x.ids.count
        x.vocab = byWord.keys.sorted { $0.utf8.lexicographicallyPrecedes($1.utf8) }
        x.postings = x.vocab.map { byWord[$0]! }
        for (i, w) in x.vocab.enumerated() { x.vocabIndex[w] = i }

        // The walk order (decision 32): years by title, months by title, days by date, then newest first.
        let titlesById = x.ids
        x.order = (0..<Int32(n)).sorted { a, b in
            let ca = calendarRank[a] ?? 3
            let cb = calendarRank[b] ?? 3
            if ca != cb { return ca < cb }
            switch ca {
            case 0, 1:
                let ta = s.nodes[titlesById[Int(a)]]!.title
                let tb = s.nodes[titlesById[Int(b)]]!.title
                if ta != tb { return ta.utf8.lexicographicallyPrecedes(tb.utf8) }
            case 2:
                let da = x.dayOf[titlesById[Int(a)]] ?? ""
                let db = x.dayOf[titlesById[Int(b)]] ?? ""
                if da != db { return da < db }
            default:
                if x.updated[Int(a)] != x.updated[Int(b)] { return x.updated[Int(a)] > x.updated[Int(b)] }
            }
            return titlesById[Int(a)] < titlesById[Int(b)]
        }
        x.rankOf = Array(repeating: 0, count: n)
        for (place, e) in x.order.enumerated() { x.rankOf[Int(e)] = Int32(place) }

        // A row whose whole text is one link stands for the node it names.
        var extraIndex: [String: Int32] = [:]
        x.foldKey = (0..<Int32(n)).map { e in
            let start = x.ids[Int(e)]
            var id = start
            var walked: Set<String> = [id]
            while let node = s.nodes[id], RowText.isSoleLink(node), case .link(let target) = node.runs?.first?.kind, s.nodes[target] != nil {
                if walked.contains(target) {
                    id = start
                    break
                }
                walked.insert(target)
                id = target
            }
            if id == start { return e }
            if let target = entryOf[id] { return target }
            if let extra = extraIndex[id] { return extra }
            let extra = Int32(n + x.extraIds.count)
            extraIndex[id] = extra
            x.extraIds.append(id)
            return extra
        }
        return x
    }

    // MARK: Search

    /// The vocab's range of words `t` starts, by UTF-8 bytes.
    private func prefixRange(_ t: String) -> Range<Int> {
        var lo = 0
        var hi = vocab.count
        while lo < hi {
            let mid = (lo + hi) / 2
            if vocab[mid].utf8.lexicographicallyPrecedes(t.utf8) { lo = mid + 1 } else { hi = mid }
        }
        var end = lo
        while end < vocab.count && SearchWords.starts(vocab[end], with: t) { end += 1 }
        return lo..<end
    }

    private func mark(_ mask: inout [Bool], _ word: Int) {
        for e in postings[word] { mask[Int(e)] = true }
    }

    /// The vocab's words holding `t` past their start, most held first: a word inside another.
    private func insideWords(_ t: String) -> [Int] {
        guard t.utf16.count >= 3, t.unicodeScalars.allSatisfy(SearchWords.isLetterOrNumber) else { return [] }
        let found = vocab.indices.filter { SearchWords.indexOf(vocab[$0], t) > 0 }
        return Array(sortedByCount(found).prefix(8))
    }

    /// A typed word's neighbours one edit away, most held first.
    private func typoWords(_ t: String) -> [Int] {
        guard t.utf16.count >= SearchWords.typoMinLetters else { return [] }
        return Array(sortedByCount(SearchWords.editsOf(t).compactMap { vocabIndex[$0] }).prefix(8))
    }

    private func sortedByCount(_ words: [Int]) -> [Int] {
        words.sorted { a, b in
            postings[a].count != postings[b].count
                ? postings[a].count > postings[b].count
                : vocab[a].utf8.lexicographicallyPrecedes(vocab[b].utf8)
        }
    }

    /// A name a search found, with `namedFrom`'s sort keys.
    private struct Named {
        let e: Int32
        let exact: Bool
        let tagged: Bool
        let words: Int32
        let units: Int32
        let rank: Int32
    }

    func search(_ query: String, limit: Int = SearchIndex.limit) -> SearchFound {
        let typed = SearchWords.typedWords(query)
        let words = typed.words
        guard !words.isEmpty, snapshot != nil else { return SearchFound(results: [], total: 0) }
        let n = ids.count

        // Each typed word's nodes: those whose words it starts, then with its other forms.
        var prefixes: [[Bool]] = []
        var matches: [[Bool]] = []
        var held: [Bool] = []
        for k in words.indices {
            var prefix = [Bool](repeating: false, count: n)
            let range = prefixRange(words[k])
            for i in range { mark(&prefix, i) }
            var match = prefix
            var variantHeld = false
            for v in typed.variants[k] {
                if let i = vocabIndex[v] {
                    mark(&match, i)
                    variantHeld = true
                }
            }
            prefixes.append(prefix)
            matches.append(match)
            held.append(!range.isEmpty || variantHeld)
        }
        var every = matches[0]
        for k in matches.indices.dropFirst() {
            let m = matches[k]
            for e in 0..<n where every[e] && !m[e] { every[e] = false }
        }

        // The nodes carrying a tag whose name matches.
        var carriers = [Bool](repeating: false, count: n)
        for r in SearchWords.rankByNames(Array(tagNames.indices), query, { [tagWords[$0]] }) where r.match != nil {
            for e in carrying[r.item] { carriers[Int(e)] = true }
        }

        // One walk of `order`: each found entry's tier, the buckets left in decision 32's order.
        let single = words.count == 1
        let prefix0 = prefixes[0]
        var named: [Named] = []
        var buckets: [[Int32]] = Array(repeating: [], count: SearchTier.near.rawValue)
        var found = 0
        for e32 in order {
            let e = Int(e32)
            guard every[e] || carriers[e] else { continue }
            found += 1
            // Named: the title, then each other name, the one with the fewest words kept.
            let can = nameable[e]
            var best: (words: Int, units: Int32, exact: Bool)?
            if can == 2, SearchWords.startsWithWords(titles[e], words) {
                best = (titles[e].count, titleUnits[e], titles[e] == words)
            }
            if can >= 1 {
                let names = aliases[e]
                for i in names.indices where SearchWords.startsWithWords(names[i], words) {
                    if best == nil || names[i].count < best!.words { best = (names[i].count, aliasUnits[e][i], names[i] == words) }
                }
            }
            if let best {
                named.append(Named(e: e32, exact: best.exact, tagged: tagged[e], words: Int32(best.words), units: best.units, rank: rankOf[e]))
                continue
            }
            let tier: SearchTier
            if titles[e] == words || aliases[e].contains(words) {
                tier = .exactly
            } else if single
                ? prefix0[e]
                : (SearchWords.holdsRun(titles[e], words) || aliases[e].contains { SearchWords.holdsRun($0, words) } || SearchWords.holdsRun(notes[e], words)) {
                tier = .inOrder
            } else if !aliases[e].isEmpty && SearchWords.matchesWords(aliases[e].flatMap { $0 }, typed) {
                tier = .otherName
            } else if carriers[e] {
                tier = .tag
            } else {
                tier = .everyWord
            }
            buckets[tier.rawValue - 1].append(e32)
        }
        // `namedFrom`'s sort, on integer keys.
        named.sort { a, b in
            if a.exact != b.exact { return a.exact }
            if a.tagged != b.tagged { return a.tagged }
            if a.words != b.words { return a.words < b.words }
            if a.units != b.units { return a.units < b.units }
            return a.rank < b.rank
        }

        // A typo's neighbours, or a word inside another, while the list has room.
        var nearEntries: [Int32] = []
        var near: [String] = []
        if found < Self.room {
            var candidates: [[Bool]]?
            if held.contains(false) {
                var each: [[Bool]] = []
                var ok = true
                for k in words.indices {
                    if held[k] {
                        each.append(matches[k])
                        continue
                    }
                    var chosen = typoWords(words[k])
                    if chosen.isEmpty {
                        chosen = insideWords(words[k])
                    } else {
                        near += chosen.map { vocab[$0] }
                    }
                    if chosen.isEmpty {
                        ok = false
                        break
                    }
                    var mask = [Bool](repeating: false, count: n)
                    for i in chosen { mark(&mask, i) }
                    each.append(mask)
                }
                if ok { candidates = each }
            } else {
                let inside = words.map(insideWords)
                if inside.contains(where: { !$0.isEmpty }) {
                    candidates = words.indices.map { k in
                        var mask = matches[k]
                        for i in inside[k] { mark(&mask, i) }
                        return mask
                    }
                }
            }
            if let candidates {
                for e32 in order {
                    let e = Int(e32)
                    if every[e] || carriers[e] { continue }
                    if candidates.allSatisfy({ $0[e] }) { nearEntries.append(e32) }
                }
                if nearEntries.count > Self.nearCap { nearEntries = [] }
            }
        }

        // Fold and cut in one walk: each node once, only the results shown built.
        var seen = [Bool](repeating: false, count: n + extraIds.count)
        var results: [SearchResult] = []
        results.reserveCapacity(min(limit, found + nearEntries.count))
        var total = 0
        func take(_ e: Int32, _ tier: SearchTier, _ near: [String]) {
            let key = Int(foldKey[Int(e)])
            if seen[key] { return }
            seen[key] = true
            total += 1
            if results.count < limit {
                results.append(SearchResult(id: key < n ? ids[key] : extraIds[key - n], tier: tier, near: near))
            }
        }
        for r in named { take(r.e, .named, []) }
        for (i, bucket) in buckets.enumerated() {
            let tier = SearchTier(rawValue: i + 1)!
            for e in bucket { take(e, tier, []) }
        }
        for e in nearEntries { take(e, .near, near) }
        return SearchFound(results: results, total: total)
    }

    // MARK: Unlinked mentions

    /// The names a page's Unlinked mentions look for (`mentionMatch`, `nodeNames`): its text as a label reads it
    /// and its other names, each of 4 UTF-8 bytes or more, as their words. A formula goes by its name, and a
    /// search with no title of its own by none.
    static func mentionNames(of node: SnapshotNode) -> [[String]] {
        var main = node.kind == "formula" ? (node.formula?.name ?? node.title) : node.title
        if node.kind == "search" && main == "Untitled search" { main = "" }
        let all = [main.trimmingCharacters(in: .whitespacesAndNewlines)] + (node.aliases ?? [])
        return all.filter { $0.utf8.count >= 4 }.map(SearchWords.searchWords).filter { !$0.isEmpty }
    }

    /// An entry's `mentionable` flags.
    private static func mentionable(_ id: String, _ node: SnapshotNode, in s: GraphSnapshot, parents: [String: [String]]) -> UInt8 {
        let listed = parents[id] != nil && node.kind != "code" && s.fields[id] == nil
        return (listed ? 1 : 0) | (holdsSpans(node) ? 2 : 0)
    }

    /// Whether a row's text holds a link, an address or a file: the Mac's `MAY_HOLD_SPANS`.
    private static func holdsSpans(_ node: SnapshotNode) -> Bool {
        node.runs?.contains { run in
            switch run.kind {
            case .link, .web, .file: true
            case .text, .code: false
            }
        } ?? false
    }

    /// Whether a run is one Unlinked mentions read past (`blankLinkSpans`): a link, a web address, a file, a formula.
    private static func blanked(_ run: SnapshotRun) -> Bool {
        switch run.kind {
        case .link, .web, .file: true
        case .text: run.formula != nil
        case .code: false
        }
    }

    /// A row's words with its links, web addresses, files and formulas made spaces (`blankLinkSpans`), so no
    /// word of it reads from inside one.
    static func wordsOutsideLinks(_ runs: [SnapshotRun]) -> [String] {
        var text = ""
        for run in runs { text += blanked(run) ? " " : run.s }
        return SearchWords.searchWords(text)
    }

    /// Of a row whose text says one of `names` as the index reads it, its links by their labels, whether it still
    /// says one with its links, addresses, files and formulas made spaces, and has no link to `page` (the Mac's
    /// `unlinkedText`). `ascii`: every word of the names is ASCII, so a label's lower case is its folded words.
    static func saysOutsideLinks(_ node: SnapshotNode, page: String, names: [[String]], ascii: Bool) -> Bool {
        guard let runs = node.runs, holdsSpans(node) else { return true }
        for run in runs {
            if case .link(let id) = run.kind, id == page { return false }
        }
        if ascii && blankingKeeps(runs, names) { return true }
        let words = wordsOutsideLinks(runs)
        for name in names where SearchWords.holdsInOrder(words, name) { return true }
        return false
    }

    /// Whether making the row's blanked runs spaces leaves every name its text says said, without reading its words
    /// again: each such run is ASCII, holds none of the names' words even inside another, and starts and ends where
    /// a word does. The words a match is made of then all come from the runs kept, side by side as before.
    private static func blankingKeeps(_ runs: [SnapshotRun], _ names: [[String]]) -> Bool {
        func wordy(_ s: Unicode.Scalar?) -> Bool {
            guard let s else { return false }
            return SearchWords.isLetterOrNumber(s) || SearchWords.isMark(s)
        }
        var before: Unicode.Scalar? = nil
        for (i, run) in runs.enumerated() {
            if blanked(run) {
                guard run.s.utf8.allSatisfy({ $0 < 0x80 }) else { return false }
                let lower = run.s.lowercased()
                for name in names {
                    for word in name where lower.contains(word) { return false }
                }
                let first = run.s.unicodeScalars.first, last = run.s.unicodeScalars.last
                if wordy(before) && wordy(first) { return false }
                if i + 1 < runs.count, wordy(last), wordy(runs[i + 1].s.unicodeScalars.first) { return false }
            }
            before = run.s.unicodeScalars.last ?? before
        }
        return true
    }

    /// "Unlinked mentions" (`unlinked-mentions.ts`): the rows whose text says one of the page's names, its words
    /// whole and in order, outside every link, with no link to the page, one entry a place in "Mentioned in"'s
    /// order. None on a tag's page or a field's. The candidates are each name's rarest word's nodes, as the
    /// Mac's full-text index finds them, kept when their text says a name as the index reads it; a row holding
    /// a link, an address or a file is read again with those made spaces (`MAY_HOLD_SPANS`). Left out: the page
    /// itself, code, a field's definition, a value with no row.
    func unlinked(of id: String, in relations: RelationIndex) -> [RelationIndex.Entry] {
        guard let s = snapshot, let page = s.nodes[id], tagOf[id] == nil, s.fields[id] == nil else { return [] }
        let names = Self.mentionNames(of: page)
        if names.isEmpty { return [] }
        let ascii = names.allSatisfy { $0.allSatisfy { $0.utf8.allSatisfy { $0 < 0x80 } } }
        var candidates: [Int32] = []
        for name in names {
            let held = name.map { vocabIndex[$0] }
            // A word no node holds: no row says this name.
            guard !held.contains(where: { $0 == nil }) else { continue }
            let rarest = held.compactMap { $0 }.min { postings[$0].count < postings[$1].count }!
            candidates += postings[rarest]
        }
        if names.count > 1 {
            candidates.sort()
            candidates = candidates.reduce(into: []) { out, e in if out.last != e { out.append(e) } }
        }
        func says(_ words: [String]) -> Bool {
            for name in names where SearchWords.holdsInOrder(words, name) { return true }
            return false
        }
        // Each row found, with its last edit, for the list's order: the newest edit first, then by id.
        var found: [(id: String, updated: Double)] = []
        for e32 in candidates {
            let e = Int(e32)
            let flags = mentionable[e]
            guard flags & 1 != 0, ids[e] != id, says(titles[e]) else { continue }
            if flags & 2 != 0 {
                guard let node = s.nodes[ids[e]], Self.saysOutsideLinks(node, page: id, names: names, ascii: ascii) else { continue }
            }
            found.append((ids[e], updated[e]))
        }
        for cid in unindexed where cid != id {
            guard let node = s.nodes[cid], node.kind != "code", s.fields[cid] == nil, says(SearchWords.searchWords(node.title)),
                  Self.saysOutsideLinks(node, page: id, names: names, ascii: ascii) else { continue }
            found.append((cid, node.updated))
        }
        found.sort { a, b in a.updated != b.updated ? a.updated > b.updated : a.id < b.id }
        return relations.placed(sorted: found.map(\.id))
    }

    /// `unlinked(of:in:)` off the main thread, for a page to take when it lands.
    @concurrent func unlinkedLater(of id: String, in relations: RelationIndex) async -> [RelationIndex.Entry] {
        unlinked(of: id, in: relations)
    }

    // MARK: Path

    /// A node's label in a path: a section's title, a tag by its name, a Calendar node as the Mac names it
    /// (`CalendarNames`). `bare`: a day with no year, as a trail names it under its year's crumb.
    private func label(_ id: String, bare: Bool = false) -> String {
        guard let s = snapshot, let node = s.nodes[id] else { return "…" }
        if [s.roots.home, s.roots.library, s.roots.calendar, s.roots.tags].contains(id) { return node.title }
        if let tag = tagOf[id] { return tag.replacingOccurrences(of: "_", with: " ") }
        if let e = calendar[id] { return bare ? e.bare : e.name }
        return node.title.isEmpty ? "…" : node.title
    }

    /// The nodes above a node, top first: each step a place outside the Library first, then the oldest,
    /// the Library after those and Favorites last (the desktop's `LOCATION_ORDER`); Root left out.
    private func above(_ id: String) -> [String] {
        guard let s = snapshot else { return [] }
        func rank(_ p: String) -> Int { p == Self.favoritesId ? 2 : p == s.roots.library ? 1 : 0 }
        var out: [String] = []
        var walked: Set<String> = [id]
        var at = id
        for _ in 0..<32 {
            let next = (parents[at] ?? []).filter { !walked.contains($0) }.min { a, b in
                if rank(a) != rank(b) { return rank(a) < rank(b) }
                let ca = s.nodes[a]?.created ?? 0
                let cb = s.nodes[b]?.created ?? 0
                return ca != cb ? ca < cb : a < b
            }
            guard let next, next != Self.rootId else { break }
            walked.insert(next)
            out.append(next)
            at = next
        }
        return out.reversed()
    }

    /// The path's crumbs under a result, the desktop's rule (`pathCrumbs`, `buildBreadcrumb`):
    /// nil when there are none, or they are the Library alone; Favorites named nowhere. A value
    /// with no place names its holder's path, its holder and the field.
    func crumbs(of id: String) -> [String]? {
        crumbItems(of: id)?.map(\.label)
    }

    /// The path's crumbs as drawn: each with its node's icon before it, as the Mac's crumbs show it.
    func shownCrumbs(of id: String) -> [String]? {
        crumbItems(of: id)?.map(\.shown)
    }

    /// A path's crumb: the node it opens, none on a value's field, and that node's icon.
    struct Crumb: Equatable {
        let id: String?
        let label: String
        var icon: String? = nil

        /// The label as drawn, the icon and a no-break space before it.
        var shown: String { RowText.titled(label, icon: icon) }
    }

    /// `crumbs(of:)` with each crumb's node, for the path above a page. A trail
    /// that holds a year's crumb names the days under it without their year (the Mac's `yearShown`).
    /// `place`: the parent a row is listed at, when a list gives a row once a place (a relation's entry): the path
    /// is then that place's, whichever place the node's own path would take.
    func crumbItems(of id: String, trail: Bool = false, through place: String? = nil) -> [Crumb]? {
        guard let s = snapshot else { return nil }
        let nodes: [String]
        var tail: [Crumb] = []
        if let place {
            nodes = (above(place) + [place]).filter { $0 != Self.favoritesId && $0 != Self.rootId }
            if nodes == [s.roots.library] { return nil }
        } else if parents[id] == nil, let h = holder[id] {
            nodes = above(h.node).filter { $0 != Self.favoritesId } + [h.node]
            tail = [Crumb(id: nil, label: s.fields[h.field]?.name ?? h.field)]
        } else {
            nodes = above(id).filter { $0 != Self.favoritesId }
            if nodes == [s.roots.library] { return nil }
        }
        let bare = trail && nodes.contains { calendar[$0]?.level == .year }
        let items = nodes.map { Crumb(id: $0, label: label($0, bare: bare), icon: s.nodes[$0]?.icon) } + tail
        return items.isEmpty ? nil : items
    }

    /// The path's line within `limit` UTF-16 units: whole when it fits, else
    /// "… › " and the most last crumbs that fit, whole, never fewer than the
    /// last two: a value's holder and its field, a row's parent and the one
    /// above it (decision 17; the first build kept one, and four of nine
    /// "projecto" values under long meeting titles read "… › projecto").
    /// The line's head truncation shows the end of a line still too long.
    static func pathLine(_ crumbs: [String], limit: Int) -> String {
        let joined = crumbs.joined(separator: " › ")
        if joined.utf16.count <= limit || crumbs.count <= 2 { return joined }
        let lead = "… › "
        var kept = Array(crumbs.suffix(2))
        var length = lead.utf16.count + kept.joined(separator: " › ").utf16.count
        for crumb in crumbs.dropLast(2).reversed() {
            let next = length + 3 + crumb.utf16.count
            if next > limit { break }
            kept.insert(crumb, at: 0)
            length = next
        }
        return lead + kept.joined(separator: " › ")
    }
}
