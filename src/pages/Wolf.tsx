import { useState } from 'react'
import { Buddy } from '../components/Buddy'
import { RoleSign, Sky, Villager } from '../components/WolfArt'
import { useNav } from '../lib/sport'
import { useSettings, useStoreOf, wolfStore } from '../lib/store'
import { WOLF_PATH } from '../lib/route'
import { ROLES, type Role, SEATS, type WolfRoom, countText, villageOf } from '../lib/wolf'
import { SettingsPanel } from './Profile'

const ALL: Role[] = [1, 2, 3, 4, 5, 6]
export function WolfHome() {
  const { href } = useNav()
  const last = useStoreOf(wolfStore, (s) => s.races)[0], open = useSettings((s) => s.room), here = open.startsWith(`${WOLF_PATH}/`)
  return (
    <div className="page horse-home wolf-home">
      <div className="wo-scene night" aria-hidden="true"><Sky /><ul className="wo-row">{[7, 0, 5, 3, 9].map((x) => <li key={x}><Villager seat={x} mood={x === 5 ? 'awake' : 'asleep'} /></li>)}</ul></div>
      <h1>Ma sói</h1>
      <p>Đêm xuống sói cắn một người, trời sáng cả làng cãi nhau rồi bỏ phiếu treo kẻ đáng ngờ. Cho 4 đến 12 người bạn, app làm quản trò nên ai cũng được chơi.</p>
      <div className="row"><a className="btn primary big" href={here ? `#${open}` : href('/ban-be')}>{here ? 'Quay lại làng đang chơi' : 'Mở làng cho bạn bè'}</a><a className="btn big" href={href('/huong-dan')}>Xem cách chơi</a></div>
      {last && <p className="quiet">Ván gần nhất: {`bạn là ${ROLES[last.horses as Role]?.name}, ${last.order[0]?.toLowerCase()} thắng.`}</p>}
    </div>
  )
}

export function WolfFinish({ s, me, name }: { s: WolfRoom; me: number | null; name: (x: number) => string }) {
  const r = s.result!, role = me === null ? null : r.cast[me], won = role ? (role === 1) === r.wolves : null
  return (
    <div className="status solved wolf-finish" aria-live="polite">
      <Buddy size={76} mood={won === false ? 'happy' : 'joy'} />
      <div><h2>{r.wolves ? 'Phe sói thắng' : 'Phe dân thắng'}{won === null ? '' : won ? ', bạn thắng!' : ', bạn thua'}</h2>
        <p>{r.wolves ? 'Số sói đã bằng số dân còn sống.' : 'Trong làng không còn con sói nào.'}</p>
        <ul className="wo-cast">{SEATS.filter((x) => r.cast[x]).sort((a, b) => r.cast[a]! - r.cast[b]!).map((x) => <li key={x} className={r.alive[x] ? '' : 'dead'}><RoleSign role={r.cast[x]!} size={28} /><span>{name(x)}</span><small>{ROLES[r.cast[x]!].name}{r.alive[x] ? '' : ', đã chết'}</small></li>)}</ul></div>
    </div>
  )
}
export const HowTo = () => {
  const { href } = useNav()
  return (
    <section className="howto"><h2>Nhớ nhanh</h2>
      <ul><li>Dân thắng khi hết sói. Sói thắng khi số sói bằng số người còn lại.</li><li>Ban đêm ai có việc thì chạm vào một người. Sáng ra app báo ai chết.</li><li>Ban ngày cả làng nói chuyện rồi bỏ phiếu. Ai nhiều phiếu nhất bị treo, bằng phiếu thì không treo ai.</li><li>Ai chết thì lộ vai và không nói nữa.</li></ul>
      <a href={href('/huong-dan')}>Xem đủ luật</a>
    </section>
  )
}

const RULES: [string, string][] = [
  ['Chia vai', 'App chia vai ngẫu nhiên, chỉ mình bạn thấy vai của mình. Sói biết nhau ngay từ đầu.'],
  ['Ban đêm', 'Sói cùng chọn một người để cắn. Nếu mỗi con chọn một kiểu thì người được chọn nhiều nhất bị cắn, bằng nhau thì bốc thăm. Cùng lúc đó Tiên tri soi một người và Bảo vệ che cho một người. Sau cùng Phù thủy thấy ai bị cắn rồi quyết định dùng thuốc.'],
  ['Trời sáng', 'App báo ai đã chết và vai của người đó. Người chết thấy hết mọi vai nhưng không được nói nữa.'],
  ['Bàn bạc', 'Ai cũng nói được, kể cả nói dối. Khi quá nửa làng bấm sẵn sàng thì chuyển sang bỏ phiếu, hết giờ cũng vậy.'],
  ['Bỏ phiếu', 'Mỗi người một phiếu, ai cũng thấy và đổi được đến khi đủ phiếu. Người nhiều phiếu nhất bị treo. Bằng phiếu, hoặc đa số chọn không treo, thì không ai chết.'],
  ['Kết thúc', 'Dân thắng khi con sói cuối cùng chết. Sói thắng khi số sói bằng số người còn lại.'],
  ['Rời ván', 'Ai bấm rời phòng giữa ván coi như chết và lộ vai. Hết giờ mà chưa chọn thì đêm đó coi như không làm gì.'],
]
const TIPS = ['Bật Voice để bàn bạc. App tự tắt micro cả làng khi đêm xuống và mở lại khi trời sáng.', 'Ngồi cạnh nhau thì giữ kín màn hình, vai của bạn nằm ngay trên đó.', 'Để ý ai đổi phiếu phút chót. Nhật ký ghi lại từng lượt bỏ phiếu.', 'Bảo vệ nên che Tiên tri sau khi Tiên tri lộ mặt.']
export function WolfGuide() {
  const { href } = useNav()
  return (
    <div className="page guide">
      <h1>Cách chơi Ma sói</h1>
      <p>Trong làng có sói giả làm dân. Dân phải tìm ra và treo hết sói, sói phải ăn bớt dân mà không bị lộ.</p>
      <section className="panel"><h2>Sáu vai</h2><ul className="kinds">{ALL.map((r) => <li key={r}><RoleSign role={r} size={52} /><div><strong>{ROLES[r].name}</strong><p>{ROLES[r].about}</p></div></li>)}</ul></section>
      <section className="panel"><h2>Luật chơi</h2><ol className="steps-list">{RULES.map(([t, d]) => <li key={t}><strong>{t}</strong><p>{d}</p></li>)}</ol></section>
      <section className="panel"><h2>Mỗi cỡ làng có ai</h2><ul className="book wo-sizes">{[5, 6, 7, 8, 10, 12].map((n) => <li key={n}><strong>{n} người</strong><span>{countText(villageOf(n, 0, 15))}</span></li>)}</ul><p className="quiet">Chủ phòng đổi được số sói và tắt bớt vai đặc biệt.</p></section>
      <section className="panel"><h2>Mẹo nhỏ</h2><ul className="tips">{TIPS.map((t) => <li key={t}>{t}</li>)}</ul></section>
      <a className="btn primary big" href={href('/ban-be')}>Mở làng cho bạn bè</a>
    </div>
  )
}
export function WolfProfile() {
  const { href } = useNav()
  const list = useStoreOf(wolfStore, (s) => s.races), [limit, setLimit] = useState(20), won = list.filter((r) => r.place === 1).length, wolf = list.filter((r) => r.horses === 1).length
  return (
    <div className="page profile">
      <h1>Hồ sơ Ma sói</h1>
      <section className="panel">
        <h2>Các ván đã chơi</h2>
        {!list.length ? <p>Chưa có ván nào. <a href={href('/ban-be')}>Mở làng cho bạn bè</a>.</p> : <>
          <ul className="wins"><li><span>Số ván</span><strong>{list.length}</strong></li><li><span>Thắng</span><strong>{won}</strong></li><li><span>Làm sói</span><strong>{wolf}</strong></li></ul>
          <ul className="book">{list.slice(0, limit).map((r) => <li key={r.id}><span>{ROLES[r.horses as Role]?.name}</span><small>{r.order[0]}, {new Date(r.at).toLocaleDateString('vi-VN')}</small><b>{r.place === 1 ? 'Thắng' : 'Thua'}</b></li>)}</ul>
        </>}
        {list.length > limit && <button className="btn" onClick={() => setLimit(limit + 20)}>Xem thêm</button>}
      </section>
      <SettingsPanel note="Các ván chỉ lưu trên trình duyệt này. Xóa dữ liệu trình duyệt là mất." />
    </div>
  )
}
