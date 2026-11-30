import Foundation
import SafariServices

// Safari native messaging endpoint (called by extension background.js).
// Only user-visible, already-rendered text from the allowed source is persisted.
class SafariWebExtensionHandler: NSObject, NSExtensionRequestHandling {
    private let groupID = "group.com.hiepqtv.truyenreader.auto"

    func beginRequest(with context: NSExtensionContext) {
        let item = context.inputItems.first as? NSExtensionItem
        let info = item?.userInfo as? [String: Any]
        let request = info?[SFExtensionMessageKey] as? [String: Any] ?? [:]
        var reply: [String: Any] = ["ok": false]
        if request["type"] as? String == "STORE_CHAPTER",
           let packet = request["packet"] as? [String: Any],
           let sourceString = packet["url"] as? String,
           let source = URL(string: sourceString),
           source.scheme == "https",
           ["webtruyendich.com", "www.webtruyendich.com"].contains(source.host ?? ""),
           let body = packet["body"] as? String,
           body.count >= 100 && body.count <= 200_000,
           let defaults = UserDefaults(suiteName: groupID) {
            defaults.set(packet, forKey: "pendingChapter")
            reply = ["ok": true]
        } else {
            reply["error"] = "Invalid chapter or App Group unavailable"
        }
        let result = NSExtensionItem()
        result.userInfo = [SFExtensionMessageKey: reply]
        context.completeRequest(returningItems: [result], completionHandler: nil)
    }
}
