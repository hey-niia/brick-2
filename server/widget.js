/*
 * Your board, drawn inside ChatGPT when show_board runs: a column per goal,
 * like the checklist in the app. Tick a step and it's done in Brick too (it
 * calls complete_step / reopen_step back through ChatGPT); add a step at the
 * bottom of a column.
 *
 * One self-contained page, no outside scripts, so it needs no CSP exceptions.
 * It speaks the MCP Apps bridge (postMessage JSON-RPC) and falls back to
 * ChatGPT's older window.openai helpers.
 *
 * Change the ?v= when the page changes: ChatGPT caches it by this address.
 */
export const WIDGET_URI = 'ui://brick/board.html?v=5'

export const WIDGET = /* html */ `<!doctype html>
<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<style>
  :root { --paper:#fbf8ef; --panel:#fffdf7; --ink:#2b2a26; --muted:#8a867a; --faint:#bdb8aa; --line:rgba(40,38,30,.14); --hover:rgba(40,38,30,.06); }
  @media (prefers-color-scheme: dark) { :root { --paper:#1d1c1a; --panel:#262522; --ink:#ece8de; --muted:#9a968b; --faint:#6b675f; --line:rgba(255,250,235,.14); --hover:rgba(255,250,235,.07); } }
  :root[data-theme="dark"] { --paper:#1d1c1a; --panel:#262522; --ink:#ece8de; --muted:#9a968b; --faint:#6b675f; --line:rgba(255,250,235,.14); --hover:rgba(255,250,235,.07); }
  :root[data-theme="light"] { --paper:#fbf8ef; --panel:#fffdf7; --ink:#2b2a26; --muted:#8a867a; --faint:#bdb8aa; --line:rgba(40,38,30,.14); --hover:rgba(40,38,30,.06); }
  * { box-sizing:border-box; }
  body { margin:0; padding:20px 16px 16px; background:var(--paper); color:var(--ink); font:14px/1.4 -apple-system, BlinkMacSystemFont, "Inter", "Segoe UI", sans-serif; }
  .top { display:flex; justify-content:space-between; align-items:baseline; gap:12px; margin:0 2px 14px; color:var(--muted); font-size:12px; }
  .top a { color:var(--muted); text-decoration:none; border-radius:6px; padding:2px 6px; margin-right:-6px; }
  .top a:hover { background:var(--hover); color:var(--ink); }
  .right { display:flex; gap:12px; align-items:baseline; }
  .top b { color:var(--ink); font-size:14px; }
  .cols { display:flex; gap:12px; overflow-x:auto; align-items:flex-start; padding:2px 2px 6px; margin:-2px -2px 0; scroll-snap-type:x mandatory; }
  .col { flex:1 0 190px; max-width:340px; background:var(--panel); border-radius:10px; box-shadow:0 0 0 1px var(--line); overflow:hidden; scroll-snap-align:start; }
  .head { padding:10px 12px; font-weight:700; display:flex; justify-content:space-between; gap:8px; background:var(--c); color:var(--on); }
  .head small { font-weight:500; opacity:.75; white-space:nowrap; }
  ul { list-style:none; margin:0; padding:4px 0 6px; }
  li { display:flex; gap:9px; align-items:flex-start; padding:6px 12px; }
  .box { width:19px; height:19px; flex:none; margin-top:1px; border-radius:5px; border:1.5px solid color-mix(in srgb, var(--c) 70%, var(--ink)); background:transparent; padding:0; cursor:pointer; display:grid; place-items:center; color:var(--on); font-size:12px; font-weight:800; }
  .box:hover { background:color-mix(in srgb, var(--c) 25%, transparent); }
  .done .box { background:var(--c); border-color:var(--c); }
  .t { flex:1; min-width:0; overflow-wrap:anywhere; }
  .done .t { color:var(--muted); text-decoration:line-through; }
  .due { flex:none; font-size:11px; color:var(--muted); padding-top:2px; font-variant-numeric:tabular-nums; }
  .due.today { color:var(--ink); font-weight:600; }
  .add input { flex:1; border:0; background:transparent; font:inherit; color:inherit; outline:none; padding:0; }
  .add input::placeholder { color:var(--faint); }
  .plus { width:19px; text-align:center; color:var(--faint); flex:none; }
  .busy { opacity:.5; pointer-events:none; }
  .empty { padding:24px; text-align:center; color:var(--muted); }
  .err { margin-top:8px; color:#c0392b; font-size:12px; min-height:1em; }
</style></head>
<body>
<div class="top"><b>Brick</b><span class="right"><span id="today"></span><a id="open" href="#" hidden>Calendar ↗</a></span></div>
<div id="cols" class="cols"><div class="empty">Loading your board…</div></div>
<div id="err" class="err"></div>
<script>
(() => {
  let board = null
  // what the card is doing, shown until the board arrives (so a stuck card says where it's stuck)
  const steps = []
  const status = (t) => { steps.push(t); const el = document.querySelector('#cols .empty'); if (el) el.textContent = 'Loading your board… (' + steps.join(' · ') + ')' }
  window.addEventListener('error', (e) => status('error: ' + e.message))
  status('started')
  // --- talking to ChatGPT: the MCP Apps bridge, or window.openai on older hosts ---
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
    if (m.method === 'ui/notifications/host-context-changed') theme(m.params && m.params.theme)
  })
  const oai = () => window.openai
  async function callTool(name, args) {
    const call = oai() && oai().callTool ? oai().callTool(name, args) : request('tools/call', { name, arguments: args })
    return Promise.race([call, new Promise((_, rej) => setTimeout(() => rej(new Error('ChatGPT did not run ' + name + ' for the card')), 10000))])
  }
  function theme(t) { if (t === 'dark' || t === 'light') document.documentElement.dataset.theme = t }

  async function fetchBoard() {
    if (board) return
    status('asking Brick')
    try {
      const r = await callTool('show_board', {})
      take(r && (r.structuredContent || (r.result && r.result.structuredContent)))
      if (!board) oops('Brick sent no board. Ask again: show my Brick board.')
    } catch (e) { if (!board) oops(e) }
  }

  // --- the board ---
  const $ = (tag, cls, text) => { const el = document.createElement(tag); if (cls) el.className = cls; if (text != null) el.textContent = text; return el }
  function onColor(hex) {
    const m = /^#?([0-9a-f]{6})$/i.exec(hex || '')
    if (!m) return 'var(--ink)'
    const n = parseInt(m[1], 16), r = n >> 16, g = (n >> 8) & 255, b = n & 255
    return (0.299 * r + 0.587 * g + 0.114 * b) > 150 ? '#2b2a26' : '#fffdf7'
  }
  function take(data) {
    if (!data || !Array.isArray(data.goals)) return
    board = data
    try { draw() } catch (e) { oops('Could not draw the board: ' + (e && e.message)) }
  }
  function short(due) {
    if (!due) return ''
    const [day, time] = due.split(' ')
    if (day === board.today) return time || 'today'
    const d = new Date(day + 'T12:00:00')
    return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) + (time ? ' ' + time : '')
  }
  function oops(e) { document.getElementById('err').textContent = (e && e.message) || String(e) }
  async function act(el, name, args) {
    el.classList.add('busy'); oops('')
    try {
      const r = await callTool(name, args)
      if (r && r.isError) throw new Error((r.content && r.content[0] && r.content[0].text) || 'Failed')
      take(r && r.structuredContent)
    } catch (e) { oops(e) } finally { el.classList.remove('busy') }
  }
  function column(title, color, col, goalId, extra) {
    const c = $('div', 'col')
    c.style.setProperty('--c', color); c.style.setProperty('--on', onColor(color))
    const h = $('div', 'head'); h.append($('span', '', title)); if (extra) h.append($('small', '', extra)); c.append(h)
    const ul = $('ul')
    const row = (t, done) => {
      const li = $('li', done ? 'done' : '')
      const box = $('button', 'box', done ? '✓' : ''); box.title = done ? 'Undo' : 'Done'
      box.onclick = () => act(li, done ? 'reopen_step' : 'complete_step', { step: t.id })
      li.append(box, $('span', 't', t.title))
      if (!done && t.due) li.append($('span', 'due' + (t.due.startsWith(board.today) ? ' today' : ''), short(t.due)))
      ul.append(li)
    }
    col.open.forEach((t) => row(t, false))
    const add = $('li', 'add'); add.append($('span', 'plus', '+'))
    const input = $('input'); input.placeholder = 'Add a step'
    input.onkeydown = (e) => { if (e.key === 'Enter' && input.value.trim()) { const title = input.value.trim(); input.value = ''; act(add, 'add_step', goalId ? { title, goal: goalId } : { title }) } }
    add.append(input); ul.append(add)
    col.doneToday.forEach((t) => row(t, true))
    c.append(ul)
    return c
  }
  function openApp(e) {
    e.preventDefault()
    const url = board.app
    if (oai() && oai().openExternal) return oai().openExternal({ href: url })
    request('ui/open-link', { url }).catch(() => window.open(url, '_blank'))
  }
  function draw() {
    const link = document.getElementById('open')
    if (board.app) { link.hidden = false; link.href = board.app; link.onclick = openApp }
    document.getElementById('today').textContent = new Date(board.today + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })
    const cols = document.getElementById('cols'); cols.replaceChildren()
    board.goals.forEach((g) => cols.append(column(g.title, g.color, g, g.id, g.deadline ? 'by ' + short(g.deadline) : '')))
    if (board.loose.open.length || board.loose.doneToday.length || !board.goals.length) cols.append(column('Loose', '#d9d4c6', board.loose, '', ''))
  }
  // --- start, once everything above exists ---
  request('ui/initialize', { protocolVersion: '2026-01-26', appInfo: { name: 'Brick', version: '1' }, appCapabilities: { availableDisplayModes: ['inline', 'fullscreen'] } })
    .then((r) => { status('connected'); theme(r && r.hostContext && r.hostContext.theme) })
    .catch((e) => status(e.message))
    .then(() => { send({ jsonrpc: '2.0', method: 'ui/notifications/initialized', params: {} }) })
  const fromOpenAI = () => { if (oai()) { theme(oai().theme); if (oai().toolOutput) take(oai().toolOutput) } }
  if (oai()) status('window.openai')
  window.addEventListener('openai:set_globals', fromOpenAI)
  fromOpenAI()
  // Hosts differ in how (and whether) they hand the result over. Keep looking,
  // and if nothing has come after a moment, ask Brick for the board directly.
  let tries = 0
  const look = setInterval(() => {
    if (board) return clearInterval(look)
    fromOpenAI()
    if (++tries === 6) fetchBoard()
    if (tries > 40) clearInterval(look)
  }, 500)
})()
</script>
</body></html>`
