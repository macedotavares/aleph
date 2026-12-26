import Foundation

// What the phone and its engine say to each other (M6, docs/plans/m6-phone-peer.md,
// "Shared types"). The contract is `packages/shared/src/types/phone-engine.ts`, and
// these structs follow it by hand, as `Snapshot.swift` follows the snapshot's. What
// Swift sends is Codable; what the engine answers is decoded, and an answer that
// carries nodes reads them with the snapshot's own decoding. Every call and answer
// crosses as JSON text (decision 8). `AlephTests/EngineTypesTests.swift` decodes
// each entry of `packages/shared/fixtures/phone-engine.json`, which the shared
// package's test writes.

/// The version of the calls; the engine's answers carry it.
nonisolated let phoneEngineVersion = 1

/// The calls the engine answers. `PhoneCall` in the contract.
nonisolated enum PhoneCall: String, Codable, Sendable, CaseIterable {
    case open, state, step, folderChanged, frame, page, nodes, search, newId, capture, close
}

/// How the engine opens a workspace: its folder, the phone's own data folder, the
/// phone's time zone and the device. A null id has the engine make one and keep it.
nonisolated struct PhoneOpen: Codable, Sendable, Equatable {
    struct Device: Codable, Sendable, Equatable {
        var id: String?
        var name: String

        func encode(to encoder: any Encoder) throws {
            var c = encoder.container(keyedBy: CodingKeys.self)
            // Null, never left out: the engine reads a missing id as a mistake of the caller's.
            try c.encode(id, forKey: .id)
            try c.encode(name, forKey: .name)
        }
    }

    var folder: String
    var data: String
    var zone: String
    var device: Device
}

/// Where the phone stands with the workspace. `PhonePhase` in the contract.
nonisolated enum PhonePhase: String, Codable, Sendable {
    /// The folder holds no base: a Mac has not written the workspace's document yet.
    case noBase = "no-base"
    /// The base is there, and some of its files have not arrived.
    case waiting
    /// The first read into the phone's index runs.
    case reading
    case ready
    case failed
}

/// The engine's state. `PhoneState` in the contract.
nonisolated struct PhoneState: Codable, Sendable, Equatable {
    var version: Int
    var phase: PhonePhase
    /// The nodes the phone's index holds.
    var blocks: Int
    /// When another device last wrote something this phone holds, in ms; nil before it holds any.
    var heardAt: Double?
    /// While `waiting`: the base's files here, of how many.
    var waiting: Waiting?
    /// While `reading`: the parts read, of how many.
    var reading: Reading?
    /// Why, when the phase is `failed`.
    var failure: String?
    /// More work waits: the host calls `step` again.
    var more: Bool

    struct Waiting: Codable, Sendable, Equatable {
        var here: Int
        var of: Int
    }

    struct Reading: Codable, Sendable, Equatable {
        var done: Int
        var of: Int
    }

    var heard: Date? { heardAt.map { Date(timeIntervalSince1970: $0 / 1000) } }
}

/// What a `step` did. `PhoneStep` in the contract.
nonisolated struct PhoneStep: Codable, Sendable, Equatable {
    var state: PhoneState
    /// The nodes the step changed.
    var changed: [String]
    /// Every open page should ask again.
    var whole: Bool
}

/// What every page needs, without the nodes. `PhoneFrame` in the contract: the snapshot's keys of the same names.
nonisolated struct PhoneFrame: Decodable, Sendable {
    let roots: Roots
    let days: [String: String]
    let tags: [String: Tag]
    let fields: [String: Field]
    var calendarTags: CalendarTags? = nil
}

/// A page's snapshot: the snapshot's own shape, holding the page's neighbourhood (decision 18).
typealias PageSnapshot = GraphSnapshot

/// Which page, with the rows open in it. `PhonePageAsk` in the contract.
nonisolated struct PhonePageAsk: Codable, Sendable, Equatable {
    var id: String
    var open: [String]
}

/// Nodes by id, answered by a map of id to node. `PhoneNodesAsk` in the contract.
nonisolated struct PhoneNodesAsk: Codable, Sendable, Equatable {
    var ids: [String]
}

/// A search's words and how many hits at most. `PhoneSearchAsk` in the contract.
nonisolated struct PhoneSearchAsk: Codable, Sendable, Equatable {
    var text: String
    var limit: Int
}

/// One hit: the node, the path to it, and where the words matched, as [start, length]. `PhoneSearchHit` in the contract.
nonisolated struct PhoneSearchHit: Codable, Sendable, Equatable {
    var id: String
    var path: [String]
    var marks: [[Int]]
    var noteMarks: [[Int]]?
}

/// A search's hits and the nodes they draw. `PhoneSearchFound` in the contract.
nonisolated struct PhoneSearchFound: Decodable, Sendable {
    let hits: [PhoneSearchHit]
    let nodes: [String: SnapshotNode]
}

/// A capture filed: its node and the nodes it changed. `PhoneCaptured` in the contract.
nonisolated struct PhoneCaptured: Codable, Sendable, Equatable {
    var id: String
    var changed: [String]
}
