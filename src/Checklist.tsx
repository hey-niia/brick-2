import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { Goal, Task } from './types'
import { BADGE, badgeOf, readableInk } from './palette'
import { startOfDay } from './time'
import { DatePicker } from './DatePicker'

/** A column's open steps as shown: today's first, then the rest by date, then the undated ones in your own order. */
export function sortSteps(open: Task[], now = Date.now()): Task[] {
  const today = startOfDay(now)
  const group = (t: Task) => (!t.due ? 2 : startOfDay(t.due) === today ? 0 : 1)
  const out = open
    .map((t, i) => ({ t, i }))
    .sort((a, b) => group(a.t) - group(b.t) || (group(a.t) === 1 ? a.t.due! - b.t.due! : 0) || a.i - b.i)
    .map((x) => x.t)
  // a step made with Enter stays right under the one it came from until the page reloads
  for (const [id, after] of anchors) {
    const i = out.findIndex((t) => t.id === id)
    if (i < 0 || !out.some((t) => t.id === after)) continue
    const [t] = out.splice(i, 1)
    out.splice(out.findIndex((x) => x.id === after) + 1, 0, t)
  }
  return out
}

/** new step → the step it was split from; lives only until the page reloads */
const anchors = new Map<string, string>()

type Props = {
  goals: Goal[]
  tasks: Task[]
  bottomPad: number
  onAdd(goalId: string, title: string): void
  onToggle(id: string): void
  onEdit(id: string, title: string): void
  /** Enter in the middle of a step: split it there; returns the new step's id. */
  onSplit(id: string, before: string, after: string): string
  onDrop(id: string): void
  onRetime(id: string, at: number): void
  onMove(id: string, goalId: string, index: number): void
  onRename(goalId: string, title: string): void
  onAddLoose(pos: { x: number; y: number }): string
  /** dates always visible, not only on hover */
  showDates?: boolean
  onDue(id: string, due: number | null): void
  onDeadline(goalId: string, day: number | null): void
  onPlace(id: string, pos: { x: number; y: number }): void
  /** a goal to bring into view and mark briefly, e.g. after tapping its name on the calendar */
  focus?: string | null
  onFocused?(): void
}

/*
 * The steps you plan toward each goal. Tick one off and it is laid on the
 * calendar as a brick, at the moment you ticked it. Untick it and the brick goes.
 */
type Over = { goalId: string; index: number } | null

/** The goal column under a point (with a little slack around it), and where among its open steps. */
function columnAt(x: number, y: number, skip?: string | null): Over {
  for (const col of document.querySelectorAll<HTMLElement>('[data-goal]')) {
    const r = col.getBoundingClientRect()
    if (x < r.left - 12 || x > r.right + 12 || y < r.top - 12 || y > r.bottom + 24) continue
    const rows = [...col.querySelectorAll<HTMLElement>('[data-open]')].filter((el) => el.dataset.open !== skip)
    const i = rows.findIndex((el) => { const b = el.getBoundingClientRect(); return y < b.top + b.height / 2 })
    return { goalId: col.dataset.goal!, index: i < 0 ? rows.length : i }
  }
  return null
}

export function Checklist({ showDates, goals, tasks, bottomPad, onAdd, onToggle, onEdit, onSplit, onDrop, onRetime, onMove: onMoveStored, onRename, onAddLoose, onPlace, onDue, onDeadline, focus, onFocused }: Props) {
  const board = useRef<HTMLDivElement>(null)
  const [fresh, setFresh] = useState<string | null>(null)
  const at = (e: { clientX: number; clientY: number }) => {
    const r = board.current!.getBoundingClientRect()
    return { x: Math.max(0, e.clientX - r.left - 30), y: Math.max(0, e.clientY - r.top - 14) }
  }
  const today = startOfDay(Date.now())
  const loose = tasks.filter((t) => !t.goalId && t.pos && (!t.done || (t.tickedAt ?? t.done) >= today))
  // on a phone the goals stack in one column, so spots picked on a wide screen land on top of them:
  // there the loose thoughts line up after the last goal instead, in reading order of where they were put
  const stacked = useNarrow()
  const shownLoose = stacked ? [...loose].sort((a, b) => a.pos!.y - b.pos!.y || a.pos!.x - b.pos!.x) : loose
  // a note left empty and not being written goes away
  useEffect(() => {
    for (const t of loose) if (!t.title.trim() && !t.done && t.id !== fresh) onDrop(t.id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fresh])
  const [lit, setLit] = useState<string | null>(null)
  useEffect(() => {
    if (!focus) return
    setLit(focus)
    document.querySelector(`[data-goal="${focus}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' })
    setTimeout(() => setLit(null), 1400) // outlives the focus prop, which is cleared right away
    onFocused?.()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focus])
  // drag and drop: the step being carried, and where it would land
  // drop positions count the steps as shown (sorted); the store keeps its own order
  const onMove = (id: string, goalId: string, index: number) => {
    anchors.delete(id) // carried somewhere on purpose: it takes its sorted place from now on
    const open = tasks.filter((t) => t.goalId === goalId && !t.done && t.id !== id)
    const shown = sortSteps(open)
    onMoveStored(id, goalId, index >= shown.length ? open.length : open.indexOf(shown[index]))
  }
  const [dragging, setDragging] = useState<string | null>(null)
  const [over, setOver] = useState<Over>(null)
  const dnd = {
    dragging, over, setOver,
    start: (id: string) => setDragging(id),
    end: () => { setDragging(null); setOver(null) },
    drop: () => { if (dragging && over) onMove(dragging, over.goalId, over.index); setDragging(null); setOver(null) },
  }
  const ghost = useTouchCarry(board, {
    start: (id) => { setDragging(id); setOver(null) },
    move: (id, x, y) => setOver(columnAt(x, y, id)),
    // let go on (or right by) a goal's column: it joins that goal; anywhere else: it stays loose there
    land: ({ id, x, y, dx, dy }) => {
      const col = columnAt(x, y, id)
      if (col) onMove(id, col.goalId, col.index)
      else onPlace(id, at({ clientX: x - dx + 30, clientY: y - dy + 14 })) // where the lifted card's corner is
      setDragging(null); setOver(null)
    },
    cancel: () => { setDragging(null); setOver(null) },
  })
  return (
    <div className={`checklist ${showDates ? "show-dates" : ""}`} style={{ paddingBottom: bottomPad }}>
      <div
        className="checklist-board"
        ref={board}
        onClick={(e) => {
          // a click on empty paper starts a loose thought right there
          const el = e.target as HTMLElement
          if (el !== board.current && !el.classList.contains('checklist-cols')) return
          setFresh(onAddLoose(at(e)))
        }}
        onDragOver={(e) => { if (dnd.dragging && !(e.target as HTMLElement).closest('.cl-col')) { e.preventDefault(); if (dnd.over) dnd.setOver(null) } }}
        onDrop={(e) => {
          if ((e.target as HTMLElement).closest('.cl-col') || !dnd.dragging) return
          e.preventDefault()
          const col = columnAt(e.clientX, e.clientY, dnd.dragging)
          if (col) onMove(dnd.dragging, col.goalId, col.index)
          else onPlace(dnd.dragging, at(e))
          dnd.end()
        }}
      >
      <div className="checklist-cols">
        {goals.map((g) => (
          <Column key={g.id} goal={g} tasks={tasks.filter((t) => t.goalId === g.id)} onAdd={onAdd} onToggle={onToggle} onEdit={onEdit} onSplit={onSplit} onDrop={onDrop} onRetime={onRetime} onRename={onRename} onDue={onDue} onDeadline={onDeadline} dnd={dnd} lit={lit === g.id} />
        ))}
      </div>
      <div className={stacked ? 'loose-list' : 'loose-paper'}>
      {shownLoose.map((t) => (
        <Loose
          key={t.id}
          task={t}
          autoFocus={fresh === t.id}
          onToggle={onToggle}
          onEdit={onEdit}
          onDrop={onDrop}
          onRetime={onRetime}
          onDue={onDue}
          onCarry={(e) => dnd.setOver(columnAt(e.clientX, e.clientY, t.id))}
          onLand={(e) => {
            // dropped on (or right by) a goal's column: it joins that goal; anywhere else: it stays loose there
            const col = columnAt(e.clientX, e.clientY, t.id)
            dnd.setOver(null)
            if (col) onMove(t.id, col.goalId, col.index)
            else onPlace(t.id, at(e))
          }}
        />
      ))}
      </div>
      </div>
      {ghost && (
        <div className="cl-ghost" style={{ left: ghost.x - ghost.dx, top: ghost.y - ghost.dy, width: ghost.w }} aria-hidden>
          <span className="cl-box" />
          <span className="cl-title">{ghost.title}</span>
        </div>
      )}
    </div>
  )
}

/** True while the screen is phone-narrow, where the goals stack in a single column. */
function useNarrow(query = '(max-width: 600px)') {
  const [narrow, setNarrow] = useState(() => typeof window !== 'undefined' && window.matchMedia(query).matches)
  useEffect(() => {
    const m = window.matchMedia(query)
    const on = () => setNarrow(m.matches)
    on()
    m.addEventListener('change', on)
    return () => m.removeEventListener('change', on)
  }, [query])
  return narrow
}

type Ghost = { id: string; title: string; x: number; y: number; dx: number; dy: number; w: number }

/**
 * On a touch screen a step is carried by holding a finger on it anywhere (not only the grip):
 * hold still for a moment, then move. Moving straight away still scrolls the page as usual.
 * Near the top or bottom of the screen the list scrolls along, so a step can reach any goal.
 */
function useTouchCarry(board: React.RefObject<HTMLDivElement>, on: {
  start(id: string): void; move(id: string, x: number, y: number): void; land(g: Ghost): void; cancel(): void
}) {
  const [ghost, setGhost] = useState<Ghost | null>(null)
  const live = useRef(on)
  live.current = on
  useEffect(() => {
    const el = board.current
    if (!el) return
    const scroller = el.closest<HTMLElement>('.checklist') ?? el
    let timer = 0
    let frame = 0
    let from: { x: number; y: number } | null = null
    let carry: Ghost | null = null
    const stop = () => { clearTimeout(timer); cancelAnimationFrame(frame); from = null }
    // while a step is held near an edge, keep scrolling, a little faster the closer it is
    const edge = () => {
      if (!carry) return
      const top = 90, bottom = window.innerHeight - 140
      const v = carry.y < top ? -(top - carry.y) / 4 : carry.y > bottom ? (carry.y - bottom) / 4 : 0
      if (v) { scroller.scrollTop += Math.max(-18, Math.min(18, v)); live.current.move(carry.id, carry.x, carry.y) }
      frame = requestAnimationFrame(edge)
    }
    const down = (e: TouchEvent) => {
      stop()
      if (e.touches.length !== 1) return
      const target = e.target as HTMLElement
      if (target.closest('button, select, input, .cl-due-pick')) return
      const row = target.closest<HTMLElement>('[data-step]')
      if (!row) return
      const t = e.touches[0]
      from = { x: t.clientX, y: t.clientY }
      timer = window.setTimeout(() => {
        if (!from) return
        const r = row.getBoundingClientRect()
        carry = { id: row.dataset.step!, title: row.querySelector('textarea')?.value ?? row.textContent ?? '', x: from.x, y: from.y, dx: from.x - r.left, dy: from.y - r.top, w: r.width }
        ;(document.activeElement as HTMLElement | null)?.blur?.()
        window.getSelection()?.removeAllRanges()
        navigator.vibrate?.(10)
        setGhost(carry)
        live.current.start(carry.id)
        frame = requestAnimationFrame(edge)
      }, 380)
    }
    const move = (e: TouchEvent) => {
      const t = e.touches[0]
      if (carry) {
        e.preventDefault() // the finger carries the step now, not the page
        carry = { ...carry, x: t.clientX, y: t.clientY }
        setGhost(carry)
        live.current.move(carry.id, carry.x, carry.y)
      } else if (from && Math.hypot(t.clientX - from.x, t.clientY - from.y) > 8) stop() // it's a scroll
    }
    const up = (e: TouchEvent) => {
      stop()
      if (!carry) return
      e.preventDefault() // no tap, focus or tick after letting go of a carried step
      const c = carry
      carry = null
      setGhost(null)
      if (e.type === 'touchcancel') live.current.cancel()
      else live.current.land(c)
    }
    el.addEventListener('touchstart', down, { passive: true })
    el.addEventListener('touchmove', move, { passive: false })
    el.addEventListener('touchend', up, { passive: false })
    el.addEventListener('touchcancel', up, { passive: false })
    return () => {
      stop()
      el.removeEventListener('touchstart', down)
      el.removeEventListener('touchmove', move)
      el.removeEventListener('touchend', up)
      el.removeEventListener('touchcancel', up)
    }
  }, [board])
  return ghost
}

/** A loose thought on the paper: tick it, write it, or carry it by its handle, onto a goal or anywhere. */
function Loose({ task: t, autoFocus, onToggle, onEdit, onDrop, onRetime, onLand, onCarry, onDue }: {
  task: Task
  autoFocus: boolean
  onToggle(id: string): void
  onEdit(id: string, title: string): void
  onDrop(id: string): void
  onRetime(id: string, at: number): void
  onLand(e: { clientX: number; clientY: number }): void
  onCarry(e: { clientX: number; clientY: number }): void
  onDue(id: string, due: number | null): void
}) {
  const [drag, setDrag] = useState<{ dx: number; dy: number; x: number; y: number } | null>(null)
  const pos = drag ? { x: drag.x, y: drag.y } : t.pos!
  return (
    <div
      className={`loose ${t.done ? 'cl-done' : ''} ${drag ? 'carried-loose' : ''} ${!t.done && !t.title ? 'blank' : ''}`}
      data-step={t.done ? undefined : t.id}
      style={{ left: pos.x, top: pos.y }}
    >
      <span
        className="cl-grip"
        title="Drag onto a goal, or anywhere"
        onPointerDown={(e) => {
          if (e.pointerType === 'touch') return // on a touch screen: hold the step anywhere (useTouchCarry)
          e.preventDefault()
          try { e.currentTarget.setPointerCapture(e.pointerId) } catch { /* not a live pointer */ }
          setDrag({ dx: e.clientX - t.pos!.x, dy: e.clientY - t.pos!.y, x: t.pos!.x, y: t.pos!.y })
        }}
        onPointerMove={(e) => { if (drag) { setDrag({ ...drag, x: e.clientX - drag.dx, y: e.clientY - drag.dy }); onCarry(e) } }}
        onPointerUp={(e) => { if (drag) { setDrag(null); onLand(e) } }}
        onPointerCancel={() => setDrag(null)}
        aria-hidden
      >
        <svg width="9" height="14" viewBox="0 0 9 14" fill="currentColor"><circle cx="2.2" cy="2.5" r="1.3" /><circle cx="6.8" cy="2.5" r="1.3" /><circle cx="2.2" cy="7" r="1.3" /><circle cx="6.8" cy="7" r="1.3" /><circle cx="2.2" cy="11.5" r="1.3" /><circle cx="6.8" cy="11.5" r="1.3" /></svg>
      </span>
      <button className={`cl-box ${t.done ? 'on' : ''}`} onClick={() => onToggle(t.id)} aria-label={t.done ? `Not done: ${t.title}` : `Done: ${t.title}`}>{t.done ? '✓' : ''}</button>
      {t.done ? (
        <>
          <span className="cl-title">{t.title}</span>
        </>
      ) : (
        <>
          <Grow
            className="cl-title"
            value={t.title}
            placeholder=""
            autoFocus={autoFocus}
            onChange={(v) => onEdit(t.id, v)}
            onEnter={(el) => el.blur()}
            onBlur={() => { if (!t.title.trim()) onDrop(t.id) }}
          />
          <Due due={t.due} onChange={(d) => onDue(t.id, d)} label={t.title} />
          <button className="cl-x" onClick={() => onDrop(t.id)} aria-label={`Remove ${t.title}`}>✕</button>
        </>
      )}
    </div>
  )
}

type Dnd = { dragging: string | null; over: Over; setOver(o: Over): void; start(id: string): void; end(): void; drop(): void }

function Column({ goal, tasks, onAdd, onToggle, onEdit, onSplit, onDrop, onRetime, onRename, onDue, onDeadline, dnd, lit }: { goal: Goal; tasks: Task[]; dnd: Dnd; lit: boolean } & Omit<Props, 'goals' | 'tasks' | 'bottomPad' | 'onMove' | 'focus' | 'onFocused' | 'onAddLoose' | 'onPlace'>) {
  const [naming, setNaming] = useState<string | null>(null)
  const rename = () => { const t = naming?.trim(); if (t && t !== goal.title) onRename(goal.id, t); setNaming(null) }
  const [armed, setArmed] = useState<string | null>(null)
  const list = useRef<HTMLUListElement>(null)
  const [draft, setDraft] = useState('')
  const next = useRef<HTMLTextAreaElement>(null)
  const open = tasks.filter((t) => !t.done)
  // what you finished today stays to be enjoyed; tomorrow only what's left to do remains
  const today = startOfDay(Date.now())
  const done = tasks.filter((t) => t.done && (t.tickedAt ?? t.done) >= today).sort((a, b) => (b.done ?? 0) - (a.done ?? 0))
  const add = () => {
    const t = draft.trim()
    if (t) onAdd(goal.id, t)
    setDraft('')
  }
  // where in this column's open steps the pointer is: before the first row whose middle is below it
  const indexAt = (y: number) => {
    const rows = [...(list.current?.querySelectorAll<HTMLElement>('[data-open]') ?? [])].filter((el) => el.dataset.open !== dnd.dragging)
    const i = rows.findIndex((el) => { const r = el.getBoundingClientRect(); return y < r.top + r.height / 2 })
    return i < 0 ? rows.length : i
  }
  const here = dnd.over?.goalId === goal.id ? dnd.over.index : -1
  // keep the carried step in place (browsers drop the drag if its element vanishes); count positions without it
  const shown = sortSteps(open)
  const slot = (i: number) => shown.slice(0, i).filter((t) => t.id !== dnd.dragging).length
  return (
    <section
      className={`cl-col ${here >= 0 ? 'drop-target' : ''} ${lit ? 'lit' : ''}`}
      data-goal={goal.id}
      style={{ ['--c' as string]: goal.color }}
      onDragOver={(e) => { if (!dnd.dragging) return; e.preventDefault(); e.dataTransfer.dropEffect = 'move'; const i = indexAt(e.clientY); if (here !== i) dnd.setOver({ goalId: goal.id, index: i }) }}
      onDrop={(e) => { e.preventDefault(); e.stopPropagation(); dnd.drop() }}
    >
      <header className={`cl-head ${goal.hatch ? 'hatch' : ''}`} style={{ ['--fill' as string]: goal.color, color: BADGE ? badgeOf(goal.color).text : readableInk(goal.color) }}>
        {naming === null ? (
          <button className="cl-name" onClick={() => setNaming(goal.title)} title="Rename">
            <b>{goal.title || 'Untitled goal'}</b>
            <svg className="cl-pencil" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M12 20h9" /><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" /></svg>
          </button>
        ) : (
          <input
            className="cl-name-input"
            value={naming}
            autoFocus
            onFocus={(e) => e.currentTarget.select()}
            onChange={(e) => setNaming(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') rename(); if (e.key === 'Escape') setNaming(null) }}
            onBlur={rename}
            aria-label="Goal name"
          />
        )}
        <span className={`cl-deadline ${goal.deadline ? 'set' : ''}`} onClick={(e) => e.stopPropagation()}>
          <DatePicker
            day={goal.deadline ? startOfDay(goal.deadline) : null}
            onPick={(d) => onDeadline(goal.id, d)}
            onClear={() => onDeadline(goal.id, null)}
            empty="+ deadline"
            prefix="due"
            label={`Deadline for ${goal.title}`}
          />
        </span>
      </header>
      <ul className="cl-list" ref={list}>
        {shown.map((t, i) => (
          <li
            key={t.id}
            data-open={t.id}
            data-step={t.id}
            className={`cl-item ${dnd.dragging === t.id ? 'carried' : ''} ${dnd.dragging !== t.id && here === slot(i) ? 'drop-before' : ''}`}
            draggable={armed === t.id}
            onDragStart={(e) => { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', t.title); dnd.start(t.id) }}
            onDragEnd={() => { setArmed(null); dnd.end() }}
          >
            <span className="cl-grip" title="Drag to reorder or move" onPointerDown={(e) => { if (e.pointerType !== 'touch') setArmed(t.id) }} onPointerUp={() => setArmed(null)} aria-hidden>
              <svg width="9" height="14" viewBox="0 0 9 14" fill="currentColor"><circle cx="2.2" cy="2.5" r="1.3" /><circle cx="6.8" cy="2.5" r="1.3" /><circle cx="2.2" cy="7" r="1.3" /><circle cx="6.8" cy="7" r="1.3" /><circle cx="2.2" cy="11.5" r="1.3" /><circle cx="6.8" cy="11.5" r="1.3" /></svg>
            </span>
            <button className="cl-box" onClick={() => onToggle(t.id)} aria-label={`Done: ${t.title}`} />
            <Grow
              className="cl-title"
              value={t.title}
              onChange={(v) => onEdit(t.id, v)}
              // a step left empty (e.g. made with Enter, then nothing typed) goes away
              onBlur={() => { if (!t.title.trim()) onDrop(t.id) }}
              // Backspace at the start: back to the step above, caret at its end.
              // An empty step goes away; one with text joins onto the step above.
              onBackAtStart={() => {
                const prev = shown[i - 1]
                if (!prev) return
                const joinAt = prev.title.length
                const rest = t.title.trim()
                if (rest) onEdit(prev.id, prev.title ? `${prev.title} ${rest}` : rest)
                onDrop(t.id)
                setTimeout(() => {
                  const box = document.querySelector<HTMLTextAreaElement>(`[data-step="${prev.id}"] textarea`)
                  box?.focus()
                  box?.setSelectionRange(joinAt, joinAt)
                }, 0)
              }}
              onEnter={(el) => {
                // Enter splits the step at the caret: what's right of it drops
                // into a new step just below (at the end, that's a new empty
                // step right under this one). At the very start it moves on to
                // "Add a step", as before.
                const at = el.selectionStart ?? el.value.length
                const before = el.value.slice(0, at).trimEnd()
                const after = el.value.slice(at).trimStart()
                if (!before || el.selectionEnd !== at) return next.current?.focus()
                const nid = onSplit(t.id, before, after)
                anchors.set(nid, t.id)
                requestAnimationFrame(() => {
                  const box = document.querySelector<HTMLTextAreaElement>(`[data-step="${nid}"] textarea`)
                  box?.focus()
                  box?.setSelectionRange(0, 0)
                })
              }}
            />
            <Due due={t.due} onChange={(d) => onDue(t.id, d)} label={t.title} />
            <button className="cl-x" onClick={() => onDrop(t.id)} aria-label={`Remove ${t.title}`}>✕</button>
          </li>
        ))}
        <li className={`cl-item cl-new ${here >= 0 && here >= slot(shown.length) ? 'drop-before' : ''}`}>
          <span className="cl-plus">+</span>
          <Grow className="cl-title" value={draft} placeholder="Add a step" inputRef={next} onChange={setDraft} onEnter={add} onBlur={add} />
        </li>
        {done.map((t) => (
          <li key={t.id} className="cl-item cl-done">
            <button className="cl-box on" onClick={() => onToggle(t.id)} aria-label={`Not done: ${t.title}`}>✓</button>
            <span className="cl-title">{t.title}</span>
          </li>
        ))}
      </ul>
    </section>
  )
}

const pad = (n: number) => String(n).padStart(2, '0')


/** When a step was done: a day menu (Today, Yesterday, Nov 21, 26…) and a time menu. */
export function When({ at, onChange, label, future = false }: { at: number; onChange(at: number): void; label: string; future?: boolean }) {
  const day = startOfDay(at)
  const mins = Math.round((at - day) / 60_000)
  const times = new Set<number>()
  for (let m = 0; m < 24 * 60; m += 15) times.add(m)
  times.add(mins)
  const move = (d: number, m: number) => {
    const t = new Date(d).setHours(Math.floor(m / 60), m % 60, 0, 0)
    onChange(future ? t : Math.min(Date.now(), t))
  }
  return (
    <span className="cl-when">
      <DatePicker day={day} onPick={(d) => move(d, mins)} max={future ? undefined : startOfDay(Date.now())} label={`Day: ${label}`} />
      <select value={mins} onChange={(e) => move(day, +e.target.value)} aria-label={`Time: ${label}`}>
        {[...times].sort((a, b) => a - b).map((m) => <option key={m} value={m}>{pad(Math.floor(m / 60))}:{pad(m % 60)}</option>)}
      </select>
    </span>
  )
}

/** A text box that wraps onto as many lines as it needs. Enter doesn't add a line; it hands over to onEnter. */
function Grow({ value, onChange, onEnter, onBackAtStart, onBlur, placeholder, className, autoFocus, inputRef }: {
  value: string; onChange(v: string): void; onEnter?(el: HTMLTextAreaElement): void; onBlur?(): void; placeholder?: string; className?: string; autoFocus?: boolean
  /** Backspace with the caret at the very start (nothing selected). */
  onBackAtStart?(el: HTMLTextAreaElement): void
  inputRef?: React.RefObject<HTMLTextAreaElement>
}) {
  const own = useRef<HTMLTextAreaElement>(null)
  const ref = inputRef ?? own
  // fit the height to the text: when the text changes or the window does, not on every render
  // (measuring forces a layout, and there's one of these per step)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const fit = () => {
      el.style.height = '0px'
      el.style.height = `${el.scrollHeight}px`
    }
    fit()
    window.addEventListener('resize', fit)
    return () => window.removeEventListener('resize', fit)
  }, [value])
  return (
    <textarea
      ref={ref}
      rows={1}
      className={className}
      value={value}
      placeholder={placeholder}
      autoFocus={autoFocus}
      onChange={(e) => onChange(e.target.value.replace(/\n/g, ' '))}
      onKeyDown={(e) => {
        if (e.key === 'Enter') { e.preventDefault(); onEnter?.(e.currentTarget) }
        const el = e.currentTarget
        if (e.key === 'Backspace' && onBackAtStart && el.selectionStart === 0 && el.selectionEnd === 0) {
          e.preventDefault()
          onBackAtStart(el)
        }
      }}
      onBlur={onBlur}
    />
  )
}

/** When a step is planned for: hidden until you hover, then "+ date"; once set, just the day. */
function Due({ due, onChange, label }: { due?: number; onChange(due: number | null): void; label: string }) {
  const day = due ? startOfDay(due) : null
  const late = day !== null && day < startOfDay(Date.now())
  return (
    <span className={`cl-due-pick ${due ? 'set' : ''} ${late ? 'late' : ''}`}>
      <DatePicker day={day} onPick={(d) => onChange(d)} onClear={() => onChange(null)} empty="+ date" label={`When: ${label}`} />
    </span>
  )
}
