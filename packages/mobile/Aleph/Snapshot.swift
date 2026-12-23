import Foundation

// The graph as the desktop writes it, `.aleph/snapshot.json` (M2). The
// contract is `packages/shared/src/types/snapshot.ts`; these structs follow
// it by hand. The phone never reads the org file. Each struct's keys are read
// in `SnapshotDecoding.swift`, which says what the phone does with a key or a
// word it doesn't know: a property added here gets its key read there.

/// The snapshot's place in the workspace folder.
nonisolated let snapshotPath = ".aleph/snapshot.json"

/// The marker beside it while the desktop writes no snapshot (EA15b part 13):
/// the workspace has grown past the blocks the phone reads, until M6.
nonisolated let snapshotStoppedPath = ".aleph/snapshot-stopped.json"

/// What the marker holds: when the desktop wrote it, the workspace's blocks
/// then, and the limit they passed. `SnapshotStopped` in the contract.
nonisolated struct SnapshotStopped: Decodable, Sendable, Equatable {
    let version: Int
    let writtenAt: Double
    let blocks: Int
    let limit: Int
}

nonisolated struct GraphSnapshot: Decodable, Sendable {
    /// The format's version, the one the phone knows (`knownVersion`); a reader refuses another.
    let version: Int
    /// When it was written, in ms.
    let writtenAt: Double
    /// The org file it was built from, its SHA-256.
    let orgSha256: String
    /// The org file its search results were run on.
    let resultsSha256: String
    let roots: Roots
    /// Each calendar day's id by its date, `2026-10-20`.
    let days: [String: String]
    /// Each tag by its name, in Org form.
    let tags: [String: Tag]
    /// Each field by its definition's id.
    let fields: [String: Field]
    let nodes: [String: SnapshotNode]
    /// Each site's icon by its site (its host, `www.` off), a data URL, for
    /// the sites whose previews show on the Mac; drawn before the site's links.
    /// Left out by a snapshot written before them.
    var siteIcons: [String: String]? = nil
    /// The page behind each web address the Mac shows a card for, by the
    /// address as the rows' web runs name it (backlog #1772): drawn as a card
    /// under each row holding it. Left out by a snapshot written before them.
    var linkPreviews: [String: LinkPreview]? = nil
    /// The tag each Calendar level gives its nodes, by name (backlog #1586): a day draws its
    /// level's tag's Template rows (`DrawnTemplate.swift`). Left out by a snapshot written before it,
    /// and then a day draws none.
    var calendarTags: CalendarTags? = nil
}

/// The tag each Calendar level gives, by name, a key of `tags`; a level with none is nil.
/// `SnapshotCalendarTags` in the contract.
nonisolated struct CalendarTags: Decodable, Sendable, Equatable {
    var year: String? = nil
    var month: String? = nil
    var day: String? = nil
}

/// A web page as its card shows it on the Mac: its title, its site's own name
/// and its picture. A card with no title is a page behind a sign-in, shown by
/// its address. `SnapshotLinkPreview` in the contract.
nonisolated struct LinkPreview: Decodable, Sendable, Equatable {
    var title: String? = nil
    /// The site's own name (`og:site_name`); the card shows the address's host when there is none.
    var siteName: String? = nil
    /// The page's picture, a copy the Mac shrank to the card's size: its path in the folder,
    /// `.aleph/link-pictures/` and a file name (backlog #1788). Left out by a snapshot written before it.
    var picture: String? = nil
}

nonisolated struct Roots: Decodable, Sendable {
    let home: String
    let library: String
    let calendar: String
    let tags: String
    /// The pins in the sidebar's order.
    let pinned: [String]
}

nonisolated struct Tag: Decodable, Sendable {
    let id: String
    let color: String?
    let extends: [String]?
    /// The fields a node carrying it has, the inherited first, each with its Required (backlog #1774).
    /// Missing in a snapshot from before them.
    var fields: [TagField]? = nil
}

/// A field a tag gives the nodes carrying it: `required` when its nearest binding marks it so,
/// never on a field Aleph or a formula fills in.
nonisolated struct TagField: Decodable, Sendable, Equatable {
    let field: String
    var required: Bool? = nil
}

nonisolated struct Field: Decodable, Sendable {
    let name: String
    /// `free`, `number`, `date` or `boolean`: a type the phone doesn't know reads as `free`.
    let type: String
    let multi: Bool
    /// A Date field's choice of what its cell shows: `day`, `time` or `both`. Missing in a snapshot from before it, which reads as both.
    var dateShow: String? = nil
    /// What Aleph fills a Date field in with, from the node's own times: `created`, `edited` or `done` (backlog #1774).
    var setBy: String? = nil
}

/// A live block the outline reaches, or a field's value.
nonisolated struct SnapshotNode: Decodable, Sendable {
    /// Its text as plain text.
    let title: String
    /// Its text as runs, only when it holds markup.
    let runs: [SnapshotRun]?
    /// `search`, `code`, `quote`, `trail`, `formula`, `options`, `fields` or `template`:
    /// a kind the phone doesn't know reads as none, and the node draws as a plain one.
    let kind: String?
    let note: String?
    /// `todo` or `done`.
    let task: String?
    /// When a done task was ticked, in ms.
    let closedAt: Double?
    let created: Double
    let updated: Double
    /// By name, in Org form.
    let tags: [String]?
    let aliases: [String]?
    /// The fields holding a value: each value a node's id, or its text when it has none.
    let fields: [FieldValues]?
    /// The rows under it as the desktop lists them.
    let rows: [Row]?
    /// A search node's results, in its order. On a formula whose value is a list of
    /// nodes (FX6), the list's first nodes, drawn under the rows typed there.
    let results: [String]?
    let orphan: Bool?
    /// Where it was made, a place's id, when the place is in the snapshot.
    var madeAt: String? = nil
    /// Its places outside the Library and Favorites, each its parent's id, the oldest first: written for a node
    /// with two or more, or with one its list's rows leave out, which a page's "Cloned in" reads (backlog #1801).
    /// Without it, its places are the rows holding it.
    var places: [String]? = nil
    /// A place's latitude and longitude, in degrees: a place whose page lists Made here, as the Mac's does (backlog #1801).
    var coordinates: [Double]? = nil
    /// Its list's filter, run by the Mac: the rows under it show only where it names them.
    var filter: SnapshotFilter? = nil
    /// A formula row's result as the Mac worked it out (FX2); the phone works out none.
    var formula: SnapshotFormula? = nil
    /// Its icon, an emoji, and its page's cover, a picture's path in the folder
    /// (`assets/<file>`): none on a node that takes neither
    /// (docs/plans/page-icons-and-covers.md, part 5).
    var icon: String? = nil
    var cover: String? = nil
    /// How its rows lay out when not as the outline (`:LAYOUT:`): the phone reads
    /// `document` as the desktop does and draws any other layout as the outline
    /// (docs/plans/document-view.md, part 5).
    var layout: String? = nil
    /// A Date value's value string (`2026-10-08T14:00`), when its whole text is one stamp; `title` is its label with the day and the time.
    var date: String? = nil
    /// The tags a Calendar level gives it, which show no chip; their fields come before its `tags`' (backlog #1774).
    var implied: [String]? = nil
    /// The fields its tags give that × took off it: while one holds no value, it shows nowhere.
    var hidden: [String]? = nil
    /// Its list's view, a search's or a plain list's: what each row shows besides its text, its groups' headings, and what the view chip names (backlog #1778, #1803).
    var view: SnapshotView? = nil
    /// A code block's language as the Mac colours it, a highlight.js id (`python`); none when its header names none the Mac colours (backlog #1781).
    var codeLanguage: String? = nil
    /// What a node laid out as Cards draws on each card besides its text, as the Mac worked it out (backlog #1773).
    var cards: SnapshotCards? = nil
    /// On a copy of a Template row, that row's id (`:TEMPLATE_SOURCE:`): a day holding the copy draws no row for it (backlog #1586).
    var templateSource: String? = nil
    /// The Template rows taken out of it (`:TEMPLATE_DELETED:`), by id: a day draws none of them, nor the rows under them.
    var templateDeleted: [String]? = nil
    /// The rows under it its view leaves out of `rows` (done tasks while it hides them), in the file's order: never
    /// shown, and a day's Template rows count a hidden copy as a copy (backlog #1586).
    var hiddenRows: [String]? = nil
}

/// The pictures and fields of a Cards list's cards, each by the id of a row the node holds
/// (its `results` on a search node). `SnapshotCards` in the contract.
nonisolated struct SnapshotCards: Decodable, Sendable, Equatable {
    /// The pictures show whole in their band, not cropped to fill it.
    var fit: Bool? = nil
    /// A card's picture, its path in the folder; a card with none draws no band.
    var pictures: [String: String]? = nil
    /// A card's fields, the ids of those it shows in order.
    var fields: [String: [String]]? = nil
}

/// A list's view as its drawer keeps it (`:SORT:`, `:GROUP:`, `:FILTER:`, `:SHOW:`).
/// The Mac has already sorted, grouped and filtered the rows, or a search's results, by it. Each field by its
/// definition's id. `SnapshotView` in the contract.
nonisolated struct SnapshotView: Decodable, Sendable, Equatable {
    /// What the results are sorted by: `text`, `created`, `edited`, or `field` and the field.
    var sort: Sort? = nil
    /// The field the results are grouped by.
    var group: String? = nil
    /// Done tasks are left out of the results.
    var hideDone: Bool? = nil
    /// The fields each result shows at its line's end, when the view names them; nil for the default, the sort's field.
    var show: [String]? = nil
    /// Each result shows its path above it.
    var paths: Bool? = nil

    nonisolated struct Sort: Decodable, Sendable, Equatable {
        let by: String
        var field: String? = nil
        var desc: Bool? = nil
    }
}

/// A formula row's result as it shows at rest: its name when it has one, and
/// its value as the Mac shows it, or an error's token and the words saying why.
/// A formula in a sentence (`SnapshotRun.formula`) has no name.
///
/// A formula whose value is a list (FX6, docs/plans/fx6-nodes-and-lists.md D30)
/// has the list in words as its `value`. A list of plain values has its first
/// items here, each as the Mac shows it; a list of nodes has them in the node's
/// `results`. `more` counts the items the snapshot leaves out. Both are `var`s
/// with a default, so the memberwise init the tests call still compiles.
nonisolated struct SnapshotFormula: Decodable, Sendable, Equatable {
    let name: String?
    let value: String?
    let error: FormulaError?
    var items: [String]? = nil
    var more: Int? = nil

    nonisolated struct FormulaError: Decodable, Sendable, Equatable {
        let token: String
        let words: String
    }
}

/// A filtered list as the Mac shows it: the rows its filter matches, each under its parents.
nonisolated struct SnapshotFilter: Decodable, Sendable, Equatable {
    /// The rows under the list its filter matches, of `total`, every row under it: "3 of 12".
    let matched: Int
    let total: Int
    /// The nodes of the rows each node under the list shows, by its id.
    let shown: [String: [String]]
    /// The filter picks the list's own rows alone, and the rows under each show whole:
    /// the Library's (docs/plans/library-filter.md). A `var` with a default, so the
    /// memberwise init the tests call still compiles.
    var ownRows: Bool? = nil
}

nonisolated struct FieldValues: Decodable, Sendable {
    let field: String
    let values: [String]
    /// The heading this node is listed under on the page of a node a value names (backlog #1801): its tag's
    /// heading for the field, the field's inverse name, or `Parts`. None where it lists under "Appears as".
    var section: String? = nil
}

nonisolated struct Row: Decodable, Sendable {
    let id: String
    let clone: Bool?
}

/// A stretch of a row's text: plain, inline code, or a link, with its emphasis.
/// A run of a kind the phone doesn't know reads as text, its `s` drawn plain.
/// `s` and `t` are required, and so is a link's `id`, a web run's `href` and a
/// file's `path`: a run missing one fails, and its node keeps its `title`.
nonisolated struct SnapshotRun: Decodable, Sendable {
    enum Kind: Sendable, Equatable {
        case text
        case code
        case link(id: String)
        case web(href: String)
        case file(path: String)
    }

    let s: String
    /// `bold`, `italic`, `underline`, `strike`, `highlight`.
    let em: [String]?
    let kind: Kind
    /// On a text run, a formula in a sentence as the Mac worked it out (FX5,
    /// docs/plans/fx5-formulas-in-a-sentence.md 2.17): its value, or its
    /// error's token and words, or neither while it is being worked out. The
    /// node's struct with no name. `s` is then the formula as plain text.
    let formula: SnapshotFormula?
}
