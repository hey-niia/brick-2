export const BG = '#F7F6F2'
export const INK = '#1C1B19'
export const MUTED = '#8C887E'
export const FAINT = '#B9B5AB'
export const LINE = '#ECE9E2'
export const LINE_STRONG = '#D5D1C7'
export const WEEKEND = 'rgba(40, 36, 28, 0.035)'
export const TODAY = '#EF5A4C'
export const OTHER = '#B7B3A8'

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

export function readableInk(hex: string): string {
  const n = parseInt(hex.slice(1), 16)
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
    const c = v / 255
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.42 ? INK : '#FFFFFF'
}

export function alpha(hex: string, a: number): string {
  const n = parseInt(hex.slice(1), 16)
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`
}

/** The same colour, a step darker — the top edge of a brick, the mortar. */
export function shade(hex: string, k = 0.78): string {
  const n = parseInt(hex.slice(1), 16)
  const c = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => Math.round(v * k))
  return `rgb(${c[0]}, ${c[1]}, ${c[2]})`
}
