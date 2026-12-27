import type { Quality } from './analysis'
import type { Color, EndReason, Result } from './game'

export const REASON: Record<EndReason, string> = {
  checkmate: 'chiếu hết', stalemate: 'hết nước đi', threefold: 'lặp lại thế cờ 3 lần',
  perpetual: 'chiếu dai', goal: 'sang tới bờ bên kia', five: 'năm quân liền nhau', full: 'kín bàn cờ', cleared: 'hết quan, tàn dân, thu quân, kéo về', most: 'có hơn nửa số điểm', still: 'thế trên bàn lặp lại 3 lần, quân trước mặt ai người ấy thu', counted: 'hết nước đi, đếm quân', sunk: 'chìm hết tàu', insufficient: 'không đủ quân để chiếu hết', fifty: 'luật 50 nước', timeout: 'hết giờ',
  'timeout-insufficient': 'hết giờ, đối thủ không đủ quân để thắng', resign: 'đầu hàng', agreement: 'hai bên đồng ý hòa', aborted: 'ván bị hủy',
}

export function resultTitle(result: Result, reason: EndReason, me: Color | null, sides: Record<Color, string> = { w: 'Trắng', b: 'Đen' }): string {
  if (reason === 'aborted') return 'Ván đã hủy'
  if (result === '1/2-1/2') return 'Hòa'
  const white = result === '1-0'
  if (!me) return `${white ? sides.w : sides.b} thắng`
  return white === (me === 'w') ? 'Bạn thắng' : 'Bạn thua'
}

export const QUALITY: Record<Quality, { label: string; sign: string }> = {
  brilliant: { label: 'Xuất sắc', sign: '!!' }, great: { label: 'Rất hay', sign: '!' }, best: { label: 'Tốt nhất', sign: '★' },
  excellent: { label: 'Rất tốt', sign: '✓' }, good: { label: 'Tốt', sign: '✓' }, book: { label: 'Khai cuộc', sign: '≡' },
  forced: { label: 'Nước duy nhất', sign: '□' }, inaccuracy: { label: 'Chưa chính xác', sign: '?!' },
  mistake: { label: 'Sai lầm', sign: '?' }, blunder: { label: 'Hỏng nặng', sign: '??' },
}

export interface Theme { id: string; name: string; tip: string; group: 'tactic' | 'mate' | 'ending' }
export const THEMES: Theme[] = [
  { id: 'fork', name: 'Bắt đôi', tip: 'Một quân tấn công hai mục tiêu cùng lúc', group: 'tactic' },
  { id: 'pin', name: 'Ghim', tip: 'Quân bị ghim không dám rời chỗ', group: 'tactic' },
  { id: 'skewer', name: 'Xiên', tip: 'Quân lớn phải tránh, lộ quân phía sau', group: 'tactic' },
  { id: 'discoveredAttack', name: 'Tấn công mở', tip: 'Quân đi khỏi, quân phía sau đánh tới', group: 'tactic' },
  { id: 'sacrifice', name: 'Thí quân', tip: 'Bỏ quân để đổi lấy lợi thế lớn hơn', group: 'tactic' },
  { id: 'deflection', name: 'Kéo lệch', tip: 'Buộc quân phòng thủ rời vị trí', group: 'tactic' },
  { id: 'attraction', name: 'Dụ quân', tip: 'Kéo quân địch tới ô bất lợi', group: 'tactic' },
  { id: 'hangingPiece', name: 'Quân treo', tip: 'Ăn quân không được bảo vệ', group: 'tactic' },
  { id: 'trappedPiece', name: 'Bẫy quân', tip: 'Quân địch không còn đường thoát', group: 'tactic' },
  { id: 'intermezzo', name: 'Nước chen giữa', tip: 'Chen một nước mạnh trước khi ăn lại', group: 'tactic' },
  { id: 'defensiveMove', name: 'Phòng thủ', tip: 'Tìm nước duy nhất để giữ thế', group: 'tactic' },
  { id: 'quietMove', name: 'Nước êm', tip: 'Không chiếu, không ăn mà vẫn thắng', group: 'tactic' },
  { id: 'mateIn1', name: 'Chiếu hết 1 nước', tip: 'Kết thúc ngay', group: 'mate' },
  { id: 'mateIn2', name: 'Chiếu hết 2 nước', tip: 'Tính trước một nhịp', group: 'mate' },
  { id: 'mateIn3', name: 'Chiếu hết 3 nước', tip: 'Tính sâu hơn', group: 'mate' },
  { id: 'backRankMate', name: 'Chiếu hết hàng cuối', tip: 'Vua kẹt sau hàng tốt của mình', group: 'mate' },
  { id: 'smotheredMate', name: 'Chiếu hết nghẹt thở', tip: 'Mã kết liễu vua bị quân nhà vây kín', group: 'mate' },
  { id: 'exposedKing', name: 'Vua hở', tip: 'Khai thác vua thiếu che chắn', group: 'mate' },
  { id: 'pawnEndgame', name: 'Tàn cuộc tốt', tip: 'Chỉ còn vua và tốt', group: 'ending' },
  { id: 'rookEndgame', name: 'Tàn cuộc xe', tip: 'Loại tàn cuộc hay gặp nhất', group: 'ending' },
  { id: 'queenEndgame', name: 'Tàn cuộc hậu', tip: 'Chiếu liên tục và giữ vua', group: 'ending' },
  { id: 'bishopEndgame', name: 'Tàn cuộc tượng', tip: 'Đường chéo quyết định', group: 'ending' },
  { id: 'knightEndgame', name: 'Tàn cuộc mã', tip: 'Tính từng bước nhảy', group: 'ending' },
  { id: 'promotion', name: 'Phong cấp', tip: 'Đưa tốt tới hàng cuối', group: 'ending' },
]

export const XQ_THEMES: Theme[] = [
  { id: 'winPiece', name: 'Bắt quân', tip: 'Ăn không một quân lớn', group: 'tactic' },
  { id: 'fork', name: 'Bắt đôi', tip: 'Một quân dọa ăn hai quân cùng lúc', group: 'tactic' },
  { id: 'discoveredCheck', name: 'Chiếu mở', tip: 'Quân đi khỏi, quân phía sau chiếu Tướng', group: 'tactic' },
  { id: 'sacrifice', name: 'Thí quân', tip: 'Bỏ quân để đổi lấy lợi thế lớn hơn', group: 'tactic' },
  { id: 'quietMove', name: 'Nước êm', tip: 'Không chiếu, không ăn mà vẫn thắng', group: 'tactic' },
  { id: 'mateIn1', name: 'Chiếu hết 1 nước', tip: 'Kết thúc ngay', group: 'mate' },
  { id: 'mateIn2', name: 'Chiếu hết 2 nước', tip: 'Tính trước một nhịp', group: 'mate' },
  { id: 'mateIn3', name: 'Chiếu hết 3 nước', tip: 'Tính sâu hơn', group: 'mate' },
  { id: 'doubleCannon', name: 'Pháo trùng', tip: 'Hai Pháo thẳng hàng, Pháo sau chiếu hết', group: 'mate' },
  { id: 'horseCannon', name: 'Mã hậu Pháo', tip: 'Mã chặn đường, Pháo sau lưng chiếu hết', group: 'mate' },
  { id: 'openGeneral', name: 'Lộ mặt Tướng', tip: 'Tướng nhà khóa cột, Tướng địch hết đường', group: 'mate' },
  { id: 'twoRooks', name: 'Song Xe', tip: 'Hai Xe phối hợp chiếu hết', group: 'mate' },
  { id: 'pawnEnding', name: 'Tàn cuộc Tốt', tip: 'Tốt qua sông quyết định', group: 'ending' },
  { id: 'rookEnding', name: 'Tàn cuộc Xe', tip: 'Xe thắng nhờ chiếm đúng cột, đúng hàng', group: 'ending' },
  { id: 'horseEnding', name: 'Tàn cuộc Mã', tip: 'Tính từng bước nhảy', group: 'ending' },
  { id: 'cannonEnding', name: 'Tàn cuộc Pháo', tip: 'Tìm ngòi để Pháo còn sức', group: 'ending' },
]

export const WALLS_THEMES: Theme[] = [
  { id: 'decider', name: 'Bức tường quyết định', tip: 'Đặt đúng một chỗ là đối thủ phải đi vòng', group: 'tactic' },
  { id: 'patience', name: 'Khoan đặt tường', tip: 'Còn tường trong tay, nhưng đi một ô mới thắng', group: 'tactic' },
  { id: 'way', name: 'Chọn đúng lối', tip: 'Nhiều lối đi, chỉ một lối về đích trước', group: 'tactic' },
  { id: 'behind', name: 'Lội ngược dòng', tip: 'Đang xa đích hơn mà vẫn thắng', group: 'tactic' },
  { id: 'lastStand', name: 'Cản phút chót', tip: 'Đối thủ sắp chạm đích, phải chặn ngay', group: 'tactic' },
  { id: 'jump', name: 'Nhảy qua đầu', tip: 'Mượn đối thủ để đi lợi một bước', group: 'tactic' },
  { id: 'win3', name: 'Thắng trong 2–3 nước', tip: 'Đích ngay trước mặt', group: 'mate' },
  { id: 'win5', name: 'Thắng trong 4–5 nước', tip: 'Tính trước vài nhịp', group: 'mate' },
  { id: 'win9', name: 'Thắng từ xa', tip: 'Còn 6 nước trở lên mà đã chắc thắng', group: 'mate' },
]
export const CARO_THEMES: Theme[] = [
  { id: 'fourThree', name: 'Bốn kèm ba', tip: 'Một nước vừa thành bốn vừa thành ba hở', group: 'tactic' },
  { id: 'doubleFour', name: 'Hai đường bốn', tip: 'Đối thủ chỉ kịp chặn một', group: 'tactic' },
  { id: 'doubleThree', name: 'Hai đường ba', tip: 'Hai hàng ba hở cùng một lúc', group: 'tactic' },
  { id: 'runOfFours', name: 'Đuổi bốn', tip: 'Liên tiếp thành bốn, đối thủ chỉ biết chặn', group: 'tactic' },
  { id: 'quietMove', name: 'Nước êm', tip: 'Không dọa ngay mà vẫn thắng', group: 'tactic' },
  { id: 'counter', name: 'Vừa chặn vừa dọa', tip: 'Gỡ nước dọa của đối thủ và tấn công luôn', group: 'tactic' },
  { id: 'rescue', name: 'Cứu nguy', tip: 'Chỉ một ô giữ được thế cờ', group: 'ending' },
  { id: 'five2', name: 'Thắng trong 2–3 nước', tip: 'Đòn ngắn, thấy là thắng', group: 'mate' },
  { id: 'five4', name: 'Thắng trong 4 nước', tip: 'Tính trước vài nhịp', group: 'mate' },
  { id: 'five5', name: 'Thắng từ xa', tip: 'Từ 5 nước trở lên', group: 'mate' },
]
export const QUAN_THEMES: Theme[] = [
  { id: 'takeQuan', name: 'Ăn quan', tip: 'Tính đúng để ô quan rơi vào tay mình', group: 'tactic' },
  { id: 'chain', name: 'Ăn liên hoàn', tip: 'Một lượt ăn hai ô trở lên', group: 'tactic' },
  { id: 'relay', name: 'Rải nhiều vòng', tip: 'Bốc lên rải tiếp từ bốn lần trở lên', group: 'tactic' },
  { id: 'restraint', name: 'Đừng tham', tip: 'Có ô ăn được nhiều hơn, nhưng ăn thì mất thắng', group: 'tactic' },
  { id: 'quiet', name: 'Rải êm', tip: 'Không ăn gì lượt này mà vẫn thắng', group: 'tactic' },
  { id: 'starve', name: 'Vét sạch sân', tip: 'Đối thủ hết dân, phải bỏ 5 dân ra rải lại', group: 'tactic' },
  { id: 'behind', name: 'Lội ngược dòng', tip: 'Đang ít điểm hơn mà vẫn thắng', group: 'tactic' },
  { id: 'end1', name: 'Kết thúc ngay', tip: 'Một nước là xong ván', group: 'mate' },
  { id: 'end3', name: 'Thắng trong 2–3 nước', tip: 'Tính trước vài nhịp', group: 'mate' },
  { id: 'end9', name: 'Thắng từ xa', tip: 'Còn 4 nước trở lên mà đã chắc thắng', group: 'mate' },
]
export const FLIP_THEMES: Theme[] = [
  { id: 'corner', name: 'Chiếm góc', tip: 'Quân ở góc không bao giờ bị lật lại', group: 'tactic' },
  { id: 'offer', name: 'Nhường góc', tip: 'Để đối thủ lấy góc mà mình vẫn thắng', group: 'tactic' },
  { id: 'skip', name: 'Ép mất lượt', tip: 'Đối thủ hết nước, bạn được đi tiếp', group: 'tactic' },
  { id: 'restraint', name: 'Đừng tham', tip: 'Có nước lật nhiều gấp đôi, nhưng đi thì mất thắng', group: 'tactic' },
  { id: 'behind', name: 'Lội ngược dòng', tip: 'Đang ít quân hơn hẳn mà vẫn thắng', group: 'tactic' },
  { id: 'end6', name: 'Còn 5–6 ô trống', tip: 'Đếm được tới hết ván', group: 'mate' },
  { id: 'end9', name: 'Còn 7–9 ô trống', tip: 'Tính trước vài nhịp', group: 'mate' },
  { id: 'end12', name: 'Còn 10 ô trở lên', tip: 'Thắng từ xa', group: 'mate' },
]
export type ThemeGroups = [id: Theme['group'], title: string][]
export const THEME_GROUPS: ThemeGroups = [['tactic', 'Đòn phối hợp'], ['mate', 'Chiếu hết'], ['ending', 'Tàn cuộc']]

export const TIME_CONTROLS = [
  { base: 60, inc: 0, label: '1 phút' }, { base: 180, inc: 2, label: '3 phút + 2 giây' }, { base: 300, inc: 0, label: '5 phút' },
  { base: 600, inc: 0, label: '10 phút' }, { base: 900, inc: 10, label: '15 phút + 10 giây' }, { base: 1800, inc: 0, label: '30 phút' },
]
