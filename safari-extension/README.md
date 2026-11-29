# Truyện Reader – Safari Web Extension (iPhone)

**Trạng thái:** bản nguyên mẫu v0.2.0; đã nối đường chuyển nội dung vào PWA v19, chưa đóng gói/ký và chưa kiểm thử trên iPhone.

## Mục tiêu
- Chỉ chạy trên `webtruyendich.com` và `hiepqtv.github.io/truyen-reader/`.
- Đọc nội dung chương đã xuất hiện trong trang Safari **sau khi người dùng xác minh Cloudflare**, không vượt xác minh hay gọi API ẩn.
- Hiện nút **Đọc bằng Truyện Reader** ngay trên trang chương.
- Tùy chọn **Tự lấy chương khi mở trang** (tắt mặc định). Khi bật, mỗi lần người dùng mở một chương và nội dung đã tải xong, tiện ích tự lưu bản đang hiển thị rồi chuyển về Reader.
- Chuyển nội dung trực tiếp qua bộ nhớ tiện ích trên thiết bị và xác nhận PWA đã nhập thành công trước khi xoá gói chờ; không dùng URL dài hoặc Clipboard.
- Tự lưu liên kết **Chương tiếp** nếu trang có liên kết rõ ràng. Không tự đoán tên URL chương tiếp theo.

## Tệp
- `manifest.json`: khai báo quyền tối thiểu, hai trang web được phép.
- `source.js`: nhận nội dung trang đang mở, nhận diện liên kết chương tiếp, tùy chọn tự mở Reader.
- `reader-bridge.js`: chuyển gói chương từ lưu trữ tiện ích sang Reader.

## Đóng gói iOS không có Mac
Apple hỗ trợ **Safari Web Extension Packager trên App Store Connect** từ trình duyệt. Cần tài khoản Apple Developer Program và quyền tạo ứng dụng trên App Store Connect.
1. Tạo ứng dụng iOS trong App Store Connect.
2. Vào **Users and Access → Xcode Cloud → Safari Web Extension Packager → Upload**.
3. Tải lên ZIP gồm **các tệp ở thư mục này tại gốc ZIP**, không có thư mục bao ngoài.
4. Chờ Apple đóng gói, kiểm tra cảnh báo tương thích, rồi phát hành bản thử qua **TestFlight**.
5. Trên iPhone, cài ứng dụng qua TestFlight, bật tiện ích tại **Cài đặt → Safari → Phần mở rộng**; cho phép truy cập hai tên miền được khai báo.

Tài liệu: https://developer.apple.com/documentation/safariservices/packaging-and-distributing-safari-web-extensions-with-app-store-connect

## Hạn chế
- Chưa xác minh chính xác bộ chọn DOM của từng kiểu chương và trạng thái bản dịch trên website.
- Phải được Safari cấp quyền truy cập website.
- Tự động chuyển trang chỉ hoạt động khi người dùng đã mở trang chương và bản dịch đã hiện; không tự vượt Cloudflare, không thu thập hàng loạt.
- Web app/PWA không thể tự kích hoạt mã extension nếu extension chưa cài trên iPhone.
- Nên kiểm thử với chương 1691 → 1692 trước khi bật chế độ tự động.

## v0.3 – Sửa lỗi bấm nút không rời Web Truyện Dịch

Khi chương được phát hiện, extension tự lưu gói nội dung trước. Nút **Đọc bằng Truyện Reader** giờ là liên kết HTML trực tiếp (không dựa hoàn toàn vào điều hướng JavaScript bất đồng bộ). Nếu tự động điều hướng bị Safari chặn, người dùng vẫn có thể chạm nút. Cần build và ký lại IPA để nhận code extension mới; cập nhật PWA qua GitHub Pages không thể thay code đã đóng gói trong Safari Extension.

Chú ý: nút mở Truyện Reader **trong tab Safari**, không thể ép iOS tự mở phiên bản PWA đã cài vào màn hình chính. Dữ liệu localStorage của hai môi trường có thể khác nhau.
