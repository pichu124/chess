import { useState } from 'react'
import { BET_SIZES, type BetSize, MOST_OF, betSizes, sizeName } from '../lib/poker'
import { store as settings, useSettings } from '../lib/store'

/** The four quick amounts at the poker table, each one's own choice. Kept on this device and used at every table. */
export function BetLevels({ onClose }: { onClose?: () => void }) {
  const saved = betSizes(useSettings((s) => s.bets))
  const [open, setOpen] = useState(!!onClose)
  // What is being typed: a field may be empty for a moment.
  const [typed, setTyped] = useState<Record<number, string>>({})
  const save = (i: number, b: BetSize) => settings.update(() => ({ bets: saved.map((x, k) => (k === i ? b : x)) }))
  const type = (i: number, text: string) => {
    const clean = text.replace(',', '.').replace(/[^\d.]/g, '').slice(0, 5), n = Math.round(Number(clean) * 10) / 10, { of } = saved[i]!
    setTyped({ ...typed, [i]: clean })
    if (n > 0 && n <= MOST_OF[of]) save(i, { n, of })
  }
  return (
    <section className="bet-levels">
      <h2>Mức bet nhanh</h2>
      {!open ? <><p>{saved.map(sizeName).join(', ')}</p><button type="button" className="btn" onClick={() => setOpen(true)}>Chỉnh 4 mức</button></> : <>
        <p className="quiet">Chọn theo % pot, hoặc theo số big blind (BB).</p>
        {saved.map((b, i) => {
          const text = typed[i] ?? String(b.n), n = Number(text), bad = !(n > 0 && n <= MOST_OF[b.of])
          return (
            <div key={i} className="bet-level" role="group" aria-label={`Mức ${i + 1}`}>
              <span>Mức {i + 1}</span>
              <input inputMode="decimal" aria-label={`Số của mức ${i + 1}`} aria-invalid={bad} value={text} onFocus={(e) => e.target.select()} onChange={(e) => type(i, e.target.value)} onBlur={() => setTyped(({ [i]: _, ...rest }) => rest)} />
              {([['pot', '% pot'], ['bb', 'BB']] as const).map(([of, label]) => <button key={of} type="button" aria-pressed={b.of === of} onClick={() => { if (b.of !== of) { setTyped(({ [i]: _, ...rest }) => rest); save(i, of === 'bb' ? { n: 3, of } : { n: 50, of }) } }}>{label}</button>)}
            </div>
          )
        })}
        <div className="row"><button type="button" className="btn" onClick={() => { setTyped({}); settings.update(() => ({ bets: [...BET_SIZES] })) }}>Về mặc định</button><button type="button" className="btn primary" onClick={() => (onClose ? onClose() : setOpen(false))}>Xong</button></div>
      </>}
    </section>
  )
}
