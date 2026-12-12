import { useEffect, useRef, useState } from 'react'

// Every store update recomputes the whole project (checks, circuits, canvas), about 1 s per key on a
// phone, so the text lives here while typing and reaches the store after a pause or on blur.
export function NoteField({ value, onCommit, label = 'Bilješka' }: { value: string; onCommit: (v: string) => void; label?: string }) {
  const [text, setText] = useState(value)
  const timer = useRef<number>()
  const latest = useRef({ text, value, onCommit })
  latest.current = { text, value, onCommit }
  const flush = () => { window.clearTimeout(timer.current); const l = latest.current; if (l.text !== l.value) l.onCommit(l.text) }
  useEffect(() => { if (document.activeElement?.getAttribute('data-note') !== '1') setText(value) }, [value])
  useEffect(() => flush, [])
  return (
    <label>{label} <textarea data-note="1" rows={2} value={text} onBlur={flush}
      onChange={(e) => { setText(e.target.value); window.clearTimeout(timer.current); timer.current = window.setTimeout(flush, 400) }} /></label>
  )
}
