# Build Safari Extension IPA bằng GitHub Actions (không cần Mac riêng)

Đây là quy trình **build thử nghiệm không ký** từ Safari Extension hiện tại, không thay đổi PWA đang hoạt động.

## Trên iPhone

1. Mở GitHub repository `hiepqtv/truyen-reader` trong Safari.
2. Vào **Actions** → **Build Safari Extension IPA (unsigned)** → **Run workflow**.
3. Khi workflow thành công, mở run đó → **Artifacts** → tải **TruyenReaderSafari-unsigned-IPA**.
4. Giải nén artifact ZIP để lấy `TruyenReaderSafari-unsigned.ipa`.
5. Dùng ESign ký **cả ứng dụng và phần mở rộng .appex**, rồi cài ứng dụng.
6. Vào Cài đặt iOS → Safari → Phần mở rộng, cấp quyền cho Web Truyện Dịch và Truyện Reader.

## Điều kiện và giới hạn

- **Chưa xác nhận build thành công**, vì workflow phải chạy trên runner macOS GitHub.
- IPA này không có chữ ký Apple. ESign phải có chứng chỉ/provisioning profile hợp lệ **cho bundle ID của ứng dụng và extension**, không bảo đảm mọi chứng chỉ ESign đều dùng được.
- Nếu báo lỗi về bundle ID, entitlements, extension signing hoặc Xcode scheme, cần sửa workflow và project rồi build lại.
- Extension chỉ đọc nội dung hiện trong trang bạn đã mở và cho phép, không vượt Cloudflare.
- Nếu GitHub Actions macOS không khả dụng hoặc không được cấp quota, không thể xuất IPA bằng workflow này.
- Các bản PWA hiện tại không bị xóa hoặc chỉnh sửa bởi workflow.

## Xác minh trong IPA

Tệp `Payload/*.app/PlugIns/*.appex` phải tồn tại. Có IPA thôi chưa đủ; phần mở rộng phải được cài và hiện trong Safari.

Tham khảo Apple: https://developer.apple.com/documentation/safariservices/packaging-a-web-extension-for-safari
