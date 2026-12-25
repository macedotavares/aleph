// swift-tools-version: 6.2
// The Swift side of the engine the phone runs (M6, docs/plans/m6-phone-peer.md):
// the host that runs the engine's JavaScript in JavaScriptCore with its ports,
// and `aleph-engine-host`, the same host on the Mac's command line, so the
// engine's bundle runs in tests with no simulator.
import PackageDescription

let package = Package(
    name: "AlephEngine",
    platforms: [.iOS(.v26), .macOS(.v14)],
    products: [
        .library(name: "AlephEngine", targets: ["AlephEngine"]),
        .executable(name: "aleph-engine-host", targets: ["aleph-engine-host"]),
    ],
    dependencies: [
        // Exactly the version of the desktop's loro-crdt, which scripts/quality/loro-versions.test.ts holds.
        .package(url: "https://github.com/loro-dev/loro-swift.git", exact: "1.17.1"),
    ],
    // Each folder's README.md is the repository's, and no part of a target.
    targets: [
        .target(name: "AlephEngine", dependencies: [.product(name: "Loro", package: "loro-swift")], exclude: ["README.md"]),
        .executableTarget(name: "aleph-engine-host", dependencies: ["AlephEngine"], exclude: ["README.md"]),
        // The tests run the command-line host too, so it is built before them.
        .testTarget(name: "AlephEngineTests", dependencies: ["AlephEngine", "aleph-engine-host"], exclude: ["README.md"]),
    ]
)
