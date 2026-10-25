// swift-tools-version: 5.9
// EA7's measure on Loro's native core (docs/plans/ea7-the-crdt-measured.md):
// the documents the desktop's measure builds (`pnpm crdt-measure`), loaded
// through loro-swift, on the Mac by `swift run -c release crdt-measure`, and
// on the iPhone as a test. The app's own project is untouched.

import PackageDescription

let package = Package(
    name: "CRDTMeasure",
    platforms: [.iOS(.v17), .macOS(.v14)],
    // The measure's core for `Host/`, the app that runs it on the iPhone:
    // a package's tests can't run on a device, which needs a host app.
    products: [.library(name: "CRDTMeasureCore", targets: ["CRDTMeasureCore"])],
    dependencies: [
        .package(url: "https://github.com/loro-dev/loro-swift.git", exact: "1.17.1"),
    ],
    targets: [
        .target(name: "CRDTMeasureCore", dependencies: [.product(name: "Loro", package: "loro-swift")]),
        .executableTarget(name: "crdt-measure", dependencies: ["CRDTMeasureCore"]),
        // The documents ride in the test bundle, copied into `Documents/` by
        // the desktop's measure before a run on the phone; git ignores them.
        .testTarget(name: "CRDTMeasureTests", dependencies: ["CRDTMeasureCore"], resources: [.copy("Documents")]),
    ]
)
