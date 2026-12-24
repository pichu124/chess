import { useState } from 'react'
import { friendsOf, tally } from '../lib/friends'
import { useEveryGame } from '../lib/store'

/** The record against each friend, over every game in the app. */
export function Friendships({ limit = 6 }: { limit?: number }) {
  const list = friendsOf(...useEveryGame())
  const [all, setAll] = useState(false)
  if (!list.length) return null
  return (
    <section className="panel">
      <h2>Bạn với bạn bè</h2>
      <ul className="pals">{list.slice(0, all ? undefined : limit).map((f) => {
        const n = f.won + f.lost + f.drawn, name = f.name || 'Bạn chưa đặt tên'
        return (
          <li key={f.key}>
            <strong title={name}>{name}</strong><span>{tally(f)}</span>
            <span className="share" aria-hidden="true">{([['won', f.won], ['drawn', f.drawn], ['lost', f.lost]] as const).map(([k, v]) => v > 0 && <i key={k} className={k} style={{ flexGrow: v / n }} />)}</span>
          </li>
        )
      })}</ul>
      {!all && list.length > limit && <button className="btn" onClick={() => setAll(true)}>Xem cả {list.length} người</button>}
      <p className="quiet">Tính chung mọi trò hai người trong app, theo các ván còn lưu trên máy này.</p>
    </section>
  )
}
