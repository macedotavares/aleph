// On the iPhone: the snapshot `CRDT_FILE` names, from the test bundle's
// `Documents/`, loaded on the native core. Run one document a process, so
// its memory is its own:
//
//   xcodebuild test -scheme CRDTMeasure -destination 'id=<UDID>' \
//     TEST_RUNNER_CRDT_FILE=tree-1m.snapshot TEST_RUNNER_CRDT_DOCUMENT=tree TEST_RUNNER_CRDT_SAMPLE=<block>:<node>
//
// Its JSON line is printed after `[crdt] `.

import CRDTMeasureCore
import Foundation
import XCTest

final class CRDTMeasureTests: XCTestCase {
    func testLoad() throws {
        let env = ProcessInfo.processInfo.environment
        guard let file = env["CRDT_FILE"], let name = env["CRDT_DOCUMENT"], let document = DocumentName(rawValue: name), let sample = env["CRDT_SAMPLE"] else {
            throw XCTSkip("CRDT_FILE, CRDT_DOCUMENT and CRDT_SAMPLE name the document")
        }
        let url = try XCTUnwrap(Bundle.module.url(forResource: "Documents", withExtension: nil)).appendingPathComponent(file)
        print("[crdt] \(json(try measureLoad(snapshot: url, document: document, sample: sample)))")
    }

    /// Every bucket in the folder `CRDT_BUCKETS` names, read as a new device reads them:
    ///
    ///   xcodebuild test -scheme CRDTMeasure -destination 'id=<UDID>' -only-testing:CRDTMeasureTests/CRDTMeasureTests/testBuckets \
    ///     TEST_RUNNER_CRDT_BUCKETS=buckets-1m-1024
    func testBuckets() throws {
        guard let folder = ProcessInfo.processInfo.environment["CRDT_BUCKETS"] else {
            throw XCTSkip("CRDT_BUCKETS names the folder of buckets")
        }
        let url = try XCTUnwrap(Bundle.module.url(forResource: "Documents", withExtension: nil)).appendingPathComponent(folder)
        print("[crdt] \(json(try measureBuckets(dir: url)))")
    }
}
