# Truyện Reader Auto – bản thử nghiệm độc lập

Nhánh: `experiment/reader-auto-chapter`. **Không gộp vào main.**

## Khác biệt

- Tạo IPA `TruyenReaderAuto-unsigned.ipa`, bundle ID `com.hiepqtv.truyenreader.auto`, scheme `truyenreaderauto://`.
- WKWebView thứ hai tải trực tiếp trang chương `webtruyendich.com` bằng JavaScript và cookie của chính website. Khi phát hiện nội dung chương đủ dài và ổn định ít nhất ba lần kiểm tra, tự đưa bản sao văn bản vào trình đọc.
- Không yêu cầu bấm nút trên trang dịch. Khi chạm để đọc chương kế tiếp chưa có cache, ứng dụng mở trang nguồn trong panel riêng và tự nhập sau khi bản dịch xuất hiện.
- Nếu xuất hiện xác minh Cloudflare, người dùng có thể xác minh trong panel như khi duyệt website; không có cơ chế vượt Cloudflare. Nếu trang từ chối WKWebView, tự động lấy chương có thể thất bại.
- Extension của bản thử nghiệm không chèn giao diện vào Safari để tránh xung đột với Extension bản ổn định.
- Giao diện đọc và từ điển sử dụng phiên bản web được host tại `hiepqtv.github.io/truyen-reader/`. Dữ liệu WKWebView thuộc app thử nghiệm được iOS lưu tách biệt bản ổn định; không có tính năng tự chuyển toàn bộ thư viện sang app mới.

## Chạy thử

1. Vào [GitHub Actions](https://github.com/hiepqtv/truyen-reader/actions/workflows/build-safari-extension.yml?query=branch%3Aexperiment%2Freader-auto-chapter) và kiểm tra workflow **Build TruyenReader Auto IPA (experimental)**.
2. Khi workflow xanh, tải artifact `TruyenReaderAuto-unsigned-IPA`, giải nén lấy IPA.
3. Ký bằng ESign, giữ nguyên bundle ID khác bản chính, cài **song song**. Nếu chứng chỉ không phù hợp App Group, chức năng nhúng trang vẫn làm việc, nhưng bridge từ Extension có thể không hoạt động.
4. Trong bản Auto, thêm một truyện với URL chương thật (một lần), rồi chọn mở trang gốc. WebView sẽ tự nhận và nhập bản dịch. Ở cuối chương, chuyển sang chương kế sẽ lặp lại quy trình.

## Giới hạn / kiểm thử

- Mã chưa được xác nhận chạy trên iPhone; ưu tiên kiểm thử trang có bản dịch tự tải, trang yêu cầu xác minh Cloudflare, việc chuyển chương, trạng thái offline và dữ liệu đọc.
- Không thay thế nội dung trang web và không thử né hệ thống bảo vệ của nguồn.
- Nếu ứng dụng nguồn thay đổi cấu trúc DOM, bộ trích xuất sẽ cần điều chỉnh. Không khẳng định có thể tự tải ở mọi trang.

## Danh sách chương (bản Auto)

- Trong giao diện đọc, chạm biểu tượng **☷** cạnh nút ba chấm để mở danh sách chương từ trang giới thiệu truyện ngay trong WebView của ứng dụng.
- Có thể chạm liên kết chương trực tiếp trên trang nguồn. Khi nội dung dịch ổn định, ứng dụng tự lấy và quay về chế độ đọc.
- Thanh trên có ô **Số chương** và nút **Tìm**. Bản thử nghiệm thử trang danh sách theo tham số `?page=` (khoảng 50 chương/trang), rồi chỉ mở **liên kết chương có thật tìm thấy trên trang**. Nếu trang không có liên kết chính xác, vẫn có thể duyệt và bấm thủ công trong trang nguồn; ứng dụng không tự tạo URL chương.
- Website thay đổi cách phân trang hoặc chặn tải danh sách sẽ ảnh hưởng việc tìm kiếm tự động. Phần này chưa được xác nhận chạy trên iPhone, trong khi luồng tự tải chương đã được người dùng thử thành công ở bản trước.
- Không có thay đổi nào đối với nhánh `main` hoặc kho dữ liệu bản ổn định.
