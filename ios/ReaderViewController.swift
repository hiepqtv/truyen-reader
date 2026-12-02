import UIKit
import WebKit
import UniformTypeIdentifiers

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

final class ViewController: UIViewController, WKNavigationDelegate, WKUIDelegate, WKScriptMessageHandler, UIDocumentPickerDelegate {
    private let groupID = "group.com.hiepqtv.vibook"
    // Reader HTML, JavaScript, CSS and images are packaged in Vibook.app.
    // No GitHub Pages request is necessary to launch or read saved chapters.
    private var localReaderFile: URL? {
        Bundle.main.url(forResource: "index", withExtension: "html", subdirectory: "VibookWeb")
    }
    private var reader: WKWebView!
    private var lastImported = ""
    private var ready = false
    // Version-stable native backup: file:// origins can change between IPA updates.
    private let persistedReaderKeys = [
        "truyen-reader-books-v1",
        "truyen-reader-settings-v1",
        "truyen-reader-global-dictionary-v1",
        "reader-bookerly-default-v1"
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
    private func pickEpubFiles() {
        let type = UTType(filenameExtension: "epub") ?? .data
        let picker = UIDocumentPickerViewController(forOpeningContentTypes: [type], asCopy: true)
        picker.delegate = self
        picker.allowsMultipleSelection = true
        present(picker, animated: true)
    }
    func documentPickerWasCancelled(_ controller: UIDocumentPickerViewController) {
        epubJavaScript("window.HbookEpub?.nativeSelectionCancelled?.();")
    }
    func documentPicker(_ controller: UIDocumentPickerViewController, didPickDocumentsAt urls: [URL]) {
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
              slug.range(of: "^(webtruyendich|truyendichai|lacatruyen):[A-Za-z0-9-]+$", options: .regularExpression) != nil,
              urlString.count < 2048, let url = URL(string: urlString),
              url.scheme == "https", url.user == nil, url.password == nil,
              let host = url.host, !host.isEmpty,
              host != "localhost", !host.hasSuffix(".local"),
              fetchedCoverURLs.insert(slug + "|" + urlString).inserted else { return }
        var request = URLRequest(url: url)
        request.timeoutInterval = 12
        if let scheme = URL(string: "https://" + (slug.hasPrefix("truyendichai:") ? "truyendichai.top" :
              (slug.hasPrefix("lacatruyen:") ? "lacatruyen.space" : "webtruyendich.com"))) {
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
    private var batchButton: UIButton!
    private var batchStatusLabel: UILabel!
    private var batchChapterURLs: [URL] = []
    private var batchSourceBookURL: URL?
    private var batchIndex = 0
    private var batchSaved = 0
    private var batchSkipped = 0
    private var batchGeneration = 0
    private var batchActive = false
    private var batchAwaitingCatalog = false
    private var batchDiscoveryAttempts = 0
    private var batchDiscoveryStableRounds = 0
    private var batchFirstChapterRetry = false
    private var batchFoundLinks: Set<String> = []
    private var batchFoundRows: Set<Int> = []
    private var batchChapterNumbers: [Int] = []
    private var batchRowMode = false
    private var batchRowClickAttempts = 0
    private var batchRowClicked = false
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
        readerScripts.addUserScript(WKUserScript(source: snapshotScript(),
                                               injectionTime: .atDocumentStart,
                                               forMainFrameOnly: true))
        readerScripts.addUserScript(WKUserScript(source: Self.catalogButtonScript, injectionTime: .atDocumentEnd, forMainFrameOnly: true))
        readerConfig.userContentController = readerScripts
        let web = WKWebView(frame: .zero, configuration: readerConfig)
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
        // Refresh after returning to the app rather than repeatedly reloading
        // while the user is actively reading. Import still occurs afterward.
        importPending()
    }


    private static let catalogButtonScript = #"""
    (() => {
      if (window.__autoReaderCatalogButton) return;
      const header = document.getElementById('readerHeader');
      const settingsButton = document.getElementById('readerEdit');
      if (!header || !settingsButton) return;
      const button = document.createElement('button');
      button.id = 'autoCatalogButton';
      button.textContent = '☷';
      button.title = 'Danh sách chương';
      button.setAttribute('aria-label', 'Danh sách chương');
      button.style.cssText = 'font-size:23px;min-width:38px;min-height:42px;color:inherit';
      button.addEventListener('click', () => {
        let books = [];
        try { books = window.hbookGetBooks ? window.hbookGetBooks() : JSON.parse(localStorage.getItem('truyen-reader-books-v1') || '[]'); } catch {}
        const title = document.getElementById('readerCaption')?.textContent || '';
        const book = books.find(b => b.chapter === title && /^https:\/\/(?:www\.)?(?:webtruyendich\.com\/truyen\/|truyendichai\.top\/)/i.test(b.url || ''));
        if (!book) { alert('Chưa xác định được liên kết truyện. Hãy mở một chương đã tải.'); return; }
        window.webkit.messageHandlers.autoReaderUI.postMessage({action:'catalog',url:book.url});
      });
      header.insertBefore(button, settingsButton);
      window.__autoReaderCatalogButton = true;
    })();
    """#

    private func setupAutoChapterBrowser() {
        let controller = WKUserContentController()
        controller.add(self, name: "autoChapter")
        controller.add(self, name: "autoCover")
        controller.add(self, name: "chapterProbe")
        for host in trustedLacatruyenHosts {
            guard let encoded = try? JSONSerialization.data(withJSONObject: host, options: [.fragmentsAllowed]),
                  let literal = String(data: encoded, encoding: .utf8) else { continue }
            let source = "window.__hbookTrustedLacaHosts=window.__hbookTrustedLacaHosts||[];window.__hbookTrustedLacaHosts.push(" + literal + ");"
            controller.addUserScript(WKUserScript(source: source, injectionTime: .atDocumentStart, forMainFrameOnly: true))
        }
        controller.addUserScript(WKUserScript(source: Self.captureScript, injectionTime: .atDocumentEnd, forMainFrameOnly: true))
        let config = WKWebViewConfiguration()
        // Persistent site cookies retain the user's VIP login where supported.
        // Hbook does not save passwords or copy authentication tokens.
        config.websiteDataStore = WKWebsiteDataStore.default()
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
        let batchStatus = UILabel()
        batchStatus.textColor = .white
        batchStatus.backgroundColor = UIColor.black.withAlphaComponent(0.90)
        batchStatus.font = .monospacedDigitSystemFont(ofSize: 13, weight: .medium)
        batchStatus.textAlignment = .center
        batchStatus.isHidden = true
        batchStatus.translatesAutoresizingMaskIntoConstraints = false
        batchStatusLabel = batchStatus
        panel.addSubview(batchStatus)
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
        let readNow = UIButton(type: .system)
        readNow.setTitle("Đọc", for: .normal)
        readNow.titleLabel?.font = .systemFont(ofSize: 16, weight: .semibold)
        readNow.translatesAutoresizingMaskIntoConstraints = false
        readNow.addTarget(self, action: #selector(captureCurrentLacatruyenChapter), for: .touchUpInside)
        toolbar.addSubview(readNow)
        let batch = UIButton(type: .system)
        batch.setTitle("Tải miễn phí", for: .normal)
        batch.titleLabel?.font = .systemFont(ofSize: 13, weight: .semibold)
        batch.translatesAutoresizingMaskIntoConstraints = false
        batch.addTarget(self, action: #selector(toggleFreeChapterBatch), for: .touchUpInside)
        batchButton = batch
        toolbar.addSubview(batch)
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
            jump.trailingAnchor.constraint(equalTo: batch.leadingAnchor, constant: -2),
            batch.trailingAnchor.constraint(equalTo: readNow.leadingAnchor, constant: -3),
            batch.centerYAnchor.constraint(equalTo: toolbar.centerYAnchor),
            batch.widthAnchor.constraint(equalToConstant: 81),
            readNow.trailingAnchor.constraint(equalTo: close.leadingAnchor, constant: -6),
            readNow.centerYAnchor.constraint(equalTo: toolbar.centerYAnchor),
            readNow.widthAnchor.constraint(equalToConstant: 42),
            jump.centerYAnchor.constraint(equalTo: toolbar.centerYAnchor),
            jump.widthAnchor.constraint(equalToConstant: 34),
            title.centerYAnchor.constraint(equalTo: toolbar.centerYAnchor),
            close.trailingAnchor.constraint(equalTo: toolbar.trailingAnchor, constant: -12),
            close.centerYAnchor.constraint(equalTo: toolbar.centerYAnchor),
            close.widthAnchor.constraint(equalToConstant: 54),
            batchStatus.topAnchor.constraint(equalTo: toolbar.bottomAnchor),
            batchStatus.leadingAnchor.constraint(equalTo: panel.leadingAnchor),
            batchStatus.trailingAnchor.constraint(equalTo: panel.trailingAnchor),
            batchStatus.heightAnchor.constraint(equalToConstant: 30),
            web.topAnchor.constraint(equalTo: toolbar.bottomAnchor),
            web.bottomAnchor.constraint(equalTo: panel.bottomAnchor),
            web.leadingAnchor.constraint(equalTo: panel.leadingAnchor),
            web.trailingAnchor.constraint(equalTo: panel.trailingAnchor)
        ])
    }
    // Site-specific URL routing. Extend here and in captureScript for each
    // additional source. Only these explicit HTTPS hosts may import chapters.
    private static let trustedLacatruyenKey = "HbookTrustedLacatruyenDomains"
    private var trustedLacatruyenHosts: [String] {
        UserDefaults.standard.stringArray(forKey: Self.trustedLacatruyenKey) ?? []
    }
    private func installLacatruyenTrustScript(_ host: String) {
        guard let encoded = try? JSONSerialization.data(withJSONObject: host, options: [.fragmentsAllowed]),
              let literal = String(data: encoded, encoding: .utf8) else { return }
        let source = "window.__hbookTrustedLacaHosts=window.__hbookTrustedLacaHosts||[];window.__hbookTrustedLacaHosts.push(" + literal + ");"
        chapterBrowser.configuration.userContentController.addUserScript(
            WKUserScript(source: source, injectionTime: .atDocumentStart, forMainFrameOnly: true))
    }
    private func registerTrustedLacatruyenHost(_ host: String, sourceURL: URL) {
        let validDomain = host.range(of: #"^(?:[a-z0-9-]{1,63}\.)+[a-z]{2,24}$"#,
                                     options: [.regularExpression, .caseInsensitive]) != nil
        guard validDomain, sourceURL.scheme == "https",
              sourceURL.host == host, sourceURL.user == nil, sourceURL.password == nil,
              sourceURL.port == nil else { return }
        let parts = sourceURL.pathComponents.filter { $0 != "/" }
        guard parts.count >= 2 else { return }
        let validStory = parts[0] == "story" &&
            parts[1].range(of: #"^[a-z0-9-]{3,180}$"#, options: .regularExpression) != nil
        let validChapter = parts[0] == "chapter" &&
            parts[1].range(of: #"^chuong-\d+-[a-z0-9-]+$"#, options: .regularExpression) != nil
        guard validStory || validChapter else { return }
        var trusted = trustedLacatruyenHosts
        if !trusted.contains(host) {
            trusted.append(host)
            UserDefaults.standard.set(Array(trusted.suffix(25)), forKey: Self.trustedLacatruyenKey)
            installLacatruyenTrustScript(host)
        }
        openSource(sourceURL)
    }
    private func isLacatruyenHost(_ host: String?) -> Bool {
        guard let host = host?.lowercased() else { return false }
        // Future TLDs work when the user pastes a matching HTTPS story link.
        // Match the complete host, never a lookalike subdomain.
        return host.range(of: #"^(?:www\.)?lacatruyen\.[a-z]{2,15}$"#,
                          options: [.regularExpression, .caseInsensitive]) != nil ||
            trustedLacatruyenHosts.contains(host)
    }
    private func isSupportedSource(_ url: URL) -> Bool {
        guard url.scheme == "https" else { return false }
        return ["webtruyendich.com", "www.webtruyendich.com",
                "truyendichai.top", "www.truyendichai.top",
                ].contains(url.host ?? "") || isLacatruyenHost(url.host)
    }
    private func isChapterURL(_ url: URL) -> Bool {
        guard isSupportedSource(url) else { return false }
        let parts = url.pathComponents.filter { $0 != "/" }
        if ["webtruyendich.com", "www.webtruyendich.com"].contains(url.host ?? "") {
            return parts.count >= 4 && parts[0] == "truyen" &&
                url.path.range(of: "/chuong-[0-9]+", options: .regularExpression) != nil
        }
        if isLacatruyenHost(url.host) {
            let isStoryChapter = parts.count >= 3 && parts[0] == "story"
            let isStandaloneChapter = parts.count == 2 && parts[0] == "chapter" &&
                parts[1].range(of: #"^chuong-[0-9]+-[a-z0-9-]+$"#, options: .regularExpression) != nil
            let isReaderRoute = parts.count >= 3 &&
                ["read", "reader", "chapter", "chapters", "chuong"].contains(parts[0])
            let queryChapter = URLComponents(url: url, resolvingAgainstBaseURL: false)?
                .queryItems?.contains(where: { ["chapter", "chap"].contains($0.name.lowercased()) }) ?? false
            return isStoryChapter || isReaderRoute || isStandaloneChapter ||
                (parts.count == 2 && parts[0] == "story" && queryChapter)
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
        } else if isLacatruyenHost(chapterURL.host) {
            guard parts.count >= 2,
                  ["story", "read", "reader", "chapter", "chapters", "chuong"].contains(parts[0]),
                  !parts[1].isEmpty else { return nil }
            if parts[0] == "chapter" && parts.count == 2 {
                // A real Lacatruyen chapter has a standalone, globally unique
                // slug. Do not invent a /story/ URL from the chapter slug.
                result.path = "/chapter/" + parts[1]
            } else {
                result.path = "/story/" + parts[1]
            }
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
        // A pasted Lacatruyen story URL initiates chapter-list discovery.
        batchAwaitingCatalog = isLacatruyenHost(root.host)
        batchDiscoveryAttempts = 0
        batchDiscoveryStableRounds = 0
        batchFirstChapterRetry = false
        batchFoundLinks.removeAll()
        batchFoundRows.removeAll()
        batchRowMode = false
        if batchAwaitingCatalog {
            batchSourceBookURL = root
            batchButton.setTitle("Dừng tìm", for: .normal)
            sourceLabel.text = "Đọc danh sách chương..."
            batchStatusLabel.text = "Đang tìm chương có thể đọc"
            batchStatusLabel.isHidden = false
        }
        chapterNumberField.text = ""
        sourcePanel.isHidden = false
        startSourceFeedback()
        if chapterBrowser.url != root { chapterBrowser.load(URLRequest(url: root)) }
        else if batchAwaitingCatalog { discoverFreeChapterLinks() }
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

    @objc private func toggleFreeChapterBatch() {
        if batchActive { finishFreeChapterBatch("Đã dừng tải"); return }
        if batchAwaitingCatalog {
            batchAwaitingCatalog = false
            batchButton.setTitle("Tải miễn phí", for: .normal)
            sourceLabel.text = "Đã dừng tìm chương"
            batchStatusLabel.isHidden = true
            return
        }
        guard let url = chapterBrowser.url,
              isLacatruyenHost(url.host) else {
            sourceLabel.text = "Chỉ hỗ trợ tải Lacatruyen"
            return
        }
        // Always inspect the story catalog, never treat the current chapter's
        // "next" link as the complete free-chapter list.
        if let root = catalogBookURL, root.path.hasPrefix("/story/") {
            batchSourceBookURL = root
            batchAwaitingCatalog = true
            batchDiscoveryAttempts = 0
            sourceLabel.text = "Đọc danh sách chương..."
            batchStatusLabel.text = "Đang tìm chương trong trang truyện"
            batchStatusLabel.isHidden = false
            if chapterBrowser.url == root { discoverFreeChapterLinks() }
            else { chapterBrowser.load(URLRequest(url: root)) }
        } else {
            sourceLabel.text = "Hãy dán link trang truyện /story/... trước"
        }
    }
    private func discoverFreeChapterLinks() {
        guard batchAwaitingCatalog, !batchActive else { return }
        batchDiscoveryAttempts += 1
        let attempt = batchDiscoveryAttempts
        let js = #"""
        (() => {
          const origin=location.origin,normalized=new Map();
          const visible=el=>{
            if(!el||!el.getClientRects().length)return false;
            const style=getComputedStyle(el);
            return style.display!=='none'&&style.visibility!=='hidden';
          };
          const rows=new Set();
          const tabs=new Map();
          let textNodes=0;
          const chapter=/^\s*Chương\s*(\d+)\s*(?:[-–—:.]|\b)/iu;
          function addChapter(text){
            const value=(text||'').replace(/\s+/g,' ').trim();
            if(!value||value.length>220)return;
            const m=value.match(chapter);
            if(m){
              const n=Number(m[1]);
              if(n>=1&&n<=100000)rows.add(n);
            }
          }
          // React chapters are often plain text inside SPAN elements, not
          // anchors. Read actual visible text nodes instead of guessing URLs.
          const walker=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);
          let node;
          while((node=walker.nextNode()) && textNodes<12000){
            textNodes++;
            const el=node.parentElement;
            if(!el||el.closest('script,style,template,[hidden],[aria-hidden="true"]')||!visible(el))continue;
            const text=(node.textContent||'').trim();
            addChapter(text);
            const tab=text.match(/^(\d+)\s*[-–]\s*(\d+)$/);
            if(tab&&Number(tab[1])<=Number(tab[2])&&Number(tab[2])-Number(tab[1])<=100){
              const holder=el.closest('button,a,[role="tab"],[role="button"]')||el;
              if(visible(holder))tabs.set(tab[1]+'-'+tab[2],holder);
            }
          }
          function toChapterURL(href){
            if(!href)return;
            let u;try{u=new URL(href,location.href)}catch{return}
            if(u.origin!==origin)return;
            const m=u.pathname.match(/^\/chapter\/chuong-(\d+)-[a-z0-9-]+\/?$/i);
            if(!m)return;
            const number=Number(m[1]);
            if(!Number.isSafeInteger(number)||number<1)return;
            normalized.set(u.href,{url:u.href,number});
            rows.add(number);
          }
          for(const el of document.querySelectorAll('a[href],[data-href],[data-url],[data-to]')){
            for(const attr of ['href','data-href','data-url','data-to'])toChapterURL(el.getAttribute(attr));
          }
          // A virtualized React chapter list can render chapter 1 in a
          // single scroll container, even when it has no link or own button.
          // Inspect rendered lines within a modal with a chapter-range tab.
          const visibleText=(document.body.innerText||'').split(/\n+/);
          for(const line of visibleText){
            const text=line.trim();
            if(/^Chương\s*\d+(?:\s*[-–—:.]|\b)/iu.test(text)&&text.length<180)
              addChapter(text);
          }
          // Some PWA layouts split a chapter label over several text nodes.
          // Use only small visible element labels; never read whole page text.
          for(const el of document.querySelectorAll('li,button,a,[role="button"],[role="listitem"],div,span')){
            if(!visible(el)||el.childElementCount>2)continue;
            const text=(el.innerText||'').replace(/\s+/g,' ').trim();
            if(text.length>=9&&text.length<=165)addChapter(text);
          }
          const entries=[...normalized.values()].sort((a,b)=>a.number-b.number);
          const tabList=[...tabs.entries()].sort((a,b)=>Number(a[0].split('-')[0])-Number(b[0].split('-')[0]));
          // A stray "Chương 1" link on the cover page is not a chapter list.
          // The real modal contains a tab strip or multiple chapter rows.
          // Lacatruyen's real chapter modal always has 50-chapter range tabs.
          // Chapter teasers on the cover can contain several "Chương" labels.
          const modalVisible=tabList.length>0;
          window.__hbookCatalogProbeCount=(window.__hbookCatalogProbeCount||0)+1;
          if(!modalVisible &&
             (!window.__hbookCatalogExpanded ||
              (window.__hbookCatalogProbeCount>=4 && window.__hbookCatalogProbeCount%3===1))){
            const all=[...document.querySelectorAll('button,a,[role="button"],[aria-label],[title]')];
            const label=el=>((el.innerText||el.textContent||'')+'').replace(/\s+/g,' ').trim();
            // Find the actual large "Đọc truyện" action by its visible text.
            // Its aria-label/title may duplicate that text, so don't combine them.
            const read=all.filter(el=>visible(el)&&
              /^(?:đọc tiếp|đọc từ đầu|tiếp tục đọc|đọc truyện)$/iu.test(label(el)))
              .sort((a,b)=>b.getBoundingClientRect().width-a.getBoundingClientRect().width)[0];
            let control=null;
            if(read){
              const r=read.getBoundingClientRect();
              const cy=(r.top+r.bottom)/2;
              const candidates=all.filter(el=>visible(el)&&el!==read).filter(el=>{
                const b=el.getBoundingClientRect();
                return b.right<=r.left+20 && r.left-b.right<170 &&
                  Math.abs((b.top+b.bottom)/2-cy)<45 &&
                  b.width>=24 && b.width<125 && b.height>=24;
              }).sort((a,b)=>{
                const ar=a.getBoundingClientRect(),br=b.getBoundingClientRect();
                return br.right-ar.right || ar.width-br.width;
              });
              control=candidates[0]||null;
              if(!control){
                // The icon can be a DIV with a click listener instead of a BUTTON.
                const point=document.elementFromPoint(Math.max(8,r.left-45),cy);
                control=point?.closest('button,a,[role="button"],[tabindex]')||point;
                if(control===read || control?.contains(read))control=null;
              }
            }
            if(!control)control=all.find(el=>visible(el)&&
              /(?:danh sách chương|xem danh sách|mục lục|toàn bộ chương|chapter list)/iu.test(
                [label(el),el.getAttribute('aria-label')||'',el.getAttribute('title')||''].join(' ')) &&
              label(el).length<100);
            if(control){
              window.__hbookCatalogExpanded=true;
              control.click();
              return {links:[],rows:[],tabs:0,tabScan:0,expanded:true,
                method:read?'left-of-read':'named-control',textNodes};
            }
          }
          if(modalVisible && tabList.length>1){
            // Always establish the first chapter before visiting later tabs.
            // Switching tabs mutates React DOM asynchronously, so return
            // without counting rows rendered from the previous tab.
            const first=tabList.find(([range])=>Number(range.split('-')[0])===1);
            if(first && !window.__hbookFirstTabSelected){
              window.__hbookFirstTabSelected=true;
              window.__hbookTabScanIndex=0;
              first[1].click();
              return {links:[],rows:[],tabs:tabList.length,tabScan:0,
                switchedFirst:true,textNodes,at:location.pathname};
            }
            if(!window.__hbookFirstChapterObserved){
              if(rows.has(1))window.__hbookFirstChapterObserved=true;
              else return {links:entries.map(x=>x.url),rows:[...rows],
                tabs:tabList.length,tabScan:0,waitingFirst:true,textNodes};
            }
            const index=window.__hbookTabScanIndex||0;
            if(index<tabList.length){
              window.__hbookTabScanIndex=index+1;
              if(index+1<tabList.length)tabList[index+1][1].click();
            }
          }
          return {links:entries.map(x=>x.url),rows:modalVisible?[...rows]:[],tabs:tabList.length,
            tabScan:window.__hbookTabScanIndex||0,textNodes,
            at:location.pathname};
        })()
        """#
        chapterBrowser.evaluateJavaScript(js) { [weak self] result, error in
            guard let self = self, self.batchAwaitingCatalog, !self.batchActive,
                  self.batchDiscoveryAttempts == attempt else { return }
            let info = result as? [String: Any]
            let links = info?["links"] as? [String] ?? []
            var urls = links.compactMap(URL.init(string:)).filter { self.isChapterURL($0) }
            let rowNumbers = info?["rows"] as? [Int] ?? []
            for n in rowNumbers where n > 0 && n < 100001 {
                self.batchFoundRows.insert(n)
            }
            let before = self.batchFoundLinks.count
            for url in urls { self.batchFoundLinks.insert(url.absoluteString) }
            self.batchDiscoveryStableRounds = self.batchFoundLinks.count == before
                ? self.batchDiscoveryStableRounds + 1 : 0
            urls = self.batchFoundLinks.compactMap(URL.init(string:)).sorted {
                let n1 = Int($0.lastPathComponent.split(separator: "-").dropFirst().first ?? "") ?? 0
                let n2 = Int($1.lastPathComponent.split(separator: "-").dropFirst().first ?? "") ?? 0
                return n1 < n2
            }
            let tabs = info?["tabs"] as? Int ?? 0
            let scanned = info?["tabScan"] as? Int ?? 0
            let completeScan = tabs <= 1 || scanned >= tabs
            let scanLimit = max(12, min(120, tabs + 8))
            if (urls.count >= 2 || self.batchFoundRows.count >= 2) &&
               ((self.batchDiscoveryStableRounds >= 2 && completeScan) || attempt >= scanLimit) {
                self.batchAwaitingCatalog = false
                // Lacatruyen exposes some chapter URLs outside the modal.
                // If chapter 1 exists as a visible row but has no direct URL,
                // prefer actual PWA row navigation instead of starting at a
                // later URL such as chapter 11.
                let firstURLNumber = Int(urls.first?.lastPathComponent.split(separator: "-").dropFirst().first ?? "") ?? 0
                self.batchRowMode = (self.batchFoundRows.contains(1) && firstURLNumber != 1) ||
                    self.batchFoundRows.count > urls.count
                self.batchChapterNumbers = self.batchFoundRows.sorted()
                self.batchChapterURLs = urls.sorted {
                    let n1 = Int($0.lastPathComponent.split(separator: "-").dropFirst().first ?? "") ?? Int.max
                    let n2 = Int($1.lastPathComponent.split(separator: "-").dropFirst().first ?? "") ?? Int.max
                    return n1 < n2
                }
                // Never start from a late chapter just because the PWA's last
                // scanned tab stayed selected. Require the first chapter.
                let firstAvailable: Int = self.batchRowMode ?
                    (self.batchChapterNumbers.first ?? 0) :
                    (Int(self.batchChapterURLs.first?.lastPathComponent.split(separator: "-").dropFirst().first ?? "") ?? 0)
                guard firstAvailable == 1 else {
                    // PWA may still be displaying its last-used chapter tab.
                    // Explicitly return to 1-50 and retry discovery ONCE.
                    if !self.batchFirstChapterRetry {
                        self.batchFirstChapterRetry = true
                        self.batchDiscoveryAttempts = 0
                        self.batchDiscoveryStableRounds = 0
                        self.batchStatusLabel.text = "Đang quay về nhóm 1–50 để tìm chương 1"
                        let firstTabJS = #"""
                        (() => {
                          const tabs=[...document.querySelectorAll('button,a,[role="tab"],[role="button"],div,span')]
                            .filter(e=>e.getClientRects().length>0&&e.childElementCount<3);
                          const first=tabs.find(e=>/^1\s*[-–]\s*50$/.test((e.innerText||'').trim()));
                          const el=first?.closest('button,a,[role="tab"],[role="button"]')||first;
                          if(el){el.click();window.__hbookFirstTabSelected=true;return true}
                          return false;
                        })()
                        """#
                        self.chapterBrowser.evaluateJavaScript(firstTabJS) { [weak self] _, _ in
                            DispatchQueue.main.asyncAfter(deadline: .now() + 1.5) {
                                guard let self = self, self.batchAwaitingCatalog else { return }
                                self.discoverFreeChapterLinks()
                            }
                        }
                    } else {
                        self.batchAwaitingCatalog = false
                        self.batchButton.setTitle("Tải miễn phí", for: .normal)
                        self.batchStatusLabel.text = "Chưa nhận diện chương 1 · Nhấn mục lục, chọn nhóm 1–50 rồi bấm Tải miễn phí"
                    }
                    return
                }
                self.batchIndex = 0
                self.batchSaved = 0
                self.batchSkipped = 0
                self.batchActive = true
                self.batchGeneration += 1
                self.batchButton.setTitle("Dừng", for: .normal)
                self.batchStatusLabel.isHidden = false
                self.batchStatusLabel.text = "Tìm thấy \(self.batchRowMode ? self.batchChapterNumbers.count : urls.count) chương · Bắt đầu tải"
                self.loadNextFreeChapter()
                return
            }
            if attempt >= scanLimit {
                self.batchAwaitingCatalog = false
                self.batchButton.setTitle("Tải miễn phí", for: .normal)
                if tabs == 0 {
                    self.batchStatusLabel.text = "Không mở được mục lục · Nhấn biểu tượng 3 dòng cạnh Đọc truyện, sau đó bấm Tải miễn phí"
                    self.sourceLabel.text = "Cần mở mục lục"
                } else {
                    self.batchStatusLabel.text = "Chưa tải · URL \(urls.count) · Dòng \(self.batchFoundRows.count) · Tab \(scanned)/\(tabs)"
                    self.sourceLabel.text = error == nil ? "Chưa đọc được danh sách chương" : "Lỗi truy cập danh sách"
                }
                return
            }
            self.batchStatusLabel.text = "Quét \(attempt)/\(scanLimit) · URL \(urls.count) · Dòng \(self.batchFoundRows.count) · Tab \(scanned)/\(tabs)"
            DispatchQueue.main.asyncAfter(deadline: .now() + 2) { [weak self] in
                guard let self = self, self.batchAwaitingCatalog else { return }
                self.discoverFreeChapterLinks()
            }
        }
    }
    private func finishFreeChapterBatch(_ reason: String) {
        // Only a completed batch should open the first successfully downloaded
        // chapter; failures and user cancellations keep the current reader.
        let completed = reason == "Hoàn tất các chương tìm thấy"
        let bookToOpen = completed && batchSaved > 0 ? batchSourceBookURL : nil
        batchActive = false
        batchAwaitingCatalog = false
        batchGeneration += 1
        batchButton.setTitle("Tải miễn phí", for: .normal)
        batchStatusLabel.isHidden = false
        batchStatusLabel.text = "\(reason) · Lưu \(batchSaved) · Bỏ qua \(batchSkipped)"
        sourceLabel.text = "Xong"
        batchChapterURLs.removeAll()
        batchChapterNumbers.removeAll()
        batchRowMode = false
        batchRowClicked = false
        batchSourceBookURL = nil
        batchIndex = 0
        if let bookToOpen = bookToOpen {
            guard let data = try? JSONSerialization.data(withJSONObject: bookToOpen.absoluteString,
                                                          options: [.fragmentsAllowed]),
                  let literal = String(data: data, encoding: .utf8) else { return }
            reader.evaluateJavaScript("window.hbookOpenFirstDownloadedChapter?.(" + literal + ")") {
                [weak self] result, error in
                guard let self = self else { return }
                if error == nil, let outcome = result as? [String: Any],
                   outcome["ok"] as? Bool == true {
                    self.sourcePanel.isHidden = true
                } else {
                    self.batchStatusLabel.text = "Đã lưu nhưng chưa mở được chương đầu"
                }
            }
        }
    }
    private func loadNextFreeChapter() {
        guard batchActive else { return }
        let total = batchRowMode ? batchChapterNumbers.count : batchChapterURLs.count
        guard batchIndex < total else {
            finishFreeChapterBatch("Hoàn tất các chương tìm thấy")
            return
        }
        let generation = batchGeneration
        sourceLabel.text = "Đang tải"
        let selectedNumber = batchRowMode ? batchChapterNumbers[batchIndex] :
            (Int(batchChapterURLs[batchIndex].lastPathComponent.split(separator: "-").dropFirst().first ?? "") ?? batchIndex + 1)
        batchStatusLabel.text = "Tải từ chương 1 · Hiện chương \(selectedNumber) (\(batchIndex + 1)/\(total)) · Lưu \(batchSaved)"
        if batchRowMode {
            batchRowClicked = false
            batchRowClickAttempts = 0
            guard let story = batchSourceBookURL else {
                finishFreeChapterBatch("Thiếu liên kết truyện"); return
            }
            if chapterBrowser.url == story { clickBatchChapterRow() }
            else { chapterBrowser.load(URLRequest(url: story)) }
        } else {
            let target = batchChapterURLs[batchIndex]
            chapterBrowser.load(URLRequest(url: target))
        }
        // If a free chapter has no readable text, stop at the first failure.
        // This avoids bulk downloading VIP placeholders or encrypted data.
        DispatchQueue.main.asyncAfter(deadline: .now() + 40) { [weak self] in
            guard let self = self, self.batchActive, self.batchGeneration == generation else { return }
            let stage = self.batchStatusLabel.text ?? ""
            self.finishFreeChapterBatch("Không lấy được nội dung · \(stage.prefix(85))")
        }
    }
    private func clickBatchChapterRow() {
        guard batchActive, batchRowMode, batchIndex < batchChapterNumbers.count else { return }
        batchRowClickAttempts += 1
        let attempt = batchRowClickAttempts
        let number = batchChapterNumbers[batchIndex]
        let js = #"""
        (() => {
          const target=TARGET_NUMBER;
          const visible=e=>e.getClientRects().length>0 &&
            getComputedStyle(e).visibility!=='hidden';
          const nodes=[...document.querySelectorAll('button,a,[role="button"],div,li,span')];
          const labeled=nodes.filter(e=>visible(e)&&
            new RegExp('^Chương\\s*'+target+'(?:\\s*[-–—:.]|\\b)','iu').test((e.innerText||'').trim()) &&
            (e.innerText||'').trim().length<165);
          const row=labeled.sort((a,b)=>(a.innerText||'').length-(b.innerText||'').length)[0];
          if(row){
            const clickable=row.closest('button,a,[role="button"]')||row;
            clickable.click();
            return 'clicked';
          }
          const tab=nodes.filter(e=>visible(e)&&
            /^\d+\s*[-–]\s*\d+$/.test((e.innerText||'').trim())).find(e=>{
              const m=(e.innerText||'').trim().match(/^(\d+)\s*[-–]\s*(\d+)$/);
              return m&&Number(m[1])<=target&&target<=Number(m[2])
            });
          if(tab){tab.click();return 'tab'}
          const open=nodes.find(e=>visible(e)&&/danh sách chương|mục lục/iu.test(
            ((e.getAttribute('aria-label')||'')+' '+(e.getAttribute('title')||'')).trim()));
          if(open){open.click();return 'opened'}
          const read=nodes.find(e=>visible(e)&&/^(?:đọc tiếp|đọc từ đầu|tiếp tục đọc|đọc truyện)$/iu.test((e.innerText||'').trim()));
          if(read){
            const r=read.getBoundingClientRect();
            const left=nodes.filter(e=>visible(e)&&e!==read&&
              ['BUTTON','A'].includes(e.tagName)).filter(e=>{
                const b=e.getBoundingClientRect();
                return b.right<=r.left+12&&r.left-b.right<170&&
                  Math.abs((r.top+r.bottom-b.top-b.bottom)/2)<55
              }).sort((a,b)=>b.getBoundingClientRect().right-a.getBoundingClientRect().right)[0];
            if(left){left.click();return 'opened'}
          }
          return 'not-found';
        })()
        """#.replacingOccurrences(of: "TARGET_NUMBER", with: String(number))
        chapterBrowser.evaluateJavaScript(js) { [weak self] result, error in
            guard let self = self, self.batchActive, self.batchRowMode,
                  self.batchIndex < self.batchChapterNumbers.count,
                  self.batchChapterNumbers[self.batchIndex] == number,
                  self.batchRowClickAttempts == attempt else { return }
            let stage = result as? String ?? ""
            if stage == "clicked" {
                self.batchRowClicked = true
                self.batchStatusLabel.text = "Đã chọn chương \(number) · Đang đọc nội dung"
                return
            }
            if attempt >= 12 {
                self.finishFreeChapterBatch("Không mở được chương \(number)")
                return
            }
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.8) { [weak self] in
                self?.clickBatchChapterRow()
            }
        }
    }
    private func storeFreeChapter(_ packet: [String: Any], chapterURL: URL) {
        guard batchActive else { return }
        if batchRowMode {
            guard batchIndex < batchChapterNumbers.count,
                  let title = packet["chapter"] as? String,
                  let match = title.range(of: #"^Chương\s*\d+"#, options: .regularExpression),
                  Int(title[match].dropFirst("Chương".count).trimmingCharacters(in: .whitespaces)) == batchChapterNumbers[batchIndex],
                  isChapterURL(chapterURL) else { return }
        } else {
            guard batchIndex < batchChapterURLs.count,
                  batchChapterURLs[batchIndex] == chapterURL else { return }
        }
        var value = packet
        value["bookURL"] = batchSourceBookURL?.absoluteString ?? (packet["bookURL"] as? String ?? "")
        guard let bytes = try? JSONSerialization.data(withJSONObject: value),
              bytes.count < 250_000 else {
            finishFreeChapterBatch("Nội dung chương không hợp lệ"); return
        }
        let b64 = bytes.base64EncodedString()
        let js = """
        (() => {
          const bytes=Uint8Array.from(atob('\(b64)'),c=>c.charCodeAt(0));
          const packet=JSON.parse(new TextDecoder().decode(bytes));
          return window.hbookStoreChapterForBatch?.(packet) ?? {ok:false,reason:'Reader not ready'};
        })()
        """
        reader.evaluateJavaScript(js) { [weak self] result, error in
            guard let self = self, self.batchActive else { return }
            guard error == nil, let info = result as? [String: Any],
                  info["ok"] as? Bool == true else {
                self.finishFreeChapterBatch("Không thể lưu chương"); return
            }
            if info["skipped"] as? Bool == true { self.batchSkipped += 1 }
            else { self.batchSaved += 1 }
            self.batchIndex += 1
            self.batchGeneration += 1
            self.loadNextFreeChapter()
        }
    }
    @objc private func captureCurrentLacatruyenChapter() {
        guard let url = chapterBrowser.url, isSupportedSource(url),
              isLacatruyenHost(url.host) else {
            sourceLabel.text = "Nút Đọc chỉ hỗ trợ Lacatruyen"
            return
        }
        sourceLabel.text = "Đang lấy chữ trên trang..."
        // User-triggered capture works even when the PWA changes chapters
        // without a URL navigation or a reload.
        chapterBrowser.evaluateJavaScript("window.__hbookCaptureNow?.()") { [weak self] result, error in
            guard let self = self else { return }
            if let message = result as? String, !message.isEmpty {
                self.sourceLabel.text = message
            } else if error != nil || result == nil {
                self.sourceLabel.text = "Chưa nhận diện được chương · Thử lại"
            }
        }
    }
    @objc private func closeSource() {
        if batchActive { finishFreeChapterBatch("Đã dừng tải") }
        batchAwaitingCatalog = false
        batchStatusLabel.isHidden = true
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
    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        if message.name == "hbookEpub" {
            guard message.webView === reader, let payload = message.body as? [String: Any] else { return }
            epubMessage(payload)
            return
        }
        if message.name == "chapterProbe" {
            guard message.webView === chapterBrowser, batchActive,
                  let packet = message.body as? [String: Any],
                  let host = chapterBrowser.url?.host,
                  isLacatruyenHost(host) else { return }
            let number = batchRowMode && batchIndex < batchChapterNumbers.count ?
                batchChapterNumbers[batchIndex] : batchIndex + 1
            let count = packet["characters"] as? Int ?? 0
            let title = packet["title"] as? String ?? "?"
            let score = packet["score"] as? Double ?? 0
            let kind = packet["path"] as? String ?? ""
            batchStatusLabel.text = "Ch. \(number) · \(title.prefix(25)) · \(count) ký tự · \(Int(score * 100))% · \(kind.prefix(22))"
            return
        }
        if message.name == "autoCover" {
            guard message.webView === chapterBrowser,
                  (["webtruyendich.com", "www.webtruyendich.com",
                   "truyendichai.top", "www.truyendichai.top"].contains(message.frameInfo.securityOrigin.host) ||
                   isLacatruyenHost(message.frameInfo.securityOrigin.host)),
                  let payload = message.body as? [String: Any],
                  let slug = payload["novelSlug"] as? String,
                  let urlString = payload["coverUrl"] as? String else { return }
            let source = isLacatruyenHost(message.frameInfo.securityOrigin.host) ?
                "lacatruyen:" :
                (["truyendichai.top", "www.truyendichai.top"].contains(message.frameInfo.securityOrigin.host) ?
                 "truyendichai:" : "webtruyendich:")
            fetchNovelCover(slug: source + slug, urlString: urlString)
            return
        }
        if message.name == "vibookStorage" {
            guard message.webView === reader, let payload = message.body as? [String: Any] else { return }
            persistReaderValue(payload)
            return
        }
        if message.name == "autoReaderUI" {
            guard message.webView === reader,
                  let info = message.body as? [String: Any],
                  let action = info["action"] as? String else { return }
            if action == "trustLacatruyenDomain",
               let host = info["host"] as? String,
               let link = info["sourceURL"] as? String,
               let sourceURL = URL(string: link) {
                registerTrustedLacatruyenHost(host, sourceURL: sourceURL)
                return
            }
            if action == "catalog",
               let link = info["url"] as? String,
               let url = URL(string: link) { openCatalog(url) }
            return
        }
        guard message.name == "autoChapter",
              message.webView === chapterBrowser,
              let packet = message.body as? [String:Any],
              let urlText = packet["url"] as? String,
              let url = URL(string: urlText),
              let body = packet["body"] as? String,
              body.count >= 450, body.count <= 200_000,
              url.host == message.frameInfo.securityOrigin.host else { return }
        // Catalog discovery must not accidentally import a teaser paragraph.
        if batchAwaitingCatalog { return }
        let lacaHost = isLacatruyenHost(url.host)
        let visiblePwaChapter = lacaHost && (packet["readerVisible"] as? Bool == true) &&
            (packet["chapter"] as? String)?.range(of: #"^Chương\s*\d+"#, options: .regularExpression) != nil &&
            catalogRoot(from: url) != nil
        guard isChapterURL(url) || visiblePwaChapter else { return }
        // Batch visits do not use pendingSourceURL: accept only the exact
        // URL currently scheduled by the one-tap chapter downloader.
        let expectedBatchChapter: Bool
        if batchActive && batchRowMode && batchIndex < batchChapterNumbers.count,
           let title = packet["chapter"] as? String,
           let match = title.range(of: #"^Chương\s*\d+"#, options: .regularExpression) {
            let digits = title[match].dropFirst("Chương".count).trimmingCharacters(in: .whitespaces)
            expectedBatchChapter = Int(digits) == batchChapterNumbers[batchIndex] && isChapterURL(url)
        } else {
            expectedBatchChapter = batchActive && batchIndex < batchChapterURLs.count &&
                batchChapterURLs[batchIndex] == url
        }
        guard (expectedBatchChapter || pendingSourceURL != nil ||
               (lacaHost && browsingCatalog && visiblePwaChapter)),
              chapterBrowser.url?.host == url.host,
              (lacaHost || chapterBrowser.url == url) else { return }
        if batchActive {
            if expectedBatchChapter { storeFreeChapter(packet, chapterURL: url) }
            return
        }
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
      const laca=/^(?:www\.)?lacatruyen\.[a-z]{2,15}$/i.test(host) ||
        (window.__hbookTrustedLacaHosts||[]).includes(host);
      if (!original&&!ai&&!laca) return;
      window.__trAutoCapture=true;
      const parts=location.pathname.split('/').filter(Boolean);
      const standaloneLacaChapter=laca&&parts[0]==='chapter'&&parts.length===2&&/^chuong-\d+-[a-z0-9-]+$/i.test(parts[1]);
      const novelSlug=original ? parts[1] : laca ?
        (['story','read','reader','chapter','chapters','chuong'].includes(parts[0])?parts[1]:null) : parts[0];
      if (!novelSlug || (original&&parts[0]!=='truyen')) return;
      let last='',stable=0,sent='';
      function permitted(url) {
        try {
          const u=new URL(url,location.href);
          if(u.protocol!=='https:'||u.hostname!==host) return false;
          if(original) return u.pathname.startsWith('/truyen/'+novelSlug+'/');
          if(laca) {
            if(standaloneLacaChapter && u.pathname===location.pathname)return true;
            return ['/story/','/read/','/reader/','/chapter/','/chapters/','/chuong/'].some(prefix=>
              u.pathname.startsWith(prefix+novelSlug+'/')) ||
              u.pathname==='/story/'+novelSlug && (u.searchParams.has('chapter')||u.searchParams.has('chap'));
          }
          return u.pathname.startsWith('/'+novelSlug+'/');
        }catch{return false}
      }
      function chapterURL(url) {
        if(!permitted(url)) return false;
        const p=new URL(url,location.href).pathname;
        return original ? /\/chuong-\d+/i.test(p) : laca ?
          /^\/chapter\/chuong-\d+-[a-z0-9-]+$/i.test(p) ||
          /^\/(?:story|read|reader|chapter|chapters|chuong)\/[^/]+\/.+/i.test(p) ||
          (p==='/story/'+novelSlug && /(?:^|[?&])(?:chapter|chap)=/i.test(new URL(url,location.href).search)) :
          /^\/[^/]+\/\d+\/chuong-\d+/i.test(p);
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
        const landing=original?parts.length===2:laca?parts[0]==='story'&&parts.length===2:parts.length===1;
        // Images on chapter pages can be unrelated artwork; prefer the novel catalog.
        if(landing){postCover(chooseCover(document,location.href));return}
        if(laca&&standaloneLacaChapter)return;
        if(catalogCoverRequested)return;
        catalogCoverRequested=true;
        const root=original?'/truyen/'+novelSlug:laca?'/story/'+novelSlug:'/'+novelSlug;
        fetch(root,{credentials:'same-origin'}).then(response=>{
          if(!response.ok)throw Error('Catalog unavailable');
          return response.text();
        }).then(html=>{
          const doc=new DOMParser().parseFromString(html,'text/html');
          postCover(chooseCover(doc,new URL(root,location.origin).href,true));
        }).catch(()=>{catalogCoverRequested=false});
      }
      function lacaStoryURL(){
        if(!laca)return null;
        const a=[...document.querySelectorAll('a[href]')].find(a=>{
          try {
            const u=new URL(a.href,location.href);
            return u.hostname===host&&/^\/story\/[a-z0-9-]+\/?$/i.test(u.pathname);
          }catch{return false}
        });
        return a?.href||null;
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
        const sources=[
          document.querySelector('h1')?.innerText||'',
          document.querySelector('h2')?.innerText||'',
          document.querySelector('h3')?.innerText||'',
          ...(laca?Array.from(document.querySelectorAll('[class*="chapter-title"],[class*="chapterTitle"],[class*="chapter-name"],[data-chapter-title]')).slice(0,12).map(n=>n.innerText||''):[]),
          document.title||''
        ];
        if(laca){
          // Lacatruyen PWA puts the chapter name inside an ordinary toolbar div.
          // Inspect small visible labels only, not chapter paragraphs or hidden DOM.
          const labels=Array.from(document.querySelectorAll('div,span,button'))
            .filter(el=>el.childElementCount<=2 && el.getClientRects().length>0)
            .map(el=>(el.innerText||'').trim())
            .filter(t=>t.length<=140 && /^Chương\s*\d+\s*[-:–]/iu.test(t));
          sources.unshift(...labels.slice(0,12));
        }
        for(const source of sources){
          const match=source.match(/Chương\s*\d+[^\n|]*/i);
          if(match)return match[0].replace(/\s*[-–]\s*TruyenDichAI.*/i,'').trim().slice(0,180);
        }
        return '';
      }
      function vietnameseScore(text){
        const words=(String(text||'').toLocaleLowerCase('vi').match(/[\p{L}\p{M}]+/gu)||[]);
        if(words.length<25)return 0;
        const common=new Set(('là có không một của cho với trong trên dưới người và đã được cũng như khi thì lại '+
          'này kia đó những các hắn ta ngươi cô anh họ bọn vào ra đi đến từ để sẽ vẫn còn '+
          'chỉ phải làm thấy biết nói hỏi đáp rằng nhưng đang vì rất hơn thật thế sao gì nào '+
          'đầu tay mắt mặt chân cơ giáp trạm tàu kiếm sắt thép chương lúc sau trước').split(/\s+/));
        return words.filter(w=>common.has(w)).length/words.length;
      }
      function visibleVisualText(root){
        // Reconstruct *rendered* grapheme order instead of DOM character order.
        // The site can place text spans with CSS visual-order transforms.
        const walker=document.createTreeWalker(root,NodeFilter.SHOW_TEXT);
        const pieces=[],range=document.createRange();
        const segmenter=typeof Intl.Segmenter==='function'?
          new Intl.Segmenter('vi',{granularity:'grapheme'}):null;
        let node,processed=0;
        while((node=walker.nextNode()) && processed<22000){
          const value=node.textContent||'';
          if(!value.trim())continue;
          const parent=node.parentElement;
          if(!parent||parent.closest('script,style,nav,header,footer,aside,form,[hidden],[aria-hidden="true"]'))continue;
          const css=getComputedStyle(parent);
          if(css.display==='none'||css.visibility==='hidden'||Number(css.opacity)===0)continue;
          const chars=segmenter?
            Array.from(segmenter.segment(value),x=>x.segment):Array.from(value);
          let offset=0;
          for(const ch of chars){
            const start=offset;offset+=ch.length;
            if(!ch.trim()){processed++;continue}
            range.setStart(node,start);range.setEnd(node,offset);
            const rect=range.getBoundingClientRect();
            if(rect.width>0.1&&rect.height>0.1){
              pieces.push({top:rect.top,left:rect.left,right:rect.right,
                txt:ch,size:parseFloat(css.fontSize)||20});
            }
            processed++;
            if(processed>=22000)break;
          }
        }
        range.detach?.();
        if(pieces.length<100 || processed>=22000)return '';
        pieces.sort((a,b)=>a.top-b.top||a.left-b.left);
        const lines=[];
        for(const glyph of pieces){
          const last=lines[lines.length-1];
          const tolerance=Math.max(3,glyph.size*.25);
          if(last&&Math.abs(glyph.top-last.top)<=tolerance)last.items.push(glyph);
          else lines.push({top:glyph.top,items:[glyph]});
        }
        const output=[];
        for(const line of lines){
          const letters=line.items.sort((a,b)=>a.left-b.left);
          let value='',prev=null;
          for(const p of letters){
            if(prev && p.left-prev.right>Math.max(3.5,Math.min(prev.size,p.size)*.22))value+=' ';
            value+=p.txt;prev=p;
          }
          if(value.trim())output.push(value.trim());
        }
        return output.join('\n').trim();
      }
      function bestVisibleText(root,raw){
        if(vietnameseScore(raw)>=.18)return raw;
        const visual=visibleVisualText(root);
        if(visual.length<450)return raw;
        return vietnameseScore(visual)>vietnameseScore(raw)+.065?visual:raw;
      }
      function readBody(){
        // For a paywalled provider, capture only paragraphs the signed-in
        // browser visibly renders. Never inspect hidden/locked content.
        if(laca){
          // PWA chapter text can live in divs/spans rather than <p> tags.
          // Collect only text visible in the authenticated browser.
          const selectors=[
            '[data-chapter-content]','[class*="chapter-content"]',
            '[class*="chapterContent"]','[class*="chapter-body"]',
            '[class*="reader-content"]','[class*="readerContent"]',
            '[class*="reading-content"]','[class*="readingContent"]',
            '.prose','[role="article"]','article','main'
          ];
          let best='',bestScore=0;
          for(const selector of selectors){
            for(const root of document.querySelectorAll(selector)){
              if(root.closest('[hidden],[aria-hidden="true"],nav,header,footer,aside,form'))continue;
              if(!root.getClientRects().length)continue;
              const css=getComputedStyle(root);
              if(css.display==='none'||css.visibility==='hidden')continue;
              const clone=root.cloneNode(true);
              clone.querySelectorAll('nav,header,footer,aside,script,style,button,form,iframe,[hidden],[aria-hidden="true"],[class*="advert"],[class*="comment"]').forEach(n=>n.remove());
              const paragraphs=Array.from(root.querySelectorAll('p,[data-paragraph]'))
                .filter(p=>p.getClientRects().length&&
                  getComputedStyle(p).visibility!=='hidden')
                .map(p=>(p.innerText||'').trim()).filter(Boolean);
              // innerText excludes CSS-hidden content; textContent may include locked paragraphs.
              const raw=(paragraphs.length>=3?paragraphs.join('\n\n'):(root.innerText||'')).trim();
              const candidate=bestVisibleText(root,raw);
              if(candidate.length<450||candidate.length>200000)continue;
              const navigationalLinks=root.querySelectorAll('a[href]').length;
              const lines=candidate.split(/\n+/).map(t=>t.trim()).filter(Boolean);
              const proseLines=lines.filter(t=>t.length>=35&&!/^(?:chương\s*\d+|đăng ký|nâng cấp|đọc tiếp|danh sách chương|vip)/iu.test(t));
              if(proseLines.length<3||navigationalLinks>Math.max(20,proseLines.length*2))continue;
              const score=proseLines.join('').length - navigationalLinks*60;
              if(score>bestScore){bestScore=score;best=candidate}
            }
          }
          return best;
        }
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
        const urlIsChapter=chapterURL(location.href);
        if(!laca&&!urlIsChapter)return;
        const heading=chapterTitle();
        if(!heading)return;
        const body=readBody();
        if(body.length<450)return;
        if(laca && vietnameseScore(body)<.12)return;
        // A Lacatruyen SPA can display a chapter without changing the
        // /story/<slug> location. Signal this only with visible prose + title.
        const pwaReader=laca&&!urlIsChapter&&
          (location.pathname==='/story/'+novelSlug || location.pathname==='/story/'+novelSlug+'/');
        if(!urlIsChapter&&!pwaReader)return;
        const fingerprint=location.href+'|'+heading+'|'+body.length+'|'+body.slice(-80);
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
          chapter:heading,body,readerVisible:laca,bookURL:lacaStoryURL(),
          nextUrl:neighbor(1),prevUrl:neighbor(-1)
        });
      }

      window.__hbookCaptureNow=()=>{
        if(!laca)return 'Nguồn này chưa hỗ trợ chế độ Đọc';
        let heading=chapterTitle();
        // Collect only visible DOM text, never preloaded/hidden VIP material.
        let body=readBody();
        if(body.length<450){
          const candidates=[
            ...document.querySelectorAll('main,article,[role="main"],[class*="reader"],[class*="content"]')
          ];
          for(const element of candidates){
            if(element.closest('[hidden],[aria-hidden="true"],nav,header,footer,aside,form'))continue;
            if(!element.getClientRects().length)continue;
            const css=getComputedStyle(element);
            if(css.display==='none'||css.visibility==='hidden')continue;
            const text=(element.innerText||'').trim();
            const prose=text.split(/\n+/).filter(line=>line.trim().length>=50);
            if(prose.length>=3 && prose.join('').length>=450 && text.length<200000 &&
               element.querySelectorAll('a[href]').length<20 && text.length>body.length)body=text;
          }
        }
        if(!heading){
          const visible=(document.body.innerText||'').split(/\n+/).map(t=>t.trim());
          heading=visible.find(line=>/^Chương\s*\d+\b/iu.test(line)&&line.length<150)||'';
        }
        if(!heading)return 'Chưa tìm thấy tên chương đang đọc';
        if(body.length<450)return 'Chưa tìm thấy phần chữ chương (ít nhất 450 ký tự)';
        if(vietnameseScore(body)<.12)return 'Trang đang xáo trộn ký tự; chưa thể lấy bản chữ đúng. Có thể tiếp tục đọc trực tiếp trên web.';
        if(body.length>200000)return 'Chương quá dài để nhập';
        const packet={
          url:location.href,chapter:heading,title:document.title.slice(0,180),
          bookTitle:'',body,readerVisible:true,bookURL:lacaStoryURL(),
          nextUrl:neighbor(1),prevUrl:neighbor(-1)
        };
        window.webkit.messageHandlers.autoChapter.postMessage(packet);
        return '';
      };


      function probeChapter(){
        if(!laca||!window.webkit?.messageHandlers?.chapterProbe)return;
        const title=chapterTitle();
        const body=readBody();
        window.webkit.messageHandlers.chapterProbe.postMessage({
          title,characters:body.length,score:vietnameseScore(body),
          path:location.pathname.slice(0,100)
        });
      }
      if(laca)setInterval(probeChapter,3500);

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
        dialog.addAction(UIAlertAction(title: "Xóa", style: .destructive) { _ in
            completionHandler(true)
        })
        present(dialog, animated: true)
    }

    func webView(_ webView: WKWebView,
                 createWebViewWith configuration: WKWebViewConfiguration,
                 for navigationAction: WKNavigationAction,
                 windowFeatures: WKWindowFeatures) -> WKWebView? {
        if let url = navigationAction.request.url, isSupportedSource(url) {
            if webView === chapterBrowser {
                chapterBrowser.load(URLRequest(url: url))
            } else {
                openSource(url)
            }
        }
        return nil
    }

    func webView(_ webView: WKWebView,
                 decidePolicyFor navigationAction: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        if !batchActive, webView === chapterBrowser, let target = navigationAction.request.url,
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
            if batchAwaitingCatalog { discoverFreeChapterLinks(); return }
            if batchActive {
                if batchRowMode && !batchRowClicked { clickBatchChapterRow() }
                else { chapterBrowser.evaluateJavaScript("window.__hbookRecheck?.()") }
                return
            }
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
              let source = URL(string: original) else { return }
        // PWA Lacatruyen may render the selected chapter directly on the
        // /story/<slug> page. Accept only native-validated visible chapter packets.
        let lacaPwa = isLacatruyenHost(source.host) &&
            (packet["readerVisible"] as? Bool == true) &&
            (packet["chapter"] as? String)?.range(of: #"^Chương\s*\d+"#, options: .regularExpression) != nil &&
            catalogRoot(from: source) != nil
        guard isChapterURL(source) || lacaPwa else { return }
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
