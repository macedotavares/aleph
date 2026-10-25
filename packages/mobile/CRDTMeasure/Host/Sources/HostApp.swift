// EA7's measure on the iPhone (docs/plans/ea7-the-crdt-measured.md, The
// buckets): the folder of buckets the launch names, read as a new device
// reads them, its JSON line added to `results.jsonl` in the app's Documents
// (and printed after `[crdt] `), then the app quits, so each run is a
// process of its own:
//
//   xcrun devicectl device process launch --device <UDID> --terminate-existing \
//     com.aleph.crdtmeasure -- -CRDTBuckets buckets-1m-4096
//   xcrun devicectl device copy from --device <UDID> --domain-type appDataContainer \
//     --domain-identifier com.aleph.crdtmeasure --source Documents/results.jsonl --destination <file>
//
// A launch with `--console` loses its connection when the app quits, and
// the line with it.
//
// The folders ride in the app from `Tests/CRDTMeasureTests/Documents/`,
// where the desktop's measure puts them; git ignores them.

import CRDTMeasureCore
import Foundation
import SwiftUI

@main
struct HostApp: App {
    @State private var status = "Measuring…"

    var body: some Scene {
        WindowGroup {
            Text(status)
                .padding()
                .task { await run() }
        }
    }

    private func run() async {
        guard let folder = UserDefaults.standard.string(forKey: "CRDTBuckets"),
              let documents = Bundle.main.url(forResource: "Documents", withExtension: nil)
        else {
            status = "Launch with -CRDTBuckets <folder>"
            return
        }
        let url = documents.appendingPathComponent(folder)
        let line = await Task.detached(priority: .userInitiated) { () -> String in
            do {
                return json(try measureBuckets(dir: url))
            } catch {
                return "{\"failed\": \"\(error)\"}"
            }
        }.value
        print("[crdt] \(line)")
        let results = URL.documentsDirectory.appendingPathComponent("results.jsonl")
        let record = Data("{\"folder\": \"\(folder)\", \"result\": \(line)}\n".utf8)
        if let handle = try? FileHandle(forWritingTo: results) {
            handle.seekToEndOfFile()
            handle.write(record)
            try? handle.close()
        } else {
            try? record.write(to: results)
        }
        exit(0)
    }
}
