// On the Mac: one snapshot loaded on the native core, its JSON line out;
// or a base and its copies' updates merged into one document, for the
// million WASM can't hold (`pnpm crdt-measure grow`).
//
//   swift run -c release crdt-measure load <snapshot> <document> <sample>
//   swift run -c release crdt-measure merge <snapshot out> <shallow out> <base> <update>...
//   swift run -c release crdt-measure buckets <folder of buckets>

import CRDTMeasureCore
import Foundation
import Loro

let args = CommandLine.arguments
func fail(_ usage: String) -> Never {
    FileHandle.standardError.write(Data("\(usage)\n".utf8))
    exit(1)
}

switch args.count > 1 ? args[1] : "" {
case "load":
    guard args.count == 5, let document = DocumentName(rawValue: args[3]) else {
        fail("crdt-measure load <snapshot> <lean|lists|tree|rich> <block>[:<node>]")
    }
    print(json(try measureLoad(snapshot: URL(fileURLWithPath: args[2]), document: document, sample: args[4])))
case "merge":
    guard args.count >= 6 else { fail("crdt-measure merge <snapshot out> <shallow out> <base> <update>...") }
    let start = DispatchTime.now().uptimeNanoseconds
    let doc = LoroDoc()
    _ = try doc.import(bytes: Data(contentsOf: URL(fileURLWithPath: args[4])))
    let updates = try args[5...].map { try Data(contentsOf: URL(fileURLWithPath: $0)) }
    _ = try doc.importBatch(bytes: updates)
    let merged = DispatchTime.now().uptimeNanoseconds
    try doc.export(mode: .snapshot).write(to: URL(fileURLWithPath: args[2]))
    try doc.export(mode: .shallowSnapshot(frontiers: doc.oplogFrontiers())).write(to: URL(fileURLWithPath: args[3]))
    let exported = DispatchTime.now().uptimeNanoseconds
    let out: [String: Double] = [
        "mergeMs": Double(merged - start) / 1e6,
        "exportMs": Double(exported - merged) / 1e6,
        "footprint": Double(memory().footprint),
    ]
    print(String(data: try JSONEncoder().encode(out), encoding: .utf8)!)
case "buckets":
    guard args.count == 3 else { fail("crdt-measure buckets <folder of buckets>") }
    print(json(try measureBuckets(dir: URL(fileURLWithPath: args[2]))))
default:
    fail("crdt-measure load … | merge … | buckets …")
}
