import { useEffect, useRef, useState } from 'react'
import type { Brick, Chapter, ChapterDraft, Draft, Goal, Settings, State, Task } from './types'
import { CHAPTER_COLORS } from './palette'
import { sampleState } from './sample'

const KEY = 'brick2.v1'

function normal(s: State): State | null {
  if (!s || !Array.isArray(s.goals) || !Array.isArray(s.bricks)) return null
  return { ...s, chapters: Array.isArray(s.chapters) ? s.chapters : [], tasks: Array.isArray(s.tasks) ? s.tasks : [], settings: { ...{ birth: null, lifespan: 80 }, ...s.settings } }
}

function load(): State {
  try {
    const raw = localStorage.getItem(KEY)
    if (raw) return normal(JSON.parse(raw) as State) ?? sampleState()
  } catch { /* private window or bad JSON: start over */ }
  return sampleState()
}

/*
 * Saving. The browser keeps a copy (localStorage) so the app opens instantly,
 * but the real home of your data is a file on your Mac, written by the local
 * server (/api/state). On open, the file wins; after that every change is
 * written back a moment later. With no server (a static deploy) it stays
 * browser-only.
 */
export type SaveStatus = 'local' | 'saving' | 'saved' | 'error'

export const uid = () => Math.random().toString(36).slice(2, 10)

export function useStore() {
  const [state, setState] = useState<State>(load)
  const [save, setSave] = useState<SaveStatus>('local')
  const disk = useRef<'unknown' | 'yes' | 'no'>('unknown')
  const latest = useRef(state)
  latest.current = state

  // on open: take what's on disk, or seed the file with what this browser has
  useEffect(() => {
    let live = true
    fetch('/api/state')
      .then(async (r) => {
        if (!live) return
        if (r.ok) {
          const s = normal(await r.json())
          disk.current = 'yes'
          if (s) setState(s)
          setSave('saved')
        } else if (r.status === 404) {
          disk.current = 'yes'
          // nothing on disk yet: keep what this browser has, unless it's only the made-up sample
          const s = latest.current
          if (s.goals.some((g) => !g.id.startsWith('g-')) || s.bricks.some((b) => !b.sample) || s.chapters.length) await put(s)
        } else disk.current = 'no'
      })
      .catch(() => { disk.current = 'no' })
    // closing the window: send the last word
    const flush = () => {
      if (disk.current === 'yes') navigator.sendBeacon('/api/state', new Blob([JSON.stringify(latest.current)], { type: 'text/plain' }))
    }
    window.addEventListener('pagehide', flush)
    return () => { live = false; window.removeEventListener('pagehide', flush) }
  }, [])

  async function put(s: State) {
    setSave('saving')
    try {
      const r = await fetch('/api/state', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(s) })
      if (!r.ok) throw new Error(String(r.status))
      setSave('saved')
    } catch {
      setSave('error')
    }
  }

  useEffect(() => {
    try { localStorage.setItem(KEY, JSON.stringify(state)) } catch { /* full or blocked */ }
    if (disk.current !== 'yes') return
    const t = setTimeout(() => put(state), 400)
    return () => clearTimeout(t)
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
    addChapters(drafts: ChapterDraft[]): Chapter[] {
      const made = drafts.map((d, i) => ({ ...d, id: uid(), color: CHAPTER_COLORS[(state.chapters.length + i) % CHAPTER_COLORS.length] }))
      setState((s) => ({ ...s, chapters: [...s.chapters, ...made] }))
      return made
    },
    saveChapter(c: Chapter) {
      setState((s) => ({ ...s, chapters: s.chapters.map((x) => (x.id === c.id ? c : x)) }))
    },
    dropChapter(id: string) {
      setState((s) => ({ ...s, chapters: s.chapters.filter((c) => c.id !== id) }))
    },
    replace(next: State) {
      setState({ ...next, chapters: Array.isArray(next.chapters) ? next.chapters : [], tasks: Array.isArray(next.tasks) ? next.tasks : [] })
    },
    addTask(goalId: string, title: string) {
      const t: Task = { id: uid(), goalId, title, createdAt: Date.now() }
      setState((s) => ({ ...s, tasks: [...s.tasks, t] }))
    },
    editTask(id: string, title: string) {
      setState((s) => ({ ...s, tasks: s.tasks.map((t) => (t.id === id ? { ...t, title } : t)) }))
    },
    /** Move a done step, and its brick, to another moment. */
    retimeTask(id: string, at: number) {
      setState((s) => {
        const t = s.tasks.find((x) => x.id === id)
        return {
          ...s,
          tasks: s.tasks.map((x) => (x.id === id ? { ...x, done: at } : x)),
          bricks: s.bricks.map((b) => (t && b.id === t.brickId ? { ...b, start: at } : b)),
        }
      })
    },
    dropTask(id: string) {
      setState((s) => ({ ...s, tasks: s.tasks.filter((t) => t.id !== id) }))
    },
    /** Tick a step off: it becomes a brick, now. Untick it: the brick goes. Returns the brick laid, if any. */
    toggleTask(id: string): Brick | null {
      const t = state.tasks.find((x) => x.id === id)
      if (!t) return null
      if (t.done) {
        setState((s) => ({
          ...s,
          tasks: s.tasks.map((x) => (x.id === id ? { ...x, done: undefined, tickedAt: undefined, brickId: undefined } : x)),
          bricks: s.bricks.filter((b) => b.id !== t.brickId),
        }))
        return null
      }
      const now = Date.now()
      const brick: Brick = { id: uid(), goalId: t.goalId, text: t.title, bit: t.title, weight: 2, start: now, minutes: 30, createdAt: now }
      setState((s) => ({
        ...s,
        tasks: s.tasks.map((x) => (x.id === id ? { ...x, done: now, tickedAt: now, brickId: brick.id } : x)),
        bricks: [...s.bricks, brick],
      }))
      return brick
    },
  }

  return [state, actions, save] as const
}
