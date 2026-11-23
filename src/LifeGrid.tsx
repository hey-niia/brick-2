import { useEffect, useMemo, useRef, useState } from 'react'
import type { Brick, Chapter, Goal, Settings } from './types'
import { BG, INK, LINE_STRONG, MUTED, TODAY, alpha, readableInk } from './palette'
import { DAY, birthTime, chapterLabel, chapterSpan } from './time'

/*
 * Your life in weeks, as one strip from edge to edge.
 *
 * Each column is a year of age, running left to right like the timeline.
 * Each column holds that year's 52 weeks, week 1 at the bottom, so a year is
 * built upward like a wall. Lived weeks are filled, the weeks ahead are empty,
 * and a lived week where you laid bricks toward a goal wears that goal's
 * colour, deeper the more you did.
 *
 * The strip can be pulled sideways. To the left of your first week is the
 * dark before you were born, with stars. To the right there is no wall and
 * no last week: the empty weeks just fade, because nobody knows where it ends.
 */

const WEEKS = 52
const HEAD_TOP = 52 // the stats block starts under the title
const FADE_FROM = 14 // the last this-many years of the span start to fade
const FADE_OVER = 28 // …and are gone this many years later

type Props = {
  goals: Goal[]
  chapters: Chapter[]
  bricks: Brick[]
  settings: Settings
  bottomPad: number
  onOpen(t: number, zoom: 'week' | 'year'): void
  onBirth(birth: string): void
  onLifespan(years: number): void
}

type Cell = { start: number; end: number; row: number; col: number }
type Week = Record<string, number>
type Star = { fx: number; fy: number; r: number; phase: number; speed: number }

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

/** A fixed sky, so the stars do not jump around between renders. */
const SKY: Star[] = (() => {
  let seed = 7
  const r = () => {
    seed = (seed * 16807) % 2147483647
    return seed / 2147483647
  }
  return Array.from({ length: 220 }, () => ({
    fx: r(), fy: r(), r: r() < 0.08 ? 1.6 + r() : 0.5 + r() * 0.9, phase: r() * 6.28, speed: 0.6 + r() * 1.8,
  }))
})()

const ease = (t: number) => 1 - Math.pow(1 - t, 3)

export function LifeGrid({ goals, chapters, bricks, settings, bottomPad, onOpen, onBirth, onLifespan }: Props) {
  const birth = birthTime(settings.birth)
  const years = settings.lifespan || 80
  const canvas = useRef<HTMLCanvasElement>(null)
  const box = useRef<HTMLDivElement>(null)
  const head = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState({ w: window.innerWidth, h: window.innerHeight })
  const [headH, setHeadH] = useState(90)
  const [focus, setFocus] = useState<string | null>(null)
  const [hover, setHover] = useState<{ row: number; col: number } | null>(null)
  const [pan, setPan] = useState(0)
  const [, setTick] = useState(0)
  const panRef = useRef(0)
  panRef.current = pan
  const pinch = useRef(1)
  const spring = useRef<{ raf: number; timer: number }>({ raf: 0, timer: 0 })

  useEffect(() => {
    const el = head.current
    if (!el) return
    const ro = new ResizeObserver(() => setHeadH(el.getBoundingClientRect().height))
    ro.observe(el)
    return () => ro.disconnect()
  }, [birth])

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

  // finished chapters, placed in time and stacked where they overlap
  const spans = useMemo(() => {
    const out: { c: Chapter; from: number; to: number; lane: number }[] = []
    const ends: number[] = []
    const placed = chapters
      .map((c) => ({ c, s: chapterSpan(c, birth) }))
      .filter((x): x is { c: Chapter; s: { from: number; to: number } } => x.s !== null && x.s.to > x.s.from)
      .sort((a, b) => a.s.from - b.s.from)
    for (const { c, s } of placed) {
      let lane = ends.findIndex((e) => e <= s.from)
      if (lane < 0) lane = ends.length
      ends[lane] = s.to
      out.push({ c, from: s.from, to: s.to, lane })
    }
    return out
  }, [chapters, birth])
  const chapterLanes = spans.reduce((m, s) => Math.max(m, s.lane + 1), 0)
  const chapterAt = (t: number) => {
    let hit: (typeof spans)[number] | undefined
    for (const s of spans) if (t >= s.from && t < s.to && (!hit || s.from >= hit.from)) hit = s
    return hit
  }

  const now = Date.now()
  const nowCell = birth ? cellOf(birth, now) : { row: 0, col: 0 }
  const nowIdx = nowCell.row * WEEKS + nowCell.col
  const total = years * WEEKS
  const lived = Math.min(total, nowIdx)
  const left = Math.max(0, total - lived - 1)

  // geometry: the span fills the width exactly; a week is as tall as fits
  const y0 = HEAD_TOP + headH + 30
  const BAR = 22
  const barsH = chapterLanes ? chapterLanes * (BAR + 4) + 8 : 0
  const availH = Math.max(52 * 3, size.h - y0 - bottomPad - 10 - barsH)
  const cw = size.w / years
  const ch = Math.min(22, availH / WEEKS)
  const gx = Math.max(1, Math.min(4, cw * 0.18))
  const gy = Math.max(1, Math.min(4, ch * 0.2))
  const gridH = WEEKS * ch
  const maxLeft = size.w * 0.8 // how far the dark before birth can be pulled into view
  const maxRight = size.w * 0.6
  const ageX = (row: number) => row * cw + pan
  const weekY = (col: number) => y0 + (WEEKS - 1 - col) * ch
  /** where a moment sits along the strip, in years of age (fractional) */
  const ageAt = (t: number) => {
    if (!birth) return 0
    if (t < birth) return (t - birth) / (365.2425 * DAY)
    const { row } = cellOf(birth, t)
    const a = yearStart(birth, row)
    return row + (t - a) / (yearStart(birth, row + 1) - a)
  }
  const fadeOf = (row: number) => {
    const start = years - FADE_FROM
    return row < start ? 1 : Math.max(0, 1 - (row - start) / FADE_OVER)
  }

  // --- pulling the strip sideways, and letting it settle back -----------------

  function clampPan(p: number) {
    if (p > 0) return Math.min(maxLeft, p)
    return Math.max(-maxRight, p)
  }

  function stopSpring() {
    cancelAnimationFrame(spring.current.raf)
    clearTimeout(spring.current.timer)
  }

  function settle(delay = 0) {
    stopSpring()
    spring.current.timer = window.setTimeout(() => {
      const from = panRef.current
      if (Math.abs(from) < 0.5) return
      const t0 = performance.now()
      const step = (t: number) => {
        const k = Math.min(1, (t - t0) / 700)
        setPan(from * (1 - ease(k)))
        if (k < 1) spring.current.raf = requestAnimationFrame(step)
      }
      spring.current.raf = requestAnimationFrame(step)
    }, delay)
  }

  useEffect(() => stopSpring, [])

  // stars twinkle only while the dark is in view
  useEffect(() => {
    if (pan <= 2) return
    const id = setInterval(() => setTick((t) => t + 1), 50)
    return () => clearInterval(id)
  }, [pan > 2])

  // --- drawing ----------------------------------------------------------------

  useEffect(() => {
    const el = canvas.current
    if (!el || !birth) return
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    el.width = Math.round(size.w * dpr)
    el.height = Math.round(size.h * dpr)
    const ctx = el.getContext('2d')!
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.fillStyle = BG
    ctx.fillRect(0, 0, size.w, size.h)

    const sw = cw - gx
    const sh = ch - gy
    const r = Math.min(2, sw / 4, sh / 4)
    const t = performance.now() / 1000

    // the dark before you were born
    if (pan > 0) {
      const edge = pan - gx / 2
      const top = y0 - 30
      const bottom = y0 + gridH + 8
      const sky = ctx.createLinearGradient(0, 0, edge, 0)
      sky.addColorStop(0, '#0B0D1C')
      sky.addColorStop(1, '#1C2140')
      ctx.fillStyle = sky
      ctx.beginPath()
      ctx.roundRect(-20, top, edge + 20, bottom - top, [0, 10, 10, 0])
      ctx.fill()
      ctx.save()
      ctx.clip()
      for (const s of SKY) {
        const x = edge - s.fx * maxLeft
        if (x < -4) continue
        const y = top + s.fy * (bottom - top)
        ctx.globalAlpha = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(t * s.speed + s.phase))
        ctx.fillStyle = '#FFFFFF'
        ctx.beginPath()
        ctx.arc(x, y, s.r, 0, Math.PI * 2)
        ctx.fill()
      }
      ctx.globalAlpha = Math.min(1, Math.max(0, (edge - 120) / 120))
      if (ctx.globalAlpha > 0) {
        const cx = edge / 2
        const cy = top + (bottom - top) / 2
        ctx.textAlign = 'center'
        ctx.textBaseline = 'middle'
        ctx.fillStyle = '#FFFFFF'
        ctx.font = '600 18px Inter, system-ui, sans-serif'
        ctx.fillText('You were not born yet', cx, cy - 10)
        ctx.font = '500 13px Inter, system-ui, sans-serif'
        ctx.fillStyle = 'rgba(255,255,255,0.6)'
        ctx.fillText(`It begins on ${new Date(birth).toLocaleDateString('en-US', { day: 'numeric', month: 'long', year: 'numeric' })}`, cx, cy + 16)
      }
      ctx.restore()
      ctx.globalAlpha = 1
    }

    const max = Math.max(4, ...[...weeks.values()].map((w) => Math.max(...Object.entries(w).filter(([k]) => k !== 'other').map(([, v]) => v), 0)))

    // ages along the top
    ctx.font = '500 11px Inter, system-ui, sans-serif'
    ctx.textAlign = 'left'
    ctx.textBaseline = 'alphabetic'
    const every = cw >= 14 ? 5 : 10
    const first = Math.max(0, Math.floor(-pan / cw) - 1)
    const last = Math.ceil((size.w - pan) / cw) + 1
    for (let row = first; row <= last; row++) {
      const fade = fadeOf(row)
      if (fade <= 0.02) break
      if (row % every === 0) {
        ctx.globalAlpha = fade
        ctx.fillStyle = row % 10 === 0 ? INK : MUTED
        ctx.fillText(row === 0 ? 'born' : String(row), ageX(row) + 1, y0 - 10)
      }
    }
    ctx.globalAlpha = 1

    const focusIsChapter = spans.some((s) => s.c.id === focus)
    for (let row = first; row <= last; row++) {
      const x = ageX(row)
      const fade = fadeOf(row)
      if (fade <= 0.02) break
      const ys = yearStart(birth, row)
      for (let col = 0; col < WEEKS; col++) {
        const i = row * WEEKS + col
        const y = weekY(col)
        const ch0 = spans.length ? chapterAt(ys + col * 7 * DAY + 3 * DAY) : undefined
        const chapter = ch0 && (!focus || focus === ch0.c.id) ? ch0 : undefined
        ctx.beginPath()
        ctx.roundRect(x, y, sw, sh, r)
        if (i === nowIdx) {
          ctx.fillStyle = TODAY
          ctx.fill()
          continue
        }
        if (i > nowIdx) {
          ctx.globalAlpha = fade
          ctx.fillStyle = chapter ? alpha(chapter.c.color, 0.3) : '#FFFFFF'
          ctx.fill()
          ctx.strokeStyle = LINE_STRONG
          ctx.lineWidth = 0.75
          ctx.stroke()
          ctx.globalAlpha = 1
          continue
        }
        const w = focusIsChapter ? undefined : weeks.get(i)
        let colour = chapter ? alpha(chapter.c.color, 0.85) : '#D9D4C9' // a week lived
        if (w) {
          let best = ''
          let bestV = 0
          for (const [k, v] of Object.entries(w)) {
            if (k === 'other' || (focus && k !== focus)) continue
            if (v > bestV) { best = k; bestV = v }
          }
          const g = goals.find((x) => x.id === best)
          if (g) colour = alpha(g.color, 0.4 + 0.6 * Math.min(1, bestV / (max * 0.6)))
        }
        ctx.fillStyle = BG
        ctx.fill()
        ctx.fillStyle = colour
        ctx.fill()
      }
    }

    // chapter bars under the strip, each spanning its years
    ctx.font = '600 12px Inter, system-ui, sans-serif'
    ctx.textBaseline = 'middle'
    ctx.textAlign = 'left'
    for (const sp of spans) {
      const x1 = pan + ageAt(sp.from) * cw
      const x2 = pan + ageAt(sp.to) * cw - gx
      if (x2 < 0 || x1 > size.w) continue
      const y = y0 + gridH + 8 + sp.lane * (BAR + 4)
      ctx.globalAlpha = focus && focus !== sp.c.id ? 0.35 : 1
      ctx.fillStyle = sp.c.color
      ctx.beginPath()
      ctx.roundRect(x1, y, Math.max(4, x2 - x1), BAR, 6)
      ctx.fill()
      ctx.save()
      ctx.clip()
      ctx.fillStyle = readableInk(sp.c.color)
      ctx.fillText(`✓ ${sp.c.title}`, Math.max(x1, 0) + 8, y + BAR / 2 + 0.5)
      ctx.restore()
      ctx.globalAlpha = 1
    }

    if (hover) {
      ctx.strokeStyle = INK
      ctx.lineWidth = 1.5
      ctx.beginPath()
      ctx.roundRect(ageX(hover.row) - 1, weekY(hover.col) - 1, sw + 2, sh + 2, r + 1)
      ctx.stroke()
    }
  })

  // --- input ------------------------------------------------------------------

  function locate(e: { clientX: number; clientY: number }): { row: number; col: number } | null {
    if (!canvas.current || !birth) return null
    const b = canvas.current.getBoundingClientRect()
    const x = e.clientX - b.left - panRef.current
    const y = e.clientY - b.top
    const row = Math.floor(x / cw)
    const col = WEEKS - 1 - Math.floor((y - y0) / ch)
    if (row < 0 || col < 0 || col >= WEEKS || fadeOf(row) < 0.15) return null
    return { row, col }
  }

  useEffect(() => {
    const el = canvas.current
    if (!el) return
    const onWheel = (e: WheelEvent) => {
      if (!birth) return
      e.preventDefault()
      if (e.ctrlKey || e.metaKey) {
        // pinching in on the grid drops you into the timeline at that point
        if (e.deltaY >= 0) { pinch.current = 1; return }
        pinch.current *= Math.exp(-e.deltaY * 0.01)
        if (pinch.current > 1.5) {
          pinch.current = 1
          const at = locate(e)
          onOpen(at ? cellAt(birth, at.row, at.col).start : Date.now(), 'year')
        }
        return
      }
      stopSpring()
      const d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY
      setPan((p) => clampPan(p - d))
      setHover(null)
      settle(450)
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  })

  const drag = useRef<{ x: number; pan: number; moved: number } | null>(null)

  if (!birth) {
    return (
      <div className="life">
        <div className="life-ask">
          <h2>Your life in weeks</h2>
          <p className="muted small">Each column is a year of your life and each square is a week. To show how many are behind you and how many are left, Brick needs your birthday. It stays in this browser.</p>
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
  const hch = hc ? chapterAt(hc.start + 3 * DAY) : undefined
  const pct = Math.round((lived / total) * 100)
  const tipLeft = hover ? Math.max(90, Math.min(size.w - 90, ageX(hover.row) + cw / 2)) : 0

  return (
    <div className="life" ref={box}>
      <canvas
        ref={canvas}
        className="life-canvas"
        onPointerDown={(e) => {
          stopSpring()
          e.currentTarget.setPointerCapture(e.pointerId)
          drag.current = { x: e.clientX, pan: panRef.current, moved: 0 }
        }}
        onPointerMove={(e) => {
          const d = drag.current
          if (d) {
            d.moved = Math.max(d.moved, Math.abs(e.clientX - d.x))
            if (d.moved > 4) {
              setHover(null)
              setPan(clampPan(d.pan + (e.clientX - d.x)))
              return
            }
          }
          setHover(locate(e))
        }}
        onPointerUp={(e) => {
          const d = drag.current
          drag.current = null
          if (d && d.moved <= 4) {
            const at = locate(e)
            if (at) onOpen(cellAt(birth, at.row, at.col).start, 'week')
          } else settle(0)
        }}
        onPointerCancel={() => { drag.current = null; settle(0) }}
        onPointerLeave={() => setHover(null)}
        style={{ cursor: drag.current && drag.current.moved > 4 ? 'grabbing' : hover ? 'pointer' : 'grab' }}
      />

      <div ref={head} className="life-head" style={{ left: 16, width: size.w - 32 }}>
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
          {spans.map(({ c }) => (
            <button key={c.id} className={focus === c.id ? 'on' : ''} onClick={() => setFocus(focus === c.id ? null : c.id)} title="Finished chapter">
              <span className="dot done" style={{ background: c.color }}>✓</span>
              {c.title}
              <span className="muted">{chapterLabel(c)}</span>
            </button>
          ))}
          <span className="key"><span className="sq lived" />lived</span>
          <span className="key"><span className="sq ahead" />ahead</span>
          <span className="key hint">← drag the strip</span>
        </div>
      </div>

      {hover && hc && (
        <div className="tip" style={{ left: tipLeft, top: weekY(hover.col) }}>
          <b>Age {hover.row} · week {hover.col + 1}</b>
          {hch && <span>✓ {hch.c.title}</span>}
          <span className="muted">
            {new Date(hc.start).toLocaleDateString('en-US', { day: 'numeric', month: 'short' })} – {new Date(hc.end - DAY).toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric' })}
          </span>
          {hw
            ? Object.entries(hw).map(([k, v]) => (
                <span key={k}>{goals.find((g) => g.id === k)?.title ?? 'Everything else'}: {v}</span>
              ))
            : <span className="muted">{hc.start > now ? 'ahead of you' : 'no bricks'}</span>}
        </div>
      )}
    </div>
  )
}
