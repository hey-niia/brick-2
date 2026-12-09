import { useEffect, useRef, useState } from 'react'
import type { Brick, Chapter, ChapterDraft, Draft, Goal, Settings, State, Task } from './types'
import { CHAPTER_COLORS, PICKABLE } from './palette'
import { sampleState } from './sample'
import { DEMO, demoState } from './demo'
import { startOfDay } from './time'

const KEY = DEMO ? 'brick-demo.v1' : 'brick2.v1'

/** In the Classic look two colours are retired: goals wearing one there get a free colour, in that look only. */
function retire(goals: Goal[]): Goal[] {
  const inClassic = (g: Goal) => (g.looks?.paper ?? g.color).toUpperCase()
  const used = new Set(goals.map(inClassic).filter((c) => PICKABLE.includes(c)))
  return goals.map((g) => {
    if (PICKABLE.includes(inClassic(g))) return g
    const color = PICKABLE.find((c) => !used.has(c)) ?? PICKABLE[0]
    used.add(color)
    return { ...g, looks: { ...g.looks, paper: color } }
  })
}

function normal(s: State): State | null {
  if (!s || !Array.isArray(s.goals) || !Array.isArray(s.bricks)) return null
  // the striped grey option is gone: goals that wore it go back to their colour
  const unhatch = (g: Goal) => g.looks && Object.values(g.looks).includes('HATCH')
    ? { ...g, looks: Object.fromEntries(Object.entries(g.looks).filter(([, c]) => c !== 'HATCH')) }
    : g
  s = { ...s, goals: retire(s.goals.map(unhatch)) }
  return { ...s, chapters: Array.isArray(s.chapters) ? s.chapters : [], tasks: Array.isArray(s.tasks) ? s.tasks : [], settings: { ...{ birth: null, lifespan: 80 }, ...s.settings } }
}

function load(): State {
  try {
    const raw = localStorage.getItem(KEY)
    if (raw) return normal(JSON.parse(raw) as State) ?? (DEMO ? demoState() : sampleState())
  } catch { /* private window or bad JSON: start over */ }
  return DEMO ? demoState() : sampleState()
}

/*
 * Saving. The browser keeps a copy (localStorage) so the app opens instantly,
 * but the real home of your data is a file on your Mac, written by the local
 * server (/api/state). On open, the file wins; after that every change is
 * written back a moment later. With no server (a static deploy) it stays
 * browser-only.
 */
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

/**
 * Three-way merge by id. base is what both sides last agreed on. An item changed
 * on one side wins; created on either side is kept; deleted on one side goes,
 * unless the other side changed it meanwhile.
 */
function mergeList<T extends { id: string }>(base: T[], mine: T[], theirs: T[]): T[] {
  const B = new Map(base.map((x) => [x.id, x]))
  const M = new Map(mine.map((x) => [x.id, x]))
  const Th = new Map(theirs.map((x) => [x.id, x]))
  const out: T[] = []
  for (const id of new Set([...M.keys(), ...Th.keys()])) {
    const b = B.get(id), m = M.get(id), t = Th.get(id)
    if (m && t) out.push(b && same(m, b) && !same(t, m) ? t : m)
    else if (m) { if (!b || !same(m, b)) out.push(m) }
    else if (t) { if (!b || !same(t, b)) out.push(t) }
  }
  // nothing new from the other side: keep the same list, so nothing downstream has to recount
  if (out.length === mine.length && out.every((x, n) => x === mine[n])) return mine
  return out
}

function merge3(base: State, mine: State, theirs: State): State {
  return {
    goals: mergeList(base.goals, mine.goals, theirs.goals),
    bricks: mergeList(base.bricks, mine.bricks, theirs.bricks),
    chapters: mergeList(base.chapters, mine.chapters, theirs.chapters),
    tasks: mergeList(base.tasks, mine.tasks, theirs.tasks),
    settings: same(mine.settings, base.settings) ? theirs.settings : mine.settings,
  }
}

export type SaveStatus = 'local' | 'saving' | 'saved' | 'error'

export const uid = () => Math.random().toString(36).slice(2, 10)

export function useStore() {
  const [state, setState] = useState<State>(load)
  const [save, setSave] = useState<SaveStatus>('local')
  const disk = useRef<'unknown' | 'yes' | 'no'>('unknown')
  const latest = useRef(state)
  latest.current = state
  // what the file held when this window last agreed with it, and its revision
  const synced = useRef<State | null>(null)
  const rev = useRef(0)
  const busy = useRef(false)

  /** Take the file's version, keeping whatever this window changed since it last synced. */
  function adopt(remote: { rev: number; state: State }) {
    const theirs = normal(remote.state)
    if (!theirs) return
    const merged = synced.current ? merge3(synced.current, latest.current, theirs) : theirs
    synced.current = theirs
    rev.current = remote.rev
    latest.current = merged
    setState(merged)
  }

  async function put(s: State): Promise<void> {
    if (DEMO || busy.current) return // the demo has no server: the browser copy is all there is
    busy.current = true
    setSave('saving')
    try {
      const r = await fetch('/api/state', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ base: rev.current, state: s }) })
      if (r.status === 409) {
        // another window saved first: merge with it, then save the result
        adopt(await r.json())
        busy.current = false
        return put(latest.current)
      }
      if (!r.ok) throw new Error(String(r.status))
      rev.current = (await r.json()).rev
      synced.current = s
      setSave('saved')
    } catch {
      setSave('error')
    }
    busy.current = false
    // changes made while that save was in flight
    if (synced.current && !same(latest.current, synced.current)) setTimeout(() => put(latest.current), 0)
  }

  async function pull() {
    if (DEMO) return
    try {
      const r = await fetch('/api/state')
      if (r.ok) {
        disk.current = 'yes'
        const remote = await r.json()
        if (remote.rev !== rev.current) adopt(remote)
        setSave('saved')
      } else if (r.status === 404) {
        disk.current = 'yes'
        // nothing on disk yet: keep what this browser has, unless it's only the made-up sample
        const s = latest.current
        if (s.goals.some((g) => !g.id.startsWith('g-')) || s.bricks.some((b) => !b.sample) || s.chapters.length) await put(s)
        else synced.current = s // the first real change will create the file
      } else disk.current = 'no'
    } catch {
      disk.current = 'no'
    }
  }

  // on open, and whenever this window comes back to the front: catch up with the file
  useEffect(() => {
    pull()
    const back = () => { if (document.visibilityState === 'visible') pull() }
    document.addEventListener('visibilitychange', back)
    window.addEventListener('focus', back)
    const flush = () => {
      if (disk.current === 'yes' && synced.current && JSON.stringify(latest.current) !== JSON.stringify(synced.current)) {
        navigator.sendBeacon('/api/state', new Blob([JSON.stringify({ base: rev.current, state: latest.current })], { type: 'text/plain' }))
      }
    }
    window.addEventListener('pagehide', flush)
    return () => {
      document.removeEventListener('visibilitychange', back)
      window.removeEventListener('focus', back)
      window.removeEventListener('pagehide', flush)
    }
  }, [])

  useEffect(() => {
    try { localStorage.setItem(KEY, JSON.stringify(state)) } catch { /* full or blocked */ }
    if (disk.current !== 'yes' || !synced.current) return
    if (JSON.stringify(state) === JSON.stringify(synced.current)) return
    const t = setTimeout(() => put(latest.current), 400)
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
    addTask(goalId: string, title: string, due?: number) {
      const t: Task = { id: uid(), goalId, title, createdAt: Date.now(), ...(due ? { due } : {}) }
      setState((s) => ({ ...s, tasks: [...s.tasks, t] }))
    },
    /** Split a step in two at the caret: it keeps the text before, a new step
     * right under it (same goal) gets the text after. Returns the new id. */
    splitTask(id: string, before: string, after: string): string {
      const nid = uid()
      setState((s) => {
        const i = s.tasks.findIndex((t) => t.id === id)
        if (i < 0) return s
        const t = s.tasks[i]
        const tasks = s.tasks.map((x) => (x.id === id ? { ...x, title: before } : x))
        tasks.splice(i + 1, 0, { id: nid, goalId: t.goalId, title: after, createdAt: Date.now() })
        return { ...s, tasks }
      })
      return nid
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
    /** Move a step into a goal's open list, before the open step at `index` (or to the end). A done step's brick follows it. */
    moveTask(id: string, goalId: string, index: number) {
      setState((s) => {
        const t = s.tasks.find((x) => x.id === id)
        if (!t) return s
        const rest = s.tasks.filter((x) => x.id !== id)
        const open = rest.filter((x) => x.goalId === goalId && !x.done)
        const moved = { ...t, goalId, pos: undefined }
        let at = rest.length
        if (index < open.length) at = rest.indexOf(open[index])
        else if (open.length) at = rest.indexOf(open[open.length - 1]) + 1
        rest.splice(at, 0, moved)
        return {
          ...s,
          tasks: rest,
          bricks: t.brickId && t.goalId !== goalId ? s.bricks.map((b) => (b.id === t.brickId ? { ...b, goalId: goalId || null } : b)) : s.bricks,
        }
      })
    },
    /** A loose step, jotted at a spot on the checklist. Returns its id. */
    addLoose(pos: { x: number; y: number }, title = ''): string {
      const t: Task = { id: uid(), goalId: '', title, createdAt: Date.now(), pos }
      setState((s) => ({ ...s, tasks: [...s.tasks, t] }))
      return t.id
    },
    /** Put a step loose at a spot (from a goal, or just moved around). */
    placeTask(id: string, pos: { x: number; y: number }) {
      setState((s) => {
        const t = s.tasks.find((x) => x.id === id)
        if (!t) return s
        return {
          ...s,
          tasks: s.tasks.map((x) => (x.id === id ? { ...x, goalId: '', pos } : x)),
          bricks: t.brickId && t.goalId ? s.bricks.map((b) => (b.id === t.brickId ? { ...b, goalId: null } : b)) : s.bricks,
        }
      })
    },
    /** When a step is planned for (a moment), or null to clear it. */
    setDue(id: string, due: number | null) {
      setState((s) => ({ ...s, tasks: s.tasks.map((t) => (t.id === id ? { ...t, due: due ?? undefined } : t)) }))
    },
    /** A goal's deadline (a day), or null to clear it. */
    setDeadline(goalId: string, day: number | null) {
      setState((s) => ({ ...s, goals: s.goals.map((g) => (g.id === goalId ? { ...g, deadline: day ?? undefined } : g)) }))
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
      // a step planned for an earlier day, or for a set time already past (a brick unticked,
      // then ticked again), lands back there; one planned for today with no time lands now
      const start = t.due && t.due <= now && (t.due < startOfDay(now) || t.due !== startOfDay(t.due)) ? t.due : now
      const brick: Brick = { id: uid(), goalId: t.goalId || null, text: t.title, bit: t.title, weight: 2, start, minutes: 30, createdAt: now }
      setState((s) => ({
        ...s,
        tasks: s.tasks.map((x) => (x.id === id ? { ...x, done: start, tickedAt: now, brickId: brick.id } : x)),
        bricks: [...s.bricks, brick],
      }))
      return brick
    },
    /** Not done after all: the brick goes back to being a planned step, at its moment.
     * A brick in "Everything else" becomes a loose step (on the checklist paper, and a ghost
     * in the calendar's Everything else lane). Returns the step's id. */
    unbrick(id: string): string | null {
      const b = state.bricks.find((x) => x.id === id)
      if (!b) return null
      const from = state.tasks.find((x) => x.brickId === id)
      // a goal since removed counts as Everything else
      const goalId = b.goalId && state.goals.some((g) => g.id === b.goalId) ? b.goalId : ''
      // a loose step needs a spot on the paper: stack them down the left edge
      const loose = state.tasks.filter((t) => !t.goalId && t.pos).length
      const pos = goalId ? undefined : (from?.pos ?? { x: 40, y: 120 + (loose % 10) * 40 })
      const tid = from?.id ?? uid()
      setState((s) => ({
        ...s,
        bricks: s.bricks.filter((x) => x.id !== id),
        tasks: from
          ? s.tasks.map((x) => (x.id === tid ? { ...x, goalId, pos, title: b.bit, done: undefined, tickedAt: undefined, brickId: undefined, due: b.start } : x))
          : [...s.tasks, { id: tid, goalId, title: b.bit, createdAt: Date.now(), due: b.start, ...(pos ? { pos } : {}) }],
      }))
      return tid
    },
  }

  return [state, actions, save] as const
}
