import type { Chapter } from './types'

export const HOUR = 3_600_000
export const DAY = 86_400_000
export const YEAR_DAYS = 365.2425

export function startOfDay(t: number): number {
  const d = new Date(t)
  d.setHours(0, 0, 0, 0)
  return d.getTime()
}

export function addDays(t: number, n: number): number {
  const d = new Date(t)
  d.setDate(d.getDate() + n)
  return d.getTime()
}

export type Unit = 'day' | 'week' | 'month' | 'quarter' | 'year'
export const UNIT_DAYS: Record<Unit, number> = { day: 1, week: 7, month: 30.44, quarter: 91.3, year: YEAR_DAYS }
export const UNITS: Unit[] = ['day', 'week', 'month', 'quarter', 'year']

export function unitStart(t: number, u: Unit): number {
  const d = new Date(t)
  d.setHours(0, 0, 0, 0)
  if (u === 'week') d.setDate(d.getDate() - ((d.getDay() + 6) % 7))
  if (u === 'month') d.setDate(1)
  if (u === 'quarter') d.setMonth(d.getMonth() - (d.getMonth() % 3), 1)
  if (u === 'year') d.setMonth(0, 1)
  return d.getTime()
}

export function unitNext(t: number, u: Unit): number {
  const d = new Date(t)
  if (u === 'day') d.setDate(d.getDate() + 1)
  if (u === 'week') d.setDate(d.getDate() + 7)
  if (u === 'month') d.setMonth(d.getMonth() + 1)
  if (u === 'quarter') d.setMonth(d.getMonth() + 3)
  if (u === 'year') d.setFullYear(d.getFullYear() + 1)
  return d.getTime()
}

const pad = (n: number) => String(n).padStart(2, '0')

/** "2026-11-23T14:05" in the viewer's own clock. */
export function localStamp(t: number): string {
  const d = new Date(t)
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

export function parseStamp(s: string): number {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(s)
  if (!m) return Date.now()
  return new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]).getTime()
}

export function birthTime(birth: string | null): number | null {
  if (!birth) return null
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(birth)
  return m ? new Date(+m[1], +m[2] - 1, +m[3]).getTime() : null
}

/** A chapter's real start and end, or null when it is in ages and there is no birthday yet. */
export function chapterSpan(c: Chapter, birth: number | null): { from: number; to: number } | null {
  if (c.from !== undefined && c.to !== undefined) return { from: c.from, to: c.to }
  if (c.fromAge === undefined || c.toAge === undefined || birth === null) return null
  const at = (age: number) => {
    const d = new Date(birth)
    d.setFullYear(d.getFullYear() + age)
    return d.getTime()
  }
  return { from: at(c.fromAge), to: at(c.toAge) }
}

export function chapterLabel(c: Chapter): string {
  if (c.fromAge !== undefined && c.toAge !== undefined) return `age ${c.fromAge}–${c.toAge}`
  if (c.from !== undefined && c.to !== undefined) {
    const a = new Date(c.from).getFullYear()
    const b = new Date(c.to - 1).getFullYear()
    return a === b ? String(a) : `${a}–${b}`
  }
  return ''
}

export function whenLabel(t: number): string {
  const d = new Date(t)
  const today = startOfDay(Date.now())
  const day = startOfDay(t)
  const time = d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })
  if (day === today) return `today, ${time}`
  if (day === addDays(today, -1)) return `yesterday, ${time}`
  const sameYear = d.getFullYear() === new Date().getFullYear()
  return `${d.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short', year: sameYear ? undefined : 'numeric' })}, ${time}`
}
