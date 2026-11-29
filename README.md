# Truyện Reader PWA — bản thử nghiệm

## Chức năng
- Thư viện nhiều truyện (thêm/sửa/xóa), nhập URL chương Web Truyện Dịch.
- Đọc văn bản chương TXT hoặc dán nội dung bằng giao diện nền đen, chữ serif, căn đều hai lề.
- Tự phân trang theo khung màn hình, chạm mép trái **hoặc** mép phải để tiến trang, vuốt sang trái để tiến trang, vuốt sang phải để lùi trang.
- Lưu tiến độ cục bộ (localStorage), chỉnh cỡ chữ, giãn dòng, theme, font.
- Nút mở liên kết chương gốc trên website.

## Hạn chế quan trọng
- Chưa có kết nối trích xuất nội dung tự động từ Web Truyện Dịch. Nguồn có nội dung tải động và/hoặc Cloudflare; PWA khác tên miền không thể giả định quyền truy cập HTML do CORS. Không triển khai vượt Cloudflare.
- Chưa có chuyển chương tự động; chỉ phân trang nội dung từng chương do người dùng cung cấp.
- Tiến độ dựa trên số trang; khi đổi font có thể thay đổi chút ít.
- Chưa kiểm thử thực tế trên iPhone.
- Dữ liệu localStorage chỉ có trên thiết bị/trình duyệt hiện tại, có thể bị mất khi xóa dữ liệu Safari.

## Cài bằng iPhone, không cần Mac
1. Giải nén zip (ứng dụng Files của iPhone).
2. Đưa toàn bộ các tệp **bên trong** thư mục TruyenReaderPWA lên một website HTTPS tĩnh: ví dụ tạo repository GitHub trên Safari, upload các file vào root, bật Settings → Pages → Deploy from branch → main / root. Trang sẽ có dạng `https://<username>.github.io/<repository>/`.
3. Mở liên kết HTTPS đó bằng Safari trên iPhone → Chia sẻ → Thêm vào Màn hình chính.
4. Mở app từ màn hình chính. Truyện mẫu đã có URL; nhấn vào truyện, chọn nhập nội dung để dán text hoặc tải lên TXT.

**Không thể chỉ mở `index.html` bằng app Files rồi cài PWA:** service worker và cài màn hình chính cần HTTPS, trừ môi trường phát triển localhost.

## Kiểm tra kỹ thuật
- Nên kiểm tra trên Safari thật: phân trang, vuốt, keyboard, safe area, chế độ standalone.
- Kiểm tra nội dung tải tự động từ website là một bài thử riêng trên cùng thiết bị; chưa đạt và chưa tích hợp.
