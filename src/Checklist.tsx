import { useState } from 'react'
import type { Goal, Task } from './types'
import { readableInk } from './palette'
import { localStamp, parseStamp } from './time'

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
  const done = tasks.filter((t) => t.done).sort((a, b) => (b.done ?? 0) - (a.done ?? 0))
  const add = () => {
    const t = draft.trim()
    if (t) onAdd(goal.id, t)
    setDraft('')
  }
  return (
    <section className="cl-col" style={{ ['--c' as string]: goal.color }}>
      <header className="cl-head" style={{ background: goal.color, color: readableInk(goal.color) }}>
        <b>{goal.title || 'Untitled goal'}</b>
        <span>{done.length} of {tasks.length} done</span>
      </header>
      <ul className="cl-list">
        {open.map((t) => (
          <li key={t.id} className="cl-item">
            <button className="cl-box" onClick={() => onToggle(t.id)} aria-label={`Done: ${t.title}`} />
            <input className="cl-title" value={t.title} onChange={(e) => onEdit(t.id, e.target.value)} />
            <button className="cl-x" onClick={() => onDrop(t.id)} aria-label={`Remove ${t.title}`}>✕</button>
          </li>
        ))}
        <li className="cl-item cl-new">
          <span className="cl-plus">+</span>
          <input
            className="cl-title"
            value={draft}
            placeholder="Add a step"
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && add()}
            onBlur={add}
          />
        </li>
        {done.map((t) => (
          <li key={t.id} className="cl-item cl-done">
            <button className="cl-box on" onClick={() => onToggle(t.id)} aria-label={`Not done: ${t.title}`}>✓</button>
            <span className="cl-title">{t.title}</span>
            <input
              type="datetime-local"
              className="cl-when"
              value={localStamp(t.done!)}
              max={localStamp(Date.now())}
              onChange={(e) => e.target.value && onRetime(t.id, parseStamp(e.target.value))}
              aria-label={`When you did ${t.title}`}
            />
          </li>
        ))}
      </ul>
    </section>
  )
}
