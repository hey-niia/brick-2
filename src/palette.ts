/*
 * Colours and type, swappable as a whole look.
 *
 * The canvas code imports BG, INK, SANS, NUM… from here. They are live
 * module bindings, so applyTheme() changes them in place and the next frame
 * is drawn in the new look. Goal and chapter colours are stored as the Paper
 * inks; each look maps them, by position, to its own set (see themed()).
 */

/** Brick's own inks, plus two brighter ones for a goal that wants to shout. */
export const GOAL_COLORS = [
  '#E1462C', // vermilion
  '#F4A72E', // amber
  '#2F7D4F', // forest
  '#6B8FC4', // sky
  '#303A56', // navy
  '#8B5CF6', // violet
  '#E0699B', // rose
] as const

/** Quieter inks for finished chapters, so they sit behind the goals. */
export const CHAPTER_COLORS = [
  '#B08968', // clay
  '#7FA39B', // sage
  '#A48BC0', // lilac
  '#C9A43A', // ochre
  '#6F8FAF', // slate
  '#C98473', // terracotta
] as const

export type ThemeKey = 'paper' | 'blocks' | 'poster' | 'riso' | 'hogan'

type Theme = {
  name: string
  blurb: string
  bg: string
  ink: string
  muted: string
  faint: string
  line: string
  lineStrong: string
  weekend: string
  today: string
  other: string
  /** a lived week with nothing on it */
  lived: string
  /** a week still ahead */
  ahead: string
  panel: string
  /** body text and chips */
  sans: string
  /** every number: dates, ages, counts */
  num: string
  /** the title */
  display: string
  displayWeight: number
  displayCase: 'none' | 'uppercase'
  radius: number
  /** how round bricks are, 1 = Paper */
  corner: number
  /** a thin ink line around each brick */
  outline?: boolean
  /** brick text is always the brick's own hue, darker */
  tonal?: boolean
  /** graph-paper cells behind everything, in px, with their line colour */
  paper?: { cell: number; line: string; major: string }
  /** a small printed dot pattern behind everything (see Dots) */
  dots?: boolean
  shadow: string
  goals: readonly string[]
  chapters: readonly string[]
}

/*
 * Risograph dots: pairs of small circles printed slightly off register, so where
 * they overlap the inks mix. Colours from a hand-printed forest picture: umbrella
 * red, grey-blue fur, leaf green, lemon, bark brown, sky teal.
 */
export type Dots = {
  /** dot radius, px */
  size: number
  /** how far apart the pattern repeats, px */
  gap: number
  /** ink strength, 0–1 */
  strength: number
  /** six inks */
  colors: string[]
}

export const DEFAULT_DOTS: Dots = {
  size: 2.4,
  gap: 76,
  strength: 0.4,
  colors: ['#E0604B', '#7F9CCB', '#A8C25A', '#E8D45E', '#B07A4E', '#E58FA8'],
}

/** Where each pair sits in a 76px tile, and which two inks it prints. */
const PAIRS: [number, number, number, number][] = [
  [10, 12, 0, 1], [46, 8, 2, 3], [28, 34, 1, 3], [62, 38, 0, 2], [12, 58, 4, 1], [48, 66, 5, 3],
]

/** The tile: each dot multiplies over the one under it, so overlaps mix like riso inks. */
export function dotsSvg(d: Dots): string {
  const k = d.gap / 76
  const off = d.size * 0.9
  const dot = (x: number, y: number, c: string) =>
    `<circle cx="${(x * k).toFixed(1)}" cy="${(y * k).toFixed(1)}" r="${d.size}" fill="${c}" fill-opacity="${d.strength}" style="mix-blend-mode:multiply"/>`
  const body = PAIRS.map(([x, y, a, b]) => dot(x, y, d.colors[a]) + dot(x + off * 0.55 / k, y + off / k, d.colors[b])).join('')
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${d.gap}" height="${d.gap}"><g style="isolation:isolate">${body}</g></svg>`
}

const MONO = '"JetBrains Mono", ui-monospace, Menlo, monospace'
const INTER = 'Inter, system-ui, -apple-system, sans-serif'

export const THEMES: Record<ThemeKey, Theme> = {
  paper: {
    name: 'Paper',
    blurb: 'warm and quiet',
    bg: '#F7F6F2', ink: '#1C1B19', muted: '#8C887E', faint: '#B9B5AB',
    line: '#ECE9E2', lineStrong: '#D5D1C7', weekend: 'rgba(40, 36, 28, 0.035)',
    today: '#EF5A4C', other: '#B7B3A8', lived: '#D9D4C9', ahead: '#FFFFFF', panel: '#FFFFFF',
    sans: INTER, num: MONO, display: INTER, displayWeight: 700, displayCase: 'none', radius: 14, corner: 1,
    shadow: '0 1px 2px rgba(40, 36, 28, 0.06), 0 8px 28px rgba(40, 36, 28, 0.1)',
    goals: GOAL_COLORS,
    chapters: CHAPTER_COLORS,
  },
  blocks: {
    name: 'Blocks',
    blurb: 'mint, lilac, peach',
    bg: '#F2F3EF', ink: '#26302A', muted: '#8E9A8F', faint: '#B8C2B9',
    line: '#E1E5DD', lineStrong: '#C9CFC5', weekend: 'rgba(60, 90, 60, 0.04)',
    today: '#4CAF5A', other: '#C3CAC0', lived: '#DDE3D8', ahead: '#FBFCF9', panel: '#FFFFFF',
    sans: INTER, num: '"IBM Plex Mono", ui-monospace, monospace', display: INTER, displayWeight: 500, displayCase: 'none', radius: 4, tonal: true, corner: 0.4,
    shadow: '0 0 0 1px #D3D8CF, 0 10px 24px rgba(40, 60, 40, 0.08)',
    goals: ['#F39A6B', '#F5C362', '#6EDB7C', '#9DBEF5', '#8C93D9', '#BBA0EA', '#F0AEF5'],
    chapters: ['#D9C2A7', '#BEE3C6', '#E0CFF2', '#F7E3B8', '#CFDDF5', '#F6D5E6'],
  },
  poster: {
    name: 'Poster',
    blurb: 'soft grain, bright glow',
    bg: '#E8E5E0', ink: '#1D1B22', muted: '#77737C', faint: '#A8A4AB',
    line: '#DBD7D1', lineStrong: '#C8C3BC', weekend: 'rgba(40, 30, 50, 0.035)',
    today: '#E8553A', other: '#BDB8B2', lived: '#D7D3CD', ahead: '#F3F1ED', panel: '#F5F3EF',
    sans: '"Archivo", ' + INTER, num: '"Space Mono", ui-monospace, monospace', display: '"Archivo Black", "Archivo", sans-serif', displayWeight: 400, displayCase: 'uppercase', radius: 12, tonal: true, corner: 0.7,
    shadow: '0 1px 2px rgba(40, 30, 50, 0.06), 0 8px 26px rgba(40, 30, 50, 0.1)',
    // from the grainy circles: coral, lemon, sea-glass, slate, violet, orchid, pink
    goals: ['#E8553A', '#F2E65A', '#8FCFCB', '#9AA3B8', '#BB97D9', '#E9A4EC', '#F0609E'],
    chapters: ['#E7B3A6', '#BFE3E0', '#E8C9EE', '#F5EFA8', '#C3C8D4', '#F4B6CF'],
  },
  riso: {
    name: 'Riso',
    blurb: 'red ink on pastel card',
    bg: '#EFECE6', ink: '#B5322A', muted: '#C47A72', faint: '#D9A8A2',
    line: '#E6DED6', lineStrong: '#DCC7C0', weekend: 'rgba(181, 50, 42, 0.04)',
    today: '#B5322A', other: '#D8CFC6', lived: '#E4DCD2', ahead: '#F8F5F0', panel: '#F8F5F0',
    sans: '"Space Mono", ui-monospace, monospace', num: '"Space Mono", ui-monospace, monospace', display: '"Space Mono", monospace', displayWeight: 700, displayCase: 'uppercase', radius: 2, tonal: true, corner: 0.5,
    dots: true,
    shadow: '0 1px 0 rgba(181, 50, 42, 0.25), 0 10px 26px rgba(80, 40, 30, 0.1)',
    goals: ['#F2A7B0', '#F0DE7A', '#9FD8BE', '#A9B4E8', '#7C8CC4', '#D7B6E8', '#F6C29A'],
    chapters: ['#E8CDB7', '#CBE8DA', '#DDD0EE', '#F5ECB8', '#CDD6F2', '#F5D2CC'],
  },
  hogan: {
    name: '方眼',
    blurb: 'graph paper, soft ink',
    bg: '#FBF7E6', ink: '#1E1E1E', muted: '#7B7560', faint: '#B8B095',
    line: 'rgba(90, 110, 140, 0.18)', lineStrong: 'rgba(60, 70, 90, 0.38)', weekend: 'rgba(120, 140, 170, 0.08)',
    today: '#E0452B', other: '#BFB9A2', lived: '#ECE6CB', ahead: '#FFFDF5', panel: '#FFFDF5',
    sans: '"DotGothic16", ui-monospace, monospace', num: '"DotGothic16", ui-monospace, monospace', display: '"DotGothic16", monospace', displayWeight: 400, displayCase: 'none', radius: 12, corner: 0.7,
    paper: { cell: 12, line: 'rgba(110, 140, 170, 0.075)', major: 'rgba(110, 140, 170, 0.14)' },
    shadow: '0 1px 2px rgba(40, 40, 20, 0.06), 0 8px 24px rgba(40, 40, 20, 0.09)',
    goals: ['#E35D45', '#E9C23F', '#5E9E7A', '#7FA9D1', '#3C4A6E', '#A58BCB', '#E79CC2'],
    chapters: ['#C9B07E', '#A9C9B6', '#C6B6DD', '#E6D58F', '#AFC3DB', '#E2B4C4'],
  },
}

// A look changes colours only. Type, corners and shadows are the Blocks ones everywhere.
for (const t of Object.values(THEMES)) {
  const b = THEMES.blocks
  Object.assign(t, {
    sans: b.sans, num: b.num, display: b.display, displayWeight: b.displayWeight, displayCase: b.displayCase,
    radius: b.radius, corner: b.corner, outline: false, tonal: true,
    shadow: `0 0 0 1px ${t.lineStrong}, 0 10px 24px rgba(40, 50, 40, 0.08)`,
  })
}

export const THEME_KEYS = Object.keys(THEMES) as ThemeKey[]

export let BG = THEMES.paper.bg
export let INK = THEMES.paper.ink
export let MUTED = THEMES.paper.muted
export let FAINT = THEMES.paper.faint
export let LINE = THEMES.paper.line
export let LINE_STRONG = THEMES.paper.lineStrong
export let WEEKEND = THEMES.paper.weekend
export let TODAY = THEMES.paper.today
export let OTHER = THEMES.paper.other
export let LIVED = THEMES.paper.lived
export let AHEAD = THEMES.paper.ahead
export let SANS = THEMES.paper.sans
export let NUM = THEMES.paper.num
export let PAPER: Theme['paper'] = undefined
let DOTS: HTMLImageElement | null = null
let DOT_GAP = 76
const tiles = new Map<string, HTMLImageElement>()
function tile(svg: string): HTMLImageElement {
  let img = tiles.get(svg)
  if (!img) {
    if (tiles.size > 24) tiles.clear()
    img = new Image()
    img.src = `data:image/svg+xml,${encodeURIComponent(svg)}`
    tiles.set(svg, img)
  }
  return img
}
export let CORNER = 1
export let OUTLINE = false
/** pixel fonts have one weight; faking bold smears them */
let FLAT = false
export const fw = (n: number) => (FLAT ? 400 : n)
let current: Theme = THEMES.paper

export function themeOf(key: string | undefined): Theme {
  return THEMES[(key as ThemeKey)] ?? THEMES.paper
}

/** Switch the whole look: canvas inks, fonts and the CSS variables. */
export function applyTheme(key: string | undefined, dots: Dots = DEFAULT_DOTS) {
  const t = themeOf(key)
  current = t
  BG = t.bg; INK = t.ink; MUTED = t.muted; FAINT = t.faint
  LINE = t.line; LINE_STRONG = t.lineStrong; WEEKEND = t.weekend
  TODAY = t.today; OTHER = t.other; LIVED = t.lived; AHEAD = t.ahead
  SANS = t.sans; NUM = t.num; PAPER = t.paper; DOTS = t.dots ? tile(dotsSvg(dots)) : null; DOT_GAP = dots.gap; CORNER = t.corner; OUTLINE = !!t.outline; FLAT = t.displayWeight === 400 && t.sans.includes('DotGothic')
  const root = document.documentElement
  root.dataset.theme = key && key in THEMES ? key : 'paper'
  const css: Record<string, string> = {
    '--bg': t.bg, '--ink': t.ink, '--muted': t.muted, '--faint': t.faint, '--line': t.line,
    '--line-strong': t.lineStrong, '--panel': t.panel, '--today': t.today, '--lived': t.lived,
    '--ahead': t.ahead, '--sans': t.sans, '--num': t.num, '--display': t.display,
    '--display-weight': String(t.displayWeight), '--display-case': t.displayCase,
    '--radius': `${t.radius}px`, '--shadow': t.shadow,
    '--paper': t.paper
      ? `linear-gradient(${t.paper.line} 1px, transparent 1px) 0 0 / ${t.paper.cell}px ${t.paper.cell}px, linear-gradient(90deg, ${t.paper.line} 1px, transparent 1px) 0 0 / ${t.paper.cell}px ${t.paper.cell}px, ${t.bg}`
      : t.dots
        ? `url("data:image/svg+xml,${encodeURIComponent(dotsSvg(dots))}") 0 0 / ${dots.gap}px ${dots.gap}px, ${t.bg}`
        : t.bg,
  }
  for (const [k, v] of Object.entries(css)) root.style.setProperty(k, v)
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', t.bg)
}

/** A stored (Paper) goal or chapter colour, in the current look. */
export function themed(hex: string): string {
  const up = hex.toUpperCase()
  const g = GOAL_COLORS.findIndex((c) => c === up)
  if (g >= 0) return current.goals[g] ?? hex
  const c = CHAPTER_COLORS.findIndex((x) => x === up)
  if (c >= 0) return current.chapters[c] ?? hex
  return hex
}

/** The base colour an item wears in a look: its own pick for that look, else its default. */
export function baseIn(item: { color: string; looks?: Record<string, string> }, look: string): string {
  return item.looks?.[look] ?? item.color
}

/** Graph-paper cells across a rectangle, fixed to the screen like a sheet under glass. */
export function drawPaper(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, shift = 0) {
  if (DOTS) {
    if (!DOTS.complete) { DOTS.onload = () => window.dispatchEvent(new Event('brick:redraw')); return }
    const pat = ctx.createPattern(DOTS, 'repeat')
    if (!pat) return
    pat.setTransform(new DOMMatrix().translate(((shift % DOT_GAP) + DOT_GAP) % DOT_GAP, 0))
    ctx.fillStyle = pat
    ctx.fillRect(x, y, w, h)
    return
  }
  if (!PAPER) return
  const { cell, line, major } = PAPER
  // shift slides the sheet with the content, so its lines never crawl across the bricks
  const off = ((shift % (cell * 5)) + cell * 5) % (cell * 5)
  for (let gx = x - ((x - off) % cell + cell) % cell; gx < x + w; gx += cell) {
    ctx.fillStyle = Math.round((gx - off) / cell) % 5 === 0 ? major : line
    ctx.fillRect(Math.round(gx), y, 1, h)
  }
  for (let gy = Math.ceil(y / cell) * cell; gy < y + h; gy += cell) {
    ctx.fillStyle = Math.round(gy / cell) % 5 === 0 ? major : line
    ctx.fillRect(x, Math.round(gy), w, 1)
  }
}

function rgb(color: string): [number, number, number] {
  if (color.startsWith('#')) {
    const n = parseInt(color.slice(1), 16)
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
  }
  const m = color.match(/[\d.]+/g) ?? ['0', '0', '0']
  return [Number(m[0]), Number(m[1]), Number(m[2])]
}

/** Text on a coloured brick: the same hue, much darker on a light brick, much lighter on a dark one. */
export function readableInk(color: string): string {
  const base = rgb(color)
  const [r, g, b] = base.map((v) => {
    const c = v / 255
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b
  if (lum > 0.3 || (current.tonal && lum > 0.12)) return shade(color, current.tonal ? 0.38 : 0.42)
  const m = base.map((v) => Math.round(v + (255 - v) * 0.82))
  return `rgb(${m[0]}, ${m[1]}, ${m[2]})`
}

export function alpha(color: string, a: number): string {
  const [r, g, b] = rgb(color)
  return `rgba(${r}, ${g}, ${b}, ${a})`
}

/** The same colour, a step darker — the top edge of a brick, the mortar. */
export function shade(color: string, k = 0.78): string {
  const c = rgb(color).map((v) => Math.round(v * k))
  return `rgb(${c[0]}, ${c[1]}, ${c[2]})`
}
