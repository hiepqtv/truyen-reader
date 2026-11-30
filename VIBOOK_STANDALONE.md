# Vibook — iPhone reader không phụ thuộc GitHub Pages

**Nhánh riêng:** `experiment/vibook-standalone`. Bản ổn định `main` và `experiment/reader-auto-chapter` không bị thay đổi.

## Kiến trúc

- `Vibook.app/VibookWeb/index.html`, `app.js`, `style.css`, web manifest và icon được chép **vào IPA** trong GitHub Actions.
- `ios/ReaderViewController.swift` tải `index.html` bằng `WKWebView.loadFileURL`, không mở `hiepqtv.github.io`.
- WebView nguồn riêng tiếp tục tải chương từ `https://webtruyendich.com`, cho phép website xử lý Cloudflare bình thường; tự nhập bản dịch khi đã sẵn sàng.
- Bộ đọc, danh sách chương, Bookerly do người dùng nạp, từ điển thay thế, theme và phân trang giữ nguyên.
- Chương/trạng thái đọc/từ điển lưu tại `localStorage` và được sao lưu thêm vào `Application Support/VibookBackup` ở thiết bị, khôi phục khi WebKit đổi đường dẫn `file://` giữa các bản cập nhật.
- Bundle ID `com.hiepqtv.vibook`, URL scheme `vibook://`, App Group `group.com.hiepqtv.vibook`; cài **song song** Truyện Reader Auto.
- Không tự chuyển dữ liệu từ ứng dụng Truyện Reader Auto cũ sang Vibook, do Apple tách sandbox của các bundle ID khác nhau.

## Kiểm thử

1. GitHub Actions → **Build Vibook standalone IPA** → workflow trên nhánh này → tải artifact `Vibook-unsigned-IPA`.
2. Ký `Vibook-unsigned.ipa` bằng ESign, cài song song ứng dụng cũ.
3. Ngắt Internet, mở Vibook: giao diện và các chương đã lưu phải mở bình thường. Các chương mới sẽ cần Internet.
4. Kết nối Internet, thử danh sách chương → chọn chương → tự nhận bản dịch khi Web Truyện Dịch đã tải.
5. Sửa từ điển, đổi theme, thay cỡ chữ, đọc vài trang, đóng mở lại ứng dụng; xác minh tiến độ.
6. Cài đè phiên bản Vibook mới cùng bundle ID; xác minh giữ dữ liệu.
7. Không chuyển repository thành private cho đến khi thử thành công các mục trên.

**Trạng thái:** Mã đã thay đổi và GitHub Actions được cấu hình build; chưa thể xác nhận chạy thực tế trên iPhone hoặc Cloudflare khi dùng trình duyệt nhúng trong Vibook.
