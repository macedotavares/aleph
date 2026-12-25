// The engine's side of JavaScriptCore's C interface: values both ways, the
// host functions the ports install, and errors. Everything here runs on the
// engine's own thread (EngineHost), which owns the context.
//
// The collector finds a value only on the thread's stack and in its registers,
// and it can't see into Swift's heap. A JavaScript value made here is therefore
// kept in a local, or stored at once into the object or array that holds it, or
// protected (`JSValueProtect`) while Swift keeps it anywhere else.
import Foundation
import JavaScriptCore

/// A JavaScript exception, as Swift throws it on: its name, message and stack.
public struct ScriptError: Error, Sendable, CustomStringConvertible {
    /// The error's `name`, such as `TypeError`; empty for a thrown value that is no error.
    public let name: String
    public let message: String
    /// JavaScriptCore's stack: one `function@file:line:column` a line.
    public let stack: String
    public let line: Int?
    public let sourceURL: String?

    public var description: String {
        let head = name.isEmpty ? message : "\(name): \(message)"
        return stack.isEmpty ? head : "\(head)\n\(stack)"
    }
}

/// A value JavaScript threw, carried through Swift to be thrown again unchanged.
/// It stays protected until `callHost` hands it back to JavaScript.
struct Thrown: Error, @unchecked Sendable {
    let value: JSValueRef
}

/// An error a port throws. JavaScript gets an `Error`, `TypeError` or
/// `RangeError` with the message and the properties given: a file error carries
/// `code`, `errno`, `syscall` and `path` as Node's do, an SQLite error its `code`
/// as better-sqlite3's does.
struct PortError: Error {
    enum Kind: Sendable { case error, typeError, rangeError }
    enum Property: Sendable { case text(String), number(Double) }

    var kind: Kind = .error
    let message: String
    var properties: [(String, Property)] = []

    static func type(_ message: String) -> PortError { PortError(kind: .typeError, message: message) }
    static func range(_ message: String) -> PortError { PortError(kind: .rangeError, message: message) }
}

/// One crossing's arguments; a missing one reads as nil, which converts as `undefined`.
struct Arguments {
    let count: Int
    let base: UnsafePointer<JSValueRef?>?

    subscript(_ index: Int) -> JSValueRef? {
        guard index < count, let base else { return nil }
        return base[index]
    }
}

typealias HostBody = (Arguments) throws -> JSValueRef?

/// A Swift function JavaScript calls. The object JavaScript holds carries it as
/// its private data, so a call reaches it with no lookup by name.
final class HostFunction {
    let name: String
    let body: HostBody
    unowned let bridge: Bridge

    init(name: String, body: @escaping HostBody, bridge: Bridge) {
        self.name = name
        self.body = body
        self.bridge = bridge
    }
}

/// The class of every host function: JavaScriptCore calls `callHost` with the callee, whose private data is its `HostFunction`.
private func callHost(
    _ context: JSContextRef?,
    _ function: JSObjectRef?,
    _ this: JSObjectRef?,
    _ count: Int,
    _ values: UnsafePointer<JSValueRef?>?,
    _ exception: UnsafeMutablePointer<JSValueRef?>?
) -> JSValueRef? {
    guard let function, let data = JSObjectGetPrivate(function) else { return JSValueMakeUndefined(context) }
    let host = Unmanaged<HostFunction>.fromOpaque(data).takeUnretainedValue()
    do {
        return try host.body(Arguments(count: count, base: values)) ?? JSValueMakeUndefined(context)
    } catch let thrown as Thrown {
        exception?.pointee = thrown.value
        JSValueUnprotect(context, thrown.value)
    } catch {
        exception?.pointee = host.bridge.error(from: error, in: host.name)
    }
    return JSValueMakeUndefined(context)
}

private let hostClassName: StaticString = "HostFunction"

/// The context and the conversions every port uses. Engine thread only.
final class Bridge {
    let context: JSGlobalContextRef
    let global: JSObjectRef
    private let functionClass: JSClassRef
    /// Every host function made, kept alive for as long as the context: their objects hold them unretained.
    private var functions: [HostFunction] = []
    /// Property names by their text, made once.
    private var keys: [String: JSStringRef] = [:]
    /// `Function.prototype`, `TypeError` and `RangeError`, protected.
    private let functionPrototype: JSValueRef?
    private let typeErrorConstructor: JSObjectRef?
    private let rangeErrorConstructor: JSObjectRef?

    init(name: String) {
        var definition = JSClassDefinition()
        definition.attributes = JSClassAttributes(kJSClassAttributeNoAutomaticPrototype)
        definition.className = UnsafeRawPointer(hostClassName.utf8Start).assumingMemoryBound(to: CChar.self)
        definition.callAsFunction = callHost
        functionClass = JSClassCreate(&definition)
        let context = JSGlobalContextCreateInGroup(nil, nil)!
        let global = JSContextGetGlobalObject(context)!
        let contextName = JSStringCreateWithUTF8CString(name)
        JSGlobalContextSetName(context, contextName)
        JSStringRelease(contextName)

        /// A property of `object`, protected.
        func kept(_ object: JSObjectRef?, _ name: String) -> JSValueRef? {
            guard let object else { return nil }
            let key = JSStringCreateWithUTF8CString(name)
            defer { JSStringRelease(key) }
            let value = JSObjectGetProperty(context, object, key, nil)
            JSValueProtect(context, value)
            return value
        }
        let function = kept(global, "Function").flatMap { JSValueToObject(context, $0, nil) }
        functionPrototype = kept(function, "prototype")
        JSValueUnprotect(context, function)
        typeErrorConstructor = kept(global, "TypeError").flatMap { JSValueToObject(context, $0, nil) }
        rangeErrorConstructor = kept(global, "RangeError").flatMap { JSValueToObject(context, $0, nil) }
        self.context = context
        self.global = global
    }

    /// Lets the context go. Nothing may touch the bridge after.
    func close() {
        JSValueUnprotect(context, functionPrototype)
        JSValueUnprotect(context, typeErrorConstructor)
        JSValueUnprotect(context, rangeErrorConstructor)
        for key in keys.values { JSStringRelease(key) }
        keys = [:]
        JSGlobalContextRelease(context)
        JSClassRelease(functionClass)
        functions = []
    }

    // MARK: Host functions and globals

    /// A function JavaScript calls, which runs `body` on this thread.
    func function(_ name: String, _ body: @escaping HostBody) -> JSObjectRef {
        let host = HostFunction(name: name, body: body, bridge: self)
        functions.append(host)
        let object = JSObjectMake(context, functionClass, Unmanaged.passUnretained(host).toOpaque())!
        // Its prototype is Function.prototype, so `call`, `apply` and `bind` work on it as on any function.
        JSObjectSetPrototype(context, object, functionPrototype)
        set(object, "name", value(name))
        return object
    }

    /// A global object named `name` that holds `functions` by their names: a port as JavaScript sees it.
    func install(_ name: String, _ functions: [(String, HostBody)]) {
        let namespace = JSObjectMake(context, nil, nil)!
        set(global, name, namespace)
        for (key, body) in functions { set(namespace, key, function(key, body)) }
    }

    // MARK: Running script

    /// Runs `source`, as from the file at `url`; a JavaScript exception throws a `ScriptError`.
    @discardableResult
    func evaluate(_ source: String, url: String) throws -> JSValueRef {
        let script = makeString(source)
        let sourceURL = makeString(url)
        defer {
            JSStringRelease(script)
            JSStringRelease(sourceURL)
        }
        var exception: JSValueRef?
        let result = JSEvaluateScript(context, script, nil, sourceURL, 1, &exception)
        if let exception { throw failure(exception) }
        return result ?? undefined
    }

    /// What a JavaScript exception says, as a Swift error.
    func failure(_ exception: JSValueRef) -> ScriptError {
        guard JSValueIsObject(context, exception), let object = JSValueToObject(context, exception, nil) else {
            return ScriptError(name: "", message: text(exception), stack: "", line: nil, sourceURL: nil)
        }
        let message = optionalText(get(object, "message")) ?? text(exception)
        let line = get(object, "line").flatMap { JSValueIsNumber(context, $0) ? Int(JSValueToNumber(context, $0, nil)) : nil }
        return ScriptError(
            name: optionalText(get(object, "name")) ?? "",
            message: message,
            stack: optionalText(get(object, "stack")) ?? "",
            line: line,
            sourceURL: optionalText(get(object, "sourceURL"))
        )
    }

    // MARK: Properties

    func key(_ name: String) -> JSStringRef {
        if let key = keys[name] { return key }
        let key = makeString(name)
        keys[name] = key
        return key
    }

    func get(_ object: JSObjectRef, _ name: String) -> JSValueRef? {
        JSObjectGetProperty(context, object, key(name), nil)
    }

    func set(_ object: JSObjectRef, _ name: String, _ value: JSValueRef?) {
        JSObjectSetProperty(context, object, key(name), value, JSPropertyAttributes(kJSPropertyAttributeNone), nil)
    }

    func set(_ object: JSObjectRef, key: JSStringRef, _ value: JSValueRef?) {
        JSObjectSetProperty(context, object, key, value, JSPropertyAttributes(kJSPropertyAttributeNone), nil)
    }

    func object() -> JSObjectRef { JSObjectMake(context, nil, nil)! }

    func array() -> JSObjectRef { JSObjectMakeArray(context, 0, nil, nil)! }

    func append(_ array: JSObjectRef, at index: Int, _ value: JSValueRef?) {
        JSObjectSetPropertyAtIndex(context, array, UInt32(index), value, nil)
    }

    // MARK: Values from Swift

    var undefined: JSValueRef { JSValueMakeUndefined(context) }
    var null: JSValueRef { JSValueMakeNull(context) }

    func value(_ number: Double) -> JSValueRef { JSValueMakeNumber(context, number) }

    func value(_ flag: Bool) -> JSValueRef { JSValueMakeBoolean(context, flag) }

    func value(_ text: String) -> JSValueRef {
        let string = makeString(text)
        defer { JSStringRelease(string) }
        return JSValueMakeString(context, string)
    }

    /// An integer as a number where a double holds it exactly, past 2^53 as its decimal text.
    func integer(_ integer: Int64) -> JSValueRef {
        if integer >= -9_007_199_254_740_991 && integer <= 9_007_199_254_740_991 { return value(Double(integer)) }
        return value(String(integer))
    }

    /// Text from `count` bytes of UTF-8 at `start`, which a NUL follows (SQLite's text does). Bytes that
    /// are no UTF-8 read as U+FFFD, as Node reads them.
    func value(cString start: UnsafePointer<UInt8>, count: Int) -> JSValueRef {
        if count > 0, memchr(start, 0, count) == nil {
            let string = JSStringCreateWithUTF8CString(UnsafeRawPointer(start).assumingMemoryBound(to: CChar.self))!
            defer { JSStringRelease(string) }
            // JavaScriptCore makes an empty string of bytes that are no UTF-8; those are decoded below.
            if JSStringGetLength(string) > 0 { return JSValueMakeString(context, string) }
        }
        return value(String(decoding: UnsafeBufferPointer(start: start, count: count), as: UTF8.self))
    }

    /// Text from UTF-8 bytes; invalid ones read as U+FFFD.
    func value(utf8 bytes: UnsafeRawBufferPointer) -> JSValueRef {
        value(String(decoding: bytes, as: UTF8.self))
    }

    /// A new Uint8Array holding a copy of `bytes`.
    func value(bytes: UnsafeRawBufferPointer) -> JSValueRef {
        let array = JSObjectMakeTypedArray(context, kJSTypedArrayTypeUint8Array, bytes.count, nil)!
        if bytes.count > 0, let source = bytes.baseAddress, let target = JSObjectGetTypedArrayBytesPtr(context, array, nil) {
            target.copyMemory(from: source, byteCount: bytes.count)
        }
        return array
    }

    /// A new Uint8Array over `count` bytes at `start`, which it owns: the collector deallocates them.
    func value(adopting start: UnsafeMutableRawPointer, count: Int) -> JSValueRef {
        JSObjectMakeTypedArrayWithBytesNoCopy(context, kJSTypedArrayTypeUint8Array, start, count, { bytes, _ in bytes?.deallocate() }, nil, nil)!
    }

    private func makeString(_ text: String) -> JSStringRef {
        if !text.utf8.contains(0) { return text.withCString { JSStringCreateWithUTF8CString($0) } }
        let units = Array(text.utf16)
        return units.withUnsafeBufferPointer { JSStringCreateWithCharacters($0.baseAddress, $0.count) }
    }

    // MARK: Values from JavaScript

    func isNullish(_ value: JSValueRef?) -> Bool {
        guard let value else { return true }
        return JSValueIsUndefined(context, value) || JSValueIsNull(context, value)
    }

    /// Any value as text, as `String(value)` gives it; nothing as "".
    func text(_ value: JSValueRef?) -> String {
        guard let value, let string = JSValueToStringCopy(context, value, nil) else { return "" }
        defer { JSStringRelease(string) }
        return swiftString(string)
    }

    private func optionalText(_ value: JSValueRef?) -> String? {
        isNullish(value) ? nil : text(value)
    }

    func swiftString(_ string: JSStringRef) -> String {
        let count = JSStringGetLength(string)
        guard count > 0, let characters = JSStringGetCharactersPtr(string) else { return "" }
        return String(decoding: UnsafeBufferPointer(start: characters, count: count), as: UTF16.self)
    }

    /// An argument that must be text.
    func string(_ value: JSValueRef?, _ what: String) throws -> String {
        guard let value, JSValueIsString(context, value) else { throw PortError.type("\(what) must be text") }
        return text(value)
    }

    /// An argument that must be a whole number.
    func integer(_ value: JSValueRef?, _ what: String) throws -> Int {
        guard let value, JSValueIsNumber(context, value) else { throw PortError.type("\(what) must be a number") }
        let number = JSValueToNumber(context, value, nil)
        guard number.isFinite, number == number.rounded(.towardZero), abs(number) <= 9_007_199_254_740_991 else {
            throw PortError.range("\(what) must be a whole number")
        }
        return Int(number)
    }

    /// An argument read as true or false, as JavaScript's `if` reads it; nothing is false.
    func flag(_ value: JSValueRef?) -> Bool {
        guard let value else { return false }
        return JSValueToBoolean(context, value)
    }

    /// The bytes a Uint8Array, another typed array or an ArrayBuffer views; nil for any other value.
    /// They are valid until the next call into JavaScriptCore.
    func bytes(_ value: JSValueRef) -> UnsafeRawBufferPointer? {
        let kind = JSValueGetTypedArrayType(context, value, nil)
        guard kind != kJSTypedArrayTypeNone, let object = JSValueToObject(context, value, nil) else { return nil }
        if kind == kJSTypedArrayTypeArrayBuffer {
            let count = JSObjectGetArrayBufferByteLength(context, object, nil)
            guard count > 0, let start = JSObjectGetArrayBufferBytesPtr(context, object, nil) else { return UnsafeRawBufferPointer(start: nil, count: 0) }
            return UnsafeRawBufferPointer(start: start, count: count)
        }
        let count = JSObjectGetTypedArrayByteLength(context, object, nil)
        guard count > 0, let buffer = JSObjectGetTypedArrayBytesPtr(context, object, nil) else { return UnsafeRawBufferPointer(start: nil, count: 0) }
        // The pointer is the buffer's start; a view made by `subarray` begins further in.
        return UnsafeRawBufferPointer(start: buffer + JSObjectGetTypedArrayByteOffset(context, object, nil), count: count)
    }

    /// A BigInt's value, or nil for any other value; one past 64 bits throws.
    func bigInt(_ value: JSValueRef) throws -> Int64? {
        guard #available(macOS 15.0, iOS 18.0, *), JSValueIsBigInt(context, value) else { return nil }
        guard let integer = Int64(text(value)) else { throw PortError.range("The bound string, buffer, or bigint is too big") }
        return integer
    }

    /// Calls `body` with a JavaScript string's UTF-8 bytes (no NUL after them).
    func withUTF8<T>(_ value: JSValueRef, _ body: (UnsafePointer<CChar>, Int) throws -> T) rethrows -> T {
        let string = JSValueToStringCopy(context, value, nil)!
        defer { JSStringRelease(string) }
        let capacity = JSStringGetMaximumUTF8CStringSize(string)
        return try withUnsafeTemporaryAllocation(of: CChar.self, capacity: capacity) { buffer in
            let written = JSStringGetUTF8CString(string, buffer.baseAddress, capacity)
            return try body(buffer.baseAddress!, max(0, written - 1))
        }
    }

    // MARK: Errors

    /// A JavaScript error for a Swift one: a port's as it says, any other with its description.
    func error(from error: Error, in function: String) -> JSValueRef {
        if let error = error as? PortError { return make(error) }
        if let error = error as? ScriptError { return make(PortError(message: error.message)) }
        return make(PortError(message: "\(function): \(error)"))
    }

    func make(_ error: PortError) -> JSValueRef {
        var message: JSValueRef? = value(error.message)
        let constructor: JSObjectRef? = switch error.kind {
        case .error: nil
        case .typeError: typeErrorConstructor
        case .rangeError: rangeErrorConstructor
        }
        let made: JSObjectRef? = withUnsafePointer(to: &message) { argument in
            if let constructor { return JSObjectCallAsConstructor(context, constructor, 1, argument, nil) }
            return JSObjectMakeError(context, 1, argument, nil)
        }
        guard let made else { return message ?? undefined }
        for (name, property) in error.properties {
            switch property {
            case .text(let text): set(made, name, value(text))
            case .number(let number): set(made, name, value(number))
            }
        }
        return made
    }
}
