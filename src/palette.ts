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

/** The inks you can pick for a goal in the Classic look: its last two (violet, rose) are retired there. */
export const PICKABLE = GOAL_COLORS.slice(0, 5) as readonly string[]

/** Quieter inks for finished chapters, so they sit behind the goals. */
export const CHAPTER_COLORS = [
  '#B08968', // clay
  '#7FA39B', // sage
  '#A48BC0', // lilac
  '#C9A43A', // ochre
  '#6F8FAF', // slate
  '#C98473', // terracotta
] as const

export type ThemeKey = 'paper' | 'blocks' | 'poster' | 'riso' | 'hogan' | 'mono' | 'night'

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
  /** a fine printed grain over the background, like riso paper */
  grain?: boolean
  /** light text on a dark page */
  dark?: boolean
  /** bricks drawn as badges: a pale tint, a hairline edge, coloured text */
  badge?: boolean
  /** text for each goal ink when bricks are badges, if the look names its own */
  badgeText?: string[]
  /** the grey a goal wears when it picks the hatched option */
  hatch?: string
  /** a fine grid of dots behind everything: spacing in px and dot colour */
  dotgrid?: { gap: number; color: string }
  shadow: string
  goals: readonly string[]
  chapters: readonly string[]
}

/*
 * Paper grain: fractal noise, thresholded so only the darkest specks print,
 * in a warm grey. One 180px tile, repeated.
 */
const GRAIN = `<svg xmlns="http://www.w3.org/2000/svg" width="180" height="180"><filter id="g" x="0" y="0"><feTurbulence type="fractalNoise" baseFrequency="0.95" numOctaves="2" seed="7" stitchTiles="stitch"/><feColorMatrix values="0 0 0 0 0.32  0 0 0 0 0.3  0 0 0 0 0.28  3.2 0 0 0 -1.75"/></filter><rect width="180" height="180" filter="url(#g)" opacity="0.35"/></svg>`
/*
 * Riso ink: where the drum skipped, the paper shows through. Light specks,
 * a slightly uneven density, and a few short scratches, all in paper colour,
 * laid over a coloured surface.
 */
const RISO_INK = (() => {
  let seed = 11
  const r = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
  const streaks = Array.from({ length: 3 }, () => {
    const x = r() * 240, y = r() * 240, len = 5 + r() * 12, a = (-68 + r() * 16) * Math.PI / 180
    return `<line x1="${x.toFixed(1)}" y1="${y.toFixed(1)}" x2="${(x + Math.cos(a) * len).toFixed(1)}" y2="${(y + Math.sin(a) * len).toFixed(1)}" stroke-width="${(0.8 + r() * 0.9).toFixed(1)}" opacity="${(0.18 + r() * 0.17).toFixed(2)}"/>`
  }).join('')
  return `<svg xmlns="http://www.w3.org/2000/svg" width="240" height="240">`
    + `<filter id="s" x="0" y="0"><feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="3" stitchTiles="stitch"/><feColorMatrix values="0 0 0 0 0.97  0 0 0 0 0.96  0 0 0 0 0.94  5 0 0 0 -3.6"/></filter>`
    + `<filter id="m" x="0" y="0"><feTurbulence type="fractalNoise" baseFrequency="0.035" numOctaves="2" seed="5" stitchTiles="stitch"/><feColorMatrix values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0.9 0 0 0 -0.35"/></filter>`
    + `<filter id="d" x="0" y="0"><feTurbulence type="fractalNoise" baseFrequency="1.3" numOctaves="1" seed="9" stitchTiles="stitch"/><feColorMatrix values="0 0 0 0 0.1  0 0 0 0 0.08  0 0 0 0 0.12  2.6 0 0 0 -1.25"/></filter>`
    + `<rect width="240" height="240" filter="url(#m)" opacity="0.14"/>`
    + `<rect width="240" height="240" filter="url(#d)" opacity="0.22"/>`
    + `<rect width="240" height="240" filter="url(#s)"/>`
    + `<g stroke="#F7F5F0" stroke-linecap="round">${streaks}</g></svg>`
})()
const INK_URL = `url("data:image/svg+xml,${encodeURIComponent(RISO_INK)}")`

/* Riso stipple: dense dots that thin out, used as a mask so a colour fades in grains. */
const STIPPLE = `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200"><filter id="p" x="0" y="0"><feTurbulence type="fractalNoise" baseFrequency="1.25" numOctaves="1" seed="4" stitchTiles="stitch"/><feColorMatrix values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  3.4 0 0 0 -1.1"/></filter><rect width="200" height="200" filter="url(#p)"/></svg>`
const STIPPLE_URL = `url("data:image/svg+xml,${encodeURIComponent(STIPPLE)}")`

const GRAIN_URL = `url("data:image/svg+xml,${encodeURIComponent(GRAIN)}")`

const MONO = '"JetBrains Mono", ui-monospace, Menlo, monospace'
const INTER = 'Inter, system-ui, -apple-system, sans-serif'

export const THEMES: Record<ThemeKey, Theme> = {
  paper: {
    name: 'Classic',
    blurb: 'warm and quiet',
    bg: '#F7F6F2', ink: '#1C1B19', muted: '#8C887E', faint: '#B9B5AB',
    line: '#ECE9E2', lineStrong: '#D5D1C7', weekend: 'rgba(40, 36, 28, 0.035)',
    today: '#EF5A4C', other: '#B7B3A8', lived: '#D9D4C9', ahead: '#FFFFFF', panel: '#FFFFFF',
    sans: INTER, num: MONO, display: INTER, displayWeight: 700, displayCase: 'none', radius: 14, corner: 1,
    shadow: '0 1px 2px rgba(40, 36, 28, 0.06), 0 8px 28px rgba(40, 36, 28, 0.1)',
    // shown inks; the last two are softened (a dusty lavender and a dusty rose) in place of the loud violet and pink
    goals: ['#E1462C', '#F4A72E', '#2F7D4F', '#6B8FC4', '#303A56', '#A291C9', '#D59AA6'],
    chapters: CHAPTER_COLORS,
  },
  blocks: {
    name: 'Pastel',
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
    name: 'Sorbet',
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
    name: 'Ink',
    blurb: 'red ink, soft glow',
    bg: '#EFECE6', ink: '#B5322A', muted: '#C47A72', faint: '#D9A8A2',
    line: '#E6DED6', lineStrong: '#DCC7C0', weekend: 'rgba(181, 50, 42, 0.04)',
    today: '#B5322A', other: '#D8CFC6', lived: '#E4DCD2', ahead: '#F8F5F0', panel: '#F8F5F0',
    sans: '"Space Mono", ui-monospace, monospace', num: '"Space Mono", ui-monospace, monospace', display: '"Space Mono", monospace', displayWeight: 700, displayCase: 'uppercase', radius: 2, tonal: true, corner: 0.5,
    dotgrid: { gap: 6, color: 'rgba(110, 100, 120, 0.22)' },
    shadow: '0 1px 0 rgba(181, 50, 42, 0.25), 0 10px 26px rgba(80, 40, 30, 0.1)',
    goals: ['#F2A7B0', '#F0DE7A', '#9FD8BE', '#A9B4E8', '#7C8CC4', '#D7B6E8', '#F6C29A'],
    chapters: ['#E8CDB7', '#CBE8DA', '#DDD0EE', '#F5ECB8', '#CDD6F2', '#F5D2CC'],
  },
  hogan: {
    name: 'Grid',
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
  mono: {
    name: 'Light',
    blurb: 'quiet greys on white',
    bg: '#FAFAFA', ink: '#1F1F1F', muted: '#8E8E8E', faint: '#C2C2C2',
    line: '#EFEFEF', lineStrong: '#E6E6E6', weekend: 'rgba(0, 0, 0, 0.022)',
    today: '#CFCFCF', other: '#F0F0F0', lived: '#E9E9E9', ahead: '#FFFFFF', panel: '#FFFFFF',
    sans: INTER, num: INTER, display: INTER, displayWeight: 500, displayCase: 'none', radius: 16, corner: 0.6,
    shadow: '', badge: true, hatch: '#EFEFEF',
    // barely-there tints, like a lavender avatar or a pale blue badge: just enough to tell goals apart
    // your picks: coral, amber, green, blue, orchid, violet, pink, each on a pale tint of itself
    goals: ['#F3E7DF', '#F2EDDC', '#E3EFE6', '#E4F0FF', '#FFEEFF', '#EDEDFF', '#FFE6F4'],
    badgeText: ['#FF6251', '#FFAA00', '#77BB41', '#65A5FF', '#DA7EEF', '#B18CFE', '#ED719E'],
    // past chapters: quiet tints, a step softer than the goals
    chapters: ['#EBD6C2', '#CDE3D5', '#DCD2F0', '#EEE2B8', '#CDDDF1', '#F0D2DA'],
  },
  night: {
    name: 'Dark',
    blurb: 'quiet greys on black',
    bg: '#111111', ink: '#EDEDED', muted: '#8E8E8E', faint: '#555555',
    line: '#1D1D1D', lineStrong: '#272727', weekend: 'rgba(255, 255, 255, 0.025)',
    today: '#3F3F3F', other: '#222222', lived: '#232323', ahead: '#161616', panel: '#171717',
    sans: INTER, num: INTER, display: INTER, displayWeight: 500, displayCase: 'none', radius: 16, corner: 0.6,
    shadow: '', dark: true, badge: true, hatch: '#232323',
    // dark badges, each a deep tint with bright text of its own hue: pink, amber, green, blue, purple, lilac, rose
    // your picks: orchid, gold, green, bright blue, lavender, rust, teal
    goals: ['#3A2433', '#30281A', '#1F2E1F', '#1F2D45', '#2A2140', '#422406', '#03333F'],
    badgeText: ['#DA7CE3', '#E5BE58', '#9BD38C', '#007EFF', '#A68FEA', '#D45145', '#00C8B1'],
    chapters: ['#5A4231', '#2F4F40', '#463D6B', '#58502A', '#2F4A66', '#5E3B49'],
  },
}

// Today: a light, quiet line in each look's own colour. Text marking today uses a deeper shade of it.
const TODAY_LINE: Record<ThemeKey, string> = {
  paper: '#EFA593', // soft coral
  blocks: '#93D9A0', // mint
  poster: '#CDAEE6', // lilac
  riso: '#F2AEB6', // pink
  hogan: '#A9C2DE', // sky
  mono: '#CFCFCF', // pale grey
  night: '#4A4A4A', // dim grey
}
for (const [k, t] of Object.entries(THEMES)) t.today = TODAY_LINE[k as ThemeKey]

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
/** today's date and the Today button: the line's colour, deep enough to read */
export let TODAY_TEXT = THEMES.paper.today
export let OTHER = THEMES.paper.other
export let LIVED = THEMES.paper.lived
export let AHEAD = THEMES.paper.ahead
export let SANS = THEMES.paper.sans
export let NUM = THEMES.paper.num
export let PAPER: Theme['paper'] = undefined
let GRAINED = false
let DOTGRID: { gap: number; color: string } | null = null
const dotTiles = new Map<string, HTMLCanvasElement>()
let grainImg: HTMLImageElement | null = null
function grainTile(): HTMLImageElement {
  if (!grainImg) {
    grainImg = new Image()
    grainImg.onload = () => window.dispatchEvent(new Event('brick:redraw'))
    grainImg.src = `data:image/svg+xml,${encodeURIComponent(GRAIN)}`
  }
  return grainImg
}
export let CORNER = 1
export let OUTLINE = false
export let BADGE = false
/** the stored value for the grey-with-stripes goal option */
export const HATCH = 'HATCH'
/** pixel fonts have one weight; faking bold smears them */
let FLAT = false
export const fw = (n: number) => (FLAT ? 400 : n)
let current: Theme = THEMES.paper

/** The look as it's drawn right now, with your own shades. */
export function currentTheme(): Theme { return current }

export function themeOf(key: string | undefined): Theme {
  return THEMES[(key as ThemeKey)] ?? THEMES.paper
}

/** Switch the whole look: canvas inks, fonts and the CSS variables. */
/** Your own shades for a look: a fill and a text colour per goal slot. Empty slots keep the look's own. */
export type Tints = { goals?: (string | null)[]; text?: (string | null)[] }

export function applyTheme(key: string | undefined, tints?: Tints) {
  const base = themeOf(key)
  const t: Theme = tints
    ? {
        ...base,
        goals: base.goals.map((c, i) => tints.goals?.[i] || c),
        badgeText: base.goals.map((_, i) => tints.text?.[i] || base.badgeText?.[i] || ''),
      }
    : base
  current = t
  BG = t.bg; INK = t.ink; MUTED = t.muted; FAINT = t.faint
  LINE = t.line; LINE_STRONG = t.lineStrong; WEEKEND = t.weekend
  TODAY = t.today; TODAY_TEXT = t.dark ? mix(t.today, t.ink, 0.55) : shade(t.today, 0.62); OTHER = t.other; LIVED = t.lived; AHEAD = t.ahead
  SANS = t.sans; NUM = t.num; PAPER = t.paper; GRAINED = !!t.grain; DOTGRID = t.dotgrid ?? null; CORNER = t.corner; OUTLINE = !!t.outline; BADGE = !!t.badge; FLAT = t.displayWeight === 400 && t.sans.includes('DotGothic')
  const root = document.documentElement
  root.dataset.theme = key && key in THEMES ? key : 'paper'
  const css: Record<string, string> = {
    '--bg': t.bg, '--ink': t.ink, '--muted': t.muted, '--faint': t.faint, '--line': t.line,
    '--line-strong': t.lineStrong, '--panel': t.panel, '--today': t.dark ? mix(t.today, t.ink, 0.55) : shade(t.today, 0.62), '--today-line': t.today, '--lived': t.lived,
    '--ahead': t.ahead, '--sans': t.sans, '--num': t.num, '--display': t.display,
    '--display-weight': String(t.displayWeight), '--display-case': t.displayCase,
    '--radius': `${t.radius}px`, '--shadow': t.shadow,
    '--grain': t.grain ? GRAIN_URL : 'none',
    '--ink-texture': t.grain ? INK_URL : 'none',
    '--stipple': STIPPLE_URL,
    '--paper': surface(t),
  }
  for (const [k, v] of Object.entries(css)) root.style.setProperty(k, v)
  root.style.colorScheme = t.dark ? 'dark' : 'light'
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', t.bg)
}

/** A look's background as CSS: its colour plus its texture (graph paper, dots, grain). */
export function surface(t: Theme): string {
  return t.paper
      ? `linear-gradient(${t.paper.line} 1px, transparent 1px) 0 0 / ${t.paper.cell}px ${t.paper.cell}px, linear-gradient(90deg, ${t.paper.line} 1px, transparent 1px) 0 0 / ${t.paper.cell}px ${t.paper.cell}px, ${t.bg}`
      : t.dotgrid
        ? `radial-gradient(circle at 1px 1px, ${t.dotgrid.color} 0.6px, transparent 0.9px) 0 0 / ${t.dotgrid.gap}px ${t.dotgrid.gap}px, ${t.bg}`
        : t.grain
          ? `${GRAIN_URL} 0 0 / 180px 180px, ${t.bg}`
          : t.bg
}

/** A stored (Paper) goal or chapter colour, in the current look. */
export function themed(hex: string): string {
  if (hex === HATCH) return current.hatch ?? current.lived
  const up = hex.toUpperCase()
  const g = GOAL_COLORS.findIndex((c) => c === up)
  if (g >= 0) return current.goals[g] ?? hex
  const c = CHAPTER_COLORS.findIndex((x) => x === up)
  if (c >= 0) return current.chapters[c] ?? hex
  return hex
}

/** A stored (Paper) goal or chapter colour, as it shows in a given look (not only the current one). */
export function inLook(hex: string, t: Theme): string {
  if (hex === HATCH) return t.hatch ?? t.lived
  const up = hex.toUpperCase()
  const g = GOAL_COLORS.findIndex((c) => c === up)
  if (g >= 0) return t.goals[g] ?? hex
  const c = CHAPTER_COLORS.findIndex((x) => x === up)
  if (c >= 0) return t.chapters[c] ?? hex
  return hex
}

/** The base colour an item wears in a look: its own pick for that look, else its default. */
export function baseIn(item: { color: string; looks?: Record<string, string> }, look: string): string {
  return item.looks?.[look] ?? item.color
}

/** Graph-paper cells across a rectangle, fixed to the screen like a sheet under glass. */
export function drawPaper(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, shift = 0, fit?: { cell: number; every: number; top?: number }) {
  if (DOTGRID) {
    const { gap, color } = DOTGRID
    const key = `${gap}|${color}`
    let tile = dotTiles.get(key)
    if (!tile) {
      tile = document.createElement('canvas')
      tile.width = tile.height = gap
      const t = tile.getContext('2d')!
      t.fillStyle = color
      t.fillRect(0.5, 0.5, 1, 1)
      dotTiles.set(key, tile)
    }
    const pat = ctx.createPattern(tile, 'repeat')
    if (!pat) return
    pat.setTransform(new DOMMatrix().translate(((shift % gap) + gap) % gap, 0))
    ctx.fillStyle = pat
    ctx.fillRect(x, y, w, h)
    return
  }
  if (GRAINED) {
    const img = grainTile()
    if (!img.complete) return
    const pat = ctx.createPattern(img, 'repeat')
    if (!pat) return
    pat.setTransform(new DOMMatrix().translate(((shift % 180) + 180) % 180, 0))
    // on the calendar the grain sits behind a lot of lines and fills: keep it quieter there
    ctx.save()
    ctx.globalAlpha = 0.45
    ctx.fillStyle = pat
    ctx.fillRect(x, y, w, h)
    ctx.restore()
    return
  }
  if (!PAPER) return
  const { line, major } = PAPER
  // fit: a cell size and how many cells make one calendar column, so the squares meet the grid
  const cell = fit?.cell ?? PAPER.cell
  const every = fit?.every ?? 5
  const period = cell * every
  // shift slides the sheet with the content, so its lines never crawl across the bricks
  const off = ((shift % period) + period) % period
  const start = x - (((x - off) % cell) + cell) % cell
  for (let gx = start; gx < x + w; gx += cell) {
    const k = Math.round((gx - off) / cell)
    ctx.fillStyle = ((k % every) + every) % every === 0 ? major : line
    ctx.fillRect(Math.round(gx), y, 1, h)
  }
  const top = fit?.top ?? 0
  for (let gy = top + Math.ceil((y - top) / cell) * cell; gy < y + h; gy += cell) {
    const k = Math.round((gy - top) / cell)
    ctx.fillStyle = k % every === 0 ? major : line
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

function hsl(color: string): [number, number, number] {
  const [r, g, b] = rgb(color).map((v) => v / 255)
  const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2
  if (max === min) return [0, 0, l]
  const d = max - min
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min)
  const h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4
  return [h * 60, s, l]
}
const css = (h: number, s: number, l: number) => `hsl(${h.toFixed(0)} ${(s * 100).toFixed(0)}% ${(l * 100).toFixed(0)}%)`

/** A badge made from a pale tint, like a "Pro" label: the tint, a hairline edge and text in a deeper shade of the same hue. */
export function badgeOf(fill: string): { line: string; text: string } {
  const own = current.goals.findIndex((c) => c.toUpperCase() === fill.toUpperCase())
  if (current.badgeText && own >= 0 && current.badgeText[own]) {
    const text = current.badgeText[own]
    return { line: mix(fill, text, 0.22), text }
  }
  const [h, s0, l0] = hsl(fill)
  const grey = s0 < 0.06
  const dark = l0 < 0.4
  const s = grey ? 0 : Math.max(0.4, s0)
  // bright, clear text in the goal's hue, like a "Pro" badge
  return dark
    ? { line: grey ? 'hsl(0 0% 24%)' : css(h, Math.max(0.35, s * 0.6), 0.3), text: grey ? 'hsl(0 0% 82%)' : css(h, 0.85, 0.74) }
    : { line: grey ? 'hsl(0 0% 86%)' : css(h, Math.max(0.45, s * 0.8), 0.82), text: grey ? 'hsl(0 0% 30%)' : css(h, 0.7, 0.48) }
}

/** Two colours mixed, k of the way from a to b. */
export function mix(a: string, b: string, k: number): string {
  const x = rgb(a), y = rgb(b)
  const c = x.map((v, i) => Math.round(v + (y[i] - v) * k))
  return `rgb(${c[0]}, ${c[1]}, ${c[2]})`
}

/** The same colour, a step darker — the top edge of a brick, the mortar. */
export function shade(color: string, k = 0.78): string {
  const c = rgb(color).map((v) => Math.round(v * k))
  return `rgb(${c[0]}, ${c[1]}, ${c[2]})`
}
