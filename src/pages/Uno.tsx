import { useState } from 'react'
import { type Field, Fields, type Values } from '../components/Host'
import { Leaf, UnoCard } from '../components/UnoCard'
import { opened } from '../lib/host'
import { onlineReady } from '../lib/online'
import { botUno, createUno, joinUno, startUno } from '../lib/onlineUno'
import { UNO_PATH } from '../lib/route'
import { useNav } from '../lib/sport'
import { store as settings, unoStore, useSettings, useStoreOf } from '../lib/store'
import { SKIP, TINTS, TINT_NAMES, TURN, TWO } from '../lib/uno'
import { FriendsPage, NameField, message } from './Online'
import { SettingsPanel } from './Profile'

export const ROOM: Field[] = [
  { key: 'turn', label: 'Thời gian mỗi lượt', options: [15, 30, 60].map((value) => ({ value, label: `${value} giây` })) },
  { key: 'stack', label: 'Khi bị cộng bài', options: [{ value: 1, label: 'Được đánh cộng tiếp' }, { value: 0, label: 'Phải rút ngay' }] },
  { key: 'until', label: 'Khi không có lá hợp', options: [{ value: 0, label: 'Rút một lá' }, { value: 1, label: 'Rút đến khi có' }] },
]
const HAND = [7, 13 + SKIP, 52, 26 + 4, 39 + TWO]
export function UnoHome() {
  const { href } = useNav()
  const last = useStoreOf(unoStore, (s) => s.races)[0], open = useSettings((s) => s.room), here = open.startsWith(`${UNO_PATH}/`)
  return (
    <div className="page horse-home uno-home">
      <div className="un-fan" aria-hidden="true">{HAND.map((c, i) => <span key={c} style={{ rotate: `${(i - 2) * 11}deg`, translate: `0 ${Math.abs(i - 2) ** 2 * .35}em` }}><UnoCard c={c} /></span>)}</div>
      <h1>Lá Cuối</h1>
      <p>Đánh lá cùng màu hoặc cùng số với lá trên bàn, ai hết bài trước thì thắng. Còn một lá thì phải hô “Lá cuối!”, quên là bị bắt. Luật kiểu Uno, cho 2 đến 8 người, thiếu người thì thêm máy.</p>
      <div className="row"><a className="btn primary big" href={here ? `#${open}` : href('/dau-may')}>{here ? 'Quay lại bàn đang chơi' : 'Chơi với máy'}</a><a className="btn big" href={href('/ban-be')}>Mở phòng cho bạn bè</a></div>
      <a className="btn" href={href('/huong-dan')}>Chưa biết chơi? Xem hướng dẫn</a>
      {last && <p className="quiet">Ván gần nhất: {last.place === 1 ? `bạn thắng ${last.horses} điểm` : `${last.order[0]} thắng ${last.horses} điểm`}.</p>}
    </div>
  )
}

function Opener({ solo }: { solo: boolean }) {
  const { go } = useNav()
  const [set, setSet] = useState<Values>({ turn: 30, stack: 1, until: 0 }), [bots, setBots] = useState<Values>({ bots: 3 })
  const [busy, setBusy] = useState(false), [error, setError] = useState('')
  const create = async () => {
    setBusy(true); setError('')
    try {
      const id = await opened(createUno(+set.turn!, !!set.stack, !!set.until))
      if (solo) {
        await joinUno(id, settings.get().name.trim(), 0)
        // Machines spread around the table.
        for (let i = 1; i <= +bots.bots!; i++) await botUno(id, Math.round(i * 8 / (+bots.bots! + 1)), true)
        await startUno(id)
      }
      go(`/phong/${id}`)
    } catch (e) { setError(message(e)); setBusy(false) }
  }
  const work = busy ? 'Đang chuẩn bị…' : solo ? 'Chia bài' : 'Mở phòng'
  return <>
    {solo && <Fields of={[{ key: 'bots', label: 'Số máy', options: [1, 2, 3, 5, 7].map((value) => ({ value, label: `${value} máy` })) }]} value={bots} onChange={setBots} />}
    <Fields of={ROOM} value={set} onChange={setSet} />
    {solo && <NameField />}
    {error && <p className="notice bad" role="alert">{error}</p>}
    <button className="btn primary big" disabled={busy} onClick={() => void create()}>{work}</button>
  </>
}
export const UnoFriends = () => (
  <FriendsPage>
    <h1>Mở phòng Lá Cuối</h1>
    <p>Cho 2 đến 8 người, không cần tài khoản. Máy chủ giữ bài nên không ai xem được bài của nhau. Bạn là chủ phòng: bạn duyệt ai vào chơi, thêm máy, bấm chia bài và chỉnh cài đặt.</p>
    <Opener solo={false} />
  </FriendsPage>
)
export const UnoSolo = () => (onlineReady ? (
  <div className="page narrow setup">
    <h1>Chơi với máy</h1>
    <p>Bài do máy chủ chia nên cần có mạng. Đang chơi mà muốn rủ bạn bè, gửi link phòng là được: người vào sau thay chỗ máy.</p>
    <Opener solo />
  </div>
) : <UnoFriends />)

export const HowTo = ({ stack, until }: { stack: boolean; until: boolean }) => {
  const { href } = useNav()
  return (
    <section className="howto"><h2>Nhớ nhanh</h2>
      <ul><li>Đánh lá cùng màu, cùng số hoặc cùng ký hiệu với lá trên bàn. Lá đổi màu đánh lúc nào cũng được.</li><li>Không có lá hợp thì {until ? 'rút đến khi có' : 'rút một lá, hợp thì được đánh luôn'}.</li><li>{stack ? 'Bị +2 hoặc +4 thì được đánh cộng tiếp để đẩy cho người sau. Lá +2 không đỡ được +4.' : 'Bị +2 hoặc +4 thì rút ngay và mất lượt.'}</li><li>Còn một lá phải hô “Lá cuối!”. Quên mà bị bắt thì rút 2 lá.</li></ul>
      <a href={href('/huong-dan')}>Xem đủ luật</a>
    </section>
  )
}

const KINDS: [number, string, string][] = [
  [39 + 5, 'Lá số', 'Từ 0 đến 9, bốn màu. Lúc tính điểm, mỗi lá đáng giá bằng số ghi trên lá.'],
  [13 + SKIP, 'Cấm lượt', 'Người kế tiếp mất lượt. Đáng 20 điểm.'],
  [26 + TURN, 'Đổi chiều', 'Đổi hướng đi quanh bàn. Chỉ có hai người thì giống lá cấm lượt. Đáng 20 điểm.'],
  [TWO, 'Cộng 2', 'Người kế tiếp rút 2 lá và mất lượt. Đáng 20 điểm.'],
  [52, 'Đổi màu', 'Đánh lên lá nào cũng được, rồi chọn màu cho người sau. Đáng 50 điểm.'],
  [53, 'Đổi màu cộng 4', 'Như lá đổi màu, thêm người kế tiếp rút 4 lá và mất lượt. Đáng 50 điểm.'],
]
const RULES: [string, string][] = [
  ['Chia bài', 'Bộ bài có 108 lá. Mỗi người 7 lá, lật một lá số ra giữa bàn để bắt đầu.'],
  ['Đến lượt bạn', 'Đánh một lá cùng màu, cùng số hoặc cùng ký hiệu với lá trên cùng. Lá đổi màu thì đánh lúc nào cũng được.'],
  ['Không có lá hợp', 'Rút một lá. Lá vừa rút mà hợp thì bạn được đánh luôn hoặc giữ lại. Chủ phòng có thể chỉnh thành rút đến khi có lá hợp.'],
  ['Cộng dồn', 'Bị +2 thì đánh tiếp +2 hoặc +4, bị +4 thì đánh tiếp +4, để đẩy hết số lá phải rút sang người sau. Ai không đỡ được thì rút tất cả. Chủ phòng có thể tắt luật này.'],
  ['Hô “Lá cuối!”', 'Khi sắp đánh lá áp chót, bấm hô trước hoặc hô ngay sau khi đánh. Quên thì người khác bấm bắt được bạn, và bạn rút 2 lá. Người kế tiếp đánh rồi thì không bắt được nữa.'],
  ['Hết ván', 'Ai hết bài trước thì thắng, được cộng điểm của mọi lá còn trên tay người khác. Sau 20 giây, hoặc khi mọi người sẵn sàng, bài được chia lại.'],
  ['Hết giờ', 'Hết giờ thì app rút bài hộ. Hai lượt liền như vậy thì app coi như bạn vắng, bấm “Chơi tiếp” để quay lại.'],
]
const TIPS = ['Giữ lá đổi màu đến cuối, nó luôn đánh được. Nhưng đừng giữ quá lâu, mỗi lá đáng 50 điểm cho người thắng.', 'Đổi sang màu bạn còn nhiều nhất.', 'Nhìn số lá của người kế tiếp. Còn ít thì đánh cấm lượt hoặc đổi chiều.', 'Bấm hô trước khi đánh lá áp chót thì không ai bắt được bạn.']
export function UnoGuide() {
  const { href } = useNav()
  return (
    <div className="page guide">
      <h1>Cách chơi Lá Cuối</h1>
      <p>Mỗi người cầm 7 lá và thay nhau đánh lá hợp với lá trên bàn. Hết bài trước tiên là thắng ván.</p>
      <section className="panel"><h2>Các lá bài</h2><ul className="kinds un-kinds">{KINDS.map(([c, t, d]) => <li key={c}><UnoCard c={c} /><div><strong>{t}</strong><p>{d}</p></div></li>)}</ul><p className="un-leaves">Mỗi màu có một loại lá riêng, khó phân biệt màu thì nhìn hình lá: {TINTS.map((t) => <span key={t}><Leaf of={t} size={22} />{TINT_NAMES[t]}</span>)}</p></section>
      <section className="panel"><h2>Luật chơi</h2><ol className="steps-list">{RULES.map(([t, d]) => <li key={t}><strong>{t}</strong><p>{d}</p></li>)}</ol></section>
      <section className="panel"><h2>Mẹo nhỏ</h2><ul className="tips">{TIPS.map((t) => <li key={t}>{t}</li>)}</ul></section>
      <a className="btn primary big" href={href('/dau-may')}>Chơi thử một ván</a>
    </div>
  )
}

export function UnoProfile() {
  const { href } = useNav()
  const list = useStoreOf(unoStore, (s) => s.races), [limit, setLimit] = useState(20), won = list.filter((r) => r.place === 1)
  return (
    <div className="page profile">
      <h1>Hồ sơ Lá Cuối</h1>
      <section className="panel">
        <h2>Các ván đã chơi</h2>
        {!list.length ? <p>Chưa có ván nào. <a href={href('/dau-may')}>Chơi một ván</a>.</p> : <>
          <ul className="wins"><li><span>Số ván</span><strong>{list.length}</strong><small>{list.filter((r) => r.kind === 'friend').length} ván với bạn bè</small></li><li><span>Thắng</span><strong>{won.length}</strong></li><li><span>Tổng điểm</span><strong>{won.reduce((n, r) => n + r.horses, 0)}</strong></li></ul>
          <ul className="book">{list.slice(0, limit).map((r) => <li key={r.id}><span>{r.order[0]} thắng</span><small>{r.order.length} người, {new Date(r.at).toLocaleDateString('vi-VN')}</small><b>{r.horses}</b></li>)}</ul>
        </>}
        {list.length > limit && <button className="btn" onClick={() => setLimit(limit + 20)}>Xem thêm</button>}
      </section>
      <SettingsPanel note="Các ván chỉ lưu trên trình duyệt này. Xóa dữ liệu trình duyệt là mất." />
    </div>
  )
}
