import { useEffect, useRef } from 'react'
import type { Brick, Goal } from './types'
import { whenLabel } from './time'

type Props = {
  brick: Brick
  goal?: Goal
  goals: Goal[]
  x: number
  y: number
  onEdit(patch: Partial<Brick>): void
  onRemove(): void
  onClose(): void
}

export function BrickCard({ brick, goal, goals, x, y, onEdit, onRemove, onClose }: Props) {
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const on = (e: PointerEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node) && !(e.target as HTMLElement).closest('canvas')) onClose()
    }
    window.addEventListener('pointerdown', on)
    return () => window.removeEventListener('pointerdown', on)
  }, [onClose])

  const W = 300
  const left = Math.max(12, Math.min(window.innerWidth - W - 12, x - W / 2))
  const top = Math.min(window.innerHeight - 320, y + 8)

  return (
    <div ref={ref} className="card" style={{ left, top, width: W }}>
      <div className="card-head">
        <span className="dot" style={{ background: goal?.color ?? '#B7B3A8' }} />
        <input className="card-bit" value={brick.bit} onChange={(e) => onEdit({ bit: e.target.value })} />
      </div>
      {brick.text && brick.text !== brick.bit && <p className="card-text">“{brick.text}”</p>}
      <p className="card-when">{whenLabel(brick.start)} · {brick.minutes} min</p>
      <div className="card-row">
        <label>Goal</label>
        <select value={brick.goalId ?? ''} onChange={(e) => onEdit({ goalId: e.target.value || null })}>
          {goals.map((g) => <option key={g.id} value={g.id}>{g.title}</option>)}
          <option value="">Everything else</option>
        </select>
      </div>
      <div className="card-row">
        <label>Weight</label>
        <div className="weights">
          {[1, 2, 3, 5, 8].map((w) => (
            <button key={w} className={brick.weight === w ? 'on' : ''} onClick={() => onEdit({ weight: w })}>{w}</button>
          ))}
        </div>
      </div>
      <div className="card-foot">
        <button className="link danger" onClick={onRemove}>Remove brick</button>
        <button className="link" onClick={onClose}>Done</button>
      </div>
    </div>
  )
}
