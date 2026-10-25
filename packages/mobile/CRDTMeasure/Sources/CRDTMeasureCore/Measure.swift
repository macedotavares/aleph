// A document's snapshot loaded on the native core, as the desktop's
// `pnpm crdt-measure load` loads it in WASM: the load, the first write to
// the sample block (which decodes what it touches), then a read of every
// block, with the process's memory after each.

import Foundation
import Loro
#if os(iOS)
import os
#endif

public enum DocumentName: String, Codable, CaseIterable, Sendable {
    case lean, lists, tree, rich

    var outline: String { self == .tree || self == .rich ? "tree" : "lists" }
}

public struct Memory: Codable, Sendable {
    /// What the system counts against the app: its physical footprint.
    public let footprint: UInt64
    /// What iOS lets the app take before it ends it; nil on the Mac.
    public let available: UInt64?
}

public func memory() -> Memory {
    var info = task_vm_info_data_t()
    var count = mach_msg_type_number_t(MemoryLayout<task_vm_info_data_t>.size / MemoryLayout<natural_t>.size)
    let kr = withUnsafeMutablePointer(to: &info) {
        $0.withMemoryRebound(to: integer_t.self, capacity: Int(count)) {
            task_info(mach_task_self_, task_flavor_t(TASK_VM_INFO), $0, &count)
        }
    }
    #if os(iOS)
    let available: UInt64? = UInt64(os_proc_available_memory())
    #else
    let available: UInt64? = nil
    #endif
    return Memory(footprint: kr == KERN_SUCCESS ? info.phys_footprint : 0, available: available)
}

public struct LoadResult: Codable, Sendable {
    public let runtime: String
    public let document: DocumentName
    public let loadMs: Double
    public let firstWriteMs: Double
    public let readAllMs: Double
    public let nodesRead: Int
    /// `start` before the file is read, `base` with its bytes read, then
    /// after the load (the bytes let go), the first write, and the read.
    public let memory: [String: Memory]
}

func elapsed(_ f: () throws -> Void) rethrows -> Double {
    let start = DispatchTime.now().uptimeNanoseconds
    try f()
    return Double(DispatchTime.now().uptimeNanoseconds - start) / 1e6
}

func text(_ v: ValueOrContainer?) -> String {
    if case .string(let s)? = v?.asValue() { return s }
    return ""
}

/// `sample` is the block's id, then `:` and its tree node (`counter@peer`) for a tree.
public func measureLoad(snapshot url: URL, document: DocumentName, sample: String) throws -> LoadResult {
    let parts = sample.split(separator: ":").map(String.init)
    let block = parts[0]
    var mem: [String: Memory] = ["start": memory()]
    var bytes: Data? = try Data(contentsOf: url)
    mem["base"] = memory()
    let doc = LoroDoc()
    let loadMs = try elapsed { _ = try doc.import(bytes: bytes!) }
    bytes = nil
    try doc.setPeerId(peer: 2)
    mem["loaded"] = memory()

    let firstWriteMs = try elapsed {
        if document.outline == "tree" {
            let at = parts[1].split(separator: "@")
            let node = TreeId(peer: UInt64(at[1])!, counter: Int32(at[0])!)
            let data = try doc.getTree(id: "outline").getMeta(target: node)
            if document == .rich, let t = data.get(key: "text")?.asLoroText() {
                try t.insert(pos: t.lenUnicode(), s: " x")
            } else {
                try data.insert(key: "text", v: text(data.get(key: "text")) + " x")
            }
        } else {
            let blocks = doc.getMap(id: "blocks")
            if document == .lean {
                guard case .map(var v)? = blocks.get(key: block)?.asValue() else { return }
                var old = ""
                if case .string(let s)? = v["text"] { old = s }
                v["text"] = .string(value: old + " x")
                try blocks.insert(key: block, v: LoroValue.map(value: v))
            } else if let m = blocks.get(key: block)?.asLoroMap() {
                try m.insert(key: "text", v: text(m.get(key: "text")) + " x")
            }
        }
        doc.commit()
    }
    mem["written"] = memory()

    var read = 0
    let readAllMs = try elapsed {
        if document.outline == "tree" {
            let tree = doc.getTree(id: "outline")
            for id in tree.nodes() {
                _ = try tree.parent(target: id)
                _ = tree.fractionalIndex(target: id)
                _ = try tree.getMeta(target: id).getDeepValue()
                read += 1
            }
        } else {
            let blocks = doc.getMap(id: "blocks")
            for k in blocks.keys() {
                let v = blocks.get(key: k)
                if let m = v?.asLoroMap() { _ = m.getDeepValue() } else { _ = v?.asValue() }
                read += 1
            }
            let lists = doc.getMap(id: "lists")
            for k in lists.keys() { _ = lists.get(key: k)?.asLoroMovableList()?.getDeepValue() }
        }
    }
    mem["readAll"] = memory()

    #if os(iOS)
    let runtime = "ios native"
    #else
    let runtime = "macos native"
    #endif
    return LoadResult(runtime: runtime, document: document, loadMs: loadMs, firstWriteMs: firstWriteMs, readAllMs: readAllMs, nodesRead: read, memory: mem)
}

public func json<T: Encodable>(_ r: T) -> String {
    String(data: try! JSONEncoder().encode(r), encoding: .utf8)!
}

// The buckets (docs/plans/ea7-the-crdt-measured.md, The buckets): what a new
// device reads to build its store, each bucket loaded in turn, every block
// and list read, and the bucket let go.

public struct BucketsResult: Codable, Sendable {
    public let runtime: String
    public let buckets: Int
    public let blocks: Int
    public let totalMs: Double
    public let loadMs: Double
    public let readMs: Double
    /// `start`, then the highest footprint after any bucket, then `end`.
    public let memory: [String: Memory]
}

public func measureBuckets(dir: URL) throws -> BucketsResult {
    let files = try FileManager.default.contentsOfDirectory(atPath: dir.path).filter { $0.hasSuffix(".snapshot") }
    let start = memory()
    var peak = start
    var blocks = 0
    var loadMs = 0.0
    var readMs = 0.0
    let began = DispatchTime.now().uptimeNanoseconds
    for b in 0..<files.count {
        try autoreleasepool {
            let bytes = try Data(contentsOf: dir.appendingPathComponent("\(b).snapshot"))
            let doc = LoroDoc()
            loadMs += try elapsed { _ = try doc.import(bytes: bytes) }
            readMs += elapsed {
                let map = doc.getMap(id: "blocks")
                for k in map.keys() {
                    let v = map.get(key: k)
                    if let m = v?.asLoroMap() { _ = m.getDeepValue() } else { _ = v?.asValue() }
                    blocks += 1
                }
                let lists = doc.getMap(id: "lists")
                for k in lists.keys() { _ = lists.get(key: k)?.asLoroMovableList()?.getDeepValue() }
            }
        }
        let m = memory()
        if m.footprint > peak.footprint { peak = m }
    }
    let totalMs = Double(DispatchTime.now().uptimeNanoseconds - began) / 1e6
    #if os(iOS)
    let runtime = "ios native"
    #else
    let runtime = "macos native"
    #endif
    return BucketsResult(runtime: runtime, buckets: files.count, blocks: blocks, totalMs: totalMs, loadMs: loadMs, readMs: readMs, memory: ["start": start, "peak": peak, "end": memory()])
}
