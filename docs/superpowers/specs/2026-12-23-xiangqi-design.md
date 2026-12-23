# Cờ tướng trong app Ô Cờ

**Đã duyệt ngày 2026-12-23** ("Làm như đề xuất"), theo bản tóm tắt gửi trong chat.

## Mục đích
Người dùng muốn cờ tướng có đủ các phần như cờ vua đã làm: giải thế cờ để luyện, đấu máy 1200–2500, chơi với bạn qua link, phân tích ván.

## Người dùng thấy gì
- Nút "Cờ vua / Cờ tướng" ở đầu trang. Điểm, lịch sử, bài cần ôn tách riêng từng môn. Phần cờ vua và các link cũ giữ nguyên.
- Bàn 9x10 có sông và cung, quân tròn chữ Hán; tùy chọn quân ghi chữ Việt. Đỏ đi trước.
- Nước đi ghi kiểu Việt Nam: `P2-5`, `M8.7`, `X1/1`; hai quân cùng cột dùng `t`/`s` (trước/sau).
- Thế cờ: bài khó dần, mỗi ngày, tính giờ, ôn bài sai; chủ đề chiếu hết 1/2/3 nước, bắt quân, tàn cuộc, và đòn quen thuộc chỉ khi lọc được chính xác.
- Đấu máy: 14 mức, gợi ý, đi lại, cảnh báo nước hỏng.
- Bạn bè: cùng máy chủ; phòng ghi rõ môn cờ.
- Phân tích như cờ vua; tên khai cuộc chỉ có loại chính.
- Luật: hết nước đi là thua; hai Tướng không đối mặt; chiếu dai thua; lặp khác thì hòa; 60 nước không ăn quân thì hòa; hai bên hết quân tấn công thì hòa.

## Giới hạn nói rõ với người dùng
Mức 1200–2500 và độ khó thế cờ là ước lượng, không so được với thang nào có sẵn.

## Không làm
Cờ úp; luật "đuổi quân" chi tiết của giải đấu; nhập ván từ phần mềm khác.

## Cách làm đã cân nhắc
1. **Dùng chung màn hình qua một lớp "môn cờ" (chọn).** Mỗi môn cung cấp luật, máy, bàn cờ, kho bài, chữ hiển thị. Sửa một chỗ được cả hai môn.
2. Chép các trang thành bản riêng cho cờ tướng: nhanh lúc đầu, về sau lỗi phải sửa hai nơi.
3. App riêng: người dùng đã yêu cầu tích hợp vào app này.

**Máy chơi:** `fairy-stockfish-nnue.wasm` (GPL-3.0). Bản này cần trang được "cách ly" (SharedArrayBuffer). GitHub Pages không gửi được header đó nên dùng service worker, chỉ bật khi máy cờ tướng được cần tới. Trình duyệt không hỗ trợ thì thế cờ và chơi với bạn vẫn chạy, phần cần máy báo rõ lý do.

**Kho bài:** `jamesliuai/xiaozu-xiangqi` (MIT), 19,5 triệu thế đã chấm bằng Pikafish. Bài là thế ngay sau một nước đi hỏng và chỉ có một nước thắng ở mỗi bước. Độ khó suy từ độ dài và độ sâu tối thiểu mà máy tìm ra lời giải.
