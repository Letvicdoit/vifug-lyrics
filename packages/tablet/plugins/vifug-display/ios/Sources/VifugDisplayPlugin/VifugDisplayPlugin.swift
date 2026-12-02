import Foundation
import UIKit
import WebKit
import Capacitor

/// Shows a web view on an external screen (HDMI / USB-C / AirPlay mirroring turned into a second display).
///
/// Approach: the classic `UIScreen.screens` + `UIScreen.didConnectNotification` API, with a `UIWindow`
/// whose `screen` is the external screen. The alternative on iOS 13+ is a UIScene with the role
/// `UIWindowSceneSessionRoleExternalDisplayNonInteractive`, but the system only creates such a scene for
/// apps that declare it in Info.plist's UIApplicationSceneManifest; this app's manifest is a plain
/// single-scene SwiftUI one and we want to leave Info.plist and the SwiftUI/AppDelegate scene wiring alone.
/// Without a declared external scene role the system keeps mirroring the main screen until an app
/// puts a window on the external UIScreen, which is exactly what this plugin does on `show`.
///
/// IMPORTANT for plugin discovery: the Capacitor CLI regex-scans each Swift file and takes the FIRST
/// objc-with-parenthesised-name attribute it finds as a plugin class. Keep helper classes in other files,
/// and never write that attribute form in comments or helper files.
@objc(VifugDisplayPlugin)
public class VifugDisplayPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "VifugDisplayPlugin"
    public let jsName = "VifugDisplay"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "getDisplays", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "show", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "hide", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "send", returnType: CAPPluginReturnPromise)
    ]

    // All of this is touched on the main thread only.
    private var controller: VifugExternalDisplayController?
    // Set by show(), cleared by hide(). While set, a reconnecting screen is re-shown automatically.
    private var desiredRoute: String?
    private var lastEmitted: String?
    private var observers: [NSObjectProtocol] = []

    override public func load() {
        let center = NotificationCenter.default
        let names: [Notification.Name] = [
            UIScreen.didConnectNotification,
            UIScreen.didDisconnectNotification,
            UIScreen.modeDidChangeNotification
        ]
        for name in names {
            let token = center.addObserver(forName: name, object: nil, queue: .main) { [weak self] note in
                self?.screensChanged(note)
            }
            observers.append(token)
        }
        lastEmitted = Self.describe(Self.externalScreen()).description
    }

    deinit {
        observers.forEach { NotificationCenter.default.removeObserver($0) }
        let c = controller
        DispatchQueue.main.async { c?.tearDown() }
    }

    // MARK: - JS methods

    @objc func getDisplays(_ call: CAPPluginCall) {
        onMain {
            call.resolve(Self.describe(Self.externalScreen()).payload)
        }
    }

    @objc func show(_ call: CAPPluginCall) {
        let route = call.getString("route") ?? ""
        onMain { [weak self] in
            guard let self = self else { return }
            self.desiredRoute = route
            call.resolve(["shown": self.ensureShown()])
        }
    }

    @objc func hide(_ call: CAPPluginCall) {
        onMain { [weak self] in
            self?.desiredRoute = nil
            self?.tearDownController()
            call.resolve()
        }
    }

    @objc func send(_ call: CAPPluginCall) {
        guard let message = call.getString("message") else {
            call.reject("message is required")
            return
        }
        onMain { [weak self] in
            self?.controller?.send(message)
            call.resolve()
        }
    }

    // MARK: - Screens

    private func onMain(_ block: @escaping () -> Void) {
        if Thread.isMainThread {
            block()
        } else {
            DispatchQueue.main.async(execute: block)
        }
    }

    /// UIScreen.screens[0] is always the device's own screen; anything after it is external or mirrored.
    private static func externalScreen() -> UIScreen? {
        return UIScreen.screens.dropFirst().first
    }

    private struct Info: Equatable {
        let external: Bool
        let width: Int
        let height: Int

        var description: String { "\(external)/\(width)x\(height)" }
        var payload: [String: Any] { ["external": external, "width": width, "height": height] }
    }

    private static func describe(_ screen: UIScreen?) -> Info {
        guard let screen = screen else {
            return Info(external: false, width: 0, height: 0)
        }
        let size = screen.nativeBounds.size
        return Info(external: true, width: Int(size.width), height: Int(size.height))
    }

    private func screensChanged(_ note: Notification) {
        if note.name == UIScreen.didDisconnectNotification,
           let gone = note.object as? UIScreen,
           controller?.screen === gone {
            tearDownController()
        }
        if desiredRoute != nil {
            _ = ensureShown()
        }
        let info = Self.describe(Self.externalScreen())
        if info.description != lastEmitted {
            lastEmitted = info.description
            notifyListeners("displayChanged", data: info.payload)
        }
    }

    private func buildURL(route: String) -> URL? {
        guard let base = bridge?.config.localURL else { return nil }
        var hash = route.trimmingCharacters(in: .whitespacesAndNewlines)
        if !hash.isEmpty && !hash.hasPrefix("#") {
            hash = "#" + hash
        }
        var text = base.absoluteString
        while text.hasSuffix("/") { text.removeLast() }
        return URL(string: text + "/index.html" + hash)
    }

    /// Creates or updates the external window for desiredRoute. Returns whether it is on screen.
    private func ensureShown() -> Bool {
        guard let route = desiredRoute else { return false }
        guard let screen = Self.externalScreen() else {
            tearDownController()
            return false
        }
        guard let config = bridge?.config, let url = buildURL(route: route) else { return false }

        if let existing = controller, existing.screen === screen {
            existing.load(url)
            return true
        }

        tearDownController()
        let created = VifugExternalDisplayController(
            screen: screen,
            appLocation: config.appLocation,
            config: config,
            onMessage: { [weak self] message in
                self?.notifyListeners("message", data: ["message": message])
            }
        )
        controller = created
        created.load(url)
        return true
    }

    private func tearDownController() {
        controller?.tearDown()
        controller = nil
    }
}
