// swift-tools-version: 6.2
// The Swift side of the engine the phone runs (M6, docs/plans/m6-phone-peer.md).
import PackageDescription

let package = Package(
    name: "AlephEngine",
    platforms: [.iOS(.v26), .macOS(.v14)],
    products: [
        .library(name: "AlephEngine", targets: ["AlephEngine"]),
    ],
    dependencies: [
        // Exactly the version of the desktop's loro-crdt, which scripts/quality/loro-versions.test.ts holds.
        .package(url: "https://github.com/loro-dev/loro-swift.git", exact: "1.17.1"),
    ],
    targets: [
        .target(name: "AlephEngine", dependencies: [.product(name: "Loro", package: "loro-swift")]),
    ]
)
