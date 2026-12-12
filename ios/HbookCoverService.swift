import UIKit
import WebKit
import ImageIO

// Separate from script fetch: only public HTTPS images, no cookies/credentials,
// bounded streaming downloads and decoder thumbnails. It never returns HTML.
final class HbookCoverService: NSObject, WKScriptMessageHandler, URLSessionDownloadDelegate {
    weak var webView: WKWebView?
    private struct Pending { let id: String; let url: String }
    private var pending: [Int: Pending] = [:] // delegate and WebKit callbacks on main
    private let cache = NSCache<NSString, NSString>()
    private lazy var session: URLSession = {
        let c = URLSessionConfiguration.ephemeral
        c.httpCookieStorage = nil; c.httpShouldSetCookies = false; c.urlCredentialStorage = nil
        c.httpMaximumConnectionsPerHost = 3; c.timeoutIntervalForRequest = 15; c.timeoutIntervalForResource = 25
        cache.countLimit = 100; cache.totalCostLimit = 8_000_000
        return URLSession(configuration: c, delegate: self, delegateQueue: .main)
    }()
    private func publicURL(_ text: String) -> URL? {
        guard text.utf8.count <= 2048, let u = URL(string: text), u.scheme == "https",
              u.user == nil, u.password == nil, u.port == nil, let host = u.host?.lowercased(),
              host.range(of: "^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\\.)+[a-z][a-z0-9-]*$", options: .regularExpression) != nil,
              !["localhost", "local", "internal", "test", "invalid", "home", "lan"].contains(host.components(separatedBy: ".").last ?? "") else { return nil }
        return u
    }
    private func reply(_ id: String, _ data: String = "", _ error: String = "") {
        guard let json = try? JSONSerialization.data(withJSONObject: ["requestId": id, "data": data, "error": error]) else { return }
        webView?.evaluateJavaScript("window.HbookCovers?.receive('\(json.base64EncodedString())')", completionHandler: nil)
    }
    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        guard message.webView === webView, message.frameInfo.isMainFrame,
              let p = message.body as? [String: Any], p["action"] as? String == "image",
              let id = p["requestId"] as? String, !id.isEmpty, id.count <= 100,
              let link = p["url"] as? String, let url = publicURL(link) else { return }
        if let hit = cache.object(forKey: link as NSString) { reply(id, hit as String); return }
        guard pending.count < 4 else { reply(id, "", "Ảnh bìa đang bận."); return }
        var request = URLRequest(url: url)
        request.setValue("image/jpeg,image/png,image/webp;q=0.9,image/*;q=0.8", forHTTPHeaderField: "Accept")
        request.setValue("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148", forHTTPHeaderField: "User-Agent")
        if let source = p["source"] as? String, let origin = publicURL(source), let host = origin.host {
            request.setValue("https://" + host + "/", forHTTPHeaderField: "Referer")
        }
        let task = session.downloadTask(with: request); pending[task.taskIdentifier] = Pending(id: id, url: link); task.resume()
    }
    func urlSession(_ session: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse, newRequest request: URLRequest, completionHandler: @escaping (URLRequest?) -> Void) {
        guard task.countOfBytesReceived <= 4_000_000,
              task.countOfBytesExpectedToReceive <= 4_000_000,
              let link = request.url?.absoluteString, publicURL(link) != nil else { completionHandler(nil); return }
        // Never forward source headers to another host on redirect.
        var next = request; next.setValue(nil, forHTTPHeaderField: "Referer"); completionHandler(next)
    }
    func urlSession(_ session: URLSession, downloadTask: URLSessionDownloadTask, didWriteData bytesWritten: Int64, totalBytesWritten: Int64, totalBytesExpectedToWrite: Int64) {
        if totalBytesWritten > 4_000_000 || totalBytesExpectedToWrite > 4_000_000 { downloadTask.cancel() }
    }
    func urlSession(_ session: URLSession, downloadTask: URLSessionDownloadTask, didFinishDownloadingTo location: URL) {
        guard let p = pending[downloadTask.taskIdentifier] else { return }
        guard let http = downloadTask.response as? HTTPURLResponse, http.statusCode == 200,
              http.mimeType?.hasPrefix("image/") == true,
              let size = try? location.resourceValues(forKeys: [.fileSizeKey]).fileSize, size <= 4_000_000,
              let source = CGImageSourceCreateWithURL(location as CFURL, [kCGImageSourceShouldCache: false] as CFDictionary),
              let thumb = CGImageSourceCreateThumbnailAtIndex(source, 0, [kCGImageSourceCreateThumbnailFromImageAlways: true,
                kCGImageSourceCreateThumbnailWithTransform: true, kCGImageSourceThumbnailMaxPixelSize: 510] as CFDictionary),
              let jpg = UIImage(cgImage: thumb).jpegData(compressionQuality: 0.7), jpg.count < 120_000 else {
            pending.removeValue(forKey: downloadTask.taskIdentifier); reply(p.id, "", "Không đọc được ảnh bìa từ CDN."); return
        }
        let data = "data:image/jpeg;base64," + jpg.base64EncodedString()
        cache.setObject(data as NSString, forKey: p.url as NSString, cost: data.utf8.count)
        pending.removeValue(forKey: downloadTask.taskIdentifier); reply(p.id, data)
    }
    func urlSession(_ session: URLSession, task: URLSessionTask, didCompleteWithError error: Error?) {
        guard let p = pending.removeValue(forKey: task.taskIdentifier) else { return }
        reply(p.id, "", "Không tải được ảnh bìa: " + (error?.localizedDescription ?? "CDN không trả ảnh."))
    }
}
