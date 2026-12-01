import { useState } from 'react'

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/**
 * A birthday as three plain pickers: day, month, year. (A date input shows up
 * as an empty grey box on iPhones until you tap it, and is slow for a year
 * decades back.) Reports YYYY-MM-DD once all three are chosen.
 */
export function BirthPicker({ value, onChange }: { value: string | null; onChange(v: string | null): void }) {
  const [y0, m0, d0] = value ? value.split('-').map(Number) : [0, 0, 0]
  const [parts, setParts] = useState({ y: y0 || 0, m: m0 || 0, d: d0 || 0 })
  const thisYear = new Date().getFullYear()
  const days = parts.y && parts.m ? new Date(parts.y, parts.m, 0).getDate() : 31

  const set = (patch: Partial<typeof parts>) => {
    const next = { ...parts, ...patch }
    // a day past the month's end (31 Feb) slides back to its last day
    if (next.y && next.m && next.d) next.d = Math.min(next.d, new Date(next.y, next.m, 0).getDate())
    setParts(next)
    if (next.y && next.m && next.d) onChange(`${next.y}-${String(next.m).padStart(2, '0')}-${String(next.d).padStart(2, '0')}`)
  }

  return (
    <span className="birth-picker">
      <select aria-label="Day" value={parts.d || ''} onChange={(e) => set({ d: Number(e.target.value) })}>
        <option value="" disabled>Day</option>
        {Array.from({ length: days }, (_, i) => i + 1).map((d) => <option key={d} value={d}>{d}</option>)}
      </select>
      <select aria-label="Month" value={parts.m || ''} onChange={(e) => set({ m: Number(e.target.value) })}>
        <option value="" disabled>Month</option>
        {MONTHS.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}
      </select>
      <select aria-label="Year" value={parts.y || ''} onChange={(e) => set({ y: Number(e.target.value) })}>
        <option value="" disabled>Year</option>
        {Array.from({ length: 111 }, (_, i) => thisYear - i).map((y) => <option key={y} value={y}>{y}</option>)}
      </select>
    </span>
  )
}
