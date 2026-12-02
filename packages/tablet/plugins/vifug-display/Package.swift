// swift-tools-version: 5.9
import PackageDescription

// The Capacitor CLI rewrites the dependency below on every `cap sync` so that it points at the
// @capacitor/ios installed in the app. Keep the package and product name "VifugDisplay": the CLI
// derives them from the npm name "vifug-display".
let package = Package(
    name: "VifugDisplay",
    platforms: [.iOS(.v16)],
    products: [
        .library(
            name: "VifugDisplay",
            targets: ["VifugDisplayPlugin"])
    ],
    dependencies: [
        .package(name: "capacitor-ios", path: "../../node_modules/@capacitor/ios")
    ],
    targets: [
        .target(
            name: "VifugDisplayPlugin",
            dependencies: [
                .product(name: "Capacitor", package: "capacitor-ios")
            ],
            path: "ios/Sources/VifugDisplayPlugin")
    ]
)
