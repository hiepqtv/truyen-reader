import Foundation
import WebKit
import CryptoKit
import ZIPFoundation

// Only the experimental app target links this service. Downloaded QT assets
// live outside the user's books/settings and never contain Gemini credentials.
final class HbookQTService: NSObject, WKScriptMessageHandler {
    weak var webView: WKWebView?
    private let work = DispatchQueue(label: "hbook.qt.local", qos: .userInitiated)
    private let lock = NSLock()
    private var activeID = ""
    private var engine: HbookQTNative?
    private var referenceEngine: HbookQTNative?
    private var installing = false
    private var installCancelled = false
    private var download: URLSessionDownloadTask?
    private var progressObservation: NSKeyValueObservation?
    private lazy var session: URLSession = {
        let config = URLSessionConfiguration.ephemeral
        config.httpCookieStorage = nil
        config.urlCache = nil
        config.timeoutIntervalForRequest = 90
        config.timeoutIntervalForResource = 600
        return URLSession(configuration: config)
    }()
    private var folder: URL {
        FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
            .appendingPathComponent("HbookQT/data-v1", isDirectory: true)
    }
    private let modelFiles: Set<String> = ["enc.mnn", "dec.mnn", "emb.bin", "emb_scale.bin", "short.bin", "vocab.txt", "src_pieces.txt", "norm.tsv", "config.json"]
    private let dictionaryFiles: Set<String> = ["VP.dic", "NE.dic", "HV.dic", "Pronouns.dic", "Rule.dic"]
    private let modelHash = "d16ecc049b5d6d480fd748cdc1cf5065a2c8377b3f86097629b9a958c9712cc3"
    private let dictionaryHash = "be864ceefd07e0379bd1d26af9f4808fc9a01cfe7a3ac795eaa9a8e4b5219adc"
    private var referenceFolder: URL { folder.deletingLastPathComponent().appendingPathComponent("reference-v1", isDirectory: true) }
    private func dictionaryLocation() -> URL? {
        for location in [folder, referenceFolder] {
            guard let data = try? Data(contentsOf: location.appendingPathComponent("installed.json")),
                  let marker = try? JSONSerialization.jsonObject(with: data) as? [String: String], marker["dictionary"] == dictionaryHash else { continue }
            let dictionary = location.appendingPathComponent("dictionary")
            if dictionaryFiles.allSatisfy({ FileManager.default.fileExists(atPath: dictionary.appendingPathComponent($0).path) }) { return dictionary }
        }
        return nil
    }
    private func ready() -> Bool {
        guard let data = try? Data(contentsOf: folder.appendingPathComponent("installed.json")),
              let marker = try? JSONSerialization.jsonObject(with: data) as? [String: String],
              marker["model"] == modelHash, marker["dictionary"] == dictionaryHash else { return false }
        return (modelFiles.map { "model/" + $0 } + dictionaryFiles.map { "dictionary/" + $0 }).allSatisfy {
            FileManager.default.fileExists(atPath: folder.appendingPathComponent($0).path)
        }
    }
    private func post(_ packet: [String: Any]) {
        guard let data = try? JSONSerialization.data(withJSONObject: packet) else { return }
        let encoded = data.base64EncodedString()
        DispatchQueue.main.async { [weak self] in
            self?.webView?.evaluateJavaScript("window.HbookQT?.receive('\(encoded)')", completionHandler: nil)
        }
    }
    private func status(_ message: String = "") {
        post(["action": "status", "ready": ready(), "dictionaryReady": dictionaryLocation() != nil, "installing": installing,
              "version": "qt6-dict20261208", "vpCount": 813992, "nameCount": 180628, "message": message])
    }
    private func isActive(_ id: String) -> Bool {
        lock.lock(); defer { lock.unlock() }; return activeID == id
    }
    private func cancel(_ id: String?) {
        lock.lock(); defer { lock.unlock() }
        if id == nil || activeID == id { activeID = ""; engine?.cancel() }
    }
    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        guard message.webView === webView, message.frameInfo.isMainFrame,
              let packet = message.body as? [String: Any], let action = packet["action"] as? String else { return }
        switch action {
        case "status": status()
        case "install": install()
        case "installDictionary": install(dictionaryOnly: true)
        case "cancelInstall": lock.lock(); installCancelled = true; lock.unlock(); download?.cancel()
        case "cancel": cancel(packet["requestId"] as? String)
        case "draft": draft(packet)
        case "lookup": lookup(packet)
        default: break
        }
    }
    private func lookup(_ packet: [String: Any]) {
        let id = packet["requestId"] as? String ?? ""
        guard !id.isEmpty, id.count <= 120, !installing, let location = dictionaryLocation(),
              let text = packet["text"] as? String, text.utf8.count <= 150000,
              let terms = packet["terms"] as? [[String: String]], terms.count <= 2000 else {
            post(["action": "lookup", "requestId": id, "error": "Chưa sẵn sàng từ điển QT; tiếp tục dịch nguyên tác."])
            return
        }
        cancel(nil); lock.lock(); activeID = id; lock.unlock()
        work.async { [weak self] in
            guard let self, self.isActive(id) else { return }
            do {
                let local: HbookQTNative
                if let existing = self.referenceEngine { local = existing }
                else {
                    local = try HbookQTNative(dictionaryFolder: location.path)
                    self.referenceEngine = local
                }
                let result = try local.referenceText(text, terms: terms)
                guard self.isActive(id) else { return }
                self.post(["action": "lookup", "requestId": id, "terms": result, "version": "qt-ref1-dict20261208"])
            } catch {
                guard self.isActive(id) else { return }
                self.referenceEngine = nil
                self.post(["action": "lookup", "requestId": id, "error": "Tra từ QT: " + error.localizedDescription])
            }
            self.lock.lock(); if self.activeID == id { self.activeID = "" }; self.lock.unlock()
        }
    }
    private func draft(_ packet: [String: Any]) {
        guard !installing, ready(), let id = packet["requestId"] as? String, id.count <= 120,
              let entries = packet["entries"] as? [[String: Any]], !entries.isEmpty, entries.count <= 200,
              entries.allSatisfy({ ($0["id"] as? Int) != nil && (($0["text"] as? String)?.utf8.count ?? Int.max) <= 100000 }),
              let style = packet["style"] as? String, ["hd", "co", "nt"].contains(style) else {
            post(["action": "draft", "requestId": packet["requestId"] as? String ?? "", "error": "QT AI chưa sẵn sàng. Hãy tải dữ liệu trong cài đặt."])
            return
        }
        let ids = entries.compactMap { $0["id"] as? Int }
        guard Set(ids).count == ids.count, ids.allSatisfy({ $0 >= 0 && $0 <= 1000000 }), entries.reduce(0, { $0 + (($1["text"] as? String)?.utf8.count ?? 0) }) <= 150000 else { return }
        let terms = packet["terms"] as? [[String: String]] ?? []
        guard terms.count <= 2000 else {
            post(["action": "draft", "requestId": id, "error": "QT: quá nhiều mục từ điển trong một nhóm."])
            return
        }
        let common = packet["commonNames"] as? Bool ?? false
        cancel(nil)
        lock.lock(); activeID = id; lock.unlock()
        work.async { [weak self] in
            guard let self, self.isActive(id) else { return }
            do {
                self.lock.lock(); let existing = self.engine; self.lock.unlock()
                let local: HbookQTNative
                if let existing { local = existing }
                else {
                    local = try HbookQTNative(modelFolder: self.folder.appendingPathComponent("model").path,
                                              dictionaryFolder: self.folder.appendingPathComponent("dictionary").path)
                    self.lock.lock(); self.engine = local; self.lock.unlock()
                }
                local.resetCancellation()
                guard self.isActive(id) else { local.cancel(); return }
                var result: [[String: Any]] = []; var neural = 0; var fallback = 0
                var glossary: [String: String] = [:]
                for (index, entry) in entries.enumerated() {
                    guard self.isActive(id) else { return }
                    let item = try local.draftText(entry["text"] as? String ?? "", terms: terms, style: style, commonNames: common)
                    guard let text = item["text"] as? String, !text.isEmpty else { throw self.failure("QT trả về đoạn trống.") }
                    result.append(["id": entry["id"] as! Int, "text": text])
                    neural += (item["neural"] as? NSNumber)?.intValue ?? 0
                    fallback += (item["fallback"] as? NSNumber)?.intValue ?? 0
                    for term in item["terms"] as? [[String: String]] ?? [] {
                        if let source = term["source"], let target = term["target"], glossary.count < 100 { glossary[source] = target }
                    }
                    self.post(["action": "progress", "requestId": id, "done": index + 1, "total": entries.count])
                }
                guard self.isActive(id) else { return }
                self.post(["action": "draft", "requestId": id, "translations": result, "neural": neural,
                           "fallback": fallback, "terms": glossary.map { ["source": $0.key, "target": $0.value] },
                           "version": "qt6-dict20261208"])
                self.lock.lock(); if self.activeID == id { self.activeID = "" }; self.lock.unlock()
            } catch {
                guard self.isActive(id) else { return }
                self.post(["action": "draft", "requestId": id, "error": "QT AI: " + error.localizedDescription])
                self.lock.lock(); self.engine = nil; if self.activeID == id { self.activeID = "" }; self.lock.unlock()
            }
        }
    }
    private func failure(_ text: String) -> NSError {
        NSError(domain: "HbookQT", code: 1, userInfo: [NSLocalizedDescriptionKey: text])
    }
    private func hash(_ url: URL) throws -> String {
        let file = try FileHandle(forReadingFrom: url); defer { try? file.close() }
        var digest = SHA256()
        while let bytes = try file.read(upToCount: 1024 * 1024), !bytes.isEmpty { digest.update(data: bytes) }
        return digest.finalize().map { String(format: "%02x", $0) }.joined()
    }
    private func extract(_ zip: URL, into destination: URL, expected: Set<String>) throws {
        let archive = try Archive(url: zip, accessMode: .read)
        var found = Set<String>(); var size: UInt64 = 0
        for entry in archive {
            guard entry.type == .file, expected.contains(entry.path), found.insert(entry.path).inserted else { throw failure("Gói QT có tệp không hợp lệ.") }
            size += entry.uncompressedSize
            guard size <= 150 * 1024 * 1024 else { throw failure("Gói QT quá lớn.") }
        }
        guard found == expected else { throw failure("Gói QT thiếu dữ liệu.") }
        try FileManager.default.createDirectory(at: destination, withIntermediateDirectories: true)
        for entry in archive { _ = try archive.extract(entry, to: destination.appendingPathComponent(entry.path)) }
    }
    private func install(dictionaryOnly: Bool = false) {
        guard !installing else { return }
        cancel(nil); installing = true; status(dictionaryOnly ? "Đang tải từ điển QT…" : "Đang tải dữ liệu QT AI…")
        lock.lock(); installCancelled = false; lock.unlock()
        let parent = folder.deletingLastPathComponent()
        let stage = parent.appendingPathComponent("stage-" + UUID().uuidString, isDirectory: true)
        let destination = dictionaryOnly ? referenceFolder : folder
        do { try FileManager.default.createDirectory(at: stage, withIntermediateDirectories: true) }
        catch { installing = false; status(error.localizedDescription); return }
        let allDownloads = [
            ("https://github.com/Darkrai9x/vbook-settings/releases/download/qt-ai/qtai_model.zip", modelHash, modelFiles, "model"),
            ("https://raw.githubusercontent.com/Darkrai9x/vbook-settings/6d3626051f7fb67c7d51b34bbe8611eaa62bd00e/translate2.zip", dictionaryHash, dictionaryFiles, "dictionary")
        ]
        let downloads = dictionaryOnly ? Array(allDownloads.suffix(1)) : allDownloads
        func finish(_ error: Error?) {
            DispatchQueue.main.async {
                self.installing = false; self.progressObservation = nil; self.download = nil
                if let error { try? FileManager.default.removeItem(at: stage); self.status("Chưa cài dữ liệu QT: " + error.localizedDescription) }
                else { self.status(dictionaryOnly ? "Từ điển QT · 813.992 mục VP · sẵn sàng tham khảo." : "QT AI v6 · 813.992 mục VP · sẵn sàng.") }
            }
        }
        func next(_ index: Int) {
            self.lock.lock(); let cancelled = self.installCancelled; self.lock.unlock()
            if cancelled { finish(self.failure("Đã hủy tải.")); return }
            if index == downloads.count {
                self.work.async {
                    do {
                        self.lock.lock(); let cancelled = self.installCancelled; self.lock.unlock()
                        if cancelled { throw self.failure("Đã hủy tải.") }
                        let marker = try JSONSerialization.data(withJSONObject: dictionaryOnly ? ["dictionary": self.dictionaryHash] : ["model": self.modelHash, "dictionary": self.dictionaryHash])
                        try marker.write(to: stage.appendingPathComponent("installed.json"), options: .atomic)
                        self.lock.lock(); self.engine = nil; self.lock.unlock()
                        self.referenceEngine = nil
                        let fm = FileManager.default; let backup = parent.appendingPathComponent(dictionaryOnly ? "previous-reference" : "previous")
                        try? fm.removeItem(at: backup)
                        if fm.fileExists(atPath: destination.path) { try fm.moveItem(at: destination, to: backup) }
                        do { try fm.moveItem(at: stage, to: destination) }
                        catch { if fm.fileExists(atPath: backup.path) { try? fm.moveItem(at: backup, to: destination) }; throw error }
                        var url = destination; var values = URLResourceValues(); values.isExcludedFromBackup = true
                        try? url.setResourceValues(values); try? fm.removeItem(at: backup); finish(nil)
                    } catch { finish(error) }
                }
                return
            }
            let item = downloads[index]
            let task = self.session.downloadTask(with: URL(string: item.0)!) { temp, response, error in
                guard let temp, let response = response as? HTTPURLResponse, response.statusCode == 200, error == nil else { finish(error ?? self.failure("Không tải được dữ liệu QT.")); return }
                let zip = stage.appendingPathComponent(item.3 + ".zip")
                do { try FileManager.default.moveItem(at: temp, to: zip) } catch { finish(error); return }
                self.work.async {
                    do {
                        guard try self.hash(zip) == item.1 else { throw self.failure("Gói QT đã thay đổi hoặc tải bị lỗi. Cần bản dữ liệu đúng phiên bản.") }
                        try self.extract(zip, into: stage.appendingPathComponent(item.3), expected: item.2)
                        try FileManager.default.removeItem(at: zip)
                        DispatchQueue.main.async { next(index + 1) }
                    } catch { finish(error) }
                }
            }
            self.download = task
            self.progressObservation = task.progress.observe(\.fractionCompleted, options: [.new]) { progress, _ in
                let percent = max(0, min(100, Int(progress.fractionCompleted * 100)))
                self.post(["action": "installProgress", "message": "Tải " + (item.3 == "model" ? "mô hình" : "từ điển") + " QT · \(percent)%"])
            }
            task.resume()
        }
        next(0)
    }
}
