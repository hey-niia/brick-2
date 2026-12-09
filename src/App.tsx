import { useEffect, useMemo, useRef, useState } from 'react'
import { BADGE, HATCH, applyTheme, badgeOf, baseIn, readableInk, themeOf, themed } from './palette'
import { LifeGrid } from './LifeGrid'
import { Timeline, presetView, type Hover, type Info, type Lane, type Pick, type Preset, type TimelineHandle } from './Timeline'
import { Composer } from './Composer'
import { BrickCard } from './BrickCard'
import { SettingsSheet } from './Settings'
import { Welcome } from './Welcome'
import { Checklist } from './Checklist'
import { CreateCard } from './CreateCard'
import { DatePicker } from './DatePicker'
import { LookMenu } from './LookMenu'
import { TintPanel } from './TintPanel'
import { PlanCard } from './PlanCard'
import { sampleState } from './sample'
import { useStore } from './store'
import { classify } from './classify'
import { chapterLabel, whenLabel } from './time'
import type { Brick, State } from './types'

const PRESETS: { key: Preset; label: string; hint: string }[] = [
  { key: 'week', label: 'Weeks', hint: '1' },
  { key: 'month', label: 'Months', hint: '2' },
  { key: 'year', label: 'Year', hint: '3' },
  { key: 'life', label: 'Life', hint: '4' },
]

type Toast = {
  text: string; ids: string[]; chapters?: string[]; task?: string; before?: State; plain?: boolean
  /** one brick just laid: offer to move it to another goal instead of Undo */
  move?: { id: string; goalId: string | null }
} | null

export default function App() {
  const [state, act, saved] = useStore()
  const tl = useRef<TimelineHandle>(null)
  const [lanes, setLanes] = useState<Lane[]>([])
  const [info, setInfo] = useState<Info>({ title: '', scale: '', inView: {} })
  const [pick, setPick] = useState<Pick | null>(null)
  const [hover, setHover] = useState<Hover>(null)
  const [toast, setToast] = useState<Toast>(null)
  const [busy, setBusy] = useState(false)
  const [sheet, setSheet] = useState(false)
  const [narrow, setNarrow] = useState(() => window.innerWidth < 720)
  const [mode, setMode] = useState<'timeline' | 'life'>(() => (location.hash === '#life' ? 'life' : 'timeline'))
  // #calendar or #life in the address opens straight there (handy for links and screenshots)
  const [view, setView] = useState<'calendar' | 'checklist'>(() => (/^#(calendar|life)/.test(location.hash) ? 'calendar' : 'checklist'))
  const [fontTick, setFontTick] = useState(0)
  const [tinting, setTinting] = useState(false)
  const [plan, setPlan] = useState<{ id: string; x: number; y: number } | null>(null)
  const [focusGoal, setFocusGoal] = useState<string | null>(null)
  const [creating, setCreating] = useState<{ t: number; lane: string; x: number; y: number } | null>(null)
  // opened straight on Life (a #life link): no fade on the way in
  const [lifeMounted, setLifeMounted] = useState(() => location.hash === '#life')
  const [lifeIn, setLifeIn] = useState(() => location.hash === '#life')

  // the look: switch the inks before anything below reads them
  const theme = state.settings.theme ?? 'paper'
  const tints = state.settings.tints?.[theme]
  const tintKey = JSON.stringify(tints ?? null)
  useMemo(() => applyTheme(theme, tints), [theme, tintKey])
  useEffect(() => {
    // canvas text can't wait for a web font by itself: load the look's fonts, then redraw
    const t = themeOf(theme)
    const want = [t.sans, t.num, t.display].map((f) => document.fonts.load(`16px ${f}`).catch(() => []))
    let live = true
    Promise.all(want).then(() => live && setFontTick((n) => n + 1))
    return () => { live = false }
  }, [theme])
  useEffect(() => {
    // a look's texture finished loading: draw again
    const on = () => setFontTick((n) => n + 1)
    window.addEventListener('brick:redraw', on)
    return () => window.removeEventListener('brick:redraw', on)
  }, [])

  // goals and chapters keep their Paper colour in storage and wear the look's version on screen
  const goals = useMemo(() => state.goals.map((g) => ({ ...g, color: themed(baseIn(g, theme)), hatch: baseIn(g, theme) === HATCH })), [state.goals, theme, tintKey])
  // previews show your own goal colours, padded with the look's palette when there are fewer than three
  const swatch = useMemo(() => [...goals.map((g) => g.color), ...themeOf(theme).goals].slice(0, 3), [goals, theme, tintKey])
  const chapters = useMemo(() => state.chapters.map((c) => ({ ...c, color: themed(baseIn(c, theme)) })), [state.chapters, theme])

  function choose(p: Preset) {
    setPick(null)
    setHover(null)
    setView('calendar')
    // Life comes straight up over the calendar, which stays where it was underneath
    if (p === 'life') { setMode('life'); return }
    setMode('timeline')
    tl.current?.preset(p)
  }

  /** Today: about four weeks around now, days wide enough for their bricks (the scale the calendar opens at) */
  function goToday() {
    setPick(null)
    setHover(null)
    setView('calendar')
    setMode('timeline')
    tl.current?.preset('week')
  }

  function openAt(t: number, zoom: 'week' | 'year') {
    setView('calendar')
    setMode('timeline')
    tl.current?.goTo(t, presetView(zoom, window.innerWidth, state.settings).ppd)
  }

  // Life fades and settles in over the calendar, and fades out before it goes
  useEffect(() => {
    if (mode === 'life') {
      setLifeMounted(true)
      // let it paint once at opacity 0, then fade in on the next frame
      const t = requestAnimationFrame(() => setLifeIn(true))
      return () => cancelAnimationFrame(t)
    }
    setLifeIn(false)
    const t = setTimeout(() => setLifeMounted(false), 420)
    return () => clearTimeout(t)
  }, [mode])

  useEffect(() => {
    const on = () => setNarrow(window.innerWidth < 720)
    window.addEventListener('resize', on)
    return () => window.removeEventListener('resize', on)
  }, [])

  const totals = useMemo(() => {
    const t: Record<string, number> = { other: 0 }
    const ids = new Set(state.goals.map((g) => g.id))
    for (const b of state.bricks) {
      const k = b.goalId && ids.has(b.goalId) ? b.goalId : 'other'
      t[k] = (t[k] ?? 0) + 1 // one thing done, one brick
    }
    return t
  }, [state.bricks, state.goals])

  // which zoom button is lit: Life in the life view, otherwise the preset whose scale we're at (give or take)
  const active: Preset | null = mode === 'life' ? 'life' : (() => {
    if (!info.ppd) return null
    for (const k of ['week', 'month', 'year'] as Preset[]) {
      const r = info.ppd / presetView(k, window.innerWidth, state.settings).ppd
      if (r > 0.8 && r < 1.25) return k
    }
    return null
  })()
  // steps with a planned day, shown on the calendar as ghost bricks
  // a loose step (no goal) with a day shows in the Everything else lane
  const planned = useMemo(() => state.tasks.filter((t) => t.due && !t.done).map((t) => ({ id: t.id, goalId: t.goalId || 'other', title: t.title, due: t.due! })), [state.tasks])
  const hasSample = useMemo(() => state.bricks.some((b) => b.sample), [state.bricks])

  // keyboard: 1–4 presets, t for today, +/- zoom
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement).tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA' || e.metaKey || e.ctrlKey) return
      const p = PRESETS.find((x) => x.hint === e.key)
      if (p) choose(p.key)
      else if (e.key === 't') goToday()
      else if (e.key === '=' || e.key === '+') tl.current?.zoomBy(1.6)
      else if (e.key === '-') tl.current?.zoomBy(1 / 1.6)
      else if (e.key === 'Escape') { setPick(null); setSheet(false) }
    }
    window.addEventListener('keydown', on)
    return () => window.removeEventListener('keydown', on)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.settings])

  useEffect(() => {
    if (!toast) return
    // a little longer when it asks where the brick belongs
    const t = setTimeout(() => setToast(null), toast.move ? 9000 : 6000)
    return () => clearTimeout(t)
  }, [toast])

  async function submit(text: string) {
    setBusy(true)
    setPick(null)
    const { drafts, chapters, ai } = await classify(text, state.goals)
    setBusy(false)
    const told = act.addChapters(chapters)
    if (told.length && !drafts.length) {
      // a stretch of the past: show it where it lives, on the life grid
      setMode('life')
      const needsBirth = told.some((c) => c.fromAge !== undefined) && !state.settings.birth
      setToast({
        text: `Chapter added: ${told.map((c) => `${c.title}, ${chapterLabel(c)}`).join('; ')}${needsBirth ? ' · add your birthday to place it' : ''}${ai ? '' : ' · offline guess'}`,
        ids: [],
        chapters: told.map((c) => c.id),
      })
      return true
    }
    const made = act.lay(drafts)
    if (!made.length) return true
    const first = made.reduce((a, b) => (b.start < a.start ? b : a), made[0])
    // bring the brick into view if it is off-screen, keep the zoom
    const v = tl.current?.view()
    if (v) {
      const right = v.left + (window.innerWidth / v.ppd) * 86_400_000
      if (first.start < v.left || first.start > right) tl.current?.goTo(first.start)
    }
    setTimeout(() => tl.current?.flash(made.map((m) => m.id)), 60)
    const weight = made.length
    const goal = state.goals.find((g) => g.id === first.goalId)
    const what = made.length > 1
      ? `${made.length} things`
      : `${goal ? `toward ${goal.title}` : 'to everything else'} · ${whenLabel(first.start)}`
    // one brick: the goal it went to is shown as a switch below, so the text just says when
    const single = made.length === 1 && !told.length
    setToast({
      text: single
        ? `Brick laid · ${whenLabel(first.start)}${ai ? '' : ' · offline guess'}`
        : `${weight} brick${weight === 1 ? '' : 's'} laid ${what}${ai ? '' : ' · offline guess'}`,
      ids: made.map((m) => m.id),
      chapters: told.map((c) => c.id),
      ...(single ? { move: { id: first.id, goalId: first.goalId } } : {}),
    })
    return true
  }

  const goalOf = (b: Brick) => goals.find((g) => g.id === b.goalId)
  const picked = pick && state.bricks.find((b) => b.id === pick.brick.id)

  return (
    <div className="app">
      <Timeline
        ref={tl}
        goals={goals}
        bricks={state.bricks}
        planned={planned}
        chapters={chapters}
        settings={state.settings}
        look={`${theme}:${fontTick}:${tintKey}`}
        asleep={view === 'checklist' || (mode === 'life' && lifeIn)}
        bottomPad={narrow ? 150 : 96}
        onLanes={setLanes}
        onInfo={setInfo}
        onPick={setPick}
        onCreate={(c) => { setHover(null); setPlan(null); setCreating(c) }}
        onPlan={(id, x, y) => { setHover(null); setCreating(null); setPlan({ id, x, y }) }}
        onMovePlan={(id, due) => { setPlan(null); act.setDue(id, due) }}
        marker={creating ? { t: creating.t, lane: creating.lane } : null}
        onHover={setHover}
        onZoomedOut={() => { setPick(null); setHover(null); setMode('life') }}
      />

      {lifeMounted && (
        <div className={`life-fade ${lifeIn ? 'in' : ''}`}>
        <LifeGrid
          goals={goals}
          chapters={chapters}
          bricks={state.bricks}
          settings={state.settings}
          bottomPad={narrow ? 150 : 96}
          onOpen={openAt}
          onBirth={(birth) => act.settings({ birth })}
          onLifespan={(lifespan) => act.settings({ lifespan })}
        />
        </div>
      )}

      <header className="top">
        <div className="seg view-switch" role="tablist" aria-label="View">
          <button role="tab" aria-selected={view === 'checklist'} className={view === 'checklist' ? 'on' : ''} onClick={() => { setView('checklist'); setPick(null); setHover(null) }}>
            Checklist
          </button>
          <button role="tab" aria-selected={view === 'calendar'} className={view === 'calendar' ? 'on' : ''} onClick={() => setView('calendar')}>Calendar</button>
        </div>
        {view === 'calendar' ? (
          <div className="title">
            <h1>{mode === 'life' ? (narrow ? 'Life' : 'Your life in weeks') : info.title}</h1>
            <span className="scale">{mode === 'life' ? 'one column per year' : info.scale}</span>
          </div>
        ) : <span className="title-gap" />}
        <div className="top-right">
          <LookMenu theme={theme} swatch={swatch} onPick={(k) => act.settings({ theme: k })} />
          {hasSample && (
            <button className="pill ghost" onClick={() => setSheet(true)} title="These bricks are made up">
              Sample data
            </button>
          )}
          <button className="icon" onClick={() => setSheet(true)} aria-label="Goals and settings">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" /></svg>
          </button>
        </div>
      </header>

      {view === 'calendar' && mode === 'timeline' && lanes.map((l) => (
        <div
          key={l.key}
          className={`lane-label ${l.key !== 'other' ? 'opens' : ''}`}
          style={{ top: l.top + 7 }}
          title={l.key !== 'other' ? `Open ${l.title} in the checklist` : undefined}
          onClick={l.key !== 'other' ? () => { setPick(null); setHover(null); setCreating(null); setFocusGoal(l.key); setView('checklist') } : undefined}
        >
          <span className="dot" style={{ background: BADGE && l.key !== 'other' ? badgeOf(l.color).text : l.color }} />
          <span className="lane-title" style={BADGE && l.key !== 'other' ? { color: badgeOf(l.color).text } : undefined}>{l.title}</span>
          {l.key !== 'other' && (() => {
            const g = goals.find((x) => x.id === l.key)
            return (
              <span className={`lane-deadline ${g?.deadline ? 'set' : ''}`} onClick={(e) => e.stopPropagation()}>
                <DatePicker
                  day={g?.deadline ? g.deadline : null}
                  onPick={(d) => act.setDeadline(l.key, d)}
                  onClear={() => act.setDeadline(l.key, null)}
                  empty="+ deadline"
                  prefix="due"
                  label={`Deadline for ${l.title}`}
                />
              </span>
            )
          })()}
        </div>
      ))}

      {state.goals.length === 0 && (
        <Welcome
          onStart={(gs) => gs.forEach(act.saveGoal)}
          onSample={() => act.replace({ ...sampleState(), settings: state.settings })}
        />
      )}

      {view === 'calendar' && mode === 'timeline' && hover && (
        <div className="tip" style={{ left: hover.x, top: hover.y }}>
          <b>{hover.lines[1]}</b>
          <span>{hover.lines[0]}</span>
          <span className="muted">{hover.lines[2]}</span>
        </div>
      )}

      {creating && view === 'calendar' && mode === 'timeline' && (
        <CreateCard
          {...creating}
          at={creating.t}
          goals={goals}
          onClose={() => setCreating(null)}
          onBrick={(title, goalId, at) => {
            const made = act.lay([{ goalId, text: title, bit: title, weight: 1, start: at, minutes: 60 }])
            setTimeout(() => tl.current?.flash(made.map((m) => m.id)), 60)
          }}
          onStep={(title, goalId, due) => {
            act.addTask(goalId, title, due)
            const g = goals.find((x) => x.id === goalId)
            setToast({ text: `Added to ${g?.title ?? 'the checklist'}`, ids: [], plain: true })
          }}
        />
      )}

      {plan && view === 'calendar' && (() => {
        const t = state.tasks.find((x) => x.id === plan.id)
        if (!t) return null
        return (
          <PlanCard
            task={t}
            goal={goals.find((g) => g.id === t.goalId)}
            x={plan.x}
            y={plan.y}
            onEdit={(title) => act.editTask(t.id, title)}
            onDue={(d) => act.setDue(t.id, d)}
            onDone={() => { act.toggleTask(t.id); setPlan(null) }}
            onRemove={() => { act.dropTask(t.id); setPlan(null) }}
            onClose={() => setPlan(null)}
          />
        )
      })()}

      {picked && pick && (
        <BrickCard
          brick={picked}
          goals={goals}
          goal={goalOf(picked)}
          x={pick.x}
          y={pick.y}
          onEdit={(patch) => act.edit(picked.id, patch)}
          onRemove={() => { act.remove([picked.id]); setPick(null) }}
          onUndone={() => {
            // back to a plan, at the same moment: open it as a plan so it can be ticked off again
            const id = act.unbrick(picked.id)
            const at = { x: pick.x, y: pick.y }
            setPick(null)
            if (id) setPlan({ id, ...at })
          }}
          onClose={() => setPick(null)}
        />
      )}

      {view === 'checklist' && state.goals.length > 0 && (
        <Checklist
          showDates={!!state.settings.showDates}
          goals={goals}
          tasks={state.tasks}
          bottomPad={24}
          onAdd={act.addTask}
          onEdit={act.editTask}
          onSplit={act.splitTask}
          onDrop={act.dropTask}
          onRetime={act.retimeTask}
          onMove={act.moveTask}
          onAddLoose={(pos) => act.addLoose(pos)}
          onPlace={act.placeTask}
          onDue={act.setDue}
          onDeadline={act.setDeadline}
          focus={focusGoal}
          onFocused={() => setFocusGoal(null)}
          onRename={(id, title) => { const g = state.goals.find((x) => x.id === id); if (g) act.saveGoal({ ...g, title }) }}
          onToggle={(id) => { act.toggleTask(id) }}
        />
      )}

      {view === 'calendar' && (
      <footer className={`bottom ${narrow ? 'narrow' : ''}`}>
        <Composer busy={busy} onSubmit={submit} goals={state.goals} colors={goals.map((g) => g.color)} />
        <nav className="zoom" aria-label="Zoom">
          <button className="today" onClick={goToday} title="Today (T)">Today</button>
          <div className="seg">
            {PRESETS.map((p) => (
              <button key={p.key} className={active === p.key ? 'on' : ''} onClick={() => choose(p.key)} title={`${p.label} (${p.hint})`}>
                {p.label}
              </button>
            ))}
          </div>
        </nav>
      </footer>
      )}

      {toast && (
        <div className={`toast ${toast.move ? 'has-move' : ''}`}>
          <span>{toast.text}</span>
          {toast.move && (
            // the sorting can guess wrong: tap where this brick really belongs
            <div
              className="toast-move"
              role="group"
              aria-label="Move this brick to"
              // the goal it went to is in view even when the row scrolls
              ref={(el) => { el?.querySelector<HTMLElement>('.on')?.scrollIntoView({ block: 'nearest', inline: 'nearest' }) }}
            >
              {[...goals.map((g) => ({ id: g.id as string | null, title: g.title, color: g.color })), { id: null, title: 'Everything else', color: '' }].map((g) => {
                const on = toast.move!.goalId === g.id
                return (
                  <button
                    key={g.id ?? 'other'}
                    aria-pressed={on}
                    className={on ? 'on' : ''}
                    style={on && g.color ? { background: g.color, color: BADGE ? badgeOf(g.color).text : readableInk(g.color) } : undefined}
                    onClick={() => {
                      if (on) return
                      act.edit(toast.move!.id, { goalId: g.id })
                      setTimeout(() => tl.current?.flash([toast.move!.id]), 60)
                      setToast({ ...toast, move: { ...toast.move!, goalId: g.id } })
                    }}
                  >
                    {g.color && <i style={{ background: g.color }} />}
                    {g.title || 'Untitled'}
                  </button>
                )
              })}
            </div>
          )}
          {!toast.plain && !toast.move && <button onClick={() => { if (toast.before) act.replace(toast.before); else { act.remove(toast.ids); toast.chapters?.forEach(act.dropChapter); if (toast.task) act.toggleTask(toast.task) } setToast(null) }}>Undo</button>}
          <button className="toast-x" onClick={() => setToast(null)} aria-label="Close">✕</button>
        </div>
      )}

      {tinting && (theme === 'mono' || theme === 'night') && (
        <TintPanel
          look={theme}
          tints={tints}
          onChange={(t) => { const next = { ...state.settings.tints }; if (t) next[theme] = t; else delete next[theme]; act.settings({ tints: next }) }}
          onClose={() => setTinting(false)}
        />
      )}

      {sheet && (
        <SettingsSheet
          state={state}
          totals={totals}
          hasSample={hasSample}
          act={act}
          onClose={() => setSheet(false)}
          onLife={() => { setSheet(false); choose('life') }}
          saved={saved}
          onTint={() => { setSheet(false); setTinting(true) }}
          onToast={(text, before) => setToast({ text, ids: [], before, plain: !before })}
        />
      )}
    </div>
  )
}
