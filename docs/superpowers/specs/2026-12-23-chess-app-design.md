# Ứng dụng cờ vua luyện tập: thiết kế

Trạng thái: người dùng đã duyệt (bản đề xuất ngắn, chơi online với bạn bè qua link).

## Mục đích
Giúp người dùng luyện cờ lên trình: giải thế cờ là trọng tâm, đấu máy 1200–2500 (thang gần đúng chess.com), chơi online với bạn bè qua link mời.

## Phạm vi
- **Thế cờ:** bài khó/dễ dần theo điểm người chơi; luyện theo chủ đề; gợi ý, xem lời giải; bài mỗi ngày; chế độ tính giờ (3 phút, 5 phút, sai 3 lần là dừng); ôn bài đã sai.
- **Đấu với máy:** 14 mức 1200…2500, bước 100; chọn màu quân, đồng hồ. Chế độ luyện tập thêm gợi ý, đi lại, cảnh báo nước hỏng.
- **Online:** tạo phòng, gửi link, đồng hồ, xin hòa, đầu hàng, đấu lại, tự nối lại. Không cần tài khoản.
- **Phân tích sau ván:** độ chính xác, phân loại nước đi, nước tốt nhất, tên khai cuộc.
- **Hồ sơ:** lịch sử ván, biểu đồ điểm, chuỗi ngày luyện; lưu trên thiết bị.
- Giao diện tiếng Việt, dùng tốt trên điện thoại và máy tính, phong cách riêng.

## Ngoài phạm vi
Bài học video, câu lạc bộ, giải đấu, bot nhân vật, tài khoản, ghép người lạ, chống gian lận.

## Không được
Sao chép thương hiệu, hình ảnh hay kho bài của chess.com; khẳng định mức Elo là chính xác tuyệt đối.

## Các cách đã cân nhắc
1. **Bạn bè qua link, không tài khoản (đã chọn):** nhẹ, dùng được ngay.
2. Mở cho người lạ: cần tài khoản, ghép cặp, chống gian lận và lượng người chơi đủ lớn.

## Quyết định kỹ thuật (người làm tự chọn)
- Web tĩnh: Vite, React, TypeScript, chess.js, chessground. Định tuyến bằng `#` để đặt được ở mọi nơi.
- Máy: Stockfish 19 lite (một luồng) chạy trong trình duyệt. Sức cờ không phụ thuộc máy nhanh hay chậm vì giới hạn theo độ sâu.
- Thế cờ: một phần chọn lọc của kho Lichess (CC0), chia tệp theo khoảng điểm.
- Khai cuộc: lichess-org/chess-openings (CC0).
- Online: Supabase. Bảng phòng đóng kín, chỉ thao tác qua hàm; mỗi người giữ một mã bí mật; đồng hồ do máy chủ quyết định; hai máy khách tự kiểm tra luật cờ.
- Giấy phép GPL-3.0-or-later vì đi kèm Stockfish và chessground.
