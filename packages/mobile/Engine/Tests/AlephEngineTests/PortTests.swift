import Foundation
import SQLite3
import Testing
@testable import AlephEngine

// The host and its ports, through JavaScript as the engine's bundle calls them
// (docs/plans/m6-phone-peer.md, M6a step 3). Every name and text is invented.
// The suite runs its tests one at a time, so the bridge's measure is not shared
// with another test's work.

/// A workspace folder and a data folder in a temporary folder of their own, and the bundles a test runs.
private struct Sandbox {
    let root: URL
    let folder: URL
    let data: URL

    init() throws {
        root = FileManager.default.temporaryDirectory.appending(path: "aleph-engine-\(UUID().uuidString)", directoryHint: .isDirectory)
        folder = root.appending(path: "Invented workspace", directoryHint: .isDirectory)
        data = root.appending(path: "data", directoryHint: .isDirectory)
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        try FileManager.default.createDirectory(at: data, withIntermediateDirectories: true)
    }

    func remove() {
        try? FileManager.default.removeItem(at: root)
    }

    func bundle(_ source: String, named name: String = "bundle.js") throws -> URL {
        let url = root.appending(path: name)
        try source.write(to: url, atomically: true, encoding: .utf8)
        return url
    }

    func start(_ source: String = echoBundle, log: @escaping @Sendable (EngineLog) -> Void = { _ in }) async throws -> EngineHost {
        try await EngineHost.start(bundle: bundle(source), folder: folder, data: data, log: log)
    }
}

/// A bundle whose engine answers each call with the JSON it was given.
private let echoBundle = "globalThis.alephEngine = { call(name, json) { return json } }"

/// A JavaScript string literal of `text`.
private func literal(_ text: String) -> String {
    String(decoding: try! JSONSerialization.data(withJSONObject: [text]), as: UTF8.self).dropFirst().dropLast().description
}

private func object(_ json: String) throws -> [String: Any] {
    try #require(JSONSerialization.jsonObject(with: Data(json.utf8)) as? [String: Any])
}

/// The lines a host logged, gathered from its thread.
private final class Lines: @unchecked Sendable {
    private let lock = NSLock()
    private var lines: [EngineLog] = []

    func add(_ line: EngineLog) { lock.withLock { lines.append(line) } }
    var all: [EngineLog] { lock.withLock { lines } }
}

private final class Marker {}

@Suite(.serialized) struct PortTests {
    @Test func theSystemSQLiteIsRecentEnoughForTheIndexsFullTextTable() async throws {
        let version = String(cString: sqlite3_libversion())
        print("sqlite3_libversion() = \(version)")
        let parts = version.split(separator: ".").compactMap { Int($0) }
        #expect(parts.count >= 2)
        #expect((parts[0], parts[1]) >= (3, 43))

        let sandbox = try Sandbox()
        defer { sandbox.remove() }
        let host = try await sandbox.start()
        #expect(try await host.evaluate("__sqlite.version()") == version)
        // What this SQLite was built with, beside what better-sqlite3's is.
        let options = try await host.evaluate("""
            const db = __sqlite.open(':memory:')
            JSON.stringify(__sqlite.all(__sqlite.prepare(db, 'PRAGMA compile_options'), [], 1))
            """)
        print("compile_options = \(options)")
        await host.close()
    }

    @Test func aDatabaseOpensInTheDataFolderAndRunsStatements() async throws {
        let sandbox = try Sandbox()
        defer { sandbox.remove() }
        let host = try await sandbox.start()
        let path = sandbox.data.appending(path: "index.db").path
        let answer = try object(await host.evaluate("""
            const db = __sqlite.open(\(literal(path)), false, false)
            __sqlite.exec(db, 'CREATE TABLE people (id INTEGER PRIMARY KEY, name TEXT NOT NULL, score REAL)')
            const insert = __sqlite.prepare(db, 'INSERT INTO people (name, score) VALUES (?, ?)')
            const first = __sqlite.run(insert, ['Alma Reyes', 1.5])
            const second = __sqlite.run(insert, ['Bruno Lind', null])
            // A run that changes no row counts none, as better-sqlite3's does, though SQLite still holds the insert's count.
            const unchanged = [__sqlite.run(__sqlite.prepare(db, 'SELECT 1'), []), __sqlite.run(__sqlite.prepare(db, 'CREATE TABLE later (x)'), [])]
            const byName = __sqlite.prepare(db, 'SELECT id, name, score FROM people WHERE name = @name')
            const names = __sqlite.prepare(db, 'SELECT name FROM people ORDER BY id')
            __sqlite.exec(db, 'BEGIN')
            const open = __sqlite.inTransaction(db)
            __sqlite.run(insert, ['Cleo Hart', 3])
            __sqlite.exec(db, 'ROLLBACK')
            __sqlite.bind(names, [])
            const stepped = []
            while (__sqlite.step(names)) stepped.push(__sqlite.row(names, 0))
            const answer = {
              first, second, unchanged,
              bruno: __sqlite.get(byName, { name: 'Bruno Lind' }, 0),
              nobody: __sqlite.get(byName, { name: 'Nobody Here' }, 0) === undefined,
              plucked: __sqlite.all(names, [], 1),
              raw: __sqlite.all(byName, { name: 'Alma Reyes' }, 2),
              stepped,
              open, closed: __sqlite.inTransaction(db),
              columns: __sqlite.columns(byName),
              parameters: __sqlite.parameters(byName),
              readonly: [__sqlite.readonly(byName), __sqlite.readonly(insert)],
              changes: __sqlite.changes(db),
              // better-sqlite3's defaults, which Apple's SQLite does not share.
              defaults: ['foreign_keys', 'recursive_triggers'].map((p) => __sqlite.get(__sqlite.prepare(db, 'PRAGMA ' + p), [], 1)),
            }
            __sqlite.finalize(insert)
            __sqlite.close(db)
            JSON.stringify(answer)
            """))
        #expect(answer["first"] as? [String: Int] == ["changes": 1, "lastInsertRowid": 1])
        #expect(answer["second"] as? [String: Int] == ["changes": 1, "lastInsertRowid": 2])
        #expect(answer["unchanged"] as? [[String: Int]] == [["changes": 0, "lastInsertRowid": 2], ["changes": 0, "lastInsertRowid": 2]])
        let bruno = try #require(answer["bruno"] as? [String: Any])
        #expect(bruno["id"] as? Int == 2)
        #expect(bruno["name"] as? String == "Bruno Lind")
        #expect(bruno["score"] is NSNull)
        #expect(answer["nobody"] as? Bool == true)
        #expect(answer["plucked"] as? [String] == ["Alma Reyes", "Bruno Lind"])
        #expect((answer["raw"] as? [[Any]])?.first?.count == 3)
        #expect(answer["stepped"] as? [[String: String]] == [["name": "Alma Reyes"], ["name": "Bruno Lind"]])
        #expect(answer["open"] as? Bool == true)
        #expect(answer["closed"] as? Bool == false)
        #expect(answer["columns"] as? [String] == ["id", "name", "score"])
        #expect(answer["parameters"] as? [String] == ["@name"])
        #expect(answer["readonly"] as? [Bool] == [true, false])
        #expect(answer["defaults"] as? [Int] == [1, 0])

        // The file is a database on disk that SQLite itself reads: the rolled-back row is not in it.
        var database: OpaquePointer?
        #expect(sqlite3_open_v2(path, &database, SQLITE_OPEN_READONLY, nil) == SQLITE_OK)
        defer { sqlite3_close(database) }
        var count: OpaquePointer?
        sqlite3_prepare_v2(database, "SELECT count(*) FROM people", -1, &count, nil)
        defer { sqlite3_finalize(count) }
        #expect(sqlite3_step(count) == SQLITE_ROW)
        #expect(sqlite3_column_int(count, 0) == 2)
        await host.close()
    }

    @Test func aJavaScriptSQLFunctionRunsInsideATriggerWhileTheStatementRuns() async throws {
        let sandbox = try Sandbox()
        defer { sandbox.remove() }
        let host = try await sandbox.start()
        let answer = try object(await host.evaluate("""
            const db = __sqlite.open(':memory:')
            let calls = 0
            __sqlite.exec(db, `
              CREATE TABLE notes (id INTEGER PRIMARY KEY, text TEXT NOT NULL);
              CREATE TABLE loud (note INTEGER NOT NULL, text TEXT NOT NULL, seen INTEGER NOT NULL);`)
            const count = __sqlite.prepare(db, 'SELECT count(*) FROM notes')
            __sqlite.function(db, 'shout', (text) => { calls++; return String(text).toUpperCase() + '!' }, 1, true)
            // A function that runs a statement of its own on the same database, called while the trigger's runs.
            __sqlite.function(db, 'notes_so_far', () => __sqlite.get(count, [], 1), 0, false)
            __sqlite.exec(db, `CREATE TRIGGER notes_loud AFTER INSERT ON notes BEGIN
              INSERT INTO loud (note, text, seen) VALUES (NEW.id, shout(NEW.text), notes_so_far()); END;`)
            const insert = __sqlite.prepare(db, 'INSERT INTO notes (text) VALUES (?)')
            __sqlite.run(insert, ['quiet words'])
            __sqlite.run(insert, ['a second line'])
            JSON.stringify({ calls, loud: __sqlite.all(__sqlite.prepare(db, 'SELECT note, text, seen FROM loud ORDER BY note'), [], 2) })
            """))
        #expect(answer["calls"] as? Int == 2)
        let loud = try #require(answer["loud"] as? [[Any]])
        #expect(loud.count == 2)
        #expect(loud.first?[0] as? Int == 1)
        #expect(loud.first?[1] as? String == "QUIET WORDS!")
        #expect(loud.first?[2] as? Int == 1)
        #expect(loud.last?[1] as? String == "A SECOND LINE!")
        #expect(loud.last?[2] as? Int == 2)
        await host.close()
    }

    @Test func integersPast2To53CrossAsTextAndBlobsAsBytes() async throws {
        let sandbox = try Sandbox()
        defer { sandbox.remove() }
        let host = try await sandbox.start()
        let answer = try object(await host.evaluate("""
            const db = __sqlite.open(':memory:')
            __sqlite.exec(db, 'CREATE TABLE v (k INTEGER PRIMARY KEY, n INTEGER, b BLOB)')
            const put = __sqlite.prepare(db, 'INSERT INTO v (k, n, b) VALUES (?, ?, ?)')
            const every = new Uint8Array(256)
            for (let i = 0; i < 256; i++) every[i] = i
            // 2^53 + 1, as text, into an INTEGER column, which stores it as an integer.
            __sqlite.run(put, [1, '9007199254740993', every])
            __sqlite.run(put, [2, '-9223372036854775808', new Uint8Array([9, 8, 7, 6, 5]).subarray(1, 4)])
            __sqlite.run(put, [3, 9007199254740991, new Uint8Array(0)])
            __sqlite.run(put, [4, 42, new Uint8Array([1, 2, 3]).buffer])
            // A BigInt binds as the integer it is.
            __sqlite.run(put, [5, 9223372036854775807n, null])
            __sqlite.function(db, 'kind_of', (value) => typeof value, 1, true)
            __sqlite.function(db, 'same_bytes', (bytes) => bytes, 1, true)
            const rows = __sqlite.all(__sqlite.prepare(db, 'SELECT k, n, typeof(n) AS t, b, typeof(b) AS bt, kind_of(n) AS seen FROM v ORDER BY k'), [], 0)
            JSON.stringify({
              rows: rows.map((r) => ({ n: r.n, t: r.t, bt: r.bt, seen: r.seen, b: r.b === null ? null : Array.from(r.b), isBytes: r.b instanceof Uint8Array })),
              // The text read binds again as the same integer, and SQL's arithmetic on it is exact.
              again: __sqlite.get(__sqlite.prepare(db, 'SELECT k FROM v WHERE n = ?'), [rows[0].n], 1),
              exact: __sqlite.get(__sqlite.prepare(db, 'SELECT n - 9007199254740992 FROM v WHERE k = 1'), [], 1),
              echoed: __sqlite.get(__sqlite.prepare(db, 'SELECT length(same_bytes(b)) FROM v WHERE k = 1'), [], 1),
              rowid: __sqlite.run(__sqlite.prepare(db, 'INSERT INTO v (k) VALUES (9007199254740995)'), []).lastInsertRowid,
            })
            """))
        let rows = try #require(answer["rows"] as? [[String: Any]])
        #expect(rows.count == 5)
        #expect(rows[0]["n"] as? String == "9007199254740993")
        #expect(rows[0]["t"] as? String == "integer")
        #expect(rows[0]["seen"] as? String == "string")
        #expect(rows[0]["b"] as? [Int] == Array(0...255))
        #expect(rows[0]["isBytes"] as? Bool == true)
        #expect(rows[1]["n"] as? String == "-9223372036854775808")
        #expect(rows[1]["b"] as? [Int] == [8, 7, 6])
        #expect(rows[2]["n"] as? Int == 9_007_199_254_740_991)
        #expect(rows[2]["seen"] as? String == "number")
        #expect(rows[2]["b"] as? [Int] == [])
        #expect(rows[2]["bt"] as? String == "blob")
        #expect(rows[3]["b"] as? [Int] == [1, 2, 3])
        #expect(rows[4]["n"] as? String == "9223372036854775807")
        #expect(rows[4]["bt"] as? String == "null")
        #expect(answer["again"] as? Int == 1)
        #expect(answer["exact"] as? Int == 1)
        #expect(answer["echoed"] as? Int == 256)
        #expect(answer["rowid"] as? String == "9007199254740995")
        await host.close()
    }

    /// The collector finds values on the stack and can't see into Swift's heap, so a row or an argument made in Swift
    /// sits in a local, or goes into its array or object at once. An SQL function that makes garbage on every row runs
    /// collections in the middle of the statement; holding the rows in a Swift array fails this test.
    @Test func rowsAndArgumentsSurviveCollectionsInTheMiddleOfAStatement() async throws {
        let sandbox = try Sandbox()
        defer { sandbox.remove() }
        let host = try await sandbox.start()
        let answer = try object(await host.evaluate("""
            const db = __sqlite.open(':memory:')
            __sqlite.exec(db, 'CREATE TABLE r (id INTEGER PRIMARY KEY, a TEXT NOT NULL, b TEXT NOT NULL, c INTEGER NOT NULL)')
            __sqlite.function(db, 'joined', (a, b, c) => {
              const garbage = []
              for (let i = 0; i < 20; i++) garbage.push({ i, text: 'filler '.repeat(8) + i })
              return a + '|' + b + '|' + c
            }, 3, true)
            const put = __sqlite.prepare(db, 'INSERT INTO r (a, b, c) VALUES (?, ?, ?)')
            __sqlite.exec(db, 'BEGIN')
            for (let i = 0; i < 50000; i++) __sqlite.run(put, ['first ' + i, 'second ' + i, i])
            __sqlite.exec(db, 'COMMIT')
            const rows = __sqlite.all(__sqlite.prepare(db, 'SELECT id, a, b, c, joined(a, b, c) AS j FROM r ORDER BY id'), [], 0)
            let wrong = 0
            rows.forEach((r, i) => {
              if (r.id !== i + 1 || r.a !== 'first ' + i || r.b !== 'second ' + i || r.c !== i || r.j !== `first ${i}|second ${i}|${i}`) wrong++
            })
            JSON.stringify({ count: rows.length, wrong })
            """))
        #expect(answer["count"] as? Int == 50000)
        #expect(answer["wrong"] as? Int == 0)
        await host.close()
    }

    @Test func failuresThrowInJavaScriptAsBetterSQLite3sDo() async throws {
        let sandbox = try Sandbox()
        defer { sandbox.remove() }
        let host = try await sandbox.start()
        let answer = try object(await host.evaluate("""
            const db = __sqlite.open(':memory:')
            __sqlite.exec(db, 'CREATE TABLE t (id TEXT PRIMARY KEY)')
            const put = __sqlite.prepare(db, 'INSERT INTO t (id) VALUES (?)')
            __sqlite.run(put, ['first'])
            const caught = (f) => { try { f(); return null } catch (e) { return e } }
            const unique = caught(() => __sqlite.run(put, ['first']))
            const thrown = new Error('the function failed on purpose')
            __sqlite.function(db, 'fails', () => { throw thrown }, 0, false)
            __sqlite.exec(db, "CREATE TRIGGER t_fails AFTER INSERT ON t WHEN NEW.id = 'second' BEGIN SELECT fails(); END;")
            const inTrigger = caught(() => __sqlite.run(put, ['second']))
            const fromExec = caught(() => __sqlite.exec(db, 'SELECT fails()'))
            const boolean = caught(() => __sqlite.run(put, [true]))
            const few = caught(() => __sqlite.run(put, []))
            const many = caught(() => __sqlite.run(put, ['a', 'b']))
            const two = caught(() => __sqlite.prepare(db, 'SELECT 1; SELECT 2'))
            const comment = caught(() => __sqlite.finalize(__sqlite.prepare(db, 'SELECT 1; -- a comment')))
            const typo = caught(() => __sqlite.prepare(db, 'SELEKT 1'))
            const done = __sqlite.prepare(db, 'SELECT 1')
            __sqlite.finalize(done)
            const finalized = caught(() => __sqlite.get(done, [], 1))
            JSON.stringify({
              unique: [unique.name, unique.code, unique.message],
              sameValue: inTrigger === thrown && fromExec === thrown,
              boolean: [boolean.name, boolean.message],
              few: [few.name, few.message],
              many: [many.name, many.message],
              two: [two.name, two.message],
              comment,
              typo: [typo.code, typo.message],
              finalized: finalized.name,
              rows: __sqlite.all(__sqlite.prepare(db, 'SELECT id FROM t'), [], 1),
            })
            """))
        #expect(answer["unique"] as? [String] == ["SqliteError", "SQLITE_CONSTRAINT_PRIMARYKEY", "UNIQUE constraint failed: t.id"])
        #expect(answer["sameValue"] as? Bool == true)
        #expect(answer["boolean"] as? [String] == ["TypeError", "SQLite3 can only bind numbers, strings, bigints, buffers, and null"])
        #expect(answer["few"] as? [String] == ["RangeError", "Too few parameter values were provided"])
        #expect(answer["many"] as? [String] == ["RangeError", "Too many parameter values were provided"])
        #expect(answer["two"] as? [String] == ["RangeError", "The supplied SQL string contains more than one statement"])
        #expect(answer["comment"] is NSNull)
        #expect(answer["typo"] as? [String] == ["SQLITE_ERROR", "near \"SELEKT\": syntax error"])
        #expect(answer["finalized"] as? String == "TypeError")
        // The row whose trigger threw was rolled back with its statement.
        #expect(answer["rows"] as? [String] == ["first"])
        await host.close()
    }

    @Test func aJavaScriptExceptionBecomesASwiftErrorWithItsMessageAndStack() async throws {
        let sandbox = try Sandbox()
        defer { sandbox.remove() }
        let host = try await sandbox.start("""
            function explode(name) { throw new TypeError('the call ' + name + ' went wrong') }
            globalThis.alephEngine = {
              call(name, json) {
                if (name === 'explode') explode(name)
                if (name === 'object') return { answered: true }
                if (name === 'later') return Promise.resolve('{}')
                return json
              },
            }
            """)
        do {
            _ = try await host.call("explode", "{}")
            Issue.record("the call did not throw")
        } catch let error as ScriptError {
            #expect(error.name == "TypeError")
            #expect(error.message == "the call explode went wrong")
            #expect(error.stack.contains("explode@"))
            #expect(error.stack.contains("bundle.js:1:"))
            #expect(error.line == 1)
        }
        // The engine answers again after.
        #expect(try await host.call("echo", #"{"a":1}"#) == #"{"a":1}"#)
        #expect(try await host.call("object", "null") == #"{"answered":true}"#)
        await #expect(throws: EngineError.self) { try await host.call("later", "null") }
        await host.close()
        await #expect(throws: EngineError.self) { try await host.call("echo", "null") }

        // A bundle that does not parse, or sets no engine, does not start.
        await #expect(throws: ScriptError.self) { try await sandbox.start("globalThis.alephEngine = {") }
        await #expect(throws: EngineError.self) { try await sandbox.start("globalThis.somethingElse = 1") }
    }

    @Test func theFilePortReadsAndWritesInEachRootAndRefusesEveryOtherPath() async throws {
        let sandbox = try Sandbox()
        defer { sandbox.remove() }
        let month = sandbox.folder.appending(path: ".aleph/devices/phone-1/log/2026-12", directoryHint: .isDirectory)
        try FileManager.default.createDirectory(at: month, withIntermediateDirectories: true)
        try "* An invented heading\n".write(to: sandbox.folder.appending(path: "home.org"), atomically: true, encoding: .utf8)
        try Data([1, 2, 3, 4, 5]).write(to: month.appending(path: "08.loro"))
        // A placeholder on disk, as iOS long showed a file iCloud had not brought.
        try Data().write(to: month.appending(path: ".07.loro.icloud"))
        try "Text in the data folder ✓".write(to: sandbox.data.appending(path: "notes.txt"), atomically: true, encoding: .utf8)

        let host = try await sandbox.start()
        let answer = try object(await host.evaluate("""
            const F = \(literal(sandbox.folder.path)), D = \(literal(sandbox.data.path))
            const roots = __fs.roots()
            const M = F + '/.aleph/devices/phone-1/log/2026-12'
            const caught = (f) => { try { f(); return null } catch (e) { return e } }
            const out = {}
            out.home = __fs.readText(F + '/home.org')
            out.dataText = __fs.readText(D + '/notes.txt')
            out.log = Array.from(__fs.read(M + '/08.loro'))
            out.logPart = Array.from(__fs.read(M + '/08.loro', 1, 3))
            out.logPastEnd = Array.from(__fs.read(M + '/08.loro', 4, 10))
            out.month = __fs.list(M).map((e) => e.name + ':' + e.kind).sort()
            out.top = __fs.list(F).map((e) => e.name + ':' + e.kind).sort()
            const st = __fs.stat(F + '/home.org')
            out.stat = [st.kind, String(st.size), String(st.mtimeMs > 1e12), String(st.blocks > 0)]
            out.folderKind = __fs.stat(F + '/.aleph').kind
            out.missing = __fs.stat(F + '/nothing.org')
            __fs.makeFolder(D + '/workspace/deep/er', true)
            __fs.makeFolder(D + '/workspace/deep/er', true)
            __fs.write(D + '/workspace/deep/er/a.json', '{"made":"here"}')
            __fs.append(D + '/workspace/deep/er/a.json', '\\n')
            out.written = __fs.readText(D + '/workspace/deep/er/a.json')
            __fs.write(F + '/.aleph/devices/phone-1/device.json.writing', new Uint8Array([123, 125]))
            __fs.rename(F + '/.aleph/devices/phone-1/device.json.writing', F + '/.aleph/devices/phone-1/device.json')
            __fs.append(M + '/08.loro', new Uint8Array([6, 7]))
            __fs.truncate(M + '/08.loro', 6)
            out.appended = Array.from(__fs.read(M + '/08.loro'))
            out.removed = [__fs.remove(D + '/workspace/deep/er/a.json', false), __fs.remove(D + '/workspace/deep/er/a.json', false), __fs.remove(D + '/workspace', true)]
            const missing = caught(() => __fs.readText(F + '/nothing.org'))
            out.enoent = [missing.code, missing.syscall, missing.path, String(missing.errno), missing.message]
            out.outside = caught(() => __fs.readText('/etc/hosts')).code
            out.escape = caught(() => __fs.readText(F + '/../escape.txt')).code
            out.exists = caught(() => __fs.makeFolder(F + '/.aleph', false)).code
            out.isFolder = caught(() => __fs.remove(F + '/.aleph', false)).code
            out.crossRoots = caught(() => __fs.rename(F + '/home.org', D + '/home.org')).code
            out.notADirectory = caught(() => __fs.list(F + '/home.org')).code
            out.roots = [roots.folder, roots.data, String(roots !== __fs.roots())]
            // A new file by the data folder's other name (/private/var/… for /var/…): Foundation keeps the
            // /private of a path that doesn't exist yet, and the port still finds its root.
            const twin = D.startsWith('/private/') ? D.slice('/private'.length) : '/private' + D
            __fs.write(twin + '/by-its-other-name.txt', 'here')
            out.twin = __fs.readText(D + '/by-its-other-name.txt')
            JSON.stringify(out)
            """))
        #expect(answer["home"] as? String == "* An invented heading\n")
        #expect(answer["dataText"] as? String == "Text in the data folder ✓")
        #expect(answer["log"] as? [Int] == [1, 2, 3, 4, 5])
        #expect(answer["logPart"] as? [Int] == [2, 3, 4])
        #expect(answer["logPastEnd"] as? [Int] == [5])
        #expect(answer["month"] as? [String] == [".07.loro.icloud:file", "08.loro:file"])
        #expect(answer["top"] as? [String] == [".aleph:folder", "home.org:file"])
        #expect(answer["stat"] as? [String] == ["file", "22", "true", "true"])
        #expect(answer["folderKind"] as? String == "folder")
        #expect(answer["missing"] is NSNull)
        #expect(answer["written"] as? String == "{\"made\":\"here\"}\n")
        #expect(answer["appended"] as? [Int] == [1, 2, 3, 4, 5, 6])
        #expect(answer["removed"] as? [Bool] == [true, false, true])
        let missingPath = sandbox.folder.appending(path: "nothing.org").path
        #expect(answer["enoent"] as? [String] == ["ENOENT", "open", missingPath, "-2", "ENOENT: no such file or directory, open '\(missingPath)'"])
        #expect(answer["outside"] as? String == "EACCES")
        #expect(answer["escape"] as? String == "EACCES")
        #expect(answer["exists"] as? String == "EEXIST")
        #expect(answer["isFolder"] as? String == "EISDIR")
        #expect(answer["crossRoots"] as? String == "EXDEV")
        #expect(answer["notADirectory"] as? String == "ENOTDIR")
        #expect(answer["roots"] as? [String] == [sandbox.folder.standardizedFileURL.path, sandbox.data.standardizedFileURL.path, "true"])
        #expect(answer["twin"] as? String == "here")

        // What JavaScript wrote is on disk, and what it removed is gone.
        let device = sandbox.folder.appending(path: ".aleph/devices/phone-1/device.json")
        #expect(try String(contentsOf: device, encoding: .utf8) == "{}")
        #expect(!FileManager.default.fileExists(atPath: device.path + ".writing"))
        #expect(!FileManager.default.fileExists(atPath: sandbox.data.appending(path: "workspace").path))
        await host.close()
    }

    @Test func theHostPortGivesTheClockRandomBytesAndTheLog() async throws {
        let sandbox = try Sandbox()
        defer { sandbox.remove() }
        let lines = Lines()
        let host = try await sandbox.start(log: { lines.add($0) })
        let answer = try object(await host.evaluate("""
            const before = __host.monotonic()
            let sum = 0
            for (let i = 0; i < 10000; i++) sum += i
            const after = __host.monotonic()
            const one = __host.random(16), two = __host.random(16)
            __host.log('a line from the engine', 'warn')
            __host.log('another line')
            JSON.stringify({
              now: __host.now(),
              forward: after >= before,
              sizes: [one.length, two.length, __host.random(0).length],
              differ: one.some((v, i) => v !== two[i]),
              isBytes: one instanceof Uint8Array,
              tooMany: (() => { try { __host.random(65537); return null } catch (e) { return e.name } })(),
            })
            """))
        let now = try #require(answer["now"] as? Double)
        #expect(abs(now - Date().timeIntervalSince1970 * 1000) < 5000)
        #expect(answer["forward"] as? Bool == true)
        #expect(answer["sizes"] as? [Int] == [16, 16, 0])
        #expect(answer["differ"] as? Bool == true)
        #expect(answer["isBytes"] as? Bool == true)
        #expect(answer["tooMany"] as? String == "RangeError")
        await host.close()
        #expect(lines.all.map(\.text) == ["a line from the engine", "another line"])
        #expect(lines.all.map(\.level) == [.warn, .log])
    }

    /// SHA-1 and SHA-256 against FIPS 180's vectors (the empty message, "abc", and the 448-bit one), on a
    /// Uint8Array, a view into a larger buffer and an ArrayBuffer, with the errors the interface names.
    @Test func theHostPortDigestsBytesWithSHA1AndSHA256() async throws {
        let sandbox = try Sandbox()
        defer { sandbox.remove() }
        let host = try await sandbox.start()
        let answer = try object(await host.evaluate("""
            const bytes = (text) => new Uint8Array(Array.from(text, (c) => c.charCodeAt(0)))
            const hex = (b) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('')
            const long = 'abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq'
            const framed = bytes('xx' + long + 'yy').subarray(2, 2 + long.length)
            const caught = (f) => { try { f(); return null } catch (e) { return e.name + ': ' + e.message } }
            const out = {}
            for (const algorithm of ['sha1', 'sha256']) {
              out[algorithm] = [
                hex(__host.digest(algorithm, new Uint8Array(0))),
                hex(__host.digest(algorithm, bytes('abc'))),
                hex(__host.digest(algorithm, bytes(long))),
                hex(__host.digest(algorithm, framed)),
                hex(__host.digest(algorithm, bytes('abc').buffer)),
              ]
            }
            out.isBytes = __host.digest('sha1', bytes('abc')) instanceof Uint8Array
            out.md5 = caught(() => __host.digest('md5', bytes('abc')))
            out.text = caught(() => __host.digest('sha1', 'abc'))
            JSON.stringify(out)
            """))
        #expect(answer["sha1"] as? [String] == [
            "da39a3ee5e6b4b0d3255bfef95601890afd80709",
            "a9993e364706816aba3e25717850c26c9cd0d89d",
            "84983e441c3bd26ebaae4aa1f95129e5e54670f1",
            "84983e441c3bd26ebaae4aa1f95129e5e54670f1",
            "a9993e364706816aba3e25717850c26c9cd0d89d",
        ])
        #expect(answer["sha256"] as? [String] == [
            "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
            "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
            "248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1",
            "248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1",
            "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
        ])
        #expect(answer["isBytes"] as? Bool == true)
        #expect(answer["md5"] as? String == "RangeError: digest's algorithm must be sha1 or sha256")
        #expect(answer["text"] as? String == "TypeError: digest's data must be bytes")
        await host.close()
    }

    /// The bridge's cost: a crossing into Swift and back, and a statement read through `get`, beside the same read
    /// made from Swift alone. The planner's host crossed through the Objective-C block bridge at about 17 µs a call.
    /// `JSC_useJIT=false` runs JavaScriptCore as an iPhone app runs it.
    @Test func aCrossingCostsAFractionOfTheBlockBridgesSeventeenMicroseconds() async throws {
        let sandbox = try Sandbox()
        defer { sandbox.remove() }
        let host = try await sandbox.start()
        let answer = try object(await host.evaluate("""
            const crossings = 200000, reads = 100000, writes = 20000
            let t = __host.monotonic()
            for (let i = 0; i < crossings; i++) __host.monotonic()
            const crossing = (__host.monotonic() - t) * 1000 / crossings
            t = __host.monotonic()
            for (let i = 0; i < crossings; i++) Date.now()
            const loop = (__host.monotonic() - t) * 1000 / crossings
            const db = __sqlite.open(':memory:')
            __sqlite.exec(db, 'CREATE TABLE k (id INTEGER PRIMARY KEY, v TEXT NOT NULL)')
            const put = __sqlite.prepare(db, 'INSERT INTO k (id, v) VALUES (?, ?)')
            __sqlite.exec(db, 'BEGIN')
            for (let i = 0; i < 1000; i++) __sqlite.run(put, [i, 'value number ' + i])
            __sqlite.exec(db, 'COMMIT')
            const get = __sqlite.prepare(db, 'SELECT v FROM k WHERE id = ?')
            t = __host.monotonic()
            for (let i = 0; i < reads; i++) __sqlite.get(get, [i % 1000], 1)
            const read = (__host.monotonic() - t) * 1000 / reads
            const row = __sqlite.prepare(db, 'SELECT id, v FROM k WHERE id = ?')
            t = __host.monotonic()
            for (let i = 0; i < reads; i++) __sqlite.get(row, [i % 1000], 0)
            const readObject = (__host.monotonic() - t) * 1000 / reads
            const update = __sqlite.prepare(db, 'UPDATE k SET v = ? WHERE id = ?')
            __sqlite.exec(db, 'BEGIN')
            t = __host.monotonic()
            for (let i = 0; i < writes; i++) __sqlite.run(update, ['changed ' + i, i % 1000])
            const write = (__host.monotonic() - t) * 1000 / writes
            __sqlite.exec(db, 'COMMIT')
            JSON.stringify({ crossing, loop, read, readObject, write })
            """))
        await host.close()

        // The same 100,000 reads, from Swift alone.
        var database: OpaquePointer?
        sqlite3_open(":memory:", &database)
        defer { sqlite3_close(database) }
        sqlite3_exec(database, "CREATE TABLE k (id INTEGER PRIMARY KEY, v TEXT NOT NULL)", nil, nil, nil)
        for i in 0..<1000 { sqlite3_exec(database, "INSERT INTO k VALUES (\(i), 'value number \(i)')", nil, nil, nil) }
        var get: OpaquePointer?
        sqlite3_prepare_v2(database, "SELECT v FROM k WHERE id = ?", -1, &get, nil)
        defer { sqlite3_finalize(get) }
        let start = DispatchTime.now().uptimeNanoseconds
        var bytes = 0
        for i in 0..<100_000 {
            sqlite3_bind_double(get, 1, Double(i % 1000))
            if sqlite3_step(get) == SQLITE_ROW { bytes += Int(sqlite3_column_bytes(get, 0)) }
            sqlite3_reset(get)
        }
        let native = Double(DispatchTime.now().uptimeNanoseconds - start) / 1000 / 100_000
        #expect(bytes > 0)

        let crossing = try #require(answer["crossing"] as? Double)
        let read = try #require(answer["read"] as? Double)
        print(String(
            format: "JSC_useJIT=%@: a crossing %.2f µs (a loop turn calling Date.now() %.2f µs); get, plucked %.2f µs, as an object %.2f µs; run, an update %.2f µs; the same read from Swift alone %.2f µs",
            ProcessInfo.processInfo.environment["JSC_useJIT"] ?? "unset", crossing, answer["loop"] as? Double ?? -1, read,
            answer["readObject"] as? Double ?? -1, answer["write"] as? Double ?? -1, native
        ))
        #expect(crossing < 17)
    }

    @Test func theCommandLineHostAnswersOneLineForEachLineOnStandardInput() throws {
        let sandbox = try Sandbox()
        defer { sandbox.remove() }
        let bundle = try sandbox.bundle("""
            function explode() { throw new Error('this call fails') }
            globalThis.alephEngine = {
              call(name, json) {
                if (name === 'explode') explode()
                if (name === 'state') return JSON.stringify({ version: 1, phase: 'no-base', blocks: 0, heardAt: null, more: false })
                return JSON.stringify({ name, ask: JSON.parse(json) })
              },
            }
            __host.log('the bundle ran')
            """)
        let process = Process()
        process.executableURL = try hostBinary()
        process.arguments = [bundle.path, sandbox.folder.path, sandbox.data.path]
        let input = Pipe(), output = Pipe(), errors = Pipe()
        process.standardInput = input
        process.standardOutput = output
        process.standardError = errors
        try process.run()
        input.fileHandleForWriting.write(Data("state\t{}\nexplode\t{}\n\nbare\nquoted\t{\"text\":\"a line\\nbreak\"}\n".utf8))
        try input.fileHandleForWriting.close()
        let answers = String(decoding: output.fileHandleForReading.readDataToEndOfFile(), as: UTF8.self)
        let logged = String(decoding: errors.fileHandleForReading.readDataToEndOfFile(), as: UTF8.self)
        process.waitUntilExit()

        let lines = answers.split(separator: "\n", omittingEmptySubsequences: false).map(String.init)
        #expect(lines.count == 5)
        #expect(lines[0] == #"{"version":1,"phase":"no-base","blocks":0,"heardAt":null,"more":false}"#)
        #expect(lines[1].hasPrefix("error\t"))
        let failure = try object(String(lines[1].dropFirst("error\t".count)))
        #expect(failure["message"] as? String == "this call fails")
        #expect((failure["stack"] as? String)?.contains("explode@") == true)
        #expect(lines[2] == #"{"name":"bare","ask":null}"#)
        #expect(lines[3] == #"{"name":"quoted","ask":{"text":"a line\nbreak"}}"#)
        #expect(lines[4] == "")
        #expect(logged == "the bundle ran\n")
        #expect(process.terminationStatus == 0)
    }

    /// The command-line host `swift test` built beside this test bundle, or the one `ALEPH_ENGINE_HOST` names.
    private func hostBinary() throws -> URL {
        if let named = ProcessInfo.processInfo.environment["ALEPH_ENGINE_HOST"] { return URL(fileURLWithPath: named) }
        let built = Bundle(for: Marker.self).bundleURL.deletingLastPathComponent().appending(path: "aleph-engine-host")
        try #require(FileManager.default.isExecutableFile(atPath: built.path), "aleph-engine-host is not at \(built.path)")
        return built
    }
}
