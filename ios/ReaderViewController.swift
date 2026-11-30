import UIKit
import WebKit

// Container app: full-screen Kindle-style reader. No Safari address bar.
// The existing PWA renderer is reused in a dedicated WKWebView; its storage is
// independent from Safari and persists across app launches.
// Inbound Safari deep links are retained across cold launches until WebKit is ready.
enum ReaderIncomingLink {
    static var packet: [String: Any]?
    static func accept(_ url: URL?) {
        guard let url, url.scheme == "truyenreaderauto", url.host == "import",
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

final class ViewController: UIViewController, WKNavigationDelegate, WKUIDelegate, WKScriptMessageHandler {
    private let groupID = "group.com.hiepqtv.truyenreader.auto"
    private let chapterURL = URL(string: "https://hiepqtv.github.io/truyen-reader/")!
    private var lastForegroundRefresh = Date.distantPast
    private var reader: WKWebView!
    private var lastImported = ""
    private var ready = false
    private var chapterBrowser: WKWebView!
    private var sourcePanel: UIView!
    private var sourceLabel: UILabel!
    private var pendingSourceURL: URL?
    private var lastCaptured = ""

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
        setupAutoChapterBrowser()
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


    private func setupAutoChapterBrowser() {
        let controller = WKUserContentController()
        controller.add(self, name: "autoChapter")
        controller.addUserScript(WKUserScript(source: Self.captureScript, injectionTime: .atDocumentEnd, forMainFrameOnly: true))
        let config = WKWebViewConfiguration()
        config.websiteDataStore = .default()
        config.userContentController = controller
        let panel = UIView()
        panel.backgroundColor = .black
        panel.translatesAutoresizingMaskIntoConstraints = false
        panel.isHidden = true
        sourcePanel = panel
        view.addSubview(panel)
        NSLayoutConstraint.activate([
            panel.topAnchor.constraint(equalTo: view.topAnchor),
            panel.bottomAnchor.constraint(equalTo: view.bottomAnchor),
            panel.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            panel.trailingAnchor.constraint(equalTo: view.trailingAnchor)
        ])
        let web = WKWebView(frame: .zero, configuration: config)
        web.navigationDelegate = self
        web.uiDelegate = self
        web.translatesAutoresizingMaskIntoConstraints = false
        chapterBrowser = web
        panel.addSubview(web)
        let toolbar = UIView()
        toolbar.translatesAutoresizingMaskIntoConstraints = false
        toolbar.backgroundColor = UIColor.black.withAlphaComponent(0.9)
        panel.addSubview(toolbar)
        let title = UILabel()
        title.textColor = .white
        title.text = "Chờ trang dịch tải xong..."
        title.font = .systemFont(ofSize: 13)
        title.translatesAutoresizingMaskIntoConstraints = false
        title.textAlignment = .center
        sourceLabel = title
        toolbar.addSubview(title)
        let close = UIButton(type: .system)
        close.setTitle("Đóng", for: .normal)
        close.translatesAutoresizingMaskIntoConstraints = false
        close.addTarget(self, action: #selector(closeSource), for: .touchUpInside)
        toolbar.addSubview(close)
        NSLayoutConstraint.activate([
            toolbar.leadingAnchor.constraint(equalTo: panel.leadingAnchor),
            toolbar.trailingAnchor.constraint(equalTo: panel.trailingAnchor),
            toolbar.topAnchor.constraint(equalTo: panel.safeAreaLayoutGuide.topAnchor),
            toolbar.heightAnchor.constraint(equalToConstant: 46),
            title.leadingAnchor.constraint(equalTo: toolbar.leadingAnchor, constant: 12),
            title.trailingAnchor.constraint(equalTo: close.leadingAnchor, constant: -4),
            title.centerYAnchor.constraint(equalTo: toolbar.centerYAnchor),
            close.trailingAnchor.constraint(equalTo: toolbar.trailingAnchor, constant: -12),
            close.centerYAnchor.constraint(equalTo: toolbar.centerYAnchor),
            close.widthAnchor.constraint(equalToConstant: 54),
            web.topAnchor.constraint(equalTo: toolbar.bottomAnchor),
            web.bottomAnchor.constraint(equalTo: panel.bottomAnchor),
            web.leadingAnchor.constraint(equalTo: panel.leadingAnchor),
            web.trailingAnchor.constraint(equalTo: panel.trailingAnchor)
        ])
    }
    @objc private func closeSource() {
        pendingSourceURL = nil
        chapterBrowser.stopLoading()
        sourcePanel.isHidden = true
    }
    private func openSource(_ url: URL) {
        guard url.scheme == "https",
              ["webtruyendich.com","www.webtruyendich.com"].contains(url.host ?? ""),
              url.path.hasPrefix("/truyen/") else { return }
        pendingSourceURL = url
        lastCaptured = ""
        sourceLabel.text = "Đang tải chương và chờ bản dịch..."
        sourcePanel.isHidden = false
        chapterBrowser.load(URLRequest(url: url))
    }
    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        guard message.name == "autoChapter",
              message.webView === chapterBrowser,
              let packet = message.body as? [String:Any],
              let urlText = packet["url"] as? String,
              let url = URL(string: urlText),
              let body = packet["body"] as? String,
              body.count >= 450, body.count <= 200_000,
              pendingSourceURL != nil,
              chapterBrowser.url == url,
              ["webtruyendich.com","www.webtruyendich.com"].contains(url.host ?? ""),
              ["webtruyendich.com","www.webtruyendich.com"].contains(message.frameInfo.securityOrigin.host) else { return }
        let fingerprint = urlText + "|" + String(body.count) + "|" + String(body.suffix(80))
        if lastCaptured == fingerprint { return }
        lastCaptured = fingerprint
        ReaderIncomingLink.packet = packet
        sourcePanel.isHidden = true
        pendingSourceURL = nil
        importPending()
    }
    private static let captureScript = #"""
    (() => {
      if (window.__trAutoCapture) return;
      window.__trAutoCapture = true;
      if (!/^\/truyen\//.test(location.pathname)) return;
      let last = '', stable = 0, sent = '';
      const allowed = /^https:\/\/(?:www\.)?webtruyendich\.com\/truyen\//i;
      function neighbor(re) {
        for (const a of document.querySelectorAll('a[href]')) {
          if (!re.test(a.textContent || '') && !re.test(a.rel || '')) continue;
          try {
            const u = new URL(a.href, location.href);
            if (allowed.test(u.href) && u.href !== location.href) return u.href;
          } catch {}
        }
        return null;
      }
      function check() {
        const heading = (document.querySelector('h1')?.innerText || document.title || '').trim();
        if (!/chương\s*\d+/i.test(heading + location.pathname)) return;
        let body = '';
        for (const selector of ['.chapter-content','#chapter-content','[class*="chapterContent"]','.reading-content','.novel-content','.prose','article','main']) {
          for (const node of document.querySelectorAll(selector)) {
            const clone = node.cloneNode(true);
            clone.querySelectorAll('nav,header,footer,aside,script,style,button,form,.comments,[class*="advert"],[id*="advert"]').forEach(n=>n.remove());
            const paragraphs = Array.from(clone.querySelectorAll('p')).map(p=>p.textContent.trim()).filter(t=>t.length>25);
            const candidate = paragraphs.length>=3 ? paragraphs.join('\n\n') : (clone.textContent||'').trim();
            if (candidate.length > body.length && candidate.length<=200000) body = candidate;
          }
        }
        if (body.length<450) return;
        const fingerprint = location.href+'|'+body.length+'|'+body.slice(-80);
        if (fingerprint===sent) return;
        stable = fingerprint===last ? stable+1 : 0;
        last = fingerprint;
        if (stable<2) return;
        sent = fingerprint;
        window.webkit.messageHandlers.autoChapter.postMessage({
          url:location.href, title:document.title.slice(0,180),
          chapter:(heading.match(/Chương\s*\d+[^\n|–-]*/i)?.[0]||heading).slice(0,180),
          body, nextUrl:neighbor(/chương\s*(tiếp|sau)|next\s*chapter|next/i),
          prevUrl:neighbor(/chương\s*(trước|trở về)|previous\s*chapter|prev/i)
        });
      }
      const observer = new MutationObserver(()=>{clearTimeout(window.__trAutoDelay);window.__trAutoDelay=setTimeout(check,550)});
      observer.observe(document.documentElement,{childList:true,characterData:true,subtree:true});
      setInterval(check,1000);
      check();
    })();
    """#

    // The PWA uses window.open(...) for "Đọc trên website".
    // A standalone WKWebView ignores target=_blank unless its UI delegate handles it.
    func webView(_ webView: WKWebView,
                 createWebViewWith configuration: WKWebViewConfiguration,
                 for navigationAction: WKNavigationAction,
                 windowFeatures: WKWindowFeatures) -> WKWebView? {
        if let url = navigationAction.request.url, url.scheme == "https",
           ["webtruyendich.com", "www.webtruyendich.com"].contains(url.host ?? "") {
            openSource(url)
        }
        return nil
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        guard webView === reader, webView.url?.host == chapterURL.host else { return }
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
