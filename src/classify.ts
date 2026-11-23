import type { Draft, Goal } from './types'
import { localStamp, parseStamp } from './time'
import { parseNote } from './parse'

type Reply = { bricks: { goalId: string | null; weight: number; bit: string; theme: string | null; start: string; minutes: number }[] }

/** Ask the model; if it is not there, fall back to the rules. */
export async function classify(text: string, goals: Goal[]): Promise<{ drafts: Draft[]; ai: boolean }> {
  const now = Date.now()
  try {
    const res = await fetch('/api/log', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text, goals: goals.map((g) => ({ id: g.id, title: g.title })), now: localStamp(now) }),
    })
    if (!res.ok) throw new Error(String(res.status))
    const data = (await res.json()) as Reply
    return {
      ai: true,
      drafts: data.bricks.map((b) => ({ ...b, text, start: parseStamp(b.start) })),
    }
  } catch {
    return { ai: false, drafts: parseNote(text, goals, now) }
  }
}
