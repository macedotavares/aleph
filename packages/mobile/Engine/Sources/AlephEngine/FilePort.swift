// The file port, `__fs`: synchronous file calls on two roots, the workspace
// folder and the phone's data folder, for the engine's TypeScript port of
// `node:fs`. A path outside both is refused. A failure throws an Error carrying
// `code`, `errno`, `syscall` and `path`, as Node's do, so the engine's checks
// for `ENOENT` read the same on the phone.
//
// In the workspace folder each call goes through NSFileCoordinator, as every
// reader and writer of an iCloud folder must. A file iCloud has not brought yet
// is shown under its placeholder name `.<name>.icloud`, which
// `document/folder.ts` already reads as away: a list names it so, a stat of the
// placeholder finds a file of size 0, and the file's own name reads as missing.
// Meeting one asks iOS to download it, at most once a minute a file. Reading it
// never waits for the download, which would hold the engine's thread meanwhile
// (TN3150).
//
// The interface is declared once, in TypeScript, in
// packages/desktop/electron/main/phone-engine/ports/host-interface.ts
// (`FilePort`): a change here is made there too, and in the Node reference
// host the tests run on (packages/desktop/test-support/phone-host.ts).
import Foundation
import JavaScriptCore

final class FilePort: Port {
    static let global = "__fs"

    private enum Root { case folder, data }

    private enum Access {
        case read(NSFileCoordinator.ReadingOptions)
        case write(NSFileCoordinator.WritingOptions)
    }

    /// A file iCloud keeps, as the folder shows it: here, not yet brought, or the placeholder of one not yet brought.
    private enum Presence {
        case here
        case away
        case placeholder
    }

    private unowned let bridge: Bridge
    /// The two roots as the host was given them, for `roots()`.
    private let given: (folder: String, data: String)
    /// Each root as given and with its links resolved, so `/var/…` and `/private/var/…` both reach it.
    private let folders: [String]
    private let datas: [String]
    /// When each file kept in iCloud was last asked for, by path.
    private var asked: [String: TimeInterval] = [:]
    private let keys: (name: JSStringRef, kind: JSStringRef, size: JSStringRef, mtimeMs: JSStringRef, blocks: JSStringRef)

    init(bridge: Bridge, folder: String, data: String) {
        self.bridge = bridge
        func forms(_ path: String) -> [String] {
            let url = URL(fileURLWithPath: path)
            var all: Set<String> = [url.standardizedFileURL.path, url.resolvingSymlinksInPath().path]
            // The system's own form, links resolved, as realpath(3) gives it: Foundation drops a leading
            // /private from a path that exists and keeps it on one that doesn't, so a new file's path
            // under /private/var or /private/tmp only matches this form.
            if let real = realpath(path, nil) {
                all.insert(String(cString: real))
                free(real)
            }
            for form in Array(all) { if let twin = privateTwin(form) { all.insert(twin) } }
            return Array(all)
        }
        given = (folder, data)
        folders = forms(folder)
        datas = forms(data)
        keys = (bridge.key("name"), bridge.key("kind"), bridge.key("size"), bridge.key("mtimeMs"), bridge.key("blocks"))
    }

    func functions() -> [(String, HostBody)] {
        [
            // roots() → { folder, data }: the workspace folder and the data folder, as the host was given them.
            ("roots", { [unowned self] _ in roots() }),
            // read(path, offset?, length?) → a Uint8Array of the file's bytes, or of `length` bytes from `offset`.
            ("read", { [unowned self] a in try read(a) }),
            // readText(path) → the file's text, read as UTF-8.
            ("readText", { [unowned self] a in try readText(a) }),
            // write(path, data) → nothing; `data` is text (written as UTF-8) or bytes, and replaces what the file held.
            ("write", { [unowned self] a in try write(a, append: false) }),
            // append(path, data) → nothing; makes the file when it is missing.
            ("append", { [unowned self] a in try write(a, append: true) }),
            // truncate(path, size) → nothing.
            ("truncate", { [unowned self] a in try truncate(a) }),
            // list(path) → [{ name, kind }], kind "file", "folder", "link" or "other".
            ("list", { [unowned self] a in try list(a) }),
            // stat(path) → { kind, size, mtimeMs, blocks }, following links; null when nothing is there.
            ("stat", { [unowned self] a in try stat(a) }),
            // rename(from, to) → nothing; both in one root.
            ("rename", { [unowned self] a in try rename(a) }),
            // remove(path, recursive?) → true when something was removed, false when nothing was there.
            ("remove", { [unowned self] a in try remove(a) }),
            // makeFolder(path, recursive?) → nothing; with recursive, a folder already there is fine.
            ("makeFolder", { [unowned self] a in try makeFolder(a) }),
        ]
    }

    func close() {}

    // MARK: The calls

    private func roots() -> JSValueRef {
        let value = bridge.object()
        bridge.set(value, "folder", bridge.value(given.folder))
        bridge.set(value, "data", bridge.value(given.data))
        return value
    }

    private func read(_ a: Arguments) throws -> JSValueRef {
        let (path, root) = try place(a[0], syscall: "open")
        let range = bridge.isNullish(a[1]) ? nil : (try bridge.integer(a[1], "The offset"), try bridge.integer(a[2], "The length"))
        switch presence(path, root) {
        case .away: throw posix(ENOENT, "open", path)
        case .placeholder: return bridge.value(bytes: UnsafeRawBufferPointer(start: nil, count: 0))
        case .here:
            let (start, count) = try coordinated(root, path, .read([])) { try readBytes($0, range: range) }
            return bridge.value(adopting: start, count: count)
        }
    }

    private func readText(_ a: Arguments) throws -> JSValueRef {
        let (path, root) = try place(a[0], syscall: "open")
        switch presence(path, root) {
        case .away: throw posix(ENOENT, "open", path)
        case .placeholder: return bridge.value("")
        case .here:
            let (start, count) = try coordinated(root, path, .read([])) { try readBytes($0, range: nil) }
            defer { start.deallocate() }
            return bridge.value(utf8: UnsafeRawBufferPointer(start: start, count: count))
        }
    }

    private func write(_ a: Arguments, append: Bool) throws -> JSValueRef? {
        let (path, root) = try place(a[0], syscall: "open")
        let bytes = try data(a[1])
        let flags = O_WRONLY | O_CREAT | O_CLOEXEC | (append ? O_APPEND : O_TRUNC)
        try coordinated(root, path, .write(append ? [] : .forReplacing)) { path in
            let file = Darwin.open(path, flags, 0o644)
            guard file >= 0 else { throw posix(errno, "open", path) }
            defer { Darwin.close(file) }
            try bytes.withUnsafeBytes { buffer in
                var done = 0
                while done < buffer.count {
                    let wrote = Darwin.write(file, buffer.baseAddress! + done, buffer.count - done)
                    if wrote < 0 {
                        if errno == EINTR { continue }
                        throw posix(errno, "write", path)
                    }
                    done += wrote
                }
            }
        }
        return nil
    }

    private func truncate(_ a: Arguments) throws -> JSValueRef? {
        let (path, root) = try place(a[0], syscall: "open")
        let size = try bridge.integer(a[1], "The size")
        try coordinated(root, path, .write([])) { path in
            if Darwin.truncate(path, off_t(size)) != 0 { throw posix(errno, "open", path) }
        }
        return nil
    }

    private func list(_ a: Arguments) throws -> JSValueRef {
        let (path, root) = try place(a[0], syscall: "scandir")
        let entries = try coordinated(root, path, .read(.immediatelyAvailableMetadataOnly)) { try listEntries($0) }
        let list = bridge.array()
        for (index, entry) in entries.enumerated() {
            var name = entry.name
            if root == .folder {
                if let held = heldName(name) {
                    ask((path as NSString).appendingPathComponent(held))
                } else if entry.kind == "file", away((path as NSString).appendingPathComponent(name)) {
                    ask((path as NSString).appendingPathComponent(name))
                    name = ".\(name).icloud"
                }
            }
            let item = bridge.object()
            bridge.set(item, key: keys.name, bridge.value(name))
            bridge.set(item, key: keys.kind, bridge.value(entry.kind))
            bridge.append(list, at: index, item)
        }
        return list
    }

    private func stat(_ a: Arguments) throws -> JSValueRef {
        let (path, root) = try place(a[0], syscall: "stat")
        switch presence(path, root) {
        case .away: return bridge.null
        case .placeholder: return statValue(kind: "file", size: 0, mtimeMs: 0, blocks: 0)
        case .here:
            let found = try coordinated(root, path, .read(.immediatelyAvailableMetadataOnly)) { path -> Darwin.stat? in
                var info = Darwin.stat()
                if statFile(path, &info) == 0 { return info }
                if errno == ENOENT { return nil }
                throw posix(errno, "stat", path)
            }
            guard let info = found else { return bridge.null }
            let mtime = Double(info.st_mtimespec.tv_sec) * 1000 + Double(info.st_mtimespec.tv_nsec) / 1_000_000
            return statValue(kind: kind(info.st_mode), size: Double(info.st_size), mtimeMs: mtime, blocks: Double(info.st_blocks))
        }
    }

    private func rename(_ a: Arguments) throws -> JSValueRef? {
        let (from, fromRoot) = try place(a[0], syscall: "rename")
        let (to, toRoot) = try place(a[1], syscall: "rename")
        guard fromRoot == toRoot else { throw posix(EXDEV, "rename", from, to) }
        func move(_ from: String, _ to: String) throws {
            if Darwin.rename(from, to) != 0 { throw posix(errno, "rename", from, to) }
        }
        guard fromRoot == .folder else {
            try move(from, to)
            return nil
        }
        let coordinator = NSFileCoordinator(filePresenter: nil)
        var coordination: NSError?
        var failure: Error?
        coordinator.coordinate(
            writingItemAt: URL(fileURLWithPath: from), options: .forMoving,
            writingItemAt: URL(fileURLWithPath: to), options: .forReplacing, error: &coordination
        ) { source, target in
            coordinator.item(at: source, willMoveTo: target)
            do {
                try move(source.path, target.path)
                coordinator.item(at: source, didMoveTo: target)
            } catch {
                failure = error
            }
        }
        if let coordination { throw coordinationError(coordination, "rename", from) }
        if let failure { throw failure }
        return nil
    }

    private func remove(_ a: Arguments) throws -> JSValueRef {
        let (path, root) = try place(a[0], syscall: "rm")
        let recursive = bridge.flag(a[1])
        // A file about to go is not asked for.
        if presence(path, root, asking: false) == .placeholder { return bridge.value(false) }
        let removed = try coordinated(root, path, .write(.forDeleting)) { path -> Bool in
            var info = Darwin.stat()
            if lstat(path, &info) != 0 {
                if errno == ENOENT { return false }
                throw posix(errno, "lstat", path)
            }
            if info.st_mode & S_IFMT == S_IFDIR {
                guard recursive else { throw posix(EISDIR, "rm", path) }
                do {
                    try FileManager.default.removeItem(atPath: path)
                } catch {
                    throw posix(posixCode(error), "rm", path)
                }
            } else if unlink(path) != 0 {
                throw posix(errno, "unlink", path)
            }
            return true
        }
        return bridge.value(removed)
    }

    private func makeFolder(_ a: Arguments) throws -> JSValueRef? {
        let (path, root) = try place(a[0], syscall: "mkdir")
        let recursive = bridge.flag(a[1])
        try coordinated(root, path, .write([])) { path in
            guard recursive else {
                if mkdir(path, 0o755) != 0 { throw posix(errno, "mkdir", path) }
                return
            }
            // The folders missing, from the deepest up, then made from the top down.
            var missing: [String] = []
            var at = path
            while true {
                var info = Darwin.stat()
                if statFile(at, &info) == 0 {
                    guard info.st_mode & S_IFMT == S_IFDIR else { throw posix(EEXIST, "mkdir", at) }
                    break
                }
                guard errno == ENOENT else { throw posix(errno, "mkdir", at) }
                missing.append(at)
                let parent = (at as NSString).deletingLastPathComponent
                if parent == at { break }
                at = parent
            }
            for folder in missing.reversed() where mkdir(folder, 0o755) != 0 && errno != EEXIST {
                throw posix(errno, "mkdir", folder)
            }
        }
        return nil
    }

    // MARK: Roots and iCloud

    /// The path asked for, lexically standardized, and the root it lies in; any other path is refused.
    private func place(_ value: JSValueRef?, syscall: String) throws -> (String, Root) {
        let asked = try bridge.string(value, "The path")
        guard asked.hasPrefix("/") else { throw posix(EINVAL, syscall, asked, detail: "the path is not absolute") }
        let path = URL(fileURLWithPath: asked).standardizedFileURL.path
        func inside(_ roots: [String]) -> Bool { roots.contains { path == $0 || path.hasPrefix($0 == "/" ? $0 : $0 + "/") } }
        if inside(folders) { return (path, .folder) }
        if inside(datas) { return (path, .data) }
        throw posix(EACCES, syscall, asked, detail: "outside the workspace folder and the data folder")
    }

    /// Whether `path` in the workspace folder is a file iCloud has not brought, or the placeholder of one;
    /// either is asked for, unless `asking` is false.
    private func presence(_ path: String, _ root: Root, asking: Bool = true) -> Presence {
        guard root == .folder else { return .here }
        if let held = heldName((path as NSString).lastPathComponent) {
            // A placeholder on disk (as iOS long wrote them) is a file like any other.
            if access(path, F_OK) == 0 { return .here }
            let real = ((path as NSString).deletingLastPathComponent as NSString).appendingPathComponent(held)
            guard away(real) else { return .here }
            if asking { ask(real) }
            return .placeholder
        }
        guard away(path) else { return .here }
        if asking { ask(path) }
        return .away
    }

    /// The name a `.<name>.icloud` placeholder stands for, or nil.
    private func heldName(_ name: String) -> String? {
        guard name.hasPrefix("."), name.hasSuffix(".icloud"), name.count > ".x.icloud".count - 1 else { return nil }
        return String(name.dropFirst().dropLast(".icloud".count))
    }

    /// Whether iCloud keeps the file at `path` and has not brought its bytes.
    private func away(_ path: String) -> Bool {
        let keys: Set<URLResourceKey> = [.isUbiquitousItemKey, .ubiquitousItemDownloadingStatusKey]
        guard let values = try? URL(fileURLWithPath: path).resourceValues(forKeys: keys), values.isUbiquitousItem == true else { return false }
        return values.ubiquitousItemDownloadingStatus == .notDownloaded
    }

    /// Asks iOS to bring the file, at most once a minute.
    private func ask(_ path: String) {
        let now = Date().timeIntervalSinceReferenceDate
        if let at = asked[path], now - at < 60 { return }
        if asked.count > 1000 { asked = asked.filter { now - $0.value < 60 } }
        asked[path] = now
        // A refusal is not the engine's to handle: the file stays away and is asked for again a minute on.
        try? FileManager.default.startDownloadingUbiquitousItem(at: URL(fileURLWithPath: path))
    }

    /// Runs `body` on the path, inside a coordinated read or write when it lies in the workspace folder.
    private func coordinated<T>(_ root: Root, _ path: String, _ access: Access, _ body: (String) throws -> T) throws -> T {
        guard root == .folder else { return try body(path) }
        let coordinator = NSFileCoordinator(filePresenter: nil)
        let url = URL(fileURLWithPath: path)
        var coordination: NSError?
        var outcome: Result<T, Error>?
        switch access {
        case .read(let options):
            coordinator.coordinate(readingItemAt: url, options: options, error: &coordination) { url in outcome = Result { try body(url.path) } }
        case .write(let options):
            coordinator.coordinate(writingItemAt: url, options: options, error: &coordination) { url in outcome = Result { try body(url.path) } }
        }
        if let coordination { throw coordinationError(coordination, "open", path) }
        guard let outcome else { throw posix(EIO, "open", path, detail: "the file coordinator ran nothing") }
        return try outcome.get()
    }

    // MARK: Files

    /// The bytes of the file at `path`, or of `range` (offset, length) in it, in memory the caller owns.
    private func readBytes(_ path: String, range: (Int, Int)?) throws -> (UnsafeMutableRawPointer, Int) {
        let file = Darwin.open(path, O_RDONLY | O_CLOEXEC)
        guard file >= 0 else { throw posix(errno, "open", path) }
        defer { Darwin.close(file) }
        var info = Darwin.stat()
        guard fstat(file, &info) == 0 else { throw posix(errno, "fstat", path) }
        if info.st_mode & S_IFMT == S_IFDIR { throw posix(EISDIR, "read", path) }
        let size = Int(info.st_size)
        let offset = min(max(range?.0 ?? 0, 0), size)
        let wanted = range.map { min(max($0.1, 0), size - offset) } ?? size - offset
        let start = UnsafeMutableRawPointer.allocate(byteCount: max(wanted, 1), alignment: 16)
        var done = 0
        while done < wanted {
            let got = pread(file, start + done, wanted - done, off_t(offset + done))
            if got < 0 {
                if errno == EINTR { continue }
                let code = errno
                start.deallocate()
                throw posix(code, "read", path)
            }
            if got == 0 { break }
            done += got
        }
        return (start, done)
    }

    private func listEntries(_ path: String) throws -> [(name: String, kind: String)] {
        guard let folder = opendir(path) else { throw posix(errno, "scandir", path) }
        defer { closedir(folder) }
        var entries: [(name: String, kind: String)] = []
        while let entry = readdir(folder) {
            let name = withUnsafeBytes(of: entry.pointee.d_name) { raw in
                String(decoding: raw.prefix(Int(entry.pointee.d_namlen)), as: UTF8.self)
            }
            if name == "." || name == ".." { continue }
            let kind: String
            switch Int32(entry.pointee.d_type) {
            case DT_REG: kind = "file"
            case DT_DIR: kind = "folder"
            case DT_LNK: kind = "link"
            case DT_UNKNOWN:
                var info = Darwin.stat()
                kind = lstat((path as NSString).appendingPathComponent(name), &info) == 0 ? self.kind(info.st_mode) : "other"
            default: kind = "other"
            }
            entries.append((name, kind))
        }
        return entries
    }

    private func kind(_ mode: mode_t) -> String {
        switch mode & S_IFMT {
        case S_IFREG: "file"
        case S_IFDIR: "folder"
        case S_IFLNK: "link"
        default: "other"
        }
    }

    private func statValue(kind: String, size: Double, mtimeMs: Double, blocks: Double) -> JSValueRef {
        let value = bridge.object()
        bridge.set(value, key: keys.kind, bridge.value(kind))
        bridge.set(value, key: keys.size, bridge.value(size))
        bridge.set(value, key: keys.mtimeMs, bridge.value(mtimeMs))
        bridge.set(value, key: keys.blocks, bridge.value(blocks))
        return value
    }

    /// What JavaScript gave to write: text as UTF-8, or the bytes of a Uint8Array or an ArrayBuffer.
    private func data(_ value: JSValueRef?) throws -> [UInt8] {
        guard let value else { throw PortError.type("The data to write is text or bytes") }
        if JSValueIsString(bridge.context, value) {
            return bridge.withUTF8(value) { start, count in Array(UnsafeRawBufferPointer(start: start, count: count)) }
        }
        guard let bytes = bridge.bytes(value) else { throw PortError.type("The data to write is text or bytes") }
        return Array(bytes)
    }

    // MARK: Errors

    /// A file error as Node words it: `ENOENT: no such file or directory, open '/a/b'`.
    private func posix(_ code: Int32, _ syscall: String, _ path: String, _ destination: String? = nil, detail: String? = nil) -> PortError {
        let name = errnoNames[code] ?? "UNKNOWN"
        let reason = detail ?? String(cString: strerror(code)).lowercased()
        var message = "\(name): \(reason), \(syscall) '\(path)'"
        var properties: [(String, PortError.Property)] = [
            ("errno", .number(Double(-code))), ("code", .text(name)), ("syscall", .text(syscall)), ("path", .text(path)),
        ]
        if let destination {
            message += " -> '\(destination)'"
            properties.append(("dest", .text(destination)))
        }
        return PortError(message: message, properties: properties)
    }

    private func coordinationError(_ error: NSError, _ syscall: String, _ path: String) -> PortError {
        posix(posixCode(error), syscall, path, detail: error.localizedDescription)
    }

    /// The POSIX code under a Foundation error, EIO when it has none.
    private func posixCode(_ error: Error) -> Int32 {
        let error = error as NSError
        if error.domain == NSPOSIXErrorDomain { return Int32(error.code) }
        if let underlying = error.userInfo[NSUnderlyingErrorKey] as? NSError { return posixCode(underlying) }
        if error.domain == NSCocoaErrorDomain {
            switch error.code {
            case NSFileNoSuchFileError, NSFileReadNoSuchFileError: return ENOENT
            case NSFileWriteNoPermissionError, NSFileReadNoPermissionError: return EACCES
            case NSFileWriteFileExistsError: return EEXIST
            case NSFileWriteOutOfSpaceError: return ENOSPC
            default: break
            }
        }
        return EIO
    }
}

/// The other name of a path under the folders Apple's systems keep in /private: `/var/…` for
/// `/private/var/…` and back, the same for `/tmp` and `/etc`; nil for any other path.
private func privateTwin(_ path: String) -> String? {
    if path.hasPrefix("/private/") {
        let rest = String(path.dropFirst("/private".count))
        return ["/var/", "/tmp/", "/etc/"].contains { rest.hasPrefix($0) } ? rest : nil
    }
    return ["/var/", "/tmp/", "/etc/"].contains { path.hasPrefix($0) } ? "/private" + path : nil
}

/// `stat(2)`, which the struct of the same name hides inside the port.
private func statFile(_ path: String, _ info: inout Darwin.stat) -> Int32 {
    stat(path, &info)
}

private let errnoNames: [Int32: String] = [
    EPERM: "EPERM", ENOENT: "ENOENT", EIO: "EIO", EBADF: "EBADF", EAGAIN: "EAGAIN", ENOMEM: "ENOMEM", EACCES: "EACCES",
    EBUSY: "EBUSY", EEXIST: "EEXIST", EXDEV: "EXDEV", ENOTDIR: "ENOTDIR", EISDIR: "EISDIR", EINVAL: "EINVAL",
    ENFILE: "ENFILE", EMFILE: "EMFILE", EFBIG: "EFBIG", ENOSPC: "ENOSPC", EROFS: "EROFS", ELOOP: "ELOOP",
    ENAMETOOLONG: "ENAMETOOLONG", ENOTEMPTY: "ENOTEMPTY", EDQUOT: "EDQUOT", ETIMEDOUT: "ETIMEDOUT",
    ECANCELED: "ECANCELED", EINTR: "EINTR",
]
