# Ô ăn quan: thiết kế

**Mục đích:** một trò dân gian Việt Nam, luật dễ, chơi được một mình với máy hoặc với một người bạn, đẹp hơn các app sẵn có. Có thế cờ để giải, như các môn khác.

**Không làm:** bàn 3 hoặc 4 người, các biến thể luật vùng miền để chọn.

**Cách làm:** thêm một `Sport` mới, dùng lại các trang sẵn có (đấu máy, phòng bạn bè, thế cờ, phân tích, hồ sơ). Đã cân nhắc làm trang riêng như cá ngựa, nhưng như vậy phải viết lại toàn bộ phần thế cờ và phân tích.

**Luật:** xem mục Ô ăn quan trong README. Luật nằm ở `src/lib/quan.ts`; mỗi nước ghi lại từng việc xảy ra (bốc, rải, ăn, vay, thu quân) để bàn chơi diễn lại từng viên.

**Bàn chơi:** hình vẽ phấn trên sân gạch, sỏi nhiều màu, quan là hòn đá đội mũ cánh chuồn. Hai bên là Tre và Sen. Chạm ô rồi chạm mũi tên trên bàn. Số dân luôn hiện bằng số. Kết quả ván đợi bàn diễn xong. Người chọn giảm chuyển động thì bàn đổi ngay.

**Phòng chơi:** dùng bảng phòng hai người (`supabase/migrations/20261228000000_quan.sql`). Máy chủ kiểm tra lượt, đồng hồ và dạng nước đi; luật trên bàn do hai trình duyệt cùng tính, như cờ vua và caro.

**Thế cờ:** `scripts/quan` tìm thế tự nhiên rồi chứng minh chỉ một nước thắng.
