import { useState } from 'react'
import { GOAL_COLORS, themed } from './palette'
import type { Goal } from './types'
import { uid } from './store'

const IDEAS = ['Land a design job', 'German to B2', 'Run a half marathon']

/** First run: no goals yet. Name up to three right here, or look around with made-up data. */
export function Welcome({ onStart, onSample }: { onStart(goals: Goal[]): void; onSample(): void }) {
  const [names, setNames] = useState(['', '', ''])
  const ready = names.some((n) => n.trim())
  const start = () => {
    const goals = names
      .map((n) => n.trim())
      .filter(Boolean)
      .map((title, i) => ({ id: uid(), title, color: GOAL_COLORS[[0, 4, 2][i]], createdAt: Date.now() }))
    if (goals.length) onStart(goals)
  }
  return (
    <div className="welcome">
      <h2>What are you building toward?</h2>
      <p className="muted">Name up to three goals. Then just tell Brick what you did, and every bit of effort lands on your timeline as a brick.</p>
      <div className="welcome-goals">
        {names.map((n, i) => (
          <label key={i} className="welcome-goal" style={{ ['--c' as string]: themed(GOAL_COLORS[[0, 4, 2][i]]) }}>
            <span className="welcome-dot" />
            <input
              value={n}
              placeholder={IDEAS[i]}
              autoFocus={i === 0}
              onChange={(e) => setNames(names.map((x, j) => (j === i ? e.target.value : x)))}
              onKeyDown={(e) => e.key === 'Enter' && ready && start()}
            />
          </label>
        ))}
      </div>
      <div className="welcome-actions">
        <button className="pill solid" disabled={!ready} onClick={start}>Start laying bricks</button>
        <button className="link" onClick={onSample}>or look around with sample data</button>
      </div>
    </div>
  )
}
