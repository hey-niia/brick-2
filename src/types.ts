export type Goal = {
  id: string
  title: string
  color: string
  /** a colour picked in one look stays in that look: look → base (Paper) colour */
  looks?: Record<string, string>
  /** ms of the day the goal is due */
  deadline?: number
  /** shown with stripes (the grey hatched option); set for display, not stored */
  hatch?: boolean
  createdAt: number
}

export type Brick = {
  id: string
  /** null = not toward any goal; it lands in "Everything else" */
  goalId: string | null
  /** what was typed or said */
  text: string
  /** the short label shown on the timeline */
  bit: string
  /** 1–8, weighed by commitment */
  weight: number
  start: number
  minutes: number
  theme?: string | null
  createdAt: number
  sample?: boolean
}

/**
 * A finished stretch of your life: a business, a job, a degree, a city.
 * Given either as ages (resolved against your birthday) or as dates.
 */
export type Chapter = {
  id: string
  title: string
  color: string
  looks?: Record<string, string>
  note?: string
  fromAge?: number
  toAge?: number
  /** ms, when given as dates */
  from?: number
  to?: number
}

export type ChapterDraft = Omit<Chapter, 'id' | 'color'>

export type Settings = {
  /** YYYY-MM-DD, used for the life view */
  birth: string | null
  lifespan: number
  /** the look: paper, blocks, poster, riso, hogan */
  theme?: string
  /** your own goal shades per look (Light and Dark): fill and text per slot */
  tints?: Record<string, { goals?: (string | null)[]; text?: (string | null)[] }>
  /** show goal deadlines and step dates all the time, not only on hover */
  showDates?: boolean
}

/** A step toward a goal. Ticking it off lays it on the timeline as a brick. */
export type Task = {
  id: string
  /** '' for a loose step, jotted anywhere on the checklist and not yet under a goal */
  goalId: string
  /** where a loose step sits on the checklist, px */
  pos?: { x: number; y: number }
  title: string
  createdAt: number
  /** ms when it was done */
  done?: number
  /** the brick it became */
  brickId?: string
  /** ms of the day it's planned for, when added from the calendar */
  due?: number
  /** ms when it was ticked off; it stays in view for the rest of that day */
  tickedAt?: number
}

export type State = {
  goals: Goal[]
  bricks: Brick[]
  chapters: Chapter[]
  tasks: Task[]
  settings: Settings
}

export type Draft = Omit<Brick, 'id' | 'createdAt'>
