import { useEffect, useRef, useState } from 'react'
import { DAY, startOfDay } from './time'

const WEEKDAYS = ['M', 'T', 'W', 'T', 'F', 'S', 'S']

export function dayName(day: number, today = startOfDay(Date.now())): string {
  const diff = Math.round((today - day) / DAY)
  if (diff === 0) return 'Today'
  if (diff === 1) return 'Yesterday'
  if (diff === -1) return 'Tomorrow'
  let name = NAMES.get(day)
  if (!name) {
    const d = new Date(day)
    name = `${SHORT.format(d)}, ${String(d.getFullYear()).slice(2)}`
    NAMES.set(day, name)
  }
  return name
}
// formatting dates is slow, and the same few days come up on every render
const SHORT = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' })
const NAMES = new Map<number, string>()

/**
 * A day, shown as Today / Yesterday / Nov 19, 26. Click it for a small month
 * calendar, like Google Calendar's. Days after `max` can't be picked.
 */
export function DatePicker({ day, onPick, max, min, label, empty, onClear, prefix }: {
  day: number | null
  onPick(day: number): void
  max?: number
  min?: number
  label?: string
  /** shown when there's no day yet */
  empty?: string
  onClear?(): void
  /** a word before the date, e.g. "due" */
  prefix?: string
}) {
  const [open, setOpen] = useState(false)
  const [month, setMonth] = useState(() => { const d = new Date(day ?? Date.now()); return new Date(d.getFullYear(), d.getMonth(), 1).getTime() })
  const box = useRef<HTMLSpanElement>(null)
  const today = startOfDay(Date.now())

  useEffect(() => {
    if (!open) return
    const d = new Date(day ?? Date.now())
    setMonth(new Date(d.getFullYear(), d.getMonth(), 1).getTime())
    const away = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false) }
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); setOpen(false) } }
    document.addEventListener('pointerdown', away, true)
    document.addEventListener('keydown', esc, true)
    return () => { document.removeEventListener('pointerdown', away, true); document.removeEventListener('keydown', esc, true) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  const m = new Date(month)
  const lead = (m.getDay() + 6) % 7 // Monday first
  const inMonth = new Date(m.getFullYear(), m.getMonth() + 1, 0).getDate()
  const cells: (number | null)[] = Array.from({ length: lead }, () => null)
  for (let i = 1; i <= inMonth; i++) cells.push(new Date(m.getFullYear(), m.getMonth(), i).getTime())
  const shift = (n: number) => setMonth(new Date(m.getFullYear(), m.getMonth() + n, 1).getTime())

  return (
    <span className="dp" ref={box}>
      <button type="button" className={`dp-value ${day === null ? 'dp-empty' : ''}`} onClick={(e) => { e.stopPropagation(); setOpen(!open) }} aria-label={label ?? 'Pick a day'} aria-expanded={open}>
        {day === null ? empty ?? 'Pick a day' : `${prefix ? `${prefix} ` : ''}${dayName(day, today)}`}
      </button>
      {open && (
        <span className="dp-pop" role="dialog" aria-label="Choose a day" onClick={(e) => e.stopPropagation()} onPointerDown={(e) => e.stopPropagation()}>
          <span className="dp-head">
            <b>{m.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}</b>
            <button type="button" onClick={() => shift(-1)} aria-label="Previous month">‹</button>
            <button type="button" onClick={() => shift(1)} aria-label="Next month">›</button>
          </span>
          <span className="dp-grid">
            {WEEKDAYS.map((w, i) => <i key={`w${i}`} className="dp-wd">{w}</i>)}
            {cells.map((c, i) =>
              c === null ? <i key={i} /> : (
                <button
                  type="button"
                  key={i}
                  className={`dp-day ${c === day ? 'on' : ''} ${c === today ? 'today' : ''}`}
                  disabled={(max !== undefined && c > max) || (min !== undefined && c < min)}
                  onClick={() => { onPick(c); setOpen(false) }}
                >
                  {new Date(c).getDate()}
                </button>
              ),
            )}
          </span>
          {onClear && day !== null && (
            <button type="button" className="dp-clear" onClick={() => { onClear(); setOpen(false) }}>Clear</button>
          )}
        </span>
      )}
    </span>
  )
}
