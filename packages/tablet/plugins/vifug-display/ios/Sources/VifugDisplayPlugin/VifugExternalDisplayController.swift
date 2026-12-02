import Foundation
import UIKit
import WebKit
import Capacitor

/// Owns the UIWindow on the external screen and the WKWebView inside it. Main thread only.
final class VifugExternalDisplayController: NSObject, WKScriptMessageHandler, WKNavigationDelegate {
    let screen: UIScreen
    private var window: UIWindow?
    private var webView: WKWebView?
    private var currentURL: URL?
    private let onMessage: (String) -> Void
    private let scheme: String
    private let host: String

    // Defines window.__vifugNative.post before any page script runs.
    private static let bridgeScript = """
    window.__vifugNative = {
      post: function (message) {
        window.webkit.messageHandlers.vifug.postMessage(String(message));
      }
    };
    """

    // Keeps the page black and unscrollable. Runs when the document exists.
    private static let housekeepingScript = """
    (function () {
      var s = document.createElement('style');
      s.textContent = 'html,body{background:#000;overflow:hidden!important;-webkit-user-select:none;user-select:none;-webkit-touch-callout:none}';
      (document.head || document.documentElement).appendChild(s);
    })();
    """

    init(screen: UIScreen, appLocation: URL, config: InstanceConfiguration, onMessage: @escaping (String) -> Void) {
        self.screen = screen
        self.onMessage = onMessage
        self.scheme = config.localURL.scheme ?? "capacitor"
        self.host = config.localURL.host ?? "localhost"
        super.init()

        let configuration = WKWebViewConfiguration()
        configuration.allowsInlineMediaPlayback = true
        configuration.mediaTypesRequiringUserActionForPlayback = []
        configuration.allowsAirPlayForMediaPlayback = false
        configuration.suppressesIncrementalRendering = false

        if let ua = config.appendedUserAgentString, !ua.isEmpty {
            if let appName = configuration.applicationNameForUserAgent {
                configuration.applicationNameForUserAgent = "\(appName) \(ua)"
            } else {
                configuration.applicationNameForUserAgent = ua
            }
        }

        // Same file serving as Capacitor's main web view: the app bundle (SPA fallback to index.html),
        // /_capacitor_file_/<absolute path> from the device with Range support, same capacitor://localhost origin.
        let handler = WebViewAssetHandler(router: CapacitorRouter())
        handler.setAssetPath(appLocation.path)
        handler.setServerUrl(nil)
        handler.setConfiguration(config)
        configuration.setURLSchemeHandler(handler, forURLScheme: scheme)

        let userContent = WKUserContentController()
        userContent.addUserScript(WKUserScript(source: Self.bridgeScript, injectionTime: .atDocumentStart, forMainFrameOnly: false))
        userContent.addUserScript(WKUserScript(source: Self.housekeepingScript, injectionTime: .atDocumentEnd, forMainFrameOnly: true))
        // WKUserContentController retains its handlers, so go through a weak proxy to avoid a retain cycle.
        userContent.add(WeakScriptHandler(self), name: "vifug")
        configuration.userContentController = userContent

        let screenBounds = screen.bounds
        let web = WKWebView(frame: CGRect(origin: .zero, size: screenBounds.size), configuration: configuration)
        web.navigationDelegate = self
        web.isOpaque = false
        web.backgroundColor = .black
        web.scrollView.backgroundColor = .black
        web.scrollView.isScrollEnabled = false
        web.scrollView.bounces = false
        web.scrollView.contentInsetAdjustmentBehavior = .never
        web.scrollView.pinchGestureRecognizer?.isEnabled = false
        web.allowsLinkPreview = false
        web.isUserInteractionEnabled = false
        web.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        webView = web

        let viewController = VifugExternalViewController()
        viewController.view.backgroundColor = .black
        web.frame = viewController.view.bounds
        viewController.view.addSubview(web)

        let win = UIWindow(frame: screenBounds)
        win.screen = screen
        win.backgroundColor = .black
        win.rootViewController = viewController
        win.isHidden = false
        window = win
    }

    func load(_ url: URL) {
        guard let web = webView, url != currentURL else { return }
        currentURL = url
        web.load(URLRequest(url: url))
    }

    /// Calls window.__vifugBus(message) in the page, if the page has defined it yet.
    func send(_ message: String) {
        guard let web = webView else { return }
        // A JSON array wrapping the string is valid JS and escapes every character safely, with no size limit.
        guard let data = try? JSONSerialization.data(withJSONObject: [message], options: []),
              let array = String(data: data, encoding: .utf8) else { return }
        let js = "(function(m){var f=window.__vifugBus;if(typeof f==='function'){try{f(m)}catch(e){console.error(e)}}})(\(array)[0]);"
        web.evaluateJavaScript(js, completionHandler: nil)
    }

    func tearDown() {
        webView?.stopLoading()
        webView?.navigationDelegate = nil
        webView?.configuration.userContentController.removeScriptMessageHandler(forName: "vifug")
        webView?.configuration.userContentController.removeAllUserScripts()
        webView?.removeFromSuperview()
        webView = nil
        window?.isHidden = true
        window?.rootViewController = nil
        window = nil
        currentURL = nil
    }

    // MARK: WKScriptMessageHandler

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        if let text = message.body as? String {
            onMessage(text)
        }
    }

    // MARK: WKNavigationDelegate

    func webView(_ webView: WKWebView, decidePolicyFor navigationAction: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        // Stay on the app origin; device files are data for sub-resources, never a page.
        if let url = navigationAction.request.url,
           url.scheme == scheme, url.host == host,
           !url.path.hasPrefix(CapacitorBridge.fileStartIdentifier) {
            decisionHandler(.allow)
        } else if navigationAction.request.url?.absoluteString == "about:blank" {
            decisionHandler(.allow)
        } else {
            decisionHandler(.cancel)
        }
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        // The web content process was killed (memory): reload the last page.
        if let url = currentURL {
            webView.load(URLRequest(url: url))
        }
    }
}

/// Forwards script messages without letting WKUserContentController retain the real handler.
private final class WeakScriptHandler: NSObject, WKScriptMessageHandler {
    private weak var target: WKScriptMessageHandler?

    init(_ target: WKScriptMessageHandler) {
        self.target = target
        super.init()
    }

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        target?.userContentController(userContentController, didReceive: message)
    }
}

/// Black, status-bar-less, landscape-agnostic container for the external window.
private final class VifugExternalViewController: UIViewController {
    override var prefersStatusBarHidden: Bool { true }
    override var prefersHomeIndicatorAutoHidden: Bool { true }
}
