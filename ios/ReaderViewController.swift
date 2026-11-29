import UIKit
import WebKit

// Container app: full-screen Kindle-style reader. No Safari address bar.
// The existing PWA renderer is reused in a dedicated WKWebView; its storage is
// independent from Safari and persists across app launches.
// Inbound Safari deep links are retained across cold launches until WebKit is ready.
enum ReaderIncomingLink {
    static var packet: [String: Any]?
    static func accept(_ url: URL?) {
        guard let url, url.scheme == "truyenreader", url.host == "import",
              let components = URLComponents(url: url, resolvingAgainstBaseURL: false),
              let encoded = components.queryItems?.first(where: { $0.name == "data" })?.value else { return }
        let normalized = encoded.replacingOccurrences(of: "-", with: "+").replacingOccurrences(of: "_", with: "/")
        let padded = normalized + String(repeating: "=", count: (4 - normalized.count % 4) % 4)
        guard let bytes = Data(base64Encoded: padded), bytes.count <= 120_000,
              let object = try? JSONSerialization.jsonObject(with: bytes),
              let packet = object as? [String: Any] else { return }
        self.packet = packet
        NotificationCenter.default.post(name: Notification.Name("TRChapterLinkReceived"), object: nil)
    }
}

final class ViewController: UIViewController, WKNavigationDelegate, WKUIDelegate {
    private let groupID = "group.com.hiepqtv.truyenreader"
    private let chapterURL = URL(string: "https://hiepqtv.github.io/truyen-reader/")!
    private var lastForegroundRefresh = Date.distantPast
    private var reader: WKWebView!
    private var lastImported = ""
    private var ready = false

    override var prefersStatusBarHidden: Bool { true }
    override var prefersHomeIndicatorAutoHidden: Bool { true }

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .black
        let web = WKWebView(frame: .zero, configuration: WKWebViewConfiguration())
        reader = web
        web.navigationDelegate = self
        web.uiDelegate = self
        web.isOpaque = false
        web.backgroundColor = .black
        web.scrollView.backgroundColor = .black
        web.scrollView.contentInsetAdjustmentBehavior = .never
        web.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(web)
        NSLayoutConstraint.activate([
            web.topAnchor.constraint(equalTo: view.topAnchor),
            web.bottomAnchor.constraint(equalTo: view.bottomAnchor),
            web.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            web.trailingAnchor.constraint(equalTo: view.trailingAnchor)
        ])
        loadLatestReader()
        NotificationCenter.default.addObserver(self, selector: #selector(enteredForeground),
                                               name: UIApplication.didBecomeActiveNotification, object: nil)
        NotificationCenter.default.addObserver(self, selector: #selector(importPending),
                                               name: Notification.Name("TRChapterLinkReceived"), object: nil)
    }

    // URL cache-busting affects only the document request, never the origin or
    // WebKit website data. Books, fonts, and reading positions remain intact.
    private func loadLatestReader() {
        var components = URLComponents(url: chapterURL, resolvingAgainstBaseURL: false)!
        components.queryItems = [URLQueryItem(name: "ios_refresh", value: String(Int(Date().timeIntervalSince1970)))]
        let request = URLRequest(url: components.url!, cachePolicy: .reloadIgnoringLocalCacheData)
        ready = false
        reader.load(request)
    }

    @objc private func enteredForeground() {
        // Refresh after returning to the app rather than repeatedly reloading
        // while the user is actively reading. Import still occurs afterward.
        importPending()
    }

    // The PWA uses window.open(...) for "Đọc trên website".
    // A standalone WKWebView ignores target=_blank unless its UI delegate handles it.
    func webView(_ webView: WKWebView,
                 createWebViewWith configuration: WKWebViewConfiguration,
                 for navigationAction: WKNavigationAction,
                 windowFeatures: WKWindowFeatures) -> WKWebView? {
        if let url = navigationAction.request.url, url.scheme == "https",
           ["webtruyendich.com", "www.webtruyendich.com"].contains(url.host ?? "") {
            UIApplication.shared.open(url)
        }
        return nil
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        guard webView.url?.host == chapterURL.host else { return }
        ready = true
        importPending()
    }

    @objc private func importPending() {
        guard ready else { return }
        // Deep link is the fallback if the ESign profile does not permit App Groups.
        let packet = ReaderIncomingLink.packet ??
            UserDefaults(suiteName: groupID)?.dictionary(forKey: "pendingChapter")
        guard let packet,
              let original = packet["url"] as? String,
              let text = packet["body"] as? String,
              text.count >= 100, text.count <= 200_000,
              let source = URL(string: original),
              source.scheme == "https",
              ["webtruyendich.com", "www.webtruyendich.com"].contains(source.host ?? "") else { return }
        // Base64-encode the JSON so chapter text cannot escape JavaScript source.
        guard let data = try? JSONSerialization.data(withJSONObject: packet),
              let key = packet["chapter"] as? String else { return }
        let fingerprint = original + "|" + key + "|" + String(data.count)
        if fingerprint == lastImported { return }
        lastImported = fingerprint
        let b64 = data.base64EncodedString()
        // Reuses the PWA's existing, validated #import handler.
        let js = """
        (() => {
          try {
            const bin = atob('\(b64)');
            const bytes = Uint8Array.from(bin, c => c.charCodeAt(0));
            const packet = JSON.parse(new TextDecoder().decode(bytes));
            window.postMessage({ type:'TR_EXTENSION_CHAPTER', payload:packet }, location.origin);
            return true;
          } catch (e) { return String(e); }
        })();
        """
        reader.evaluateJavaScript(js) { [weak self] result, error in
            if error != nil || (result as? Bool) != true {
                self?.lastImported = ""
                return
            }
            // Do not clear before the page imports: the shared packet may be
            // intentionally replayed after a temporary page-load failure.
            // A later export replaces it. Keep it for offline recovery.
        }
    }

    deinit { NotificationCenter.default.removeObserver(self) }
}
