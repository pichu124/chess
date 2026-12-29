# Ô Cờ

Ứng dụng web chơi cờ vua, cờ tướng, cờ caro, cờ lật, ô ăn quan và Vượt Tường, có thêm bắn tàu, cá ngựa, Khai Hoang, Ma sói, Lá Cuối, Bầu Cua, bài binh và bàn poker cho nhóm bạn, bằng tiếng Việt, dùng được trên điện thoại và máy tính.

- **Thế cờ:** bài khó dần theo điểm của bạn, luyện theo chủ đề (24 chủ đề cờ vua, 16 chủ đề cờ tướng), bài mỗi ngày, tính giờ 3 và 5 phút, ôn bài đã sai. Những nước bạn bỏ lỡ trong ván thật cũng thành bài tập riêng.
- **Bài học:** cờ vua có 7 bài khai cuộc và 7 bài cờ tàn, cờ tướng mỗi loại 5 bài; cờ caro, cờ lật, ô ăn quan và Vượt Tường có bài học luật chơi.
- **Đấu với máy:** 14 mức từ 1200 đến 2500. Chế độ luyện tập có gợi ý, đi lại và cảnh báo nước hỏng.
- **Chơi với bạn bè:** tạo phòng, gửi link, không cần tài khoản. Mỗi phòng một link: ai mở cũng xem được, muốn chơi thì chọn chỗ và chủ phòng duyệt. Trong ván có câu nói và biểu cảm sẵn, và bảng thắng thua với từng người bạn.
- **Phân tích ván:** độ chính xác, chất lượng từng nước, nước tốt nhất, tên khai cuộc. Cờ vua dán được PGN từ nơi khác.
- **Hồ sơ:** điểm, lịch sử ván, chuỗi ngày luyện. Mỗi môn tính riêng, lưu trên trình duyệt đang dùng.

**Vượt Tường** là trò đua về bờ bên kia, vừa đi vừa đặt tường cản nhau. Trò này có bài học 4 bước, 5 mức máy từ Dễ đến Rất khó, và đủ các phần thế cờ, bài mỗi ngày, chơi với bạn bè, phân tích ván như hai môn kia. Có thêm bàn 4 người: đấu với ba máy, hoặc gửi một link cho cả nhóm (máy ngồi vào ghế trống), chơi mỗi người một phe hoặc 2 đấu 2.

**Cờ caro** chơi trên giấy ô 15x15, đủ các phần như trên với 5 mức máy và 1.038 thế cờ.

**Cờ lật** kẹp quân đối thủ để lật thành quân mình trên bàn 8x8, đủ các phần như trên với 5 mức máy và 900 thế cờ. **Bắn tàu** giấu năm con tàu rồi thay nhau đoán ô, đấu với máy 3 mức hoặc với một người bạn. **Khai Hoang** dựng làng, làm đường và trao đổi tài nguyên trên một hòn đảo, cho 2 đến 4 người bạn. **Ma sói** cho 4 đến 12 người bạn, app làm quản trò. **Lá Cuối** đánh bài hợp màu hợp số theo luật kiểu Uno, 2 đến 8 người và máy. **Bầu Cua** đặt điểm vào sáu hình rồi mở bát xem ba viên xúc xắc, chỉ tính điểm, không dùng tiền.

**Ô ăn quan** là trò rải dân ăn quan quen thuộc, đủ các phần như trên với 5 mức máy và 737 thế cờ. **Cá ngựa** chơi 2 đến 4 người, máy ngồi vào chuồng trống. **Bài binh** chơi 2 đến 4 người với bạn bè hoặc với máy.

## Chạy trên máy

```bash
npm install
```

```bash
npm run dev
```

Kiểm thử: `npm test` (logic và cơ sở dữ liệu phòng cờ), `npm run e2e` (chạy app trong Chromium, cần Playwright).

## Máy chủ cho phần chơi online

Bản đăng web dùng dự án Supabase ghi trong `.env.production`. Hai giá trị trong đó là khóa công khai, nằm sẵn trong trang web; đừng bao giờ ghi khóa secret vào đây.

Muốn dùng dự án khác: tạo dự án [Supabase](https://supabase.com), chạy lần lượt các tệp trong `supabase/migrations` bằng SQL Editor, rồi thay hai giá trị. Muốn chơi online khi chạy `npm run dev`, chép hai dòng đó vào `.env.local`.

Supabase gói miễn phí tự tạm dừng khi lâu không dùng. Khi đó trang "Bạn bè" báo mất kết nối, các phần khác vẫn chạy; vào trang quản trị Supabase để bật lại.

## Đưa lên web

Trong Settings, Pages của repo, chọn nguồn là **GitHub Actions**. Mỗi lần nhánh `main` thay đổi, `.github/workflows/deploy.yml` tự kiểm thử, build và đăng trang.

## Về các mức sức cờ

Các mức là **ước lượng** theo thang chess.com; chess.com không công bố cách họ chỉnh máy. Từ 1600 trở lên dùng bộ giới hạn sức cờ của Stockfish. Từ 1200 đến 1500 dùng tìm kiếm nông rồi cố ý chọn nước chưa tốt nhất. Khoảng cách giữa các mức được đo bằng cách cho máy tự đấu: `npm run calibrate`.

Cờ tướng không có thang điểm chung để so, nên con số chỉ cho biết mức nào mạnh hơn mức nào. Các mức được chỉnh để cách đều nhau khi máy tự đấu (`scripts/xq/calibrate.mjs`).

## Cờ tướng

- Luật: hết nước đi là thua, hai Tướng không được nhìn thẳng mặt nhau, chiếu liên tục ba lần lặp lại thế cờ thì bên chiếu thua, các kiểu lặp khác tính hòa. App không xử luật đuổi quân chi tiết của các giải đấu.
- Máy cờ tướng cần bộ nhớ dùng chung, thứ trình duyệt chỉ cho phép khi trang gửi kèm hai header COOP và COEP. GitHub Pages không đặt được header, nên `public/isolate.js` thêm vào từ trình duyệt và trang tự tải lại một lần. Trình duyệt chặn service worker thì vẫn giải thế cờ và chơi với bạn bè được.
- Thế cờ được lấy từ các ván thật, rồi máy kiểm tra từng bài: chỉ một nước thắng, ăn quân hoặc chiếu hết. Điểm khó là **ước lượng bằng máy**, theo công thức chỉnh trên thế cờ vua đã có điểm từ người giải thật.

Tạo lại kho thế cờ (cần bản Fairy-Stockfish chạy trên máy, xem `scripts/xq/engine.mjs`): `candidates.py`, `solve.mjs`, rồi `build.mjs` trong `scripts/xq`.

## Vượt Tường

- Bàn 9x9, mỗi bên một quân và 10 bức tường. Mỗi lượt đi một ô hoặc đặt một bức tường dài hai ô. Hai quân sát nhau thì được nhảy qua; vướng tường phía sau thì bước chéo. Không được bịt kín lối về đích của ai.
- App thêm một luật: cùng một thế xuất hiện ba lần thì hòa, để ván không kéo dài mãi.
- Máy chơi viết riêng trong `src/lib/wallsSearch.ts`, chạy ngay trên trình duyệt, không cần tải thêm. Năm mức được so bằng cách cho máy tự đấu: `node scripts/walls/calibrate.mjs`. Mức dưới thắng mức ngay trên khoảng 10 đến 20% số ván. Chưa đo với người chơi thật.
- Thế cờ do app tự tạo, mỗi bài được chứng minh bằng cách thử hết các nước: ở mỗi lượt của người giải chỉ có đúng một nước giữ chắc phần thắng. Tạo lại bằng `node scripts/walls/generate.mjs bai.jsonl 600` (chạy thêm lần nữa thì có thêm bài), rồi `node scripts/walls/build.mjs bai.jsonl`. Điểm khó là ước lượng, dựa trên việc năm mức máy có tìm ra lời giải hay không; chưa đo với người chơi thật.
- Bàn 4 người có luật, máy và phòng riêng: `src/lib/walls4.ts`, `walls4Bot.ts`, bảng `private.four_rooms`. Ba mức máy được so bằng `node scripts/walls/calibrate4.mjs`: một máy đấu ba máy kém một mức thắng khoảng 55% số ván, kém hai mức khoảng 80% (ngang sức là 25%). Chưa đo với người chơi thật. Khi 2 đấu 2, hai người ngồi đối diện là một đội, một người về đích là cả đội thắng. Ván đã chơi nằm trong Hồ sơ và xem lại được từng nước; bàn này chưa có thế cờ và phân tích.
- Luật dựa trên trò Quoridor của Mirko Marchesi (Gigamic). Tên, hình vẽ và lời hướng dẫn trong app là của riêng app.

## Cờ caro

- Bàn 15x15, X đi trước. Đủ năm quân liền nhau là thắng, trừ khi đúng năm quân mà cả hai đầu đều bị quân đối thủ chặn. Mép bàn không tính là chặn; sáu quân trở lên luôn thắng. Kín bàn thì hòa.
- Máy chơi viết riêng trong `src/lib/caroSearch.ts`. Khi máy tự đấu, mức dưới thắng mức ngay trên khoảng 5 đến 20% số ván (`node scripts/caro/calibrate.mjs`). Chưa đo với người chơi thật.
- Thế cờ do app tự tạo từ các ván máy đấu máy: chỉ một ô thắng nhanh nhất, hoặc chỉ một ô còn giữ được. Bài thắng xa từ 4 nước thì việc không có cách thắng khác chậm hơn một nước chỉ do máy kiểm, chưa chứng minh hết. Tạo lại bằng `node scripts/caro/generate.mjs bai.jsonl 1500` rồi `node scripts/caro/build.mjs bai.jsonl`. Điểm khó là ước lượng.

## Ô ăn quan

- Mỗi bên năm ô, mỗi ô 5 dân, hai đầu là hai ô quan. Quan tính 10 điểm, dân 1 điểm. Rải hết mà ô kế tiếp có dân thì bốc rải tiếp; gặp ô quan thì dừng; cách một ô trống thì ăn ô sau đó, và ăn tiếp nếu lại cách một ô trống.
- Luật mỗi nơi một khác, app chọn: ô quan còn dưới 5 dân là quan non, chưa ăn được; hết dân trước mặt thì bỏ 5 dân đã ăn ra rải, thiếu thì vay.
- App thêm hai luật để ván không kéo dài: ai có từ 36 trên 70 điểm thì thắng luôn; cùng một thế lặp lại ba lần thì ai thu dân nhà nấy rồi đếm.
- Khi máy mạnh tự đấu, bên đi trước thắng nhiều hơn hẳn, vì vậy hãy đổi bên sau mỗi ván (nút Đấu lại tự đổi).
- Máy chơi viết riêng trong `src/lib/quanSearch.ts`. Năm mức được so bằng `node scripts/quan/calibrate.mjs`: mức dưới thắng mức ngay trên khoảng 13 đến 33% số ván. Chưa đo với người chơi thật.
- Thế cờ do app tự tạo, mỗi bài được chứng minh chỉ có một cách rải thắng ở mỗi lượt của người giải. Tạo lại bằng `node scripts/quan/generate.mjs bai.jsonl 1200` rồi `node scripts/quan/build.mjs bai.jsonl`. Điểm khó là ước lượng, dựa trên việc các mức máy yếu có tìm ra không.

## Nói chuyện trong phòng

- Mọi phòng bạn bè đều có nút Voice ở đầu trang, chỉ hiện với người đang ngồi chơi. Không vào thì không nghe ai và không ai nghe mình; vào rồi thì bật tắt micro và tắt tiếng cả bàn riêng từng thứ. Tải lại trang là ra ngoài.
- Vào chơi phải qua chủ phòng, trừ khi chủ phòng bật "Ai cũng vào chơi được" (`supabase/migrations/20270107000000_doors.sql`, `src/components/Door.tsx`). Máy chủ chặn mọi hàm `*_join` khi chưa được duyệt; duyệt một lần là ra vào tự do trong phòng đó, từ chối thì chờ một phút mới xin lại được. Trình duyệt của người được duyệt tự ngồi vào, nên người đã bỏ đi không chiếm chỗ.
- Chủ phòng tắt được voice cả phòng: mọi trình duyệt rời cuộc nói chuyện, bật lại thì ai muốn tự vào.
- Tiếng nói đi thẳng giữa các trình duyệt bằng WebRTC (`src/lib/voice.ts`), không qua máy chủ và không được ghi lại. Kênh trực tiếp của Supabase chỉ báo ai đang ở đó và cách nối; cơ sở dữ liệu không liên quan.
- Mạng khựng một nhịp là trình duyệt giữ mọi tiếng nói sau đó lại lâu hơn. `src/lib/voiceGate.ts` bỏ những mẩu đến quá muộn, nên chỉ hụt một nhịp ngắn thay vì trễ dài. Đo trên đường mạng giả lập cứ 6 giây khựng một lần: trễ từ khoảng 270 ms còn khoảng 130 ms. Trình duyệt không có `RTCRtpScriptTransform` thì chạy như cũ. Tai nghe Bluetooth tự trễ thêm, app không chỉnh được.
- Chưa có máy chủ chuyển tiếp (TURN), nên có mạng sẽ không nối được, hay gặp nhất là 4G hoặc Wi-Fi công ty. Khi đó app báo rõ và cho thử lại. Có TURN thì thêm vào `SERVERS`.

## Chủ phòng

- Ai mở phòng thì là chủ phòng: người đó bấm bắt đầu, chỉnh cài đặt, giao quyền cho người khác hoặc đóng phòng. Chủ phòng vắng 90 giây thì người đang ngồi có thể nhận làm chủ. Phòng chỉ có một người trong 5 phút thì tự đóng.
- Phần máy chủ ở `supabase/migrations/20270103000000_hosts.sql`, dùng chung cho mọi loại phòng; `tests/hosts.test.ts` chạy cùng bộ kiểm tra trên cả sáu loại. Giao diện ở `src/components/Host.tsx`, `src/lib/host.ts`.
- Mỗi ván bài mở đầu bằng cảnh chia bài (`src/components/Deal.tsx`). Nhật ký trong phòng cuộn được và tải dần ván cũ (`src/components/LongList.tsx`).

## Poker

- Texas Hold'em không giới hạn cho 2 đến 8 người bạn, không có máy chơi. Chip chỉ là điểm: không mua, không đổi ra tiền.
- Bàn tự do: vào, nghỉ, rời lúc nào cũng được, hết chip thì xin thêm. Hết giờ thì app tự xem hoặc bỏ bài; hai lần liền thì người đó nghỉ cho tới khi quay lại.
- Toàn bộ luật nằm trong cơ sở dữ liệu (`supabase/migrations/20261226000000_poker.sql`): xáo và chia bài bằng nguồn ngẫu nhiên an toàn, kiểm tra từng lần cược, chia hũ chính và hũ phụ. Mỗi trình duyệt chỉ nhận hai lá của người đó; bài của người khác chỉ được gửi đi khi so bài.
- Hành động và thuật ngữ ghi bằng tiếng Anh; `namesOf` trong `src/lib/poker.ts` đếm số lần tăng để gọi Raise, 3-bet, 4-bet. Mỗi người tự đặt 4 mức bet nhanh theo % pot hoặc big blind (`src/components/BetLevels.tsx`), lưu trên máy của họ.
- Nhật ký: ai được chia bài thì xem lại được ván đó, từng vòng cược một. Bài của người khác chỉ có khi họ mở bài lúc showdown; người bỏ bài hay thắng mà không phải mở thì không ai biết, kể cả sau này. Máy chủ lọc theo từng người (`supabase/migrations/20261229000000_poker_journal.sql`) rồi mới gửi, trình duyệt giữ 400 ván gần nhất.
- `tests/poker.test.ts` chấm bài bằng ba chương trình viết riêng rồi so với nhau, và chơi ngẫu nhiên để chắc chip không tự sinh ra hay mất đi. Chơi lâu hơn: `POKER_SECONDS=50 npx vitest run tests/poker`.

## Cờ lật

- Luật ở `src/lib/flip.ts`, máy ở `src/lib/flipSearch.ts`, 5 mức ở `src/lib/flipLevels.ts`. Cho hai mức liền nhau đấu thử, mức dưới ăn được khoảng 9 đến 18% số ván: `node scripts/flip/calibrate.mjs`.
- Thế cờ trong `public/puzzles-flip` được tìm và chứng minh bằng `scripts/flip` (`generate.mjs` rồi `build.mjs`).
- Phòng bạn bè cần `supabase/migrations/20270101000000_flip.sql`.

## Khai Hoang

Trò dựng làng trên đảo 19 ô, chơi với bạn bè (`#/khai-hoang`). Luật nằm hết trên máy chủ, trong `supabase/migrations/20270104000000_land.sql`: gieo xúc xắc, chia tài nguyên, trao đổi, tướng cướp, thẻ, đường dài nhất, và nước đi hộ người vắng. Trình duyệt chỉ nhận bài của chính mình. `src/lib/land.ts` có bản đồ và các luật cần để làm sáng chỗ được xây; `tests/land.test.ts` chơi thử các luật đó trên cơ sở dữ liệu thật.

## Ma sói

Trò đoán vai cho 4 đến 12 người bạn (`#/ma-soi`), có Ma sói, Tiên tri, Bảo vệ, Phù thủy, Thợ săn và Dân làng.

- Máy chủ làm quản trò: chia vai, chạy đêm ngày, đếm phiếu, xét thắng thua, tất cả ở `supabase/migrations/20270106000000_wolves.sql`. Trình duyệt chỉ nhận vai của chính mình, vai người đã chết, và đồng bọn nếu là sói. Người chết thấy mọi vai ngay, người xem phải chờ hết ván. `tests/wolf.test.ts` kiểm tra điều này và chơi thử các ván ngẫu nhiên.
- `src/lib/wolf.ts` chỉ giữ những gì màn hình cần: ai được chọn lúc này, lời kể từng việc, số vai theo số người.
- Ban đêm app khóa micro cả làng, người chết thì khóa đến hết ván (`hold` trong `src/lib/voice.ts`).

## Lá Cuối

Đánh bài hợp màu, hợp số, hết bài trước thì thắng (`#/la-cuoi`), luật kiểu Uno nhưng tên và hình vẽ là của app. Cho 2 đến 8 chỗ, người hoặc máy.

- Luật, xáo bài và nước đi của máy nằm hết trong `supabase/migrations/20270108000000_uno.sql`. Trình duyệt chỉ nhận bài của chính mình và số lá của người khác, hết ván mới thấy bài còn lại. `tests/uno.test.ts` thử từng luật, đếm lại đủ 108 lá trong lúc máy chơi trọn ván, và so luật trên màn hình với luật của máy chủ.
- `src/lib/uno.ts` giữ cách đánh số lá bài và luật để làm sáng lá đánh được. Lá bài vẽ ở `src/components/UnoCard.tsx`, mỗi màu có một hình lá riêng cho người khó phân biệt màu.
- Chơi với máy cũng là một phòng trên máy chủ, nên giữa chừng gửi link là bạn bè vào thay chỗ máy được.

## Bầu Cua

Đặt điểm vào sáu hình nai, bầu, gà, cá, cua, tôm rồi mở bát xem ba viên xúc xắc (`#/bau-cua`). Cho 1 đến 8 chỗ, người hoặc máy. Điểm chỉ để so với nhau: ai cũng bắt đầu từ 0 và có thể âm, không mua được và không đổi ra gì.

- Hình ra mấy viên thì được bấy nhiêu lần điểm đã đặt, không ra thì mất cho nhà cái. Chủ phòng chọn cái luân phiên, chủ phòng cầm cái hay app cầm, mức đặt nhiều nhất và thời gian đặt.
- Luật nằm trong `supabase/migrations/20270109000000_crab.sql`. Xúc xắc chỉ được gieo lúc mở bát, từ nguồn ngẫu nhiên an toàn, nên trước đó không ai biết được, kể cả máy chủ. `tests/crab.test.ts` tính lại từng ván và đếm 6.000 viên xem sáu hình có ra đều không.
- Sáu hình, xúc xắc, bát và đĩa vẽ ở `src/components/CrabArt.tsx`, theo lối tranh Đông Hồ.

## Bắn tàu

- Luật và máy ở `src/lib/ships.ts`. Máy chỉ nhận những gì người chơi cũng thấy: các ô đã bắn và những tàu đã chìm. Trung bình mức dễ cần khoảng 66 phát để thắng, mức vừa 52, mức khó 44.
- Phòng bạn bè ở `supabase/migrations/20270102000000_ships.sql`. Máy chủ giữ vị trí tàu và chỉ trả về tàu của chính người hỏi cùng những tàu đã chìm; hết ván mới lộ hết. `tests/ships.test.ts` kiểm tra điều này.
- Hết giờ thì mất lượt, hết giờ ba lượt liền thì thua ván. Chưa xếp tàu sau 2 phút thì máy chủ xếp hộ.

## Bài binh

Mỗi người 13 lá, xếp thành ba chi rồi cùng mở. Người ăn chi được cộng, người thua bị trừ đúng chừng ấy, nên cả bàn lúc nào cũng cộng lại bằng 0. Chỉ có điểm, không có tiền.

- Luật và cách tính điểm có hai bản: `src/lib/binh.ts` cho ván với máy, và `supabase/migrations/20261230000000_binh.sql` cho phòng bạn bè. `tests/binh.test.ts` so hai bản với nhau trên 1.200 bàn, một nửa dùng luật riêng.
- Mỗi bàn chỉnh được số điểm: 14 con số theo thứ tự của `PAY` trong `src/lib/binh.ts`, giao diện ở `src/components/BinhPay.tsx`, phòng bạn bè ở `supabase/migrations/20261231000000_binh_pay.sql`, điểm của lá A ở `20270105000000_binh_aces.sql`. Đổi giữa chừng thì luật mới dùng từ ván sau.
- Trong phòng, máy chủ chia bài. Bài của người khác không được gửi xuống trình duyệt nào trước khi mọi người cùng mở.
- Máy mức khó và nút gợi ý xem hết 72.072 cách xếp, rồi thử những cách tốt nhất với 2.500 bài mẫu trong `src/lib/binhMet.ts`. Làm lại các bài mẫu và đo hai mức: `node scripts/binh/calibrate.mjs 1000 learn`.

## Cá ngựa

- Luật quen thuộc với một xúc xắc: gieo 1 hoặc 6 thì ra chuồng và được gieo thêm, không nhảy qua ngựa nào, dừng đúng ô thì đá, đứng đúng cửa rồi mới lên bậc. Chọn 2, 3 hoặc 4 ngựa mỗi người; ván đủ 4 ngựa cho 4 người cần khoảng 800 lần gieo.
- Xúc xắc là một khối rắn thật: `src/lib/toss.ts` tính cú gieo theo vật lý rồi mới đánh số lên các mặt cho đúng số đã gieo, `src/lib/dieView.ts` vẽ bằng WebGL. Giữ nút để lắc, thả ra để gieo.
- Chơi chung một máy (người và máy tùy ý ở bốn chuồng), hoặc mở phòng cho bạn bè. Trong phòng, máy chủ gieo xúc xắc và giữ luật (`supabase/migrations/20261227000000_horses.sql`), đi hộ máy và người hết giờ. Ai rời ván thì máy thay, người khác vào thay máy được.
- `src/lib/horses.ts` là luật ở phía trình duyệt; `tests/horses.test.ts` chơi trọn nhiều ván trên máy chủ và so từng lượt với luật này, kể cả cách máy chọn ngựa.
- Hình ngựa do Gemini phác, chỉnh lại bằng tay.

## Bài học khai cuộc và cờ tàn

Nội dung nằm trong `src/lib/courses.ts`, do app tự soạn. Mỗi nước khai cuộc và mỗi thế cờ tàn đều được máy kiểm: `npm run build`, rồi `node scripts/lessons/check.mjs chess` hoặc `xiangqi`.

## Nguồn và giấy phép

Mã nguồn: GPL-3.0-or-later (xem `LICENSE`), vì đi kèm Stockfish, Fairy-Stockfish và chessground.

- [Stockfish](https://stockfishchess.org) qua [stockfish.js](https://github.com/nmrugg/stockfish.js) 19: GPL-3.0
- [Fairy-Stockfish](https://github.com/fairy-stockfish/Fairy-Stockfish) qua [fairy-stockfish.wasm](https://github.com/fairy-stockfish/fairy-stockfish.wasm) 1.1.12, cho cờ tướng: GPL-3.0
- [chessground](https://github.com/lichess-org/chessground): GPL-3.0-or-later
- Bộ quân cờ vua, quân cờ tướng và nhân vật Vượt Tường được vẽ riêng cho app này (`src/assets/pieces`)
- Thế cờ: [Lichess puzzle database](https://database.lichess.org/#puzzles), CC0. Tạo lại bằng `zstd -dc lichess_db_puzzle.csv.zst | node scripts/build-puzzles.mjs -`
- Thế cờ tướng: dựng từ các ván trong bộ dữ liệu [xiaozu-xiangqi](https://huggingface.co/datasets/jamesliuai/xiaozu-xiangqi), MIT
- Chữ trên quân cờ tướng: [LXGW WenKai TC](https://github.com/lxgw/LxgwWenkaiTC), SIL OFL 1.1
- Phông chữ: Baloo 2 và Be Vietnam Pro, SIL OFL 1.1
- Tên khai cuộc cờ vua: [lichess-org/chess-openings](https://github.com/lichess-org/chess-openings), CC0. Tạo lại bằng `npm run openings`

Ứng dụng không liên quan tới chess.com hay Gigamic.
