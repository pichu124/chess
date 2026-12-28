import { useState } from 'react'
import { Buddy } from '../components/Buddy'
import { Deed, Good, House, Islet, Scene } from '../components/LandArt'
import { Prices } from '../components/LandHand'
import { PaceChoice } from '../components/bits'
import { CARDS, GOODS, type LandRoom, type Seat, TILES } from '../lib/land'
import { LAND_PATH } from '../lib/route'
import { useNav } from '../lib/sport'
import { landStore, useSettings, useStoreOf } from '../lib/store'
import { SettingsPanel } from './Profile'

const PLACE = ['nhất', 'nhì', 'ba', 'tư']
export function LandHome() {
  const { href } = useNav()
  const last = useStoreOf(landStore, (s) => s.races)[0], open = useSettings((s) => s.room), here = open.startsWith(`${LAND_PATH}/`)
  return (
    <div className="page horse-home land-home">
      <Islet />
      <h1>Khai Hoang</h1>
      <p>Dựng làng, làm đường, đổi gỗ lấy gạch với bạn bè. Ai xây được vùng đất mạnh nhất trước thì thắng. Cho 2 đến 4 người, hay nhất là 3 hoặc 4.</p>
      <div className="row"><a className="btn primary big" href={here ? `#${open}` : href('/ban-be')}>{here ? 'Quay lại phòng đang chơi' : 'Mở phòng cho bạn bè'}</a><a className="btn big" href={href('/huong-dan')}>Xem cách chơi</a></div>
      {last && <p className="quiet">Ván gần nhất: {last.place ? `bạn về ${PLACE[last.place - 1]}` : `${last.order[0]} thắng`}.</p>}
    </div>
  )
}

export function LandFinish({ s, order, name, won }: { s: LandRoom; order: Seat[]; name: (x: Seat) => string; won: boolean }) {
  return (
    <div className="status solved" aria-live="polite">
      <Buddy size={76} mood={won ? 'joy' : 'happy'} />
      <div><h2>{won ? 'Bạn thắng!' : `${name(order[0]!)} thắng`}</h2>
        <ol className="podium land-podium">{order.map((x) => <li key={x} className={`l${x}`}><House side={x} town={x === s.winner} /><span>{name(x)}</span><b>{s.result!.points[x]} điểm</b>{s.result!.secret[x]! > 0 && <small>có {s.result!.secret[x]} thẻ Điểm thắng</small>}</li>)}</ol></div>
    </div>
  )
}
export const HowTo = ({ goal }: { goal: number }) => {
  const { href } = useNav()
  return (
    <section className="howto"><h2>Nhớ nhanh</h2>
      <ul><li>Tổng hai xúc xắc trúng số trên ô nào thì làng cạnh ô đó nhận 1 tài nguyên, thành phố nhận 2.</li><li>Ra 7 thì ai có trên 7 lá phải bỏ một nửa, rồi người gieo dời tướng cướp.</li><li>Làng 1 điểm, thành phố 2 điểm. Đường dài nhất từ 5 đoạn và đội lính từ 3 người, mỗi thứ 2 điểm.</li><li>Ai được {goal} điểm trong lượt của mình thì thắng.</li></ul>
      <a href={href('/huong-dan')}>Xem đủ luật</a>
    </section>
  )
}

const RULES: [string, string][] = [
  ['Dựng hai làng đầu tiên', 'Lần lượt từng người đặt 1 làng và 1 đoạn đường, rồi đi ngược lại đặt thêm lần nữa. Làng thứ hai nhận ngay tài nguyên của các ô quanh nó. Hai làng bất kỳ phải cách nhau ít nhất 2 cạnh.'],
  ['Gieo xúc xắc', 'Đầu lượt gieo hai xúc xắc. Ô nào có số bằng tổng thì mọi làng cạnh ô đó đều nhận 1 tài nguyên, thành phố nhận 2, dù không phải lượt của mình.'],
  ['Trao đổi', 'Trong lượt của mình, bạn rao đổi tài nguyên với mọi người. Ai đồng ý thì bạn chọn một người để đổi. Không ai đổi thì đổi với kho: 4 lá giống nhau lấy 1 lá bất kỳ. Có làng ở bến thì chỉ cần 3, hoặc 2 lá đúng loại của bến.'],
  ['Xây', 'Đường phải nối từ làng hoặc đường của mình. Làng dựng ở góc trống có đường của mình tới. Thành phố thay cho một làng đã có. Mỗi người có 15 đoạn đường, 5 làng và 4 thành phố.'],
  ['Ra số 7', 'Không ô nào cho tài nguyên. Ai có trên 7 lá phải bỏ một nửa. Người gieo dời tướng cướp sang ô khác và lấy trộm 1 lá của một người có làng ở đó. Ô có tướng cướp không cho gì cả.'],
  ['Dùng thẻ', 'Mỗi lượt dùng được 1 thẻ, trước hoặc sau khi gieo. Thẻ mới mua phải chờ lượt sau. Riêng Điểm thắng thì tự tính.'],
  ['Hai phần thưởng', 'Người đầu tiên có đường liền từ 5 đoạn được 2 điểm. Người đầu tiên dùng đủ 3 Lính gác cũng được 2 điểm. Ai vượt qua thì lấy lại phần thưởng đó.'],
  ['Thắng', 'Ai có đủ điểm trong lượt của mình thì thắng ngay, thường là 10 điểm. Chủ phòng chọn được 7, 10 hoặc 12.'],
]
const TIPS = ['Số 6 và 8 in đỏ vì ra nhiều nhất. Càng nhiều chấm dưới số thì càng hay ra.', 'Đầu ván cần nhiều gỗ và gạch, cuối ván cần nhiều lúa và đá.', 'Đứng cạnh nhiều số khác nhau thì lượt nào cũng có cái để nhận.', 'Đừng giữ quá 7 lá khi sắp đến lượt người khác gieo.']
export function LandGuide() {
  const { href } = useNav()
  return (
    <div className="page guide">
      <h1>Cách chơi Khai Hoang</h1>
      <p>Cả bàn cùng khai phá một hòn đảo. Bạn thu tài nguyên, trao đổi, rồi xây đường, làng và thành phố để được điểm.</p>
      <section className="panel"><h2>Đất cho gì</h2><ul className="lands">{[1, 2, 3, 4, 5, 0].map((k) => <li key={k}><svg viewBox="-18 -20.5 36 41" aria-hidden="true"><Scene kind={k} /></svg><strong>{TILES[k]}</strong><span>{k ? <><Good g={k - 1} size={22} /> {GOODS[k - 1]}</> : 'Không cho gì'}</span></li>)}</ul></section>
      <section className="panel"><h2>Giá xây</h2><Prices /></section>
      <section className="panel"><h2>Luật chơi</h2><ol className="steps-list">{RULES.map(([t, d]) => <li key={t}><strong>{t}</strong><p>{d}</p></li>)}</ol></section>
      <section className="panel"><h2>Năm loại thẻ</h2><ul className="kinds">{CARDS.map((c, i) => <li key={c.name}><Deed card={i} size={34} /><div><strong>{c.name}</strong><p>{c.about}</p></div></li>)}</ul></section>
      <section className="panel"><h2>Mẹo nhỏ</h2><ul className="tips">{TIPS.map((t) => <li key={t}>{t}</li>)}</ul></section>
      <a className="btn primary big" href={href('/ban-be')}>Mở phòng cho bạn bè</a>
    </div>
  )
}
export function LandProfile() {
  const { href } = useNav()
  const list = useStoreOf(landStore, (s) => s.races), [limit, setLimit] = useState(20)
  return (
    <div className="page profile">
      <h1>Hồ sơ Khai Hoang</h1>
      <section className="panel">
        <h2>Các ván đã chơi</h2>
        {!list.length ? <p>Chưa có ván nào. <a href={href('/ban-be')}>Mở phòng cho bạn bè</a>.</p> : <>
          <ul className="wins"><li><span>Số ván</span><strong>{list.length}</strong></li><li><span>Thắng</span><strong>{list.filter((r) => r.place === 1).length}</strong></li></ul>
          <ul className="book">{list.slice(0, limit).map((r) => <li key={r.id}><span>{r.place === 1 ? 'Bạn thắng' : `Bạn về ${PLACE[r.place! - 1]}, ${r.order[0]} thắng`}</span><small>{r.order.length} người, {new Date(r.at).toLocaleDateString('vi-VN')}</small><b>{r.horses} điểm</b></li>)}</ul>
        </>}
        {list.length > limit && <button className="btn" onClick={() => setLimit(limit + 20)}>Xem thêm</button>}
      </section>
      <SettingsPanel note="Các ván chỉ lưu trên trình duyệt này. Xóa dữ liệu trình duyệt là mất."><PaceChoice /></SettingsPanel>
    </div>
  )
}
