/*
 * The checklist (your kanban board) as plain data, for talking to Brick from
 * outside the app: ChatGPT and your dot, through the MCP server in mcp.js.
 *
 * Everything here works on the same saved state the app keeps (goals, tasks,
 * bricks) and changes it the way the app would: ticking a step off lays a
 * brick, unticking takes it away again. No I/O here, so the Mac server and the
 * Cloudflare Worker share it.
 */

const DAY = 86_400_000

export const uid = () => Math.random().toString(36).slice(2, 10)

// --- time, in your own time zone ---------------------------------------------

/** The parts of a moment as a clock in `tz` shows them. */
function parts(ms, tz) {
  const f = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' })
  const p = Object.fromEntries(f.formatToParts(new Date(ms)).map((x) => [x.type, x.value]))
  return { y: +p.year, m: +p.month, d: +p.day, h: +p.hour, mi: +p.minute, s: +p.second }
}

/** ms for a wall-clock time in `tz` (handles summer time by checking twice). */
export function zoned(y, m, d, h, mi, tz) {
  const want = Date.UTC(y, m - 1, d, h, mi)
  let t = want
  for (let i = 0; i < 2; i++) {
    const p = parts(t, tz)
    t += want - Date.UTC(p.y, p.m - 1, p.d, p.h, p.mi, p.s)
  }
  return t
}

const pad = (n) => String(n).padStart(2, '0')

/** "2026-12-09" or "2026-12-09 14:30" when the moment has a time of day. */
export function show(ms, tz) {
  const p = parts(ms, tz)
  const day = `${p.y}-${pad(p.m)}-${pad(p.d)}`
  return p.h || p.mi ? `${day} ${pad(p.h)}:${pad(p.mi)}` : day
}

export function startOfDay(ms, tz) {
  const p = parts(ms, tz)
  return zoned(p.y, p.m, p.d, 0, 0, tz)
}

/** "2026-12-10", "2026-12-10 09:30" or "2026-12-10T09:30" → ms in `tz`. */
export function readWhen(text, tz) {
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{1,2}):(\d{2}))?/.exec(String(text ?? '').trim())
  if (!m) throw new Error(`"${text}" is not a date like 2026-12-10 or 2026-12-10 09:30`)
  return zoned(+m[1], +m[2], +m[3], m[4] ? +m[4] : 0, m[5] ? +m[5] : 0, tz)
}

// --- looks: the app's Light and Dark, so the board in the chat matches -------

// keep in step with GOAL_COLORS and the mono / night looks in src/palette.ts
const GOAL_COLORS = ['#E1462C', '#F4A72E', '#2F7D4F', '#6B8FC4', '#303A56', '#8B5CF6', '#E0699B']
const LOOKS = {
  mono: { goals: ['#F3E7DF', '#F2EDDC', '#E3EFE6', '#E4F0FF', '#FFEEFF', '#EDEDFF', '#FFE6F4'], text: ['#FF6251', '#FFAA00', '#77BB41', '#65A5FF', '#DA7EEF', '#B18CFE', '#ED719E'] },
  night: { goals: ['#3A2433', '#30281A', '#1F2E1F', '#1F2D45', '#2A2140', '#422406', '#03333F'], text: ['#DA7CE3', '#E5BE58', '#9BD38C', '#007EFF', '#A68FEA', '#D45145', '#00C8B1'] },
}

/** A goal's header fill and text in a look, with your own picks and shades for that look. */
function shade(goal, look, settings) {
  const base = String(goal.looks?.[look] ?? goal.color ?? '').toUpperCase()
  const i = GOAL_COLORS.indexOf(base)
  if (i < 0) return { fill: null, text: base || null }
  const own = settings?.tints?.[look]
  return { fill: own?.goals?.[i] || LOOKS[look].goals[i], text: own?.text?.[i] || LOOKS[look].text[i] }
}

// --- reading -----------------------------------------------------------------

const step = (t, tz) => ({
  id: t.id,
  title: t.title,
  ...(t.due ? { due: show(t.due, tz) } : {}),
  ...(t.done ? { done: show(t.done, tz) } : {}),
})

/** A column's open steps: today's first, then by date, then undated in your order (as the app shows them). */
function sorted(open, today) {
  const group = (t) => (!t.due ? 2 : t.due >= today && t.due < today + DAY ? 0 : 1)
  return open
    .map((t, i) => ({ t, i }))
    .sort((a, b) => group(a.t) - group(b.t) || (group(a.t) === 1 ? a.t.due - b.t.due : 0) || a.i - b.i)
    .map((x) => x.t)
}

/** The board as the app's checklist shows it: a column per goal, then loose steps. */
export function board(state, tz, now = Date.now()) {
  const today = startOfDay(now, tz)
  const tasks = (state.tasks ?? []).filter((t) => t.title?.trim())
  const shown = (t) => !t.done || (t.tickedAt ?? t.done) >= today
  const column = (goalId) => {
    const mine = tasks.filter((t) => t.goalId === goalId && shown(t))
    return {
      open: sorted(mine.filter((t) => !t.done), today).map((t) => step(t, tz)),
      doneToday: mine.filter((t) => t.done).map((t) => step(t, tz)),
    }
  }
  return {
    today: show(today, tz),
    timeZone: tz,
    goals: (state.goals ?? []).map((g) => ({
      id: g.id,
      title: g.title,
      color: g.looks?.paper ?? g.color,
      light: shade(g, 'mono', state.settings),
      dark: shade(g, 'night', state.settings),
      ...(g.deadline ? { deadline: show(g.deadline, tz) } : {}),
      ...column(g.id),
    })),
    loose: column(''),
    calendar: calendar(state, tz, today),
  }
}

/** For the calendar in the chat: bricks of the last four weeks, and every planned step. */
function calendar(state, tz, today) {
  const from = today - 28 * DAY
  const bricks = (state.bricks ?? [])
    .filter((b) => !b.sample && b.start >= from)
    .map((b) => ({ id: b.id, goalId: b.goalId || '', title: b.bit || b.text, at: show(b.start, tz), minutes: b.minutes }))
  const planned = (state.tasks ?? [])
    .filter((t) => t.due && !t.done && t.title?.trim())
    .map((t) => ({ id: t.id, goalId: t.goalId || '', title: t.title, at: show(t.due, tz) }))
  return { bricks, planned }
}

/** Bricks laid between two days (inclusive), oldest first. */
export function bricksBetween(state, from, to, tz) {
  const goals = new Map((state.goals ?? []).map((g) => [g.id, g.title]))
  return (state.bricks ?? [])
    .filter((b) => !b.sample && b.start >= from && b.start < to)
    .sort((a, b) => a.start - b.start)
    .map((b) => ({ id: b.id, what: b.bit || b.text, goal: goals.get(b.goalId) ?? null, when: show(b.start, tz), minutes: b.minutes }))
}

// --- changing ----------------------------------------------------------------

/** A goal by id, or by its title (exact, then partial, ignoring case). '' / "loose" / "none" mean no goal. */
export function findGoal(state, which) {
  const q = String(which ?? '').trim().toLowerCase()
  if (!q || q === 'loose' || q === 'none') return null
  const goals = state.goals ?? []
  const g = goals.find((x) => x.id === which) ?? goals.find((x) => x.title.trim().toLowerCase() === q) ?? goals.find((x) => x.title.toLowerCase().includes(q))
  if (!g) throw new Error(`No goal "${which}". Goals: ${goals.map((x) => x.title).join(', ') || 'none yet'}`)
  return g
}

export function findStep(state, which) {
  const tasks = state.tasks ?? []
  const q = String(which ?? '').trim().toLowerCase()
  const t = tasks.find((x) => x.id === which) ?? tasks.find((x) => x.title.trim().toLowerCase() === q)
  if (!t) throw new Error(`No step "${which}". Call show_board for the steps and their ids.`)
  return t
}

/** Where a new loose step sits on the checklist, under the columns, so it doesn't land on another one. */
function freeSpot(state) {
  const n = (state.tasks ?? []).filter((t) => !t.goalId && t.pos).length
  return { x: 40 + (n % 4) * 240, y: 620 + Math.floor(n / 4) * 70 }
}

export function addStep(state, { title, goal, due }, tz) {
  const text = String(title ?? '').trim()
  if (!text) throw new Error('A step needs a title')
  const g = findGoal(state, goal)
  const t = { id: uid(), goalId: g?.id ?? '', title: text, createdAt: Date.now() }
  if (due) t.due = readWhen(due, tz)
  if (!g) t.pos = freeSpot(state)
  return { state: { ...state, tasks: [...(state.tasks ?? []), t] }, step: t }
}

/** Tick a step off: it becomes a brick on the calendar, now (or at `at`). */
export function completeStep(state, which, at, tz) {
  const t = findStep(state, which)
  if (t.done) return { state, step: t, already: true }
  const when = at ? readWhen(at, tz) : Date.now()
  const brick = { id: uid(), goalId: t.goalId || null, text: t.title, bit: t.title, weight: 2, start: when, minutes: 30, createdAt: Date.now() }
  const done = { ...t, done: when, tickedAt: Date.now(), brickId: brick.id }
  return {
    state: { ...state, tasks: state.tasks.map((x) => (x.id === t.id ? done : x)), bricks: [...(state.bricks ?? []), brick] },
    step: done,
  }
}

/** Untick a step: its brick goes and it's open again. */
export function reopenStep(state, which) {
  const t = findStep(state, which)
  if (!t.done) return { state, step: t, already: true }
  const { done, tickedAt, brickId, ...open } = t
  return {
    state: { ...state, tasks: state.tasks.map((x) => (x.id === t.id ? open : x)), bricks: (state.bricks ?? []).filter((b) => b.id !== brickId) },
    step: open,
  }
}

/** Delete a step, as the app's ✕ does: a brick it already laid stays on the calendar. */
export function deleteStep(state, which) {
  const t = findStep(state, which)
  return { state: { ...state, tasks: state.tasks.filter((x) => x.id !== t.id) }, step: t }
}

/** Rename, (re)plan or move a step to another goal. due: a date, or "" / null to clear it. */
export function editStep(state, which, { title, due, goal }, tz) {
  const t = findStep(state, which)
  const next = { ...t }
  if (title != null && String(title).trim()) next.title = String(title).trim()
  if (due !== undefined) {
    if (due === null || due === '') delete next.due
    else next.due = readWhen(due, tz)
  }
  let bricks = state.bricks ?? []
  if (goal !== undefined) {
    const g = findGoal(state, goal)
    next.goalId = g?.id ?? ''
    if (g) delete next.pos
    else if (!t.pos || t.goalId) next.pos = freeSpot(state)
    if (t.brickId) bricks = bricks.map((b) => (b.id === t.brickId ? { ...b, goalId: g?.id ?? null } : b))
  }
  if (t.brickId && next.title !== t.title) bricks = bricks.map((b) => (b.id === t.brickId ? { ...b, text: next.title, bit: next.title } : b))
  return { state: { ...state, tasks: state.tasks.map((x) => (x.id === t.id ? next : x)), bricks }, step: next }
}
