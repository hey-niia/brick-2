import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { Brick, Chapter, Goal, Settings } from './types'
import { AHEAD, BADGE, BG, badgeOf, fw, CORNER, FAINT, INK, LIVED, MUTED, NUM, SANS, TODAY, alpha, drawPaper, readableInk } from './palette'
import { DAY, birthTime, chapterLabel, chapterSpan } from './time'
import { drawSky } from './sky'
import { HEADER_H } from './Timeline'
import { BirthPicker } from './BirthPicker'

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

let measurer: CanvasRenderingContext2D | null = null
const measureCtx = () => (measurer ??= document.createElement('canvas').getContext('2d')!)


const ease = (t: number) => 1 - Math.pow(1 - t, 3)

export function LifeGrid({ goals, chapters, bricks, settings, bottomPad, onOpen, onBirth, onLifespan }: Props) {
  const birth = birthTime(settings.birth)
  const years = settings.lifespan || 80
  const canvas = useRef<HTMLCanvasElement>(null)
  const box = useRef<HTMLDivElement>(null)
  const head = useRef<HTMLDivElement>(null)
  // the grid's own box, read fresh on every render (the state only makes a resize re-render);
  // not the window's, since on phones the grid starts a little lower
  const [, setSize] = useState({ w: window.innerWidth, h: window.innerHeight })
  const size = box.current ? { w: box.current.clientWidth, h: box.current.clientHeight } : { w: window.innerWidth, h: window.innerHeight }
  const [headH, setHeadH] = useState(30) // the lived/ahead bar; measured once it renders
  const [focus, setFocus] = useState<string | null>(null)
  const [hover, setHover] = useState<{ row: number; col: number } | null>(null)
  // a chapter bar under the pointer, for its full name
  const [barTip, setBarTip] = useState<{ id: string; x: number; y: number } | null>(null)
  const bars = useRef<{ id: string; x: number; y: number; w: number; h: number }[]>([])
  const [pan, setPan] = useState(0)
  const [, setTick] = useState(0)
  const panRef = useRef(0)
  panRef.current = pan
  const pinch = useRef(1)
  const spring = useRef<{ raf: number; timer: number }>({ raf: 0, timer: 0 })

  // measured before the first paint, so the grid doesn't open at one size and jump to another
  useLayoutEffect(() => {
    const el = head.current
    if (!el) return
    setHeadH(el.getBoundingClientRect().height)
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
      w[key] = (w[key] ?? 0) + 1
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

  // when each goal began: the earlier of its creation and its first brick
  const goalStart = useMemo(() => {
    const out: Record<string, number> = {}
    for (const g of goals) out[g.id] = g.createdAt
    for (const b of bricks) if (b.goalId && out[b.goalId] !== undefined && b.start < out[b.goalId]) out[b.goalId] = b.start
    return out
  }, [goals, bricks])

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
  // the strip starts exactly where the calendar's does, so the year row sits on the same line in every view
  const y0 = HEADER_H
  const BAR = 22
  const lanes = Math.max(chapterLanes, goals.length ? 1 : 0)
  const barsH = lanes ? lanes * (BAR + 4) + 8 : 0
  // fill down to just above the input; bottomPad already includes the input's own height
  // fill down to the lived/ahead bar, which sits just above the input
  // phones: the grid sits 12px lower and the bottom bar is two rows, so keep more room under lived/ahead
  const below = size.w < 600 ? bottomPad - 6 : bottomPad - 22
  const availH = Math.max(52 * 3, size.h - y0 - below - barsH - (headH + 10))
  const cw = size.w / years
  const ch = Math.min(26, availH / WEEKS)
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
  // chapter bars: as long as their years, but stretched to show the whole name when the row has room
  const chapterBars = (() => {
    const m = measureCtx()
    m.font = `600 12px ${SANS}`
    const raw = spans.map((sp) => {
      const x1 = pan + ageAt(sp.from) * cw
      const span = Math.max(4, pan + ageAt(sp.to) * cw - gx - x1)
      return { sp, x1, w: Math.max(span, m.measureText(`✓ ${sp.c.title}`).width + 18), span }
    })
    for (const b of raw) {
      const next = raw.filter((o) => o.sp.lane === b.sp.lane && o.x1 > b.x1).sort((p, q) => p.x1 - q.x1)[0]
      if (next) b.w = Math.max(b.span, Math.min(b.w, next.x1 - 6 - b.x1))
    }
    return raw
  })()

  // goal tags: start at the goal's beginning, pushed right past whatever already sits on that row
  const pins = (() => {
    if (!birth) return []
    const m = measureCtx()
    m.font = `600 12px ${SANS}`
    const taken: [number, number][] = chapterBars
      .filter((b) => b.sp.lane === 0)
      .map((b) => [b.x1, b.x1 + b.w] as [number, number])
    const out: { g: Goal; x: number }[] = []
    for (const g of [...goals].sort((a, b) => goalStart[a.id] - goalStart[b.id])) {
      const w = m.measureText(g.title).width + 20
      let x = Math.max(4, pan + ageAt(goalStart[g.id]) * cw)
      for (const [a, b] of [...taken].sort((p, q) => p[0] - q[0])) if (x < b + 6 && x + w > a - 6) x = b + 6
      taken.push([x, x + w])
      out.push({ g, x })
    }
    return out
  })()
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
    drawPaper(ctx, 0, y0, size.w, size.h - y0, pan) // the header band stays plain, as on the calendar

    const sw = cw - gx
    const sh = ch - gy
    const r = Math.min(2, sw / 4, sh / 4) * CORNER

    // the dark before you were born
    if (pan > 0) drawSky(ctx, { edge: pan - gx / 2, top: y0, bottom: y0 + gridH + 8, width: size.w, birth, rounded: true })

    const max = Math.max(4, ...[...weeks.values()].map((w) => Math.max(...Object.entries(w).filter(([k]) => k !== 'other').map(([, v]) => v), 0)))

    // the same scale as the timeline: the year on top, your age under it
    ctx.textAlign = 'left'
    ctx.textBaseline = 'alphabetic'
    const born = new Date(birth).getFullYear()
    const every = [1, 2, 5, 10, 20].find((st) => st * cw >= 46) ?? 20
    const first = Math.max(0, Math.floor(-pan / cw) - 1)
    const last = Math.ceil((size.w - pan) / cw) + 1
    for (let row = first; row <= last; row++) {
      const fade = fadeOf(row)
      if (fade <= 0.02) break
      const yr = born + row
      if (row !== 0 && (yr % every !== 0 || row * cw < 46)) continue // born gets a label; nothing crowds it
      ctx.globalAlpha = fade
      // decades stand out only among single years; when every label is a
      // decade (narrow screens), they all match the birth year's quiet grey
      const strong = every < 10 && yr % 10 === 0
      ctx.font = `${fw(strong ? 600 : 400)} 13px ${NUM}`
      ctx.fillStyle = strong ? INK : MUTED
      ctx.fillText(String(yr), ageX(row) + 1, 62)
      ctx.font = `${fw(400)} 11px ${NUM}`
      ctx.fillStyle = FAINT
      ctx.fillText(row === 0 ? 'born' : `${row} y`, ageX(row) + 1, 82)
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
          ctx.fillStyle = chapter ? alpha(chapter.c.color, 0.3) : AHEAD
          ctx.fill() // no outline: the weeks ahead are just soft squares
          ctx.globalAlpha = 1
          continue
        }
        const w = focusIsChapter ? undefined : weeks.get(i)
        let colour = chapter ? alpha(chapter.c.color, 0.85) : LIVED // a week lived
        if (w) {
          let best = ''
          let bestV = 0
          for (const [k, v] of Object.entries(w)) {
            if (k === 'other' || (focus && k !== focus)) continue
            if (v > bestV) { best = k; bestV = v }
          }
          const g = goals.find((x) => x.id === best)
          // in the badge looks the fills are too pale for a single week: use the goal's text colour, which is the vivid one
          if (g) colour = alpha(BADGE ? badgeOf(g.color).text : g.color, (BADGE ? 0.22 : 0.4) + (BADGE ? 0.4 : 0.6) * Math.min(1, bestV / (max * 0.6)))
        }
        ctx.fillStyle = BG
        ctx.fill()
        ctx.fillStyle = colour
        ctx.fill()
      }
    }

    // chapter bars under the strip, each spanning its years
    bars.current = []
    ctx.font = `${fw(600)} 12px ${SANS}`
    ctx.textBaseline = 'middle'
    ctx.textAlign = 'left'
    for (const { sp, x1, w } of chapterBars) {
      const x2 = x1 + w
      if (x2 < 0 || x1 > size.w) continue
      const y = y0 + gridH + 8 + sp.lane * (BAR + 4)
      bars.current.push({ id: sp.c.id, x: x1, y, w, h: BAR })
      ctx.globalAlpha = focus && focus !== sp.c.id ? 0.35 : 1
      ctx.fillStyle = sp.c.color
      ctx.beginPath()
      ctx.roundRect(x1, y, w, BAR, 6 * CORNER)
      ctx.fill()
      ctx.save()
      ctx.clip()
      ctx.fillStyle = BADGE ? badgeOf(sp.c.color).text : readableInk(sp.c.color)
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
            <label className="born">
              Born
              <BirthPicker value={null} onChange={(v) => v && onBirth(v)} />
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
          const box = canvas.current?.getBoundingClientRect()
          const px = e.clientX - (box?.left ?? 0)
          const py = e.clientY - (box?.top ?? 0)
          const bar = bars.current.find((b) => px >= b.x && px <= b.x + b.w && py >= b.y && py <= b.y + b.h)
          setBarTip(bar ? { id: bar.id, x: Math.max(90, Math.min(size.w - 90, px)), y: bar.y } : null)
          setHover(bar ? null : locate(e))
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
        onPointerLeave={() => { setHover(null); setBarTip(null) }}
        style={{ cursor: drag.current && drag.current.moved > 4 ? 'grabbing' : hover ? 'pointer' : 'grab' }}
      />

      <div ref={head} className="life-head" style={{ left: 16, width: size.w - 32, top: y0 + gridH + 8 + barsH + 4 }}>
        <div className="life-split">
          <span className="lived" style={{ flexGrow: Math.max(pct, 18) }}>
            lived <b>{fmt(lived)}</b> weeks
          </span>
          <span className="ahead" style={{ flexGrow: Math.max(100 - pct, 18) }} tabIndex={0}>
            ahead <b>{fmt(left)}</b> weeks
            <em className="life-more">roughly {Math.round(left / 52.18)} years of {years}</em>
          </span>
        </div>
      </div>

      {/* goals sit on the bar row under the strip, from where they began, to the right of any chapter there */}
      <div className="life-legend pins">
        {pins.map(({ g, x }) => (
          <button
            key={g.id}
            className={`tag ${focus === g.id ? 'on' : ''} ${g.hatch ? 'hatch' : ''}`}
            style={{ left: x, top: y0 + gridH + 8, height: BAR, ['--fill' as string]: g.color, color: BADGE ? badgeOf(g.color).text : readableInk(g.color) }}
            onClick={() => setFocus(focus === g.id ? null : g.id)}
          >
            {g.title}
            <span className="tag-tip">{fmt(perGoal[g.id]?.bricks ?? 0)} bricks · {fmt(perGoal[g.id]?.weeks ?? 0)} weeks</span>
          </button>
        ))}
      </div>

      {barTip && (() => {
        const c = chapters.find((x) => x.id === barTip.id)
        return c ? (
          <div className="tip" style={{ left: barTip.x, top: barTip.y }}>
            <b>✓ {c.title}</b>
            <span className="muted">{chapterLabel(c)}</span>
          </div>
        ) : null
      })()}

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
