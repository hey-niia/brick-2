/*
 * The thinking half of Brick 2: a sentence in, bricks on the timeline out.
 *
 * Kept apart from any server so express (on a laptop) and the Vercel
 * functions in /api share one copy of the prompt.
 */
import Anthropic from '@anthropic-ai/sdk'

const key = process.env.ANTHROPIC_API_KEY
const usable = key && key.startsWith('sk-ant-') && key.length > 24
const client = usable ? new Anthropic({ apiKey: key }) : null
const MODEL = 'claude-opus-5-5'

async function askJSON({ system, user, maxTokens = 8000 }) {
  const msg = await client.beta.messages.create({
    model: MODEL,
    max_tokens: maxTokens,
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    output_config: { effort: 'low' },
    system,
    messages: [{ role: 'user', content: user }],
  })
  if (msg.stop_reason === 'refusal') throw new Error('refused')
  if (msg.stop_reason === 'max_tokens') throw new Error(`reply cut off at ${maxTokens} tokens`)
  const text = msg.content.filter((c) => c.type === 'text').map((c) => c.text).join('')
  const open = text.indexOf('{')
  const close = text.lastIndexOf('}')
  if (open < 0 || close <= open) throw new Error(`no JSON in reply: ${text.slice(0, 120)}`)
  return JSON.parse(text.slice(open, close + 1))
}

const LOG_SYSTEM = `You turn a person's note about what they did into bricks on their life timeline.
You are a TRACKER, not a coach: never give advice, never ask questions, never judge how little was done.

A note can describe one thing or several. Make one brick per distinct thing done.

A brick is weighed by commitment, not by time:
1 — learned, read, asked, looked something up
2 — a real working session, a draft, a small errand done
3 — finished something that took a chunk of the day
5 — a step that is hard to walk back: applied, signed up, paid, sent it, told someone
8 — a milestone is genuinely done

For every brick:
- goalId: the goal it plausibly moves, or null when it moves none (a normal outcome).
- weight: integer 1-8 per the rubric.
- bit: what they did, 2-6 words, past tense, in the language of the note, their own words where possible.
- theme: only when goalId is null — the recurring category, 1-2 lowercase English words
  ("admin", "friends", "rest"). null otherwise.
- start: local date-time "YYYY-MM-DDTHH:mm" when it began. Resolve relative words against Now:
  "this morning" 09:00 today, "at lunch" 12:30, "this afternoon" 14:00, "this evening"/"tonight" 19:00,
  "at night" 22:00, "yesterday" the previous day, a weekday name the most recent such day not after today,
  "last week" seven days ago. An explicit date or clock time wins. With no time at all, use Now minus minutes.
- minutes: how long it took, best estimate, 15-600; 60 when there is nothing to go on.

Return ONLY: {"bricks":[{"goalId":...,"weight":...,"bit":"...","theme":...,"start":"...","minutes":...}]}`

export const health = async () => ({ status: 200, body: { ok: true, ai: Boolean(client) } })

const STAMP = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/

export async function log(body) {
  const { text, goals, now } = body ?? {}
  if (typeof text !== 'string' || !text.trim()) return { status: 400, body: { error: 'text required' } }
  if (typeof now !== 'string' || !STAMP.test(now)) return { status: 400, body: { error: 'now required' } }
  if (!client) return { status: 503, body: { error: 'no ANTHROPIC_API_KEY' } }

  const ids = new Set((goals ?? []).map((g) => g.id))
  const list = (goals ?? []).map((g) => `- ${g.id} — ${g.title}`).join('\n') || '(no goals yet)'
  const day = new Date(`${now}:00`).toLocaleDateString('en-US', { weekday: 'long' })

  try {
    const p = await askJSON({
      system: LOG_SYSTEM,
      user: `Goals:\n${list}\n\nNow: ${now} (${day})\n\nNote:\n${text.slice(0, 2000)}`,
    })
    const bricks = (p.bricks ?? [])
      .slice(0, 12)
      .map((b) => {
        const goalId = ids.has(b.goalId) ? b.goalId : null
        return {
          goalId,
          weight: Math.max(1, Math.min(8, Math.round(Number(b.weight) || 1))),
          bit: String(b.bit ?? text).slice(0, 80),
          theme: goalId ? null : b.theme ? String(b.theme).toLowerCase().slice(0, 24) : null,
          start: STAMP.test(String(b.start)) ? b.start : now,
          minutes: Math.max(10, Math.min(720, Math.round(Number(b.minutes) || 60))),
        }
      })
    if (!bricks.length) throw new Error('no bricks')
    return { status: 200, body: { bricks } }
  } catch (err) {
    console.error('[brick] log failed:', err.message)
    return { status: 502, body: { error: 'log failed' } }
  }
}
