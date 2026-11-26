import { useRef, useState } from 'react'
import type { Chapter, Goal, State } from './types'
import { CHAPTER_COLORS, GOAL_COLORS, HATCH, PICKABLE, THEMES, THEME_KEYS, baseIn, readableInk, surface, themed } from './palette'
import { uid, useStore } from './store'

type Actions = ReturnType<typeof useStore>[1]

export function SettingsSheet({ state, totals, hasSample, act, onClose, onLife, onToast, saved }: {
  state: State
  totals: Record<string, number>
  hasSample: boolean
  act: Actions
  onClose(): void
  onLife(): void
  /** a message at the bottom; with `before`, it offers Undo back to that state */
  onToast(text: string, before?: State): void
  saved: 'local' | 'saving' | 'saved' | 'error'
}) {
  const file = useRef<HTMLInputElement>(null)
  // which goal or chapter is asking "are you sure?"
  const [asking, setAsking] = useState<string | null>(null)
  // edits wait here until Save
  const [drafts, setDrafts] = useState<Record<string, Goal | Chapter>>({})
  const draft = (x: Goal | Chapter) => setDrafts((d) => ({ ...d, [x.id]: x }))
  const forget = (id: string) => setDrafts((d) => { const n = { ...d }; delete n[id]; return n })

  function exportAll() {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `brick-${new Date().toISOString().slice(0, 10)}.json`
    a.click()
    URL.revokeObjectURL(a.href)
  }

  async function importAll(f: File) {
    try {
      const next = JSON.parse(await f.text()) as State
      if (!Array.isArray(next.goals) || !Array.isArray(next.bricks)) throw new Error('not a Brick file')
      act.replace(next)
      onClose()
    } catch (e) {
      alert(`Could not read that file: ${(e as Error).message}`)
    }
  }

  // colours picked here belong to the current look only
  const look = state.settings.theme ?? 'paper'
  const free = PICKABLE.find((c) => !state.goals.some((g) => g.color === c)) ?? PICKABLE[0]

  return (
    <div className="scrim" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <aside className="sheet" role="dialog" aria-label="Goals and settings">

        <div className="sheet-head">
          <h2>Settings</h2>
          <button className="icon" onClick={onClose} aria-label="Close">✕</button>
        </div>
        <label className="toggle-row prominent">
          <input type="checkbox" checked={!!state.settings.showDates} onChange={(e) => act.settings({ showDates: e.target.checked })} />
          Show deadlines and dates all the time
          <span className="muted small">Otherwise they appear when you hover a goal or a step.</span>
        </label>

        <h2>Look</h2>
        <div className="looks">
          {THEME_KEYS.map((k) => {
            const t = THEMES[k]
            return (
              <button
                key={k}
                className={`look-card ${(state.settings.theme ?? 'paper') === k ? 'on' : ''}`}
                style={{ background: surface(t), color: t.ink, borderRadius: Math.min(t.radius, 10) }}
                onClick={() => act.settings({ theme: k })}
                aria-label={t.name}
                title={t.name}
              >
                <span className="look-blocks">{t.goals.slice(0, 4).map((c) => <i key={c} style={{ background: c, borderRadius: 3 * t.corner }} />)}</span>
              </button>
            )
          })}
        </div>

        <h2>Goals</h2>
        <p className="muted small">Three at most. Every brick you lay is sorted into one of these, or into everything else.</p>

        {state.goals.map((g0) => {
          const g = (drafts[g0.id] as Goal | undefined) ?? g0
          // colour applies at once; only a new name waits for Save
          const nowG = (patch: Partial<Goal>) => { act.saveGoal({ ...g0, ...patch }); if (drafts[g0.id]) draft({ ...g, ...patch }) }
          return (
          <div key={g.id} className="goal-row">
            <div className="goal-line">
              <input
                value={g.title}
                placeholder="Name this goal"
                autoFocus={!g.title}
                onChange={(e) => draft({ ...g, title: e.target.value })}
                className={`tagged ${baseIn(g, look) === HATCH ? 'hatch' : ''}`} style={{ ['--fill' as string]: themed(baseIn(g, look)), color: readableInk(themed(baseIn(g, look))) }}
              />
              {drafts[g.id] && g.title !== g0.title && <SaveRow onSave={() => { act.saveGoal(g as Goal); forget(g.id); onToast('Goal saved') }} />}
              <Sure
                asking={asking === g.id}
                what={g.title || 'this goal'}
                note="Its bricks stay, under Everything else."
                onAsk={() => setAsking(g.id)}
                onCancel={() => setAsking(null)}
                onYes={() => { setAsking(null); forget(g.id); act.dropGoal(g.id); onToast(`Removed “${g.title || 'goal'}”. Its bricks moved to Everything else`, state) }}
              />
            </div>
            {new Set(THEMES[look as keyof typeof THEMES]?.goals ?? []).size > 1 && <div className="swatches">
              {(look === 'paper' ? PICKABLE : GOAL_COLORS).filter((c) => !state.goals.some((o) => o.id !== g.id && baseIn(o, look) === c)).map((c) => (
                <button key={c} className={c === baseIn(g, look) ? 'on' : ''} style={{ background: themed(c) }} onClick={() => nowG({ looks: { ...g.looks, [look]: c } })} aria-label={`Colour ${c}`} />
              ))}
              {THEMES[look as keyof typeof THEMES]?.hatch && !state.goals.some((o) => o.id !== g.id && baseIn(o, look) === HATCH) && (
                <button className={`hatch ${baseIn(g, look) === HATCH ? 'on' : ''}`} style={{ background: themed(HATCH) }} onClick={() => nowG({ looks: { ...g.looks, [look]: HATCH } })} aria-label="Grey with stripes" title="Grey with stripes" />
              )}
            </div>}
          </div>
          )
        })}
        <button
          className="pill solid"
          disabled={state.goals.length >= 3}
          onClick={() => { act.saveGoal({ id: uid(), title: '', color: free, createdAt: Date.now() }); onToast('Goal added. Give it a name') }}
        >
          + Add a goal
        </button>
        {state.goals.length >= 3 && <p className="muted small">That's three. Remove one to add another; its bricks stay, under Everything else.</p>}

        <h2>Past chapters</h2>
        <p className="muted small">Finished stretches of your life: a business, a job, a degree, a city. You can also just type one in the box, like “From 24 till 32 I ran a business called Leap”.</p>
        {state.chapters.map((c0) => {
          const c = (drafts[c0.id] as Chapter | undefined) ?? c0
          // years and colour apply at once; only a new name waits for Save
          const nowC = (patch: Partial<Chapter>) => { act.saveChapter({ ...c0, ...patch }); if (drafts[c0.id]) draft({ ...c, ...patch }) }
          const byAge = c.fromAge !== undefined
          const yr = (t?: number) => (t === undefined ? '' : new Date(t).getFullYear())
          return (
            <div key={c.id} className="goal-row">
              <div className="goal-line">
                <input value={c.title} onChange={(e) => draft({ ...c, title: e.target.value })} className="tagged" style={{ ['--fill' as string]: themed(baseIn(c, look)), color: readableInk(themed(baseIn(c, look))) }} />
                {drafts[c.id] && c.title !== c0.title && <SaveRow onSave={() => { act.saveChapter(c); forget(c.id); onToast('Chapter saved') }} />}
                <Sure
                  asking={asking === c.id}
                  what={c.title || 'this chapter'}
                  onAsk={() => setAsking(c.id)}
                  onCancel={() => setAsking(null)}
                  onYes={() => { setAsking(null); forget(c.id); act.dropChapter(c.id); onToast(`Removed chapter “${c.title}”`, state) }}
                />
              </div>
              <div className="chapter-span">
                <span className="muted small">{byAge ? 'age' : 'years'}</span>
                <input
                  type="number"
                  value={byAge ? c.fromAge : yr(c.from)}
                  onChange={(e) => {
                    const v = Number(e.target.value)
                    nowC(byAge ? { fromAge: v } : { from: new Date(v, 0, 1).getTime() })
                  }}
                />
                <span className="muted small">to</span>
                <input
                  type="number"
                  value={byAge ? c.toAge : yr((c.to ?? 1) - 1)}
                  onChange={(e) => {
                    const v = Number(e.target.value)
                    nowC(byAge ? { toAge: v } : { to: new Date(v + 1, 0, 1).getTime() })
                  }}
                />
                <button
                  className="link"
                  onClick={() => {
                    // switch how the span is given, keeping roughly the same years
                    const b = state.settings.birth ? new Date(state.settings.birth).getFullYear() : null
                    if (byAge) {
                      const base = b ?? new Date().getFullYear() - 30
                      nowC({ fromAge: undefined, toAge: undefined, from: new Date(base + (c.fromAge ?? 0), 0, 1).getTime(), to: new Date(base + (c.toAge ?? 1), 0, 1).getTime() })
                    } else if (b !== null) {
                      nowC({ from: undefined, to: undefined, fromAge: yr(c.from) as number - b, toAge: yr((c.to ?? 1) - 1) as number + 1 - b })
                    }
                  }}
                >
                  use {byAge ? 'years' : 'ages'}
                </button>
              </div>
              <div className="swatches">
                {CHAPTER_COLORS.map((col) => (
                  <button key={col} className={col === baseIn(c, look) ? 'on' : ''} style={{ background: themed(col) }} onClick={() => nowC({ looks: { ...c.looks, [look]: col } })} aria-label={`Colour ${col}`} />
                ))}
              </div>
            </div>
          )
        })}
        <button
          className="pill"
          onClick={() => {
            const y = new Date().getFullYear()
            act.addChapters([{ title: 'New chapter', from: new Date(y - 4, 0, 1).getTime(), to: new Date(y - 1, 0, 1).getTime() }])
            onToast('Chapter added. Name it and set its years')
          }}
        >
          + Add a chapter
        </button>

        <h2>Your life</h2>
        <p className="muted small">With a birthday, the Life view spans your whole life and marks your age on every year.</p>
        <div className="field-row">
          <label>
            Born
            <input type="date" value={state.settings.birth ?? ''} onChange={(e) => act.settings({ birth: e.target.value || null })} />
          </label>
          <label>
            Years to show
            <input type="number" min={30} max={110} value={state.settings.lifespan} onChange={(e) => act.settings({ lifespan: Math.max(30, Math.min(110, Number(e.target.value) || 80)) })} />
          </label>
        </div>
        <button className="pill" onClick={onLife}>See the Life view</button>

        <h2>Data</h2>
        <p className="muted small">
          {saved === 'local'
            ? 'Saved in this browser only. Run Brick with “npm run app” to keep your data in a file on your Mac.'
            : saved === 'error'
              ? 'Could not save to your Mac just now. It will try again with your next change.'
              : 'Saved on your Mac, in ~/Library/Application Support/Brick, with a daily backup.'}{' '}
          Only the sentence you type is sent off to be sorted.
        </p>
        <div className="field-row wrap">
          {hasSample && <button className="pill solid" onClick={() => act.clearSample()}>Clear sample data</button>}
          <button className="pill" onClick={exportAll}>Save a backup</button>
          <button className="pill" onClick={() => file.current?.click()}>Restore</button>
          <input ref={file} type="file" accept="application/json" hidden onChange={(e) => e.target.files?.[0] && importAll(e.target.files[0])} />
        </div>
        <p className="muted small keys">Pinch or ⌘-scroll to zoom · drag or scroll to move · 1–4 jump between scales · T for today · / to type</p>
      </aside>
    </div>
  )
}

function Trash() {
  return (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3" />
    </svg>
  )
}

/** The trash button; a first press asks "are you sure?" right there in the row. */
function Sure({ asking, what, note, onAsk, onCancel, onYes }: { asking: boolean; what: string; note?: string; onAsk(): void; onCancel(): void; onYes(): void }) {
  if (!asking) {
    return (
      <button className="trash" aria-label={`Remove ${what}`} title="Remove" onClick={onAsk}>
        <Trash />
      </button>
    )
  }
  return (
    <div className="sure" role="alertdialog" aria-label={`Delete ${what}?`}>
      <span>Delete “{what}”?{note && <em> {note}</em>}</span>
      <button className="sure-yes" onClick={onYes} autoFocus>Delete</button>
      <button className="sure-no" onClick={onCancel}>Cancel</button>
    </div>
  )
}

function SaveRow({ onSave }: { onSave(): void }) {
  return (
    <button className="save-small" onClick={onSave}>Save</button>
  )
}
