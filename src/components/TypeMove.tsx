import { type FormEvent, useEffect, useState } from 'react'
import { type Typable, readMove } from '../lib/typed'

/** The way to play without a mouse or a finger: a field that shows when the keyboard reaches it. */
export function TypeMove({ pos, mine, example, onMove }: { pos: Typable; mine: boolean; example: string; onMove: (move: string) => void }) {
  const [text, setText] = useState(''), [wrong, setWrong] = useState('')
  useEffect(() => { if (mine) setWrong('') }, [mine])
  const send = (e: FormEvent) => {
    e.preventDefault()
    if (!text.trim()) return
    if (!mine) return setWrong('Bây giờ chưa phải lúc bạn đi.')
    const move = readMove(pos, text)
    if (!move) return setWrong(`Không có nước đi “${text.trim()}” lúc này.`)
    if (move === 'many') return setWrong('Có nhiều nước như vậy, hãy ghi rõ hơn.')
    setText(''); setWrong(''); onMove(move)
  }
  return (
    <form className="type-move" onSubmit={send}>
      <label>Gõ nước đi rồi bấm Enter <input value={text} placeholder={example} maxLength={12} autoComplete="off" autoCapitalize="off" spellCheck={false} onChange={(e) => { setText(e.target.value); setWrong('') }} /></label>
      <p role="alert">{wrong}</p>
    </form>
  )
}
