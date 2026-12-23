import type { OpeningBook } from './openings'
import { bookKey } from './openings'
import { Xiangqi } from './xiangqi'

/** Main xiangqi openings only. Each line names the position it ends in; longer lines give finer names. */
const LINES: [name: string, moves: string][] = [
  ['Pháo đầu', 'h2e2'],
  ['Pháo đầu', 'b2e2'],
  ['Thuận Pháo', 'h2e2 h7e7'],
  ['Thuận Pháo', 'b2e2 b7e7'],
  ['Thuận Pháo', 'h2e2 h7e7 h0g2 h9g7'],
  ['Thuận Pháo trực xa', 'h2e2 h7e7 h0g2 h9g7 i0h0'],
  ['Thuận Pháo trực xa đối hoành xa', 'h2e2 h7e7 h0g2 h9g7 i0h0 i9i8'],
  ['Thuận Pháo hoành xa', 'h2e2 h7e7 h0g2 h9g7 i0i1'],
  ['Nghịch Pháo', 'h2e2 b7e7'],
  ['Nghịch Pháo', 'b2e2 h7e7'],
  ['Pháo đầu đối Mã', 'h2e2 h9g7'],
  ['Pháo đầu đối Mã', 'h2e2 b9c7'],
  ['Pháo đầu đối Mã', 'h2e2 h9g7 h0g2'],
  ['Pháo đầu đối Mã', 'h2e2 b9c7 h0g2'],
  ['Pháo đầu đối Mã', 'h2e2 h9g7 h0g2 i9h9'],
  ['Pháo đầu đối Mã', 'h2e2 h9g7 h0g2 i9h9 i0h0'],
  ['Pháo đầu đối Bình Phong Mã', 'h2e2 h9g7 h0g2 b9c7'],
  ['Pháo đầu đối Bình Phong Mã', 'h2e2 h9g7 h0g2 i9h9 i0h0 b9c7'],
  ['Pháo đầu quá hà xa đối Bình Phong Mã', 'h2e2 h9g7 h0g2 i9h9 i0h0 b9c7 h0h6'],
  ['Pháo đầu tuần hà xa đối Bình Phong Mã', 'h2e2 h9g7 h0g2 i9h9 i0h0 b9c7 h0h4'],
  ['Pháo đầu tiến tốt 7 đối Bình Phong Mã', 'h2e2 h9g7 h0g2 i9h9 i0h0 b9c7 c3c4'],
  ['Pháo đầu tiến tốt 3 đối Bình Phong Mã', 'h2e2 h9g7 h0g2 i9h9 i0h0 b9c7 g3g4'],
  ['Pháo đầu đối Phản Cung Mã', 'h2e2 b9c7 h0g2 h7f7'],
  ['Pháo đầu đối Phản Cung Mã', 'h2e2 b9c7 h0g2 h7f7 i0h0 h9g7'],
  ['Pháo đầu đối Phản Cung Mã', 'h2e2 h9g7 h0g2 b7d7'],
  ['Phi Tượng cuộc', 'g0e2'],
  ['Phi Tượng cuộc', 'c0e2'],
  ['Phi Tượng đối Pháo đầu', 'g0e2 h7e7'],
  ['Phi Tượng đối Pháo đầu', 'g0e2 b7e7'],
  ['Khởi Mã cuộc', 'h0g2'],
  ['Khởi Mã cuộc', 'b0c2'],
  ['Tiên Nhân Chỉ Lộ', 'c3c4'],
  ['Tiên Nhân Chỉ Lộ', 'g3g4'],
  ['Đối Binh cuộc', 'c3c4 g6g5'],
  ['Đối Binh cuộc', 'g3g4 c6c5'],
  ['Tiên Nhân Chỉ Lộ đối Tốt Để Pháo', 'c3c4 b7c7'],
  ['Tiên Nhân Chỉ Lộ đối Tốt Để Pháo', 'g3g4 h7g7'],
  ['Quá Cung Pháo', 'h2d2'],
  ['Quá Cung Pháo', 'b2f2'],
  ['Sĩ Giác Pháo', 'h2f2'],
  ['Sĩ Giác Pháo', 'b2d2'],
]

let book: OpeningBook | null = null
export function xqBook(): OpeningBook {
  if (book) return book
  book = {}
  for (const [name, line] of LINES) {
    const pos = new Xiangqi()
    for (const m of line.split(' ')) pos.move(m)
    book[bookKey(pos)] = ['', name]
  }
  return book
}
