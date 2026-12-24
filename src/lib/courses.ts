import type { Color } from './game'
import type { Rules } from './rules'

/** One main line to play through. Every move of the learner has a note on why. */
export interface OpeningCourse { kind: 'opening'; id: string; name: string; side: Color; intro: string; line: [move: string, note?: string][]; end: string }
/** A position to finish against the strongest machine. */
export interface EndgameCourse {
  kind: 'endgame'; id: string; name: string; side: Color; fen: string
  /** mate: checkmate. queen: a pawn becomes a queen and the game stays won. hold: not lost after this many moves. */
  goal: 'mate' | 'queen' | number
  intro: string; tips: string[]; end: string
}
export type Course = OpeningCourse | EndgameCourse

const CHESS: Course[] = [
  {
    kind: 'opening', id: 'y', name: 'Khai cuộc Ý', side: 'w', intro: 'Dễ học nhất khi cầm Trắng: ra quân nhanh, ngắm vào ô f7 và nhập thành sớm.',
    line: [
      ['e2e4', 'Chiếm trung tâm, mở đường cho Hậu và Tượng.'], ['e7e5'],
      ['g1f3', 'Ra Mã và đánh ngay vào Tốt e5.'], ['b8c6'],
      ['f1c4', 'Tượng nhắm ô f7, ô yếu nhất của Đen vì chỉ có Vua giữ.'], ['f8c5'],
      ['c2c3', 'Chuẩn bị đẩy d4 để có hai Tốt đứng giữa.'], ['g8f6'],
      ['d2d3', 'Giữ Tốt e4 cho chắc rồi mới tính chuyện tiến lên.'], ['d7d6'],
      ['e1g1', 'Vua vào chỗ an toàn, Xe ra gần cột giữa.'], ['e8g8'],
      ['f1e1', 'Xe đỡ Tốt e4, sẵn sàng cho nước d4 về sau.'],
    ],
    end: 'Bước tiếp theo thường là đưa Mã b1 sang d2, f1 rồi g3, và đẩy d4 khi đã sẵn sàng.',
  },
  {
    kind: 'opening', id: 'tay-ban-nha', name: 'Khai cuộc Tây Ban Nha', side: 'w', intro: 'Khai cuộc lâu đời, tạo sức ép lâu dài lên quân giữ trung tâm của Đen.',
    line: [
      ['e2e4', 'Chiếm trung tâm.'], ['e7e5'],
      ['g1f3', 'Đánh vào Tốt e5.'], ['b8c6'],
      ['f1b5', 'Tượng ép vào Mã c6, quân đang giữ Tốt e5.'], ['a7a6'],
      ['b5a4', 'Lùi lại nhưng vẫn giữ sức ép.'], ['g8f6'],
      ['e1g1', 'Nhập thành luôn. Đen ăn e4 thì Trắng lấy lại được Tốt.'], ['f8e7'],
      ['f1e1', 'Giờ Tốt e4 đã được giữ, Trắng bắt đầu dọa thật vào e5.'], ['b7b5'],
      ['a4b3', 'Tượng về đường chéo đẹp, nhìn thẳng vào f7.'], ['d7d6'],
      ['c2c3', 'Chuẩn bị d4 và chừa ô c2 cho Tượng.'], ['e8g8'],
      ['h2h3', 'Không cho Tượng Đen lên g4 ghim Mã trước khi đẩy d4.'],
    ],
    end: 'Đây là thế chính của khai cuộc này. Trắng sẽ đẩy d4 để mở trung tâm.',
  },
  {
    kind: 'opening', id: 'gambit-hau', name: 'Gambit Hậu', side: 'w', intro: 'Trắng mời Đen ăn Tốt c4 để đổi lấy trung tâm.',
    line: [
      ['d2d4', 'Chiếm trung tâm bằng Tốt đã có Hậu giữ.'], ['d7d5'],
      ['c2c4', 'Đánh vào Tốt d5. Đen có ăn c4 cũng khó giữ được Tốt đó.'], ['e7e6'],
      ['b1c3', 'Thêm sức ép lên d5.'], ['g8f6'],
      ['c1g5', 'Ghim Mã f6, quân đang giữ d5.'], ['f8e7'],
      ['e2e3', 'Giữ trung tâm và mở đường cho Tượng ô sáng.'], ['e8g8'],
      ['g1f3', 'Ra nốt Mã.'], ['h7h6'],
      ['g5h4', 'Giữ thế ghim.'], ['b7b6'],
      ['c4d5', 'Đổi Tốt đúng lúc Đen vừa làm yếu các ô bên cánh Hậu.'],
    ],
    end: 'Ra nốt Tượng, nhập thành, rồi đưa Xe về cột c đang mở.',
  },
  {
    kind: 'opening', id: 'london', name: 'Hệ thống London', side: 'w', intro: 'Gần như lúc nào cũng ra quân theo một thứ tự, nên rất dễ nhớ.',
    line: [
      ['d2d4', 'Chiếm trung tâm.'], ['d7d5'],
      ['c1f4', 'Đưa Tượng ra trước khi khóa bằng Tốt e3.'], ['g8f6'],
      ['e2e3', 'Dựng tam giác Tốt chắc chắn.'], ['c7c5'],
      ['c2c3', 'Giữ vững d4.'], ['b8c6'],
      ['b1d2', 'Mã ra d2 để không cản Tốt c3.'], ['e7e6'],
      ['g1f3', 'Ngắm ô e5.'], ['f8d6'],
      ['f4g3', 'Để Đen đổi nếu muốn: khi đó cột h mở cho Xe của Trắng.'], ['e8g8'],
      ['f1d3', 'Tượng nhìn thẳng vào h7, ngay cạnh Vua Đen.'],
    ],
    end: 'Kế hoạch quen thuộc: đưa Mã lên e5 rồi tấn công bên cánh Vua.',
  },
  {
    kind: 'opening', id: 'caro-kann', name: 'Phòng thủ Caro-Kann', side: 'b', intro: 'Cách đáp trả 1. e4 rất chắc, mà vẫn đưa được Tượng ra ngoài.',
    line: [
      ['e2e4'], ['c7c6', 'Chuẩn bị đánh vào trung tâm bằng d5.'],
      ['d2d4'], ['d7d5', 'Đòi ngay phần của mình ở trung tâm.'],
      ['e4e5'], ['c8f5', 'Đưa Tượng ra trước khi đóng cửa bằng e6.'],
      ['g1f3'], ['e7e6', 'Tốt đứng thành hàng vững chắc.'],
      ['f1e2'], ['c6c5', 'Đánh vào gốc của hàng Tốt Trắng ở d4.'],
      ['e1g1'], ['b8c6', 'Thêm sức ép lên d4.'],
      ['c2c3'], ['c5d4', 'Mở cột c để Xe có việc làm.'],
      ['c3d4'], ['g8e7', 'Mã đi vòng qua e7 để ra f5 hoặc g6, vì f6 đã bị chặn.'],
    ],
    end: 'Đen sẽ đưa Mã ra, đặt Xe vào cột c và gây sức ép lên Tốt d4.',
  },
  {
    kind: 'opening', id: 'sicilia', name: 'Phòng thủ Sicilia', side: 'b', intro: 'Cách chơi phản công: Đen đổi Tốt cánh lấy Tốt giữa để có cột c mở.',
    line: [
      ['e2e4'], ['c7c5', 'Giành ô d4 mà không để hai bên giống nhau.'],
      ['g1f3'], ['d7d6', 'Không cho Trắng đẩy e5, và mở đường cho Tượng.'],
      ['d2d4'], ['c5d4', 'Đổi Tốt cánh lấy Tốt giữa.'],
      ['f3d4'], ['g8f6', 'Đánh vào e4, buộc Trắng ra Mã c3.'],
      ['b1c3'], ['a7a6', 'Không cho quân Trắng lên b5, chuẩn bị b5 của mình.'],
      ['f1e2'], ['e7e5', 'Đuổi Mã và chiếm trung tâm.'],
      ['d4b3'], ['f8e7', 'Chuẩn bị nhập thành.'],
      ['e1g1'], ['e8g8', 'Vua an toàn, giờ có thể phản công bên cánh Hậu.'],
    ],
    end: 'Đen thường tiếp tục bằng Tượng e6, Mã d7 rồi đẩy b5.',
  },
  {
    kind: 'opening', id: 'chan-4-nuoc', name: 'Chặn chiếu hết 4 nước', side: 'b', intro: 'Trắng đem Hậu ra sớm để chiếu hết ở f7. Đỡ đúng thì Đen còn lợi hơn.',
    line: [
      ['e2e4'], ['e7e5', 'Chiếm trung tâm.'],
      ['f1c4'], ['b8c6', 'Ra quân và giữ Tốt e5.'],
      ['d1h5'], ['g7g6', 'Đuổi Hậu và che ô f7. Đừng đi Mã f6 lúc này: Hậu ăn f7 là hết cờ.'],
      ['h5f3'], ['g8f6', 'Lần này Mã ra f6 là đúng, vì nó chắn đường Hậu xuống f7.'],
      ['g1e2'], ['f8g7', 'Tượng ra chỗ đẹp, chuẩn bị nhập thành.'],
    ],
    end: 'Hậu Trắng đã đi hai lần mà chưa được gì, còn Đen đã ra gần hết quân.',
  },
  {
    kind: 'endgame', id: 'hai-xe', name: 'Hai Xe chiếu hết', side: 'w', fen: '8/8/8/3k4/8/8/8/RR4K1 w - - 0 1', goal: 'mate',
    intro: 'Hai Xe thay nhau đẩy Vua ra mép bàn, không cần Vua mình giúp.',
    tips: ['Một Xe giữ một hàng, Xe kia chiếu ở hàng kế bên.', 'Vua Đen tới gần Xe thì đưa Xe sang tận đầu kia của hàng.'], end: 'Đây là cách chiếu hết hay gặp nhất khi bạn hơn nhiều quân.',
  },
  {
    kind: 'endgame', id: 'hau', name: 'Vua và Hậu', side: 'w', fen: '8/8/8/4k3/8/8/8/3QK3 w - - 0 1', goal: 'mate',
    intro: 'Dùng Hậu ép Vua Đen ra mép bàn, rồi đưa Vua mình tới kết thúc.',
    tips: ['Đặt Hậu cách Vua Đen một bước Mã, rồi cứ đi theo Vua.', 'Khi Vua Đen đã ở mép, để Hậu đứng yên và đưa Vua lại gần.', 'Coi chừng hết nước đi: Vua Đen không bị chiếu mà không còn ô nào thì là hòa.'], end: 'Có Hậu hơn là thắng, miễn là không để hết nước đi.',
  },
  {
    kind: 'endgame', id: 'xe', name: 'Vua và Xe', side: 'w', fen: '8/8/8/3k4/8/8/8/4K2R w - - 0 1', goal: 'mate',
    intro: 'Xe dựng một bức tường, Vua giúp đẩy bức tường đó dần về mép bàn.',
    tips: ['Dùng Xe nhốt Vua Đen vào một góc bàn, rồi thu nhỏ dần.', 'Khi hai Vua đứng đối mặt, chiếu bằng Xe để Vua Đen phải lùi một hàng.', 'Chưa thu nhỏ được thì đưa Vua lại gần.'], end: 'Bài này hay gặp trong ván thật, nên tập tới khi làm được nhanh.',
  },
  {
    kind: 'endgame', id: 'doi-vua', name: 'Đưa Tốt lên phong cấp', side: 'w', fen: '4k3/8/8/8/8/4K3/4P3/8 w - - 0 1', goal: 'queen',
    intro: 'Muốn Tốt lên được, Vua phải đi trước dẫn đường.',
    tips: ['Đưa Vua lên trước Tốt càng xa càng tốt.', 'Tìm cách đứng đối mặt Vua Đen, cách một ô, khi đến lượt Đen đi.', 'Chỉ đẩy Tốt khi cần nhường lượt.'], end: 'Vua đi trước, Tốt theo sau: nhớ câu này là thắng được rất nhiều ván.',
  },
  {
    kind: 'endgame', id: 'giu-hoa-tot', name: 'Giữ hòa khi kém một Tốt', side: 'b', fen: '8/8/4k3/8/3KP3/8/8/8 b - - 0 1', goal: 14,
    intro: 'Bạn là Đen, chỉ còn Vua. Đứng đúng chỗ thì Tốt Trắng không bao giờ lên được.',
    tips: ['Đứng ngay trước mặt Tốt.', 'Phải lùi thì lùi thẳng về sau, đừng lùi chéo.', 'Vua Trắng vừa tiến lên thì bước sang đứng đối mặt.'], end: 'Kém một Tốt vẫn hòa được nếu Vua bạn đứng trước Tốt.',
  },
  {
    kind: 'endgame', id: 'xay-cau', name: 'Xây cầu cho Vua', side: 'w', fen: '1K1k4/1P6/8/8/8/8/r7/2R5 w - - 0 1', goal: 'queen',
    intro: 'Vua Trắng đang chắn đường Tốt của mình. Vua ra ngoài thì bị Xe chiếu mãi. Xe của bạn sẽ làm chỗ che.',
    tips: ['Chiếu ở cột d để đẩy Vua Đen ra xa.', 'Đưa Xe lên hàng 4.', 'Cho Vua ra, bị chiếu thì đi dần xuống, rồi lấy Xe ở hàng 4 che.'], end: 'Đây là thế thắng quan trọng nhất của cờ tàn Xe, gọi là thế Lucena.',
  },
  {
    kind: 'endgame', id: 'giu-hoa-xe', name: 'Giữ hòa cờ tàn Xe', side: 'b', fen: '4k3/R7/8/3KP3/8/8/8/7r b - - 0 1', goal: 14,
    intro: 'Bạn là Đen, kém một Tốt. Có một cách đứng khiến Trắng không tiến được.',
    tips: ['Đưa Xe về hàng 6 để Vua Trắng không lên được.', 'Trắng đẩy Tốt lên hàng 6 thì đưa Xe xuống hàng 1.', 'Sau đó chiếu Vua Trắng từ phía sau.'], end: 'Cách giữ này gọi là thế Philidor, cứu được rất nhiều ván kém Tốt.',
  },
]

const XIANGQI: Course[] = [
  {
    kind: 'opening', id: 'phao-dau', name: 'Pháo đầu, tiến Tốt 3', side: 'w', intro: 'Khai cuộc phổ biến nhất: Pháo vào giữa dọa Tốt đầu, rồi ra Mã và Xe thật nhanh.',
    line: [
      ['h2e2', 'Pháo vào giữa, dọa ăn Tốt đầu của Đen.'], ['h9g7'],
      ['h0g2', 'Ra Mã, mở đường cho Xe.'], ['i9h9'],
      ['i0h0', 'Xe ra cột trống ngay, đối mặt Xe Đen.'], ['b9c7'],
      ['g3g4', 'Tiến Tốt 3 để Mã bên này có đường nhảy lên.'], ['c6c5'],
      ['b0a2', 'Mã ra biên, để Pháo bên trái có thể sang cột 7.'], ['a6a5'],
      ['b2c2', 'Pháo sang cột 7, nhắm vào Mã Đen ở cùng cột.'], ['c7b5'],
      ['a0a1', 'Đưa nốt Xe còn lại ra theo đường ngang.'],
    ],
    end: 'Quân Đỏ đã ra gần hết. Xe bên trái sẽ sang cột trống để cùng tấn công.',
  },
  {
    kind: 'opening', id: 'thuan-phao', name: 'Thuận Pháo', side: 'w', intro: 'Hai bên cùng vào Pháo đầu một phía. Bên nào ra Xe nhanh hơn thì chủ động.',
    line: [
      ['h2e2', 'Pháo vào giữa.'], ['h7e7'],
      ['h0g2', 'Mã giữ Tốt đầu và mở đường cho Xe. Đừng vội ăn Tốt đầu của Đen.'], ['h9g7'],
      ['i0h0', 'Xe ra cột trống trước Đen một nhịp.'], ['i9i8'],
      ['b0c2', 'Ra nốt Mã bên kia, giữ chắc Tốt đầu.'], ['i8d8'],
      ['c3c4', 'Mở đường cho Mã vừa ra.'], ['b9c7'],
      ['g3g4', 'Cả hai Mã giờ đều có đường tiến lên.'],
    ],
    end: 'Thế này gọi là Trực xa đối Hoành xa. Hãy đưa Xe trái ra và giữ cột 6 trước Xe Đen.',
  },
  {
    kind: 'opening', id: 'binh-phong-ma', name: 'Bình Phong Mã', side: 'b', intro: 'Cách đỡ Pháo đầu chắc chắn nhất: hai Mã đứng hai bên như tấm bình phong che Tướng.',
    line: [
      ['h2e2'], ['h9g7', 'Ra Mã giữ Tốt đầu.'],
      ['h0g2'], ['i9h9', 'Xe ra cột trống ngay.'],
      ['i0h0'], ['b9c7', 'Mã thứ hai ra, thành tấm bình phong.'],
      ['c3c4'], ['g6g5', 'Mở đường cho Mã, và giữ không cho Đỏ tiến Tốt ở đó.'],
      ['h0h6'], ['h7i7', 'Pháo né sang biên để mời đổi Xe.'],
      ['h6g6'], ['i7i8', 'Pháo lùi một, chuẩn bị sang đuổi Xe Đỏ.'],
      ['b0c2'], ['d9e8', 'Lên Sĩ che Tướng trước khi phản công.'],
    ],
    end: 'Bước tiếp theo là đưa Pháo sang cột 7 đuổi Xe Đỏ đang ở sâu bên mình.',
  },
  {
    kind: 'opening', id: 'phi-tuong', name: 'Phi Tượng', side: 'w', intro: 'Lên Tượng trước cho vững, chờ xem Đen làm gì rồi mới bày trận.',
    line: [
      ['g0e2', 'Tượng vào giữa cho vững, hai Tượng giữ nhau.'], ['h7e7'],
      ['h0g2', 'Ra Mã giữ Tốt đầu đang bị Pháo Đen nhắm, mở đường cho Xe.'], ['h9g7'],
      ['i0h0', 'Pháo Đen đã rời cột này nên Xe ra được ngay.'], ['b9c7'],
      ['c3c4', 'Tiến Tốt 7, để dành đường cho Mã bên trái.'], ['i9i8'],
      ['b0c2', 'Mã còn lại ra nốt, thế trận vững hai bên.'],
    ],
    end: 'Đỏ không vội đánh nhưng không có chỗ yếu nào. Hãy chờ dịp đưa Xe và Pháo qua sông.',
  },
  {
    kind: 'opening', id: 'tien-nhan', name: 'Tiên Nhân Chỉ Lộ', side: 'w', intro: 'Tiến Tốt dò ý đối phương, đồng thời mở đường cho Mã.',
    line: [
      ['c3c4', 'Tiến Tốt 7: mở đường cho Mã trái mà chưa lộ ý định.'], ['b7c7'],
      ['g0e2', 'Pháo Đen dọa ăn Tốt vừa tiến. Tượng lên giữa giữ luôn Tốt đó.'], ['h7e7'],
      ['h0g2', 'Ra Mã giữ Tốt đầu.'], ['h9g7'],
      ['b0c2', 'Mã trái ra theo đường Tốt vừa mở, Tốt đầu càng chắc.'], ['b9a7'],
      ['i0h0', 'Xe ra cột trống, quân Đỏ đã đứng đều hai bên.'],
    ],
    end: 'Đỏ ra quân nhanh hơn. Xe trái sẽ ra cột 8 để cùng Pháo gây sức ép.',
  },
  {
    kind: 'endgame', id: 'tot', name: 'Một Tốt thắng Tướng trơ', side: 'w', fen: '4k4/9/9/9/4P4/9/9/9/9/4K4 w - - 0 1', goal: 'mate',
    intro: 'Hai Tướng không được nhìn thẳng mặt nhau. Dùng luật đó để Tướng mình giữ hộ cột giữa.',
    tips: ['Tiến Tốt lên nhưng đừng xuống hàng cuối quá sớm: Tốt không lùi được.', 'Để Tướng mình chiếm cột giữa, Tướng Đen phải nép sang một bên.', 'Đưa Tốt vào giữa cung rồi đè xuống.'], end: 'Tốt chưa xuống hàng đáy và Tướng giữ được cột giữa thì một Tốt cũng đủ thắng.',
  },
  {
    kind: 'endgame', id: 'xe-hai-si', name: 'Xe thắng hai Sĩ', side: 'w', fen: '3ak4/4a4/9/9/9/9/9/9/9/R3K4 w - - 0 1', goal: 'mate',
    intro: 'Hai Sĩ che nhau rất kín, nhưng một Xe có Tướng giúp vẫn phá được.',
    tips: ['Đưa Tướng ra chiếm cột giữa hoặc cột mà Tướng Đen muốn sang.', 'Dùng Xe ép cho Sĩ phải rời nhau.', 'Ăn được một Sĩ là coi như xong.'], end: 'Mất hết Tượng thì hai Sĩ không giữ nổi một Xe.',
  },
  {
    kind: 'endgame', id: 'ma-si', name: 'Mã thắng một Sĩ', side: 'w', fen: '4k4/4a4/9/9/9/4N4/9/9/9/4K4 w - - 0 1', goal: 'mate',
    intro: 'Mã phải ăn được Sĩ trước, rồi mới bắt Tướng.',
    tips: ['Tướng giữ cột giữa để Tướng Đen chỉ còn một bên.', 'Đưa Mã tới chỗ vừa đòi ăn Sĩ, vừa chặn đường Tướng.', 'Đi một nước chờ khi Đen hết nước hay.'], end: 'Đơn Mã thắng đơn Sĩ, nhưng không thắng được đơn Tượng nếu Tượng đứng đúng bên.',
  },
  {
    kind: 'endgame', id: 'phao-si', name: 'Pháo và Sĩ thắng một Sĩ', side: 'w', fen: '4k4/4a4/9/9/9/9/9/C8/4A4/4K4 w - - 0 1', goal: 'mate',
    intro: 'Pháo cần ngòi mới bắn được. Sĩ của bạn chính là ngòi.',
    tips: ['Đưa Tướng sang một bên để giữ cột đó.', 'Lấy Sĩ mình làm ngòi cho Pháo ở cột giữa.', 'Đi nước chờ để Đen phải tự rời chỗ.'], end: 'Vì thế người xưa dặn: có Pháo thì phải giữ Sĩ.',
  },
  {
    kind: 'endgame', id: 'giu-xe', name: 'Đủ Sĩ Tượng giữ hòa một Xe', side: 'b', fen: '2bakab2/9/9/9/9/9/9/9/9/R4K3 b - - 0 1', goal: 16,
    intro: 'Bạn là Đen, còn đủ hai Sĩ hai Tượng. Đứng đúng thì một Xe không làm gì được.',
    tips: ['Cho hai Tượng giữ nhau, một con đứng giữa, ngay trước cung.', 'Cho hai Sĩ giữ nhau trong cung.', 'Chỉ đi qua đi lại Tướng hoặc quân đang rảnh, đừng để quân nào đứng lẻ.'], end: 'Nhớ thế này: khi kém quân, giữ đủ Sĩ Tượng là còn cửa hòa.',
  },
]
export const COURSES: Partial<Record<Rules['id'], Course[]>> = { chess: CHESS, xiangqi: XIANGQI }
