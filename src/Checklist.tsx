import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { Goal, Task } from './types'
import { readableInk } from './palette'
import { startOfDay } from './time'
import { DatePicker, dayName } from './DatePicker'

type Props = {
  goals: Goal[]
  tasks: Task[]
  bottomPad: number
  onAdd(goalId: string, title: string): void
  onToggle(id: string): void
  onEdit(id: string, title: string): void
  onDrop(id: string): void
  onRetime(id: string, at: number): void
  onMove(id: string, goalId: string, index: number): void
  onRename(goalId: string, title: string): void
  /** a goal to bring into view and mark briefly, e.g. after tapping its name on the calendar */
  focus?: string | null
  onFocused?(): void
}

/*
 * The steps you plan toward each goal. Tick one off and it is laid on the
 * calendar as a brick, at the moment you ticked it. Untick it and the brick goes.
 */
type Over = { goalId: string; index: number } | null

export function Checklist({ goals, tasks, bottomPad, onAdd, onToggle, onEdit, onDrop, onRetime, onMove, onRename, focus, onFocused }: Props) {
  const [lit, setLit] = useState<string | null>(null)
  useEffect(() => {
    if (!focus) return
    setLit(focus)
    document.querySelector(`[data-goal="${focus}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' })
    setTimeout(() => setLit(null), 1400) // outlives the focus prop, which is cleared right away
    onFocused?.()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focus])
  // drag and drop: the step being carried, and where it would land
  const [dragging, setDragging] = useState<string | null>(null)
  const [over, setOver] = useState<Over>(null)
  const dnd = {
    dragging, over, setOver,
    start: (id: string) => setDragging(id),
    end: () => { setDragging(null); setOver(null) },
    drop: () => { if (dragging && over) onMove(dragging, over.goalId, over.index); setDragging(null); setOver(null) },
  }
  return (
    <div className="checklist" style={{ paddingBottom: bottomPad }}>
      <div className="checklist-cols">
        {goals.map((g) => (
          <Column key={g.id} goal={g} tasks={tasks.filter((t) => t.goalId === g.id)} onAdd={onAdd} onToggle={onToggle} onEdit={onEdit} onDrop={onDrop} onRetime={onRetime} onRename={onRename} dnd={dnd} lit={lit === g.id} />
        ))}
      </div>
    </div>
  )
}

type Dnd = { dragging: string | null; over: Over; setOver(o: Over): void; start(id: string): void; end(): void; drop(): void }

function Column({ goal, tasks, onAdd, onToggle, onEdit, onDrop, onRetime, onRename, dnd, lit }: { goal: Goal; tasks: Task[]; dnd: Dnd; lit: boolean } & Omit<Props, 'goals' | 'tasks' | 'bottomPad' | 'onMove' | 'focus' | 'onFocused'>) {
  const [naming, setNaming] = useState<string | null>(null)
  const rename = () => { const t = naming?.trim(); if (t && t !== goal.title) onRename(goal.id, t); setNaming(null) }
  const [armed, setArmed] = useState<string | null>(null)
  const list = useRef<HTMLUListElement>(null)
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
  // where in this column's open steps the pointer is: before the first row whose middle is below it
  const indexAt = (y: number) => {
    const rows = [...(list.current?.querySelectorAll<HTMLElement>('[data-open]') ?? [])].filter((el) => el.dataset.open !== dnd.dragging)
    const i = rows.findIndex((el) => { const r = el.getBoundingClientRect(); return y < r.top + r.height / 2 })
    return i < 0 ? rows.length : i
  }
  const here = dnd.over?.goalId === goal.id ? dnd.over.index : -1
  // keep the carried step in place (browsers drop the drag if its element vanishes); count positions without it
  const shown = open
  const slot = (i: number) => shown.slice(0, i).filter((t) => t.id !== dnd.dragging).length
  return (
    <section
      className={`cl-col ${here >= 0 ? 'drop-target' : ''} ${lit ? 'lit' : ''}`}
      data-goal={goal.id}
      style={{ ['--c' as string]: goal.color }}
      onDragOver={(e) => { if (!dnd.dragging) return; e.preventDefault(); e.dataTransfer.dropEffect = 'move'; const i = indexAt(e.clientY); if (here !== i) dnd.setOver({ goalId: goal.id, index: i }) }}
      onDrop={(e) => { e.preventDefault(); dnd.drop() }}
    >
      <header className="cl-head" style={{ ['--fill' as string]: goal.color, color: readableInk(goal.color) }}>
        {naming === null ? (
          <button className="cl-name" onClick={() => setNaming(goal.title)} title="Rename">
            <b>{goal.title || 'Untitled goal'}</b>
            <svg className="cl-pencil" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M12 20h9" /><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" /></svg>
          </button>
        ) : (
          <input
            className="cl-name-input"
            value={naming}
            autoFocus
            onFocus={(e) => e.currentTarget.select()}
            onChange={(e) => setNaming(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') rename(); if (e.key === 'Escape') setNaming(null) }}
            onBlur={rename}
            aria-label="Goal name"
          />
        )}
      </header>
      <ul className="cl-list" ref={list}>
        {shown.map((t, i) => (
          <li
            key={t.id}
            data-open={t.id}
            className={`cl-item ${dnd.dragging === t.id ? 'carried' : ''} ${dnd.dragging !== t.id && here === slot(i) ? 'drop-before' : ''}`}
            draggable={armed === t.id}
            onDragStart={(e) => { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', t.title); dnd.start(t.id) }}
            onDragEnd={() => { setArmed(null); dnd.end() }}
          >
            <span className="cl-grip" title="Drag to reorder or move" onPointerDown={() => setArmed(t.id)} onPointerUp={() => setArmed(null)} aria-hidden>
              <svg width="9" height="14" viewBox="0 0 9 14" fill="currentColor"><circle cx="2.2" cy="2.5" r="1.3" /><circle cx="6.8" cy="2.5" r="1.3" /><circle cx="2.2" cy="7" r="1.3" /><circle cx="6.8" cy="7" r="1.3" /><circle cx="2.2" cy="11.5" r="1.3" /><circle cx="6.8" cy="11.5" r="1.3" /></svg>
            </span>
            <button className="cl-box" onClick={() => onToggle(t.id)} aria-label={`Done: ${t.title}`} />
            <Grow className="cl-title" value={t.title} onChange={(v) => onEdit(t.id, v)} onEnter={(el) => el.blur()} />
            {t.due && <span className={`cl-due ${t.due < startOfDay(Date.now()) ? 'late' : ''}`}>{dayName(startOfDay(t.due))}</span>}
            <button className="cl-x" onClick={() => onDrop(t.id)} aria-label={`Remove ${t.title}`}>✕</button>
          </li>
        ))}
        <li className={`cl-item cl-new ${here >= 0 && here >= slot(shown.length) ? 'drop-before' : ''}`}>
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


/** When a step was done: a day menu (Today, Yesterday, Nov 21, 26…) and a time menu. */
export function When({ at, onChange, label, future = false }: { at: number; onChange(at: number): void; label: string; future?: boolean }) {
  const day = startOfDay(at)
  const mins = Math.round((at - day) / 60_000)
  const times = new Set<number>()
  for (let m = 0; m < 24 * 60; m += 15) times.add(m)
  times.add(mins)
  const move = (d: number, m: number) => {
    const t = new Date(d).setHours(Math.floor(m / 60), m % 60, 0, 0)
    onChange(future ? t : Math.min(Date.now(), t))
  }
  return (
    <span className="cl-when">
      <DatePicker day={day} onPick={(d) => move(d, mins)} max={future ? undefined : startOfDay(Date.now())} label={`Day: ${label}`} />
      <select value={mins} onChange={(e) => move(day, +e.target.value)} aria-label={`Time: ${label}`}>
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
