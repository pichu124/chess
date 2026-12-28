import { useEffect, useRef, useState } from 'react'
import { ACE, FIRST_WHITE, FOUL, MOST, PAY, PLAIN, type Pay, SWEEP, WHITES, grown, isPay, samePay } from '../lib/binh'
import { Choice } from './bits'

/** The numbers of a Pay with their names, by the row they belong to. */
export const PAY_ROWS: [string, [number, string][]][] = [
  ['Có lá A', [[ACE, 'Mỗi lá A']]],
  ['Chi đầu thắng bằng', [[0, 'Tứ quý'], [1, 'Thùng phá sảnh']]],
  ['Chi giữa thắng bằng', [[2, 'Cù lũ'], [3, 'Tứ quý'], [4, 'Thùng phá sảnh']]],
  ['Chi cuối thắng bằng', [[5, 'Sám']]],
  ['Tới trắng', Object.values(WHITES).map((w, i) => [FIRST_WHITE + i, w.name])],
]
const TIMES = ['', 'Không nhân', 'Gấp đôi', 'Gấp ba']
/** "gấp đôi", or nothing when it counts once. */
export const times = (n: number) => (n > 1 ? TIMES[n]!.toLowerCase() : '')
export const payName = (p: Pay) => (samePay(p, PAY) ? 'Luật mặc định' : samePay(p, PLAIN) ? 'Chỉ đếm chi' : 'Luật riêng')

// The points used last are offered next time.
const KEY = 'o-co:binh:pay'
export function lastPay(): Pay { try { const p = grown(JSON.parse(localStorage.getItem(KEY) ?? 'null'), PAY[ACE]); return isPay(p) ? p : PAY } catch { return PAY } }
const keep = (p: Pay) => { try { localStorage.setItem(KEY, JSON.stringify(p)) } catch { /* only a convenience */ } }

export function PayList({ pay }: { pay: Pay }) {
  return (
    <ul className="pay-list">
      <li><span>Mỗi chi thường</span><b>1</b></li>
      {PAY_ROWS.flatMap(([head, l]) => l.map(([i, name]) => <li key={i}><span>{i < FIRST_WHITE ? `${head.replace(' thắng bằng', '')}: ${name.toLowerCase()}` : name}</span><b>{pay[i] || 'Không tính'}</b></li>))}
      <li><span>Ăn cả 3 chi</span><b>{TIMES[pay[SWEEP]!]}</b></li><li><span>Binh lủng</span><b>{TIMES[pay[FOUL]!]}</b></li>
    </ul>
  )
}

/** What wins how much at this table. `onSave` is left out for people who only watch. With `live` every change counts at once, so that nothing is lost when a table is opened right away. */
export function PayBox({ pay, note, live, onSave }: { pay: Pay; note?: string; live?: boolean; onSave?: (p: Pay) => Promise<unknown> | void }) {
  const [draft, setDraft] = useState<number[] | null>(null)
  const [busy, setBusy] = useState(false)
  const opener = useRef<HTMLButtonElement>(null), head = useRef<HTMLHeadingElement>(null), opened = useRef(false)
  useEffect(() => { if (draft && !opened.current) head.current?.focus(); if (!draft && opened.current) opener.current?.focus({ preventScroll: true }); opened.current = !!draft }, [!!draft])
  if (!draft) return (
    <section className="pay-box">
      <h2>Luật tính điểm</h2>
      <p role="status">{payName(pay)}{note && <>. {note}</>}</p>
      <details><summary>Xem số điểm từng loại</summary><PayList pay={pay} /></details>
      {onSave && <button ref={opener} type="button" className="btn" onClick={() => setDraft([...(grown(pay) as Pay)])}>Chỉnh sửa luật</button>}
    </section>
  )
  const put = (p: number[]) => { setDraft(p); if (live && isPay(p)) { void onSave!(p); keep(p) } }
  const set = (i: number, n: number) => put(draft.map((x, k) => (k === i ? n : x)))
  const save = async () => { setBusy(true); try { await onSave!(draft); keep(draft); setDraft(null) } catch { /* the page says what went wrong, and the numbers stay */ } finally { setBusy(false) } }
  return (
    <section className="pay-box">
      <h2 ref={head} tabIndex={-1}>Chỉnh luật tính điểm</h2>
      <p>Mỗi chi thường ăn 1 điểm. Bên dưới là số điểm ăn được của từng người khi có lá A hoặc thắng bằng bài đặc biệt.</p>
      <div className="row"><button type="button" className="btn" aria-pressed={samePay(draft, PAY)} onClick={() => put([...PAY])}>Luật mặc định</button><button type="button" className="btn" aria-pressed={samePay(draft, PLAIN)} onClick={() => put([...PLAIN])}>Chỉ đếm chi</button></div>
      {PAY_ROWS.map(([title, l]) => (
        <fieldset key={title}><legend>{title}</legend>{l.map(([i, name]) => {
          const n = draft[i]!, least = i === ACE ? 0 : 1, called = i < FIRST_WHITE ? `${title.replace(' thắng bằng', '')} ${name.toLowerCase()}` : name
          return (
            <div key={i} className="pay-row"><span>{name}</span>
              <button type="button" aria-label={`Bớt điểm ${called}`} disabled={n <= least} onClick={() => set(i, n - 1)}>−</button>
              <input inputMode="numeric" aria-label={`Điểm ${called}`} value={n || (least ? '' : 0)} aria-invalid={n < least} onFocus={(e) => e.target.select()} onChange={(e) => set(i, Math.min(MOST, Number(e.target.value.replace(/\D/g, '').slice(0, 2))))} />
              <button type="button" aria-label={`Thêm điểm ${called}`} disabled={n >= MOST} onClick={() => set(i, n + 1)}>+</button>
            </div>
          )
        })}{l[0]![0] === ACE && <p className="quiet">Có lá A là được cộng của từng người, dù thắng hay thua chi. Hai người cùng có thì trừ cho nhau. Để 0 nếu không chơi luật này.</p>}</fieldset>
      ))}
      <Choice label="Ăn cả 3 chi (sập làng)" value={draft[SWEEP]!} onChange={(n) => set(SWEEP, n)} options={[1, 2, 3].map((value) => ({ value, label: TIMES[value]! }))} />
      <Choice label="Binh lủng, thua cả 3 chi" value={draft[FOUL]!} onChange={(n) => set(FOUL, n)} options={[1, 2, 3].map((value) => ({ value, label: TIMES[value]! }))} />
      {!isPay(draft) && <p className="notice bad" role="alert">Mỗi ô cần một số từ 1 đến {MOST}.</p>}
      {live ? <button type="button" className="btn" disabled={!isPay(draft)} onClick={() => setDraft(null)}>Chỉnh xong</button> : <div className="row"><button type="button" className="btn primary" disabled={busy || !isPay(draft)} onClick={() => void save()}>{busy ? 'Đang lưu…' : 'Lưu luật'}</button><button type="button" className="btn" onClick={() => setDraft(null)}>Thôi</button></div>}
    </section>
  )
}
