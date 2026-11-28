import type { ChapterDraft, Draft, Goal } from './types'
import { localStamp, parseStamp } from './time'
import { parseChapter, parseNote } from './parse'
import { DEMO } from './demo'

type Reply = {
  bricks: { goalId: string | null; weight: number; bit: string; theme: string | null; start: string; minutes: number }[]
  chapters?: { title: string; note?: string; fromAge?: number; toAge?: number; from?: string; to?: string }[]
}

export type Sorted = { drafts: Draft[]; chapters: ChapterDraft[]; ai: boolean }

const day = (s: string) => {
  const [y, m, d] = s.split('-').map(Number)
  return new Date(y, m - 1, d).getTime()
}

/** Ask the model; if it is not there, fall back to the rules. */
export async function classify(text: string, goals: Goal[]): Promise<Sorted> {
  const now = Date.now()
  try {
    if (DEMO) throw new Error('demo: no model, the rules sort it') // never spends anyone's API key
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
      chapters: (data.chapters ?? []).map((c) => ({
        title: c.title,
        note: c.note ?? text,
        ...(c.fromAge !== undefined && c.toAge !== undefined
          ? { fromAge: c.fromAge, toAge: c.toAge }
          : { from: day(c.from!), to: day(c.to!) + 86_400_000 }),
      })),
    }
  } catch {
    const chapter = parseChapter(text)
    if (chapter) return { ai: false, drafts: [], chapters: [chapter] }
    return { ai: false, drafts: parseNote(text, goals, now), chapters: [] }
  }
}
