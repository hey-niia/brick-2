import { useEffect, useState } from 'react'
import type { Brick, Draft, Goal, Settings, State } from './types'
import { sampleState } from './sample'

const KEY = 'brick2.v1'

function load(): State {
  try {
    const raw = localStorage.getItem(KEY)
    if (raw) {
      const s = JSON.parse(raw) as State
      if (Array.isArray(s.goals) && Array.isArray(s.bricks)) return { ...s, settings: { ...{ birth: null, lifespan: 80 }, ...s.settings } }
    }
  } catch { /* private window or bad JSON: start over */ }
  return sampleState()
}

export const uid = () => Math.random().toString(36).slice(2, 10)

export function useStore() {
  const [state, setState] = useState<State>(load)

  useEffect(() => {
    try { localStorage.setItem(KEY, JSON.stringify(state)) } catch { /* full or blocked */ }
  }, [state])

  const actions = {
    lay(drafts: Draft[]): Brick[] {
      const made = drafts.map((d) => ({ ...d, id: uid(), createdAt: Date.now() }))
      setState((s) => ({ ...s, bricks: [...s.bricks, ...made] }))
      return made
    },
    remove(ids: string[]) {
      const gone = new Set(ids)
      setState((s) => ({ ...s, bricks: s.bricks.filter((b) => !gone.has(b.id)) }))
    },
    edit(id: string, patch: Partial<Brick>) {
      setState((s) => ({ ...s, bricks: s.bricks.map((b) => (b.id === id ? { ...b, ...patch } : b)) }))
    },
    saveGoal(goal: Goal) {
      setState((s) => {
        const has = s.goals.some((g) => g.id === goal.id)
        return { ...s, goals: has ? s.goals.map((g) => (g.id === goal.id ? goal : g)) : [...s.goals, goal].slice(0, 3) }
      })
    },
    dropGoal(id: string) {
      // the effort stays; it just stops counting toward a goal
      setState((s) => ({
        ...s,
        goals: s.goals.filter((g) => g.id !== id),
        bricks: s.bricks.map((b) => (b.goalId === id ? { ...b, goalId: null } : b)),
      }))
    },
    settings(patch: Partial<Settings>) {
      setState((s) => ({ ...s, settings: { ...s.settings, ...patch } }))
    },
    clearSample() {
      setState((s) => {
        const used = new Set(s.bricks.filter((b) => !b.sample).map((b) => b.goalId))
        return {
          ...s,
          bricks: s.bricks.filter((b) => !b.sample),
          goals: s.goals.filter((g) => !g.id.startsWith('g-') || used.has(g.id)),
        }
      })
    },
    replace(next: State) {
      setState(next)
    },
  }

  return [state, actions] as const
}
