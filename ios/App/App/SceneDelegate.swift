import UIKit
import WebKit
import QuartzCore
import Foundation
import Capacitor

class SceneDelegate: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options connectionOptions: UIScene.ConnectionOptions) {
        guard let windowScene = scene as? UIWindowScene else { return }

        window = UIWindow(windowScene: windowScene)
        window?.rootViewController = InkverseBridgeViewController()
        window?.makeKeyAndVisible()

        SceneDelegateProxy.shared.scene(scene, willConnectTo: session, options: connectionOptions)
    }

    func scene(_ scene: UIScene, openURLContexts URLContexts: Set<UIOpenURLContext>) {
        SceneDelegateProxy.shared.scene(scene, openURLContexts: URLContexts)
    }

    func scene(_ scene: UIScene, continue userActivity: NSUserActivity) {
        SceneDelegateProxy.shared.scene(scene, continue: userActivity)
    }
}

/// Capacitor bridge subclass that keeps the normal web UI and drawing pipeline,
/// and adds a small native observer for Apple Pencil force. WKWebView's own
/// PointerEvents do not reliably expose `pressure` on iPadOS, so the observer
/// forwards normalized UITouch.force values into `window.__inkverseNativeForce`.
final class InkverseBridgeViewController: CAPBridgeViewController {
    private var pencilForceObserver: PencilForceObserver?

    override func viewDidLoad() {
        super.viewDidLoad()
        if let webView = self.webView {
            let observer = PencilForceObserver(webView: webView)
            webView.addGestureRecognizer(observer)
            pencilForceObserver = observer
        }
    }

    override func webViewConfiguration(for instanceConfiguration: InstanceConfiguration) -> WKWebViewConfiguration {
        let configuration = super.webViewConfiguration(for: instanceConfiguration)
        let source = "window.__inkverseNativeShell = true; window.__inkverseNativeBridgeVersion = 2;"
        let script = WKUserScript(source: source, injectionTime: .atDocumentStart, forMainFrameOnly: true)
        configuration.userContentController.addUserScript(script)
        return configuration
    }
}

/// Observing gesture recognizer. It never recognizes or cancels touches; it only
/// reads the pencil's force (and its normalized value) while the WebView keeps
/// handling all pointer input as usual. `requiresExclusiveTouchType = false`
/// also keeps fingers usable while the Pencil is down.
final class PencilForceObserver: UIGestureRecognizer, UIGestureRecognizerDelegate {
    private weak var webView: WKWebView?
    private var lastForce: Double = 0
    private var lastSentAt: CFTimeInterval = 0

    init(webView: WKWebView) {
        self.webView = webView
        super.init(target: nil, action: nil)
        requiresExclusiveTouchType = false
        allowedTouchTypes = [
            NSNumber(value: UITouch.TouchType.pencil.rawValue)
        ]
        // IMPORTANT: observe Pencil touches only. Including `.direct` here
        // makes this recognizer join every finger gesture inside the WKWebView,
        // which intermittently interferes with scrolling in panel UIs (reported
        // on iPad with the RGB panel, settings and brush editor). Fingers were
        // never needed here: sendForce only reads `.pencil` touches, and
        // `requiresExclusiveTouchType = false` already keeps finger navigation
        // usable while the Pencil is down.
        delegate = self
        cancelsTouchesInView = false
        delaysTouchesBegan = false
        delaysTouchesEnded = false
    }

    required init?(coder: NSCoder) {
        fatalError("init(coder:) has not been implemented")
    }

    func gestureRecognizer(_ gestureRecognizer: UIGestureRecognizer, shouldRecognizeSimultaneouslyWith otherGestureRecognizer: UIGestureRecognizer) -> Bool {
        true
    }

    private func sendForce(_ phase: String, touches: Set<UITouch>, event: UIEvent) {
        guard let webView = webView else { return }
        guard let touch = touches.first(where: { $0.type == .pencil }) else { return }
        let now = CACurrentMediaTime()
        if phase == "moved" && now - lastSentAt < 0.008 {
            return
        }
        lastSentAt = now

        // Coalesced samples carry the most recent pen force at 240 Hz. Using
        // the latest sample avoids feeding a stale value when several Pencil
        // events are folded into one UIKit callback.
        let coalesced = event.coalescedTouches(for: touch) ?? [touch]
        let latest = coalesced.last ?? touch
        let maximum = latest.maximumPossibleForce > 0 ? latest.maximumPossibleForce : 4.1667
        let rawForce = Double(latest.force)
        if phase == "began" || phase == "moved" {
            let normalized = rawForce > 0 ? min(1.0, max(0.02, rawForce / Double(maximum))) : 0.02
            lastForce = normalized
        }
        let script = "window.__inkverseNativeForce && window.__inkverseNativeForce("
            + String(format: "%.4f", lastForce) + ", '"
            + phase + "', "
            + String(format: "%.4f", rawForce) + ", "
            + String(format: "%.4f", Double(maximum)) + ");"
        webView.evaluateJavaScript(script, completionHandler: nil)
    }

    override func touchesBegan(_ touches: Set<UITouch>, with event: UIEvent) {
        sendForce("began", touches: touches, event: event)
    }

    override func touchesMoved(_ touches: Set<UITouch>, with event: UIEvent) {
        sendForce("moved", touches: touches, event: event)
    }

    override func touchesEnded(_ touches: Set<UITouch>, with event: UIEvent) {
        sendForce("ended", touches: touches, event: event)
    }

    override func touchesCancelled(_ touches: Set<UITouch>, with event: UIEvent) {
        sendForce("ended", touches: touches, event: event)
    }
}
