import Foundation
import Testing
@testable import Aleph

// The phone's half of the engine's contract (M6, docs/plans/m6-phone-peer.md,
// "Shared types"): each entry of `packages/shared/fixtures/phone-engine.json`,
// which `packages/shared/src/types/phone-engine.test.ts` writes from the
// TypeScript types, decodes into its Swift twin. Then the line Diagnostics shows
// from the engine's state.

private func fixture() throws -> [String: Any] {
    let root = URL(filePath: #filePath).deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent()
    let data = try Data(contentsOf: root.appending(path: "shared/fixtures/phone-engine.json"))
    return try #require(try JSONSerialization.jsonObject(with: data) as? [String: Any])
}

/// One entry of the fixture, decoded as `type`.
private func entry<T: Decodable>(_ key: String, as type: T.Type) throws -> T {
    let value = try #require(try fixture()[key], "the fixture has no \(key)")
    let data = try JSONSerialization.data(withJSONObject: value, options: [.fragmentsAllowed])
    return try JSONDecoder().decode(T.self, from: data)
}

@Test func theFixtureHoldsNoTypeThePhoneLacks() throws {
    let known: Set = [
        "PhoneCall", "PhoneOpen", "PhonePhase", "PhoneState", "PhoneStep", "PhoneFrame", "PhonePageAsk", "PageSnapshot",
        "PhoneNodesAsk", "PhoneSearchAsk", "PhoneSearchHit", "PhoneSearchFound", "PhoneCaptured",
    ]
    #expect(Set(try fixture().keys) == known)
}

@Test func theCallsAndPhasesDecode() throws {
    #expect(try entry("PhoneCall", as: PhoneCall.self) == .open)
    #expect(try entry("PhonePhase", as: PhonePhase.self) == .ready)
    #expect(try JSONDecoder().decode(PhonePhase.self, from: Data(#""no-base""#.utf8)) == .noBase)
    #expect(PhoneCall.folderChanged.rawValue == "folderChanged")
}

@Test func openEncodesAsTheEngineReadsIt() throws {
    let open = try entry("PhoneOpen", as: PhoneOpen.self)
    #expect(open == PhoneOpen(folder: "/workspace", data: "/data", zone: "Europe/Lisbon", device: .init(id: nil, name: "iPhone")))
    // A device with no id yet sends null for it, and the round trip gives the fixture's value.
    let sent = try #require(try JSONSerialization.jsonObject(with: JSONEncoder().encode(open)) as? [String: Any])
    let device = try #require(sent["device"] as? [String: Any])
    #expect(device["id"] is NSNull)
    #expect(try JSONDecoder().decode(PhoneOpen.self, from: JSONEncoder().encode(open)) == open)
}

@Test func theStateDecodesWithEachOptionalPart() throws {
    let state = try entry("PhoneState", as: PhoneState.self)
    #expect(state.version == phoneEngineVersion)
    #expect(state.phase == .reading)
    #expect(state.blocks == 4000)
    #expect(state.heard == Date(timeIntervalSince1970: 1_700_000_000))
    #expect(state.waiting == .init(here: 41, of: 64))
    #expect(state.reading == .init(done: 4000, of: 12000))
    #expect(state.failure == "The folder could not be read.")
    #expect(state.more)
}

@Test func aStepDecodesWithItsChangedNodes() throws {
    let step = try entry("PhoneStep", as: PhoneStep.self)
    #expect(step.state.phase == .ready)
    #expect(step.state.heardAt == nil)
    #expect(step.state.waiting == nil)
    #expect(step.changed == ["gravel"])
    #expect(!step.whole)
}

@Test func theFrameAndAPageDecodeAsTheSnapshotsParts() throws {
    let frame = try entry("PhoneFrame", as: PhoneFrame.self)
    #expect(frame.roots.home == "home")
    #expect(frame.days["2026-10-20"] == "day")
    #expect(frame.calendarTags?.day == "plant")
    let page = try entry("PageSnapshot", as: PageSnapshot.self)
    #expect(page.orgSha256.isEmpty)
    #expect(page.nodes["garden"]?.rows?.map(\.id) == ["gravel", "pond"])
    #expect(page.nodes["gravel"]?.note == "Ask about the pale kind")
}

@Test func theAsksAndSearchDecode() throws {
    #expect(try entry("PhonePageAsk", as: PhonePageAsk.self) == .init(id: "garden", open: ["gravel"]))
    #expect(try entry("PhoneNodesAsk", as: PhoneNodesAsk.self) == .init(ids: ["gravel", "pond"]))
    #expect(try entry("PhoneSearchAsk", as: PhoneSearchAsk.self) == .init(text: "gravel", limit: 50))
    let hit = try entry("PhoneSearchHit", as: PhoneSearchHit.self)
    #expect(hit == .init(id: "gravel", path: ["home", "garden"], marks: [[6, 6]], noteMarks: [[0, 3]]))
    let found = try entry("PhoneSearchFound", as: PhoneSearchFound.self)
    #expect(found.hits == [hit])
    #expect(found.nodes["gravel"]?.title == "Order gravel for the pond path")
    #expect(try entry("PhoneCaptured", as: PhoneCaptured.self) == .init(id: "gravel", changed: ["gravel", "day"]))
}

// The engine logs the first read's parts, since the read is one call (`phone-engine/calls.ts`).
@Test func theFirstReadsLogLineGivesItsProgress() {
    #expect(FirstReadLine.parse("[phone] the first read: 4000 of 105131").map { [$0.done, $0.of] } == [4000, 105_131])
    #expect(FirstReadLine.parse("[phone] the device file could not be written") == nil)
    #expect(FirstReadLine.parse("[phone] the first read: 4000 of 0") == nil)
}

// Diagnostics' line, in British English on the 24-hour clock, at 15:30 on 21 October 2026 in Lisbon.
private let lisbon = TimeZone(identifier: "Europe/Lisbon")!
private let britain = Locale(identifier: "en_GB")
private let now = ISO8601DateFormatter().date(from: "2026-10-21T14:30:00Z")!

private func line(_ state: PhoneState?, firstRead: (done: Int, of: Int)? = nil, failure: String? = nil) -> String {
    HoldsWords.line(state: state, firstRead: firstRead, failure: failure, now: now, locale: britain, timeZone: lisbon)
}

private func state(_ phase: PhonePhase, blocks: Int = 0, heardAt: Double? = nil, waiting: PhoneState.Waiting? = nil, failure: String? = nil) -> PhoneState {
    PhoneState(version: 1, phase: phase, blocks: blocks, heardAt: heardAt, waiting: waiting, reading: nil, failure: failure, more: false)
}

@Test func theLineSaysWhatThisIPhoneHolds() {
    let today = ISO8601DateFormatter().date(from: "2026-10-21T13:02:00Z")!.timeIntervalSince1970 * 1000
    let yesterday = ISO8601DateFormatter().date(from: "2026-10-20T17:40:00Z")!.timeIntervalSince1970 * 1000
    #expect(line(state(.ready, blocks: 105_131, heardAt: today)) == "This iPhone holds the workspace: 105,131 nodes, with your other devices’ changes up to 14:02.")
    #expect(line(state(.ready, blocks: 1, heardAt: yesterday)) == "This iPhone holds the workspace: 1 node, with your other devices’ changes up to yesterday at 18:40.")
    #expect(line(state(.ready, blocks: 12)) == "This iPhone holds the workspace: 12 nodes.")
}

@Test func theLineSaysWhatThisIPhoneWaitsFor() {
    #expect(line(nil) == "Starting to read the workspace…")
    #expect(line(state(.noBase)) == "Open Aleph on your Mac once, so this iPhone can read the workspace.")
    #expect(line(state(.waiting, waiting: .init(here: 41, of: 64))) == "Waiting for the workspace’s files to reach this iPhone: 41 of 64…")
    #expect(line(state(.reading)) == "Reading the workspace onto this iPhone…")
    #expect(line(state(.reading), firstRead: (42_000, 100_000)) == "Reading the workspace onto this iPhone: 42%…")
    #expect(line(state(.failed, failure: "the base is unreadable")) == "This iPhone couldn’t read the workspace. The base is unreadable.")
    #expect(line(state(.ready), failure: "The engine has been closed.") == "This iPhone couldn’t read the workspace. The engine has been closed.")
}
