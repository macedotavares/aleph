import Foundation

/// A row a page shows, at its depth under the page's node.
nonisolated struct VisibleRow: Identifiable, Sendable, Equatable {
    /// Its path from the page's node, each step its place among its siblings
    /// and its id: a clone shown twice is two rows, each opened on its own.
    let id: String
    let node: String
    let depth: Int
    let clone: Bool
    /// The row holds a node above it on its own path, so it stops there.
    let cycle: Bool
    /// The key of the row it sits under, "" for the page itself: where a search's results find their look.
    var parent = ""
    /// Whether it has something to open, where a list's filter decides; nil: as its node has.
    var holds: Bool? = nil
    /// The plain values of a formula's list (FX6), drawn here in place of a node's row;
    /// `node` is then the formula.
    var values: [String]? = nil
    /// The first of a formula's list, with rows typed above it: a rule stands between them.
    var ruled = false
    /// The node whose list it stands in: a search node's results, or a list's rows. That node's view says what the
    /// row shows besides its text and where a group's heading falls (backlog #1778, #1803); nil outside a list.
    var list: String? = nil
    /// A line of cards, for a list laid out as Cards (backlog #1773): one entry holds a line, so the page builds only the lines near the screen.
    /// `node` is then the list, whose `cards` say what each card draws.
    var cards: [CardSlot]? = nil
    /// How many cards a line of this list holds, so the last line's cards keep the width of the others.
    var columns = 1
    /// A Template row its day draws from no block (`DrawnTemplate`): `node` is then the Template row, drawn as
    /// its copy reads, read only.
    var drawn = false
}

/// A card in a line: the row it stands for, under the key the row would have in an outline.
nonisolated struct CardSlot: Identifiable, Sendable, Equatable {
    let id: String
    let node: String
    let clone: Bool
    /// The card's node sits above it on its own path.
    let cycle: Bool
    /// Whether the node has something to open, where a list's filter decides; nil: as the node has.
    var holds: Bool? = nil
    /// A Template row its day draws from no block (`DrawnTemplate`): `node` is then the Template row, drawn as its copy reads.
    var drawn = false
}

nonisolated enum Outline {
    /// The rows under a node as the desktop lists them: a search node's are its results,
    /// and a formula's are the rows typed there, then the nodes of its list.
    static func children(of node: SnapshotNode) -> [Row] {
        if node.kind == "search" { return (node.results ?? []).map { Row(id: $0, clone: nil) } }
        return (node.rows ?? []) + listed(node)
    }

    /// The nodes of a formula's list (FX6, docs/plans/fx6-nodes-and-lists.md D30), which
    /// the Mac worked out and the snapshot carries as the formula's `results`.
    static func listed(_ node: SnapshotNode) -> [Row] {
        node.kind == "formula" ? (node.results ?? []).map { Row(id: $0, clone: nil) } : []
    }

    /// The plain values of a formula's list, as the Mac shows each.
    static func values(of node: SnapshotNode) -> [String] {
        node.kind == "formula" ? (node.formula?.items ?? []) : []
    }

    /// Whether a row has something to open: rows, results, a list's items or fields.
    static func hasContent(_ node: SnapshotNode, in s: GraphSnapshot? = nil) -> Bool {
        !children(of: node).isEmpty || hasFields(node, in: s) || !values(of: node).isEmpty
    }

    /// Whether a row shows fields when open: the lines its table lists (`FieldTable`), or with no
    /// snapshot to read its tags in, the values it holds.
    static func hasFields(_ node: SnapshotNode, in s: GraphSnapshot?) -> Bool {
        guard let s else { return !(node.fields ?? []).isEmpty }
        return !FieldTable.lines(of: node, in: s).isEmpty
    }

    /// The filter a node's rows show by: its own list's, else the one it sits under,
    /// as the Mac carries a list's filter down its outline (docs/plans/view-filter.md).
    static func filter(of node: SnapshotNode, above: SnapshotFilter?) -> SnapshotFilter? {
        node.kind == "search" ? above : (node.filter ?? above)
    }

    /// The rows `node` shows within `filter`: those it names under the node, or every row with none.
    /// A search node's results are its own, and so are the nodes of a formula's list.
    static func children(of id: String, _ node: SnapshotNode, within filter: SnapshotFilter?) -> [Row] {
        guard let filter, node.kind != "search" else { return children(of: node) }
        let shown = Set(filter.shown[id] ?? [])
        return (node.rows ?? []).filter { shown.contains($0.id) } + listed(node)
    }

    /// The days whose Template rows a page draws among its rows (`DrawnTemplate`, backlog #1586).
    struct Drawing {
        /// What the day the page is, or stands in, draws.
        var page: DrawnTemplate.Plan?
        /// Each Calendar day's date by its node id (`Derived.dayOf`): a day met as a row draws its own.
        var dayOf: [String: String] = [:]
    }

    /// The rows a list shows with the rows its day draws among them (`DrawnTemplate.Plan.entries`): those of
    /// its own, then a formula's list after them. A search's results draw none.
    static func entries(of id: String, _ node: SnapshotNode, shown: [Row], plan: DrawnTemplate.Plan?) -> [DrawnTemplate.Entry] {
        let typed = Array(shown.prefix(shown.count - listed(node).count))
        let rest = shown.dropFirst(typed.count).map(DrawnTemplate.Entry.held)
        guard let plan, node.kind != "search" else { return typed.map(DrawnTemplate.Entry.held) + rest }
        return plan.entries(of: id, held: typed, ordered: DrawnTemplate.ordered(node.view)) + rest
    }

    /// The node a page walks from: its own, or an empty one for a day the snapshot holds no node for, whose
    /// rows are those it draws.
    private static func root(_ id: String, in snapshot: GraphSnapshot, drawing: Drawing?) -> SnapshotNode? {
        if let node = snapshot.nodes[id] { return node }
        guard drawing?.page?.day == id else { return nil }
        return SnapshotNode(
            title: "", runs: nil, kind: nil, note: nil, task: nil, closedAt: nil, created: 0, updated: 0,
            tags: nil, aliases: nil, fields: nil, rows: nil, results: nil, orphan: nil
        )
    }

    /// The rows a page shows under `page`, those in `open` opened. With a `width` (the page's, in points), a list laid out
    /// as Cards shows its rows as lines of cards, each level taking `RowView.indent` off the width; without one, as rows.
    /// A card is never opened, so nothing under it is walked.
    /// A Cards list's line ends before each card `breaks` names, so a group's heading stands over a line of its own (backlog #1803).
    /// With `drawing`, a day's rows, and the rows of the copies under it, take the Template rows it draws.
    static func rows(
        of page: String, in snapshot: GraphSnapshot, open: Set<String>, width: CGFloat? = nil, breaks: Set<String> = [],
        drawing: Drawing? = nil
    ) -> [VisibleRow] {
        var out: [VisibleRow] = []
        var plans: [String: DrawnTemplate.Plan?] = [:]
        /// What a row's rows draw: a day's own, worked out once a walk; any other row's, the day's above it.
        func plan(of id: String, above: DrawnTemplate.Plan?) -> DrawnTemplate.Plan? {
            guard let drawing, let day = drawing.dayOf[id] else { return above }
            if let known = plans[day] { return known }
            let made = DrawnTemplate.plan(day: day, in: snapshot)
            plans[day] = .some(made)
            return made
        }
        /// A drawn row, and while it is open the rows under it, every one of them drawn.
        func walkDrawn(_ seed: DrawnTemplate.Seed, key: String, at i: Int, depth: Int, list: String?) {
            guard snapshot.nodes[seed.id] != nil else { return }
            let k = "\(key)/\(i):\(seed.id)"
            var visible = VisibleRow(id: k, node: seed.id, depth: depth, clone: false, cycle: false)
            visible.parent = key
            visible.list = list
            visible.drawn = true
            visible.holds = DrawnTemplate.holds(seed, in: snapshot)
            out.append(visible)
            guard visible.holds == true, open.contains(k) else { return }
            for (j, under) in seed.under.enumerated() { walkDrawn(under, key: k, at: j, depth: depth + 1, list: nil) }
        }
        func walk(_ id: String, key: String, depth: Int, path: Set<String>, above: SnapshotFilter?, drawn: DrawnTemplate.Plan?) {
            guard let node = depth == 0 ? root(id, in: snapshot, drawing: drawing) : snapshot.nodes[id] else { return }
            let within = filter(of: node, above: above)
            // A filter on the list's own rows alone (the Library's) stops there: the rows under each show whole.
            let below = within?.ownRows == true ? nil : within
            let cardWidth = width.map { $0 - CGFloat(depth) * RowView.indent }
            let asCards = cardWidth != nil && node.layout == "cards" && node.kind != "formula"
            let items = Outline.entries(of: id, node, shown: children(of: id, node, within: within), plan: drawn)
            // A formula's list stands after the rows typed there, a rule between the two.
            let typed = items.count - listed(node).count
            var slots: [CardSlot] = []
            for (i, item) in items.enumerated() {
                let row: Row
                switch item {
                case .held(let held): row = held
                case .drawn(let seed):
                    // On a Cards list a drawn row is a card, with its text alone, as the Mac's.
                    if asCards {
                        if snapshot.nodes[seed.id] != nil {
                            var slot = CardSlot(id: "\(key)/\(i):\(seed.id)", node: seed.id, clone: false, cycle: false)
                            slot.drawn = true
                            slots.append(slot)
                        }
                    } else {
                        walkDrawn(seed, key: key, at: i, depth: depth, list: id)
                    }
                    continue
                }
                guard snapshot.nodes[row.id] != nil else { continue }
                let k = "\(key)/\(i):\(row.id)"
                let cycle = path.contains(row.id)
                if asCards {
                    var slot = CardSlot(id: k, node: row.id, clone: row.clone == true, cycle: cycle)
                    if within != nil, let child = snapshot.nodes[row.id] {
                        let under = children(of: row.id, child, within: filter(of: child, above: below))
                        slot.holds = !under.isEmpty || hasFields(child, in: snapshot) || !values(of: child).isEmpty
                    }
                    slots.append(slot)
                    continue
                }
                var visible = VisibleRow(id: k, node: row.id, depth: depth, clone: row.clone == true, cycle: cycle)
                visible.ruled = i == typed && typed > 0
                visible.parent = key
                visible.list = id
                // Under a filter, a row opens on the rows it shows there: its bullet says so.
                if within != nil, let child = snapshot.nodes[row.id] {
                    let under = children(of: row.id, child, within: filter(of: child, above: below))
                    visible.holds = !under.isEmpty || hasFields(child, in: snapshot) || !values(of: child).isEmpty
                }
                // A day, or a copy, with Template rows drawn under it has rows to open.
                let draws = plan(of: row.id, above: drawn)
                if draws?.draws(in: row.id) == true, snapshot.nodes[row.id]?.kind != "search" { visible.holds = true }
                out.append(visible)
                if !cycle, open.contains(k) {
                    walk(row.id, key: k, depth: depth + 1, path: path.union([row.id]), above: below, drawn: draws)
                }
            }
            if let cardWidth, !slots.isEmpty {
                let columns = Cards.columns(width: cardWidth)
                let heads = Set(slots.indices.filter { breaks.contains(slots[$0].id) })
                for range in Cards.lines(of: slots.count, columns: columns, breaks: heads) {
                    var line = VisibleRow(id: "\(key)/cards:\(range.lowerBound)", node: id, depth: depth, clone: false, cycle: false)
                    line.parent = key
                    line.cards = Array(slots[range])
                    line.columns = columns
                    line.list = id
                    out.append(line)
                }
            }
            // A list of plain values: no node to open, so one row holds them all.
            let plain = values(of: node)
            if !plain.isEmpty {
                var block = VisibleRow(id: "\(key)/values", node: id, depth: depth, clone: false, cycle: false)
                block.values = plain
                block.ruled = typed > 0
                out.append(block)
            }
        }
        walk(page, key: "", depth: 0, path: [page], above: nil, drawn: drawing?.page)
        return out
    }
}

/// A row of a node read as a document: a heading at its depth, or a paragraph.
nonisolated struct DocumentRow: Identifiable, Sendable, Equatable {
    let id: String
    let node: String
    /// 1 for a row of the page itself, 2 for a row under that, and so on; nil for a paragraph.
    let heading: Int?
    /// The key of the row it sits under, "" for the page itself.
    var parent = ""
    /// The node whose list it stands in, whose view says what it shows besides its text (backlog #1792, #1803).
    var list: String? = nil
    /// A Template row its day draws from no block, read as its copy reads (`DrawnTemplate`).
    var drawn = false
}

extension Outline {
    /// The rows under `page` read as the desktop reads Document: every row open, a row with rows a heading at
    /// its depth and a row without a paragraph. A search node's results are paragraphs, their own rows closed
    /// (docs/plans/document-view.md, Search results as a document), and so are the nodes of a formula's list.
    /// A row met again on its own path stops there. With `drawn`, what the day the page is, or stands in, draws:
    /// its Template rows stand among the rows, each read as its copy reads.
    static func document(of page: String, in snapshot: GraphSnapshot, drawn: DrawnTemplate.Plan? = nil) -> [DocumentRow] {
        var out: [DocumentRow] = []
        func walkDrawn(_ seed: DrawnTemplate.Seed, key: String, at i: Int, depth: Int, list: String?) {
            guard snapshot.nodes[seed.id] != nil else { return }
            let k = "\(key)/\(i):\(seed.id)"
            let opens = DrawnTemplate.holds(seed, in: snapshot)
            var row = DocumentRow(id: k, node: seed.id, heading: opens ? depth : nil, parent: key, list: list)
            row.drawn = true
            out.append(row)
            guard opens else { return }
            for (j, under) in seed.under.enumerated() { walkDrawn(under, key: k, at: j, depth: depth + 1, list: nil) }
        }
        func walk(_ id: String, key: String, depth: Int, path: Set<String>, above: SnapshotFilter?) {
            guard let node = snapshot.nodes[id] else { return }
            let within = filter(of: node, above: above)
            let below = within?.ownRows == true ? nil : within
            let items = entries(of: id, node, shown: children(of: id, node, within: within), plan: drawn)
            let typed = items.count - listed(node).count
            for (i, item) in items.enumerated() {
                let row: Row
                switch item {
                case .held(let held): row = held
                case .drawn(let seed):
                    walkDrawn(seed, key: key, at: i, depth: depth, list: id)
                    continue
                }
                guard let child = snapshot.nodes[row.id] else { continue }
                let k = "\(key)/\(i):\(row.id)"
                let opens = node.kind != "search" && i < typed && !path.contains(row.id)
                let under = opens ? children(of: row.id, child, within: filter(of: child, above: below)) : []
                if under.isEmpty && !(opens && drawn?.draws(in: row.id) == true) {
                    out.append(DocumentRow(id: k, node: row.id, heading: nil, parent: key, list: id))
                } else {
                    out.append(DocumentRow(id: k, node: row.id, heading: depth, parent: key, list: id))
                    walk(row.id, key: k, depth: depth + 1, path: path.union([row.id]), above: below)
                }
            }
        }
        walk(page, key: "", depth: 1, path: [page], above: nil)
        return out
    }
}

/// What the phone works out from a snapshot, once a read.
nonisolated struct Derived: Sendable {
    /// Each node's backlinks: the nodes whose runs or field values name it, latest edit first.
    let backlinks: [String: [String]]
    /// Each tag block's name, by its id.
    let tagOf: [String: String]
    /// Each calendar day's date by its id, `2026-10-21`.
    let dayOf: [String: String]
    /// Each place's Made here: the notes made there, newest first, as the Mac lists them.
    var madeHere: [String: [String]] = [:]
    /// Each row's count of done and all tasks directly under it (#1780).
    var taskCounts: [String: TaskCount] = [:]
    /// Each tag's name to the nodes carrying it, or a tag that extends it, newest edit first, as the Mac's "Tagged with this".
    var taggedWith: [String: [String]] = [:]
    /// Each field's definition id to the nodes holding it with a value and no tag giving it, by name, as the Mac's "Held by".
    var heldBy: [String: [String]] = [:]
    /// The nodes each Calendar day's Date values date on it, for its "Appears as" groups (backlog #1800).
    var dated: DatedIndex = .empty
    /// Each Calendar node's name as the Mac shows it (`CalendarNames`), by its id.
    var calendar: [String: CalendarNames.Entry] = [:]
    /// The value blocks that are their holder's own, which a group's heading reads as their text (`ownValues`).
    var ownValues: Set<String> = []

    static let empty = Derived(backlinks: [:], tagOf: [:], dayOf: [:])

    @concurrent static func of(_ s: GraphSnapshot) async -> Derived {
        let days = Set(s.days.values)
        var links: [String: Set<String>] = [:]
        for (id, node) in s.nodes {
            for run in node.runs ?? [] {
                if case .link(let target) = run.kind, target != id { links[target, default: []].insert(id) }
            }
            for field in node.fields ?? [] {
                // A Date value naming a Calendar day dates the node on it, and the day lists it under its field (`DatedIndex`).
                let dates = DatedIndex.reads(field.field, in: s)
                for value in field.values where value != id && s.nodes[value] != nil && !(dates && days.contains(value)) {
                    links[value, default: []].insert(id)
                }
            }
        }
        let backlinks = links.mapValues { from in
            from.sorted { (s.nodes[$0]?.updated ?? 0) > (s.nodes[$1]?.updated ?? 0) }
        }
        var made: [String: [String]] = [:]
        for (id, node) in s.nodes {
            if let place = node.madeAt { made[place, default: []].append(id) }
        }
        return Derived(
            backlinks: backlinks,
            tagOf: Dictionary(s.tags.map { ($1.id, $0) }, uniquingKeysWith: { a, _ in a }),
            dayOf: Dictionary(s.days.map { ($1, $0) }, uniquingKeysWith: { a, _ in a }),
            madeHere: made.mapValues { ids in
                ids.sorted { ((s.nodes[$0]?.created ?? 0), $0) > ((s.nodes[$1]?.created ?? 0), $1) }
            },
            taskCounts: TaskCount.all(in: s.nodes),
            taggedWith: tagged(in: s),
            heldBy: held(in: s),
            dated: DatedIndex(s),
            calendar: CalendarNames.entries(in: s),
            ownValues: ownValues(in: s)
        )
    }

    /// The value blocks that are their holder's own (backlog #1803): a field's value whose node one value names and
    /// no row places. Every value the Mac makes has such a block, so two rows that hold the same words hold two of
    /// them; the Mac's `fieldFacts` reads each as its text, so they stand in one group. A value another value names
    /// too, or a row places (an option, a mentioned node), is a node of its own.
    static func ownValues(in s: GraphSnapshot) -> Set<String> {
        var named: [String: Int] = [:]
        for node in s.nodes.values {
            for field in node.fields ?? [] {
                for value in field.values where s.nodes[value] != nil { named[value, default: 0] += 1 }
            }
        }
        var own = Set(named.compactMap { $0.value == 1 ? $0.key : nil })
        for node in s.nodes.values where !own.isEmpty {
            for row in node.rows ?? [] { own.remove(row.id) }
        }
        return own
    }

    /// A tag and every tag it extends, by name, itself first; a loop in `extends` is walked once.
    static func lineage(of tag: String, in s: GraphSnapshot) -> [String] {
        var seen: [String] = []
        var queue = [tag]
        while let next = queue.popLast() {
            guard !seen.contains(next) else { continue }
            seen.append(next)
            queue.append(contentsOf: s.tags[next]?.extends ?? [])
        }
        return seen
    }

    /// Each tag's carriers: a node counts for every tag it carries and for each tag those extend, once however many.
    static func tagged(in s: GraphSnapshot) -> [String: [String]] {
        var by: [String: Set<String>] = [:]
        for (id, node) in s.nodes {
            for tag in node.tags ?? [] {
                for name in lineage(of: tag, in: s) { by[name, default: []].insert(id) }
            }
        }
        return by.mapValues { ids in
            ids.sorted { ((s.nodes[$0]?.updated ?? 0), $0) > ((s.nodes[$1]?.updated ?? 0), $1) }
        }
    }

    /// The fields a tag gives its carriers: the definitions in the rows of its `fields` node, and those of the tags it extends.
    static func givenFields(by tag: String, in s: GraphSnapshot) -> Set<String> {
        var out: Set<String> = []
        for name in lineage(of: tag, in: s) {
            guard let node = s.nodes[s.tags[name]?.id ?? ""] else { continue }
            for row in node.rows ?? [] {
                guard let schema = s.nodes[row.id], schema.kind == "fields" else { continue }
                out.formUnion((schema.rows ?? []).map(\.id))
            }
        }
        return out
    }

    /// Each field's ad hoc holders: nodes with a value for it that none of their tags gives, by name.
    static func held(in s: GraphSnapshot) -> [String: [String]] {
        var given: [String: Set<String>] = [:]
        var by: [String: [String]] = [:]
        for (id, node) in s.nodes {
            for field in node.fields ?? [] where !field.values.isEmpty {
                let fromTags = (node.tags ?? []).contains { tag in
                    if given[tag] == nil { given[tag] = givenFields(by: tag, in: s) }
                    return given[tag]?.contains(field.field) == true
                }
                if !fromTags { by[field.field, default: []].append(id) }
            }
        }
        return by.mapValues { ids in
            ids.sorted {
                let a = (s.nodes[$0]?.title ?? "").lowercased(), b = (s.nodes[$1]?.title ?? "").lowercased()
                return a == b ? $0 < $1 : a < b
            }
        }
    }
}

