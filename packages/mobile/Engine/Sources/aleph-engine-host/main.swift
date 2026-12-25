// aleph-engine-host <bundle> <folder> <data>: the phone's engine host on the
// Mac's command line, so the engine's bundle runs in tests with no simulator
// (docs/plans/m6-phone-peer.md, M6a step 3).
//
// It reads one call a line on standard input, `name<TAB>json` (a line with no
// tab passes `null`), and prints one answer a line on standard output: the
// engine's JSON as it answered, or, when the call threw, `error<TAB>` and a JSON
// object with the exception's name, message and stack. An answer never starts
// with an `e`, so a reader tells the two apart by the first character. What the
// engine logs goes to standard error.
import AlephEngine
import Foundation

struct Failure: Encodable {
    let name: String
    let message: String
    let stack: String
}

func write(_ text: String, to handle: FileHandle) {
    handle.write(Data(text.utf8))
}

/// An answer on one line: a line break in JSON is only ever blank space between tokens.
func oneLine(_ answer: String) -> String {
    answer.replacingOccurrences(of: "\r\n", with: " ").replacingOccurrences(of: "\n", with: " ").replacingOccurrences(of: "\r", with: " ")
}

func failureLine(_ error: Error) -> String {
    let failure = switch error {
    case let error as ScriptError: Failure(name: error.name, message: error.message, stack: error.stack)
    default: Failure(name: "EngineError", message: String(describing: error), stack: "")
    }
    let encoder = JSONEncoder()
    encoder.outputFormatting = [.sortedKeys, .withoutEscapingSlashes]
    let json = (try? encoder.encode(failure)).map { String(decoding: $0, as: UTF8.self) } ?? "{}"
    return "error\t\(json)\n"
}

let arguments = CommandLine.arguments
guard arguments.count == 4 else {
    write("usage: aleph-engine-host <bundle.js> <workspace folder> <data folder>\n", to: .standardError)
    exit(64)
}

let host: EngineHost
do {
    host = try await EngineHost.start(
        bundle: URL(fileURLWithPath: arguments[1]),
        folder: URL(fileURLWithPath: arguments[2], isDirectory: true),
        data: URL(fileURLWithPath: arguments[3], isDirectory: true)
    )
} catch {
    write("aleph-engine-host: the engine did not start: \(error)\n", to: .standardError)
    exit(1)
}

while var line = readLine(strippingNewline: true) {
    if line.hasSuffix("\r") { line.removeLast() }
    if line.isEmpty { continue }
    let (name, json) = if let tab = line.firstIndex(of: "\t") {
        (String(line[..<tab]), String(line[line.index(after: tab)...]))
    } else {
        (line, "null")
    }
    do {
        let answer = try await host.call(name, json)
        write(oneLine(answer) + "\n", to: .standardOutput)
    } catch {
        write(failureLine(error), to: .standardOutput)
    }
}
await host.close()
