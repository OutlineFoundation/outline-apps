// swift-tools-version: 5.9
import PackageDescription

// DO NOT MODIFY THIS FILE - managed by Capacitor CLI commands
let package = Package(
    name: "CapApp-SPM",
    platforms: [.iOS(.v16)],
    products: [
        .library(
            name: "CapApp-SPM",
            targets: ["CapApp-SPM"])
    ],
    dependencies: [
        .package(name: "capacitor", path: "../../../../../node_modules/@capacitor/ios"),
        .package(name: "CapacitorPluginManagementHttp", path: "../../../../../client/capacitor/plugins/capacitor-plugin-management-http")
    ],
    targets: [
        .target(
            name: "CapApp-SPM",
            dependencies: [
                .product(name: "Capacitor", package: "capacitor"),
                .product(name: "CapacitorPluginManagementHttp", package: "CapacitorPluginManagementHttp")
            ]
        )
    ]
)
