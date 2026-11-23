export type Goal = {
  id: string
  title: string
  color: string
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

export type Settings = {
  /** YYYY-MM-DD, used for the life view */
  birth: string | null
  lifespan: number
}

export type State = {
  goals: Goal[]
  bricks: Brick[]
  settings: Settings
}

export type Draft = Omit<Brick, 'id' | 'createdAt'>
