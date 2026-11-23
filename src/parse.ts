import type { ChapterDraft, Draft, Goal } from './types'
import { DAY, HOUR, startOfDay } from './time'

/**
 * The offline fallback: no model, just a few rules. It finds the day and the
 * part of the day, guesses the goal by word stems, and calls everything one
 * brick unless the note sounds like a step that cannot be walked back.
 */
const PARTS: [RegExp, number][] = [
  [/\b(early morning|at dawn)\b|зранку рано/i, 7],
  [/\bmorning\b|вранці|зранку|ранок/i, 9],
  [/\b(lunch|noon|midday)\b|обід/i, 12.5],
  [/\bafternoon\b|після обіду|вдень/i, 14],
  [/\b(evening|tonight)\b|ввечері|вечір/i, 19],
  [/\bnight\b|вночі|ніч/i, 22],
]
const WEEKDAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday']
/** Ukrainian weekday stems, Sunday first, matching any case ending: неділю, понеділка, середу… */
const WEEKDAYS_UK = ['неділ', 'понеділ', 'вівтор', 'серед', 'четвер', 'п.ятниц', 'субот']
const WEEKEND = /\b(?:on the |this |last |over the )?weekend\b|на вихідних|у вихідні|в вихідні|минулих вихідних|вихідними/i
const BIG = /\b(appl(y|ied)|sent|submitted|signed|paid|booked|registered|passed|published|launched|shipped)\b|подала|відправила|підписала|оплатила/i

function stems(s: string): string[] {
  return s.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w.length >= 4).map((w) => w.slice(0, 5))
}

const TIME_LEAD = /^(?:and\s+|then\s+|also\s+)?(?:(?:this|yesterday|today|tomorrow|in the|on)\s+(?:morning|afternoon|evening|night|monday|tuesday|wednesday|thursday|friday|saturday|sunday)|yesterday|today|tonight|this morning|at lunch|after lunch|at \d{1,2}(?::\d{2})?\s*(?:am|pm)?|(?:on the |this |last |over the )?weekend|на вихідних|у вихідні|в вихідні|минулих вихідних|вчора(?:\s+\S+)?|сьогодні|зранку|вранці|ввечері)[\s,:]*/i

/** Day and part-of-day words that can open a sentence: "on Saturday", "у середу", "morning". */
const LEAD_WORD = /^(?:(?:on|this|last|in the|у|в|на|минулої|минулого|минулу)\s+)?(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday|morning|afternoon|evening|night|понеділ\S*|вівтор\S*|серед\S*|середу|четвер\S*|п.ятниц\S*|субот\S*|неділ\S*|ранку|вранці|зранку|ввечері|вдень)[\s,:]*/i

/** "This morning I applied for a job, and yesterday evening I ran" → two notes. */
export function parseNote(text: string, goals: Goal[], now = Date.now()): Draft[] {
  const parts = text
    .split(/\s*(?:[,;.]\s*(?:and\s+)?|\s+and\s+|\s+then\s+)(?=(?:this|yesterday|today|tonight|in the|on|at|later|after|вчора|сьогодні|зранку|ввечері)\b)/i)
    .map((p) => p.trim())
    .filter(Boolean)
  return parts.map((p) => ({ ...parseLocally(p, goals, now), text }))
}

function minutesIn(text: string): number {
  const h = /(\d+(?:\.\d+)?)\s*(?:h|hours?|год)/i.exec(text)
  const m = /(\d+)\s*(?:m|min|mins|minutes?|хв)/i.exec(text)
  const total = (h ? +h[1] * 60 : 0) + (m ? +m[1] : 0)
  return total ? Math.max(10, Math.min(720, Math.round(total))) : 60
}

export function parseLocally(text: string, goals: Goal[], now = Date.now()): Draft {
  const lower = text.toLowerCase()
  let day = startOfDay(now)
  if (/day before yesterday|позавчора/.test(lower)) day -= 2 * DAY
  else if (/yesterday|вчора/.test(lower)) day -= DAY
  else if (WEEKEND.test(lower)) {
    // the weekend just gone, or this one if it's the weekend now: its Saturday
    const wd = new Date(now).getDay()
    day -= (wd === 6 ? 0 : wd === 0 ? 1 : wd + 1) * DAY
  } else {
    let w = WEEKDAYS.findIndex((d) => lower.includes(d))
    if (w < 0) w = WEEKDAYS_UK.findIndex((d) => new RegExp(d).test(lower))
    if (w >= 0) day -= (((new Date(now).getDay() - w) + 7) % 7 || (/last|минул/.test(lower) ? 7 : 0)) * DAY
    else if (/last week|минулого тижня/.test(lower)) day -= 7 * DAY
  }

  let hour: number | null = null
  const clock = /\bat (\d{1,2})(?::(\d{2}))?\s*(am|pm)?\b/i.exec(text) ?? /\b(\d{1,2}):(\d{2})\b/.exec(text)
  if (clock) {
    let h = +clock[1]
    if (clock[3]?.toLowerCase() === 'pm' && h < 12) h += 12
    hour = h + (clock[2] ? +clock[2] / 60 : 0)
  } else {
    for (const [re, h] of PARTS) if (re.test(text)) { hour = h; break }
  }

  const minutes = minutesIn(text)
  const start = hour === null
    ? (day === startOfDay(now) ? now - minutes * 60_000 : day + 12 * HOUR)
    : day + hour * HOUR

  const words = new Set(stems(text))
  let goalId: string | null = null
  let best = 0
  for (const g of goals) {
    const hits = stems(g.title).filter((s) => words.has(s)).length
    if (hits > best) { best = hits; goalId = g.id }
  }
  if (!goalId && /\b(job|interview|portfolio|cv|resume|recruiter)\b|робот|співбесід/i.test(text)) {
    goalId = goals.find((g) => /job|work|career|робот/i.test(g.title))?.id ?? null
  }

  let lead = text.trim()
  for (let i = 0; i < 4; i++) {
    const next = lead.replace(TIME_LEAD, '').replace(LEAD_WORD, '')
    if (next === lead) break
    lead = next
  }
  const bit = lead.replace(/^i\s+(?:did\s+|was\s+|have\s+|had\s+)?/i, '').replace(/[.!]+$/, '')
  return {
    goalId,
    text,
    bit: bit.charAt(0).toUpperCase() + bit.slice(1, 60),
    weight: BIG.test(text) ? 5 : 1,
    start,
    minutes,
    theme: goalId ? null : 'other',
  }
}

/**
 * "From the age of 24 till 32 I was doing a business called Leap",
 * "I lived in Lisbon from 2016 to 2019", "з 24 до 32 років мала бізнес Leap".
 * A stretch of the past with a start and an end becomes a chapter.
 */
export function parseChapter(text: string): ChapterDraft | null {
  const T = '(?:till|until|to|through|and|-|–|—|до|по)'
  const years = new RegExp(`(?:from|between|in|з|із|від)?\\s*(\\d{4})\\s*${T}\\s*(\\d{4})`, 'i').exec(text)
  const ages = years ? null : new RegExp(`(?:from|between|з|із|від)\\s+(?:the\\s+)?(?:age\\s+(?:of\\s+)?)?(\\d{1,3})\\s*${T}\\s*(?:the\\s+age\\s+of\\s+)?(\\d{1,3})`, 'i').exec(text)
  if (!years && !ages) return null

  const called = /(?:called|named|під назвою|названий|називався)\s+["“«]?([^"”».,;]+)/i.exec(text)
  const quoted = /["“«]([^"”»]+)["”»]/.exec(text)
  let title = (called?.[1] ?? quoted?.[1] ?? '').trim()
  if (!title) {
    title = text
      .replace(years?.[0] ?? ages?.[0] ?? '', '')
      .replace(/\b(years? old|years?|років|роки)\b/gi, '')
      .replace(/^[\s,]*(i\s+(was|did|had|ran|worked|lived|studied)\s+)?/i, '')
      .replace(/^(doing|running|working (on|at)|living in|studying)\s+/i, '')
      .replace(/^(in|at|on)\s+/i, '')
      .replace(/[.!]+$/, '')
      .trim()
  }
  title = title.charAt(0).toUpperCase() + title.slice(1, 40)
  if (!title) return null

  if (years) {
    const a = +years[1]
    const b = +years[2]
    if (b < a || a < 1900) return null
    return { title, note: text, from: new Date(a, 0, 1).getTime(), to: new Date(b + 1, 0, 1).getTime() }
  }
  const a = +ages![1]
  const b = +ages![2]
  if (b <= a || b > 120) return null
  return { title, note: text, fromAge: a, toAge: b }
}
