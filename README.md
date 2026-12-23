# Ô Cờ

Ứng dụng web luyện cờ vua bằng tiếng Việt, dùng được trên điện thoại và máy tính.

- **Thế cờ:** bài khó dần theo điểm của bạn, luyện theo 24 chủ đề, bài mỗi ngày, tính giờ 3 và 5 phút, ôn bài đã sai.
- **Đấu với máy:** 14 mức từ 1200 đến 2500. Chế độ luyện tập có gợi ý, đi lại và cảnh báo nước hỏng.
- **Chơi với bạn bè:** tạo phòng, gửi link, không cần tài khoản.
- **Phân tích ván:** độ chính xác, chất lượng từng nước, nước tốt nhất, tên khai cuộc. Dán được PGN từ nơi khác.
- **Hồ sơ:** điểm, lịch sử ván, chuỗi ngày luyện. Lưu trên trình duyệt đang dùng.

## Chạy trên máy

```bash
npm install
```

```bash
npm run dev
```

Kiểm thử: `npm test` (logic và cơ sở dữ liệu phòng cờ), `npm run e2e` (chạy app trong Chromium, cần Playwright).

## Bật phần chơi online

1. Tạo một dự án [Supabase](https://supabase.com) (gói miễn phí là đủ).
2. Chạy tệp `supabase/migrations/20261223000000_rooms.sql` trong SQL Editor.
3. Đặt hai biến khi build: `VITE_SUPABASE_URL` và `VITE_SUPABASE_KEY` (khóa publishable, không phải khóa secret). Khi chạy trên máy, ghi vào `.env.local`. Khi dùng GitHub Actions, thêm vào Settings, Secrets and variables, Actions, tab Variables.

Thiếu hai biến này thì các phần khác vẫn chạy, chỉ trang "Bạn bè" báo chưa nối máy chủ. Supabase gói miễn phí tự tạm dừng khi lâu không dùng; vào trang quản trị để bật lại.

## Đưa lên web

Trong Settings, Pages của repo, chọn nguồn là **GitHub Actions**. Mỗi lần nhánh `main` thay đổi, `.github/workflows/deploy.yml` tự kiểm thử, build và đăng trang.

## Về các mức sức cờ

Các mức là **ước lượng** theo thang chess.com; chess.com không công bố cách họ chỉnh máy. Từ 1600 trở lên dùng bộ giới hạn sức cờ của Stockfish. Từ 1200 đến 1500 dùng tìm kiếm nông rồi cố ý chọn nước chưa tốt nhất. Khoảng cách giữa các mức được đo bằng cách cho máy tự đấu: `npm run calibrate`.

## Nguồn và giấy phép

Mã nguồn: GPL-3.0-or-later (xem `LICENSE`), vì đi kèm Stockfish và chessground.

- [Stockfish](https://stockfishchess.org) qua [stockfish.js](https://github.com/nmrugg/stockfish.js) 19: GPL-3.0
- [chessground](https://github.com/lichess-org/chessground): GPL-3.0-or-later. Bộ quân cờ cburnett của Colin M.L. Burnett: CC BY-SA 3.0
- Thế cờ: [Lichess puzzle database](https://database.lichess.org/#puzzles), CC0. Tạo lại bằng `zstd -dc lichess_db_puzzle.csv.zst | node scripts/build-puzzles.mjs -`
- Tên khai cuộc: [lichess-org/chess-openings](https://github.com/lichess-org/chess-openings), CC0. Tạo lại bằng `npm run openings`

Ứng dụng không liên quan tới chess.com.
