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

app.get('/api/state', async (_req, res) => {
  try {
    res.type('json').send(await readFile(FILE, 'utf8'))
  } catch {
    res.status(404).json({ error: 'no saved data yet' })
  }
})

async function save(req, res) {
  const state = typeof req.body === 'string' ? JSON.parse(req.body) : req.body
  if (!state || !Array.isArray(state.goals) || !Array.isArray(state.bricks)) {
    return res.status(400).json({ error: 'not a Brick state' })
  }
  await mkdir(BACKUPS, { recursive: true })
  // first save of the day: keep yesterday's file as a backup
  const today = new Date().toISOString().slice(0, 10)
  const daily = join(BACKUPS, `brick-${today}.json`)
  if (existsSync(FILE) && !existsSync(daily)) {
    await copyFile(FILE, daily)
    const old = (await readdir(BACKUPS)).filter((f) => f.startsWith('brick-')).sort().slice(0, -30)
    await Promise.all(old.map((f) => rm(join(BACKUPS, f))))
  }
  // write whole, then swap, so a crash never leaves half a file
  const tmp = `${FILE}.tmp`
  await writeFile(tmp, JSON.stringify(state, null, 1))
  await rename(tmp, FILE)
  res.json({ ok: true, savedAt: Date.now() })
}
app.put('/api/state', (req, res) => save(req, res).catch((e) => res.status(500).json({ error: e.message })))
app.post('/api/state', (req, res) => save(req, res).catch((e) => res.status(500).json({ error: e.message })))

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
