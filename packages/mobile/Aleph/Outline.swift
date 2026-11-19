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
}

nonisolated enum Outline {
    /// The rows under a node as the desktop lists them: a search node's are its results.
    static func children(of node: SnapshotNode) -> [Row] {
        if node.kind == "search" { return (node.results ?? []).map { Row(id: $0, clone: nil) } }
        return node.rows ?? []
    }

    /// Whether a row has something to open: rows, results or fields.
    static func hasContent(_ node: SnapshotNode) -> Bool {
        !children(of: node).isEmpty || !(node.fields ?? []).isEmpty
    }

    /// The rows a page shows under `page`, those in `open` opened.
    static func rows(of page: String, in snapshot: GraphSnapshot, open: Set<String>) -> [VisibleRow] {
        var out: [VisibleRow] = []
        func walk(_ id: String, key: String, depth: Int, path: Set<String>) {
            guard let node = snapshot.nodes[id] else { return }
            for (i, row) in children(of: node).enumerated() where snapshot.nodes[row.id] != nil {
                let k = "\(key)/\(i):\(row.id)"
                let cycle = path.contains(row.id)
                out.append(VisibleRow(id: k, node: row.id, depth: depth, clone: row.clone == true, cycle: cycle))
                if !cycle, open.contains(k) {
                    walk(row.id, key: k, depth: depth + 1, path: path.union([row.id]))
                }
            }
        }
        walk(page, key: "", depth: 0, path: [page])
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

    static let empty = Derived(backlinks: [:], tagOf: [:], dayOf: [:])

    @concurrent static func of(_ s: GraphSnapshot) async -> Derived {
        var links: [String: Set<String>] = [:]
        for (id, node) in s.nodes {
            for run in node.runs ?? [] {
                if case .link(let target) = run.kind, target != id { links[target, default: []].insert(id) }
            }
            for field in node.fields ?? [] {
                for value in field.values where value != id && s.nodes[value] != nil {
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
            }
        )
    }
}

