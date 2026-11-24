import { useLayoutEffect, useRef, useState } from 'react'
import type { Goal, Task } from './types'
import { readableInk } from './palette'
import { DAY, startOfDay } from './time'

type Props = {
  goals: Goal[]
  tasks: Task[]
  bottomPad: number
  onAdd(goalId: string, title: string): void
  onToggle(id: string): void
  onEdit(id: string, title: string): void
  onDrop(id: string): void
  onRetime(id: string, at: number): void
}

/*
 * The steps you plan toward each goal. Tick one off and it is laid on the
 * calendar as a brick, at the moment you ticked it. Untick it and the brick goes.
 */
export function Checklist({ goals, tasks, bottomPad, onAdd, onToggle, onEdit, onDrop, onRetime }: Props) {
  return (
    <div className="checklist" style={{ paddingBottom: bottomPad }}>
      <div className="checklist-cols">
        {goals.map((g) => (
          <Column key={g.id} goal={g} tasks={tasks.filter((t) => t.goalId === g.id)} onAdd={onAdd} onToggle={onToggle} onEdit={onEdit} onDrop={onDrop} onRetime={onRetime} />
        ))}
      </div>
    </div>
  )
}

function Column({ goal, tasks, onAdd, onToggle, onEdit, onDrop, onRetime }: { goal: Goal; tasks: Task[] } & Omit<Props, 'goals' | 'tasks' | 'bottomPad'>) {
  const [draft, setDraft] = useState('')
  const open = tasks.filter((t) => !t.done)
  // what you finished today stays to be enjoyed; tomorrow only what's left to do remains
  const today = startOfDay(Date.now())
  const done = tasks.filter((t) => t.done && (t.tickedAt ?? t.done) >= today).sort((a, b) => (b.done ?? 0) - (a.done ?? 0))
  const add = () => {
    const t = draft.trim()
    if (t) onAdd(goal.id, t)
    setDraft('')
  }
  return (
    <section className="cl-col" style={{ ['--c' as string]: goal.color }}>
      <header className="cl-head" style={{ ['--fill' as string]: goal.color, color: readableInk(goal.color) }}>
        <b>{goal.title || 'Untitled goal'}</b>
      </header>
      <ul className="cl-list">
        {open.map((t) => (
          <li key={t.id} className="cl-item">
            <button className="cl-box" onClick={() => onToggle(t.id)} aria-label={`Done: ${t.title}`} />
            <Grow className="cl-title" value={t.title} onChange={(v) => onEdit(t.id, v)} onEnter={(el) => el.blur()} />
            <button className="cl-x" onClick={() => onDrop(t.id)} aria-label={`Remove ${t.title}`}>✕</button>
          </li>
        ))}
        <li className="cl-item cl-new">
          <span className="cl-plus">+</span>
          <Grow className="cl-title" value={draft} placeholder="Add a step" onChange={setDraft} onEnter={add} onBlur={add} />
        </li>
        {done.map((t) => (
          <li key={t.id} className="cl-item cl-done">
            <button className="cl-box on" onClick={() => onToggle(t.id)} aria-label={`Not done: ${t.title}`}>✓</button>
            <span className="cl-title">{t.title}</span>
            <When at={t.done!} onChange={(at) => onRetime(t.id, at)} label={t.title} />
          </li>
        ))}
      </ul>
    </section>
  )
}

const pad = (n: number) => String(n).padStart(2, '0')

function dayName(day: number, today: number): string {
  if (day === today) return 'Today'
  if (day === today - DAY || Math.round((today - day) / DAY) === 1) return 'Yesterday'
  const d = new Date(day)
  return `${d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}, ${String(d.getFullYear()).slice(2)}`
}

/** When a step was done: a day menu (Today, Yesterday, Nov 21, 26…) and a time menu. */
export function When({ at, onChange, label }: { at: number; onChange(at: number): void; label: string }) {
  const today = startOfDay(Date.now())
  const day = startOfDay(at)
  const mins = Math.round((at - day) / 60_000)
  const days: number[] = []
  for (let i = 0; i < 30; i++) days.push(startOfDay(today - i * DAY + 12 * 3_600_000))
  if (!days.includes(day)) days.push(day)
  const times = new Set<number>()
  for (let m = 0; m < 24 * 60; m += 15) times.add(m)
  times.add(mins)
  const move = (d: number, m: number) => onChange(Math.min(Date.now(), new Date(d).setHours(Math.floor(m / 60), m % 60, 0, 0)))
  return (
    <span className="cl-when">
      <select value={day} onChange={(e) => move(+e.target.value, mins)} aria-label={`Day you did ${label}`}>
        {days.map((d) => <option key={d} value={d}>{dayName(d, today)}</option>)}
      </select>
      <select value={mins} onChange={(e) => move(day, +e.target.value)} aria-label={`Time you did ${label}`}>
        {[...times].sort((a, b) => a - b).map((m) => <option key={m} value={m}>{pad(Math.floor(m / 60))}:{pad(m % 60)}</option>)}
      </select>
    </span>
  )
}

/** A text box that wraps onto as many lines as it needs. Enter doesn't add a line; it hands over to onEnter. */
function Grow({ value, onChange, onEnter, onBlur, placeholder, className }: {
  value: string; onChange(v: string): void; onEnter?(el: HTMLTextAreaElement): void; onBlur?(): void; placeholder?: string; className?: string
}) {
  const ref = useRef<HTMLTextAreaElement>(null)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    el.style.height = '0px'
    el.style.height = `${el.scrollHeight}px`
  })
  return (
    <textarea
      ref={ref}
      rows={1}
      className={className}
      value={value}
      placeholder={placeholder}
      onChange={(e) => onChange(e.target.value.replace(/\n/g, ' '))}
      onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); onEnter?.(e.currentTarget) } }}
      onBlur={onBlur}
    />
  )
}
