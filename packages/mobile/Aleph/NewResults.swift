import Foundation

/// A search node's results that were not among them when its last look ended
/// (docs/plans/new-since-you-looked.md, the phone's half; backlog #132). A look
/// is the time its page is on screen. The phone keeps its own last look, per
/// node, in its defaults and outside the folder, as each computer does.
nonisolated enum NewResults {
    /// Past this many results nothing is kept and nothing is marked.
    static let most = 5000

    static func key(_ node: String) -> String { "aleph:search-seen:\(node)" }

    /// The results kept at the end of the node's last look, or nil when there was none.
    static func read(_ node: String, from defaults: UserDefaults = .standard) -> Set<String>? {
        defaults.stringArray(forKey: key(node)).map(Set.init)
    }

    /// Keeps the results as the page shows them. Written as they show, not when the page goes: a quit leaves no moment to write.
    static func keep(_ node: String, _ ids: [String], in defaults: UserDefaults = .standard) {
        if ids.count > most { defaults.removeObject(forKey: key(node)) } else { defaults.set(ids, forKey: key(node)) }
    }

    /// The results to mark: those not in `seen`. The first look (nil) marks nothing, and nor does a list past `most`.
    static func fresh(_ now: [String], seen: Set<String>?) -> Set<String> {
        guard let seen, now.count <= most else { return [] }
        return Set(now).subtracting(seen)
    }
}
