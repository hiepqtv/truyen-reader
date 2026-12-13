import UIKit
import WebKit
import UniformTypeIdentifiers
import Security
import CryptoKit

// Container app: full-screen Kindle-style reader. No Safari address bar.
// The existing PWA renderer is reused in a dedicated WKWebView; its storage is
// independent from Safari and persists across app launches.
// Inbound Safari deep links are retained across cold launches until WebKit is ready.
enum ReaderIncomingLink {
    static var packet: [String: Any]?
    static func accept(_ url: URL?) {
        guard let url, url.scheme == "vibook", url.host == "import",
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

// Source requests use a temporary cookie-free session and do not follow redirects.
private final class HbookPublicPageDelegate: NSObject, URLSessionTaskDelegate {
    func urlSession(_ session: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse, newRequest request: URLRequest, completionHandler: @escaping (URLRequest?) -> Void) {
        completionHandler(nil)
    }
}

// OPDS feeds and EPUB acquisitions commonly redirect (Apps Script/Drive).
// Follow only bounded HTTPS redirects, without cookies or stored credentials;
// cap incoming bytes during transfer, not after allocating an entire response.
private final class HbookOPDSTransfer: NSObject, URLSessionDataDelegate {
    static func publicURL(_ value: String) -> URL? {
        guard value.count <= 4096, let url = URL(string: value), url.scheme == "https",
              let host = url.host?.lowercased(), url.user == nil, url.password == nil, url.port == nil,
              url.fragment == nil,
              host.range(of: "^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\\.)+[a-z][a-z0-9-]*$", options: .regularExpression) != nil,
              host.range(of: "\\.(localhost|local|lan|home|internal|onion)$", options: .regularExpression) == nil else { return nil }
        return url
    }
    let limit: Int
    var completion: ((Data, HTTPURLResponse?, String?) -> Void)?
    private var bytes = Data()
    private var response: HTTPURLResponse?
    private var problem: String?
    private var redirects = 0
    init(limit: Int) { self.limit = limit }
    func urlSession(_ session: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse, newRequest request: URLRequest, completionHandler: @escaping (URLRequest?) -> Void) {
        redirects += 1
        guard redirects <= 5, let link = request.url?.absoluteString, Self.publicURL(link) != nil else {
            problem = "Chuyển hướng OPDS không hợp lệ hoặc quá nhiều bước."
            completionHandler(nil); return
        }
        var next = request
        next.setValue(nil, forHTTPHeaderField: "Cookie")
        next.setValue(nil, forHTTPHeaderField: "Authorization")
        completionHandler(next)
    }
    func urlSession(_ session: URLSession, dataTask: URLSessionDataTask, didReceive response: URLResponse, completionHandler: @escaping (URLSession.ResponseDisposition) -> Void) {
        self.response = response as? HTTPURLResponse
        guard response.expectedContentLength <= Int64(limit) else {
            problem = "Tệp OPDS/EPUB vượt giới hạn cho phép."
            completionHandler(.cancel); return
        }
        completionHandler(.allow)
    }
    func urlSession(_ session: URLSession, dataTask: URLSessionDataTask, didReceive data: Data) {
        guard bytes.count + data.count <= limit else {
            problem = "Tệp OPDS/EPUB vượt giới hạn cho phép."
            dataTask.cancel(); return
        }
        bytes.append(data)
    }
    func urlSession(_ session: URLSession, task: URLSessionTask, didCompleteWithError error: Error?) {
        let callback = completion; completion = nil
        callback?(bytes, response, problem ?? (error == nil ? nil : "Không kết nối được nguồn OPDS. Hãy thử lại."))
        session.finishTasksAndInvalidate()
    }
}

final class ViewController: UIViewController, WKNavigationDelegate, WKUIDelegate, WKScriptMessageHandler, UIDocumentPickerDelegate {
    // The paginated reader is designed for portrait. Keep all reader screens
    // in the same orientation even when the device is turned sideways.
    override var supportedInterfaceOrientations: UIInterfaceOrientationMask { .portrait }
    override var preferredInterfaceOrientationForPresentation: UIInterfaceOrientation { .portrait }

    private let groupID = "group.com.hiepqtv.vibook"
    // Reader HTML, JavaScript, CSS and images are packaged in Vibook.app.
    // No GitHub Pages request is necessary to launch or read saved chapters.
    private var localReaderFile: URL? {
        Bundle.main.url(forResource: "index", withExtension: "html", subdirectory: "VibookWeb")
    }
    private var reader: WKWebView!
#if HBOOK_TITLE_AI
    private let titleAI = HbookTitleAIService()
#endif
    private let discoveryCovers = HbookCoverService()
    private var brightnessBeforeReading: CGFloat?
    private var brightnessReaderVisible = false
    private func brightnessToReader() {
        let percent = Double(UIScreen.main.brightness)
        reader?.evaluateJavaScript("window.hbookBrightnessSync?.(\(percent))", completionHandler: nil)
    }
    private func updateReaderBrightness(_ value: CGFloat) {
        guard brightnessReaderVisible else { return }
        UIScreen.main.brightness = min(1, max(0.05, value))
    }
    private func leaveBrightnessReading() {
        if let previous = brightnessBeforeReading {
            UIScreen.main.brightness = previous
        }
        brightnessBeforeReading = nil
        brightnessReaderVisible = false
    }
    private var lastImported = ""
    private var ready = false
    // Version-stable native backup: file:// origins can change between IPA updates.
    private let persistedReaderKeys = [
        "truyen-reader-books-v1",
        "truyen-reader-settings-v1",
        "truyen-reader-global-dictionary-v1",
        "reader-bookerly-default-v1",
        "hbook-extensions-v1",
        "hbook-opds-v1"
    ]
    private var snapshotFolder: URL? {
        FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)
            .first?.appendingPathComponent("VibookBackup", isDirectory: true)
    }
    private func snapshotScript() -> String {
        guard let folder = snapshotFolder else { return "" }
        var snapshot: [String: String] = [:]
        for key in persistedReaderKeys {
            let url = folder.appendingPathComponent(key + ".txt")
            if let value = try? String(contentsOf: url, encoding: .utf8) { snapshot[key] = value }
        }
        guard let data = try? JSONSerialization.data(withJSONObject: snapshot) else { return "" }
        let token = data.base64EncodedString()
        return """
        (() => {
          try {
            const bytes = Uint8Array.from(atob('\(token)'), c => c.charCodeAt(0));
            const values = JSON.parse(new TextDecoder().decode(bytes));
            window.__hbookNativeState = values;
            for (const [key, value] of Object.entries(values)) {
              if (typeof value !== 'string') continue;
              try { localStorage.setItem(key, value); }
              catch (e) { console.warn('Hbook localStorage unavailable:', e); }
            }
          } catch (error) { console.warn('Hbook restore:', error); }
        })();
        """
    }
    private func persistReaderValue(_ data: [String: Any]) {
        guard let key = data["key"] as? String,
              let value = data["value"] as? String,
              persistedReaderKeys.contains(key),
              value.utf8.count <= 12_000_000,
              let folder = snapshotFolder else { return }
        do {
            try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
            try value.write(to: folder.appendingPathComponent(key + ".txt"), atomically: true, encoding: .utf8)
        } catch {
            NSLog("Vibook backup write error: %@", String(describing: error))
        }
    }

    // Stored EPUB archives live in Application Support, outside WKWebView origin.
    private var incomingEpub = Data()
    private var incomingEpubID = ""
    private var incomingEpubExpected = 0
    private var epubTransferValid = false
    private var epubFolder: URL? {
        FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)
            .first?.appendingPathComponent("HbookEPUB", isDirectory: true)
    }
    private func epubPath(_ id: String) -> URL? {
        guard id.count <= 96, !id.isEmpty,
              id.range(of: "^[A-Za-z0-9_-]+$", options: .regularExpression) != nil
        else { return nil }
        return epubFolder?.appendingPathComponent(id + ".epub")
    }
    private func epubJavaScript(_ script: String) {
        reader.evaluateJavaScript(script, completionHandler: nil)
    }
    // Native document picker avoids WKWebView's file-upload service, which
    // may fail with iCloud Drive and third-party Files providers.
    private var selectingExtension = false
    private func pickEpubFiles() {
        selectingExtension = false
        let type = UTType(filenameExtension: "epub") ?? .data
        let picker = UIDocumentPickerViewController(forOpeningContentTypes: [type], asCopy: true)
        picker.delegate = self
        picker.allowsMultipleSelection = true
        present(picker, animated: true)
    }
    func documentPickerWasCancelled(_ controller: UIDocumentPickerViewController) {
        if selectingExtension { selectingExtension = false; extensionReply(["action": "picked", "cancelled": true]); return }
        epubJavaScript("window.HbookEpub?.nativeSelectionCancelled?.();")
    }
    func documentPicker(_ controller: UIDocumentPickerViewController, didPickDocumentsAt urls: [URL]) {
        if selectingExtension {
            selectingExtension = false
            guard let url = urls.first else { extensionReply(["action": "picked", "cancelled": true]); return }
            let access = url.startAccessingSecurityScopedResource()
            defer { if access { url.stopAccessingSecurityScopedResource() } }
            do {
                let attributes = try FileManager.default.attributesOfItem(atPath: url.path)
                let size = (attributes[.size] as? NSNumber)?.intValue ?? 0
                guard size > 0, size <= 2_000_000 else {
                    extensionReply(["action": "picked", "error": "Tệp extension không hợp lệ hoặc quá 2 MB."]); return
                }
                let data = try Data(contentsOf: url, options: .mappedIfSafe)
                guard data.count <= 2_000_000 else { extensionReply(["action": "picked", "error": "Tệp extension quá lớn."]); return }
                extensionReply(["action": "picked", "data": data.base64EncodedString()])
            } catch {
                extensionReply(["action": "picked", "error": "Không đọc được tệp extension."])
            }
            return
        }
        var entries: [[String: Any]] = []
        var failures: [String] = []
        for url in urls {
            guard url.pathExtension.lowercased() == "epub" else {
                failures.append(url.lastPathComponent + ": Không phải EPUB")
                continue
            }
            let access = url.startAccessingSecurityScopedResource()
            do {
                defer { if access { url.stopAccessingSecurityScopedResource() } }
                let values = try url.resourceValues(forKeys: [.fileSizeKey])
                let attributes = try? FileManager.default.attributesOfItem(atPath: url.path)
                let size = values.fileSize ?? (attributes?[.size] as? NSNumber)?.intValue ?? 0
                guard size > 100, size <= 24 * 1024 * 1024,
                      let folder = epubFolder else {
                    failures.append(url.lastPathComponent + ": Tệp không hợp lệ hoặc quá 24 MB")
                    continue
                }
                try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
                let id = "epub-" + UUID().uuidString.lowercased()
                guard let target = epubPath(id) else { continue }
                try FileManager.default.copyItem(at: url, to: target)
                entries.append(["id": id, "name": url.lastPathComponent, "size": size])
            } catch {
                let note = url.lastPathComponent + ": " + error.localizedDescription
                failures.append(note)
                NSLog("Hbook EPUB document picker: %@", String(describing: error))
            }
        }
        guard let data = try? JSONSerialization.data(withJSONObject: entries),
              let json = String(data: data, encoding: .utf8) else { return }
        // JSON sent as base64 avoids script injection through user filenames.
        let encoded = Data(json.utf8).base64EncodedString()
        epubJavaScript("window.HbookEpub?.nativeSelectedBase64?.(" + String(reflecting: encoded) + ");")
        if !failures.isEmpty {
            let note = failures.prefix(3).joined(separator: "\\n")
            let data = Data(note.utf8).base64EncodedString()
            epubJavaScript("window.HbookEpub?.nativeFailureBase64?.(" + String(reflecting: data) + ");")
        }
    }

    private func epubMessage(_ payload: [String: Any]) {
        if payload["action"] as? String == "pick" {
            pickEpubFiles()
            return
        }
        guard let action = payload["action"] as? String,
              let id = payload["id"] as? String, let path = epubPath(id) else { return }
        switch action {
        case "begin":
            let size = payload["size"] as? Int ?? 0
            epubTransferValid = (size >= 100 && size <= 24 * 1024 * 1024)
            incomingEpubID = id
            incomingEpubExpected = size
            incomingEpub = Data()
        case "chunk":
            guard epubTransferValid, incomingEpubID == id,
                  let encoded = payload["data"] as? String,
                  encoded.count < 34000,
                  let bytes = Data(base64Encoded: encoded),
                  !bytes.isEmpty, bytes.count <= 24000,
                  incomingEpub.count + bytes.count <= incomingEpubExpected else {
                epubTransferValid = false
                return
            }
            incomingEpub.append(bytes)
        case "end":
            guard epubTransferValid, incomingEpubID == id,
                  incomingEpub.count == incomingEpubExpected,
                  let folder = epubFolder else {
                epubJavaScript("window.HbookEpub?.receiveSave(" + String(reflecting: id) + ",false);")
                return
            }
            do {
                try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
                try incomingEpub.write(to: path, options: .atomic)
                epubJavaScript("window.HbookEpub?.receiveSave(" + String(reflecting: id) + ",true);")
            } catch {
                epubJavaScript("window.HbookEpub?.receiveSave(" + String(reflecting: id) + ",false);")
            }
            incomingEpub = Data()
            epubTransferValid = false
        case "restore":
            guard let data = try? Data(contentsOf: path),
                  data.count <= 24 * 1024 * 1024 else {
                epubJavaScript("window.HbookEpub?.receiveFinish(" + String(reflecting: id) + ",true);")
                return
            }
            // Base64 chunks use a multiple-of-3 byte size, so JS can
            // concatenate encoded chunks and decode once at completion.
            let chunkBytes = 24_576
            var offset = 0
            func sendNext() {
                guard offset < data.count else {
                    epubJavaScript("window.HbookEpub?.receiveFinish(" + String(reflecting: id) + ",false);")
                    return
                }
                let end = min(offset + chunkBytes, data.count)
                let part = data.subdata(in: offset..<end).base64EncodedString()
                offset = end
                let js = "window.HbookEpub?.receiveChunk(" + String(reflecting: id) + "," + String(reflecting: part) + ");"
                reader.evaluateJavaScript(js) { _, error in
                    if error == nil {
                        sendNext()
                    } else {
                        self.epubJavaScript("window.HbookEpub?.receiveFinish(" + String(reflecting: id) + ",true);")
                    }
                }
            }
            sendNext()
        case "delete":
            try? FileManager.default.removeItem(at: path)
        default:
            break
        }
    }

    private var fetchedCoverURLs = Set<String>()
    private func fetchNovelCover(slug: String, urlString: String) {
        guard slug.count >= 3, slug.count < 200,
              slug.range(of: "^(webtruyendich|truyendichai):[A-Za-z0-9-]+$", options: .regularExpression) != nil,
              urlString.count < 2048, let url = URL(string: urlString),
              url.scheme == "https", url.user == nil, url.password == nil,
              let host = url.host, !host.isEmpty,
              host != "localhost", !host.hasSuffix(".local"),
              fetchedCoverURLs.insert(slug + "|" + urlString).inserted else { return }
        var request = URLRequest(url: url)
        request.timeoutInterval = 12
        if let scheme = URL(string: "https://" + (slug.hasPrefix("truyendichai:") ? "truyendichai.top" : "webtruyendich.com")) {
            request.setValue(scheme.absoluteString + "/", forHTTPHeaderField: "Referer")
        }
        URLSession.shared.dataTask(with: request) { [weak self] bytes, response, error in
            guard error == nil, let data = bytes, data.count < 3_000_000,
                  let http = response as? HTTPURLResponse, http.statusCode == 200,
                  http.mimeType?.hasPrefix("image/") == true,
                  let image = UIImage(data: data), image.size.width >= 100, image.size.height >= 120,
                  image.size.width / image.size.height >= 0.42,
                  image.size.width / image.size.height <= 1.1 else { return }
            let scale = min(340 / image.size.width, 510 / image.size.height, 1)
            let size = CGSize(width: max(1, image.size.width * scale),
                              height: max(1, image.size.height * scale))
            let renderer = UIGraphicsImageRenderer(size: size)
            let thumbnail = renderer.image { context in
                UIColor.white.setFill()
                context.fill(CGRect(origin: .zero, size: size))
                image.draw(in: CGRect(origin: .zero, size: size))
            }
            guard let jpg = thumbnail.jpegData(compressionQuality: 0.7),
                  jpg.count < 120_000 else { return }
            let dataURL = "data:image/jpeg;base64," + jpg.base64EncodedString()
            let payload: [String: String] = ["slug": slug, "data": dataURL]
            guard let json = try? JSONSerialization.data(withJSONObject: payload) else { return }
            let b64 = json.base64EncodedString()
            DispatchQueue.main.async {
                self?.reader.evaluateJavaScript("window.hbookApplyWebCoverBase64?.(" + String(reflecting: b64) + ");", completionHandler: nil)
            }
        }.resume()
    }

    private var chapterBrowser: WKWebView!
    private var sourcePanel: UIView!
    private var sourceLabel: UILabel!
    private var pendingSourceURL: URL?
    private var lastCaptured = ""
    private var browsingCatalog = false
    private var requestedChapterNumber: Int?
    private var catalogBookURL: URL?
    private var chapterNumberField: UITextField!
    private var chapterSearchButton: UIButton!
    private var sourceRetryButton: UIButton!
    private var sourceLoadGeneration = 0
    private func startSourceFeedback() {
        sourceLoadGeneration += 1
        let generation = sourceLoadGeneration
        sourceRetryButton.isHidden = true
        DispatchQueue.main.asyncAfter(deadline: .now() + 14) { [weak self] in
            guard let self = self, generation == self.sourceLoadGeneration,
                  !self.sourcePanel.isHidden else { return }
            self.sourceRetryButton.isHidden = false
            if self.pendingSourceURL != nil {
                self.sourceLabel.text = "Trang phản hồi chậm · Thử lại"
            } else if self.browsingCatalog {
                self.sourceLabel.text = "Danh sách tải chậm · Thử lại"
            }
        }
    }
    @objc private func retrySourceLoading() {
        guard !sourcePanel.isHidden else { return }
        sourceLabel.text = browsingCatalog ? "Đang tải danh sách chương..." : "Đang tải trang nguồn..."
        startSourceFeedback()
        if let target = chapterBrowser.url, target.scheme == "https" {
            chapterBrowser.reload()
        } else if let target = pendingSourceURL ?? catalogBookURL {
            chapterBrowser.load(URLRequest(url: target))
        }
    }



    override var prefersStatusBarHidden: Bool { true }
    override var prefersHomeIndicatorAutoHidden: Bool { true }

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .black
        let readerConfig = WKWebViewConfiguration()
        let readerScripts = WKUserContentController()
        readerScripts.add(self, name: "autoReaderUI")
        readerScripts.add(self, name: "vibookStorage")
        readerScripts.add(self, name: "hbookEpub")
        readerScripts.add(self, name: "hbookGemini")
        readerScripts.add(self, name: "hbookFanqie")
        readerScripts.add(self, name: "hbookExtension")
        readerScripts.add(self, name: "hbookOpds")
        readerScripts.add(discoveryCovers, name: "hbookCovers")
#if HBOOK_TITLE_AI
        readerScripts.add(titleAI, name: "hbookTitleAI")
#endif
        readerScripts.addUserScript(WKUserScript(source: snapshotScript(),
                                               injectionTime: .atDocumentStart,
                                               forMainFrameOnly: true))
        readerConfig.userContentController = readerScripts
        let web = WKWebView(frame: .zero, configuration: readerConfig)
        reader = web
        discoveryCovers.webView = web
#if HBOOK_TITLE_AI
        titleAI.webView = web
#endif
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

    private func loadLatestReader() {
        ready = false
        guard let file = localReaderFile else {
            showFatalReaderError("Thiếu giao diện Hbook trong IPA. Hãy cài lại bản build.")
            return
        }
        reader.loadFileURL(file, allowingReadAccessTo: file.deletingLastPathComponent())
    }

    private func showFatalReaderError(_ message: String) {
        let alert = UIAlertController(title: "Hbook", message: message, preferredStyle: .alert)
        alert.addAction(UIAlertAction(title: "Đóng", style: .default))
        present(alert, animated: true)
    }

    @objc private func enteredForeground() {
        if brightnessReaderVisible {
            // The screen brightness can change from Control Center while
            // Hbook is inactive; display the actual value when returning.
            brightnessToReader()
        }
        // Refresh after returning to the app rather than repeatedly reloading
        // while the user is actively reading. Import still occurs afterward.
        importPending()
    }


    private func setupAutoChapterBrowser() {
        let controller = WKUserContentController()
        controller.add(self, name: "autoChapter")
        controller.add(self, name: "autoCover")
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
        let retry = UIButton(type: .system)
        retry.setTitle("↻", for: .normal)
        retry.titleLabel?.font = .systemFont(ofSize: 23)
        retry.translatesAutoresizingMaskIntoConstraints = false
        retry.isHidden = true
        retry.addTarget(self, action: #selector(retrySourceLoading), for: .touchUpInside)
        sourceRetryButton = retry
        toolbar.addSubview(retry)
        let close = UIButton(type: .system)
        close.setTitle("Đóng", for: .normal)
        close.translatesAutoresizingMaskIntoConstraints = false
        close.addTarget(self, action: #selector(closeSource), for: .touchUpInside)
        toolbar.addSubview(close)
        let chapterField = UITextField()
        chapterField.placeholder = "Số chương"
        chapterField.keyboardType = .numberPad
        chapterField.backgroundColor = .white
        chapterField.textColor = .black
        chapterField.layer.cornerRadius = 7
        chapterField.font = .systemFont(ofSize: 15)
        chapterField.textAlignment = .center
        chapterField.translatesAutoresizingMaskIntoConstraints = false
        chapterField.isHidden = true
        chapterNumberField = chapterField
        toolbar.addSubview(chapterField)
        let jump = UIButton(type: .system)
        jump.setTitle("Tìm", for: .normal)
        jump.translatesAutoresizingMaskIntoConstraints = false
        jump.isHidden = true
        jump.addTarget(self, action: #selector(findChapterNumber), for: .touchUpInside)
        chapterSearchButton = jump
        toolbar.addSubview(jump)
        NSLayoutConstraint.activate([
            toolbar.leadingAnchor.constraint(equalTo: panel.leadingAnchor),
            toolbar.trailingAnchor.constraint(equalTo: panel.trailingAnchor),
            toolbar.topAnchor.constraint(equalTo: panel.safeAreaLayoutGuide.topAnchor),
            toolbar.heightAnchor.constraint(equalToConstant: 46),
            title.leadingAnchor.constraint(equalTo: toolbar.leadingAnchor, constant: 12),
            title.trailingAnchor.constraint(lessThanOrEqualTo: retry.leadingAnchor, constant: -6),
            retry.trailingAnchor.constraint(equalTo: chapterField.leadingAnchor, constant: -4),
            retry.widthAnchor.constraint(equalToConstant: 38),
            retry.centerYAnchor.constraint(equalTo: toolbar.centerYAnchor),
            chapterField.trailingAnchor.constraint(equalTo: jump.leadingAnchor, constant: -4),
            chapterField.centerYAnchor.constraint(equalTo: toolbar.centerYAnchor),
            chapterField.widthAnchor.constraint(equalToConstant: 85),
            chapterField.heightAnchor.constraint(equalToConstant: 32),
            jump.trailingAnchor.constraint(equalTo: close.leadingAnchor, constant: -2),
            jump.centerYAnchor.constraint(equalTo: toolbar.centerYAnchor),
            jump.widthAnchor.constraint(equalToConstant: 34),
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
    // Site-specific URL routing. Extend here and in captureScript for each
    // additional source. Only these explicit HTTPS hosts may import chapters.
    private func isSupportedSource(_ url: URL) -> Bool {
        guard url.scheme == "https" else { return false }
        return ["webtruyendich.com", "www.webtruyendich.com",
                "truyendichai.top", "www.truyendichai.top"].contains(url.host ?? "")
    }
    private func isChapterURL(_ url: URL) -> Bool {
        guard isSupportedSource(url) else { return false }
        let parts = url.pathComponents.filter { $0 != "/" }
        if ["webtruyendich.com", "www.webtruyendich.com"].contains(url.host ?? "") {
            return parts.count >= 4 && parts[0] == "truyen" &&
                url.path.range(of: "/chuong-[0-9]+", options: .regularExpression) != nil
        }
        return parts.count >= 3 && parts[1].allSatisfy(\.isNumber) &&
            parts[2].range(of: "^chuong-[0-9]+", options: .regularExpression) != nil
    }
    private func catalogRoot(from chapterURL: URL) -> URL? {
        guard isSupportedSource(chapterURL) else { return nil }
        let parts = chapterURL.pathComponents.filter { $0 != "/" }
        var result = URLComponents()
        result.scheme = "https"
        result.host = chapterURL.host
        if ["webtruyendich.com", "www.webtruyendich.com"].contains(chapterURL.host ?? "") {
            guard parts.count >= 2, parts[0] == "truyen", !parts[1].isEmpty else { return nil }
            result.path = "/truyen/" + parts[1]
        } else {
            guard let slug = parts.first, slug.count > 1 else { return nil }
            result.path = "/" + slug
        }
        return result.url
    }
    private func openCatalog(_ chapterURL: URL) {
        guard let root = catalogRoot(from: chapterURL) else { return }
        catalogBookURL = root
        browsingCatalog = true
        requestedChapterNumber = nil
        pendingSourceURL = nil
        lastCaptured = ""
        // The numeric page=... mapping belongs only to Web Truyện Dịch.
        // On TruyenDichAI use the site's real chapter list links instead.
        let supportsNumberJump = ["webtruyendich.com", "www.webtruyendich.com"].contains(root.host ?? "")
        chapterNumberField.isHidden = !supportsNumberJump
        chapterSearchButton.isHidden = !supportsNumberJump
        sourceLabel.text = "Danh sách chương"
        chapterNumberField.text = ""
        sourcePanel.isHidden = false
        startSourceFeedback()
        if chapterBrowser.url != root { chapterBrowser.load(URLRequest(url: root)) }
    }
    @objc private func findChapterNumber() {
        guard browsingCatalog, let root = catalogBookURL,
              let value = chapterNumberField.text?.trimmingCharacters(in: .whitespacesAndNewlines),
              let number = Int(value), (1...100000).contains(number) else {
            sourceLabel.text = "Nhập số chương hợp lệ"
            return
        }
        chapterNumberField.resignFirstResponder()
        requestedChapterNumber = number
        // The source currently shows around 50 chapters/page. Look up the real
        // anchor on that page; never synthesize a chapter URL from a number.
        var components = URLComponents(url: root, resolvingAgainstBaseURL: false)!
        components.queryItems = [URLQueryItem(name: "page", value: String((number - 1) / 50 + 1))]
        sourceLabel.text = "Đang tìm chương \(number)…"
        if let url = components.url { chapterBrowser.load(URLRequest(url: url)) }
    }
    private func findExactChapterLink(_ number: Int, attempts: Int = 0) {
        guard browsingCatalog, requestedChapterNumber == number, attempts < 7,
              let loadedURL = chapterBrowser.url,
              catalogRoot(from: loadedURL) == catalogBookURL else { return }
        let js = #"""
        (() => {
          const target = TARGET_NUMBER;
          for (const a of document.querySelectorAll('a[href]')) {
            const text = (a.textContent || '').trim();
            const m = text.match(/^\s*Chương\s*(\d+)(?!\d)/i);
            if (!m || Number(m[1]) !== target) continue;
            try {
              const u = new URL(a.href,location.href);
              if (/^https:\/\/(?:www\.)?webtruyendich\.com\/truyen\//i.test(u.href) && /\/chuong-\d+/i.test(u.pathname)) return u.href;
            } catch {}
          }
          return null;
        })();
        """#.replacingOccurrences(of: "TARGET_NUMBER", with: String(number))
        chapterBrowser.evaluateJavaScript(js) { [weak self] result, error in
            guard let self = self, self.browsingCatalog, self.requestedChapterNumber == number else { return }
            if let value = result as? String, let url = URL(string: value) {
                self.requestedChapterNumber = nil
                self.openSource(url)
            } else if attempts < 6 {
                DispatchQueue.main.asyncAfter(deadline: .now() + 0.85) {
                    self.findExactChapterLink(number, attempts: attempts + 1)
                }
            } else {
                self.sourceLabel.text = "Chưa thấy chương \(number) trong trang này"
            }
        }
    }

    @objc private func closeSource() {
        pendingSourceURL = nil
        browsingCatalog = false
        requestedChapterNumber = nil
        chapterNumberField.resignFirstResponder()
        chapterBrowser.stopLoading()
        sourceLoadGeneration += 1
        sourceRetryButton.isHidden = true
        sourcePanel.isHidden = true
    }
    private func openSource(_ url: URL) {
        guard isSupportedSource(url), catalogRoot(from: url) != nil else { return }
        // The landing page contains the chapter list, not chapter text.
        if !isChapterURL(url) {
            openCatalog(url)
            return
        }
        browsingCatalog = false
        requestedChapterNumber = nil
        pendingSourceURL = url
        chapterNumberField.isHidden = true
        chapterSearchButton.isHidden = true
        lastCaptured = ""
        sourceLabel.text = "Đang tải chương và chờ bản dịch..."
        sourcePanel.isHidden = false
        startSourceFeedback()
        if chapterBrowser.url == url {
            // When revisiting an already loaded chapter, inspect its DOM
            // immediately rather than downloading the same page again.
            chapterBrowser.evaluateJavaScript("window.__hbookRecheck?.();", completionHandler: nil)
        } else {
            chapterBrowser.load(URLRequest(url: url))
        }
    }

    // Personal Gemini credentials never leave iOS Keychain or enter web storage.
    private struct GeminiCredential: Codable {
        let id: String
        let label: String
        let project: String
        let key: String
    }
    private var geminiActiveTasks: [String: URLSessionDataTask] = [:]
    private var geminiStreamTasks: [String: Task<Void, Never>] = [:]
    private var geminiActiveIDs = Set<String>()
    private let geminiService = "com.hiepqtv.vibook.gemini-api"
    private let geminiPoolAccount = "personal-keys-v2"
    private let geminiSelectedPreference = "hbook.gemini.selected"
    private let geminiQuotaPreference = "hbook.gemini.quotaUntil"
    private func geminiKeyQuery(_ account: String) -> [String: Any] {
        [kSecClass as String: kSecClassGenericPassword,
         kSecAttrService as String: geminiService,
         kSecAttrAccount as String: account]
    }
    private func geminiRead(_ account: String) -> Data? {
        var query = geminiKeyQuery(account)
        query[kSecReturnData as String] = true
        query[kSecMatchLimit as String] = kSecMatchLimitOne
        var value: CFTypeRef?
        guard SecItemCopyMatching(query as CFDictionary, &value) == errSecSuccess else { return nil }
        return value as? Data
    }
    private func geminiWrite(_ data: Data, account: String) -> Bool {
        let query = geminiKeyQuery(account)
        let status = SecItemUpdate(query as CFDictionary, [kSecValueData as String: data] as CFDictionary)
        if status == errSecSuccess { return true }
        guard status == errSecItemNotFound else { return false }
        var item = query
        item[kSecValueData as String] = data
        item[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
        return SecItemAdd(item as CFDictionary, nil) == errSecSuccess
    }
    private func geminiSavePool(_ pool: [GeminiCredential]) -> Bool {
        guard let data = try? JSONEncoder().encode(pool) else { return false }
        return geminiWrite(data, account: geminiPoolAccount)
    }
    private func geminiPool() -> [GeminiCredential] {
        if let data = geminiRead(geminiPoolAccount) {
            let saved = (try? JSONDecoder().decode([GeminiCredential].self, from: data)) ?? []
            return saved.map { item in
                guard let project = geminiVerifiedProject(item.key), project != item.project else { return item }
                return GeminiCredential(id: item.id, label: item.label, project: project, key: item.key)
            }
        }
        guard let data = geminiRead("personal-key"),
              let key = String(data: data, encoding: .utf8), !key.isEmpty else { return [] }
        let legacy = GeminiCredential(id: UUID().uuidString, label: "Khóa cũ", project: "", key: key)
        if geminiSavePool([legacy]) {
            SecItemDelete(geminiKeyQuery("personal-key") as CFDictionary)
        }
        return [legacy]
    }
    private func geminiSelected(_ pool: [GeminiCredential]) -> GeminiCredential? {
        let id = UserDefaults.standard.string(forKey: geminiSelectedPreference)
        return pool.first(where: { $0.id == id }) ?? pool.first
    }
    // Remember an exact removed key by its digest, not by API number or raw secret.
    private let geminiRemovedProjectPreference = "hbook.gemini.removedKeyProjects"
    private func geminiFingerprint(_ key: String) -> String {
        "fingerprint:" + SHA256.hash(data: Data(key.utf8)).map { String(format: "%02x", $0) }.joined()
    }
    // Learn only provider-reported numeric project identities. An API key
    // string, a label, or a successful models list cannot establish ownership.
    private let geminiVerifiedProjectsPreference = "hbook.gemini.providerProjects"
    private let geminiProjectEvidencePreference = "hbook.gemini.projectQuotaEvidence"
    private func geminiCanonicalProject(_ value: String, allowBare: Bool = false) -> String? {
        var number = value.trimmingCharacters(in: .whitespacesAndNewlines)
        if number.hasPrefix("projects/") {
            number = String(number.dropFirst("projects/".count))
        } else if number.hasPrefix("project:") {
            number = String(number.dropFirst("project:".count))
        } else if !allowBare {
            return nil
        }
        guard number.range(of: "^[1-9][0-9]{2,19}$", options: .regularExpression) != nil else { return nil }
        return "projects/" + number
    }
    private func geminiVerifiedProject(_ key: String) -> String? {
        let projects = UserDefaults.standard.dictionary(forKey: geminiVerifiedProjectsPreference) as? [String: String] ?? [:]
        guard let value = projects[geminiFingerprint(key)] else { return nil }
        return geminiCanonicalProject(value)
    }
    private func geminiProviderProject(_ details: [[String: Any]]) -> String? {
        var found = Set<String>()
        for detail in details {
            let type = detail["@type"] as? String ?? ""
            if type.hasSuffix("/google.rpc.ErrorInfo") || type == "google.rpc.ErrorInfo" {
                if let metadata = detail["metadata"] as? [String: Any],
                   let consumer = metadata["consumer"] as? String,
                   let project = geminiCanonicalProject(consumer) {
                    found.insert(project)
                }
            } else if type.hasSuffix("/google.rpc.QuotaFailure") || type == "google.rpc.QuotaFailure" {
                for violation in detail["violations"] as? [[String: Any]] ?? [] {
                    if let subject = violation["subject"] as? String,
                       let project = geminiCanonicalProject(subject) {
                        found.insert(project)
                    }
                    if let dimensions = violation["quotaDimensions"] as? [String: Any] {
                        for field in ["project", "project_number", "projectNumber"] {
                            if let value = dimensions[field] as? String,
                               let project = geminiCanonicalProject(value, allowBare: true) {
                                found.insert(project)
                            }
                        }
                    }
                }
            }
        }
        return found.count == 1 ? found.first : nil
    }
    private func geminiLearnProject(_ credential: GeminiCredential, details: [[String: Any]]) -> GeminiCredential {
        guard let project = geminiProviderProject(details) else { return credential }
        var projects = UserDefaults.standard.dictionary(forKey: geminiVerifiedProjectsPreference) as? [String: String] ?? [:]
        let fingerprint = geminiFingerprint(credential.key)
        // Conflicting provider identities are not safe to use for failover.
        if let prior = projects[fingerprint], prior != project {
            projects.removeValue(forKey: fingerprint)
            UserDefaults.standard.set(projects, forKey: geminiVerifiedProjectsPreference)
            return credential
        }
        let resolved = GeminiCredential(id: credential.id, label: credential.label, project: project, key: credential.key)
        geminiTransferQuota(from: geminiQuotaStorageScope(credential), to: geminiQuotaStorageScope(resolved))
        geminiTransferQuota(from: fingerprint, to: geminiQuotaStorageScope(resolved))
        projects[fingerprint] = project
        UserDefaults.standard.set(projects, forKey: geminiVerifiedProjectsPreference)
        return resolved
    }
    private func geminiExplicitProjectQuota(_ details: [[String: Any]]) -> Bool {
        // Only structured, project-level request/token violations are eligible.
        // An arbitrary 429 or a billing/spend limit is never sufficient.
        let violations = details.filter {
            let type = $0["@type"] as? String ?? ""
            return type.hasSuffix("/google.rpc.QuotaFailure") || type == "google.rpc.QuotaFailure"
        }.flatMap { $0["violations"] as? [[String: Any]] ?? [] }
        guard !violations.isEmpty else { return false }
        return violations.allSatisfy { violation in
            let id = (violation["quotaId"] as? String ?? "").lowercased()
            let metric = (violation["quotaMetric"] as? String ?? "").lowercased()
            return id.contains("perproject") &&
                (id.contains("perminute") || id.contains("perday")) &&
                metric.hasPrefix("generativelanguage.googleapis.com/") &&
                !id.contains("spend") && !id.contains("billing")
        }
    }
    private func geminiProjectQuotaEvidence(_ credential: GeminiCredential, details: [[String: Any]], kind: String) {
        guard geminiVerifiedProject(credential.key) == credential.project else { return }
        let scope = geminiQuotaStorageScope(credential)
        var evidence = UserDefaults.standard.dictionary(forKey: geminiProjectEvidencePreference) as? [String: Double] ?? [:]
        if (kind == "daily" || kind == "minute") && geminiExplicitProjectQuota(details) {
            evidence[scope] = geminiCooldown(credential)
        } else {
            evidence.removeValue(forKey: scope)
        }
        UserDefaults.standard.set(evidence, forKey: geminiProjectEvidencePreference)
    }
    private func geminiRemovedProject(_ key: String) -> String {
        let projects = UserDefaults.standard.dictionary(forKey: geminiRemovedProjectPreference) as? [String: String] ?? [:]
        return geminiVerifiedProject(key) ?? projects[geminiFingerprint(key)] ?? ""
    }
    private func geminiTransferQuota(from source: String, to target: String) {
        guard source != target else { return }
        var groups = geminiQuotaGroups()
        var reasons = UserDefaults.standard.dictionary(forKey: geminiQuotaReasonPreference) as? [String: String] ?? [:]
        if let deadline = groups[source], deadline > Date().timeIntervalSince1970,
           deadline > (groups[target] ?? 0) {
            groups[target] = deadline
            reasons[target] = reasons[source]
            UserDefaults.standard.set(groups, forKey: geminiQuotaPreference)
            UserDefaults.standard.set(reasons, forKey: geminiQuotaReasonPreference)
        }
    }
    private func geminiRemoveKeyState(_ credential: GeminiCredential) {
        let defaults = UserDefaults.standard
        let scope = geminiQuotaStorageScope(credential)
        let fingerprint = geminiFingerprint(credential.key)
        geminiTransferQuota(from: scope, to: fingerprint)
        if credential.project.isEmpty {
            var groups = geminiQuotaGroups()
            var reasons = defaults.dictionary(forKey: geminiQuotaReasonPreference) as? [String: String] ?? [:]
            groups.removeValue(forKey: scope)
            reasons.removeValue(forKey: scope)
            defaults.set(groups, forKey: geminiQuotaPreference)
            defaults.set(reasons, forKey: geminiQuotaReasonPreference)
        } else {
            // A named project's limit must survive removing any of its keys.
            var projects = defaults.dictionary(forKey: geminiRemovedProjectPreference) as? [String: String] ?? [:]
            projects[fingerprint] = credential.project
            defaults.set(projects, forKey: geminiRemovedProjectPreference)
        }
        defaults.removeObject(forKey: "hbook.gemini.tokens." + credential.id)
        defaults.removeObject(forKey: "hbook.gemini.dailyTokens." + credential.id)
        let prefix = geminiLegacyProofPrefix(credential)
        defaults.set(geminiLegacyProofs().filter { !$0.key.hasPrefix(prefix) }, forKey: geminiLegacyProofPreference)
    }
    private func geminiQuotaGroups() -> [String: Double] {
        UserDefaults.standard.dictionary(forKey: geminiQuotaPreference) as? [String: Double] ?? [:]
    }
    private func geminiQuotaStorageScope(_ credential: GeminiCredential) -> String {
        // Preserve known project groupings; otherwise record observed cooldowns
        // for this credential only. This is local state, not proof of Google quota scope.
        credential.project.isEmpty ? "key:" + credential.id : "project:" + credential.project
    }
    private func geminiCooldown(_ credential: GeminiCredential) -> Double {
        let groups = geminiQuotaGroups()
        let scoped = groups[geminiQuotaStorageScope(credential)] ?? 0
        // Retain previously recorded shared/unknown deadlines until expiry.
        let inherited = credential.project.isEmpty ? max(scoped, max(groups["all"] ?? 0, groups["project:"] ?? 0)) : scoped
        return max(inherited, groups["providerShared"] ?? 0)
    }
    // A successful generation confirms only this credential, project and model
    // during this exact legacy advisory window. It never changes a real quota deadline.
    private let geminiLegacyProofPreference = "hbook.gemini.legacyConfirmedModels"
    private func geminiLegacyProofPrefix(_ credential: GeminiCredential) -> String {
        credential.id + "|" + credential.project + "|"
    }
    private func geminiLegacyProofs() -> [String: Double] {
        UserDefaults.standard.dictionary(forKey: geminiLegacyProofPreference) as? [String: Double] ?? [:]
    }
    private func geminiConfirmedLegacyModels(_ credential: GeminiCredential) -> [String] {
        let legacy = geminiQuotaGroups()["all"] ?? 0
        guard legacy > Date().timeIntervalSince1970, !credential.project.isEmpty else { return [] }
        let prefix = geminiLegacyProofPrefix(credential)
        return geminiLegacyProofs().compactMap { key, deadline in
            guard deadline == legacy, key.hasPrefix(prefix) else { return nil }
            return String(key.dropFirst(prefix.count))
        }.sorted()
    }
    private func geminiLegacyNeedsConfirmation(_ credential: GeminiCredential, model: String) -> Bool {
        let legacy = geminiQuotaGroups()["all"] ?? 0
        return legacy > Date().timeIntervalSince1970 && !geminiConfirmedLegacyModels(credential).contains(model)
    }
    private func geminiConfirmLegacyAfterSuccess(_ credential: GeminiCredential, model: String) {
        let legacy = geminiQuotaGroups()["all"] ?? 0
        guard legacy > Date().timeIntervalSince1970, !credential.project.isEmpty,
              geminiCooldown(credential) <= Date().timeIntervalSince1970 else { return }
        var proofs = geminiLegacyProofs().filter { $0.value == legacy }
        proofs[geminiLegacyProofPrefix(credential) + model] = legacy
        UserDefaults.standard.set(proofs, forKey: geminiLegacyProofPreference)
    }
    private let geminiQuotaReasonPreference = "hbook.gemini.quotaReasons"
    // RPD resets at midnight Pacific time (including daylight saving).
    // Respect longer provider Retry-After / RetryInfo delays as well.
    private func geminiQuotaDelay(kind: String, retryAfter: String?, details: [[String: Any]], now: Date = Date()) -> Double {
        var delay: Double = 60
        if kind == "overload" { delay = 10 }
        if let header = retryAfter {
            if let seconds = Double(header), seconds.isFinite, seconds >= 0 {
                delay = max(delay, seconds)
            } else {
                let formatter = DateFormatter()
                formatter.locale = Locale(identifier: "en_US_POSIX")
                formatter.timeZone = TimeZone(secondsFromGMT: 0)
                formatter.dateFormat = "EEE, dd MMM yyyy HH:mm:ss zzz"
                if let date = formatter.date(from: header) {
                    delay = max(delay, date.timeIntervalSince(now))
                }
            }
        }
        for detail in details {
            if let value = detail["retryDelay"] as? String,
               value.hasSuffix("s"), let seconds = Double(value.dropLast()),
               seconds.isFinite, seconds >= 0 {
                delay = max(delay, seconds)
            }
        }
        if kind == "daily" {
            var calendar = Calendar(identifier: .gregorian)
            if let pacific = TimeZone(identifier: "America/Los_Angeles") {
                calendar.timeZone = pacific
                if let reset = calendar.date(byAdding: .day, value: 1, to: calendar.startOfDay(for: now)) {
                    delay = max(delay, reset.timeIntervalSince(now) + 5)
                } else {
                    delay = max(delay, 3600)
                }
            } else {
                delay = max(delay, 3600)
            }
        } else if kind == "payment" {
            delay = max(delay, 3600)
        }
        return delay
    }
    // Service capacity is independent of credential quota. After the one
    // bounded recovery attempt, persist a model-wide pause. Provider-directed
    // waits apply before any recovery, including a different credential.
    private let geminiOverloadPreference = "hbook.gemini.modelOverloadUntil"
    private func geminiOverloadUntil(_ model: String) -> Double {
        let deadlines = UserDefaults.standard.dictionary(forKey: geminiOverloadPreference) as? [String: Double] ?? [:]
        return deadlines[model] ?? 0
    }
    private func geminiRecordOverload(_ model: String, retryAfter: String?, details: [[String: Any]], final: Bool) -> Double {
        let now = Date()
        let delay = geminiQuotaDelay(kind: "overload", retryAfter: retryAfter, details: details, now: now)
        let floor: Double = final ? 60 : 10
        let deadline = now.timeIntervalSince1970 + max(floor, delay) + Double.random(in: 1...3)
        var deadlines = (UserDefaults.standard.dictionary(forKey: geminiOverloadPreference) as? [String: Double] ?? [:]).filter { $0.value > now.timeIntervalSince1970 }
        let until = max(deadlines[model] ?? 0, deadline)
        deadlines[model] = until
        UserDefaults.standard.set(deadlines, forKey: geminiOverloadPreference)
        return until
    }
    private func geminiMarkQuota(_ credential: GeminiCredential, seconds: Double, kind: String) {
        var groups = geminiQuotaGroups()
        let scope = geminiQuotaStorageScope(credential)
        let deadline = Date().timeIntervalSince1970 + seconds
        var reasons = UserDefaults.standard.dictionary(forKey: geminiQuotaReasonPreference) as? [String: String] ?? [:]
        let live = geminiPool()
        let fingerprint = geminiFingerprint(credential.key)
        // Even a late response from a removed credential must retain its limit.
        var scopes = [fingerprint]
        if kind == "shared" { scopes.append("providerShared") }
        if !credential.project.isEmpty || live.contains(where: { $0.id == credential.id }) {
            scopes.append(scope)
        }
        if let readded = live.first(where: { $0.key == credential.key }) {
            scopes.append(geminiQuotaStorageScope(readded))
        }
        for record in Set(scopes) where deadline >= (groups[record] ?? 0) {
            groups[record] = deadline
            reasons[record] = kind
        }
        UserDefaults.standard.set(groups, forKey: geminiQuotaPreference)
        UserDefaults.standard.set(reasons, forKey: geminiQuotaReasonPreference)
    }
    // A generic "check your plan and billing details" is not a payment failure.
    // Only explicit payment/spend-cap evidence can be labelled as billing.
    private func geminiQuotaKind(_ status: Int, message: String, details: [[String: Any]]) -> String {
        if status == 402 { return "payment" }
        let reason = details.compactMap { $0["reason"] as? String }.joined(separator: " ").uppercased()
        let billingReasons = ["BILLING_DISABLED", "BILLING_ACCOUNT_DISABLED", "BILLING_ACCOUNT_SUSPENDED", "SPEND_CAP_EXCEEDED", "BILLING_ACCOUNT_SPEND_CAP_EXCEEDED", "PREPAY_CREDITS_DEPLETED", "PAYMENT_REQUIRED"]
        let lower = message.lowercased()
        let explicit = ["prepayment credits are depleted", "prepay balance is depleted", "spend cap exceeded", "spend cap has been exceeded", "billing account is suspended", "payment required", "billing is disabled", "billing account is disabled"]
        if billingReasons.contains(where: { reason.split(separator: " ").contains(Substring($0)) }) || explicit.contains(where: { lower.contains($0) }) { return "payment" }
        let quotaIDs = details.flatMap { ($0["violations"] as? [[String: Any]] ?? []).compactMap { $0["quotaId"] as? String } }.joined(separator: " ").lowercased()
        let evidence = lower + " " + quotaIDs
        // Spend-based and account/organization-wide limits are not ordinary project RPM/RPD.
        let shared = ["spend-based", "spend based", "spend rate limit", "spend limit", "spend-based rate limit", "spendrate", "account-wide", "account wide", "organization-wide", "organization wide", "per account", "per organization", "per user", "per billing account"]
        let sharedReasons = ["ACCOUNT_RATE_LIMIT_EXCEEDED", "ORGANIZATION_RATE_LIMIT_EXCEEDED", "TIER_DOWNGRADE", "TIER_DOWNGRADED", "ACCOUNT_RESTRICTED"]
        if shared.contains(where: { evidence.contains($0) }) ||
            sharedReasons.contains(where: { reason.split(separator: " ").contains(Substring($0)) }) ||
            lower.contains("tier drop") || lower.contains("tier downgrade") { return "shared" }
        if evidence.contains("per day") || evidence.contains("daily") || evidence.contains("perday") { return "daily" }
        if evidence.contains("per minute") || evidence.contains("perminute") { return "minute" }
        return "quota"
    }
    // Failover only between explicitly identified, distinct projects that are
    // authorized for the workload. Unknown/shared limits and billing stops
    // are not eligible. Never clear or shorten a recorded cooldown.
    private func geminiProjectQuotaFallback(_ pool: [GeminiCredential], from current: GeminiCredential,
                                            attempted: Set<String>, model: String, kind: String) -> GeminiCredential? {
        guard (kind == "daily" || kind == "minute"), !current.project.isEmpty else { return nil }
        let now = Date().timeIntervalSince1970
        let groups = geminiQuotaGroups()
        // A verified, explicitly independent project is required on both
        // sides. Never treat different secrets or user labels as proof.
        guard geminiVerifiedProject(current.key) == current.project else { return nil }
        let evidence = UserDefaults.standard.dictionary(forKey: geminiProjectEvidencePreference) as? [String: Double] ?? [:]
        guard (evidence[geminiQuotaStorageScope(current)] ?? 0) > now else { return nil }
        // Do not route around an active shared or unclassified legacy limit.
        guard (groups["all"] ?? 0) <= now, (groups["project:"] ?? 0) <= now,
              (groups["providerShared"] ?? 0) <= now else { return nil }
        let ordered: [GeminiCredential]
        if let i = pool.firstIndex(where: { $0.id == current.id }) {
            ordered = Array(pool.dropFirst(i + 1)) + Array(pool.prefix(i))
        } else {
            ordered = pool
        }
        return ordered.first(where: {
            !attempted.contains($0.id) &&
            !$0.project.isEmpty && $0.project != current.project &&
            geminiVerifiedProject($0.key) == $0.project &&
            geminiCooldown($0) <= now &&
            !geminiLegacyNeedsConfirmation($0, model: model)
        })
    }
    private func geminiOverloadFallback(_ pool: [GeminiCredential], from current: GeminiCredential,
                                        attempted: Set<String>, model: String) -> GeminiCredential? {
        let now = Date().timeIntervalSince1970
        let ordered: [GeminiCredential]
        if let i = pool.firstIndex(where: { $0.id == current.id }) {
            ordered = Array(pool.dropFirst(i + 1)) + Array(pool.prefix(i))
        } else {
            ordered = pool
        }
        // Capacity is not evidence of quota exhaustion. No project inference
        // is needed, but every recorded quota and legacy restriction still applies.
        return ordered.first(where: {
            $0.id != current.id && !attempted.contains($0.id) &&
            geminiCooldown($0) <= now &&
            !geminiLegacyNeedsConfirmation($0, model: model)
        })
    }
    private func geminiQuotaScope(_ credential: GeminiCredential) -> String {
        let groups = geminiQuotaGroups()
        let now = Date().timeIntervalSince1970
        if (groups["providerShared"] ?? 0) > now { return "shared" }
        // Keep unknown-project credentials conservatively paused. A named
        // project must not be falsely classified by the old unscoped record.
        if credential.project.isEmpty && (groups["all"] ?? 0) > now { return "legacy" }
        let scope = geminiQuotaStorageScope(credential)
        let scoped = groups[scope] ?? 0
        let inherited = credential.project.isEmpty ? groups["project:"] ?? 0 : 0
        if max(scoped, inherited) > now {
            let reasons = UserDefaults.standard.dictionary(forKey: geminiQuotaReasonPreference) as? [String: String] ?? [:]
            let reasonScope = inherited > scoped ? "project:" : scope
            if reasons[reasonScope] == "payment" { return "billing" }
            if reasons[reasonScope] == "shared" { return "shared" }
            if reasons[reasonScope] == "daily" { return "daily" }
            if reasons[reasonScope] == "minute" { return "minute" }
            return credential.project.isEmpty ? "unknown" : "project"
        }
        return credential.project.isEmpty ? "unverified" : "ready"
    }
    private func geminiRespond(_ payload: [String: Any]) {
        guard let data = try? JSONSerialization.data(withJSONObject: payload) else { return }
        let encoded = data.base64EncodedString()
        DispatchQueue.main.async { [weak self] in
            self?.reader?.evaluateJavaScript("window.HbookGemini?.receive('\(encoded)')", completionHandler: nil)
        }
    }
    private func geminiTokenCalendar() -> Calendar {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = TimeZone(identifier: "America/Los_Angeles") ?? TimeZone(secondsFromGMT: 0)!
        return calendar
    }
    private func geminiTokenDay(_ now: Date = Date()) -> String {
        let parts = geminiTokenCalendar().dateComponents([.year, .month, .day], from: now)
        return String(format: "%04d-%02d-%02d", parts.year ?? 0, parts.month ?? 0, parts.day ?? 0)
    }
    private func geminiTokenDayResetAt(_ now: Date = Date()) -> Double {
        let calendar = geminiTokenCalendar()
        return (calendar.date(byAdding: .day, value: 1, to: calendar.startOfDay(for: now)) ?? now.addingTimeInterval(86400)).timeIntervalSince1970
    }
    private func geminiDailyUsage(_ credential: GeminiCredential, adding tokens: Int = 0, now: Date = Date()) -> [String: Any] {
        let defaults = UserDefaults.standard
        let storage = "hbook.gemini.dailyTokens." + credential.id
        let previous = defaults.dictionary(forKey: storage)
        let day = geminiTokenDay(now)
        let sameDay = previous?["day"] as? String == day
        let count = sameDay ? (previous?["tokens"] as? Int ?? 0) : 0
        // Legacy totals contain no dates. Preserve them, and identify the first
        // partial day instead of presenting old usage as today's measured usage.
        let partial = sameDay ? (previous?["partial"] as? Bool ?? false) :
            (previous == nil && defaults.integer(forKey: "hbook.gemini.tokens." + credential.id) > 0)
        let record: [String: Any] = ["day": day, "tokens": max(0, count) + max(0, tokens), "partial": partial]
        defaults.set(record, forKey: storage)
        return record
    }
    private func geminiKeyStatus(_ action: String = "keyStatus", ok: Bool = true, error: String = "") {
        let pool = geminiPool()
        let keys: [[String: Any]] = pool.map { item in
            let daily = geminiDailyUsage(item)
            return ["id": item.id, "label": item.label, "project": item.project,
             "masked": "••••" + String(item.key.suffix(4)),
             "retryAt": geminiCooldown(item), "quotaScope": geminiQuotaScope(item),
             "legacyConfirmedModels": geminiConfirmedLegacyModels(item),
             "tokens": UserDefaults.standard.integer(forKey: "hbook.gemini.tokens." + item.id),
             "dayTokens": daily["tokens"] ?? 0, "dayTokensPartial": daily["partial"] ?? false]
        }
        geminiRespond(["action": action, "ok": ok, "error": error, "hasKey": !pool.isEmpty,
                       "keys": keys, "selectedId": geminiSelected(pool)?.id ?? "",
                       "legacyRetryAt": geminiQuotaGroups()["all"] ?? 0,
                       "tokenDay": geminiTokenDay(), "tokenDayResetAt": geminiTokenDayResetAt()])
    }
    private func handleGeminiEditor(_ packet: [String: Any]) {
        guard let action = packet["action"] as? String else { return }
        switch action {
        case "copyFailureReport":
            // Explicit local UI tap: write only the bounded diagnostic report.
            // This does not read the clipboard, credentials or any remote data.
            let requestID = packet["requestId"] as? String ?? ""
            guard !requestID.isEmpty, requestID.count < 100,
                  let text = packet["text"] as? String, !text.isEmpty, text.utf16.count <= 30000 else { return }
            UIPasteboard.general.string = text
            geminiRespond(["action": "copiedFailureReport", "requestId": requestID, "ok": true])
        case "pasteText":
            // Only the local translation settings page can request this, on a user tap.
            // iOS can require explicit permission to paste from another app.
            let requestID = packet["requestId"] as? String ?? ""
            let field = packet["field"] as? String ?? ""
            let limits = ["epubAISystemPrompt": 30000, "epubAIStylePrompt": 20000,
                          "epubAIBookPrompt": 30000, "epubAIBookDictionary": 500000]
            guard !requestID.isEmpty, requestID.count < 100, let maxLength = limits[field] else { return }
            guard let value = UIPasteboard.general.string, !value.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else {
                geminiRespond(["action": "pasteText", "requestId": requestID, "field": field,
                               "error": "Clipboard không có văn bản hoặc chưa được phép dán."])
                return
            }
            guard value.utf16.count <= maxLength else {
                geminiRespond(["action": "pasteText", "requestId": requestID, "field": field,
                               "error": "Văn bản quá dài. Nội dung cũ được giữ nguyên."])
                return
            }
            geminiRespond(["action": "pasteText", "requestId": requestID, "field": field, "text": value])
        case "keyStatus":
            geminiKeyStatus()
        case "saveKey":
            let key = (packet["key"] as? String ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
            var pool = geminiPool()
            guard (15...200).contains(key.count), !key.contains("\n"), !key.contains("\r"),
                  pool.count < 30, !pool.contains(where: { $0.key == key }) else {
                geminiKeyStatus("savedKey", ok: false, error: "Khóa không hợp lệ, đã tồn tại hoặc danh sách đã đủ 30 khóa.")
                return
            }
            // New credentials require only the API key. Keep existing saved
            // project metadata intact; do not invent a Google project ID.
            var number = 1
            let usedLabels = Set(pool.map { $0.label })
            while usedLabels.contains("API \(number)") { number += 1 }
            let project = geminiRemovedProject(key)
            let item = project.isEmpty
                ? GeminiCredential(id: UUID().uuidString, label: "API \(number)", project: "", key: key)
                : GeminiCredential(id: UUID().uuidString, label: "API \(number)", project: project, key: key)
            pool.append(item)
            let ok = geminiSavePool(pool)
            if ok {
                geminiTransferQuota(from: geminiFingerprint(key), to: geminiQuotaStorageScope(item))
                let now = Date().timeIntervalSince1970
                let next = geminiCooldown(item) <= now ? item :
                    (geminiSelected(pool).flatMap { geminiCooldown($0) <= now ? $0 : nil }
                     ?? pool.first(where: { geminiCooldown($0) <= now }) ?? item)
                UserDefaults.standard.set(next.id, forKey: geminiSelectedPreference)
            }
            geminiKeyStatus("savedKey", ok: ok, error: ok ? "" : "Không lưu được khóa vào Keychain.")
        case "selectKey":
            let id = packet["id"] as? String ?? ""
            guard geminiPool().contains(where: { $0.id == id }) else { return }
            UserDefaults.standard.set(id, forKey: geminiSelectedPreference)
            geminiKeyStatus()
        case "deleteKey":
            var pool = geminiPool()
            guard let id = packet["id"] as? String,
                  let removed = pool.first(where: { $0.id == id }) else {
                geminiKeyStatus("deletedKey", ok: false, error: "Chưa chọn khóa cần xóa.")
                return
            }
            let wasSelected = geminiSelected(pool)?.id == id
            pool.removeAll(where: { $0.id == id })
            let ok = geminiSavePool(pool)
            if ok {
                geminiRemoveKeyState(removed)
                if wasSelected {
                    let now = Date().timeIntervalSince1970
                    if let next = pool.first(where: { geminiCooldown($0) <= now }) ?? pool.first {
                        UserDefaults.standard.set(next.id, forKey: geminiSelectedPreference)
                    } else {
                        UserDefaults.standard.removeObject(forKey: geminiSelectedPreference)
                    }
                }
            }
            geminiKeyStatus("deletedKey", ok: ok, error: ok ? "" : "Không xóa được khóa.")
        case "test":
            let requestID = packet["requestId"] as? String ?? ""
            guard let credential = geminiSelected(geminiPool()),
                  let url = URL(string: "https://generativelanguage.googleapis.com/v1beta/models?pageSize=100") else {
                geminiRespond(["action": "test", "requestId": requestID, "error": "Chưa lưu API key."])
                return
            }
            var req = URLRequest(url: url)
            req.httpMethod = "GET"
            req.timeoutInterval = 20
            req.setValue(credential.key, forHTTPHeaderField: "x-goog-api-key")
            URLSession.shared.dataTask(with: req) { [weak self] data, response, error in
                if let error = error {
                    let ns = error as NSError
                    self?.geminiRespond(["action": "test", "requestId": requestID, "error": "GET models · \(ns.domain) \(ns.code): \(error.localizedDescription.replacingOccurrences(of: credential.key, with: "••••"))"])
                    return
                }
                let status = (response as? HTTPURLResponse)?.statusCode ?? 0
                let json = data.flatMap { try? JSONSerialization.jsonObject(with: $0) as? [String: Any] } ?? [:]
                guard (200...299).contains(status) else {
                    let apiError = json["error"] as? [String: Any] ?? [:]
                    let message = String((apiError["message"] as? String ?? "").replacingOccurrences(of: credential.key, with: "••••").prefix(600))
                    self?.geminiRespond(["action": "test", "requestId": requestID, "error": "\(credential.label) · GET models · HTTP \(status). \(message)"])
                    return
                }
                let models = (json["models"] as? [[String: Any]] ?? []).filter {
                    ($0["supportedGenerationMethods"] as? [String] ?? []).contains("generateContent")
                }.compactMap { $0["name"] as? String }.filter { $0.contains("gemini") && $0.contains("flash") }
                self?.geminiRespond(["action": "test", "requestId": requestID, "ok": true, "models": models, "httpStatus": status, "keyLabel": credential.label])
            }.resume()
        case "cancel":
            let requestID = packet["requestId"] as? String ?? ""
            geminiActiveIDs.remove(requestID)
            geminiActiveTasks.removeValue(forKey: requestID)?.cancel()
            geminiStreamTasks.removeValue(forKey: requestID)?.cancel()
        case "translate":
            let requestID = packet["requestId"] as? String ?? ""
            guard !requestID.isEmpty, requestID.count < 100,
                  let prompt = packet["prompt"] as? String, (1...160_000).contains(prompt.count),
                  let system = packet["system"] as? String, (1...160_000).contains(system.count),
                  let model = packet["model"] as? String,
                  model.range(of: "^gemini-[A-Za-z0-9._-]{1,80}$", options: .regularExpression) != nil else {
                geminiRespond(["action": "translated", "requestId": requestID, "error": "Thông tin chương hoặc model không hợp lệ."])
                return
            }
            let pool = geminiPool()
            guard let selected = geminiSelected(pool) else {
                geminiRespond(["action": "translated", "requestId": requestID, "error": "Chưa có Gemini API key."])
                return
            }
            let sample = packet["sample"] as? Bool ?? false
            // Carry only local credential IDs across a chapter's capacity waits,
            // never secrets. Filter against the current pool, including deletions.
            let capacityHistory = sample ? [] : Array((packet["capacityTriedKeyIDs"] as? [String] ?? []).prefix(30))
            let priorCapacityIDs = Set(capacityHistory).intersection(Set(pool.map { $0.id }))
            var initialCredential = selected
            var initialFallbackNotice = ""
            if !sample && geminiCooldown(selected) > Date().timeIntervalSince1970,
               let next = geminiProjectQuotaFallback(pool, from: selected, attempted: [selected.id],
                                                     model: model, kind: geminiQuotaScope(selected)) {
                initialCredential = next
                initialFallbackNotice = selected.label + " hết quota · " + next.label
            }
            if !sample, geminiCooldown(initialCredential) <= Date().timeIntervalSince1970,
               priorCapacityIDs.contains(initialCredential.id),
               let next = geminiOverloadFallback(pool, from: initialCredential, attempted: priorCapacityIDs, model: model) {
                initialFallbackNotice = initialCredential.label + " đã quá tải · thử " + next.label
                initialCredential = next
            }
            let first = initialCredential
            guard geminiCooldown(first) <= Date().timeIntervalSince1970 else {
                let until = geminiCooldown(first)
                let scope = geminiQuotaScope(first)
                let message = scope == "legacy" ? "Thời hạn tạm dừng chung từ bản cũ; chưa xác định nguyên nhân. Kiểm tra từng dự án trên AI Studio." : scope == "unknown" ? "Chưa xác định dự án của khóa; giữ thời hạn tạm dừng." : scope == "billing" ? "Dự án có lỗi thanh toán rõ ràng; kiểm tra Billing." : "Dự án đang tạm dừng theo hạn mức."
                geminiRespond(["action": "translated", "requestId": requestID, "errorCode": 429,
                               "retryAt": until, "quotaScope": scope,
                               "keyLabel": first.label, "modelUsed": model,
                               "error": message])
                geminiKeyStatus()
                return
            }
            // Unscoped legacy evidence is advisory for a named project after
            // successful generation with this same key and model. The real
            // project cooldown above remains authoritative for every request.
            if geminiLegacyNeedsConfirmation(first, model: model),
               packet["manual"] as? Bool != true {
                geminiRespond(["action": "translated", "requestId": requestID,
                               "error": "Trạng thái cũ: bấm Dịch lại chương một lần để xác nhận khóa và model đang chọn."])
                return
            }
            guard geminiActiveIDs.isEmpty else {
                geminiRespond(["action": "translated", "requestId": requestID, "error": "Đang có yêu cầu dịch khác."])
                return
            }
            // Capacity pauses are handled by the same cancellable request queue.
            geminiActiveIDs.insert(requestID)
            let requestedAt = Date()
            var useFull: Bool
            if #available(iOS 15.0, *) {
                useFull = !sample && packet["transport"] as? String == "full"
            } else {
                useFull = true
            }
            let fast = sample || (packet["fastTranslation"] as? Bool ?? true)
            let baseline = !sample && packet["baseline"] as? Bool == true
            let fragment = !sample && packet["fragment"] as? Bool == true
            var generation: [String: Any] = ["temperature": fragment ? 0.0 : 0.2, "maxOutputTokens": sample ? 2048 : (fragment ? 4096 : 16384)]
            if !sample && packet["structured"] as? Bool == true {
                generation["responseMimeType"] = "application/json"
                generation["responseJsonSchema"] = ["type": "object", "properties": [
                    "translations": ["type": "array", "items": ["type": "object",
                        "properties": ["id": ["type": "integer"], "text": ["type": "string"]],
                        "required": ["id", "text"]]]], "required": ["translations"]]
            }
            // Default lets Gemini choose its own reasoning effort.
            let modernGemini = model.range(of: "^gemini-[3-9]", options: .regularExpression) != nil
            let minimalModels = ["gemini-3.6-flash", "gemini-3.5-flash", "gemini-3.5-flash-lite", "gemini-3-flash-preview", "gemini-3.1-flash-lite"]
            let levels = ["minimal", "low", "medium", "high", "default"]
            var selectedThinkingLevel = (packet["thinkingLevel"] as? String ?? (fast ? "low" : "default")).lowercased()
            if !levels.contains(selectedThinkingLevel) { selectedThinkingLevel = "low" }
            if sample { selectedThinkingLevel = "minimal" }
            else if fragment || baseline { selectedThinkingLevel = "low" }
            if modernGemini {
                if selectedThinkingLevel == "minimal" && !minimalModels.contains(model) { selectedThinkingLevel = "low" }
                if selectedThinkingLevel == "medium" && model == "gemini-3-pro-preview" { selectedThinkingLevel = "low" }
                if selectedThinkingLevel != "default" {
                    generation["thinkingConfig"] = ["thinkingLevel": selectedThinkingLevel.uppercased()]
                }
            } else if ["gemini-2.5-flash", "gemini-2.5-flash-lite"].contains(model) {
                // Gemini 2.5 uses a numeric thinking budget.
                let budgets = ["minimal": 0, "low": 1024, "medium": 4096, "high": 8192]
                if let budget = budgets[selectedThinkingLevel] {
                    generation["thinkingConfig"] = ["thinkingBudget": budget]
                }
            }
            let thinking = generation["thinkingConfig"] as? [String: Any] ?? [:]
            let thinkingMode = (thinking["thinkingLevel"] as? String) ?? ((thinking["thinkingBudget"] as? Int).map { "budget:\($0)" }) ?? "mặc định"
            // The probe uses the known model's lowest supported thinking setting,
            // without the chapter protocol, system prompt or response schema.
            let body: [String: Any] = sample
                ? ["contents": [["role": "user", "parts": [["text": "请将下面这句话翻译成越南语，只输出译文：今天天气很好。"]]]],
                   "generationConfig": generation]
                : ["systemInstruction": ["parts": [["text": system]]],
                   "contents": [["role": "user", "parts": [["text": prompt]]]],
                   "generationConfig": generation]
            guard let bodyData = try? JSONSerialization.data(withJSONObject: body) else {
                geminiActiveIDs.remove(requestID)
                geminiRespond(["action": "translated", "requestId": requestID, "error": "Không tạo được yêu cầu dịch."])
                return
            }
            // Quality reasoning can take longer before the first HTTP bytes.
            // Keep probe and fast-mode deadlines unchanged.
            let requestTimeout: TimeInterval = sample ? 75 : (fast ? 100 : 180)
            var attempted = priorCapacityIDs
            var capacityTriedKeyIDs = priorCapacityIDs
            // At most one transport retry for this request, including all
            // credential/overload branches.
            var networkRetryUsed = false
            var recoveryKind = ""
            var fallbackCount = initialFallbackNotice.isEmpty ? 0 : 1
            var fallbackNotice = initialFallbackNotice
            var selectionBaseline = selected.id
            var capacityWaitSpent: Double = 0
            var capacityWaitSerial = 0
            var dispatchedWaitSerial = 0
            // Accumulate usage across actual network attempts, not SSE chunks.
            // A failed or truncated response can still contain usage metadata.
            var requestCalls = 0
            var usageReports = 0
            var requestTokens = 0
            var requestInputTokens = 0
            var requestOutputTokens = 0
            var requestThoughtTokens = 0
            var requestCachedTokens = 0
            var attemptRows: [[String: Any]] = []
            // A model-wide pause is never shortened by changing credentials.
            // Queue at most 90 seconds total per request and only one actual
            // recovery submission, including transport failures.
            func waitForCapacity(_ credential: GeminiCredential, _ overloadRetry: Bool,
                                 until: Double, recovering: Bool = false) -> Bool {
                let wait = max(0, until - Date().timeIntervalSince1970) + 0.25
                guard !sample, wait.isFinite, capacityWaitSpent + wait <= 90,
                      self.geminiCooldown(credential) <= Date().timeIntervalSince1970 else { return false }
                capacityWaitSpent += wait
                capacityWaitSerial += 1
                let serial = capacityWaitSerial
                if recovering {
                    networkRetryUsed = true
                    recoveryKind = "overload"
                }
                self.geminiRespond(["action": "translationState", "requestId": requestID,
                                    "networkRetry": recovering, "recoveryKind": recoveryKind,
                                    "capacityWaitSerial": serial, "capacityWaitUntil": Date().timeIntervalSince1970 + wait,
                                    "capacityWaitTotalSeconds": Int(ceil(capacityWaitSpent)),
                                    "retryDelaySeconds": Int(ceil(wait)),
                                    "stage": credential.label + " · Model đang nghỉ, sẽ tự tiếp tục"])
                DispatchQueue.main.asyncAfter(deadline: .now() + wait) {
                    guard self.geminiActiveIDs.contains(requestID), capacityWaitSerial == serial else { return }
                    // Do not submit an old queued request after a long app suspension.
                    guard Date().timeIntervalSince(requestedAt) < (fast ? 390 : 510) else {
                        self.geminiActiveTasks.removeValue(forKey: requestID)?.cancel()
                        self.geminiStreamTasks.removeValue(forKey: requestID)?.cancel()
                        self.geminiActiveIDs.remove(requestID)
                        self.geminiRespond(["action": "translated", "requestId": requestID,
                                            "error": "Lượt chờ đã hết hạn. Chưa gửi yêu cầu mới.",
                                            "keyLabel": credential.label, "modelUsed": model])
                        return
                    }
                    // Honor an explicit selection made while waiting. Recheck quota and capacity
                    // before sending, including any legacy/shared restrictions.
                    var next = credential
                    if self.geminiCooldown(credential) <= Date().timeIntervalSince1970,
                       let chosen = self.geminiSelected(self.geminiPool()),
                       chosen.id != selectionBaseline, chosen.id != credential.id {
                        next = chosen
                        selectionBaseline = chosen.id
                        fallbackCount += 1
                        fallbackNotice = "Đã chọn " + chosen.label
                    }
                    requestGemini(next, overloadRetry)
                }
                return true
            }
            func requestGemini(_ credential: GeminiCredential, _ overloadRetry: Bool) {
                guard self.geminiActiveIDs.contains(requestID) else { return }
                guard self.geminiPool().contains(where: { $0.id == credential.id }) else {
                    let now = Date().timeIntervalSince1970
                    if !sample, let next = self.geminiPool().first(where: {
                        !attempted.contains($0.id) && self.geminiCooldown($0) <= now &&
                        !self.geminiLegacyNeedsConfirmation($0, model: model)
                    }) {
                        fallbackCount += 1
                        fallbackNotice = credential.label + " đã xóa · " + next.label
                        requestGemini(next, false)
                        return
                    }
                    self.geminiActiveTasks.removeValue(forKey: requestID)?.cancel()
                    self.geminiStreamTasks.removeValue(forKey: requestID)?.cancel()
                    self.geminiActiveIDs.remove(requestID)
                    self.geminiRespond(["action": "translated", "requestId": requestID,
                                        "error": "API đã xóa. Không còn khóa khả dụng."])
                    return
                }
                // Re-check the authoritative quota immediately before a delayed retry.
                let quotaUntil = self.geminiCooldown(credential)
                let capacityUntil = self.geminiOverloadUntil(model)
                let now = Date().timeIntervalSince1970
                if quotaUntil <= now, capacityUntil > now,
                   waitForCapacity(credential, overloadRetry, until: capacityUntil) { return }
                if max(quotaUntil, capacityUntil) > now {
                    self.geminiActiveTasks.removeValue(forKey: requestID)?.cancel()
                    self.geminiStreamTasks.removeValue(forKey: requestID)?.cancel()
                    self.geminiActiveIDs.remove(requestID)
                    let quota = quotaUntil > now
                    self.geminiRespond(["action": "translated", "requestId": requestID,
                                        "errorCode": quota ? 429 : 503, "retryAt": quota ? quotaUntil : capacityUntil,
                                        "quotaScope": quota ? self.geminiQuotaScope(credential) : "",
                                        "keyLabel": credential.label, "modelUsed": model, "capacityPaused": !quota,
                                        "error": quota ? "API đang tạm dừng theo hạn mức." : "Gemini tạm quá tải. Model đang nghỉ; chưa gửi yêu cầu mới."])
                    self.geminiKeyStatus()
                    return
                }
                if self.geminiLegacyNeedsConfirmation(credential, model: model),
                   packet["manual"] as? Bool != true {
                    self.geminiActiveTasks.removeValue(forKey: requestID)?.cancel()
                    self.geminiStreamTasks.removeValue(forKey: requestID)?.cancel()
                    self.geminiActiveIDs.remove(requestID)
                    self.geminiRespond(["action": "translated", "requestId": requestID,
                                        "error": "Trạng thái cũ: bấm Dịch lại chương một lần để xác nhận khóa và model đang chọn.",
                                        "keyLabel": credential.label, "modelUsed": model])
                    return
                }
                attempted.insert(credential.id)
                requestCalls += 1
                let resumedSerial = capacityWaitSerial > dispatchedWaitSerial ? capacityWaitSerial : 0
                dispatchedWaitSerial = capacityWaitSerial
                let transport = useFull ? "full" : "stream"
                self.geminiRespond(["action": "translationState", "requestId": requestID,
                                    "capacityResumedSerial": resumedSerial,
                                    "fallbackCount": fallbackCount, "fallbackNotice": fallbackNotice,
                                    "stage": credential.label + " · " + (useFull ? "POST · chờ bản dịch hoàn chỉnh" : "POST SSE · chờ HTTP") + " · " + thinkingMode])
                let attemptStartedAt = Date()
                var responseHandled = false
                func handleResponse(_ data: Data?, _ response: URLResponse?, _ error: Error?) {
                    DispatchQueue.main.async { [weak self] in
                        guard let self = self, self.geminiActiveIDs.contains(requestID) else { return }
                        guard !responseHandled else { return }
                        responseHandled = true
                        let http = response as? HTTPURLResponse
                        let httpStatus = http?.statusCode ?? 0
                        let json = data.flatMap { bytes -> [String: Any]? in
                            guard bytes.count < 2_000_000 else { return nil }
                            return (try? JSONSerialization.jsonObject(with: bytes)) as? [String: Any]
                        } ?? [:]
                        let apiError = json["error"] as? [String: Any] ?? [:]
                        let message = apiError["message"] as? String ?? ""
                        // SSE may carry a structured provider error despite HTTP 200.
                        // Preserve real non-2xx HTTP statuses; never infer quota from text.
                        let embeddedCode = apiError["code"] as? Int ?? 0
                        let status = (200...299).contains(httpStatus) && (400...599).contains(embeddedCode) ? embeddedCode : httpStatus
                        let attemptCandidate = (json["candidates"] as? [[String: Any]])?.first ?? [:]
                        var attemptRow: [String: Any] = [
                            "keyLabel": credential.label, "httpStatus": status,
                            "finishReason": attemptCandidate["finishReason"] as? String ?? "",
                            "usageKnown": false, "elapsedMs": Int(Date().timeIntervalSince(attemptStartedAt) * 1000)
                        ]
                        if let usage = json["usageMetadata"] as? [String: Any], !usage.isEmpty {
                            let input = max(0, usage["promptTokenCount"] as? Int ?? 0)
                            let output = max(0, usage["candidatesTokenCount"] as? Int ?? 0)
                            let thoughts = max(0, usage["thoughtsTokenCount"] as? Int ?? 0)
                            let cached = max(0, usage["cachedContentTokenCount"] as? Int ?? 0)
                            let tokens = max(0, usage["totalTokenCount"] as? Int ?? (input + output + thoughts))
                            usageReports += 1
                            requestInputTokens += input
                            requestOutputTokens += output
                            requestThoughtTokens += thoughts
                            requestCachedTokens += cached
                            requestTokens += tokens
                            attemptRow["usageKnown"] = true
                            attemptRow["tokens"] = tokens
                            attemptRow["inputTokens"] = input
                            attemptRow["outputTokens"] = output
                            attemptRow["thoughtTokens"] = thoughts
                            attemptRow["cachedTokens"] = cached
                            if self.geminiPool().contains(where: { $0.id == credential.id }) {
                                let usageKey = "hbook.gemini.tokens." + credential.id
                                _ = self.geminiDailyUsage(credential, adding: tokens)
                                UserDefaults.standard.set(UserDefaults.standard.integer(forKey: usageKey) + tokens, forKey: usageKey)
                            }
                        }
                        attemptRows.append(attemptRow)
                        func finish(_ result: [String: Any]) {
                            self.geminiActiveTasks.removeValue(forKey: requestID)
                            self.geminiStreamTasks.removeValue(forKey: requestID)
                            self.geminiActiveIDs.remove(requestID)
                            var payload = result
                            payload["action"] = "translated"
                            payload["requestId"] = requestID
                            payload["httpStatus"] = status
                            payload["transportHTTPStatus"] = httpStatus
                            payload["modelUsed"] = model
                            payload["keyLabel"] = credential.label
                            payload["elapsedSeconds"] = Int(Date().timeIntervalSince(requestedAt))
                            payload["networkRetried"] = networkRetryUsed
                            payload["recoveryKind"] = recoveryKind
                            payload["fallbackCount"] = fallbackCount
                            payload["fallbackNotice"] = fallbackNotice
                            payload["capacityTriedKeyIDs"] = Array(capacityTriedKeyIDs).sorted()
                            payload["apiCalls"] = requestCalls
                            payload["usageReports"] = usageReports
                            payload["attempts"] = attemptRows
                            payload["tokens"] = requestTokens
                            payload["inputTokens"] = requestInputTokens
                            payload["outputTokens"] = requestOutputTokens
                            payload["thoughtTokens"] = requestThoughtTokens
                            payload["cachedTokens"] = requestCachedTokens
                            payload["thinkingMode"] = thinkingMode
                            if payload["error"] != nil && usageReports > 0 { self.geminiKeyStatus() }
                            self.geminiRespond(payload)
                        }
                        func fail(_ message: String, code: Int = 0) {
                            finish(["errorCode": code, "error": String(message.replacingOccurrences(of: credential.key, with: "••••").prefix(900))])
                        }
                        // One shared recovery budget for transport, incomplete SSE
                        // and capacity errors. Transport recovery retains the credential;
                        // capacity may try one alternate with the same model and body.
                        func recoverIncompleteStream() -> Bool {
                            guard !sample, !useFull, !networkRetryUsed,
                                  self.geminiCooldown(credential) <= Date().timeIntervalSince1970 else { return false }
                            networkRetryUsed = true
                            recoveryKind = "stream"
                            useFull = true
                            self.geminiRespond(["action": "translationState", "requestId": requestID,
                                                "networkRetry": true, "recoveryKind": recoveryKind,
                                                "stage": credential.label + " · Streaming bị ngắt, thử Non-streaming 1/1"])
                            DispatchQueue.main.asyncAfter(deadline: .now() + 2) {
                                guard self.geminiActiveIDs.contains(requestID) else { return }
                                requestGemini(credential, overloadRetry)
                            }
                            return true
                        }
                        // If quota/payment headers were already received, honor them
                        // even when reading the error body itself lost connection.
                        if let error = error, status != 402 && status != 429 && status != 503 && status != 504 {
                            let ns = error as NSError
                            if !sample && !networkRetryUsed &&
                                ns.domain == NSURLErrorDomain &&
                                (ns.code == NSURLErrorNetworkConnectionLost || ns.code == NSURLErrorTimedOut) &&
                                (status == 0 || (200...299).contains(status)) &&
                                self.geminiCooldown(credential) <= Date().timeIntervalSince1970 {
                                if (200...299).contains(status) && recoverIncompleteStream() { return }
                                networkRetryUsed = true
                                recoveryKind = "network"
                                let retryReason = ns.code == NSURLErrorTimedOut ? "Hết thời gian chờ" : "Mất kết nối"
                                self.geminiRespond(["action": "translationState", "requestId": requestID,
                                                    "networkRetry": true,
                                                    "stage": credential.label + " · " + retryReason + ", thử lại 1/1"])
                                DispatchQueue.main.asyncAfter(deadline: .now() + 2) {
                                    guard self.geminiActiveIDs.contains(requestID) else { return }
                                    requestGemini(credential, overloadRetry)
                                }
                                return
                            }
                            fail("Kết nối Gemini (\(ns.domain) \(ns.code)): \(error.localizedDescription)", code: status)
                            return
                        }
                        self.geminiRespond(["action": "translationState", "requestId": requestID,
                                            "stage": "HTTP \(status) · xử lý kết quả"])
                        switch status {
                        case 402, 429:
                            // Record the actual quota before considering an eligible distinct project.
                            // Billing, shared and unknown-scope limits always stop.
                            let details = apiError["details"] as? [[String: Any]] ?? []
                            let kind = self.geminiQuotaKind(status, message: message, details: details)
                            let delay = self.geminiQuotaDelay(kind: kind, retryAfter: http?.value(forHTTPHeaderField: "Retry-After"), details: details)
                            let resolved = self.geminiLearnProject(credential, details: details)
                            self.geminiMarkQuota(resolved, seconds: delay, kind: kind)
                            self.geminiProjectQuotaEvidence(resolved, details: details, kind: kind)
                            self.geminiKeyStatus()
                            let scope = self.geminiQuotaScope(resolved)
                            if !sample && status == 429,
                               let next = self.geminiProjectQuotaFallback(self.geminiPool(), from: resolved,
                                                                          attempted: attempted, model: model, kind: kind) {
                                fallbackCount += 1
                                fallbackNotice = credential.label + " hết quota · " + next.label
                                requestGemini(next, false)
                                return
                            }
                            let label = kind == "payment" ? "Lỗi thanh toán được Google xác nhận; kiểm tra Billing." : kind == "daily" ? "Chạm hạn mức ngày." : kind == "minute" ? "Chạm hạn mức theo phút." : "Chạm hạn mức API; chưa rõ loại."
                            let safe = String(message.replacingOccurrences(of: credential.key, with: "••••").prefix(650))
                            finish(["errorCode": status, "retryAt": self.geminiCooldown(resolved), "quotaScope": scope, "quotaKind": kind,
                                    "error": "HTTP \(status): \(label)" + (safe.isEmpty ? "" : "\nGoogle: " + safe)])
                            return
                        case 503, 504:
                            capacityTriedKeyIDs.insert(credential.id)
                            let details = apiError["details"] as? [[String: Any]] ?? []
                            let canRetry = !sample && !overloadRetry && !networkRetryUsed
                            let retryAfter = http?.value(forHTTPHeaderField: "Retry-After")
                            let providerDirectedWait = !(retryAfter ?? "").trimmingCharacters(in: .whitespacesAndNewlines).isEmpty ||
                                details.contains(where: { $0["retryDelay"] != nil })
                            // Try one eligible alternate immediately before creating a
                            // local model pause. Never bypass a provider-directed wait.
                            if canRetry && !providerDirectedWait,
                               let next = self.geminiOverloadFallback(self.geminiPool(), from: credential,
                                                                     attempted: attempted, model: model) {
                                networkRetryUsed = true
                                recoveryKind = "overload"
                                fallbackCount += 1
                                fallbackNotice = credential.label + " quá tải · thử " + next.label
                                self.geminiActiveTasks.removeValue(forKey: requestID)?.cancel()
                                self.geminiStreamTasks.removeValue(forKey: requestID)?.cancel()
                                self.geminiRespond(["action": "translationState", "requestId": requestID,
                                                    "networkRetry": true, "recoveryKind": recoveryKind,
                                                    "fallbackCount": fallbackCount, "fallbackNotice": fallbackNotice,
                                                    "stage": "Gemini quá tải · đang thử " + next.label])
                                requestGemini(next, true)
                                return
                            }
                            let until = self.geminiRecordOverload(model, retryAfter: http?.value(forHTTPHeaderField: "Retry-After"),
                                                                  details: details, final: !canRetry)
                            if !sample && !overloadRetry && !networkRetryUsed,
                               waitForCapacity(credential, true, until: until, recovering: true) { return }
                            // If the recovery budget is spent or the provider asks
                            // for a longer wait, stop and keep the model pause.
                            let finalUntil = canRetry
                                ? self.geminiRecordOverload(model, retryAfter: http?.value(forHTTPHeaderField: "Retry-After"), details: details, final: true)
                                : until
                            finish(["errorCode": status, "retryAt": finalUntil,
                                    "error": "Gemini tạm quá tải (HTTP \(status)). Model tạm nghỉ."])
                            return
                        case 401:
                            break
                        case 403:
                            fail("HTTP 403: Gemini từ chối quyền truy cập. \(message)", code: status)
                            return
                        default:
                            break
                        }
                        // Learn trusted metadata from ordinary failed requests as well,
                        // without sending any extra probe or exposing the raw key.
                        if !(200...299).contains(status) {
                            _ = self.geminiLearnProject(credential, details: apiError["details"] as? [[String: Any]] ?? [])
                        }
                        let invalidKey = status == 401 || (status == 400 && (message.lowercased().contains("api key") || String(describing: apiError["details"] ?? "").contains("API_KEY_INVALID")))
                        if invalidKey {
                            if sample {
                                fail("HTTP \(status): Khóa đang chọn không hợp lệ. \(message)", code: status)
                                return
                            }
                            if let next = self.geminiPool().first(where: { !attempted.contains($0.id) && self.geminiCooldown($0) <= Date().timeIntervalSince1970 && !self.geminiLegacyNeedsConfirmation($0, model: model) }) {
                                requestGemini(next, false); return
                            }
                            fail("Không còn khóa Gemini hợp lệ.", code: 401); return
                        }
                        guard (200...299).contains(status) else {
                            fail("HTTP \(status): \(message.replacingOccurrences(of: credential.key, with: "••••"))", code: status); return
                        }
                        let feedback = json["promptFeedback"] as? [String: Any] ?? [:]
                        let block = feedback["blockReason"] as? String ?? ""
                        guard apiError.isEmpty, block.isEmpty || block == "BLOCK_REASON_UNSPECIFIED" else {
                            fail("Gemini trả lỗi hoặc chặn nội dung. " + block); return
                        }
                        guard let candidate = (json["candidates"] as? [[String: Any]])?.first else {
                            if recoverIncompleteStream() { return }
                            fail("HTTP \(status): Gemini không trả nội dung."); return
                        }
                        let reason = candidate["finishReason"] as? String ?? ""
                        guard reason == "STOP" else {
                            if (reason.isEmpty || reason == "FINISH_REASON_UNSPECIFIED") && recoverIncompleteStream() { return }
                            if reason == "MAX_TOKENS" {
                                finish(["finishReason": reason, "error": "Bản dịch vượt giới hạn token đầu ra. Không lưu bản bị cắt."])
                                return
                            }
                            fail("Bản dịch chưa hoàn thành (\(reason.isEmpty ? "mất kết nối" : reason)). Không lưu."); return
                        }
                        let content = candidate["content"] as? [String: Any] ?? [:]
                        let parts = content["parts"] as? [[String: Any]] ?? []
                        let result = parts.filter { ($0["thought"] as? Bool) != true }.compactMap { $0["text"] as? String }.joined()
                        guard !result.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty, result.count <= 200_000 else {
                            fail("Bản dịch trống hoặc quá lớn."); return
                        }
                        // Only a finished response can confirm a usable key/model.
                        if self.geminiPool().contains(where: { $0.id == credential.id }) {
                            let currentSelection = UserDefaults.standard.string(forKey: self.geminiSelectedPreference)
                            if currentSelection == nil || currentSelection == selectionBaseline {
                                UserDefaults.standard.set(credential.id, forKey: self.geminiSelectedPreference)
                            }
                            self.geminiConfirmLegacyAfterSuccess(credential, model: model)
                        }
                        // Publish confirmation before JS completes the chapter and schedules prefetch.
                        self.geminiKeyStatus()
                        finish(["modelUsed": model, "transport": transport, "text": result, "finishReason": reason,
                                "keyLabel": credential.label, "thinkingMode": thinkingMode, "elapsedSeconds": Int(Date().timeIntervalSince(requestedAt))])
                    }
                }
                let endpoint = "https://generativelanguage.googleapis.com/v1beta/models/\(model)"
                if #available(iOS 15.0, *), !useFull {
                    guard let url = URL(string: endpoint + ":streamGenerateContent?alt=sse") else { return }
                    var request = URLRequest(url: url)
                    request.httpMethod = "POST"
                    request.httpBody = bodyData
                    request.timeoutInterval = requestTimeout
                    request.setValue("application/json", forHTTPHeaderField: "Content-Type")
                    request.setValue("text/event-stream", forHTTPHeaderField: "Accept")
                    request.setValue(credential.key, forHTTPHeaderField: "x-goog-api-key")
                    self.geminiStreamTasks[requestID] = Task { [weak self] in
                        var upstreamResponse: URLResponse?
                        do {
                            let (bytes, response) = try await URLSession.shared.bytes(for: request)
                            upstreamResponse = response
                            let status = (response as? HTTPURLResponse)?.statusCode ?? 0
                            self?.geminiRespond(["action": "translationState", "requestId": requestID,
                                                 "stage": "HTTP \(status) · chờ nội dung"])
                            if !(200...299).contains(status) {
                                var body = Data()
                                for try await byte in bytes {
                                    if body.count >= 65536 { break }
                                    body.append(byte)
                                }
                                handleResponse(body, response, nil); return
                            }
                            // A JSON response may be delivered without SSE framing. Parse it directly.
                            if let mime = response.mimeType?.lowercased(), mime == "application/json" {
                                var jsonBody = Data()
                                for try await byte in bytes {
                                    try Task.checkCancellation()
                                    guard jsonBody.count < 2_000_000 else { throw URLError(.dataLengthExceedsMaximum) }
                                    jsonBody.append(byte)
                                }
                                handleResponse(jsonBody, response, nil); return
                            }
                            var combined = "", reason = ""
                            var events = 0
                            var usage: [String: Any] = [:]
                            var feedback: [String: Any] = [:]
                            var lastPreview = Date.distantPast
                            for try await line in bytes.lines {
                                try Task.checkCancellation()
                                guard line.hasPrefix("data:") else { continue }
                                let raw = String(line.dropFirst(5)).trimmingCharacters(in: .whitespaces)
                                guard raw != "[DONE]", let data = raw.data(using: .utf8),
                                      let event = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any] else { continue }
                                events += 1
                                // Do not mistake a provider error inside the stream for a
                                // truncated successful answer; route its real status normally.
                                if let error = event["error"] as? [String: Any], !error.isEmpty {
                                    handleResponse(try JSONSerialization.data(withJSONObject: ["error": error]), response, nil)
                                    return
                                }
                                if let value = event["promptFeedback"] as? [String: Any] { feedback = value }
                                if let meta = event["usageMetadata"] as? [String: Any] { usage = meta }
                                if let candidate = (event["candidates"] as? [[String: Any]])?.first {
                                    if let finished = candidate["finishReason"] as? String { reason = finished }
                                    let content = candidate["content"] as? [String: Any] ?? [:]
                                    let parts = content["parts"] as? [[String: Any]] ?? []
                                    combined += parts.filter { ($0["thought"] as? Bool) != true }.compactMap { $0["text"] as? String }.joined()
                                }
                                if combined.count > 200_000 { throw URLError(.dataLengthExceedsMaximum) }
                                if Date().timeIntervalSince(lastPreview) >= 0.6 {
                                    lastPreview = Date()
                                    self?.geminiRespond(["action": "translationProgress", "requestId": requestID,
                                                         "received": combined.count, "preview": String(combined.prefix(16000)),
                                                         "stage": "HTTP \(status) · \(events) sự kiện SSE"])
                                }
                            }
                            let merged: [String: Any] = [
                                "candidates": [["finishReason": reason, "content": ["parts": [["text": combined]]]]],
                                "usageMetadata": usage,
                                "promptFeedback": feedback
                            ]
                            handleResponse(try JSONSerialization.data(withJSONObject: merged), response, nil)
                        } catch {
                            // Keep the HTTP status even if the connection fails after the headers.
                            handleResponse(nil, upstreamResponse, error)
                        }
                    }
                } else {
                    guard let url = URL(string: endpoint + ":generateContent") else { return }
                    var request = URLRequest(url: url)
                    request.httpMethod = "POST"
                    request.httpBody = bodyData
                    request.timeoutInterval = requestTimeout
                    request.setValue("application/json", forHTTPHeaderField: "Content-Type")
                    request.setValue("application/json", forHTTPHeaderField: "Accept")
                    request.setValue(credential.key, forHTTPHeaderField: "x-goog-api-key")
                    let task = URLSession.shared.dataTask(with: request, completionHandler: handleResponse)
                    self.geminiActiveTasks[requestID] = task
                    task.resume()
                }
            }
            requestGemini(first, false)
        default: break
        }
    }

    // Ordinary public HTML, no private API, font decoding or access bypass.
    private func fanqiePublicURL(_ input: String) -> URL? {
        guard input.count <= 4096, let url = URL(string: input), url.scheme == "https",
              let host = url.host?.lowercased(), url.user == nil, url.password == nil, url.port == nil,
              url.fragment == nil,
              host.range(of: "^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\\.)+[a-z][a-z0-9-]*$", options: .regularExpression) != nil,
              host.range(of: "\\.(localhost|local|lan|home|internal|onion)$", options: .regularExpression) == nil else { return nil }
        return url
    }
    private func fanqieReply(_ payload: [String: Any]) {
        guard let data = try? JSONSerialization.data(withJSONObject: payload) else { return }
        let encoded = data.base64EncodedString()
        DispatchQueue.main.async { [weak self] in
            self?.reader?.evaluateJavaScript("window.HbookEpub?.receiveFanqie('\(encoded)')", completionHandler: nil)
        }
    }
    // Retry-After is authoritative for public source errors, including HTTP 429.
    // Supply an absolute millisecond timestamp to the reader without retrying here.
    private func publicPageRetryAt(_ http: HTTPURLResponse) -> Double {
        guard let raw = http.value(forHTTPHeaderField: "Retry-After")?.trimmingCharacters(in: .whitespacesAndNewlines), !raw.isEmpty else { return 0 }
        if let seconds = Double(raw), seconds.isFinite, seconds >= 0 {
            let deadline = (Date().timeIntervalSince1970 + seconds) * 1000
            return deadline.isFinite ? deadline : 0
        }
        let formatter = DateFormatter()
        formatter.locale = Locale(identifier: "en_US_POSIX")
        formatter.timeZone = TimeZone(secondsFromGMT: 0)
        formatter.dateFormat = "EEE, dd MMM yyyy HH:mm:ss zzz"
        return formatter.date(from: raw).map { $0.timeIntervalSince1970 * 1000 } ?? 0
    }
    private func handleFanqie(_ packet: [String: Any]) {
        guard let action = packet["action"] as? String, let link = packet["url"] as? String,
              let url = fanqiePublicURL(link) else { return }
        if action == "open" {
            UIApplication.shared.open(url, options: [:], completionHandler: nil)
            return
        }
        guard action == "fetch", let id = packet["requestId"] as? String, !id.isEmpty, id.count < 100 else { return }
        var request = URLRequest(url: url)
        request.httpMethod = "GET"
        request.timeoutInterval = 25
        request.setValue("text/html", forHTTPHeaderField: "Accept")
        let config = URLSessionConfiguration.ephemeral
        config.httpShouldSetCookies = false
        config.httpCookieStorage = nil
        config.urlCredentialStorage = nil
        let session = URLSession(configuration: config, delegate: HbookPublicPageDelegate(), delegateQueue: nil)
        session.dataTask(with: request) { [weak self] data, response, error in
            defer { session.finishTasksAndInvalidate() }
            guard let self = self else { return }
            func fail(_ message: String) { self.fanqieReply(["requestId": id, "error": message]) }
            if error != nil { fail("Không kết nối được trang nguồn. Hãy thử lại hoặc mở trang gốc."); return }
            guard let http = response as? HTTPURLResponse, http.statusCode == 200,
                  let final = http.url, self.fanqiePublicURL(final.absoluteString) == url else {
                let http = response as? HTTPURLResponse
                let status = http?.statusCode ?? 0
                let retryAt = http.map { self.publicPageRetryAt($0) } ?? 0
                self.fanqieReply(["requestId": id, "error": "Trang nguồn không trả trang công khai (HTTP \(status)).", "httpStatus": status, "retryAt": retryAt])
                return
            }
            guard let data = data, data.count <= 5_000_000,
                  let html = String(data: data, encoding: .utf8), !html.isEmpty else {
                fail("Không nhận được HTML Unicode hợp lệ."); return
            }
            self.fanqieReply(["requestId": id, "html": html])
        }.resume()
    }

    // The trusted reader mediates all extension requests. No cookie jar, credentials,
    // private schemes, arbitrary headers or automatic redirects are exposed.
    private func extensionReply(_ payload: [String: Any]) {
        guard let data = try? JSONSerialization.data(withJSONObject: payload) else { return }
        let token = data.base64EncodedString()
        DispatchQueue.main.async { [weak self] in
            self?.reader?.evaluateJavaScript("window.HbookExtensions?.receive('\(token)')", completionHandler: nil)
        }
    }
    private func handleExtension(_ packet: [String: Any]) {
        guard let action = packet["action"] as? String else { return }
        if action == "pick" {
            guard presentedViewController == nil else { return }
            selectingExtension = true
            let picker = UIDocumentPickerViewController(forOpeningContentTypes: [.zip, .data], asCopy: true)
            picker.delegate = self
            picker.allowsMultipleSelection = false
            present(picker, animated: true)
            return
        }
        guard action == "fetch", let id = packet["requestId"] as? String,
              !id.isEmpty, id.count < 100 else { return }
        func fail(_ message: String) { extensionReply(["requestId": id, "error": message]) }
        guard let link = packet["url"] as? String, let url = fanqiePublicURL(link),
              let method = packet["method"] as? String, ["GET", "POST"].contains(method) else {
            fail("Liên kết hoặc phương thức không được hỗ trợ."); return
        }
        let body = packet["body"] as? String ?? ""
        guard body.utf8.count <= 65_536 else { fail("Nội dung yêu cầu quá lớn."); return }
        let allowed = Set(["accept", "accept-language", "content-type", "referer", "origin", "x-requested-with", "user-agent"])
        var request = URLRequest(url: url)
        request.httpMethod = method
        request.timeoutInterval = 25
        if method == "POST" { request.httpBody = Data(body.utf8) }
        let headers = packet["headers"] as? [String: String] ?? [:]
        for (key, value) in headers {
            guard allowed.contains(key.lowercased()), value.utf8.count <= 2048,
                  !value.contains("\r"), !value.contains("\n") else {
                fail("Header của extension không được hỗ trợ."); return
            }
            request.setValue(value, forHTTPHeaderField: key)
        }
        let config = URLSessionConfiguration.ephemeral
        config.httpShouldSetCookies = false
        config.httpCookieStorage = nil
        config.urlCredentialStorage = nil
        let session = URLSession(configuration: config, delegate: HbookPublicPageDelegate(), delegateQueue: nil)
        session.dataTask(with: request) { [weak self] data, response, error in
            defer { session.finishTasksAndInvalidate() }
            guard let self = self else { return }
            guard error == nil, let http = response as? HTTPURLResponse,
                  let final = http.url, self.fanqiePublicURL(final.absoluteString) == url else {
                self.extensionReply(["requestId": id, "error": "Không kết nối được website nguồn."]); return
            }
            let bytes = data ?? Data()
            guard bytes.count <= 5_000_000 else {
                self.extensionReply(["requestId": id, "error": "Dữ liệu nguồn quá lớn."]); return
            }
            var publicHeaders: [String: String] = [:]
            for field in ["Content-Type", "Retry-After"] {
                if let value = http.value(forHTTPHeaderField: field) { publicHeaders[field.lowercased()] = value }
            }
            self.extensionReply(["requestId": id, "url": final.absoluteString,
                "status": http.statusCode, "retryAt": self.publicPageRetryAt(http),
                "headers": publicHeaders, "data": bytes.base64EncodedString()])
        }.resume()
    }

    private var opdsSessions: [String: URLSession] = [:]
    private func opdsReply(_ payload: [String: Any]) {
        guard let data = try? JSONSerialization.data(withJSONObject: payload) else { return }
        let token = data.base64EncodedString()
        DispatchQueue.main.async { [weak self] in
            self?.reader?.evaluateJavaScript("window.HbookOPDS?.receive('\(token)')", completionHandler: nil)
        }
    }
    private func handleOPDS(_ packet: [String: Any]) {
        guard let action = packet["action"] as? String,
              let id = packet["requestId"] as? String, !id.isEmpty, id.count < 120 else { return }
        if action == "cancel" { opdsSessions.removeValue(forKey: id)?.invalidateAndCancel(); return }
        func fail(_ message: String) { opdsReply(["requestId": id, "error": message]) }
        guard ["feed", "download"].contains(action),
              let link = packet["url"] as? String, let url = HbookOPDSTransfer.publicURL(link) else {
            fail("Đường dẫn OPDS phải là HTTPS hợp lệ."); return
        }
        guard opdsSessions.count < 4, opdsSessions[id] == nil else { fail("Đang có nhiều lượt tải OPDS. Hãy chờ lượt hiện tại."); return }
        let downloading = action == "download"
        let transfer = HbookOPDSTransfer(limit: downloading ? 24 * 1024 * 1024 : 5_000_000)
        transfer.completion = { [weak self] data, http, error in
            DispatchQueue.main.async {
                guard let self = self, self.opdsSessions.removeValue(forKey: id) != nil else { return }
                if let error = error { self.opdsReply(["requestId": id, "error": error]); return }
                guard let http = http, http.statusCode == 200 else {
                    self.opdsReply(["requestId": id, "error": "Nguồn OPDS trả HTTP \(http?.statusCode ?? 0)."]); return
                }
                if downloading {
                    guard data.count >= 100, data.starts(with: [0x50, 0x4b, 0x03, 0x04]), let folder = self.epubFolder else {
                        self.opdsReply(["requestId": id, "error": "Nguồn chưa trả tệp EPUB. Kiểm tra quyền chia sẻ công khai; liên kết có thể đang trả trang đăng nhập hoặc xác nhận tải."]); return
                    }
                    let fileID = "opds-" + UUID().uuidString.lowercased()
                    do {
                        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
                        guard let path = self.epubPath(fileID) else { throw CocoaError(.fileWriteInvalidFileName) }
                        try data.write(to: path, options: .atomic)
                        self.opdsReply(["requestId": id, "fileId": fileID, "size": data.count])
                    } catch { self.opdsReply(["requestId": id, "error": "Không đủ bộ nhớ hoặc không ghi được EPUB trên máy."]) }
                } else {
                    self.opdsReply(["requestId": id, "status": http.statusCode,
                                    "url": http.url?.absoluteString ?? link, "data": data.base64EncodedString()])
                }
            }
        }
        let configuration = URLSessionConfiguration.ephemeral
        configuration.httpShouldSetCookies = false
        configuration.httpCookieStorage = nil
        configuration.urlCredentialStorage = nil
        configuration.requestCachePolicy = .reloadIgnoringLocalCacheData
        configuration.timeoutIntervalForRequest = 40
        configuration.timeoutIntervalForResource = downloading ? 150 : 55
        let session = URLSession(configuration: configuration, delegate: transfer, delegateQueue: nil)
        opdsSessions[id] = session
        var request = URLRequest(url: url)
        request.setValue(downloading ? "application/epub+zip, application/octet-stream" : "application/atom+xml, application/opds+json, application/xml, text/xml", forHTTPHeaderField: "Accept")
        session.dataTask(with: request).resume()
    }

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        // Sandboxed extension frames cannot invoke any of the reader bridges.
        if message.webView === reader && !message.frameInfo.isMainFrame { return }
        if message.name == "hbookOpds" {
            guard message.webView === reader, message.frameInfo.isMainFrame,
                  let payload = message.body as? [String: Any] else { return }
            handleOPDS(payload); return
        }
        if message.name == "hbookExtension" {
            guard message.webView === reader, message.frameInfo.isMainFrame,
                  let payload = message.body as? [String: Any] else { return }
            handleExtension(payload)
            return
        }
        if message.name == "hbookFanqie" {
            guard message.webView === reader, message.frameInfo.isMainFrame, let payload = message.body as? [String: Any] else { return }
            handleFanqie(payload)
            return
        }
        if message.name == "hbookGemini" {
            guard message.webView === reader, message.frameInfo.isMainFrame,
                  let payload = message.body as? [String: Any] else { return }
            handleGeminiEditor(payload)
            return
        }
        if message.name == "hbookEpub" {
            guard message.webView === reader, let payload = message.body as? [String: Any] else { return }
            epubMessage(payload)
            return
        }
        if message.name == "autoCover" {
            guard message.webView === chapterBrowser,
                  ["webtruyendich.com", "www.webtruyendich.com",
                   "truyendichai.top", "www.truyendichai.top"].contains(message.frameInfo.securityOrigin.host),
                  let payload = message.body as? [String: Any],
                  let slug = payload["novelSlug"] as? String,
                  let urlString = payload["coverUrl"] as? String else { return }
            let source = ["truyendichai.top", "www.truyendichai.top"].contains(message.frameInfo.securityOrigin.host) ?
                "truyendichai:" : "webtruyendich:"
            fetchNovelCover(slug: source + slug, urlString: urlString)
            return
        }
        if message.name == "vibookStorage" {
            guard message.webView === reader, let payload = message.body as? [String: Any] else { return }
            persistReaderValue(payload)
            return
        }
        if message.name == "autoReaderUI",
           message.webView === reader,
           let info = message.body as? [String: Any],
           let action = info["action"] as? String {
            if action == "readerVisibility", let reading = info["value"] as? Bool {
                if reading {
                    if !brightnessReaderVisible {
                        brightnessBeforeReading = UIScreen.main.brightness
                        brightnessReaderVisible = true
                    }
                    brightnessToReader()
                } else {
                    leaveBrightnessReading()
                }
                return
            }
            if action == "setBrightness", let value = info["value"] as? Double,
               value.isFinite {
                updateReaderBrightness(CGFloat(value))
                brightnessToReader()
                return
            }
        }
        if message.name == "autoReaderUI" {
            guard message.webView === reader,
                  let info = message.body as? [String: Any],
                  info["action"] as? String == "catalog",
                  let link = info["url"] as? String,
                  let url = URL(string: link) else { return }
            openCatalog(url)
            return
        }
        guard message.name == "autoChapter",
              message.webView === chapterBrowser,
              let packet = message.body as? [String:Any],
              let urlText = packet["url"] as? String,
              let url = URL(string: urlText),
              let body = packet["body"] as? String,
              body.count >= 450, body.count <= 200_000,
              pendingSourceURL != nil,
              chapterBrowser.url == url,
              isChapterURL(url),
              url.host == message.frameInfo.securityOrigin.host else { return }
        let fingerprint = urlText + "|" + String(body.count) + "|" + String(body.suffix(80))
        if lastCaptured == fingerprint { return }
        lastCaptured = fingerprint
        sourceLoadGeneration += 1
        sourceRetryButton.isHidden = true
        ReaderIncomingLink.packet = packet
        sourcePanel.isHidden = true
        pendingSourceURL = nil
        importPending()
    }
    private static let captureScript = #"""
    (() => {
      if (window.__trAutoCapture) return;
      const host=location.hostname.toLowerCase();
      const original=['webtruyendich.com','www.webtruyendich.com'].includes(host);
      const ai=['truyendichai.top','www.truyendichai.top'].includes(host);
      if (!original&&!ai) return;
      window.__trAutoCapture=true;
      const parts=location.pathname.split('/').filter(Boolean);
      const novelSlug=original ? parts[1] : parts[0];
      if (!novelSlug || (original&&parts[0]!=='truyen')) return;
      let last='',stable=0,sent='';
      function permitted(url) {
        try {
          const u=new URL(url,location.href);
          if(u.protocol!=='https:'||u.hostname!==host) return false;
          if(original) return u.pathname.startsWith('/truyen/'+novelSlug+'/');
          return u.pathname.startsWith('/'+novelSlug+'/');
        }catch{return false}
      }
      function chapterURL(url) {
        if(!permitted(url)) return false;
        const p=new URL(url,location.href).pathname;
        return original ? /\/chuong-\d+/i.test(p) : /^\/[^/]+\/\d+\/chuong-\d+/i.test(p);
      }
      let catalogCoverRequested=false;
      function chooseCover(doc, baseURL, strict=false){
        const selectors=[
          '.book-cover img','.bookCover img','.novel-cover img','.cover img',
          '[class*="book-cover"] img','[class*="novel-cover"] img',
          'img[alt*="bìa"]','img[class*="cover"]','img[src*="cover"]'
        ];
        for(const selector of selectors){
          for(const img of doc.querySelectorAll(selector)){
            if(!strict && img.complete && img.naturalWidth && img.naturalHeight){
              const ratio=img.naturalWidth/img.naturalHeight;
              if(img.naturalWidth<100||img.naturalHeight<120||ratio<0.42||ratio>1.1)continue;
            }
            const raw=img.getAttribute('data-src')||img.getAttribute('data-original')||
              img.getAttribute('data-lazy-src')||img.getAttribute('src');
            if(!raw)continue;
            try{
              const u=new URL(raw,baseURL);
              if(u.protocol==='https:' && !/placeholder|loading\\.gif|blank\\.gif/i.test(u.pathname))
                return u.href;
            }catch{}
          }
        }
        const meta=doc.querySelector('meta[property="og:image"],meta[name="twitter:image"],link[rel="image_src"]');
        const raw=meta?.getAttribute('content')||meta?.getAttribute('href');
        if(raw){
          try{const u=new URL(raw,baseURL);if(u.protocol==='https:')return u.href}catch{}
        }
        return null;
      }
      function postCover(url){
        if(!url)return;
        const key=novelSlug+'|'+url;
        if(window.__hbookLastCover===key)return;
        window.__hbookLastCover=key;
        window.webkit.messageHandlers.autoCover.postMessage({novelSlug,coverUrl:url});
      }
      function sendCover(){
        const landing=original?parts.length===2:parts.length===1;
        // Images on chapter pages can be unrelated artwork; prefer the novel catalog.
        if(landing){postCover(chooseCover(document,location.href));return}
        if(catalogCoverRequested)return;
        catalogCoverRequested=true;
        const root=original?'/truyen/'+novelSlug:'/'+novelSlug;
        fetch(root,{credentials:'same-origin'}).then(response=>{
          if(!response.ok)throw Error('Catalog unavailable');
          return response.text();
        }).then(html=>{
          const doc=new DOMParser().parseFromString(html,'text/html');
          postCover(chooseCover(doc,new URL(root,location.origin).href,true));
        }).catch(()=>{catalogCoverRequested=false});
      }
      function neighbor(direction){
        const pattern=direction>0 ? /chương\s*(tiếp|sau)|next\s*chapter|next/i :
                                     /chương\s*(trước|cũ)|previous\s*chapter|prev/i;
        for(const a of document.querySelectorAll('a[href]')){
          if(!pattern.test(a.textContent||'')&&!pattern.test(a.rel||'')&&!pattern.test(a.getAttribute('aria-label')||''))continue;
          if(chapterURL(a.href)&&a.href!==location.href)return a.href;
        }
        return null;
      }
      function chapterTitle(){
        const sources=[document.querySelector('h1')?.innerText||'',document.querySelector('h2')?.innerText||'',document.title];
        for(const source of sources){
          const match=source.match(/Chương\s*\d+[^\n|]*/i);
          if(match)return match[0].replace(/\s*[-–]\s*TruyenDichAI.*/i,'').trim().slice(0,180);
        }
        return '';
      }
      function readBody(){
        let best='';
        const selectors=ai ?
          ['.chapter-content','#chapter-content','[class*="chapterContent"]','[class*="reading-content"]','[class*="chapter-body"]','article','.prose','main'] :
          ['.chapter-content','#chapter-content','[class*="chapterContent"]','.reading-content','.novel-content','.prose','article','main'];
        for(const selector of selectors){
          for(const node of document.querySelectorAll(selector)){
            const clone=node.cloneNode(true);
            clone.querySelectorAll('nav,header,footer,aside,script,style,button,form,iframe,.comments,[class*="advert"],[id*="advert"]').forEach(n=>n.remove());
            const paras=Array.from(clone.querySelectorAll('p'))
              .map(p=>(p.innerText||p.textContent||'').replace(/\s+/g,' ').trim())
              .filter(t=>t.length>=(ai?2:25));
            // Real chapter paragraphs are preferred to surrounding site UI.
            const candidate=paras.length>=3 ? paras.join('\n\n') :
              (clone.innerText||clone.textContent||'').trim();
            if(candidate.length>best.length&&candidate.length<=200000)best=candidate;
          }
        }
        return best;
      }
      function check(){
        if(!chapterURL(location.href))return;
        const heading=chapterTitle();
        if(!heading)return;
        const body=readBody();
        if(body.length<450)return;
        const fingerprint=location.href+'|'+body.length+'|'+body.slice(-80);
        if(fingerprint===sent)return;
        stable=fingerprint===last?stable+1:0;
        last=fingerprint;
        if(stable<1)return;
        sent=fingerprint;
        let title=document.title.trim();
        if(ai)title=title.split(/\s*:\s*Chương\s*\d+/i)[0].trim();
        window.webkit.messageHandlers.autoChapter.postMessage({
          url:location.href,title:title.slice(0,180),
          bookTitle: ai?title.slice(0,180):'',
          chapter:heading,body,
          nextUrl:neighbor(1),prevUrl:neighbor(-1)
        });
      }
      window.__hbookRecheck=()=>{last='';stable=0;sent='';check()};
      new MutationObserver(()=>{
        clearTimeout(window.__trAutoDelay);
        window.__trAutoDelay=setTimeout(()=>{sendCover();check()},550);
      }).observe(document.documentElement,{childList:true,characterData:true,subtree:true});
      setInterval(check,1700);
      setInterval(sendCover,3200);
      sendCover();check();
    })();
    """#

    // The PWA uses window.open(...) for "Đọc trên website".
    // A standalone WKWebView ignores target=_blank unless its UI delegate handles it.
    // Confirmations need an explicit WKUIDelegate implementation.
    // Surface importer errors and invalid-file warnings from the offline reader.
    func webView(_ webView: WKWebView,
                 runJavaScriptAlertPanelWithMessage message: String,
                 initiatedByFrame frame: WKFrameInfo,
                 completionHandler: @escaping () -> Void) {
        guard webView === reader else {
            completionHandler()
            return
        }
        let alert = UIAlertController(title: "Hbook", message: message, preferredStyle: .alert)
        alert.addAction(UIAlertAction(title: "Đóng", style: .default) { _ in
            completionHandler()
        })
        present(alert, animated: true)
    }

    func webView(_ webView: WKWebView,
                 runJavaScriptConfirmPanelWithMessage message: String,
                 initiatedByFrame frame: WKFrameInfo,
                 completionHandler: @escaping (Bool) -> Void) {
        guard webView === reader else {
            completionHandler(false)
            return
        }
        let dialog = UIAlertController(title: "Hbook", message: message,
                                       preferredStyle: .alert)
        dialog.addAction(UIAlertAction(title: "Hủy", style: .cancel) { _ in
            completionHandler(false)
        })
        // JavaScript confirm() is shared by installation, deletion and settings.
        let prompt = message.trimmingCharacters(in: .whitespacesAndNewlines)
        let actionTitle: String
        let actionStyle: UIAlertAction.Style
        if prompt.hasPrefix("Cài ") {
            actionTitle = "Cài đặt"
            actionStyle = .default
        } else if prompt.hasPrefix("Xóa ") {
            actionTitle = "Xóa"
            actionStyle = .destructive
        } else if prompt.hasPrefix("Có thay đổi chưa lưu.") {
            actionTitle = "Bỏ thay đổi"
            actionStyle = .destructive
        } else {
            actionTitle = "Đồng ý"
            actionStyle = .default
        }
        dialog.addAction(UIAlertAction(title: actionTitle, style: actionStyle) { _ in
            completionHandler(true)
        })
        present(dialog, animated: true)
    }

    func webView(_ webView: WKWebView,
                 createWebViewWith configuration: WKWebViewConfiguration,
                 for navigationAction: WKNavigationAction,
                 windowFeatures: WKWindowFeatures) -> WKWebView? {
        if let url = navigationAction.request.url, isSupportedSource(url) {
            openSource(url)
        }
        return nil
    }

    func webView(_ webView: WKWebView,
                 decidePolicyFor navigationAction: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        if webView === chapterBrowser, let target = navigationAction.request.url,
           isChapterURL(target) {
            // A chapter selected from the website's visible list is now the
            // capture target. Preserve its normal loading and Cloudflare flow.
            browsingCatalog = false
            requestedChapterNumber = nil
            pendingSourceURL = target
            chapterNumberField.isHidden = true
            chapterSearchButton.isHidden = true
            sourceLabel.text = "Đang tải bản dịch..."
            startSourceFeedback()
        }
        decisionHandler(.allow)
    }
    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!,
                 withError error: Error) {
        guard webView === chapterBrowser, !sourcePanel.isHidden else { return }
        sourceLoadGeneration += 1
        sourceRetryButton.isHidden = false
        sourceLabel.text = "Không tải được · Thử lại"
    }
    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!,
                 withError error: Error) {
        guard webView === chapterBrowser, !sourcePanel.isHidden else { return }
        sourceLoadGeneration += 1
        sourceRetryButton.isHidden = false
        sourceLabel.text = "Trang nguồn bị lỗi · Thử lại"
    }
    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        if webView === chapterBrowser {
            if browsingCatalog, let n = requestedChapterNumber { findExactChapterLink(n) }
            else if pendingSourceURL != nil {
                sourceLabel.text = "Trang đã mở · Đợi nội dung dịch..."
            }
            return
        }
        guard webView === reader, webView.url?.isFileURL == true else { return }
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
              isChapterURL(source) else { return }
        // Base64-encode the JSON so chapter text cannot escape JavaScript source.
        guard let data = try? JSONSerialization.data(withJSONObject: packet),
              let key = packet["chapter"] as? String else { return }
        let fingerprint = original + "|" + key + "|" + String(data.count)
        if fingerprint == lastImported { return }
        lastImported = fingerprint
        let b64 = data.base64EncodedString()
        // Calls the packaged reader import directly; file:// has no HTTPS origin.
        let js = """
        (() => {
          try {
            const bin = atob('\(b64)');
            const bytes = Uint8Array.from(bin, c => c.charCodeAt(0));
            const packet = JSON.parse(new TextDecoder().decode(bytes));
            if (typeof window.vibookImportChapter !== 'function') return 'Vibook reader not ready';
            window.vibookImportChapter(packet);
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
