import { useEffect, useRef, useState } from 'react'
import type { Goal } from './types'
import { When } from './Checklist'
import { startOfDay } from './time'
import { BADGE, badgeOf, readableInk } from './palette'

/*
 * Adding something by clicking a day on the calendar, like Google Calendar.
 *   a past day      → it's done: a brick at that time
 *   a future day    → it's a plan: a step in the checklist, for that day
 *   today           → you say: done (a brick) or still to do (a step)
 */
export function CreateCard({ at, lane, goals, x, y, onBrick, onStep, onClose }: {
  at: number
  lane: string
  goals: Goal[]
  x: number
  y: number
  onBrick(title: string, goalId: string | null, at: number): void
  onStep(title: string, goalId: string, due: number): void
  onClose(): void
}) {
  const [title, setTitle] = useState('')
  const [when, setWhen] = useState(at)
  const [goal, setGoal] = useState(lane === 'other' ? '' : lane)
  const today = startOfDay(Date.now())
  const day = startOfDay(when)
  const past = day < today
  const future = day > today
  const [done, setDone] = useState(false)
  const asBrick = past || (!future && done)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const away = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) onClose() }
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    const t = setTimeout(() => document.addEventListener('pointerdown', away), 0)
    document.addEventListener('keydown', esc)
    return () => { clearTimeout(t); document.removeEventListener('pointerdown', away); document.removeEventListener('keydown', esc) }
  }, [onClose])

  // a step needs a goal to live under
  const stepGoal = goal || goals[0]?.id || ''
  const save = () => {
    const t = title.trim()
    if (!t) return
    if (asBrick) onBrick(t, goal || null, Math.min(when, Date.now()))
    else if (stepGoal) onStep(t, stepGoal, when)
    onClose()
  }

  const W = 320
  const left = Math.max(12, Math.min(window.innerWidth - W - 12, x - W / 2))
  const top = Math.max(60, Math.min(window.innerHeight - 280, y + 10))

  return (
    <div ref={ref} className="card create" style={{ left, top, width: W }}>
      <button className="create-x" onClick={onClose} aria-label="Close">✕</button>
      <input
        className="create-title"
        autoFocus
        value={title}
        placeholder={asBrick ? 'What did you do?' : 'What do you plan to do?'}
        onChange={(e) => setTitle(e.target.value)}
        onKeyDown={(e) => e.key === 'Enter' && save()}
      />
      <div className="card-row">
        <label>When</label>
        <When at={when} onChange={setWhen} label={title || 'new'} future />
      </div>
      <div className="create-goals" role="radiogroup" aria-label="Goal">
        {goals.map((g) => {
          const on = (asBrick ? goal : stepGoal) === g.id
          return (
            <button
              key={g.id}
              role="radio"
              aria-checked={on}
              className={`create-goal ${on ? 'on' : ''}`}
              style={{ ['--fill' as string]: g.color, color: BADGE ? badgeOf(g.color).text : readableInk(g.color), ...(BADGE ? { ['--edge' as string]: badgeOf(g.color).line } : {}) }}
              onClick={() => setGoal(g.id)}
            >
              {g.title}
            </button>
          )
        })}
        {asBrick && (
          <button role="radio" aria-checked={goal === ''} className={`create-goal other ${goal === '' ? 'on' : ''}`} onClick={() => setGoal('')}>
            Everything else
          </button>
        )}
      </div>
      {!past && !future && (
        <label className="create-done">
          <input type="checkbox" checked={done} onChange={(e) => setDone(e.target.checked)} />
          Done already
        </label>
      )}
      <div className="card-foot">
        <span className="muted small">{asBrick ? 'Adds a brick to the calendar' : 'Adds a step to the checklist'}</span>
        <button className="pill solid" onClick={save} disabled={!title.trim()}>Save</button>
      </div>
    </div>
  )
}
