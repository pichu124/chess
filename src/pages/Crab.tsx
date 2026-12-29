import { useState } from 'react'
import { Dish, Print } from '../components/CrabArt'
import { type Field, Fields, type Values } from '../components/Host'
import { PICS, PIC_NAMES, signed } from '../lib/crab'
import { opened } from '../lib/host'
import { onlineReady } from '../lib/online'
import { botCrab, createCrab, joinCrab, startCrab } from '../lib/onlineCrab'
import { CRAB_PATH } from '../lib/route'
import { useNav } from '../lib/sport'
import { crabStore, store as settings, useSettings, useStoreOf } from '../lib/store'
import { FriendsPage, NameField, message } from './Online'
import { SettingsPanel } from './Profile'

export const ROOM: Field[] = [
  { key: 'bank', label: 'Ai cầm cái', options: [{ value: 1, label: 'Luân phiên' }, { value: 2, label: 'Chủ phòng' }, { value: 0, label: 'App' }] },
  { key: 'most', label: 'Đặt nhiều nhất mỗi ván', options: [10, 20, 50, 100].map((value) => ({ value, label: `${value} điểm` })) },
  { key: 'turn', label: 'Thời gian đặt', options: [15, 20, 30, 45].map((value) => ({ value, label: `${value} giây` })) },
]
export function CrabHome() {
  const { href } = useNav()
  const last = useStoreOf(crabStore, (s) => s.tables)[0], open = useSettings((s) => s.room), here = open.startsWith(`${CRAB_PATH}/`)
  return (
    <div className="page horse-home crab-home">
      <div className="cr-poster" aria-hidden="true">{PICS.map((p) => <span key={p}><Print p={p} /></span>)}</div>
      <h1>Bầu Cua Tôm Cá</h1>
      <p>Đặt điểm vào sáu hình, chờ mở bát xem ba viên xúc xắc ra con gì. Trò ngày Tết cho 1 đến 8 người, thiếu người thì thêm máy. Chỉ tính điểm cho vui, không dùng tiền.</p>
      <div className="row"><a className="btn primary big" href={here ? `#${open}` : href('/dau-may')}>{here ? 'Quay lại bàn đang chơi' : 'Chơi với máy'}</a><a className="btn big" href={href('/ban-be')}>Mở phòng cho bạn bè</a></div>
      <a className="btn" href={href('/huong-dan')}>Chưa biết chơi? Xem hướng dẫn</a>
      {last && <p className="quiet">Lần gần nhất: {last.hands} ván, {signed(last.net)} điểm.</p>}
    </div>
  )
}

function Opener({ solo }: { solo: boolean }) {
  const { go } = useNav()
  const [set, setSet] = useState<Values>({ bank: 1, most: 20, turn: 20 }), [bots, setBots] = useState<Values>({ bots: 3 })
  const [busy, setBusy] = useState(false), [error, setError] = useState('')
  const create = async () => {
    setBusy(true); setError('')
    try {
      const id = await opened(createCrab(+set.turn!, +set.most!, +set.bank!))
      if (solo) {
        await joinCrab(id, settings.get().name.trim(), 0)
        for (let i = 1; i <= +bots.bots!; i++) await botCrab(id, Math.round(i * 8 / (+bots.bots! + 1)), true)
        await startCrab(id)
      }
      go(`/phong/${id}`)
    } catch (e) { setError(message(e)); setBusy(false) }
  }
  return <>
    {solo && <Fields of={[{ key: 'bots', label: 'Số máy', options: [1, 2, 3, 5, 7].map((value) => ({ value, label: `${value} máy` })) }]} value={bots} onChange={setBots} />}
    <Fields of={ROOM} value={set} onChange={setSet} />
    {solo && <NameField />}
    {error && <p className="notice bad" role="alert">{error}</p>}
    <button className="btn primary big" disabled={busy} onClick={() => void create()}>{busy ? 'Đang chuẩn bị…' : solo ? 'Xóc bát' : 'Mở phòng'}</button>
  </>
}
export const CrabFriends = () => (
  <FriendsPage>
    <h1>Mở phòng Bầu Cua</h1>
    <p>Cho tối đa 8 người, không cần tài khoản. Máy chủ chỉ gieo xúc xắc lúc mở bát nên không ai biết trước được. Bạn là chủ phòng: bạn duyệt ai vào chơi, thêm máy và chỉnh cài đặt.</p>
    <Opener solo={false} />
  </FriendsPage>
)
export const CrabSolo = () => (onlineReady ? (
  <div className="page narrow setup">
    <h1>Chơi với máy</h1>
    <p>Xúc xắc do máy chủ gieo nên cần có mạng. Đang chơi mà muốn rủ bạn bè, gửi link phòng là được.</p>
    <Opener solo />
  </div>
) : <CrabFriends />)

export const HowTo = () => {
  const { href } = useNav()
  return (
    <section className="howto"><h2>Nhớ nhanh</h2>
      <ul><li>Chọn mức điểm rồi chạm vào hình muốn đặt. Đặt được nhiều hình.</li><li>Hình bạn đặt ra mấy viên thì được bấy nhiêu lần điểm. Không ra thì mất cho nhà cái.</li><li>Bấm “Đặt xong” để khỏi chờ hết giờ. Bấm rồi thì không đổi được nữa.</li></ul>
      <a href={href('/huong-dan')}>Xem đủ luật</a>
    </section>
  )
}

const RULES: [string, string][] = [
  ['Xóc bát', 'Ba viên xúc xắc nằm trên đĩa, úp bát lên rồi xóc. Mỗi viên có đủ sáu hình.'],
  ['Đặt điểm', 'Chọn mức 1, 2, 5 hay 10 rồi chạm vào hình. Đặt mấy hình cũng được, miễn tổng không quá mức của phòng. Đặt nhầm thì bấm “Hoàn tác”.'],
  ['Mở bát', 'Mọi người đặt xong thì người cầm cái mở bát. Hết giờ thì bát tự mở.'],
  ['Tính điểm', 'Hình bạn đặt ra một viên thì được 1 lần điểm, hai viên được 2 lần, ba viên được 3 lần. Hình không ra thì mất số điểm đã đặt.'],
  ['Nhà cái', 'Người cầm cái không đặt. Mọi người thua bao nhiêu thì nhà cái được bấy nhiêu, thắng bao nhiêu thì nhà cái mất bấy nhiêu. Chủ phòng chọn cái luân phiên, chủ phòng cầm cái hay để app cầm.'],
  ['Vắng mặt', 'Ba ván liền không đặt gì cũng không bấm thì app coi như bạn vắng và không chờ nữa. Bấm “Chơi tiếp” để quay lại.'],
]
const TIPS = ['Nhà cái luôn có lợi hơn: đặt 100 điểm thì về lâu dài mất khoảng 8 điểm. Muốn công bằng thì để cái luân phiên.', 'Xúc xắc không nhớ ván trước. Một hình lâu chưa ra không có nghĩa là sắp ra.', 'Đặt nhiều hình thì điểm lên xuống ít hơn, đặt một hình thì hồi hộp hơn.']
export function CrabGuide() {
  const { href } = useNav()
  return (
    <div className="page guide">
      <h1>Cách chơi Bầu Cua</h1>
      <p>Đoán xem ba viên xúc xắc dưới bát ra hình gì. Điểm chỉ để so với bạn bè, không mua được và không đổi ra gì.</p>
      <section className="panel"><h2>Sáu hình</h2><ul className="cr-kinds">{PICS.map((p) => <li key={p}><Print p={p} /><strong>{PIC_NAMES[p]}</strong></li>)}</ul></section>
      <section className="panel"><h2>Ví dụ</h2><div className="cr-example"><Dish dice={[4, 5, 4]} state="open" round={3} bare /><ul className="book"><li><span>Đặt 5 vào cua</span><small>ra hai viên</small><b>+10</b></li><li><span>Đặt 5 vào tôm</span><small>ra một viên</small><b>+5</b></li><li><span>Đặt 5 vào gà</span><small>không ra</small><b>−5</b></li></ul></div></section>
      <section className="panel"><h2>Luật chơi</h2><ol className="steps-list">{RULES.map(([t, d]) => <li key={t}><strong>{t}</strong><p>{d}</p></li>)}</ol></section>
      <section className="panel"><h2>Nên biết</h2><ul className="tips">{TIPS.map((t) => <li key={t}>{t}</li>)}</ul></section>
      <a className="btn primary big" href={href('/dau-may')}>Chơi thử một ván</a>
    </div>
  )
}

export function CrabProfile() {
  const { href } = useNav()
  const list = useStoreOf(crabStore, (s) => s.tables), [limit, setLimit] = useState(20), sum = (of: (t: (typeof list)[number]) => number) => list.reduce((n, t) => n + of(t), 0)
  return (
    <div className="page profile">
      <h1>Hồ sơ Bầu Cua</h1>
      <section className="panel">
        <h2>Các buổi đã chơi</h2>
        {!list.length ? <p>Chưa có buổi nào. <a href={href('/dau-may')}>Chơi một ván</a>.</p> : <>
          <ul className="wins"><li><span>Buổi</span><strong>{list.length}</strong><small>{sum((t) => t.hands)} ván</small></li><li><span>Với bạn bè</span><strong>{signed(sum((t) => (t.bots ? 0 : t.net)))}</strong><small>điểm</small></li><li><span>Với máy</span><strong>{signed(sum((t) => (t.bots ? t.net : 0)))}</strong><small>điểm</small></li></ul>
          <ul className="book">{list.slice(0, limit).map((t) => <li key={t.id}><span>{t.bots ? 'Với máy' : t.names.join(', ')}</span><small>{t.hands} ván, {new Date(t.at).toLocaleDateString('vi-VN')}</small><b>{signed(t.net)}</b></li>)}</ul>
        </>}
        {list.length > limit && <button className="btn" onClick={() => setLimit(limit + 20)}>Xem thêm</button>}
      </section>
      <SettingsPanel note="Điểm chỉ lưu trên trình duyệt này. Xóa dữ liệu trình duyệt là mất." />
    </div>
  )
}
