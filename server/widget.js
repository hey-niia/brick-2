/*
 * Your board, drawn inside ChatGPT when show_board runs, in the app's Light
 * look (Dark when ChatGPT is dark). Checklist: a column per goal; tick a step
 * and it's done in Brick too (complete_step / reopen_step through ChatGPT),
 * add one at the bottom of a column. Calendar: a week of bricks laid and
 * steps planned.
 *
 * One self-contained page, no outside scripts, so it needs no CSP exceptions.
 * It speaks the MCP Apps bridge (postMessage JSON-RPC) and falls back to
 * ChatGPT's older window.openai helpers.
 *
 * Change the ?v= when the page changes: ChatGPT caches it by this address.
 */
export const WIDGET_URI = 'ui://brick/board.html?v=16'

export const WIDGET = /* html */ `<!doctype html>
<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<style>
  :root { --bg:#FAFAFA; --panel:#FFFFFF; --ink:#1F1F1F; --muted:#8E8E8E; --faint:#C2C2C2; --line:#EFEFEF; --line2:#E6E6E6; --hover:rgba(0,0,0,.04); --box:#D4D4D4; --pill:#F0F0F0; }
  :root.dark { --bg:#111111; --panel:#171717; --ink:#EDEDED; --muted:#8E8E8E; --faint:#555555; --line:#1D1D1D; --line2:#272727; --hover:rgba(255,255,255,.05); --box:#3A3A3A; --pill:#222222; }
  * { box-sizing:border-box; }
  html, body { margin:0 !important; padding:0 !important; background:var(--bg); overflow:hidden; height:auto !important; min-height:0 !important; }
  .wrap.capped { overflow-y:auto; scrollbar-gutter:stable; }
  .wrap { padding:24px 18px 18px; }
  body { color:var(--ink); font:13px/1.35 Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; }
  .num { font-family:ui-monospace, "SF Mono", Menlo, monospace; font-size:10px; letter-spacing:-.01em; }
  .top { display:flex; justify-content:space-between; align-items:center; gap:12px; margin:0 2px 16px; }
  .seg { display:inline-flex; padding:3px; border-radius:999px; background:var(--panel); box-shadow:0 0 0 1px var(--line2); }
  .seg button { border:0; background:none; font:inherit; font-size:13px; font-weight:500; color:var(--muted); padding:5px 14px; border-radius:999px; cursor:pointer; }
  .seg button.on { color:var(--ink); background:var(--bg); box-shadow:0 0 0 1px var(--line2); }
  .right { display:flex; gap:10px; align-items:center; color:var(--muted); font-size:12px; }
  .right a { color:var(--muted); text-decoration:none; border-radius:6px; padding:3px 6px; }
  .right a:hover { background:var(--hover); color:var(--ink); }
  .cols { display:grid; gap:10px; align-items:start; padding:1px; }
  @media (max-width: 520px) { .cols { grid-template-columns:1fr !important; } }
  .col { min-width:0; background:var(--panel); border-radius:14px; box-shadow:0 0 0 1px var(--line2); overflow:hidden; }
  .head { padding:10px 12px; display:flex; justify-content:space-between; align-items:center; gap:8px; background:var(--fill); color:var(--text); }
  .head b { font-weight:600; font-size:14px; min-width:0; overflow-wrap:anywhere; }
  .head .pill { background:color-mix(in srgb, var(--text) 12%, var(--fill)); color:var(--text); }
  ul { list-style:none; margin:0; padding:6px 0 8px; }
  .free { margin-top:14px; }
  .free ul { display:grid; column-gap:10px; padding:0; }
  .free li { padding-left:13px; padding-right:12px; }
  @media (max-width: 520px) { .free ul { grid-template-columns:1fr !important; } }
  li { display:flex; flex-wrap:wrap; gap:4px 8px; align-items:flex-start; padding:5px 12px; }
  li > .pill { margin-left:auto; }
  .box { width:16px; height:16px; flex:none; margin-top:1px; border-radius:5px; border:1.5px solid var(--box); background:var(--panel); padding:0; cursor:pointer; display:grid; place-items:center; color:var(--panel); font-size:11px; font-weight:800; }
  .box:hover { border-color:var(--text); }
  .done .box { background:var(--text); border-color:var(--text); }
  .t { flex:1 1 7em; min-width:0; overflow-wrap:anywhere; outline:none; border-radius:4px; cursor:text; }
  .t:focus { box-shadow:0 0 0 2px color-mix(in srgb, var(--text) 18%, transparent); }
  .x { border:0; background:none; color:var(--faint); font:inherit; font-size:11px; padding:1px 2px; margin-left:-4px; cursor:pointer; opacity:0; flex:none; }
  li:hover .x, .x:focus-visible { opacity:1; }
  .x:hover { color:var(--ink); }
  @media (hover: none) { .x { opacity:.6; } }
  .done .t { color:var(--muted); text-decoration:line-through; }
  .pill { flex:none; border-radius:999px; padding:1px 6px; margin-top:1px; background:var(--pill); color:var(--muted); white-space:nowrap; }
  .pill.late { background:var(--fill); color:var(--text); }
  li.add { flex-wrap:nowrap; }
  .add input { flex:1; min-width:0; border:0; background:transparent; font:inherit; color:inherit; outline:none; padding:0; }
  .add input::placeholder { color:var(--faint); }
  .more-wrap { position:relative; --cap:240px; }
  .more-wrap ul { padding-bottom:2px; }
  .more-wrap.cut { max-height:var(--cap); overflow:hidden; }
  .more-wrap.cut::after { content:''; position:absolute; left:0; right:0; bottom:0; height:56px; background:linear-gradient(to bottom, transparent, var(--panel)); pointer-events:none; }
  .more { display:block; width:100%; border:0; background:none; font:inherit; font-size:12px; color:var(--muted); padding:4px 12px 6px; text-align:left; cursor:pointer; }
  .more:hover { color:var(--ink); }
  .plus { width:16px; text-align:center; color:var(--faint); flex:none; }
  .busy { opacity:.55; }
  .empty { padding:24px; text-align:center; color:var(--muted); }
  .err { margin-top:8px; color:#D9453B; font-size:12px; }
  .err:empty { display:none; }
  /* calendar */
  .cal-nav { display:flex; align-items:center; gap:6px; margin:0 2px 10px; color:var(--muted); font-size:12px; }
  .cal-nav button { border:0; background:var(--panel); box-shadow:0 0 0 1px var(--line2); color:var(--ink); border-radius:8px; padding:3px 9px; font:inherit; cursor:pointer; }
  .cal-nav b { color:var(--ink); font-weight:500; margin-left:6px; }
  .week { display:grid; grid-template-columns:repeat(7, minmax(0, 1fr)); gap:6px; }
  .day { background:var(--panel); border-radius:12px; box-shadow:0 0 0 1px var(--line2); min-height:150px; padding:8px 6px; display:flex; flex-direction:column; gap:4px; min-width:0; }
  .day.today { box-shadow:0 0 0 1px color-mix(in srgb, var(--ink) 22%, var(--line2)); background:color-mix(in srgb, var(--ink) 2.5%, var(--panel)); }
  .day .dn { font-size:11px; color:var(--muted); display:flex; justify-content:space-between; padding:0 2px 4px; }
  .day.today .dn { color:var(--ink); font-weight:600; }
  .chip { font-size:11.5px; line-height:1.3; border-radius:6px; padding:3px 6px; background:var(--fill); color:var(--text); overflow:hidden; display:-webkit-box; -webkit-line-clamp:3; -webkit-box-orient:vertical; overflow-wrap:anywhere; }
  .chip.plan { background:color-mix(in srgb, var(--fill) 50%, transparent); border:1px dotted color-mix(in srgb, var(--text) 28%, transparent); color:color-mix(in srgb, var(--text) 55%, var(--panel)); }
</style></head>
<body>
<main class="wrap">
<div class="top">
  <div class="seg" role="tablist"><button id="tab-list" class="on">Checklist</button><button id="tab-cal">Calendar</button></div>
  <span class="right"><span id="today"></span><a id="open" href="#" hidden>Open Brick ↗</a></span>
</div>
<div id="view"><div class="empty">Loading your board…</div></div>
<div id="err" class="err"></div>
</main>
<script>
(() => {
  let board = null
  let mode = 'list'
  let weekStart = null
  const SHOWN = 6 // steps a column shows before the rest fade away
  const opened = new Set() // columns you opened with Show more
  let caps = [] // set once the columns are on the page, before it's painted
  const steps = []
  const status = (t) => { steps.push(t); const el = document.querySelector('#view .empty'); if (el) el.textContent = 'Loading your board… (' + steps.join(' · ') + ')' }
  window.addEventListener('error', (e) => status('error: ' + e.message))
  status('started')

  // --- talking to ChatGPT: the MCP Apps bridge, or window.openai ---
  let seq = 0
  const waiting = new Map()
  const send = (m) => window.parent.postMessage(m, '*')
  const request = (method, params) => new Promise((res, rej) => {
    const id = ++seq
    waiting.set(id, { res, rej })
    send({ jsonrpc: '2.0', id, method, params })
    setTimeout(() => { if (waiting.delete(id)) rej(new Error('No answer from ChatGPT to ' + method)) }, 8000)
  })
  window.addEventListener('message', (e) => {
    const m = e.data
    if (!m || m.jsonrpc !== '2.0') return
    if (m.method) status(m.method.split('/').pop())
    if (m.id != null && waiting.has(m.id) && !m.method) {
      const w = waiting.get(m.id); waiting.delete(m.id)
      m.error ? w.rej(new Error(m.error.message || 'Failed')) : w.res(m.result)
      return
    }
    if (m.method === 'ui/notifications/tool-result') take(m.params && m.params.structuredContent)
    if (m.method === 'ui/notifications/host-context-changed') {
      theme(m.params && m.params.theme)
      fit(m.params && m.params.containerDimensions && m.params.containerDimensions.maxHeight)
    }
  })
  const oai = () => window.openai
  const timeout = (p, name) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error('ChatGPT did not run ' + name + ' for the card')), 12000))])
  async function callTool(name, args) {
    if (oai() && oai().callTool) {
      try { return await timeout(oai().callTool(name, args), name) } catch (e) { /* try the bridge */ }
    }
    return timeout(request('tools/call', { name, arguments: args }), name)
  }
  /** The board from whatever shape a host hands back. */
  const boardIn = (r) => r && (r.structuredContent || (r.result && r.result.structuredContent) || (Array.isArray(r.goals) ? r : null))

  let dark = matchMedia('(prefers-color-scheme: dark)').matches
  function theme(t) {
    if (t !== 'dark' && t !== 'light') return
    if ((t === 'dark') === dark) return
    dark = t === 'dark'
    if (board) draw()
  }

  // --- size: tell the host how tall the card is (only when it changes), scroll inside if it caps us ---
  let cap = 0
  function fit(max) {
    if (!max || !isFinite(max) || max === cap) return
    cap = max
    const el = document.querySelector('.wrap')
    el.style.maxHeight = max + 'px'
    el.classList.add('capped')
  }
  // One measure (the card's own box), sent only when it really changes. If the host and the card ever
  // start bouncing between two heights, settle on the taller one and stop answering the bounce.
  let told = 0
  let ready = false
  const recent = []
  function tellSize() {
    if (!ready || !board) return
    const h = Math.ceil(document.querySelector('.wrap').getBoundingClientRect().height)
    if (!h || Math.abs(h - told) < 2) return
    const now = Date.now()
    while (recent.length && now - recent[0].t > 1500) recent.shift()
    if (recent.length >= 4 && recent.some((r) => Math.abs(r.h - h) < 2)) return
    recent.push({ h, t: now })
    told = h
    send({ jsonrpc: '2.0', method: 'ui/notifications/size-changed', params: { height: h } })
    if (oai() && oai().notifyIntrinsicHeight) { try { oai().notifyIntrinsicHeight(h) } catch (e) {} }
    remember('brick.h', h)
  }
  // ChatGPT can reload the card (when the answer finishes, say): keep the last board and height so it
  // comes back at full size at once, instead of a short "Loading" card that then jumps open
  function remember(k, v) { try { localStorage.setItem(k, typeof v === 'string' ? v : JSON.stringify(v)) } catch (e) {} }
  function recall(k) { try { const v = localStorage.getItem(k); return v && JSON.parse(v) } catch (e) { return null } }
  let sizing = 0
  new ResizeObserver(() => { cancelAnimationFrame(sizing); sizing = requestAnimationFrame(tellSize) }).observe(document.querySelector('.wrap'))

  // --- helpers ---
  const DAY = 86400000
  const $ = (tag, cls, text) => { const el = document.createElement(tag); if (cls) el.className = cls; if (text != null) el.textContent = text; return el }
  const MON = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec']
  const WD = ['Mon','Tue','Wed','Thu','Fri','Sat','Sun']
  const dayOf = (s) => { const [y, m, d] = s.slice(0, 10).split('-').map(Number); return Date.UTC(y, m - 1, d) }
  const iso = (t) => new Date(t).toISOString().slice(0, 10)
  function label(at) {
    const diff = Math.round((dayOf(at) - dayOf(board.today)) / DAY)
    if (diff === 0) return 'Today'
    if (diff === 1) return 'Tomorrow'
    if (diff === -1) return 'Yesterday'
    const d = new Date(dayOf(at))
    const sameYear = d.getUTCFullYear() === new Date(dayOf(board.today)).getUTCFullYear()
    return MON[d.getUTCMonth()] + ' ' + d.getUTCDate() + (sameYear ? '' : ', ' + String(d.getUTCFullYear()).slice(2))
  }
  const late = (at) => dayOf(at) <= dayOf(board.today)
  function colors(goalId) {
    const g = board.goals.find((x) => x.id === goalId)
    const c = g && (dark ? g.dark : g.light)
    const base = (g && g.color) || '#8E8E8E'
    return {
      fill: (c && c.fill) || 'color-mix(in srgb, ' + ((c && c.text) || base) + ' 14%, var(--panel))',
      text: (c && c.text) || (g ? base : 'var(--muted)'),
    }
  }
  const paint = (el, goalId) => { const c = colors(goalId); el.style.setProperty('--fill', goalId || board.goals.some((g) => g.id === goalId) ? c.fill : 'var(--pill)'); el.style.setProperty('--text', c.text) }
  function oops(e) { document.getElementById('err').textContent = e ? ((e && e.message) || String(e)) : '' }

  let shown = ''
  function take(data) {
    if (!data || !Array.isArray(data.goals)) return
    const key = JSON.stringify(data)
    if (key === shown) return // same board again (ChatGPT re-sends it): nothing to redraw
    shown = key
    board = data
    document.querySelector('.wrap').style.minHeight = ''
    remember('brick.board', key)
    try { draw() } catch (e) { oops('Could not draw the board: ' + (e && e.message)) }
    tellSize()
  }

  // --- changing things: show it at once, then let Brick confirm ---
  function findStep(id) {
    for (const c of [...board.goals, board.loose]) {
      for (const list of [c.open, c.doneToday]) { const i = list.findIndex((t) => t.id === id); if (i >= 0) return { c, list, i } }
    }
  }
  async function act(name, args, guess) {
    oops('')
    const before = JSON.stringify(board)
    if (guess) { try { guess(); shown = ''; draw() } catch (e) {} }
    try {
      const r = await callTool(name, args)
      if (r && r.isError) throw new Error((r.content && r.content[0] && r.content[0].text) || 'Brick said no')
      const next = boardIn(r)
      if (next) take(next)
      else take(boardIn(await callTool('show_board', {})))
    } catch (e) {
      board = JSON.parse(before); draw(); oops(e)
    }
  }
  function tick(id, done) {
    act(done ? 'reopen_step' : 'complete_step', { step: id }, () => {
      const f = findStep(id); if (!f) return
      const [t] = f.list.splice(f.i, 1)
      ;(done ? f.c.open : f.c.doneToday)[done ? 'unshift' : 'push'](t)
    })
  }
  function openApp(e) {
    e.preventDefault()
    const url = board.app
    if (oai() && oai().openExternal) return oai().openExternal({ href: url })
    request('ui/open-link', { url }).catch(() => window.open(url, '_blank'))
  }

  // --- drawing ---
  function stepRow(t, done) {
    const li = $('li', done ? 'done' : '')
    const box = $('button', 'box', done ? '✓' : ''); box.title = done ? 'Undo' : 'Done'
    box.onclick = () => tick(t.id, done)
    const name = $('span', 't', t.title)
    if (!done) {
      // click the words to rename, like in the app: Enter saves, Esc puts it back
      name.contentEditable = 'plaintext-only'
      if (name.contentEditable !== 'plaintext-only') name.contentEditable = 'true'
      name.spellcheck = false
      name.onkeydown = (e) => {
        if (e.key === 'Enter') { e.preventDefault(); name.blur() }
        if (e.key === 'Escape') { name.textContent = t.title; name.blur() }
      }
      name.onblur = () => {
        const title = name.textContent.split(String.fromCharCode(10)).join(' ').trim()
        if (!title) { name.textContent = t.title; return }
        if (title === t.title) return
        act('edit_step', { step: t.id, title }, () => { const f = findStep(t.id); if (f) f.list[f.i].title = title })
      }
    }
    li.append(box, name)
    if (!done && t.due) li.append($('span', 'pill num' + (late(t.due) ? ' late' : ''), label(t.due)))
    const x = $('button', 'x', '✕'); x.title = 'Delete'; x.setAttribute('aria-label', 'Delete ' + t.title)
    x.onclick = () => act('delete_step', { step: t.id }, () => { const f = findStep(t.id); if (f) f.list.splice(f.i, 1) })
    li.append(x)
    return li
  }
  function column(title, goalId, col, extra) {
    const c = $('div', 'col'); paint(c, goalId)
    const h = $('div', 'head'); h.append($('b', '', title)); if (extra) h.append($('span', 'pill num', extra)); c.append(h)
    const ul = $('ul')
    const key = goalId || 'loose'
    const many = col.open.length > SHOWN
    const cut = many && !opened.has(key)
    const wrap = $('div', 'more-wrap' + (cut ? ' cut' : ''))
    const row = (t, done) => ul.append(stepRow(t, done))
    col.open.forEach((t) => row(t, false))
    wrap.append(ul)
    const tail = $('ul')
    const add = $('li', 'add'); add.append($('span', 'plus', '+'))
    const input = $('input'); input.placeholder = 'Add a step'
    input.onkeydown = (e) => {
      if (e.key !== 'Enter' || !input.value.trim()) return
      const title = input.value.trim(); input.value = ''
      act('add_step', goalId ? { title, goal: goalId } : { title }, () => col.open.push({ id: 'new-' + Date.now(), title }))
    }
    add.append(input)
    c.append(wrap)
    if (many) {
      const more = $('button', 'more', cut ? 'Show ' + (col.open.length - SHOWN) + ' more' : 'Show less')
      more.onclick = () => { cut ? opened.add(key) : opened.delete(key); draw() }
      c.append(more)
    }
    tail.append(add)
    // done steps go under "Add a step", outside the faded part
    const doneList = $('ul'); doneList.style.padding = '0'
    col.doneToday.forEach((t) => { row(t, true); doneList.append(ul.lastChild) })
    tail.append(...doneList.children)
    tail.style.paddingTop = '0'
    c.append(tail)
    if (cut) caps.push(() => {
      // cap at the bottom of the sixth step, then fade
      const sixth = ul.children[SHOWN - 1]
      if (sixth) wrap.style.setProperty('--cap', (sixth.offsetTop + sixth.offsetHeight + 30) + 'px')
    })
    return c
  }
  function drawList(view) {
    const cols = $('div', 'cols')
    board.goals.forEach((g) => cols.append(column(g.title, g.id, g, g.deadline ? 'due ' + label(g.deadline) : '')))
    // every column side by side, all in view: they share the width
    const n = Math.max(1, cols.children.length)
    cols.style.gridTemplateColumns = 'repeat(' + n + ', minmax(0, 1fr))'
    if (board.goals.length) view.append(cols)
    // steps with no goal float on their own under the columns, as on the app's board: no column of their own
    const lo = board.loose
    if (lo.open.length || lo.doneToday.length || !board.goals.length) {
      const free = $('div', 'free')
      const ul = $('ul'); ul.style.gridTemplateColumns = 'repeat(' + n + ', minmax(0, 1fr))'
      lo.open.forEach((t) => ul.append(stepRow(t, false)))
      lo.doneToday.forEach((t) => ul.append(stepRow(t, true)))
      const add = $('li', 'add'); add.append($('span', 'plus', '+'))
      const input = $('input'); input.placeholder = 'Add a step'
      input.onkeydown = (e) => {
        if (e.key !== 'Enter' || !input.value.trim()) return
        const title = input.value.trim(); input.value = ''
        act('add_step', { title }, () => lo.open.push({ id: 'new-' + Date.now(), title }))
      }
      add.append(input); ul.append(add)
      free.append(ul)
      view.append(free)
    }
  }
  function drawCalendar(view) {
    const today = dayOf(board.today)
    if (weekStart == null) weekStart = today - ((new Date(today).getUTCDay() + 6) % 7) * DAY
    const nav = $('div', 'cal-nav')
    const prev = $('button', '', '‹'), now = $('button', '', 'Today'), next = $('button', '', '›')
    prev.onclick = () => { weekStart -= 7 * DAY; draw() }
    next.onclick = () => { weekStart += 7 * DAY; draw() }
    now.onclick = () => { weekStart = null; draw() }
    const end = new Date(weekStart + 6 * DAY)
    const a = new Date(weekStart)
    nav.append(prev, now, next, $('b', '', MON[a.getUTCMonth()] + ' ' + a.getUTCDate() + ' – ' + MON[end.getUTCMonth()] + ' ' + end.getUTCDate()))
    const week = $('div', 'week')
    const cal = board.calendar || { bricks: [], planned: [] }
    for (let i = 0; i < 7; i++) {
      const d = weekStart + i * DAY, key = iso(d)
      const cell = $('div', 'day' + (d === today ? ' today' : ''))
      const dn = $('div', 'dn'); dn.append($('span', '', WD[i]), $('span', 'num', String(new Date(d).getUTCDate()))); cell.append(dn)
      const chip = (x, plan) => { const el = $('div', 'chip' + (plan ? ' plan' : ''), x.title); el.title = (x.at.length > 10 ? x.at.slice(11) + '  ' : '') + x.title; paint(el, x.goalId); cell.append(el) }
      cal.bricks.filter((b) => b.at.slice(0, 10) === key).sort((x, y) => x.at < y.at ? -1 : 1).forEach((b) => chip(b, false))
      cal.planned.filter((p) => p.at.slice(0, 10) === key).sort((x, y) => x.at < y.at ? -1 : 1).forEach((p) => chip(p, true))
      week.append(cell)
    }
    view.append(nav, week)
  }
  function draw() {
    document.documentElement.classList.toggle('dark', dark)
    const d = new Date(dayOf(board.today))
    document.getElementById('today').textContent = WD[(d.getUTCDay() + 6) % 7] + ', ' + MON[d.getUTCMonth()] + ' ' + d.getUTCDate()
    const link = document.getElementById('open')
    if (board.app) { link.hidden = false; link.href = board.app; link.onclick = openApp }
    document.getElementById('tab-list').classList.toggle('on', mode === 'list')
    document.getElementById('tab-cal').classList.toggle('on', mode === 'cal')
    const view = document.getElementById('view'); view.replaceChildren()
    caps = []
    mode === 'cal' ? drawCalendar(view) : drawList(view)
    caps.forEach((f) => f())
  }
  document.getElementById('tab-list').onclick = () => { mode = 'list'; if (board) draw() }
  document.getElementById('tab-cal').onclick = () => { mode = 'cal'; if (board) draw() }

  async function fetchBoard() {
    if (shown) return
    status('asking Brick')
    try {
      take(boardIn(await callTool('show_board', {})))
      if (!shown) oops('Brick sent no board. Ask again: show my Brick board.')
    } catch (e) { if (!shown) oops(e) }
  }

  // --- start, once everything above exists ---
  request('ui/initialize', { protocolVersion: '2026-01-26', appInfo: { name: 'Brick', version: '1' }, appCapabilities: { availableDisplayModes: ['inline', 'fullscreen'] } })
    .then((r) => {
      status('connected')
      const ctx = (r && r.hostContext) || {}
      theme(ctx.theme)
      fit(ctx.containerDimensions && ctx.containerDimensions.maxHeight)
    })
    .catch((e) => status(e.message))
    .then(() => { send({ jsonrpc: '2.0', method: 'ui/notifications/initialized', params: {} }); ready = true; tellSize() })
  // window.openai needs no handshake: it can hear the height right away
  if (oai()) ready = true
  const fromOpenAI = () => { if (oai()) { theme(oai().theme); fit(oai().maxHeight); if (oai().toolOutput && !shown) { lastOutput = oai().toolOutput; take(lastOutput) } } }
  if (oai()) status('window.openai')
  // ChatGPT sends this for every change it makes (size too): only redraw for a new board, or the theme
  let lastOutput = null
  window.addEventListener('openai:set_globals', () => {
    if (!oai()) return
    theme(oai().theme)
    fit(oai().maxHeight)
    const out = oai().toolOutput
    if (out && out !== lastOutput) { lastOutput = out; take(out) }
    tellSize()
  })
  fromOpenAI()
  if (!board) {
    // a reload: hold the last known height (and draw the last board) until the fresh one lands
    const h = recall('brick.h')
    if (h) document.querySelector('.wrap').style.minHeight = h + 'px'
    const last = recall('brick.board')
    if (last && Array.isArray(last.goals)) { board = last; try { draw() } catch (e) {} }
    setTimeout(() => { document.querySelector('.wrap').style.minHeight = '' }, 4000)
  }
  let tries = 0
  const look = setInterval(() => {
    if (shown) { document.querySelector('.wrap').style.minHeight = ''; return clearInterval(look) }
    fromOpenAI()
    if (++tries === 6) fetchBoard()
    if (tries > 40) clearInterval(look)
  }, 500)
})()
</script>
</body></html>`
