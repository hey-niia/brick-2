import { useEffect, useMemo, useRef, useState } from 'react'
import type { Brick, Goal, Settings } from './types'
import { BG, INK, LINE_STRONG, MUTED, TODAY, alpha } from './palette'
import { DAY, birthTime } from './time'

/*
 * Your life in weeks: one column per year of age, running left to right
 * like the timeline, and 52 squares down each column, one per week.
 *
 * The strip timeline is good at "when", but squeezed to a whole life it
 * cannot answer the question this view is for — how much is behind you and
 * how much is left. Here every week you have lived is filled, the ones ahead
 * are empty, and a lived week where you laid bricks toward a goal wears that
 * goal's colour, deeper the more you did.
 */

const WEEKS = 52
const HEAD_TOP = 52 // the stats block starts under the title
const GUTTER = 30

type Props = {
  goals: Goal[]
  bricks: Brick[]
  settings: Settings
  bottomPad: number
  onOpen(t: number, zoom: 'week' | 'year'): void
  onBirth(birth: string): void
  onLifespan(years: number): void
}

type Cell = { start: number; end: number; row: number; col: number }
type Week = Record<string, number>

function yearStart(birth: number, row: number): number {
  const d = new Date(birth)
  d.setFullYear(d.getFullYear() + row)
  return d.getTime()
}

/** Which square a moment falls in: the row is your age, the column the week of that year. */
function cellOf(birth: number, t: number): { row: number; col: number } {
  const b = new Date(birth)
  const d = new Date(t)
  let row = d.getFullYear() - b.getFullYear()
  if (yearStart(birth, row) > t) row -= 1
  const col = Math.min(WEEKS - 1, Math.floor((t - yearStart(birth, row)) / (7 * DAY)))
  return { row, col }
}

function cellAt(birth: number, row: number, col: number): Cell {
  const s = yearStart(birth, row)
  const start = s + col * 7 * DAY
  const end = col === WEEKS - 1 ? yearStart(birth, row + 1) : start + 7 * DAY
  return { start, end, row, col }
}

const fmt = (n: number) => n.toLocaleString('en-US')

export function LifeGrid({ goals, bricks, settings, bottomPad, onOpen, onBirth, onLifespan }: Props) {
  const birth = birthTime(settings.birth)
  const years = settings.lifespan || 80
  const canvas = useRef<HTMLCanvasElement>(null)
  const [size, setSize] = useState({ w: window.innerWidth, h: window.innerHeight })
  const [focus, setFocus] = useState<string | null>(null)
  const [hover, setHover] = useState<{ row: number; col: number } | null>(null)
  const pinch = useRef(1)
  const head = useRef<HTMLDivElement>(null)
  const [headH, setHeadH] = useState(90)

  useEffect(() => {
    const el = head.current
    if (!el) return
    const ro = new ResizeObserver(() => setHeadH(el.getBoundingClientRect().height))
    ro.observe(el)
    return () => ro.disconnect()
  }, [birth])

  const box = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const el = box.current
    if (!el) return
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }))
    ro.observe(el)
    return () => ro.disconnect()
  }, [birth])

  const goalIds = useMemo(() => new Set(goals.map((g) => g.id)), [goals])

  // bricks per week square, per goal
  const weeks = useMemo(() => {
    const m = new Map<number, Week>()
    if (!birth) return m
    for (const b of bricks) {
      if (b.start < birth) continue
      const { row, col } = cellOf(birth, b.start)
      const k = row * WEEKS + col
      const key = b.goalId && goalIds.has(b.goalId) ? b.goalId : 'other'
      const w = m.get(k) ?? {}
      w[key] = (w[key] ?? 0) + b.weight
      m.set(k, w)
    }
    return m
  }, [bricks, birth, goalIds])

  const perGoal = useMemo(() => {
    const out: Record<string, { bricks: number; weeks: number }> = {}
    for (const w of weeks.values()) {
      for (const [k, v] of Object.entries(w)) {
        out[k] ??= { bricks: 0, weeks: 0 }
        out[k].bricks += v
        out[k].weeks += 1
      }
    }
    return out
  }, [weeks])

  const now = Date.now()
  const nowCell = birth ? cellOf(birth, now) : { row: 0, col: 0 }
  const nowIdx = nowCell.row * WEEKS + nowCell.col
  const total = years * WEEKS
  const lived = Math.min(total, nowIdx)
  const left = Math.max(0, total - lived - 1)

  // geometry: years run left to right like the timeline, weeks top to bottom.
  // If the screen is too narrow for readable squares, the grid scrolls sideways.
  const y0 = HEAD_TOP + headH + 34
  const availH = size.h - y0 - bottomPad - 8
  const decades = Math.ceil(years / 10) - 1
  const span = years + decades * 0.8
  const fitCs = Math.min(22, (size.w - 32 - GUTTER) / span, availH / WEEKS)
  const cs = Math.max(5, fitCs)
  const gap = Math.max(1, Math.round(cs * 0.2 * 2) / 2)
  const gridW = span * cs
  const contentW = Math.max(size.w, gridW + GUTTER + 32)
  const x0 = Math.round((contentW - gridW) / 2 + GUTTER / 2)
  const ageX = (row: number) => x0 + row * cs + Math.floor(row / 10) * cs * 0.8
  // week 1 at the bottom: each year is built upward, like a wall
  const weekY = (col: number) => y0 + (WEEKS - 1 - col) * cs

  useEffect(() => {
    const el = canvas.current
    if (!el || !birth) return
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    el.width = Math.round(contentW * dpr)
    el.height = Math.round(size.h * dpr)
    const ctx = el.getContext('2d')!
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.fillStyle = BG
    ctx.fillRect(0, 0, contentW, size.h)

    const max = Math.max(4, ...[...weeks.values()].map((w) => Math.max(...Object.entries(w).filter(([k]) => k !== 'other').map(([, v]) => v), 0)))
    const s = cs - gap
    const r = Math.min(2, s / 4)

    ctx.font = '500 11px Inter, system-ui, sans-serif'
    ctx.textBaseline = 'alphabetic'
    ctx.fillStyle = MUTED
    ctx.textAlign = 'right'
    ctx.fillText('wk 1', x0 - 6, weekY(0) + s)
    ctx.fillText('52', x0 - 6, weekY(WEEKS - 1) + s)
    ctx.textAlign = 'left'
    for (let row = 0; row < years; row++) {
      const x = ageX(row)
      if (row % 10 === 0 || (cs >= 14 && row % 5 === 0)) {
        ctx.fillStyle = row % 10 === 0 ? INK : MUTED
        ctx.fillText(row === 0 ? 'age 0' : String(row), x, y0 - 10)
      }
      for (let col = 0; col < WEEKS; col++) {
        const i = row * WEEKS + col
        const y = weekY(col)
        ctx.beginPath()
        ctx.roundRect(x, y, s, s, r)
        if (i === nowIdx) {
          ctx.fillStyle = TODAY
          ctx.fill()
          continue
        }
        if (i > nowIdx) {
          ctx.fillStyle = '#FFFFFF'
          ctx.fill()
          ctx.strokeStyle = LINE_STRONG
          ctx.lineWidth = 0.75
          ctx.stroke()
          continue
        }
        const w = weeks.get(i)
        let colour = '#D9D4C9' // a week lived
        if (w) {
          let best = ''
          let bestV = 0
          for (const [k, v] of Object.entries(w)) {
            if (k === 'other' || (focus && k !== focus)) continue
            if (v > bestV) { best = k; bestV = v }
          }
          if (focus === 'other' && w.other) { best = 'other'; bestV = w.other }
          const g = goals.find((x) => x.id === best)
          if (g || best === 'other') {
            const c = g?.color ?? '#9C978B'
            colour = alpha(c, 0.4 + 0.6 * Math.min(1, bestV / (max * 0.6)))
          }
        }
        ctx.fillStyle = BG
        ctx.fill()
        ctx.fillStyle = colour
        ctx.fill()
      }
    }

    if (hover) {
      ctx.strokeStyle = INK
      ctx.lineWidth = 1.5
      ctx.beginPath()
      ctx.roundRect(ageX(hover.row) - 1, weekY(hover.col) - 1, s + 2, s + 2, r + 1)
      ctx.stroke()
    }
  })

  function locate(e: { clientX: number; clientY: number }): { row: number; col: number } | null {
    if (!canvas.current || !birth) return null
    const b = canvas.current.getBoundingClientRect()
    const x = e.clientX - b.left
    const y = e.clientY - b.top
    const col = WEEKS - 1 - Math.floor((y - y0) / cs)
    if (col < 0 || col >= WEEKS) return null
    for (let row = 0; row < years; row++) {
      const ax = ageX(row)
      if (x >= ax && x < ax + cs) return { row, col }
    }
    return null
  }

  useEffect(() => {
    const el = canvas.current
    if (!el) return
    // pinching in on the grid drops you into the timeline at that point
    const onWheel = (e: WheelEvent) => {
      if (!(e.ctrlKey || e.metaKey) || !birth) return
      e.preventDefault()
      if (e.deltaY >= 0) { pinch.current = 1; return }
      pinch.current *= Math.exp(-e.deltaY * 0.01)
      if (pinch.current > 1.5) {
        pinch.current = 1
        const at = locate(e)
        onOpen(at ? cellAt(birth, at.row, at.col).start : Date.now(), 'year')
      }
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  })

  useScrollToNow(box, contentW > size.w ? ageX(nowCell.row) - size.w / 2 : 0)

  if (!birth) {
    return (
      <div className="life">
        <div className="life-ask">
          <h2>Your life in weeks</h2>
          <p className="muted small">Each row is a year of your life and each square is a week. To show how many are behind you and how many are left, Brick needs your birthday. It stays in this browser.</p>
          <div className="field-row">
            <label>
              Born
              <input type="date" onChange={(e) => e.target.value && onBirth(e.target.value)} />
            </label>
            <label>
              Years to show
              <input type="number" min={30} max={110} defaultValue={years} onChange={(e) => onLifespan(Math.max(30, Math.min(110, Number(e.target.value) || 80)))} />
            </label>
          </div>
        </div>
      </div>
    )
  }

  const hc = hover ? cellAt(birth, hover.row, hover.col) : null
  const hw = hover ? weeks.get(hover.row * WEEKS + hover.col) : undefined
  const pct = Math.round((lived / total) * 100)
  const tip = hover && hc ? (
        <div className="tip" style={{ left: ageX(hover.row) + cs / 2, top: weekY(hover.col) }}>
          <b>Age {hover.row} · week {hover.col + 1}</b>
          <span className="muted">
            {new Date(hc.start).toLocaleDateString('en-US', { day: 'numeric', month: 'short' })} – {new Date(hc.end - DAY).toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric' })}
          </span>
          {hw
            ? Object.entries(hw).map(([k, v]) => (
                <span key={k}>{goals.find((g) => g.id === k)?.title ?? 'Everything else'}: {v}</span>
              ))
            : <span className="muted">{hc.start > now ? 'ahead of you' : 'no bricks'}</span>}
        </div>
  ) : null

  const headW = Math.min(size.w - 32, Math.max(gridW + GUTTER, 340))
  const headLeft = contentW > size.w ? 16 : Math.max(16, Math.min(x0 - GUTTER, size.w - 16 - headW))

  return (
    <div className="life">
     <div className="life-scroll" ref={box}>
      <canvas
        ref={canvas}
        className="life-canvas"
        onPointerMove={(e) => setHover(locate(e))}
        onPointerLeave={() => setHover(null)}
        onClick={(e) => {
          const at = locate(e)
          if (at) onOpen(cellAt(birth, at.row, at.col).start, 'week')
        }}
        style={{ cursor: hover ? 'pointer' : 'default', width: contentW }}
      />
      {tip}
     </div>

      <div ref={head} className="life-head" style={{ left: headLeft, width: headW }}>
        <p className="life-stat">
          You have lived <b>{fmt(lived)}</b> weeks. About <b>{fmt(left)}</b> are left, roughly {Math.round(left / 52.18)} years of {years}.
        </p>
        <div className="life-bar" aria-hidden>
          <i style={{ width: `${pct}%` }} />
        </div>
        <div className="life-legend">
          {goals.map((g) => (
            <button key={g.id} className={focus === g.id ? 'on' : ''} onClick={() => setFocus(focus === g.id ? null : g.id)}>
              <span className="dot" style={{ background: g.color }} />
              {g.title}
              <span className="muted">{fmt(perGoal[g.id]?.bricks ?? 0)} bricks · {fmt(perGoal[g.id]?.weeks ?? 0)} wks</span>
            </button>
          ))}
          <span className="key"><span className="sq lived" />lived</span>
          <span className="key"><span className="sq ahead" />ahead</span>
        </div>
      </div>

    </div>
  )
}

function useScrollToNow(box: React.RefObject<HTMLDivElement | null>, x: number) {
  const done = useRef(false)
  useEffect(() => {
    if (done.current || !box.current || x <= 0) return
    done.current = true
    box.current.scrollLeft = x
  }, [box, x])
}
