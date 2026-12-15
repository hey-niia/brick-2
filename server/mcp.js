/*
 * Brick as an MCP server, so ChatGPT (and your dot) can read and change your
 * board: you talk to the dot, Brick shows it.
 *
 * Plain JSON-RPC over HTTP POST (MCP "streamable HTTP", answering with JSON,
 * no sessions), so the same handler runs in express on your Mac and in the
 * Cloudflare Worker. `store` is where the data lives:
 *   load()             → { rev, state } or null
 *   save(state, base)  → true, or false when someone saved since `base`
 *
 * show_board also comes with a small page (widget.js) that ChatGPT draws in
 * the chat: your goal columns, steps you can tick off right there.
 */
import { addStep, board, bricksBetween, completeStep, deleteStep, editStep, readWhen, reopenStep, show, startOfDay } from './board.js'
import { WIDGET, WIDGET_URI } from './widget.js'

const VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26']
const NAME = 'brick'

const INSTRUCTIONS = `Brick is the user's goal tracker. Its board has a column per goal (up to three), each with open steps; steps can also be loose (no goal). Ticking a step off lays a "brick" on the user's calendar, so completed work stacks up. Steps can be planned for a day or a time ("due"), and then show on the calendar as planned.
Use show_board to see the board and step ids before changing anything. When the user says they did something, complete the matching step (or add it and complete it). When they plan something, add a step with a due date. Dates are in the user's time zone, written as YYYY-MM-DD or YYYY-MM-DD HH:mm. Never invent goals: put a step under an existing goal or leave it loose.`

const when = { type: 'string', description: 'YYYY-MM-DD, or YYYY-MM-DD HH:mm for a time of day, in the user\'s time zone' }
const which = { type: 'string', description: 'The step\'s id from show_board (or its exact title)' }
const RO = { readOnlyHint: true, destructiveHint: false, openWorldHint: false }
const RW = { readOnlyHint: false, destructiveHint: false, openWorldHint: false }
const FROM_CARD = { ui: { visibility: ['model', 'app'] }, 'openai/widgetAccessible': true }

const TOOLS = [
  {
    name: 'show_board',
    title: 'Show my Brick board',
    description: 'Show the board: each goal with its open steps (today\'s first, then planned, then the rest) and the steps done today, plus loose steps. Returns step ids for the other tools. Shows the board in the chat.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    annotations: RO,
    _meta: { ui: { resourceUri: WIDGET_URI, visibility: ['model', 'app'] }, 'openai/outputTemplate': WIDGET_URI, 'openai/widgetAccessible': true, 'openai/toolInvocation/invoking': 'Opening your board', 'openai/toolInvocation/invoked': 'Your board' },
  },
  {
    name: 'add_step',
    title: 'Add a step',
    description: 'Add a step under a goal (by its title or id), or loose when no goal fits. Give due to plan it for a day or a time; it then shows on the calendar.',
    inputSchema: {
      type: 'object',
      properties: { title: { type: 'string', description: 'The step, short, in the user\'s words' }, goal: { type: 'string', description: 'Goal title or id; leave out for a loose step' }, due: when },
      required: ['title'],
      additionalProperties: false,
    },
    annotations: RW,
    _meta: FROM_CARD,
  },
  {
    name: 'complete_step',
    title: 'Tick a step off',
    description: 'Mark a step done. It becomes a brick on the calendar, now, or at `at` if the user did it earlier.',
    inputSchema: { type: 'object', properties: { step: which, at: when }, required: ['step'], additionalProperties: false },
    annotations: RW,
    _meta: FROM_CARD,
  },
  {
    name: 'reopen_step',
    title: 'Undo a done step',
    description: 'Untick a done step: its brick is taken off the calendar and the step is open again.',
    inputSchema: { type: 'object', properties: { step: which }, required: ['step'], additionalProperties: false },
    annotations: RW,
    _meta: FROM_CARD,
  },
  {
    name: 'edit_step',
    title: 'Change a step',
    description: 'Rename a step, plan it for another day or time (due; empty string clears it), or move it to another goal (goal; "loose" for none).',
    inputSchema: {
      type: 'object',
      properties: { step: which, title: { type: 'string' }, due: { type: 'string', description: `${when.description}; empty string to clear` }, goal: { type: 'string', description: 'Goal title or id, or "loose"' } },
      required: ['step'],
      additionalProperties: false,
    },
    annotations: RW,
    _meta: FROM_CARD,
  },
  {
    name: 'delete_step',
    title: 'Delete a step',
    description: 'Delete a step from the board, when the user no longer wants it. A brick it already laid stays on the calendar.',
    inputSchema: { type: 'object', properties: { step: which }, required: ['step'], additionalProperties: false },
    annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: false },
    _meta: FROM_CARD,
  },
  {
    name: 'list_bricks',
    title: 'What I got done',
    description: 'The bricks (finished work) laid between two days, inclusive. Use for "what did I do this week" and recaps.',
    inputSchema: { type: 'object', properties: { from: { type: 'string', description: 'YYYY-MM-DD' }, to: { type: 'string', description: 'YYYY-MM-DD, default today' } }, required: ['from'], additionalProperties: false },
    annotations: RO,
  },
]

const WIDGET_RESOURCE = (domain) => ({
  uri: WIDGET_URI,
  name: 'Brick board',
  mimeType: 'text/html;profile=mcp-app',
  _meta: {
    ui: { prefersBorder: true, ...(domain ? { domain } : {}), csp: { connectDomains: [], resourceDomains: [] } },
    ...(domain ? { 'openai/widgetDomain': domain } : {}),
    'openai/widgetCSP': { connect_domains: [], resource_domains: [] },
    'openai/widgetDescription': 'The user\'s Brick board: goal columns with their steps. The user can tick steps off, rename and delete them, and add new ones in it.',
  },
})

class Oops extends Error {}

/** One change to the saved data, retried if the app saved in between. */
async function change(store, fn) {
  for (let i = 0; i < 4; i++) {
    const now = await store.load()
    if (!now) throw new Oops('Brick has no saved data yet. Open Brick once first.')
    const out = fn(now.state)
    if (out.state === now.state) return out
    if (await store.save(out.state, now.rev)) return out
  }
  throw new Oops('Brick was busy saving, try again.')
}

/** Tool name + arguments → { text for the model, data for the board }. */
async function run(name, args, { store, tz, domain }) {
  const read = async () => {
    const now = await store.load()
    if (!now) throw new Oops('Brick has no saved data yet. Open Brick once first.')
    return now.state
  }
  const view = (s) => ({ ...board(s, tz), ...(domain ? { app: domain } : {}) })
  const line = (t) => `"${t.title}" (${t.id})${t.due ? `, planned ${show(t.due, tz)}` : ''}`

  switch (name) {
    case 'show_board': {
      const b = view(await read())
      const col = (title, c) => `${title}\n${c.open.map((t) => `  [ ] ${t.title} (${t.id})${t.due ? ` – ${t.due}` : ''}`).join('\n') || '  (nothing open)'}${c.doneToday.length ? `\n${c.doneToday.map((t) => `  [x] ${t.title} (${t.id})`).join('\n')}` : ''}`
      const text = [`Today is ${b.today} (${b.timeZone}).`, ...b.goals.map((g) => col(`${g.title}${g.deadline ? ` – deadline ${g.deadline}` : ''}`, g)), (b.loose.open.length || b.loose.doneToday.length) ? col('Loose steps', b.loose) : ''].filter(Boolean).join('\n\n')
      return { text, data: b }
    }
    case 'add_step': {
      const { state, step } = await change(store, (s) => addStep(s, args, tz))
      return { text: `Added ${line(step)}.`, data: view(state) }
    }
    case 'complete_step': {
      const { state, step, already } = await change(store, (s) => completeStep(s, args.step, args.at, tz))
      return { text: already ? `"${step.title}" was already done.` : `Done: "${step.title}". A brick is on the calendar at ${show(step.done, tz)}.`, data: view(state) }
    }
    case 'reopen_step': {
      const { state, step, already } = await change(store, (s) => reopenStep(s, args.step))
      return { text: already ? `"${step.title}" wasn't done.` : `"${step.title}" is open again and its brick is gone.`, data: view(state) }
    }
    case 'edit_step': {
      const { state, step } = await change(store, (s) => editStep(s, args.step, args, tz))
      return { text: `Now ${line(step)}.`, data: view(state) }
    }
    case 'delete_step': {
      const { state, step } = await change(store, (s) => deleteStep(s, args.step))
      return { text: `Deleted "${step.title}".`, data: view(state) }
    }
    case 'list_bricks': {
      const from = startOfDay(readWhen(args.from, tz), tz)
      const last = startOfDay(args.to ? readWhen(args.to, tz) : Date.now(), tz)
      const end = startOfDay(last + 36 * 3_600_000, tz) // the start of the day after, summer time or not
      const bricks = bricksBetween(await read(), from, end, tz)
      const text = bricks.length ? bricks.map((b) => `${b.when} – ${b.what}${b.goal ? ` (${b.goal})` : ''}`).join('\n') : 'No bricks in that time.'
      return { text, data: { bricks } }
    }
    default:
      throw new Oops(`No tool "${name}"`)
  }
}

const ok = (id, result) => ({ jsonrpc: '2.0', id, result })
const fail = (id, code, message) => ({ jsonrpc: '2.0', id, error: { code, message } })

/**
 * One JSON-RPC message in, the reply out (null for a notification, which gets
 * a bare 202). ctx: { store, tz, domain }.
 */
export async function handle(msg, ctx) {
  if (!msg || msg.jsonrpc !== '2.0' || typeof msg.method !== 'string') return fail(msg?.id ?? null, -32600, 'Invalid request')
  const { id, method, params = {} } = msg
  if (id === undefined || id === null) return null // notifications/initialized and friends

  switch (method) {
    case 'initialize':
      return ok(id, {
        protocolVersion: VERSIONS.includes(params.protocolVersion) ? params.protocolVersion : VERSIONS[0],
        capabilities: { tools: { listChanged: false }, resources: { listChanged: false } },
        serverInfo: { name: NAME, title: 'Brick', version: '2.0.0' },
        instructions: INSTRUCTIONS,
      })
    case 'ping':
      return ok(id, {})
    case 'tools/list':
      return ok(id, { tools: TOOLS })
    case 'resources/list':
      return ok(id, { resources: [WIDGET_RESOURCE(ctx.domain)] })
    case 'resources/templates/list':
      return ok(id, { resourceTemplates: [] })
    case 'resources/read':
      // ChatGPT can hold on to an older address of the board (?v=…) until the plugin is refreshed: serve today's page there too
      if (String(params.uri ?? '').split('?')[0] !== WIDGET_URI.split('?')[0]) return fail(id, -32002, 'No such resource')
      return ok(id, { contents: [{ ...WIDGET_RESOURCE(ctx.domain), uri: params.uri, text: WIDGET }] })
    case 'prompts/list':
      return ok(id, { prompts: [] })
    case 'tools/call': {
      try {
        const { text, data } = await run(params.name, params.arguments ?? {}, ctx)
        return ok(id, { content: [{ type: 'text', text }], structuredContent: data })
      } catch (e) {
        // a mistake the model can fix (wrong id, bad date) goes back to it as a tool error
        if (!(e instanceof Oops) && !(e instanceof Error)) throw e
        if (e instanceof TypeError || e instanceof ReferenceError) console.error('[brick mcp]', e)
        return ok(id, { content: [{ type: 'text', text: e.message }], isError: true })
      }
    }
    default:
      return fail(id, -32601, `Method not found: ${method}`)
  }
}

/** The HTTP side, for both servers: a Request-like { method, body } → { status, body }. */
export async function serve(method, body, ctx) {
  if (method === 'GET') return { status: 405, body: { error: 'POST JSON-RPC here' } } // no server-sent stream
  if (method !== 'POST') return { status: 405, body: { error: 'POST only' } }
  if (Array.isArray(body)) {
    const out = (await Promise.all(body.map((m) => handle(m, ctx)))).filter(Boolean)
    return out.length ? { status: 200, body: out } : { status: 202, body: null }
  }
  const out = await handle(body, ctx)
  return out ? { status: 200, body: out } : { status: 202, body: null }
}

/** The secret part of the MCP address, compared without leaking its length or content through timing. */
export function sameSecret(given, secret) {
  if (!secret || secret.length < 24 || typeof given !== 'string') return false
  let diff = given.length ^ secret.length
  for (let i = 0; i < secret.length; i++) diff |= secret.charCodeAt(i) ^ (given.charCodeAt(i % (given.length || 1)) || 0)
  return diff === 0
}
