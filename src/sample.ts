import type { Brick, Goal, State } from './types'
import { DAY, startOfDay } from './time'

/**
 * A believable few years of somebody else's effort, so the first screen is
 * not an empty grid. Every brick carries `sample: true` and one button in
 * Settings sweeps them all away.
 */
function rng(seed: number) {
  return () => {
    seed |= 0
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

type Plan = {
  goal: Goal
  /** 0..1 chance of effort on a given day, as a function of days-ago */
  pace: (ago: number) => number
  bits: string[]
  big: string[]
}

export function sampleState(now = Date.now()): State {
  const r = rng(23)
  const today = startOfDay(now)
  const goals: Goal[] = [
    { id: 'g-job', title: 'Land a design job', color: '#E1462C', createdAt: today - 420 * DAY },
    { id: 'g-de', title: 'German to B2', color: '#303A56', createdAt: today - 1000 * DAY },
    { id: 'g-run', title: 'Run a half marathon', color: '#2F7D4F', createdAt: today - 640 * DAY },
  ]
  const plans: Plan[] = [
    {
      goal: goals[0],
      pace: (a) => (a > 420 ? 0 : a < 60 ? 0.75 : a < 200 ? 0.35 : 0.5 + 0.3 * Math.sin(a / 23)),
      bits: ['Polished the portfolio', 'Rewrote a case study', 'Researched companies', 'Prepped for interview', 'Updated CV', 'Coffee chat with a recruiter', 'Did a design exercise'],
      big: ['Applied for a job', 'Sent three applications', 'Had a final interview', 'Submitted take-home'],
    },
    {
      goal: goals[1],
      pace: (a) => (a > 1000 ? 0 : 0.45 + 0.25 * Math.sin(a / 50)),
      bits: ['Duolingo streak', 'Read a German article', 'Grammar workbook', 'Tandem call', 'Watched Tatort with subtitles', 'Vocabulary review'],
      big: ['Booked the B1 exam', 'Passed the B1 exam', 'Signed up for a course'],
    },
    {
      goal: goals[2],
      pace: (a) => (a > 640 ? 0 : a > 380 && a < 470 ? 0.05 : 0.35 + 0.25 * Math.cos(a / 31)),
      bits: ['Easy 5k', 'Intervals', 'Long run', 'Tempo run', 'Strength session', 'Stretching'],
      big: ['Registered for the race', 'Ran 18k', 'New 10k PB'],
    },
  ]
  const other = ['Taxes', 'Groceries', 'Cleaned the flat', 'Called mum', 'Doctor appointment', 'Dinner with friends', 'Fixed the bike']

  const bricks: Brick[] = []
  let n = 0
  const add = (goalId: string | null, bit: string, weight: number, start: number, minutes: number) => {
    bricks.push({ id: `s${n++}`, goalId, text: bit, bit, weight, start, minutes, createdAt: start, sample: true, theme: goalId ? null : 'life' })
  }

  for (let ago = 1100; ago >= 0; ago--) {
    const day = today - ago * DAY
    const weekend = [0, 6].includes(new Date(day).getDay())
    for (const p of plans) {
      let chance = Math.max(0, Math.min(0.95, p.pace(ago)))
      if (weekend && p.goal.id === 'g-job') chance *= 0.3
      if (r() > chance) continue
      const count = r() < 0.2 ? 2 : 1
      for (let i = 0; i < count; i++) {
        const isBig = r() < 0.06
        const bit = isBig ? p.big[Math.floor(r() * p.big.length)] : p.bits[Math.floor(r() * p.bits.length)]
        const weight = isBig ? (r() < 0.3 ? 8 : 5) : [1, 1, 1, 2, 2, 3][Math.floor(r() * 6)]
        const hour = 7 + Math.floor(r() * 14)
        add(p.goal.id, bit, weight, day + hour * 3_600_000 + Math.floor(r() * 4) * 900_000, [30, 45, 60, 90, 120][Math.floor(r() * 5)])
      }
    }
    if (r() < 0.3) add(null, other[Math.floor(r() * other.length)], r() < 0.8 ? 1 : 2, day + (9 + Math.floor(r() * 10)) * 3_600_000, 60)
  }
  // nothing from later today than now
  return {
    goals,
    bricks: bricks.filter((b) => b.start < now),
    chapters: [],
    tasks: [
      ['g-job', 'Rewrite the portfolio case study'], ['g-job', 'Message three recruiters'], ['g-job', 'Do a mock interview'],
      ['g-de', 'Finish grammar unit 12'], ['g-de', 'Book a tandem call'],
      ['g-run', 'Buy new running shoes'], ['g-run', 'Sign up for the spring half'],
    ].map(([goalId, title], i) => ({ id: `t${i}`, goalId, title, createdAt: now })),
    settings: { birth: null, lifespan: 80 },
  }
}
