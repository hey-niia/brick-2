import type { State } from './types'
import { GOAL_COLORS } from './palette'

/**
 * The public demo (built with VITE_DEMO=1 for the website): no server, no Claude,
 * everything stays in the visitor's browser. It opens on three goals and an
 * empty checklist, ready to be clicked through.
 */
export const DEMO = import.meta.env.VITE_DEMO === '1'

export function demoState(now = Date.now()): State {
  const goals = ['Speak Spanish', 'Run a marathon', 'Launch my studio'].map((title, i) => ({
    id: `d-${i + 1}`,
    title,
    color: GOAL_COLORS[[0, 1, 3][i]], // red, yellow, blue
    createdAt: now,
  }))
  return { goals, bricks: [], chapters: [], tasks: [], settings: { birth: null, lifespan: 80, theme: 'mono' } } // opens in the lightest look
}
