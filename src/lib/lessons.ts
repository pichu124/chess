import { FOURTHREE, ONEFOUR, WINFOUR, cellAt, replayCaro } from './caro'
import { replayQuan } from './quan'
import type { Rules } from './rules'
import { isWall, replayWalls } from './walls'

export type Verdict = { ok: boolean; text: string }
interface Step {
  title: string
  task: string
  fen: string
  mark?: string
  judge(move: string): Verdict
  /** For the step that is about a wall being refused. */
  refused?: string
}
const distance = (fen: string, moves: string[], side: 'w' | 'b') => replayWalls(moves, fen).distance(side)

const BLOCK = 'e4 c3 10 10 w -'
const WALLS_STEPS: Step[] = [
  {
    title: 'Đi một bước', fen: 'e1 e9 10 10 w -',
    task: 'Bạn là quân Xanh. Về tới hàng xanh trên cùng trước là thắng. Chạm một ô sáng để đi.',
    judge: (m) => (isWall(m) ? { ok: false, text: 'Đó là đặt tường, bước sau sẽ học. Giờ hãy chạm một ô sáng.' } : { ok: true, text: 'Đúng rồi! Mỗi lượt bạn đi một ô: tới, lui hoặc sang ngang.' }),
  },
  {
    title: 'Đặt tường cản đường', fen: BLOCK,
    task: 'Quân Cam chỉ còn 2 bước là về hàng cam dưới cùng. Chạm khe ngay dưới chân Cam, rồi bấm Đặt tường.',
    judge(m) {
      const more = isWall(m) ? distance(BLOCK, [m], 'b') - 2 : 0
      if (more > 0) return { ok: true, text: `Hay lắm! Cam phải đi thêm ${more} bước. Mỗi lượt bạn chọn một việc: đi hoặc đặt tường. Cả ván có 10 bức.` }
      return { ok: false, text: isWall(m) ? 'Bức này chưa cản được Cam. Thử đặt nằm ngang ngay dưới chân Cam.' : 'Lượt này hãy đặt tường: chạm khe giữa hai ô.' }
    },
  },
  {
    title: 'Nhảy qua đầu', fen: 'e4 e5 5 5 w -',
    task: 'Hai quân đứng sát mặt nhau thì được nhảy qua đầu. Chạm ô sáng phía sau quân Cam.',
    judge: (m) => (m === 'e6' ? { ok: true, text: 'Lợi hẳn một bước! Nếu sau lưng Cam là tường, bạn được bước chéo sang bên cạnh Cam.' } : { ok: false, text: 'Đi vậy cũng được, nhưng nhảy qua đầu lợi hơn. Thử lại nhé.' }),
  },
  {
    title: 'Luôn chừa một lối', fen: 'e3 a9 9 10 w a8v', mark: 'a7h',
    task: 'Quân Cam đang ở góc. Thử đặt tường vào chỗ đang sáng để nhốt Cam lại xem sao.',
    refused: 'Không được! Tường có thể làm đường dài ra, nhưng không bao giờ được bịt kín lối về đích của ai.',
    judge: () => ({ ok: false, text: 'Nước này đúng luật. Nhưng hãy thử đúng chỗ đang sáng.' }),
  },
]


/** What X's move `m` makes, before it is played, and whether O still threatens afterwards. */
const makes = (fen: string, m: string) => replayCaro([], fen).grid.kind[0][cellAt(m)]!
const quiet = (fen: string, m: string) => { const { count } = replayCaro([m], fen).grid; return !count[1][WINFOUR] && !count[1][6] }
const FIVE = 'e8,f8,g8,h8,j11 d7,f9,h10,i6 w', SHUT = 'd9,e9,f9,g9,k4,k5,k6,k7 c9,i9,k3,j8,l6,f7,h6 w', FOUR = 'g6,h9,i7,f10 e7,f7,g7,h7,j10 w'
const THREE = 'h6,j9,f5 g8,h8,i8 w', FORK = 'e8,f8,g8,h9,h10 d8,i9,g7,f10,j11 w'
const CARO_STEPS: Step[] = [
  {
    title: 'Đánh một quân', fen: '- - w',
    task: 'Bạn là X, đi trước. Chạm một ô trống bất kỳ. Trên điện thoại, nét chì hiện ra trước; chạm lần nữa để đánh thật.',
    judge: () => ({ ok: true, text: 'Đúng rồi! Hai bên thay nhau, mỗi lượt đánh một ô. Quân đã đánh thì nằm yên tới hết ván.' }),
  },
  {
    title: 'Năm quân là thắng', fen: FIVE,
    task: 'X đã có bốn quân liền nhau. Đánh thêm một quân cho đủ năm: hàng ngang, dọc hay chéo đều được.',
    judge: (m) => (replayCaro([m], FIVE).isGameOver() ? { ok: true, text: 'Thắng! Năm quân liền nhau là xong ván.' } : { ok: false, text: 'Chưa đủ năm. Nhìn hàng ngang bốn quân X và đánh vào một đầu.' }),
  },
  {
    title: 'Bị chặn hai đầu thì chưa thắng', fen: SHUT,
    task: 'X có hai hàng bốn quân, nhưng chỉ một hàng thắng được. Bạn chọn hàng nào?',
    judge(m) {
      if (replayCaro([m], SHUT).isGameOver()) return { ok: true, text: 'Chuẩn! Hàng này mới bị chặn một đầu nên năm quân vẫn thắng. Mép giấy không tính là chặn. Sáu quân trở lên thì luôn thắng.' }
      return { ok: false, text: m === 'h9' ? 'Đủ năm quân rồi, nhưng hai đầu đều có O nên không tính. Thử hàng kia nhé.' : 'Tìm hàng bốn quân X mà một đầu còn trống.' }
    },
  },
  {
    title: 'Chặn ngay kẻo thua', fen: FOUR,
    task: 'O đang có bốn quân liền nhau. Chặn thế nào để O không thắng ở lượt sau?',
    judge: (m) => (!replayCaro([m], FOUR).grid.count[1][6] ? { ok: true, text: 'Giữ được rồi! Có khi chặn cách một ô cũng được, vì năm quân bị kẹp hai đầu thì không tính.' } : { ok: false, text: 'O vẫn còn ô để đủ năm. Hãy chặn đúng hàng bốn quân O.' }),
  },
  {
    title: 'Ba quân hở là lời dọa', fen: THREE,
    task: 'O có ba quân, hai đầu đều trống. Nếu để yên, O sẽ thành bốn quân hở và không ai chặn nổi. Chặn sớm đi.',
    judge: (m) => (quiet(THREE, m) ? { ok: true, text: 'Tốt! Thấy ba quân hở là phải chặn, hoặc tự mình thành bốn để giành lượt.' } : { ok: false, text: 'Ở đó O vẫn thành bốn quân hở được. Chặn sát một trong hai đầu.' }),
  },
  {
    title: 'Dọa hai nơi cùng lúc', fen: FORK,
    task: 'Đây là cách thắng hay nhất: một quân tạo hai mối dọa, đối thủ chỉ chặn được một. Tìm ô đó cho X.',
    judge: (m) => (makes(FORK, m) >= FOURTHREE ? { ok: true, text: 'Tuyệt! Hai hàng cùng dọa, O chặn hàng này thì bạn thắng hàng kia.' } : { ok: false, text: makes(FORK, m) >= ONEFOUR ? 'Mới dọa được một nơi, O chặn được. Tìm ô nằm trên cả hai hàng.' : 'Tìm ô mà hàng ngang và hàng dọc của X gặp nhau.' }),
  },
]

/** What sowing `m` from `fen` does, as counts. */
const sown = (fen: string, m: string) => { const { events, won } = replayQuan([m], fen).last()!, many = (k: string) => events.filter((e) => e.kind === k).length; return { won, eaten: many('eat'), lifts: many('lift'), young: many('young'), quan: events.some((e) => e.kind === 'eat' && e.quan) } }
const TAKE = '2,0,0,0,4,Q5,0,0,0,3,2,Q3 15 16 w', RELAY = '0,1,0,1,2,Q4,1,2,1,1,3,Q0 17 17 w', CHAIN = '0,0,3,2,2,Q2,3,1,2,3,0,Q7 12 13 w', QUANS_FEN = '0,2,3,2,0,Q5,4,0,2,0,0,Q2 15 15 w'
const QUAN_STEPS: Step[] = [
  {
    title: 'Rải dân', fen: '5,5,5,5,5,Q0,5,5,5,5,5,Q0 0 0 w',
    task: 'Hàng dưới là của bạn, bên Tre. Chạm một ô, rồi chạm mũi tên trái hoặc phải: dân trong ô được rải mỗi ô một viên theo hướng đó.',
    judge: () => ({ ok: true, text: 'Đúng rồi! Rải hết mà ô kế tiếp còn dân thì bốc luôn ô đó lên rải tiếp.' }),
  },
  {
    title: 'Cách một ô trống thì ăn', fen: TAKE,
    task: 'Rải xong, nếu ô kế tiếp trống và ô sau nó có quân thì bạn ăn hết ô sau đó. Tìm cách rải ăn được 4 dân.',
    judge: (m) => (sown(TAKE, m).won ? { ok: true, text: 'Ăn rồi! Viên cuối dừng lại, cách một ô trống là tới ô bị ăn.' } : { ok: false, text: 'Nước này chưa ăn được. Đếm từ ô 1: rải 2 viên thì dừng ở đâu, ô kế tiếp có trống không?' }),
  },
  {
    title: 'Bốc lên rải tiếp', fen: RELAY,
    task: 'Rải xong mà ô kế tiếp có dân thì bốc ô đó rải tiếp, cứ thế cho tới khi gặp ô trống hoặc ô quan. Tìm cách rải ba vòng để ăn quan.',
    judge: (m) => (sown(RELAY, m).won ? { ok: true, text: 'Giỏi quá! Đi được nhiều vòng là nhờ đếm trước chỗ viên cuối rơi xuống.' } : { ok: false, text: 'Chưa tới nơi. Thử ô 5 và rải về phía ô quan bên phải.' }),
  },
  {
    title: 'Ăn liền hai ô', fen: CHAIN,
    task: 'Ăn xong một ô mà lại gặp ô trống rồi tới ô có quân thì ăn tiếp. Tìm nước ăn được từ hai ô trở lên.',
    judge: (m) => { const x = sown(CHAIN, m); return x.eaten > 1 ? { ok: true, text: `Ăn ${x.eaten} ô, được ${x.won} điểm! Gặp hai ô trống liền nhau thì mới phải dừng.` } : { ok: false, text: x.won ? `Mới ăn một ô, được ${x.won} điểm. Tìm nước ăn được hai ô xem.` : 'Nước này chưa ăn được ô nào.' } },
  },
  {
    title: 'Quan non thì chưa ăn được', fen: QUANS_FEN,
    task: 'Quan bằng 10 dân. Nhưng ô quan còn dưới 5 dân là quan non, chưa ai ăn được. Ở đây chỉ một ô quan đã đủ. Ăn nó đi!',
    judge: (m) => { const x = sown(QUANS_FEN, m); return x.quan ? { ok: true, text: `Ăn quan, được ${x.won} điểm! Ai có hơn nửa số điểm, tức 36 trên 70, là thắng luôn.` } : { ok: false, text: x.young ? 'Bên trái mới có 2 dân, quan còn non. Thử nhắm quan bên phải.' : 'Chưa chạm tới quan bên phải. Đếm xem viên cuối phải dừng ở đâu.' } },
  },
]

export interface Lesson {
  steps: Step[]
  /** Said after the last step. */
  end: string
  /** The door to the lesson on the home page, with a position from the middle of a game. */
  door: { title: string; text: string; puzzles: string; scene: string }
}
export const LESSONS: Partial<Record<Rules['id'], Lesson>> = {
  quan: {
    steps: QUAN_STEPS, end: 'Còn hai điều nhỏ. Tới lượt mà năm ô của bạn đều trống thì phải bỏ 5 dân đã ăn ra rải lại, thiếu thì vay. Khi cả hai ô quan đã sạch thì hết ván, dân trước mặt ai người ấy thu về.',
    door: { title: 'Rải dân, ăn quan', text: 'Bốc dân một ô, rải mỗi ô một viên. Dừng trước một ô trống thì ăn cả ô phía sau. Quan bằng 10 dân, ai nhiều hơn thì thắng.', puzzles: 'Mỗi bài chỉ có một cách rải thắng', scene: '1,7,0,3,2,Q6,4,0,2,6,1,Q3 8 7 w' },
  },
  walls: {
    steps: WALLS_STEPS, end: 'Vậy là bạn đã biết chơi rồi! Còn một luật nhỏ: cùng một thế lặp lại ba lần thì ván hòa.',
    door: { title: 'Về đích trước là thắng', text: 'Mỗi lượt bạn chọn một việc: đi một ô, hoặc đặt một bức tường bắt đối thủ đi vòng. Mỗi bên có 10 bức.', puzzles: 'Mỗi bài chỉ có một nước thắng', scene: 'd5 f6 6 6 w c5h,e5h,d6v,f4v,b3h,g6h,e7v,h3v' },
  },
  caro: {
    steps: CARO_STEPS, end: 'Vậy là bạn đã nắm hết luật! Kín bàn mà chưa ai đủ năm thì hòa.',
    door: { title: 'Năm quân liền nhau là thắng', text: 'Hai bên thay nhau đánh X và O trên giấy ô ly. Bị chặn cả hai đầu thì năm quân chưa tính.', puzzles: 'Mỗi bài chỉ có một ô đúng', scene: 'h8,g7,i9,f7,h10,j7,e8 h9,g8,i7,f6,g9,e6,j10 w' },
  },
}
