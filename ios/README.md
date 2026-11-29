# Truyện Reader iOS – ứng dụng toàn màn hình + Safari Extension

## Đã triển khai trong mã nguồn

- App chính dùng `WKWebView` toàn màn hình (không thanh địa chỉ Safari), tải giao diện đọc hiện tại tại `https://hiepqtv.github.io/truyen-reader/`.
- Extension đọc **nội dung đã xuất hiện** trên trang Web Truyện Dịch sau xác minh Cloudflare.
- `background.js` dùng Safari Native Messaging để chuyển chương cho `SafariWebExtensionHandler.swift`.
- App và Extension dùng chung `group.com.hiepqtv.truyenreader` qua `UserDefaults(suiteName:)`.
- Nút mở app dùng scheme `truyenreader://open` nếu nhận được xác nhận native; nếu không, quay về trang Reader trên Safari.
- App nạp gói chương từ App Group rồi gửi đến trình phân trang hiện có; thư viện, cấu hình và Bookerly lưu riêng trong bộ nhớ WKWebView của app (khác dữ liệu Safari/PWA).

## Build IPA qua GitHub

Actions → **Build Safari Extension IPA (unsigned)** → Run workflow → Artifacts.
Chương trình `ios/patch_generated.py` sẽ chỉnh dự án Xcode được công cụ Safari converter sinh ra và cài mã app + handler.

**Chưa xác minh workflow mới build thành công:** nếu bộ chuyển đổi Xcode đổi tên lớp/tệp, bước tích hợp sẽ dừng với thông báo cụ thể để sửa tiếp. Không thay đổi mã PWA v19.

## Điều kiện ký iOS rất quan trọng

Để cầu nối native hoạt động, **cả app và extension phải được ký với provisioning profiles có App Group entitlement** cho `group.com.hiepqtv.truyenreader`. App Group phải được đăng ký với đúng Apple Developer Team. Chứng chỉ ESign ký IPA thông thường **không bảo đảm có quyền App Group**. Nếu thiếu, iOS có thể từ chối cài app hoặc cầu nối không hoạt động. Bản unsigned CI chỉ xác nhận build, không xác nhận quyền ký.

## Kiểm thử cần làm

1. Cài IPA đã ký hợp lệ và bật Extension trong cài đặt Safari.
2. Mở TruyenReaderSafari từ màn hình chính: giao diện đọc không có thanh địa chỉ.
3. Trong Safari, mở chương đã hiện bản dịch; nhấn Đọc bằng Truyện Reader.
4. Nếu native bridge được cấp quyền, app mở ra và hiển thị đúng chương vừa lấy.
5. Kiểm tra quay lại, phân trang, lưu vị trí, cỡ chữ và font Bookerly trong app.

**Giới hạn:** Không thể tự động vượt Cloudflare hoặc đảm bảo lấy chương chưa được tải. Ứng dụng chính cần có mạng để tải giao diện Reader khi khởi động lần đầu.

## Khắc phục lỗi mở ứng dụng rồi văng (2026-11-30)

Build đầu của native reader có thể giữ lại các kết nối `IBOutlet` của giao diện Storyboard do Xcode tự tạo, trong khi `ViewController` được thay thế hoàn toàn. Khi iOS nạp Storyboard, kết nối IBOutlet không còn tồn tại có thể gây `NSUnknownKeyException` và ứng dụng thoát ngay.

Bản vá `ios/patch_generated.py` hiện loại bỏ các kết nối Storyboard cũ khỏi `ViewController` và dừng build nếu không phát hiện đúng một scene. Đây là **nguyên nhân nghi ngờ**, chưa xác nhận bằng crash log thiết bị.

Nếu sau khi cài bản mới vẫn văng: trên iPhone vào **Cài đặt → Quyền riêng tư & Bảo mật → Phân tích & Cải tiến → Dữ liệu phân tích**, tìm bản ghi gần nhất có tên `TruyenReaderSafari` hoặc `JetsamEvent`; bản ghi lỗi có thể giúp phân biệt crash Storyboard, ký App Groups và lỗi WebKit. Không gửi dữ liệu định danh hoặc nội dung nhạy cảm từ báo cáo.
