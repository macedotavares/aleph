// The Loro port, `__loro`: Loro for the engine's TypeScript port of loro-crdt
// (packages/desktop/electron/main/phone-engine/ports/loro.ts), through
// loro-swift 1.17.1, the same Rust core as the desktop's loro-crdt 1.17.1
// (decision 2). Each live document and container is held in a table by
// number until JavaScript lets it go (`free`), as loro-crdt holds a handle
// into WebAssembly.
//
// What crosses is what loro-crdt gives and takes, so the engine's files read
// the same values on the phone as on the Mac: a safe integer is written as an
// integer and any other number as a double, a Uint8Array as bytes, an object
// as a map of its own enumerable keys; a peer is decimal text; Loro's own
// errors are thrown as their message, a string, as loro-crdt throws them.
// loro-swift has no `cmpFrontiers`: it is each side's version vector compared
// (`frontiersToVv`, `partialCmp`), which is what Loro's core does for it.
// `phone-engine/conformance.ts` holds each call to loro-crdt's answer
// (`pnpm phone:host-test`).
//
// The interface is declared once, in TypeScript, in
// packages/desktop/electron/main/phone-engine/ports/host-interface.ts
// (`LoroPort`): a change here is made there too, and in the Node reference
// host the tests run on (packages/desktop/test-support/phone-host.ts).
import Foundation
import JavaScriptCore
import Loro

final class LoroPort: Port {
    static let global = "__loro"

    /// What a number stands for.
    private enum Held {
        case doc(LoroDoc)
        case map(LoroMap)
        case list(LoroMovableList)
        /// A container of a kind the engine never makes: its id is all the port reads of it.
        case other(ContainerId)
    }

    private unowned let bridge: Bridge
    private var held: [Int: Held] = [:]
    private var nextId = 1
    /// JavaScript's maker of a container's object (`wrap`), protected.
    private var maker: JSObjectRef?
    /// `Object.keys`, protected: a map is written from an object's own enumerable keys, as loro-crdt writes it.
    private let objectKeys: JSObjectRef?

    init(bridge: Bridge) {
        self.bridge = bridge
        let context = bridge.context
        let object = bridge.get(bridge.global, "Object").flatMap { JSValueToObject(context, $0, nil) }
        objectKeys = object.flatMap { bridge.get($0, "keys") }.flatMap { JSValueToObject(context, $0, nil) }
        JSValueProtect(context, objectKeys)
    }

    func functions() -> [(String, HostBody)] {
        [
            // wrap(make) → nothing; make(kind, handle, id, doc) makes the object for a container handed back.
            ("wrap", { [unowned self] a in try wrap(a) }),
            // doc() → a new document's number.
            ("doc", { [unowned self] _ in hold(.doc(LoroDoc())) }),
            // fromSnapshot(bytes) → the number of a document holding `bytes`.
            ("fromSnapshot", { [unowned self] a in
                let doc = LoroDoc()
                let bytes = try data(a[0], "The snapshot")
                _ = try loro { try doc.import(bytes: bytes) }
                return hold(.doc(doc))
            }),
            // free(handle) → nothing; nothing for a handle let go already.
            ("free", { [unowned self] a in
                held[try bridge.integer(a[0], "The Loro handle")] = nil
                return nil
            }),
            // container(doc, id) → the number of the container `id` in the document.
            ("container", { [unowned self] a in try container(a) }),
            // setPeerId(doc, peer) → nothing; `peer` is decimal text.
            ("setPeerId", { [unowned self] a in
                let doc = try doc(a[0])
                let peer = try peer(a[1])
                try loro { try doc.setPeerId(peer: peer) }
                return nil
            }),
            // peerId(doc) → the peer, as decimal text.
            ("peerId", { [unowned self] a in bridge.value(String(try doc(a[0]).peerId())) }),
            // import(doc, bytes) → { success, pending }, each a list of [peer, start, end]; pending null for none.
            ("import", { [unowned self] a in
                let doc = try doc(a[0])
                let bytes = try data(a[1], "The bytes to import")
                return status(try loro { try doc.import(bytes: bytes) })
            }),
            // importBatch(doc, bytes[]) → as import.
            ("importBatch", { [unowned self] a in
                let doc = try doc(a[0])
                let batch = try items(a[1], "The batch").map { try data($0, "A blob of the batch") }
                return status(try loro { try doc.importBatch(bytes: batch) })
            }),
            // exportSnapshot(doc) → a Uint8Array.
            ("exportSnapshot", { [unowned self] a in
                let doc = try doc(a[0])
                return bytes(try loro { try doc.export(mode: .snapshot) })
            }),
            // exportUpdates(doc, from) → a Uint8Array of the updates past `from`, a list of [peer, end].
            ("exportUpdates", { [unowned self] a in
                let doc = try doc(a[0])
                let from = try version(a[1])
                return bytes(try loro { try doc.export(mode: .updates(from: from)) })
            }),
            // exportRange(doc, spans) → a Uint8Array of the updates in `spans`, a list of [peer, start, end].
            ("exportRange", { [unowned self] a in
                let doc = try doc(a[0])
                let spans = try items(a[1], "The spans").map { try span($0) }
                return bytes(try loro { try doc.export(mode: .updatesInRange(spans: spans)) })
            }),
            // exportPending(doc) → a Uint8Array of the operations waiting for one they build on, or undefined.
            ("exportPending", { [unowned self] a in
                let doc = try doc(a[0])
                return try loro { try doc.exportPendingUpdates() }.map { bytes($0) } ?? bridge.undefined
            }),
            // getMap(doc, name) → the number of the root map `name`.
            ("getMap", { [unowned self] a in
                let doc = try doc(a[0])
                let name = try bridge.string(a[1], "The root's name")
                // loro-crdt's check: Loro takes any name, and one with these can't be read back from its id.
                if name.isEmpty || name.contains("/") || name.contains("\0") {
                    throw thrown("Invalid root container name! Don't include '/' or '\\0'")
                }
                return hold(.map(doc.getMap(id: name)))
            }),
            // commit(doc) → nothing.
            ("commit", { [unowned self] a in
                try doc(a[0]).commit()
                return nil
            }),
            // frontiers(doc) → the state's frontiers, a list of { peer, counter }.
            ("frontiers", { [unowned self] a in opIds(try doc(a[0]).stateFrontiers()) }),
            // oplogFrontiers(doc) → the history's frontiers.
            ("oplogFrontiers", { [unowned self] a in opIds(try doc(a[0]).oplogFrontiers()) }),
            // oplogVersion(doc) → the history's version, a list of [peer, end] in order of the peers.
            ("oplogVersion", { [unowned self] a in version(try doc(a[0]).oplogVv()) }),
            // cmpFrontiers(doc, a, b) → -1, 0, 1, or undefined for two versions apart.
            ("cmpFrontiers", { [unowned self] a in try compare(a) }),
            // diff(doc, from, to) → a list of [id, diff], containers in it made with no number yet.
            ("diff", { [unowned self] a in
                let handle = try bridge.integer(a[0], "The Loro document")
                let doc = try doc(a[0])
                let from = try frontiers(a[1])
                let to = try frontiers(a[2])
                return try diff(try loro { try doc.diff(a: from, b: to) }, doc: handle)
            }),
            // pathToContainer(doc, id) → the keys and indexes from a root to the container, or undefined.
            ("pathToContainer", { [unowned self] a in
                let doc = try doc(a[0])
                let id = try containerId(try bridge.string(a[1], "The container's id"))
                guard let path = doc.getPathToContainer(id: id) else { return bridge.undefined }
                let out = bridge.array()
                for (index, step) in path.enumerated() {
                    switch step.path {
                    case .key(let key): bridge.append(out, at: index, bridge.value(key))
                    case .seq(let seq): bridge.append(out, at: index, bridge.value(Double(seq)))
                    case .node(let node): bridge.append(out, at: index, bridge.value("\(node.counter)@\(node.peer)"))
                    }
                }
                return out
            }),
            // forkAt(doc, frontiers) → a new document's number.
            ("forkAt", { [unowned self] a in
                let doc = try doc(a[0])
                let at = try frontiers(a[1])
                return hold(.doc(try loro { try doc.forkAt(frontiers: at) }))
            }),
            // changesIn(doc, peer, start, end) → each change of the span, as JSON text.
            ("changesIn", { [unowned self] a in
                let doc = try doc(a[0])
                let span = IdSpan(peer: try peer(a[1]), counter: CounterSpan(start: try counter(a[2]), end: try counter(a[3])))
                let out = bridge.array()
                for (index, change) in doc.exportJsonInIdSpan(idSpan: span).enumerated() { bridge.append(out, at: index, bridge.value(change)) }
                return out
            }),
            // toJSON(handle) → a document's or a container's whole value.
            ("toJSON", { [unowned self] a in try deepValue(a[0]) }),
            // decodeMeta(bytes, check) → { start, end, startFrontiers, startTimestamp, endTimestamp, mode, changeNum }.
            ("decodeMeta", { [unowned self] a in try meta(a) }),
            // id(container) → its id, as "cid:root-blocks:Map".
            ("id", { [unowned self] a in bridge.value(text(of: try containerOf(a[0]))) }),
            // mapGet(map, key) → the value, a container's object, or undefined.
            ("mapGet", { [unowned self] a in
                let map = try map(a[0])
                guard let found = map.get(key: try bridge.string(a[1], "The key")) else { return bridge.undefined }
                return try value(found)
            }),
            // mapSet(map, key, value) → nothing.
            ("mapSet", { [unowned self] a in
                let map = try map(a[0])
                let key = try bridge.string(a[1], "The key")
                let value = try loroValue(a[2])
                try loro { try map.insert(key: key, v: value) }
                return nil
            }),
            // mapDelete(map, key) → nothing.
            ("mapDelete", { [unowned self] a in
                let map = try map(a[0])
                let key = try bridge.string(a[1], "The key")
                try loro { try map.delete(key: key) }
                return nil
            }),
            // mapKeys(map) → its keys, in Loro's order.
            ("mapKeys", { [unowned self] a in
                let out = bridge.array()
                for (index, key) in try map(a[0]).keys().enumerated() { bridge.append(out, at: index, bridge.value(key)) }
                return out
            }),
            // mapValues(map) → its values, in the order of its keys.
            ("mapValues", { [unowned self] a in
                let out = bridge.array()
                for (index, found) in try map(a[0]).values().enumerated() { bridge.append(out, at: index, try value(found)) }
                return out
            }),
            // mapEnsure(map, key, kind) → the number of the mergeable child `key`, "Map" or "MovableList".
            ("mapEnsure", { [unowned self] a in
                let map = try map(a[0])
                let key = try bridge.string(a[1], "The key")
                switch try bridge.string(a[2], "The kind") {
                case "Map": return hold(.map(try loro { try map.ensureMergeableMap(key: key) }))
                case "MovableList": return hold(.list(try loro { try map.ensureMergeableMovableList(key: key) }))
                default: throw PortError.range("The kind must be Map or MovableList")
                }
            }),
            // mapLastEditor(map, key) → the peer that set `key` last, as decimal text, or undefined.
            ("mapLastEditor", { [unowned self] a in
                let map = try map(a[0])
                return map.getLastEditor(key: try bridge.string(a[1], "The key")).map { bridge.value(String($0)) } ?? bridge.undefined
            }),
            // listInsert(list, index, value) → nothing.
            ("listInsert", { [unowned self] a in
                let list = try list(a[0])
                let index = position(a[1])
                let value = try loroValue(a[2])
                try loro { try list.insert(pos: index, v: value) }
                return nil
            }),
            // listPush(list, value) → nothing.
            ("listPush", { [unowned self] a in
                let list = try list(a[0])
                let value = try loroValue(a[1])
                try loro { try list.push(v: value) }
                return nil
            }),
            // listDelete(list, index, count) → nothing.
            ("listDelete", { [unowned self] a in
                let list = try list(a[0])
                let index = position(a[1])
                let count = position(a[2])
                try loro { try list.delete(pos: index, len: count) }
                return nil
            }),
            // listMove(list, from, to) → nothing.
            ("listMove", { [unowned self] a in
                let list = try list(a[0])
                let from = position(a[1])
                let to = position(a[2])
                try loro { try list.mov(from: from, to: to) }
                return nil
            }),
            // listSet(list, index, value) → nothing.
            ("listSet", { [unowned self] a in
                let list = try list(a[0])
                let index = position(a[1])
                let value = try loroValue(a[2])
                try loro { try list.set(pos: index, value: value) }
                return nil
            }),
            // listToArray(list) → its entries, a container among them as its object.
            ("listToArray", { [unowned self] a in
                let list = try list(a[0])
                let out = bridge.array()
                for (index, entry) in list.toVec().enumerated() {
                    if case .container = entry, let found = list.get(index: UInt32(index)) {
                        bridge.append(out, at: index, try value(found))
                    } else {
                        bridge.append(out, at: index, js(entry))
                    }
                }
                return out
            }),
            // listLength(list) → how many entries it holds.
            ("listLength", { [unowned self] a in bridge.value(Double(try list(a[0]).len())) }),
        ]
    }

    func close() {
        held = [:]
        JSValueUnprotect(bridge.context, maker)
        maker = nil
        JSValueUnprotect(bridge.context, objectKeys)
    }

    // MARK: Handles

    private func store(_ thing: Held) -> Int {
        let id = nextId
        nextId += 1
        held[id] = thing
        return id
    }

    private func hold(_ thing: Held) -> JSValueRef {
        bridge.value(Double(store(thing)))
    }

    private func handle(_ value: JSValueRef?) throws -> Held {
        let id = try bridge.integer(value, "The Loro handle")
        guard let found = held[id] else { throw PortError.type("The Loro handle \(id) is not live") }
        return found
    }

    private func doc(_ value: JSValueRef?) throws -> LoroDoc {
        guard case .doc(let doc) = try handle(value) else { throw PortError.type("The Loro handle is no document") }
        return doc
    }

    private func map(_ value: JSValueRef?) throws -> LoroMap {
        guard case .map(let map) = try handle(value) else { throw PortError.type("The Loro handle is no map") }
        return map
    }

    private func list(_ value: JSValueRef?) throws -> LoroMovableList {
        guard case .list(let list) = try handle(value) else { throw PortError.type("The Loro handle is no movable list") }
        return list
    }

    private func containerOf(_ value: JSValueRef?) throws -> ContainerId {
        switch try handle(value) {
        case .doc: throw PortError.type("The Loro handle is no container")
        case .map(let map): return map.id()
        case .list(let list): return list.id()
        case .other(let id): return id
        }
    }

    private func wrap(_ a: Arguments) throws -> JSValueRef? {
        let context = bridge.context
        guard let value = a[0], JSValueIsObject(context, value), let make = JSValueToObject(context, value, nil),
              JSObjectIsFunction(context, make)
        else { throw PortError.type("wrap's maker must be a function") }
        JSValueProtect(context, make)
        JSValueUnprotect(context, maker)
        maker = make
        return nil
    }

    private func container(_ a: Arguments) throws -> JSValueRef {
        let doc = try doc(a[0])
        let id = try containerId(try bridge.string(a[1], "The container's id"))
        guard let found = doc.getContainer(id: id) else { throw PortError.type("The document holds no container \(text(of: id))") }
        return hold(held(found, id))
    }

    private func held(_ found: ValueOrContainer, _ id: ContainerId) -> Held {
        if let map = found.asLoroMap() { return .map(map) }
        if let list = found.asLoroMovableList() { return .list(list) }
        return .other(id)
    }

    // MARK: Errors

    /// A string thrown to JavaScript as it is, as loro-crdt throws Loro's errors.
    private func thrown(_ message: String) -> Thrown {
        let value = bridge.value(message)
        JSValueProtect(bridge.context, value)
        return Thrown(value: value)
    }

    /// `body`, with an error of Loro's thrown on as its message.
    private func loro<T>(_ body: () throws -> T) throws -> T {
        do {
            return try body()
        } catch let error as PortError {
            throw error
        } catch let error as Thrown {
            throw error
        } catch {
            throw thrown(message(of: error))
        }
    }

    /// The text of one of loro-swift's errors: each case carries its message, which is Loro's own.
    private func message(of error: Error) -> String {
        let mirror = Mirror(reflecting: error)
        var text = String(describing: error)
        if mirror.displayStyle == .enum, let payload = mirror.children.first?.value {
            if let found = payload as? String {
                text = found
            } else if let found = Mirror(reflecting: payload).children.first?.value as? String {
                text = found
            }
        }
        // A message names the line of Loro's source that raised it: loro-swift's library was built from
        // the crate in Cargo's registry, loro-crdt from Loro's own tree, which names the file
        // `crates/loro-internal/src/handler.rs`. The line is the same.
        return text.replacingOccurrences(of: #"/\S*/(loro[a-z-]*?)-\d+\.\d+\.\d+/"#, with: "crates/$1/", options: .regularExpression)
    }

    // MARK: Arguments

    private func data(_ value: JSValueRef?, _ what: String) throws -> Data {
        guard let value, let bytes = bridge.bytes(value) else { throw PortError.type("\(what) must be bytes") }
        return bytes.isEmpty ? Data() : Data(bytes)
    }

    /// The values of a JavaScript array.
    private func items(_ value: JSValueRef?, _ what: String) throws -> [JSValueRef?] {
        let context = bridge.context
        guard let value, JSValueIsArray(context, value), let array = JSValueToObject(context, value, nil) else {
            throw PortError.type("\(what) must be an array")
        }
        let count = Int(JSValueToNumber(context, bridge.get(array, "length"), nil))
        return (0..<count).map { JSObjectGetPropertyAtIndex(context, array, UInt32($0), nil) }
    }

    private func peer(_ value: JSValueRef?) throws -> UInt64 {
        guard let peer = UInt64(bridge.text(value)) else {
            throw thrown("Invalid peer id. It must be a number, a BigInt, or a decimal string that can be parsed to a unsigned 64-bit integer")
        }
        return peer
    }

    private func counter(_ value: JSValueRef?) throws -> Int32 {
        let counter = try bridge.integer(value, "The counter")
        guard let exact = Int32(exactly: counter) else { throw PortError.range("The counter must fit 32 bits") }
        return exact
    }

    /// An index as WebAssembly takes a u32 from JavaScript: whole, modulo 2^32.
    private func position(_ value: JSValueRef?) -> UInt32 {
        let number = value.map { JSValueToNumber(bridge.context, $0, nil) } ?? 0
        guard number.isFinite else { return 0 }
        let wrapped = fmod(number.rounded(.towardZero), 4_294_967_296)
        return UInt32(wrapped < 0 ? wrapped + 4_294_967_296 : wrapped)
    }

    private func frontiers(_ value: JSValueRef?) throws -> Frontiers {
        let context = bridge.context
        let ids = try items(value, "The frontiers").map { entry -> Id in
            guard let entry, JSValueIsObject(context, entry), let object = JSValueToObject(context, entry, nil) else {
                throw PortError.type("A frontier must be { peer, counter }")
            }
            return Id(peer: try peer(bridge.get(object, "peer")), counter: try counter(bridge.get(object, "counter")))
        }
        return Frontiers.fromIds(ids: ids)
    }

    /// A version from a list of [peer, end].
    private func version(_ value: JSValueRef?) throws -> VersionVector {
        let context = bridge.context
        let out = VersionVector()
        for entry in try items(value, "The version") {
            guard let entry, JSValueIsArray(context, entry), let pair = JSValueToObject(context, entry, nil) else {
                throw PortError.type("A version's entry must be [peer, end]")
            }
            let peer = try peer(JSObjectGetPropertyAtIndex(context, pair, 0, nil))
            out.setEnd(id: Id(peer: peer, counter: try counter(JSObjectGetPropertyAtIndex(context, pair, 1, nil))))
        }
        return out
    }

    private func span(_ value: JSValueRef?) throws -> IdSpan {
        let context = bridge.context
        guard let value, JSValueIsArray(context, value), let triple = JSValueToObject(context, value, nil) else {
            throw PortError.type("A span must be [peer, start, end]")
        }
        let start = try counter(JSObjectGetPropertyAtIndex(context, triple, 1, nil))
        let end = try counter(JSObjectGetPropertyAtIndex(context, triple, 2, nil))
        return IdSpan(peer: try peer(JSObjectGetPropertyAtIndex(context, triple, 0, nil)), counter: CounterSpan(start: start, end: end))
    }

    // MARK: Values to JavaScript

    private func bytes(_ data: Data) -> JSValueRef {
        data.withUnsafeBytes { bridge.value(bytes: $0) }
    }

    private func opIds(_ frontiers: Frontiers) -> JSValueRef {
        let out = bridge.array()
        for (index, id) in frontiers.toVec().enumerated() {
            let entry = bridge.object()
            bridge.append(out, at: index, entry)
            bridge.set(entry, "peer", bridge.value(String(id.peer)))
            bridge.set(entry, "counter", bridge.value(Double(id.counter)))
        }
        return out
    }

    /// A version as a list of [peer, end], in order of the peers.
    private func version(_ version: VersionVector) -> JSValueRef {
        let out = bridge.array()
        for (index, (peer, end)) in version.toHashmap().sorted(by: { $0.key < $1.key }).enumerated() {
            let pair = bridge.array()
            bridge.append(out, at: index, pair)
            bridge.append(pair, at: 0, bridge.value(String(peer)))
            bridge.append(pair, at: 1, bridge.value(Double(end)))
        }
        return out
    }

    private func spans(_ spans: [UInt64: CounterSpan]) -> JSValueRef {
        let out = bridge.array()
        for (index, (peer, span)) in spans.sorted(by: { $0.key < $1.key }).enumerated() {
            let triple = bridge.array()
            bridge.append(out, at: index, triple)
            bridge.append(triple, at: 0, bridge.value(String(peer)))
            bridge.append(triple, at: 1, bridge.value(Double(span.start)))
            bridge.append(triple, at: 2, bridge.value(Double(span.end)))
        }
        return out
    }

    private func status(_ status: ImportStatus) -> JSValueRef {
        let out = bridge.object()
        bridge.set(out, "success", spans(status.success))
        bridge.set(out, "pending", status.pending.map { spans($0) } ?? bridge.null)
        return out
    }

    /// A Loro value as loro-crdt reads it; a map's keys in order.
    private func js(_ value: LoroValue) -> JSValueRef {
        switch value {
        case .null: return bridge.null
        case .bool(let flag): return bridge.value(flag)
        case .double(let number): return bridge.value(number)
        case .i64(let integer): return bridge.value(Double(integer))
        case .string(let text): return bridge.value(text)
        case .binary(let data): return bytes(data)
        case .list(let items):
            let out = bridge.array()
            for (index, item) in items.enumerated() { bridge.append(out, at: index, js(item)) }
            return out
        case .map(let entries):
            let out = bridge.object()
            for key in entries.keys.sorted() {
                guard let entry = entries[key] else { continue }
                JSObjectSetPropertyForKey(bridge.context, out, bridge.value(key), js(entry), JSPropertyAttributes(kJSPropertyAttributeNone), nil)
            }
            return out
        case .container(let id): return bridge.value(text(of: id))
        }
    }

    /// A value read from a container, or a container's object with a number held for it.
    private func value(_ found: ValueOrContainer) throws -> JSValueRef {
        guard let id = found.asContainer() else { return js(found.asValue() ?? .null) }
        return try made(id, handle: store(held(found, id)), doc: 0)
    }

    /// The object of a container, from JavaScript's maker.
    private func made(_ id: ContainerId, handle: Int, doc: Int) throws -> JSValueRef {
        guard let maker else { throw PortError.type("__loro.wrap was not called before a container was handed back") }
        let context = bridge.context
        var exception: JSValueRef?
        let result = withUnsafeTemporaryAllocation(of: JSValueRef?.self, capacity: 4) { arguments in
            // Each value goes straight into the stack's buffer, where the collector finds it.
            arguments.initialize(repeating: nil)
            arguments[0] = bridge.value(kind(of: id))
            arguments[1] = bridge.value(Double(handle))
            arguments[2] = bridge.value(text(of: id))
            arguments[3] = bridge.value(Double(doc))
            return JSObjectCallAsFunction(context, maker, nil, 4, arguments.baseAddress, &exception)
        }
        if let exception {
            JSValueProtect(context, exception)
            throw Thrown(value: exception)
        }
        return result ?? bridge.undefined
    }

    private func deepValue(_ value: JSValueRef?) throws -> JSValueRef {
        switch try handle(value) {
        case .doc(let doc): return js(doc.getDeepValue())
        case .map(let map): return js(map.getDeepValue())
        case .list(let list): return js(list.getDeepValue())
        case .other(let id): throw PortError(message: "not on the phone: reading a \(kind(of: id)) container")
        }
    }

    // MARK: Diffs

    private func diff(_ batch: DiffBatch, doc: Int) throws -> JSValueRef {
        let out = bridge.array()
        for (index, change) in batch.getDiff().enumerated() {
            let pair = bridge.array()
            bridge.append(out, at: index, pair)
            bridge.append(pair, at: 0, bridge.value(text(of: change.cid)))
            let entry = bridge.object()
            bridge.append(pair, at: 1, entry)
            switch change.diff {
            case .map(let delta):
                bridge.set(entry, "type", bridge.value("map"))
                let updated = bridge.object()
                bridge.set(entry, "updated", updated)
                // A key taken away reads as undefined, and is one of the object's keys.
                for key in delta.updated.keys.sorted() {
                    let found = delta.updated[key] ?? nil
                    let value = try found.map { try inDiff($0, doc: doc) } ?? bridge.undefined
                    JSObjectSetPropertyForKey(bridge.context, updated, bridge.value(key), value, JSPropertyAttributes(kJSPropertyAttributeNone), nil)
                }
            case .list(let items):
                bridge.set(entry, "type", bridge.value("list"))
                let list = bridge.array()
                bridge.set(entry, "diff", list)
                for (at, item) in items.enumerated() {
                    let step = bridge.object()
                    bridge.append(list, at: at, step)
                    switch item {
                    case .insert(let inserted, _):
                        let values = bridge.array()
                        bridge.set(step, "insert", values)
                        for (i, found) in inserted.enumerated() { bridge.append(values, at: i, try inDiff(found, doc: doc)) }
                    case .delete(let count): bridge.set(step, "delete", bridge.value(Double(count)))
                    case .retain(let count): bridge.set(step, "retain", bridge.value(Double(count)))
                    }
                }
            case .counter(let increment):
                bridge.set(entry, "type", bridge.value("counter"))
                bridge.set(entry, "increment", bridge.value(increment))
            case .text, .tree, .unknown:
                throw PortError(message: "not on the phone: a diff of a \(kind(of: change.cid)) container")
            }
        }
        return out
    }

    /// A value in a diff; a container's object takes its number when it is first used (`LoroMaker`).
    private func inDiff(_ found: ValueOrContainer, doc: Int) throws -> JSValueRef {
        guard let id = found.asContainer() else { return js(found.asValue() ?? .null) }
        return try made(id, handle: 0, doc: doc)
    }

    // MARK: Values from JavaScript

    /// A JavaScript value as loro-crdt writes it (`LoroValue::from(JsValue)`).
    private func loroValue(_ value: JSValueRef?) throws -> LoroValue {
        let context = bridge.context
        guard let value, !bridge.isNullish(value) else { return .null }
        if JSValueIsBoolean(context, value) { return .bool(value: JSValueToBoolean(context, value)) }
        if JSValueIsNumber(context, value) { return number(JSValueToNumber(context, value, nil)) }
        if JSValueIsString(context, value) { return .string(value: bridge.text(value)) }
        // A BigInt or a symbol is no object; a function is one loro-crdt refuses.
        guard JSValueIsObject(context, value), let object = JSValueToObject(context, value, nil), !JSObjectIsFunction(context, object) else {
            throw thrown("Unsupported value type")
        }
        if JSValueIsArray(context, value) {
            let count = Int(JSValueToNumber(context, bridge.get(object, "length"), nil))
            var list: [LoroValue] = []
            list.reserveCapacity(count)
            for index in 0..<count { list.append(try loroValue(JSObjectGetPropertyAtIndex(context, object, UInt32(index), nil))) }
            return .list(value: list)
        }
        if JSValueGetTypedArrayType(context, value, nil) == kJSTypedArrayTypeUint8Array, let bytes = bridge.bytes(value) {
            return .binary(value: bytes.isEmpty ? Data() : Data(bytes))
        }
        guard let objectKeys else { throw PortError(message: "Object.keys is missing") }
        var exception: JSValueRef?
        let keys = withUnsafeTemporaryAllocation(of: JSValueRef?.self, capacity: 1) { arguments in
            arguments.initialize(repeating: nil)
            arguments[0] = object
            return JSObjectCallAsFunction(context, objectKeys, nil, 1, arguments.baseAddress, &exception)
        }
        if let exception {
            JSValueProtect(context, exception)
            throw Thrown(value: exception)
        }
        guard let keys, let names = JSValueToObject(context, keys, nil) else { return .map(value: [:]) }
        let count = Int(JSValueToNumber(context, bridge.get(names, "length"), nil))
        var map: [String: LoroValue] = [:]
        for index in 0..<count {
            guard let key = JSObjectGetPropertyAtIndex(context, names, UInt32(index), nil) else { continue }
            map[bridge.text(key)] = try loroValue(JSObjectGetPropertyForKey(context, object, key, nil))
        }
        return .map(value: map)
    }

    /// A number as loro-crdt writes one: a safe integer (within ±(2^53 − 1)) as an integer, negative zero
    /// among them, and any other number as a double.
    private func number(_ number: Double) -> LoroValue {
        guard number.rounded(.towardZero) == number, abs(number) <= 9_007_199_254_740_991 else { return .double(value: number) }
        return .i64(value: Int64(number))
    }

    // MARK: Container ids

    private func kind(of id: ContainerId) -> String {
        let type: ContainerType = switch id {
        case .root(_, let type): type
        case .normal(_, _, let type): type
        }
        return switch type {
        case .map: "Map"
        case .list: "List"
        case .movableList: "MovableList"
        case .text: "Text"
        case .tree: "Tree"
        case .counter: "Counter"
        case .unknown: "Unknown"
        }
    }

    /// An id as loro-crdt writes it: `cid:root-<name>:<Kind>`, or `cid:<counter>@<peer>:<Kind>`.
    private func text(of id: ContainerId) -> String {
        switch id {
        case .root(let name, _): "cid:root-\(name):\(kind(of: id))"
        case .normal(let peer, let counter, _): "cid:\(counter)@\(peer):\(kind(of: id))"
        }
    }

    private func containerId(_ text: String) throws -> ContainerId {
        let kinds: [String: ContainerType] = [
            "Map": .map, "List": .list, "MovableList": .movableList, "Text": .text, "Tree": .tree, "Counter": .counter,
        ]
        guard text.hasPrefix("cid:"), let colon = text.lastIndex(of: ":"), colon > text.index(text.startIndex, offsetBy: 3),
              let type = kinds[String(text[text.index(after: colon)...])]
        else { throw thrown("Invalid container id: \(text)") }
        let body = text[text.index(text.startIndex, offsetBy: 4)..<colon]
        if body.hasPrefix("root-") { return .root(name: String(body.dropFirst(5)), containerType: type) }
        let parts = body.split(separator: "@", maxSplits: 1)
        guard parts.count == 2, let counter = Int32(parts[0]), let peer = UInt64(parts[1]) else { throw thrown("Invalid container id: \(text)") }
        return .normal(peer: peer, counter: counter, containerType: type)
    }

    // MARK: Comparing and headers

    private func compare(_ a: Arguments) throws -> JSValueRef {
        let doc = try doc(a[0])
        guard let left = doc.frontiersToVv(frontiers: try frontiers(a[1])), let right = doc.frontiersToVv(frontiers: try frontiers(a[2])) else {
            throw PortError(message: "The given Frontiers are not included by the doc")
        }
        return switch left.partialCmp(other: right) {
        case .less: bridge.value(-1)
        case .equal: bridge.value(0)
        case .greater: bridge.value(1)
        case nil: bridge.undefined
        }
    }

    private func meta(_ a: Arguments) throws -> JSValueRef {
        let bytes = try data(a[0], "The blob")
        let check = bridge.flag(a[1])
        let meta = try loro { try decodeImportBlobMeta(bytes: bytes, checkChecksum: check) }
        let out = bridge.object()
        bridge.set(out, "start", version(meta.partialStartVv))
        bridge.set(out, "end", version(meta.partialEndVv))
        bridge.set(out, "startFrontiers", opIds(meta.startFrontiers))
        bridge.set(out, "startTimestamp", bridge.value(Double(meta.startTimestamp)))
        bridge.set(out, "endTimestamp", bridge.value(Double(meta.endTimestamp)))
        bridge.set(out, "mode", bridge.value(meta.mode))
        bridge.set(out, "changeNum", bridge.value(Double(meta.changeNum)))
        return out
    }
}
