/*
 * Brick on your Mac. Serves the built app, the /api that sorts what you type,
 * and keeps your data in a plain JSON file so it survives browsers, caches and
 * restarts:
 *
 *   ~/Library/Application Support/Brick/brick.json   (override with BRICK_DATA)
 *
 * A copy of each day's first save goes to backups/, and the last 30 are kept.
 */
import 'dotenv/config'
import express from 'express'
import { existsSync } from 'node:fs'
import { mkdir, readFile, readdir, rename, rm, writeFile, copyFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { health, log } from './brain.js'
import { sameSecret, serve } from './mcp.js'

const here = dirname(fileURLToPath(import.meta.url))
const DIST = join(here, '..', 'dist')
const DATA_DIR = process.env.BRICK_DATA || join(homedir(), 'Library', 'Application Support', 'Brick')
const FILE = join(DATA_DIR, 'brick.json')
const BACKUPS = join(DATA_DIR, 'backups')

const app = express()
app.use(express.json({ limit: '20mb' }))
app.use(express.text({ limit: '20mb', type: 'text/plain' })) // sendBeacon on close

const carry = (fn) => async (req, res) => {
  const { status, body } = await fn(req.body)
  res.status(status).json(body)
}

app.get('/api/health', carry(health))
app.post('/api/log', carry(log))

// --- your data, on disk ----------------------------------------------------

/*
 * Each save carries the revision it was based on. If the file has moved on
 * (another window saved in between), the save is refused with 409 and the
 * current file, so that window merges instead of overwriting.
 */
async function current() {
  try {
    const file = JSON.parse(await readFile(FILE, 'utf8'))
    const { _rev = 0, ...state } = file
    return { rev: _rev, state }
  } catch {
    return null
  }
}

app.get('/api/state', async (_req, res) => {
  const now = await current()
  if (!now) return res.status(404).json({ error: 'no saved data yet' })
  res.json(now)
})

async function save(req, res) {
  const body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body
  const state = body?.state
  if (!state || !Array.isArray(state.goals) || !Array.isArray(state.bricks) || typeof body.base !== 'number') {
    return res.status(400).json({ error: 'not a Brick save' })
  }
  const out = await write(state, body.base)
  if (out.conflict) return res.status(409).json(out.conflict)
  res.json({ ok: true, rev: out.rev })
}

/** Save `state` if the file is still at revision `base`; otherwise hand back what's there. */
async function write(state, base) {
  const now = await current()
  const rev = now?.rev ?? 0
  if (now && base !== rev) return { conflict: now }
  await mkdir(BACKUPS, { recursive: true })
  // first save of the day: keep the previous file as a backup
  const today = new Date().toISOString().slice(0, 10)
  const daily = join(BACKUPS, `brick-${today}.json`)
  if (existsSync(FILE) && !existsSync(daily)) {
    await copyFile(FILE, daily)
    const old = (await readdir(BACKUPS)).filter((f) => f.startsWith('brick-')).sort().slice(0, -30)
    await Promise.all(old.map((f) => rm(join(BACKUPS, f))))
  }
  // write whole, then swap, so a crash never leaves half a file
  const tmp = `${FILE}.tmp`
  await writeFile(tmp, JSON.stringify({ ...state, _rev: rev + 1 }, null, 1))
  await rename(tmp, FILE)
  return { rev: rev + 1 }
}
app.put('/api/state', (req, res) => save(req, res).catch((e) => res.status(500).json({ error: e.message })))
app.post('/api/state', (req, res) => save(req, res).catch((e) => res.status(500).json({ error: e.message })))

// --- ChatGPT and your dot (MCP) ----------------------------------------------

/*
 * The address is /mcp/<MCP_TOKEN>: the long secret in it is the key, so keep
 * it to yourself. With no MCP_TOKEN set (24+ characters) it stays shut.
 * ChatGPT can only reach this Mac through a tunnel; Brick online (cloud/) is
 * the usual way.
 */
const mcpStore = {
  load: current,
  save: async (state, base) => !(await write(state, base)).conflict,
}
app.post('/mcp/:secret', async (req, res) => {
  if (!sameSecret(req.params.secret, process.env.MCP_TOKEN)) return res.status(404).json({ error: 'no such endpoint' })
  try {
    const out = await serve('POST', req.body, { store: mcpStore, tz: process.env.BRICK_TZ || 'America/New_York', domain: process.env.BRICK_URL })
    out.body == null ? res.status(out.status).end() : res.status(out.status).json(out.body)
  } catch (e) {
    console.error('[brick mcp]', e)
    res.status(500).json({ jsonrpc: '2.0', id: req.body?.id ?? null, error: { code: -32603, message: 'something went wrong' } })
  }
})
app.get('/mcp/:secret', (_req, res) => res.status(405).set('allow', 'POST').end())

// --- the app itself, once built ---------------------------------------------

if (existsSync(DIST)) {
  app.use(express.static(DIST))
  app.get(/^(?!\/api\/).*/, (_req, res) => res.sendFile(join(DIST, 'index.html')))
}

const port = process.env.API_PORT || 8788
app.listen(port, () => {
  console.log(`[brick] on http://localhost:${port}`)
  console.log(`[brick] data in ${FILE}`)
  console.log(`[brick] sorting with Claude: ${process.env.ANTHROPIC_API_KEY ? 'key set' : 'no key, offline parser'}`)
})
