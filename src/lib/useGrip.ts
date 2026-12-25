import { useEffect, useState } from 'react'

/** Whether the die is being held down. It is let go wherever the finger comes off, after the click that may follow. */
export function useGrip(): [boolean, () => void] {
  const [held, setHeld] = useState(false)
  useEffect(() => {
    if (!held) return
    const drop = () => { setTimeout(() => setHeld(false), 0) }
    for (const e of ['pointerup', 'pointercancel', 'blur']) addEventListener(e, drop)
    return () => { for (const e of ['pointerup', 'pointercancel', 'blur']) removeEventListener(e, drop) }
  }, [held])
  return [held, () => setHeld(true)]
}
