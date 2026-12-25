// The SQLite port, `__sqlite`: the system's SQLite for the engine's TypeScript
// port of better-sqlite3 (decision 4: the phone's index has the Mac's schema,
// triggers and SQL functions). Built on JavaScriptCore's C interface, so a
// statement's run is one crossing. Values cross as better-sqlite3 converts
// them: a number binds as a double, text as text, a Uint8Array as a blob, null
// and undefined as NULL, a BigInt as an integer; a boolean is refused. An
// integer column reads as a number, and past 2^53 as its decimal text.
//
// A statement runs with the database's own triggers, so an SQL function made in
// JavaScript is called back while `run` is still inside SQLite. What that
// function throws is kept and thrown again, the same value, once the statement
// returns, as better-sqlite3 does.
//
// The interface is declared once, in TypeScript, in
// packages/desktop/electron/main/phone-engine/ports/host-interface.ts
// (`SqlitePort`): a change here is made there too, and in the Node reference
// host the tests run on (packages/desktop/test-support/phone-host.ts).
import Foundation
import JavaScriptCore
import SQLite3

final class SQLitePort: Port {
    static let global = "__sqlite"

    /// How a row reads: an object by column name (better-sqlite3's default), the first column alone (`pluck`), or an array (`raw`).
    enum Shape: Int { case object = 0, first = 1, array = 2 }

    final class Connection {
        let handle: OpaquePointer
        var statements: Set<Int> = []
        /// How many of its statements are running now; a function called back from one may run another.
        var running = 0

        init(handle: OpaquePointer) { self.handle = handle }
    }

    final class Statement {
        let handle: OpaquePointer
        let connection: Connection
        let id: Int
        /// Column names, as property names for rows read as objects.
        let names: [JSStringRef]
        /// Each parameter's name without its first character (`@id` is `id`), nil for a `?`.
        let parameters: [JSStringRef?]
        var running = false

        init(handle: OpaquePointer, connection: Connection, id: Int) {
            self.handle = handle
            self.connection = connection
            self.id = id
            names = (0..<sqlite3_column_count(handle)).map { JSStringCreateWithUTF8CString(sqlite3_column_name(handle, $0))! }
            parameters = sqlite3_bind_parameter_count(handle) == 0 ? [] : (1...sqlite3_bind_parameter_count(handle)).map { index in
                sqlite3_bind_parameter_name(handle, index).map { JSStringCreateWithUTF8CString($0 + 1)! }
            }
        }

        func release() {
            for name in names { JSStringRelease(name) }
            for parameter in parameters { if let parameter { JSStringRelease(parameter) } }
        }
    }

    private unowned let bridge: Bridge
    private var connections: [Int: Connection] = [:]
    private var statements: [Int: Statement] = [:]
    private var nextId = 1
    /// What JavaScript threw inside an SQL function, protected, until the statement that called it returns.
    private var pending: JSValueRef?
    private let changesKey: JSStringRef
    private let rowidKey: JSStringRef

    init(bridge: Bridge) {
        self.bridge = bridge
        changesKey = bridge.key("changes")
        rowidKey = bridge.key("lastInsertRowid")
    }

    func functions() -> [(String, HostBody)] {
        [
            // version() → the library's version, as "3.51.0".
            ("version", { [unowned self] _ in bridge.value(String(cString: sqlite3_libversion())) }),
            // open(path, readonly?, mustExist?) → a database's number. ":memory:" opens one in memory.
            ("open", { [unowned self] a in try open(a) }),
            // close(db) → nothing; finalizes the database's statements first.
            ("close", { [unowned self] a in try close(a) }),
            // exec(db, sql) → nothing; runs every statement in `sql`.
            ("exec", { [unowned self] a in try exec(a) }),
            // prepare(db, sql) → a statement's number; `sql` holds exactly one statement.
            ("prepare", { [unowned self] a in try prepare(a) }),
            // finalize(stmt) → nothing.
            ("finalize", { [unowned self] a in try finalize(a) }),
            // columns(stmt) → the names of the columns it returns, [] for a statement that returns none.
            ("columns", { [unowned self] a in try columns(a) }),
            // parameters(stmt) → each parameter's name as written ("@id", ":id", "$id", "?1"), "" for a bare "?".
            ("parameters", { [unowned self] a in try parameters(a) }),
            // readonly(stmt) → whether it changes nothing (sqlite3_stmt_readonly).
            ("readonly", { [unowned self] a in try bridge.value(sqlite3_stmt_readonly(statement(a[0]).handle) != 0) }),
            // bind(stmt, values) → nothing; resets the statement and binds an array by position or an object by name.
            ("bind", { [unowned self] a in try bind(a) }),
            // step(stmt) → true when a row is ready, false when the statement is done.
            ("step", { [unowned self] a in try step(a) }),
            // row(stmt, shape) → the current row: shape 0 an object, 1 its first value, 2 an array.
            ("row", { [unowned self] a in try row(a) }),
            // reset(stmt) → nothing.
            ("reset", { [unowned self] a in try reset(a) }),
            // run(stmt, values) → { changes, lastInsertRowid }, after binding `values` and stepping to the end;
            // changes is 0 for a statement that changed no row, as better-sqlite3 counts them.
            ("run", { [unowned self] a in try run(a) }),
            // get(stmt, values, shape) → the first row, or undefined.
            ("get", { [unowned self] a in try get(a) }),
            // all(stmt, values, shape) → every row, in an array.
            ("all", { [unowned self] a in try all(a) }),
            // changes(db) → the rows the last statement changed.
            ("changes", { [unowned self] a in try bridge.value(Double(sqlite3_changes(connection(a[0]).handle))) }),
            // lastInsertRowid(db) → the rowid of the last row inserted.
            ("lastInsertRowid", { [unowned self] a in try bridge.integer(sqlite3_last_insert_rowid(connection(a[0]).handle)) }),
            // inTransaction(db) → whether a transaction is open.
            ("inTransaction", { [unowned self] a in try bridge.value(sqlite3_get_autocommit(connection(a[0]).handle) == 0) }),
            // function(db, name, fn, argc, deterministic) → nothing; `fn` runs as the SQL function `name`.
            // argc is how many arguments it takes, -1 (or undefined) for any number.
            ("function", { [unowned self] a in try function(a) }),
        ]
    }

    func close() {
        dropPending()
        for statement in statements.values {
            sqlite3_finalize(statement.handle)
            statement.release()
        }
        statements = [:]
        // Closing a database lets go of its SQL functions, which unprotects them: the context is still here.
        for connection in connections.values { sqlite3_close_v2(connection.handle) }
        connections = [:]
    }

    // MARK: Handles

    private func connection(_ value: JSValueRef?) throws -> Connection {
        let id = try bridge.integer(value, "The database")
        guard let connection = connections[id] else { throw PortError.type("The database is not open") }
        return connection
    }

    private func statement(_ value: JSValueRef?) throws -> Statement {
        let id = try bridge.integer(value, "The statement")
        guard let statement = statements[id] else { throw PortError.type("The statement has been finalized") }
        return statement
    }

    // MARK: Databases

    private func open(_ a: Arguments) throws -> JSValueRef {
        let path = try bridge.string(a[0], "The database's path")
        let readonly = bridge.flag(a[1])
        let mustExist = bridge.flag(a[2])
        let access = readonly ? SQLITE_OPEN_READONLY : mustExist ? SQLITE_OPEN_READWRITE : SQLITE_OPEN_READWRITE | SQLITE_OPEN_CREATE
        var handle: OpaquePointer?
        // One thread uses the connection, so it takes no lock of its own.
        let code = sqlite3_open_v2(path, &handle, access | SQLITE_OPEN_NOMUTEX, nil)
        guard code == SQLITE_OK, let handle else {
            let message = handle.map { String(cString: sqlite3_errmsg($0)) } ?? String(cString: sqlite3_errstr(code))
            let extended = handle.map { sqlite3_extended_errcode($0) } ?? code
            sqlite3_close_v2(handle)
            throw sqliteError(message, code: extended)
        }
        // better-sqlite3's defaults, where they change what a statement does: extended error codes, a
        // 5-second wait on a busy database, foreign keys enforced (its SQLite is built with them on), and
        // triggers that don't fire each other (Apple's SQLite is built with them firing).
        sqlite3_extended_result_codes(handle, 1)
        sqlite3_busy_timeout(handle, 5000)
        sqlite3_exec(handle, "PRAGMA foreign_keys = ON; PRAGMA recursive_triggers = OFF", nil, nil, nil)
        let id = nextId
        nextId += 1
        connections[id] = Connection(handle: handle)
        return bridge.value(Double(id))
    }

    private func close(_ a: Arguments) throws -> JSValueRef? {
        let id = try bridge.integer(a[0], "The database")
        guard let connection = connections[id] else { return nil }
        guard connection.running == 0 else { throw PortError.type("The database connection is busy executing a query") }
        for statementId in connection.statements {
            guard let statement = statements.removeValue(forKey: statementId) else { continue }
            sqlite3_finalize(statement.handle)
            statement.release()
        }
        connections[id] = nil
        sqlite3_close_v2(connection.handle)
        return nil
    }

    private func exec(_ a: Arguments) throws -> JSValueRef? {
        let connection = try connection(a[0])
        let sql = try bridge.string(a[1], "The SQL")
        dropPending()
        connection.running += 1
        defer { connection.running -= 1 }
        var message: UnsafeMutablePointer<CChar>?
        let code = sqlite3_exec(connection.handle, sql, nil, nil, &message)
        let text = message.map { String(cString: $0) }
        sqlite3_free(message)
        if code != SQLITE_OK { throw failure(connection, text) }
        return nil
    }

    private func function(_ a: Arguments) throws -> JSValueRef? {
        let connection = try connection(a[0])
        let name = try bridge.string(a[1], "The function's name")
        let context = bridge.context
        guard let value = a[2], JSValueIsObject(context, value), let callee = JSValueToObject(context, value, nil),
              JSObjectIsFunction(context, callee)
        else { throw PortError.type("Expected a function") }
        let count = bridge.isNullish(a[3]) ? -1 : try bridge.integer(a[3], "The function's argument count")
        let flags = SQLITE_UTF8 | (bridge.flag(a[4]) ? SQLITE_DETERMINISTIC : 0)
        let function = SQLFunction(port: self, context: context, name: name, callee: callee)
        // SQLite holds the function from here and lets it go (sqliteFunctionDestroy) when the database
        // closes, when it is made again, or when this call fails.
        let code = sqlite3_create_function_v2(
            connection.handle, name, Int32(count), flags, Unmanaged.passRetained(function).toOpaque(),
            sqliteFunctionCall, nil, nil, sqliteFunctionDestroy
        )
        if code != SQLITE_OK { throw failure(connection, nil) }
        return nil
    }

    // MARK: Statements

    private func prepare(_ a: Arguments) throws -> JSValueRef {
        let connection = try connection(a[0])
        let sql = try bridge.string(a[1], "The SQL")
        var handle: OpaquePointer?
        try sql.withCString { start in
            var tail: UnsafePointer<CChar>?
            if sqlite3_prepare_v2(connection.handle, start, -1, &handle, &tail) != SQLITE_OK { throw failure(connection, nil) }
            guard handle != nil else { throw PortError.range("The supplied SQL string contains no statements") }
            if let tail, !onlyFiller(tail) {
                sqlite3_finalize(handle)
                throw PortError.range("The supplied SQL string contains more than one statement")
            }
        }
        let id = nextId
        nextId += 1
        statements[id] = Statement(handle: handle!, connection: connection, id: id)
        connection.statements.insert(id)
        return bridge.value(Double(id))
    }

    private func finalize(_ a: Arguments) throws -> JSValueRef? {
        let id = try bridge.integer(a[0], "The statement")
        guard let statement = statements[id] else { return nil }
        guard !statement.running else { throw PortError.type("This statement is busy executing a query") }
        statements[id] = nil
        statement.connection.statements.remove(id)
        sqlite3_finalize(statement.handle)
        statement.release()
        return nil
    }

    private func columns(_ a: Arguments) throws -> JSValueRef {
        let statement = try statement(a[0])
        let list = bridge.array()
        for (index, name) in statement.names.enumerated() { bridge.append(list, at: index, JSValueMakeString(bridge.context, name)) }
        return list
    }

    private func parameters(_ a: Arguments) throws -> JSValueRef {
        let statement = try statement(a[0])
        let list = bridge.array()
        for index in 0..<statement.parameters.count {
            let name = sqlite3_bind_parameter_name(statement.handle, Int32(index + 1)).map { String(cString: $0) } ?? ""
            bridge.append(list, at: index, bridge.value(name))
        }
        return list
    }

    private func bind(_ a: Arguments) throws -> JSValueRef? {
        let statement = try statement(a[0])
        try idle(statement)
        try bind(statement, a[1])
        return nil
    }

    private func step(_ a: Arguments) throws -> JSValueRef {
        let statement = try statement(a[0])
        try idle(statement)
        dropPending()
        let row = try running(statement) { try stepOnce(statement) }
        return bridge.value(row)
    }

    private func row(_ a: Arguments) throws -> JSValueRef {
        let statement = try statement(a[0])
        return try row(statement, shape(a[1], statement))
    }

    private func reset(_ a: Arguments) throws -> JSValueRef? {
        sqlite3_reset(try statement(a[0]).handle)
        return nil
    }

    private func run(_ a: Arguments) throws -> JSValueRef {
        let statement = try statement(a[0])
        try idle(statement)
        try bind(statement, a[1])
        dropPending()
        let database = statement.connection.handle
        // sqlite3_changes keeps the count of the last INSERT, UPDATE or DELETE, so a statement that is
        // none of those would read an earlier one's; the total moves only when this one changed rows.
        let before = sqlite3_total_changes64(database)
        try running(statement) {
            defer { sqlite3_reset(statement.handle) }
            while try stepOnce(statement) {}
        }
        let changed = sqlite3_total_changes64(database) == before ? 0 : sqlite3_changes64(database)
        let result = bridge.object()
        bridge.set(result, key: changesKey, bridge.value(Double(changed)))
        bridge.set(result, key: rowidKey, bridge.integer(sqlite3_last_insert_rowid(database)))
        return result
    }

    private func get(_ a: Arguments) throws -> JSValueRef {
        let statement = try statement(a[0])
        let shape = try shape(a[2], statement)
        try idle(statement)
        try bind(statement, a[1])
        dropPending()
        return try running(statement) {
            defer { sqlite3_reset(statement.handle) }
            return try stepOnce(statement) ? row(statement, shape) : bridge.undefined
        }
    }

    private func all(_ a: Arguments) throws -> JSValueRef {
        let statement = try statement(a[0])
        let shape = try shape(a[2], statement)
        try idle(statement)
        try bind(statement, a[1])
        dropPending()
        let rows = bridge.array()
        try running(statement) {
            defer { sqlite3_reset(statement.handle) }
            var count = 0
            while try stepOnce(statement) {
                bridge.append(rows, at: count, try row(statement, shape))
                count += 1
            }
        }
        return rows
    }

    /// One step: true at a row, false at the end; an error throws what JavaScript threw inside it, or SQLite's error.
    private func stepOnce(_ statement: Statement) throws -> Bool {
        switch sqlite3_step(statement.handle) {
        case SQLITE_ROW: return true
        case SQLITE_DONE: return false
        default:
            let error = failure(statement.connection, nil)
            sqlite3_reset(statement.handle)
            throw error
        }
    }

    /// Marks the statement and its database busy while `body` steps it, so a function called back meanwhile can't reuse it or close the database.
    private func running<T>(_ statement: Statement, _ body: () throws -> T) throws -> T {
        statement.running = true
        statement.connection.running += 1
        defer {
            statement.running = false
            statement.connection.running -= 1
        }
        return try body()
    }

    private func idle(_ statement: Statement) throws {
        if statement.running { throw PortError.type("This statement is busy executing a query") }
    }

    private func shape(_ value: JSValueRef?, _ statement: Statement) throws -> Shape {
        let raw = bridge.isNullish(value) ? 0 : try bridge.integer(value, "The row's shape")
        guard let shape = Shape(rawValue: raw) else { throw PortError.range("The row's shape is 0, 1 or 2") }
        if shape != .object, statement.names.isEmpty { throw PortError.type("This statement does not return data") }
        return shape
    }

    // MARK: Values

    /// Binds `values`: an array by position, an object by name (without the name's first character), nothing for none.
    private func bind(_ statement: Statement, _ values: JSValueRef?) throws {
        let handle = statement.handle
        sqlite3_reset(handle)
        sqlite3_clear_bindings(handle)
        let expected = statement.parameters.count
        let context = bridge.context
        guard let values, !bridge.isNullish(values) else {
            if expected > 0 { throw PortError.range("Too few parameter values were provided") }
            return
        }
        guard JSValueIsObject(context, values), let object = JSValueToObject(context, values, nil) else {
            throw PortError.type("The values are an array or an object")
        }
        if JSValueIsArray(context, values) {
            let count = Int(JSValueToNumber(context, bridge.get(object, "length"), nil))
            if count > expected { throw PortError.range("Too many parameter values were provided") }
            if count < expected { throw PortError.range("Too few parameter values were provided") }
            for index in 0..<count {
                try bind(handle, Int32(index + 1), JSObjectGetPropertyAtIndex(context, object, UInt32(index), nil))
            }
            return
        }
        for (index, name) in statement.parameters.enumerated() {
            guard let name else { throw PortError.range("Too few parameter values were provided") }
            guard JSObjectHasProperty(context, object, name) else {
                throw PortError.range("Missing named parameter \"\(bridge.swiftString(name))\"")
            }
            try bind(handle, Int32(index + 1), JSObjectGetProperty(context, object, name, nil))
        }
    }

    private func bind(_ handle: OpaquePointer, _ index: Int32, _ value: JSValueRef?) throws {
        let context = bridge.context
        let code: Int32
        if bridge.isNullish(value) {
            code = sqlite3_bind_null(handle, index)
        } else if let value, JSValueIsNumber(context, value) {
            code = sqlite3_bind_double(handle, index, JSValueToNumber(context, value, nil))
        } else if let value, JSValueIsString(context, value) {
            code = bridge.withUTF8(value) { start, count in sqlite3_bind_text(handle, index, start, Int32(count), transient) }
        } else if let value, let bytes = bridge.bytes(value) {
            code = bytes.isEmpty
                ? sqlite3_bind_zeroblob(handle, index, 0)
                : sqlite3_bind_blob(handle, index, bytes.baseAddress, Int32(bytes.count), transient)
        } else if let value, let integer = try bridge.bigInt(value) {
            code = sqlite3_bind_int64(handle, index, integer)
        } else {
            throw PortError.type("SQLite3 can only bind numbers, strings, bigints, buffers, and null")
        }
        if code != SQLITE_OK { throw sqliteError(String(cString: sqlite3_errstr(code)), code: code) }
    }

    private func row(_ statement: Statement, _ shape: Shape) throws -> JSValueRef {
        let handle = statement.handle
        switch shape {
        case .first:
            return column(handle, 0)
        case .array:
            let row = bridge.array()
            for index in 0..<statement.names.count { bridge.append(row, at: index, column(handle, Int32(index))) }
            return row
        case .object:
            let row = bridge.object()
            for (index, name) in statement.names.enumerated() { bridge.set(row, key: name, column(handle, Int32(index))) }
            return row
        }
    }

    private func column(_ handle: OpaquePointer, _ index: Int32) -> JSValueRef {
        switch sqlite3_column_type(handle, index) {
        case SQLITE_INTEGER: return bridge.integer(sqlite3_column_int64(handle, index))
        case SQLITE_FLOAT: return bridge.value(sqlite3_column_double(handle, index))
        case SQLITE_TEXT:
            guard let text = sqlite3_column_text(handle, index) else { return bridge.value("") }
            return bridge.value(cString: text, count: Int(sqlite3_column_bytes(handle, index)))
        case SQLITE_BLOB:
            let start = sqlite3_column_blob(handle, index)
            return bridge.value(bytes: UnsafeRawBufferPointer(start: start, count: start == nil ? 0 : Int(sqlite3_column_bytes(handle, index))))
        default: return bridge.null
        }
    }

    fileprivate func argument(_ value: OpaquePointer?) -> JSValueRef {
        switch sqlite3_value_type(value) {
        case SQLITE_INTEGER: return bridge.integer(sqlite3_value_int64(value))
        case SQLITE_FLOAT: return bridge.value(sqlite3_value_double(value))
        case SQLITE_TEXT:
            guard let text = sqlite3_value_text(value) else { return bridge.value("") }
            return bridge.value(cString: text, count: Int(sqlite3_value_bytes(value)))
        case SQLITE_BLOB:
            let start = sqlite3_value_blob(value)
            return bridge.value(bytes: UnsafeRawBufferPointer(start: start, count: start == nil ? 0 : Int(sqlite3_value_bytes(value))))
        default: return bridge.null
        }
    }

    // MARK: SQL functions

    /// Runs an SQL function made in JavaScript, called back from inside SQLite.
    fileprivate func invoke(_ function: SQLFunction, _ invocation: OpaquePointer, _ count: Int, _ values: UnsafeMutablePointer<OpaquePointer?>?) {
        // An earlier call in this statement threw: the statement fails with that, and nothing more runs.
        if pending != nil { return sqlite3_result_error(invocation, "", 0) }
        let context = bridge.context
        var exception: JSValueRef?
        // A few arguments sit in a buffer on the stack, where the collector finds them; more are protected.
        let protect = count > 16
        let result = withUnsafeTemporaryAllocation(of: JSValueRef?.self, capacity: max(count, 1)) { arguments in
            arguments.initialize(repeating: nil)
            for index in 0..<count {
                arguments[index] = argument(values?[index])
                if protect { JSValueProtect(context, arguments[index]) }
            }
            defer { if protect { for index in 0..<count { JSValueUnprotect(context, arguments[index]) } } }
            return JSObjectCallAsFunction(context, function.callee, nil, count, arguments.baseAddress, &exception)
        }
        if let exception {
            hold(exception)
            return sqlite3_result_error(invocation, "", 0)
        }
        do {
            try answer(invocation, result, function.name)
        } catch {
            hold(bridge.error(from: error, in: function.name))
            sqlite3_result_error(invocation, "", 0)
        }
    }

    private func answer(_ invocation: OpaquePointer, _ value: JSValueRef?, _ name: String) throws {
        let context = bridge.context
        if bridge.isNullish(value) {
            sqlite3_result_null(invocation)
        } else if let value, JSValueIsNumber(context, value) {
            sqlite3_result_double(invocation, JSValueToNumber(context, value, nil))
        } else if let value, JSValueIsString(context, value) {
            bridge.withUTF8(value) { start, count in sqlite3_result_text(invocation, start, Int32(count), transient) }
        } else if let value, let bytes = bridge.bytes(value) {
            if bytes.isEmpty { sqlite3_result_zeroblob(invocation, 0) } else { sqlite3_result_blob(invocation, bytes.baseAddress, Int32(bytes.count), transient) }
        } else if let value, let integer = try bridge.bigInt(value) {
            sqlite3_result_int64(invocation, integer)
        } else {
            throw PortError.type("User-defined function \(name)() returned an invalid value")
        }
    }

    // MARK: Errors

    private func hold(_ exception: JSValueRef) {
        dropPending()
        JSValueProtect(bridge.context, exception)
        pending = exception
    }

    private func dropPending() {
        guard let pending else { return }
        JSValueUnprotect(bridge.context, pending)
        self.pending = nil
    }

    /// What a failed statement throws: the value its SQL function threw, or SQLite's error with its code's name.
    private func failure(_ connection: Connection, _ message: String?) -> Error {
        if let pending {
            self.pending = nil
            return Thrown(value: pending)
        }
        return sqliteError(message ?? String(cString: sqlite3_errmsg(connection.handle)), code: sqlite3_extended_errcode(connection.handle))
    }

    private func sqliteError(_ message: String, code: Int32) -> PortError {
        PortError(message: message, properties: [("name", .text("SqliteError")), ("code", .text(sqliteCodeName(code)))])
    }
}

/// An SQL function made in JavaScript. SQLite holds it, retained, as the function's user data.
final class SQLFunction {
    unowned let port: SQLitePort
    let context: JSGlobalContextRef
    let name: String
    let callee: JSObjectRef

    init(port: SQLitePort, context: JSGlobalContextRef, name: String, callee: JSObjectRef) {
        self.port = port
        self.context = context
        self.name = name
        self.callee = callee
        JSValueProtect(context, callee)
    }

    deinit {
        JSValueUnprotect(context, callee)
    }
}

private func sqliteFunctionCall(_ invocation: OpaquePointer?, _ count: Int32, _ values: UnsafeMutablePointer<OpaquePointer?>?) {
    guard let invocation, let data = sqlite3_user_data(invocation) else { return }
    let function = Unmanaged<SQLFunction>.fromOpaque(data).takeUnretainedValue()
    function.port.invoke(function, invocation, Int(count), values)
}

private func sqliteFunctionDestroy(_ data: UnsafeMutableRawPointer?) {
    guard let data else { return }
    Unmanaged<SQLFunction>.fromOpaque(data).release()
}

/// SQLite copies what it is given before the call returns.
private var transient: sqlite3_destructor_type { unsafeBitCast(-1, to: sqlite3_destructor_type.self) }

/// Whether what follows a statement is only blanks, semicolons and comments, as better-sqlite3 allows.
private func onlyFiller(_ tail: UnsafePointer<CChar>) -> Bool {
    var at = tail
    while at.pointee != 0 {
        let c = UInt8(bitPattern: at.pointee)
        if c == UInt8(ascii: ";") || c == 0x20 || (0x09...0x0D).contains(c) {
            at += 1
        } else if c == UInt8(ascii: "-"), UInt8(bitPattern: at[1]) == UInt8(ascii: "-") {
            while at.pointee != 0, at.pointee != 0x0A { at += 1 }
        } else if c == UInt8(ascii: "/"), UInt8(bitPattern: at[1]) == UInt8(ascii: "*") {
            at += 2
            while at.pointee != 0, !(at.pointee == 0x2A && at[1] == 0x2F) { at += 1 }
            if at.pointee != 0 { at += 2 }
        } else {
            return false
        }
    }
    return true
}

/// An SQLite result code's name, as better-sqlite3 gives it in an error's `code`.
func sqliteCodeName(_ code: Int32) -> String {
    sqliteCodeNames[code] ?? sqliteCodeNames[code & 0xFF].map { "\($0)_\(code >> 8)" } ?? "UNKNOWN_SQLITE_ERROR_\(code)"
}

private let sqliteCodeNames: [Int32: String] = [
    1: "SQLITE_ERROR", 2: "SQLITE_INTERNAL", 3: "SQLITE_PERM", 4: "SQLITE_ABORT", 5: "SQLITE_BUSY", 6: "SQLITE_LOCKED",
    7: "SQLITE_NOMEM", 8: "SQLITE_READONLY", 9: "SQLITE_INTERRUPT", 10: "SQLITE_IOERR", 11: "SQLITE_CORRUPT",
    12: "SQLITE_NOTFOUND", 13: "SQLITE_FULL", 14: "SQLITE_CANTOPEN", 15: "SQLITE_PROTOCOL", 16: "SQLITE_EMPTY",
    17: "SQLITE_SCHEMA", 18: "SQLITE_TOOBIG", 19: "SQLITE_CONSTRAINT", 20: "SQLITE_MISMATCH", 21: "SQLITE_MISUSE",
    22: "SQLITE_NOLFS", 23: "SQLITE_AUTH", 24: "SQLITE_FORMAT", 25: "SQLITE_RANGE", 26: "SQLITE_NOTADB",
    27: "SQLITE_NOTICE", 28: "SQLITE_WARNING", 100: "SQLITE_ROW",
    // Apple's SQLite is built with SQLITE_OMIT_AUTORESET: a step past a statement's end fails with this.
    101: "SQLITE_DONE",
    // The extended codes the engine can meet; any other reads as its primary name and its number.
    261: "SQLITE_BUSY_RECOVERY", 517: "SQLITE_BUSY_SNAPSHOT", 262: "SQLITE_LOCKED_SHAREDCACHE",
    264: "SQLITE_READONLY_RECOVERY", 520: "SQLITE_READONLY_CANTLOCK", 776: "SQLITE_READONLY_ROLLBACK",
    1032: "SQLITE_READONLY_DBMOVED", 266: "SQLITE_IOERR_READ", 522: "SQLITE_IOERR_SHORT_READ", 778: "SQLITE_IOERR_WRITE",
    1034: "SQLITE_IOERR_FSYNC", 1546: "SQLITE_IOERR_TRUNCATE", 1802: "SQLITE_IOERR_FSTAT", 2570: "SQLITE_IOERR_DELETE",
    3082: "SQLITE_IOERR_NOMEM", 3338: "SQLITE_IOERR_ACCESS", 3850: "SQLITE_IOERR_LOCK", 4874: "SQLITE_IOERR_SHMOPEN",
    523: "SQLITE_CORRUPT_VTAB", 270: "SQLITE_CANTOPEN_NOTEMPDIR", 526: "SQLITE_CANTOPEN_ISDIR",
    782: "SQLITE_CANTOPEN_FULLPATH", 275: "SQLITE_CONSTRAINT_CHECK", 531: "SQLITE_CONSTRAINT_COMMITHOOK",
    787: "SQLITE_CONSTRAINT_FOREIGNKEY", 1043: "SQLITE_CONSTRAINT_FUNCTION", 1299: "SQLITE_CONSTRAINT_NOTNULL",
    1555: "SQLITE_CONSTRAINT_PRIMARYKEY", 1811: "SQLITE_CONSTRAINT_TRIGGER", 2067: "SQLITE_CONSTRAINT_UNIQUE",
    2323: "SQLITE_CONSTRAINT_VTAB", 2579: "SQLITE_CONSTRAINT_ROWID", 516: "SQLITE_ABORT_ROLLBACK",
]
