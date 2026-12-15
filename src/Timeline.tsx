import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef } from 'react'
import type { Brick, Chapter, Goal, Settings } from './types'
import { BADGE, BG, CORNER, badgeOf, FAINT, INK, PAPER, fw, LINE, LINE_STRONG, LIVED, MUTED, NUM, OTHER, OUTLINE, SANS, TODAY, TODAY_TEXT, WEEKEND, alpha, drawPaper, readableInk, shade } from './palette'
import { drawSky } from './sky'
import { DAY, HOUR, UNITS, UNIT_DAYS, YEAR_DAYS, addDays, birthTime, chapterSpan, startOfDay, unitNext, unitStart, type Unit } from './time'

/*
 * One continuous strip of time, drawn on a canvas.
 *
 * The whole view is two numbers: the moment at the left edge and how many
 * pixels a day gets. Everything else — whether you see hours, days, months
 * or a lifetime — follows from the second number. Zoomed in, a brick is a
 * labelled chip in its day. Zoomed out past the point where words fit, the
 * bricks of each week, month or year are stacked into a column, so a goal
 * reads as a wall that grew over the years.
 */

export const HEADER_H = 104
const LABEL_H = 34
/** bricks start right at the top of their lane, on the tag's line (the tag sits over the first ones) */
const CHIP_TOP = 7
const CHIP_H = 24
const CHIP_GAP = 4
const MAX_PPD = 24 * 180
const CHIP_PPD = 46 // below this, days are too narrow for words: stack instead
const TIMED_PPD = 640 // above this, chips sit at their real hour

export type Preset = 'day' | 'today' | 'week' | 'month' | 'year' | 'life'
export type View = { left: number; ppd: number }
export type Lane = { key: string; title: string; color: string; top: number; height: number; hatch?: boolean }
export type Info = { title: string; scale: string; inView: Record<string, number>; ppd?: number }
export type Pick = { brick: Brick; x: number; y: number }
export type Hover = { x: number; y: number; lines: string[] } | null

export type TimelineHandle = {
  preset(p: Preset): void
  goTo(t: number, ppd?: number): void
  zoomBy(f: number): void
  flash(ids: string[]): void
  view(): View
}

type Props = {
  goals: Goal[]
  bricks: Brick[]
  /** finished chapters of your life, drawn as eras when zoomed out to months and years */
  chapters?: Chapter[]
  /** steps planned for a day: drawn as outlined ghost bricks */
  planned?: { id: string; goalId: string; title: string; due: number }[]
  settings: Settings
  /** changes when the look or its fonts change, so the canvas redraws */
  look?: string
  /** hidden under the checklist or the life grid: skip drawing until it's back */
  asleep?: boolean
  bottomPad: number
  onLanes(lanes: Lane[]): void
  onInfo(info: Info): void
  onPick(pick: Pick | null): void
  /** a click on an empty spot of a day: where, when, and which lane */
  onCreate?(at: { t: number; lane: string; x: number; y: number }): void
  /** a planned step was clicked */
  onPlan?(id: string, x: number, y: number): void
  /** a planned step was dragged to another day (or time) */
  onMovePlan?(id: string, due: number): void
  /** the spot being added to, softly marked */
  marker?: { t: number; lane: string } | null
  onHover(h: Hover): void
  /** pinching out past a whole century: hand over to the life grid */
  onZoomedOut?(): void
}

// for the hover card on a brick or a planned step: "Thu, Dec 10, 2:30 PM", or just the day when it has no time
const WHEN_DAY = new Intl.DateTimeFormat('en-US', { weekday: 'short', month: 'short', day: 'numeric' })
const WHEN_TIME = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit' })
function when(t: number): string {
  return startOfDay(t) === t ? WHEN_DAY.format(t) : `${WHEN_DAY.format(t)}, ${WHEN_TIME.format(t)}`
}

type Hit = { x: number; y: number; w: number; h: number; brick?: Brick; lines?: string[]; more?: number; plan?: string }

export function layoutLanes(H: number, bottomPad: number, goals: Goal[]): Lane[] {
  const top = HEADER_H + 4
  const avail = Math.max(120, H - bottomPad - top)
  const otherH = goals.length ? Math.round(Math.min(120, Math.max(72, avail * 0.17))) : avail
  const gh = goals.length ? (avail - otherH) / goals.length : 0
  const lanes: Lane[] = goals.map((g, i) => ({ key: g.id, title: g.title, color: g.color, top: top + i * gh, height: gh, hatch: !!g.hatch }))
  lanes.push({ key: 'other', title: 'Everything else', color: OTHER, top: top + goals.length * gh, height: otherH })
  return lanes
}

function minPpd(W: number) {
  return W / (YEAR_DAYS * 100)
}

const NARROW = 640
/** where today sits across the screen: a little left of centre, or right of it on phones */
const todayAt = (W: number) => (W < NARROW ? 0.68 : 0.42)

export function presetView(p: Preset, W: number, settings: Settings, now = Date.now()): View {
  const usable = W - 40
  if (p === 'life') {
    const b = birthTime(settings.birth)
    const from = b ?? addDays(startOfDay(now), -Math.round(YEAR_DAYS * 30))
    const span = (settings.lifespan || 80) * YEAR_DAYS + YEAR_DAYS * 2
    const ppd = usable / span
    return { ppd, left: from - YEAR_DAYS * DAY - (20 / ppd) * DAY }
  }
  // Today: about six days across a laptop screen, each column ~210px wide, so a day's bricks read as full labels
  const days = { day: 1.15, today: Math.min(7, Math.max(3, usable / 210)), week: Math.min(28, Math.max(7, usable / 48)), month: 200, year: 1220 }[p]
  const ppd = usable / days
  // today sits a little left of centre, so there is room for what is coming
  // on phones today sits right of centre, clear of the lane labels on the left
  const at = todayAt(W)
  const anchor = p === 'day' ? now - (W < NARROW ? at : 0.45) * (W / ppd) * DAY : now
  const left = p === 'day' ? anchor : anchor - (W * at / ppd) * DAY
  return { ppd, left }
}

const ease = (t: number) => 1 - Math.pow(1 - t, 3)

export const Timeline = forwardRef<TimelineHandle, Props>(function Timeline(props, ref) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const size = useRef({ w: 1200, h: 800, dpr: 1 })
  const view = useRef<View>({ left: Date.now() - 6 * DAY, ppd: 100 })
  const live = useRef(props)
  live.current = props
  const hits = useRef<Hit[]>([])
  const frame = useRef(0)
  const anim = useRef<{ from: View; to: View; t0: number; ms: number } | null>(null)
  const glide = useRef<{ v: number; t: number } | null>(null)
  /** a planned step being dragged: where it's shown while the pointer moves */
  const moving = useRef<{ id: string; due: number } | null>(null)
  const flashes = useRef<{ ids: Set<string>; until: number } | null>(null)
  const lastInfo = useRef('')
  const lastLanes = useRef('')
  const ready = useRef(false)
  const twinkle = useRef(0)

  // --- derived data, rebuilt only when the bricks change -------------------

  // which lanes exist: only the goal ids matter, not their colours (a new look shouldn't recount every brick)
  const goalIds = props.goals.map((g) => g.id).join('|')
  const laneOf = useMemo(() => {
    const ids = new Set(props.goals.map((g) => g.id))
    return (b: Brick) => (b.goalId && ids.has(b.goalId) ? b.goalId : 'other')
  }, [goalIds])

  const byDay = useMemo(() => {
    const m = new Map<number, Brick[]>()
    for (const b of [...props.bricks].sort((a, z) => a.start - z.start)) {
      const k = startOfDay(b.start)
      const list = m.get(k)
      if (list) list.push(b)
      else m.set(k, [b])
    }
    return m
  }, [props.bricks])

  const sums = useMemo(() => {
    const out = {} as Record<Unit, { cells: Map<string, number>; max: number }>
    for (const u of UNITS) {
      const cells = new Map<string, number>()
      let max = 0
      for (const b of props.bricks) {
        const k = `${laneOf(b)}|${unitStart(b.start, u)}`
        const v = (cells.get(k) ?? 0) + 1 // a brick is one thing you did, whatever its size
        cells.set(k, v)
        if (v > max) max = v
      }
      out[u] = { cells, max }
    }
    return out
  }, [props.bricks, laneOf])

  const derived = useRef({ laneOf, byDay, sums })
  derived.current = { laneOf, byDay, sums }

  // --- the frame loop ------------------------------------------------------

  const request = () => {
    if (!frame.current) frame.current = requestAnimationFrame(tick)
  }

  function clampView(v: View): View {
    const W = size.current.w
    const ppd = Math.min(MAX_PPD, Math.max(minPpd(W), v.ppd))
    const lo = new Date(1900, 0, 1).getTime()
    const hi = new Date(2160, 0, 1).getTime() - (W / ppd) * DAY
    return { ppd, left: Math.min(hi, Math.max(lo, v.left)) }
  }

  function tick(now: number) {
    frame.current = 0
    let again = false
    const a = anim.current
    if (a) {
      const k = Math.min(1, (now - a.t0) / a.ms)
      const e = ease(k)
      const W = size.current.w
      // interpolate the zoom in log space and the centre in time, so the
      // journey from a day to a lifetime feels even all the way
      const ppd = Math.exp(Math.log(a.from.ppd) + (Math.log(a.to.ppd) - Math.log(a.from.ppd)) * e)
      const c0 = a.from.left + (W / 2 / a.from.ppd) * DAY
      const c1 = a.to.left + (W / 2 / a.to.ppd) * DAY
      const c = c0 + (c1 - c0) * e
      view.current = clampView({ ppd, left: c - (W / 2 / ppd) * DAY })
      if (k < 1) again = true
      else anim.current = null
    }
    const g = glide.current
    if (g) {
      const dt = Math.min(40, now - g.t)
      g.t = now
      view.current = clampView({ ...view.current, left: view.current.left + (g.v * dt / view.current.ppd) * DAY })
      g.v *= Math.pow(0.93, dt / 16)
      if (Math.abs(g.v) > 0.02) again = true
      else glide.current = null
    }
    if (flashes.current) {
      if (Date.now() > flashes.current.until) flashes.current = null
      again = true
    }
    if (!live.current.asleep) draw()
    if (again) request()
  }

  function animateTo(to: View, ms = 520) {
    glide.current = null
    anim.current = { from: { ...view.current }, to: clampView(to), t0: performance.now(), ms }
    request()
  }

  const overflow = useRef(1)

  function zoomAt(x: number, f: number) {
    anim.current = null
    const v = view.current
    if (f < 1 && v.ppd <= minPpd(size.current.w) * 1.001) {
      overflow.current *= f
      if (overflow.current < 0.6) {
        overflow.current = 1
        live.current.onZoomedOut?.()
      }
      return
    }
    overflow.current = 1
    const t = v.left + (x / v.ppd) * DAY
    const ppd = Math.min(MAX_PPD, Math.max(minPpd(size.current.w), v.ppd * f))
    view.current = clampView({ ppd, left: t - (x / ppd) * DAY })
    request()
  }

  function panBy(dx: number) {
    anim.current = null
    const v = view.current
    view.current = clampView({ ...v, left: v.left + (dx / v.ppd) * DAY })
    request()
  }

  useImperativeHandle(ref, () => ({
    preset(p) {
      animateTo(presetView(p, size.current.w, live.current.settings), 700)
    },
    goTo(t, ppd) {
      const v = view.current
      const p = ppd ?? v.ppd
      const W = size.current.w
      animateTo({ ppd: p, left: t - (W * (W < NARROW ? todayAt(W) : 0.45) / p) * DAY })
    },
    zoomBy(f) {
      const v = view.current
      const W = size.current.w
      const c = v.left + (W / 2 / v.ppd) * DAY
      const ppd = v.ppd * f
      animateTo({ ppd, left: c - (W / 2 / ppd) * DAY }, 280)
    },
    flash(ids) {
      flashes.current = { ids: new Set(ids), until: Date.now() + 2200 }
      request()
    },
    view: () => ({ ...view.current }),
  }))

  // --- sizing --------------------------------------------------------------

  useEffect(() => {
    const el = canvas.current!
    const fit = () => {
      const r = el.getBoundingClientRect()
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      size.current = { w: r.width, h: r.height, dpr }
      el.width = Math.round(r.width * dpr)
      el.height = Math.round(r.height * dpr)
      if (!ready.current) {
        ready.current = true
        view.current = clampView(presetView('week', r.width, live.current.settings))
      }
      request()
    }
    const ro = new ResizeObserver(fit)
    ro.observe(el)
    fit()
    const clock = setInterval(request, 30_000)
    return () => { ro.disconnect(); clearInterval(clock); clearTimeout(twinkle.current); cancelAnimationFrame(frame.current); frame.current = 0 }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(request, [props.chapters, props.planned, props.bricks, props.goals, props.settings, props.bottomPad, props.look, props.marker, props.asleep])

  // --- input ---------------------------------------------------------------

  useEffect(() => {
    const el = canvas.current!
    const pointers = new Map<number, { x: number; y: number }>()
    let pinch: { d: number; mx: number } | null = null
    let drag: { x: number; moved: number; last: number; t: number; v: number } | null = null
    // pressing on a planned (not yet done) step drags it along the days instead of panning
    let carry: { id: string; x: number; due: number; moved: number } | null = null
    let mouseX = size.current.w / 2
    let gestureScale = 1

    const local = (e: { clientX: number; clientY: number }) => {
      const r = el.getBoundingClientRect()
      return { x: e.clientX - r.left, y: e.clientY - r.top }
    }

    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      const { x } = local(e)
      live.current.onPick(null)
      if (e.ctrlKey || e.metaKey) {
        // a trackpad pinch arrives as a wheel with ctrl held
        zoomAt(x, Math.exp(-e.deltaY * (e.deltaMode ? 0.05 : 0.0085)))
      } else {
        glide.current = null
        const d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY
        panBy(d * (e.deltaMode ? 30 : 1))
      }
    }

    const onDown = (e: PointerEvent) => {
      el.setPointerCapture(e.pointerId)
      const p = local(e)
      pointers.set(e.pointerId, p)
      anim.current = null
      glide.current = null
      const h = pointers.size === 1 ? hitAt(p.x, p.y) : undefined
      const plan = h?.plan && live.current.onMovePlan ? live.current.planned?.find((x) => x.id === h.plan) : undefined
      if (plan) {
        carry = { id: plan.id, x: p.x, due: plan.due, moved: 0 }
        drag = null
        return
      }
      carry = null
      if (pointers.size === 1) drag = { x: p.x, moved: 0, last: p.x, t: performance.now(), v: 0 }
      if (pointers.size === 2) {
        const [a, b] = [...pointers.values()]
        pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), mx: (a.x + b.x) / 2 }
        drag = null
        carry = null
        moving.current = null
      }
    }

    const onMove = (e: PointerEvent) => {
      const p = local(e)
      mouseX = p.x
      if (!pointers.has(e.pointerId)) {
        hover(p.x, p.y)
        return
      }
      pointers.set(e.pointerId, p)
      if (carry) {
        carry.moved = Math.max(carry.moved, Math.abs(p.x - carry.x))
        if (carry.moved > 3) {
          live.current.onHover(null)
          live.current.onPick(null)
          el.style.cursor = 'grabbing'
          // whole days when zoomed out, 15 minutes once the hours show
          const v = view.current
          const step = v.ppd >= TIMED_PPD ? 15 * 60_000 : DAY
          const shift = Math.round(((p.x - carry.x) / v.ppd) * DAY / step) * step
          let due = carry.due + shift
          if (step === DAY) due = startOfDay(addDays(startOfDay(carry.due), Math.round(shift / DAY))) + (carry.due - startOfDay(carry.due))
          if (moving.current?.due !== due) {
            moving.current = { id: carry.id, due }
            request()
          }
        }
        return
      }
      if (pinch && pointers.size >= 2) {
        const [a, b] = [...pointers.values()]
        const d = Math.hypot(a.x - b.x, a.y - b.y)
        const mx = (a.x + b.x) / 2
        panBy(pinch.mx - mx)
        zoomAt(mx, d / pinch.d)
        pinch = { d, mx }
        return
      }
      if (drag) {
        const dx = p.x - drag.last
        const now = performance.now()
        drag.v = 0.8 * (-dx / Math.max(1, now - drag.t)) + 0.2 * drag.v
        drag.t = now
        drag.last = p.x
        drag.moved += Math.abs(dx)
        if (drag.moved > 3) {
          live.current.onHover(null)
          panBy(-dx)
        }
      }
    }

    const onUp = (e: PointerEvent) => {
      const p = local(e)
      pointers.delete(e.pointerId)
      if (pointers.size < 2) pinch = null
      if (carry) {
        const c = carry
        carry = null
        const to = moving.current
        moving.current = null
        el.style.cursor = ''
        if (c.moved <= 3) click(p.x, p.y)
        else if (to && to.due !== c.due) live.current.onMovePlan?.(c.id, to.due)
        else request()
        return
      }
      if (drag && pointers.size === 0) {
        if (drag.moved <= 3) click(p.x, p.y)
        else if (Math.abs(drag.v) > 0.15 && performance.now() - drag.t < 80) {
          glide.current = { v: drag.v * 16, t: performance.now() }
          request()
        }
        drag = null
      }
    }

    const onLeave = () => live.current.onHover(null)

    // desktop Safari reports trackpad pinches as gesture events, not wheels
    const onGestureStart = (e: Event) => { e.preventDefault(); gestureScale = 1 }
    const onGestureChange = (e: Event) => {
      e.preventDefault()
      const s = (e as unknown as { scale: number }).scale
      zoomAt(mouseX, s / gestureScale)
      gestureScale = s
    }

    el.addEventListener('wheel', onWheel, { passive: false })
    el.addEventListener('pointerdown', onDown)
    el.addEventListener('pointermove', onMove)
    el.addEventListener('pointerup', onUp)
    el.addEventListener('pointercancel', onUp)
    el.addEventListener('pointerleave', onLeave)
    el.addEventListener('gesturestart', onGestureStart)
    el.addEventListener('gesturechange', onGestureChange)
    return () => {
      el.removeEventListener('wheel', onWheel)
      el.removeEventListener('pointerdown', onDown)
      el.removeEventListener('pointermove', onMove)
      el.removeEventListener('pointerup', onUp)
      el.removeEventListener('pointercancel', onUp)
      el.removeEventListener('pointerleave', onLeave)
      el.removeEventListener('gesturestart', onGestureStart)
      el.removeEventListener('gesturechange', onGestureChange)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  function hitAt(x: number, y: number): Hit | undefined {
    for (let i = hits.current.length - 1; i >= 0; i--) {
      const h = hits.current[i]
      if (x >= h.x && x <= h.x + h.w && y >= h.y && y <= h.y + h.h) return h
    }
  }

  function click(x: number, y: number) {
    const h = hitAt(x, y)
    if (h?.plan) {
      live.current.onPick(null)
      live.current.onPlan?.(h.plan, h.x + Math.min(h.w, 220) / 2, h.y + h.h)
      return
    }
    if (h?.more !== undefined) {
      live.current.onPick(null)
      animateTo(clampView({ left: h.more - (size.current.w / 2 / TIMED_PPD - 0.5) * DAY, ppd: TIMED_PPD }), 600)
      return
    }
    if (h?.brick) live.current.onPick({ brick: h.brick, x: h.x + Math.min(h.w, 220) / 2, y: h.y + h.h })
    else if (h?.lines && view.current.ppd < CHIP_PPD) {
      // a column: zoom into it
      live.current.onPick(null)
      const v = view.current
      zoomAt(x, Math.min(6, CHIP_PPD * 1.6 / v.ppd))
    } else {
      live.current.onPick(null)
      // an empty spot in a day: offer to add something there
      const v = view.current
      if (!h && y > HEADER_H && v.ppd >= 12 && live.current.onCreate) {
        const t = v.left + (x / v.ppd) * DAY
        const day = startOfDay(t)
        const at = v.ppd >= TIMED_PPD ? Math.round(t / (15 * 60_000)) * 15 * 60_000 : day + 12 * HOUR
        const lanes = layoutLanes(size.current.h, live.current.bottomPad, live.current.goals)
        const lane = lanes.find((l) => y >= l.top && y < l.top + l.height) ?? lanes[lanes.length - 1]
        live.current.onCreate({ t: at, lane: lane.key, x, y })
      }
    }
  }

  function hover(x: number, y: number) {
    const h = hitAt(x, y)
    el().style.cursor = h?.plan && live.current.onMovePlan ? 'grab' : h ? 'pointer' : 'grab'
    live.current.onHover(h?.lines ? { x: h.x + h.w / 2, y: h.y, lines: h.lines } : null)
  }

  const el = () => canvas.current!

  // --- drawing -------------------------------------------------------------

  function draw() {
    const c = canvas.current
    if (!c) return
    const ctx = c.getContext('2d')!
    const { w: W, h: H, dpr } = size.current
    const { left, ppd } = view.current
    const { goals, settings, bottomPad } = live.current
    const { laneOf: lane, byDay: days, sums: totals } = derived.current
    const right = left + (W / ppd) * DAY
    const X = (t: number) => ((t - left) * ppd) / DAY
    const now = Date.now()
    const lanes = layoutLanes(H, bottomPad, goals)
    const laneBy = new Map(lanes.map((l) => [l.key, l]))
    const flashing = flashes.current
    const pulse = flashing ? 0.5 + 0.5 * Math.sin(now / 110) : 0
    hits.current = []

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.fillStyle = BG
    ctx.fillRect(0, 0, W, H)
    // graph paper: squares sized so a whole number of them fills each day (or month), lined up with the columns
    {
      const col = ppd >= 12 ? ppd : ppd * 30.44 >= 12 ? ppd * 30.44 : 0
      const anchor = ppd >= 12 ? X(startOfDay(left)) : X(unitStart(left, 'month'))
      const every = col ? Math.max(1, Math.round(col / 12)) : 5
      drawPaper(ctx, 0, 0, W, H, col ? anchor : X(0), col ? { cell: col / every, every, top: HEADER_H } : undefined)
    }

    const birth = birthTime(settings.birth)

    // --- grid ---
    const vline = (x: number, color: string, from = 0) => {
      if (PAPER && color === LINE) return
      ctx.fillStyle = color
      ctx.fillRect(Math.round(x), from, 1, H - from)
    }
    if (ppd >= 12) {
      for (let d = startOfDay(left); d < right; d = addDays(d, 1)) {
        const x0 = X(d)
        const x1 = X(addDays(d, 1))
        const wd = new Date(d).getDay()
        if (wd === 0 || wd === 6) {
          ctx.fillStyle = WEEKEND
          ctx.fillRect(x0, HEADER_H, x1 - x0, H - HEADER_H)
        }
        if (ppd >= 26) vline(x0, LINE, HEADER_H)
        if (ppd >= TIMED_PPD) {
          for (let h = 1; h < 24; h++) {
            const hx = X(d + h * HOUR)
            if (hx > 0 && hx < W && !PAPER) {
              ctx.fillStyle = h % 6 === 0 ? alpha(INK, 0.06) : alpha(INK, 0.03)
              ctx.fillRect(Math.round(hx), HEADER_H, 1, H - HEADER_H)
            }
          }
        }
      }
    } else if (ppd >= 0.45) {
      for (let m = unitStart(left, 'month'); m < right; m = unitNext(m, 'month')) {
        const d = new Date(m)
        if (ppd >= 1.2 && d.getMonth() % 2 === 1) {
          ctx.fillStyle = alpha(INK, 0.018)
          ctx.fillRect(X(m), HEADER_H, X(unitNext(m, 'month')) - X(m), H - HEADER_H)
        }
        vline(X(m), d.getMonth() === 0 ? LINE_STRONG : LINE, HEADER_H)
      }
    } else {
      for (let y = unitStart(left, 'year'); y < right; y = unitNext(y, 'year')) {
        const yr = new Date(y).getFullYear()
        if (Math.floor(yr / 10) % 2 === 1) {
          ctx.fillStyle = alpha(INK, 0.02)
          ctx.fillRect(X(y), HEADER_H, X(unitNext(y, 'year')) - X(y), H - HEADER_H)
        }
        if (yr % 10 === 0) vline(X(y), LINE_STRONG, HEADER_H)
        else if (ppd * YEAR_DAYS >= 7) vline(X(y), LINE, HEADER_H)
      }
    }


    // --- lanes ---
    for (const l of lanes) {
      // the last lane, everything else, has no floor: it just runs on to the bottom of the window
      const open = l.key === 'other'
      ctx.fillStyle = alpha(open ? MUTED : l.color, 0.035)
      ctx.fillRect(0, l.top, W, open ? H - l.top : l.height)
      if (open) continue
      ctx.fillStyle = LINE
      ctx.fillRect(0, Math.round(l.top + l.height) - 1, W, 1)
    }

    // past chapters, zoomed out: a soft wash over their years and a label at the top, kept in view while you scroll through it
    if (ppd < 12 && live.current.chapters?.length) {
      ctx.save()
      ctx.font = `${fw(600)} 12px ${SANS}`
      ctx.textBaseline = 'middle'
      let row = 0
      const spans = live.current.chapters
        .map((c) => ({ c, s: chapterSpan(c, birth) }))
        .filter((x): x is { c: Chapter; s: { from: number; to: number } } => !!x.s && x.s.to > x.s.from)
        .sort((a, b) => a.s.from - b.s.from)
      let lastEnd = -Infinity
      for (const { c, s: sp } of spans) {
        const x1 = X(sp.from), x2 = X(sp.to)
        if (x2 < 0 || x1 > W) continue
        const hue = BADGE ? badgeOf(c.color).text : c.color
        ctx.fillStyle = alpha(hue, BADGE ? 0.05 : 0.09)
        ctx.fillRect(x1, HEADER_H, x2 - x1, H - HEADER_H)
        // the label: overlapping chapters step down a row
        row = x1 < lastEnd ? row + 1 : 0
        lastEnd = Math.max(lastEnd, x2)
        const label = `✓ ${c.title}`
        const tw = ctx.measureText(label).width + 18
        const lx = Math.min(Math.max(x1 + 4, 4), x2 - tw - 4)
        if (x2 - x1 < 24) continue
        const ly = H - live.current.bottomPad + 8 - row * 26
        ctx.fillStyle = c.color
        rounded(ctx, lx, ly, Math.min(tw, x2 - x1 - 8), 22, 6)
        ctx.fill()
        ctx.save()
        ctx.beginPath()
        ctx.rect(lx, ly, Math.min(tw, x2 - x1 - 8), 22)
        ctx.clip()
        ctx.fillStyle = BADGE ? badgeOf(c.color).text : readableInk(c.color)
        ctx.fillText(label, lx + 9, ly + 11.5)
        ctx.restore()
      }
      ctx.restore()
    }

    // the dark before you were born, with stars; the future has no end drawn on it
    if (birth && X(birth) > 0) {
      // keep the words clear of the goal labels, which sit at the top of each lane: centre them in the middle lane, below its label
      const mid = lanes.reduce((a, b) => (Math.abs(b.top + b.height / 2 - H / 2) < Math.abs(a.top + a.height / 2 - H / 2) ? b : a))
      drawSky(ctx, { edge: X(birth), top: HEADER_H, bottom: H, width: W, birth, textY: mid.top + LABEL_H + (mid.height - LABEL_H) / 2 })
      // keep the stars twinkling while the dark is on screen
      if (!twinkle.current) twinkle.current = window.setTimeout(() => { twinkle.current = 0; request() }, 60)
    }

    // --- bricks ---
    const inView: Record<string, number> = {}
    for (const l of lanes) inView[l.key] = 0

    if (ppd >= CHIP_PPD) {
      ctx.font = `${fw(600)} 13px ${SANS}`
      ctx.textBaseline = 'middle'
      const counted = new Set<string>()
      const timed = ppd >= TIMED_PPD
      // rows per lane, for the timed mode: each row remembers where it ends
      const rows = new Map<string, number[]>()
      for (let d = startOfDay(left - (timed ? DAY : 0)); d < right; d = addDays(d, 1)) {
        const list = days.get(d)
        if (!list) continue
        const x0 = X(d)
        const x1 = X(addDays(d, 1))
        const perLane = new Map<string, number>()
        for (const b of list) {
          const key = lane(b)
          const l = laneBy.get(key)!
          if (!counted.has(b.id) && b.start >= left && b.start < right) {
            inView[key] += 1
            counted.add(b.id)
          }
          const maxRows = Math.max(1, Math.floor((l.height - CHIP_TOP - 6) / (CHIP_H + CHIP_GAP)))
          let x: number
          let w: number
          let row: number
          if (timed) {
            x = X(b.start)
            w = Math.max(54, (b.minutes / 1440) * ppd - 3)
            const ends = rows.get(key) ?? []
            row = ends.findIndex((e) => e <= x - 2)
            if (row < 0) row = ends.length
            ends[row] = x + w
            rows.set(key, ends)
            if (row >= maxRows) continue
          } else {
            row = perLane.get(key) ?? 0
            perLane.set(key, row + 1)
            x = x0 + 3
            w = x1 - x0 - 6
            if (row >= maxRows) {
              if (row === maxRows) {
                const extra = list.filter((o) => lane(o) === key).length - maxRows + 1
                const y = l.top + CHIP_TOP + (maxRows - 1) * (CHIP_H + CHIP_GAP)
                ctx.fillStyle = BG
                ctx.fillRect(x, y, w, CHIP_H)
                ctx.fillStyle = alpha(l.color, 0.16)
                rounded(ctx, x, y, w, CHIP_H, 6)
                ctx.fill()
                ctx.fillStyle = INK
                ctx.fillText(`+${extra} more`, x + 9, y + CHIP_H / 2 + 0.5)
                // a click opens that day, where every brick gets its own place by the hour
                hits.current.push({ x, y, w, h: CHIP_H, more: d })
              }
              continue
            }
          }
          const y = l.top + CHIP_TOP + row * (CHIP_H + CHIP_GAP)
          if (x + w < 0 || x > W) continue
          const fill = key === 'other' ? LIVED : l.color
          const lit = flashing?.ids.has(b.id)
          if (lit) {
            ctx.fillStyle = alpha(fill, 0.25 + 0.25 * pulse)
            rounded(ctx, x - 4, y - 4, w + 8, CHIP_H + 8, 9)
            ctx.fill()
          }
          ctx.fillStyle = fill
          rounded(ctx, x, y, w, CHIP_H, 6)
          ctx.fill()
          if (l.hatch) hatch(ctx, x, y, w, CHIP_H)
          const badge = BADGE ? badgeOf(fill) : null
          // everything else stays plain: no coloured edge
          if (badge && key !== 'other') {
            ctx.strokeStyle = badge.line
            ctx.lineWidth = 1
            rounded(ctx, x + 0.5, y + 0.5, w - 1, CHIP_H - 1, 6)
            ctx.stroke()
          }
          if (OUTLINE) {
            ctx.strokeStyle = INK
            ctx.lineWidth = 1
            rounded(ctx, x + 0.5, y + 0.5, w - 1, CHIP_H - 1, 0)
            ctx.stroke()
          }
          const ink = badge ? badge.text : readableInk(fill)
          ctx.save()
          ctx.beginPath()
          ctx.rect(x + 1, y, w - 2, CHIP_H)
          ctx.clip()
          ctx.fillStyle = ink
          let tx = x + 9
          if (timed) {
            const hh = new Date(b.start)
            ctx.globalAlpha = 0.7
            ctx.font = `${fw(500)} 12px ${NUM}`
            const stamp = `${String(hh.getHours()).padStart(2, '0')}:${String(hh.getMinutes()).padStart(2, '0')}`
            ctx.fillText(stamp, tx, y + CHIP_H / 2 + 0.5)
            tx += ctx.measureText(stamp).width + 7
            ctx.globalAlpha = 1
            ctx.font = `${fw(600)} 13px ${SANS}`
          }
          ctx.fillText(b.bit, tx, y + CHIP_H / 2 + 0.5)
          ctx.restore()
          hits.current.push({ x, y, w, h: CHIP_H, brick: b, lines: [l.title, b.text || b.bit, `Done · ${when(b.start)}${b.minutes ? ` · ${b.minutes} min` : ''}`] })
        }
      }
    } else {
      // stack: pick the finest calendar unit whose columns are still wide enough
      const unit: Unit = UNITS.find((u) => UNIT_DAYS[u] * ppd >= 7) ?? 'year'
      const { cells, max } = totals[unit]
      const top = Math.max(6, max) * 1.08
      for (let s = unitStart(left, unit); s < right; s = unitNext(s, unit)) {
        const e = unitNext(s, unit)
        const x0 = X(s)
        const x1 = X(e)
        const gap = Math.min(3, Math.max(1, (x1 - x0) * 0.14))
        for (const l of lanes) {
          const v = cells.get(`${l.key}|${s}`)
          if (!v) continue
          inView[l.key] += v
          const innerTop = l.top + CHIP_TOP
          const innerH = l.height - CHIP_TOP - 6
          const u = innerH / top
          const h = Math.max(2, v * u)
          const base = l.top + l.height - 6
          const fill = l.key === 'other' ? OTHER : l.color
          const bx = x0 + gap / 2
          const bw = Math.max(1, x1 - x0 - gap)
          if (u >= 4 && v <= 120 && bw >= 4) {
            // one brick per unit of effort, laid from the ground up
            for (let i = 0; i < v; i++) {
              ctx.fillStyle = fill
              rounded(ctx, bx, base - (i + 1) * u + 0.75, bw, u - 1.5, Math.min(2, u / 3))
              ctx.fill()
            }
          } else {
            ctx.fillStyle = fill
            rounded(ctx, bx, base - h, bw, h, Math.min(3, bw / 3))
            ctx.fill()
            if (l.hatch) hatch(ctx, bx, base - h, bw, h)
          }
          hits.current.push({
            x: bx, y: Math.min(base - h, innerTop + innerH - 24), w: bw, h: Math.max(h, 24),
            lines: [l.title, `${v} brick${v === 1 ? '' : 's'}`, spanLabel(s, unit)],
          })
        }
      }
      if (flashing) {
        // a brick just laid inside a column: ring that column
        for (const b of live.current.bricks) {
          if (!flashing.ids.has(b.id)) continue
          const s = unitStart(b.start, unit)
          const l = laneBy.get(lane(b))!
          ctx.strokeStyle = alpha(INK, 0.35 + 0.4 * pulse)
          ctx.lineWidth = 2
          rounded(ctx, X(s) - 2, l.top + CHIP_TOP - 4, X(unitNext(s, unit)) - X(s) + 4, l.height - CHIP_TOP, 5)
          ctx.stroke()
        }
      }
    }

    // --- planned steps: outlined ghost bricks on the day they're planned for, after that day's real bricks ---
    if (ppd >= CHIP_PPD && live.current.planned?.length) {
      const timedNow = ppd >= TIMED_PPD
      const used = new Map<string, number>()
      ctx.save()
      ctx.font = `${fw(500)} 12px ${SANS}`
      ctx.textBaseline = 'middle'
      for (const p0 of live.current.planned) {
        const p = moving.current?.id === p0.id ? { ...p0, due: moving.current.due } : p0
        const l = laneBy.get(p.goalId)
        if (!l) continue
        const day = startOfDay(p.due)
        const x0 = timedNow ? X(p.due) : X(day) + 3
        const x1 = timedNow ? Math.max(x0 + 80, X(p.due + HOUR) - 3) : X(addDays(day, 1)) - 3
        if (x1 < 0 || x0 > W) continue
        const k = `${p.goalId}|${day}`
        const real = timedNow ? 0 : (days.get(day) ?? []).filter((b) => lane(b) === p.goalId).length
        const row = real + (used.get(k) ?? 0)
        used.set(k, (used.get(k) ?? 0) + 1)
        const maxRows = Math.max(1, Math.floor((l.height - CHIP_TOP - 6) / (CHIP_H + CHIP_GAP)))
        if (row >= maxRows) continue
        const y = l.top + CHIP_TOP + row * (CHIP_H + CHIP_GAP)
        const ink = BADGE ? badgeOf(l.color).text : shade(l.color, 0.75)
        // a softer version of a real brick: the fill at half strength, a dotted edge
        ctx.fillStyle = alpha(l.color, BADGE ? 0.35 : 0.2)
        rounded(ctx, x0, y, x1 - x0, CHIP_H, 6)
        ctx.fill()
        // a dotted edge: round dots, quiet
        ctx.setLineDash([0, 3.5])
        ctx.lineCap = 'round'
        ctx.strokeStyle = alpha(ink, 0.28)
        ctx.lineWidth = 1.2
        rounded(ctx, x0 + 0.75, y + 0.75, x1 - x0 - 1.5, CHIP_H - 1.5, 6)
        ctx.stroke()
        ctx.setLineDash([])
        ctx.lineCap = 'butt'
        if (moving.current?.id === p.id) {
          // lifted while it's carried
          ctx.strokeStyle = alpha(ink, 0.8)
          ctx.lineWidth = 1.5
          rounded(ctx, x0 - 0.5, y - 0.5, x1 - x0 + 1, CHIP_H + 1, 6.5)
          ctx.stroke()
        }
        hits.current.push({ x: x0, y, w: x1 - x0, h: CHIP_H, plan: p.id, lines: [l.title, p.title, `Planned · ${when(p.due)}`] })
        ctx.save()
        ctx.beginPath()
        ctx.rect(x0 + 1, y, x1 - x0 - 2, CHIP_H)
        ctx.clip()
        ctx.fillStyle = alpha(ink, 0.65)
        ctx.fillText(p.title, x0 + 9, y + CHIP_H / 2 + 0.5)
        ctx.restore()
      }
      ctx.restore()
    }

    // --- goal deadlines: a quiet dashed line at the end of the due day, in the goal's lane ---
    ctx.save()
    ctx.setLineDash([3, 4])
    ctx.lineWidth = 1.5
    ctx.font = `${fw(500)} 10px ${NUM}`
    ctx.textBaseline = 'top'
    for (const g of goals) {
      if (!g.deadline) continue
      const l = laneBy.get(g.id)
      if (!l) continue
      const x = Math.round(X(addDays(startOfDay(g.deadline), 1))) + 0.5
      if (x < -60 || x > W + 60) continue
      ctx.strokeStyle = alpha(l.color, 0.6)
      ctx.beginPath()
      ctx.moveTo(x, l.top + 4)
      ctx.lineTo(x, l.top + l.height - 4)
      ctx.stroke()
      if (!live.current.settings.showDates) continue // the label only when dates are always shown
      ctx.fillStyle = alpha(l.color, 0.85)
      ctx.textAlign = 'right'
      const d = new Date(g.deadline)
      ctx.fillText(`due ${d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}`, x - 5, l.top + LABEL_H - 2)
    }
    ctx.restore()

    // --- the spot you tapped to add something ---
    const mk = live.current.marker
    if (mk) {
      const l = laneBy.get(mk.lane)
      if (l) {
        // a brick-sized placeholder, in the next free row of that day
        const timedNow = ppd >= TIMED_PPD
        const x0 = timedNow ? X(mk.t) : X(startOfDay(mk.t)) + 3
        const x1 = timedNow ? Math.max(x0 + 54, X(mk.t + HOUR) - 3) : X(addDays(startOfDay(mk.t), 1)) - 3
        const maxRows = Math.max(1, Math.floor((l.height - CHIP_TOP - 6) / (CHIP_H + CHIP_GAP)))
        const used = timedNow ? 0 : (days.get(startOfDay(mk.t)) ?? []).filter((b) => lane(b) === mk.lane).length
        const row = Math.min(used, maxRows - 1)
        ctx.fillStyle = alpha(TODAY, 0.35)
        rounded(ctx, x0, l.top + CHIP_TOP + row * (CHIP_H + CHIP_GAP), x1 - x0, CHIP_H, 6)
        ctx.fill()
      }
    }

    // --- now ---
    const nx = X(now)
    if (nx > -10 && nx < W + 10) {
      ctx.fillStyle = TODAY
      ctx.fillRect(Math.round(nx) - 1, HEADER_H, 2, H - HEADER_H)
    }

    // --- header ---
    drawHeader(ctx, W, left, right, ppd, X, birth)
    if (nx > -10 && nx < W + 10) {
      ctx.fillStyle = TODAY
      ctx.beginPath()
      ctx.moveTo(nx - 7, HEADER_H - 9)
      ctx.lineTo(nx + 7, HEADER_H - 9)
      ctx.lineTo(nx, HEADER_H + 2)
      ctx.closePath()
      ctx.fill()
    }

    // --- tell React what it needs for the DOM bits ---
    const centre = left + (W / 2 / ppd) * DAY
    const info: Info = { title: titleFor(centre, ppd, birth), scale: scaleFor(ppd), inView, ppd: Math.round(ppd * 100) / 100 }
    const sInfo = JSON.stringify(info)
    if (sInfo !== lastInfo.current) {
      lastInfo.current = sInfo
      live.current.onInfo(info)
    }
    const sLanes = JSON.stringify(lanes)
    if (sLanes !== lastLanes.current) {
      lastLanes.current = sLanes
      live.current.onLanes(lanes)
    }
  }

  return <canvas ref={canvas} className="timeline" />
})

function drawHeader(
  ctx: CanvasRenderingContext2D, W: number, left: number, right: number, ppd: number,
  X: (t: number) => number, birth: number | null,
) {
  ctx.fillStyle = BG
  ctx.fillRect(0, 0, W, HEADER_H)
  const shadow = ctx.createLinearGradient(0, HEADER_H, 0, HEADER_H + 10)
  shadow.addColorStop(0, alpha(INK, 0.07))
  shadow.addColorStop(1, alpha(INK, 0))
  ctx.fillStyle = shadow
  ctx.fillRect(0, HEADER_H, W, 10)
  ctx.fillStyle = LINE
  ctx.fillRect(0, HEADER_H - 1, W, 1)
  ctx.textAlign = 'center'
  ctx.textBaseline = 'alphabetic'

  if (ppd >= 12) {
    const today = startOfDay(Date.now())
    for (let d = startOfDay(left); d < right; d = addDays(d, 1)) {
      const x0 = X(d)
      const x1 = X(addDays(d, 1))
      const date = new Date(d)
      const isToday = d === today
      if (ppd >= TIMED_PPD) {
        ctx.textAlign = 'left'
        ctx.fillStyle = isToday ? TODAY_TEXT : MUTED
        ctx.font = `${fw(500)} 14px ${NUM}`
        const label = date.toLocaleDateString('en-US', { weekday: 'short', day: 'numeric', month: 'short' })
        ctx.fillText(label, Math.max(x0 + 10, Math.min(16, x1 - 140)), 74)
        ctx.font = `${fw(500)} 12px ${NUM}`
        ctx.fillStyle = MUTED
        const step = [1, 2, 3, 6].find((s) => s * (ppd / 24) >= 44) ?? 6
        for (let h = step; h < 24; h += step) {
          const hx = X(d + h * HOUR)
          if (hx > 0 && hx < W) ctx.fillText(`${String(h).padStart(2, '0')}:00`, hx + 4, 96)
        }
        ctx.textAlign = 'center'
        continue
      }
      const cx = (x0 + x1) / 2
      if (ppd >= 30) {
        ctx.font = `${fw(400)} 12px ${NUM}`
        ctx.fillStyle = isToday ? TODAY_TEXT : FAINT
        ctx.fillText(date.toLocaleDateString('en-US', { weekday: ppd >= 64 ? 'short' : 'narrow' }), cx, 72)
      }
      ctx.font = `${fw(isToday ? 600 : 400)} ${ppd >= 30 ? 15 : 11}px ${NUM}`
      ctx.fillStyle = isToday ? TODAY_TEXT : MUTED
      if (ppd >= 30 || date.getDate() % (ppd >= 18 ? 2 : 7) === 1 || date.getDate() === 1) {
        ctx.fillText(String(date.getDate()), cx, ppd >= 30 ? 95 : 92)
      }
    }
  } else if (ppd >= 0.45) {
    ctx.textAlign = 'left'
    for (let m = unitStart(left, 'month'); m < right; m = unitNext(m, 'month')) {
      const d = new Date(m)
      const x = X(m)
      const w = X(unitNext(m, 'month')) - x
      if (d.getMonth() === 0) {
        ctx.font = `${fw(500)} 13px ${NUM}`
        ctx.fillStyle = MUTED
        ctx.fillText(String(d.getFullYear()), x + 6, 72)
      }
      ctx.font = `${fw(400)} 12px ${NUM}`
      ctx.fillStyle = FAINT
      const name = w >= 34 ? d.toLocaleDateString('en-US', { month: 'short' }) : w >= 10 ? d.toLocaleDateString('en-US', { month: 'narrow' }) : ''
      if (name) ctx.fillText(name, x + (w >= 34 ? 6 : 2), 95)
    }
  } else {
    ctx.textAlign = 'left'
    const step = [1, 2, 5, 10, 20].find((s) => s * YEAR_DAYS * ppd >= 46) ?? 20
    for (let y = unitStart(left, 'year'); y < right; y = unitNext(y, 'year')) {
      const yr = new Date(y).getFullYear()
      if (yr % step !== 0) continue
      const x = X(y)
      ctx.font = `${fw(yr % 10 === 0 ? 600 : 400)} 13px ${NUM}`
      ctx.fillStyle = yr % 10 === 0 ? INK : MUTED
      ctx.fillText(String(yr), x + 5, 74)
      if (birth) {
        const age = yr - new Date(birth).getFullYear()
        if (age >= 0) {
          ctx.font = `${fw(400)} 11px ${NUM}`
          ctx.fillStyle = FAINT
          ctx.fillText(age === 0 ? 'born' : `${age} y`, x + 5, 94)
        }
      }
    }
  }
  ctx.textAlign = 'left'
}

function titleFor(t: number, ppd: number, birth: number | null): string {
  const d = new Date(t)
  // on a phone the header shares its row with the view switch, so the month is shortened: Dec ’26
  if (ppd >= 12) return `${d.toLocaleDateString('en-US', { month: window.innerWidth < 600 ? 'short' : 'long' })} ’${String(d.getFullYear()).slice(2)}`
  if (ppd >= 0.45) return String(d.getFullYear())
  if (birth) {
    const age = Math.floor((Date.now() - birth) / (YEAR_DAYS * DAY))
    return age >= 0 ? `Your life · you are ${age}` : 'Your life'
  }
  return 'Your life'
}

function scaleFor(ppd: number): string {
  if (ppd >= TIMED_PPD) return 'hours'
  if (ppd >= CHIP_PPD) return 'days'
  const unit = UNITS.find((u) => UNIT_DAYS[u] * ppd >= 7) ?? 'year'
  return `bricks per ${unit}`
}

function spanLabel(s: number, u: Unit): string {
  const d = new Date(s)
  if (u === 'day') return d.toLocaleDateString('en-US', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })
  if (u === 'week') return `Week of ${d.toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric' })}`
  if (u === 'month') return d.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })
  if (u === 'quarter') return `Q${Math.floor(d.getMonth() / 3) + 1} ${d.getFullYear()}`
  return String(d.getFullYear())
}

function rounded(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  const rr = Math.max(0, Math.min(r * CORNER, w / 2, h / 2))
  ctx.beginPath()
  ctx.roundRect(x, y, w, h, rr)
}

/** Fine diagonal stripes over a shape: the grey goal option's pattern. */
function hatch(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
  ctx.save()
  ctx.beginPath()
  ctx.rect(x, y, w, h)
  ctx.clip()
  ctx.strokeStyle = alpha(INK, 0.09)
  ctx.lineWidth = 1
  ctx.beginPath()
  for (let d = -h; d < w; d += 5) { ctx.moveTo(x + d, y + h); ctx.lineTo(x + d + h, y) }
  ctx.stroke()
  ctx.restore()
}
