import Foundation

// How the phone reads the snapshot's keys (backlog #1808). The format grows by
// adding keys and words a reader may ignore (docs/formats/snapshot-and-captures.md,
// Versions), so a snapshot from a later Mac reads as far as the phone knows it:
//
// - the version first: one newer than `GraphSnapshot.knownVersion` is refused
//   whole, whatever the rest holds;
// - an optional key in a shape the phone doesn't know reads as absent, and the
//   rest of its object is kept (`lenient`);
// - a node's kind the phone doesn't know reads as none, so the node draws as a
//   plain one; a field's type it doesn't know reads as Free, as the format asks;
//   a run's kind it doesn't know reads as text.
//
// A required key stays strict: one missing or in another shape fails the object
// holding it, and the failure climbs to the nearest optional key, which is
// dropped (a broken run drops its node's runs, and the row draws its title), or
// to the snapshot, which isn't read. Each struct lists its keys in `CodingKeys`;
// `ReadTests` holds that they are its properties, so a property added in
// `Snapshot.swift` gets its key read here.

nonisolated extension KeyedDecodingContainer {
    /// An optional key: absent, or in a shape the phone doesn't know, nil.
    func lenient<T: Decodable>(_ type: T.Type, _ key: Key) -> T? {
        (try? decodeIfPresent(type, forKey: key)) ?? nil
    }
}

nonisolated extension GraphSnapshot {
    /// The version of the format the phone reads (docs/formats/snapshot-and-captures.md, Versions).
    static let knownVersion = 1

    enum CodingKeys: String, CodingKey, CaseIterable {
        case version, writtenAt, orgSha256, resultsSha256, roots, days, tags, fields, nodes, siteIcons, linkPreviews, calendarTags
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        version = try c.decode(Int.self, forKey: .version)
        if version > Self.knownVersion { throw SnapshotError.newer(version: version) }
        if version < Self.knownVersion {
            throw DecodingError.dataCorruptedError(forKey: .version, in: c, debugDescription: "no snapshot was written with version \(version)")
        }
        writtenAt = try c.decode(Double.self, forKey: .writtenAt)
        orgSha256 = try c.decode(String.self, forKey: .orgSha256)
        resultsSha256 = try c.decode(String.self, forKey: .resultsSha256)
        roots = try c.decode(Roots.self, forKey: .roots)
        days = try c.decode([String: String].self, forKey: .days)
        tags = try c.decode([String: Tag].self, forKey: .tags)
        fields = try c.decode([String: Field].self, forKey: .fields)
        nodes = try c.decode([String: SnapshotNode].self, forKey: .nodes)
        siteIcons = c.lenient([String: String].self, .siteIcons)
        linkPreviews = c.lenient([String: LinkPreview].self, .linkPreviews)
        calendarTags = c.lenient(CalendarTags.self, .calendarTags)
    }
}

nonisolated extension CalendarTags {
    enum CodingKeys: String, CodingKey, CaseIterable { case year, month, day }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        year = c.lenient(String.self, .year)
        month = c.lenient(String.self, .month)
        day = c.lenient(String.self, .day)
    }
}

nonisolated extension LinkPreview {
    enum CodingKeys: String, CodingKey, CaseIterable { case title, siteName, picture }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        title = c.lenient(String.self, .title)
        siteName = c.lenient(String.self, .siteName)
        picture = c.lenient(String.self, .picture)
    }
}

nonisolated extension Tag {
    enum CodingKeys: String, CodingKey, CaseIterable { case id, color, extends, fields }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = try c.decode(String.self, forKey: .id)
        color = c.lenient(String.self, .color)
        extends = c.lenient([String].self, .extends)
        fields = c.lenient([TagField].self, .fields)
    }
}

nonisolated extension TagField {
    enum CodingKeys: String, CodingKey, CaseIterable { case field, required }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        field = try c.decode(String.self, forKey: .field)
        required = c.lenient(Bool.self, .required)
    }
}

nonisolated extension Field {
    /// The types the format lists; any other draws as Free.
    static let types: Set<String> = ["free", "number", "date", "boolean"]

    enum CodingKeys: String, CodingKey, CaseIterable { case name, type, multi, dateShow, setBy }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        name = try c.decode(String.self, forKey: .name)
        let type = try c.decode(String.self, forKey: .type)
        self.type = Self.types.contains(type) ? type : "free"
        multi = try c.decode(Bool.self, forKey: .multi)
        dateShow = c.lenient(String.self, .dateShow)
        setBy = c.lenient(String.self, .setBy)
    }
}

nonisolated extension SnapshotNode {
    /// The kinds the format lists; any other reads as none.
    static let kinds: Set<String> = ["search", "code", "quote", "trail", "formula", "options", "fields", "template"]

    enum CodingKeys: String, CodingKey, CaseIterable {
        case title, runs, kind, note, task, closedAt, created, updated, tags, aliases, fields, rows, results, orphan
        case madeAt, places, coordinates, filter, formula, icon, cover, layout, date, implied, hidden, view, codeLanguage, cards
        case templateSource, templateDeleted, hiddenRows
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        title = try c.decode(String.self, forKey: .title)
        created = try c.decode(Double.self, forKey: .created)
        updated = try c.decode(Double.self, forKey: .updated)
        runs = c.lenient([SnapshotRun].self, .runs)
        kind = c.lenient(String.self, .kind).flatMap { Self.kinds.contains($0) ? $0 : nil }
        note = c.lenient(String.self, .note)
        task = c.lenient(String.self, .task)
        closedAt = c.lenient(Double.self, .closedAt)
        tags = c.lenient([String].self, .tags)
        aliases = c.lenient([String].self, .aliases)
        fields = c.lenient([FieldValues].self, .fields)
        rows = c.lenient([Row].self, .rows)
        results = c.lenient([String].self, .results)
        orphan = c.lenient(Bool.self, .orphan)
        madeAt = c.lenient(String.self, .madeAt)
        places = c.lenient([String].self, .places)
        // A latitude and a longitude in range, or none.
        coordinates = c.lenient([Double].self, .coordinates).flatMap { at in
            at.count == 2 && at.allSatisfy(\.isFinite) && abs(at[0]) <= 90 && abs(at[1]) <= 180 ? at : nil
        }
        filter = c.lenient(SnapshotFilter.self, .filter)
        formula = c.lenient(SnapshotFormula.self, .formula)
        icon = c.lenient(String.self, .icon)
        cover = c.lenient(String.self, .cover)
        layout = c.lenient(String.self, .layout)
        date = c.lenient(String.self, .date)
        implied = c.lenient([String].self, .implied)
        hidden = c.lenient([String].self, .hidden)
        view = c.lenient(SnapshotView.self, .view)
        codeLanguage = c.lenient(String.self, .codeLanguage)
        cards = c.lenient(SnapshotCards.self, .cards)
        templateSource = c.lenient(String.self, .templateSource)
        templateDeleted = c.lenient([String].self, .templateDeleted)
        hiddenRows = c.lenient([String].self, .hiddenRows)
    }
}

nonisolated extension SnapshotCards {
    enum CodingKeys: String, CodingKey, CaseIterable { case fit, pictures, fields }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        fit = c.lenient(Bool.self, .fit)
        pictures = c.lenient([String: String].self, .pictures)
        fields = c.lenient([String: [String]].self, .fields)
    }
}

nonisolated extension SnapshotView {
    enum CodingKeys: String, CodingKey, CaseIterable { case sort, group, hideDone, show, paths }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        sort = c.lenient(Sort.self, .sort)
        group = c.lenient(String.self, .group)
        hideDone = c.lenient(Bool.self, .hideDone)
        show = c.lenient([String].self, .show)
        paths = c.lenient(Bool.self, .paths)
    }
}

nonisolated extension SnapshotView.Sort {
    enum CodingKeys: String, CodingKey, CaseIterable { case by, field, desc }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        by = try c.decode(String.self, forKey: .by)
        field = c.lenient(String.self, .field)
        desc = c.lenient(Bool.self, .desc)
    }
}

nonisolated extension SnapshotFormula {
    enum CodingKeys: String, CodingKey, CaseIterable { case name, value, error, items, more }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        name = c.lenient(String.self, .name)
        value = c.lenient(String.self, .value)
        error = c.lenient(FormulaError.self, .error)
        items = c.lenient([String].self, .items)
        more = c.lenient(Int.self, .more)
    }
}

nonisolated extension SnapshotFilter {
    enum CodingKeys: String, CodingKey, CaseIterable { case matched, total, shown, ownRows }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        matched = try c.decode(Int.self, forKey: .matched)
        total = try c.decode(Int.self, forKey: .total)
        shown = try c.decode([String: [String]].self, forKey: .shown)
        ownRows = c.lenient(Bool.self, .ownRows)
    }
}

nonisolated extension FieldValues {
    enum CodingKeys: String, CodingKey, CaseIterable { case field, values, section }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        field = try c.decode(String.self, forKey: .field)
        values = try c.decode([String].self, forKey: .values)
        // A heading is a name: an empty one names no section, and the holder lists under "Appears as".
        section = c.lenient(String.self, .section).flatMap { $0.isEmpty ? nil : $0 }
    }
}

nonisolated extension Row {
    enum CodingKeys: String, CodingKey, CaseIterable { case id, clone }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = try c.decode(String.self, forKey: .id)
        clone = c.lenient(Bool.self, .clone)
    }
}

nonisolated extension SnapshotRun {
    /// The run's keys. `t` names its kind, and `id`, `href` and `path` are a link's, a web run's and a file's.
    enum CodingKeys: String, CodingKey, CaseIterable { case s, em, t, id, href, path, formula }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        s = try c.decode(String.self, forKey: .s)
        em = c.lenient([String].self, .em)
        let t = try c.decode(String.self, forKey: .t)
        switch t {
        case "code": kind = .code
        case "link": kind = .link(id: try c.decode(String.self, forKey: .id))
        case "web": kind = .web(href: try c.decode(String.self, forKey: .href))
        case "file": kind = .file(path: try c.decode(String.self, forKey: .path))
        default: kind = .text
        }
        // Only a text run holds a formula; a run of a kind the phone doesn't know draws its `s`.
        formula = t == "text" ? c.lenient(SnapshotFormula.self, .formula) : nil
    }
}
