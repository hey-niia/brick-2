import { useEffect, useLayoutEffect, useRef } from 'react'
import type { Goal, Task } from './types'
import { DatePicker } from './DatePicker'
import { startOfDay } from './time'

/** A planned step, opened from the calendar: rename it, move its day, tick it off or remove it. */
export function PlanCard({ task, goal, x, y, onEdit, onDue, onDone, onRemove, onClose }: {
  task: Task
  goal?: Goal
  x: number
  y: number
  onEdit(title: string): void
  onDue(day: number | null): void
  onDone(): void
  onRemove(): void
  onClose(): void
}) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const away = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) onClose() }
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    const t = setTimeout(() => document.addEventListener('pointerdown', away), 0)
    document.addEventListener('keydown', esc)
    return () => { clearTimeout(t); document.removeEventListener('pointerdown', away); document.removeEventListener('keydown', esc) }
  }, [onClose])
  // the title wraps onto as many lines as it needs
  const title = useRef<HTMLTextAreaElement>(null)
  useLayoutEffect(() => {
    const t = title.current
    if (!t) return
    t.style.height = 'auto'
    t.style.height = `${t.scrollHeight}px`
  }, [task.title])
  const W = 300
  const left = Math.max(12, Math.min(window.innerWidth - W - 12, x - W / 2))
  const top = Math.max(60, Math.min(window.innerHeight - 240, y + 8))
  return (
    <div ref={ref} className="card create plan" style={{ left, top, width: W }}>
      <button className="create-x" onClick={onClose} aria-label="Close">✕</button>
      <textarea ref={title} rows={1} className="create-title wraps" value={task.title} onChange={(e) => onEdit(e.target.value.replace(/\n/g, ' '))} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); onClose() } }} />
      <div className="card-row">
        <label>Planned for</label>
        <DatePicker day={task.due ? startOfDay(task.due) : null} onPick={(d) => onDue(d)} onClear={() => onDue(null)} empty="+ date" label="Planned day" />
      </div>
      {goal && <p className="muted small plan-goal">A step toward <b>{goal.title}</b></p>}
      <div className="card-foot">
        <button className="link danger" onClick={onRemove}>Remove step</button>
        <button className="pill solid" onClick={onDone}>Mark done</button>
      </div>
    </div>
  )
}
