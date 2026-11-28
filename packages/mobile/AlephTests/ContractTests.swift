import Foundation
import Testing
@testable import Aleph

// The two halves of the contract with the desktop: the capture the phone
// writes, which `packages/shared`'s tests read through `isPhoneCapture`,
// and the snapshot the desktop writes, which the phone decodes.

/// A file in the repo, read from the Mac's disk: the simulator runs on it.
private func repoFile(_ path: String) throws -> Data {
    let root = URL(filePath: #filePath).deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent()
    return try Data(contentsOf: root.appending(path: path))
}

@Test func captureEncodesAsTheFixture() throws {
    let capture = PhoneCapture(
        day: "2026-10-20",
        draft: CaptureDraft(
            id: "c0000000-0000-4000-a000-000000000001",
            content: "Call Ana about the frame",
            note: "Before Friday",
            tags: ["idea"],
            task: nil,
            createdAt: 1_760_950_200_000
        )
    )
    let fixture = try repoFile("shared/fixtures/phone-capture.json")
    #expect(String(decoding: try capture.encoded(), as: UTF8.self) + "\n" == String(decoding: fixture, as: UTF8.self))
}

@Test func aCaptureWritesItsMissingTaskAsNull() throws {
    let json = try JSONSerialization.jsonObject(with: PhoneCapture.make(content: "x").encoded()) as! [String: Any]
    let draft = json["draft"] as! [String: Any]
    #expect(draft["task"] is NSNull)
}

@Test func aCapturesIdIsALowercaseUUID() {
    let id = PhoneCapture.make(content: "x").draft.id
    #expect(id == id.lowercased())
    #expect(UUID(uuidString: id) != nil)
}

@Test func theDayIsThePhonesOwn() {
    // 23:30 on the 20th in Lisbon is the 21st in Tokyo.
    let date = ISO8601DateFormatter().date(from: "2026-10-20T22:30:00Z")!
    #expect(dayString(date, in: TimeZone(identifier: "Europe/Lisbon")!) == "2026-10-20")
    #expect(dayString(date, in: TimeZone(identifier: "Asia/Tokyo")!) == "2026-10-21")
}

@Test func theSnapshotFixtureDecodes() throws {
    let snapshot = try JSONDecoder().decode(GraphSnapshot.self, from: try repoFile("shared/fixtures/snapshot.json"))
    #expect(snapshot.version == 1)
    #expect(snapshot.nodes[snapshot.roots.home] != nil)
    let runs = snapshot.nodes.values.flatMap { $0.runs ?? [] }
    #expect(runs.contains { if case .link = $0.kind { true } else { false } })
}

@Test func theStoppedMarkerFixtureDecodes() throws {
    // Written by the desktop's snapshot test past a lowered limit (EA15b part 13).
    let stopped = try JSONDecoder().decode(SnapshotStopped.self, from: try repoFile("shared/fixtures/snapshot-stopped.json"))
    #expect(stopped.version == 1)
    #expect(stopped.blocks > stopped.limit)
    #expect(stopped.writtenAt > 0)
}
