/*
 * Brick online: the same app, served by a Cloudflare Worker, with your data in
 * a Cloudflare D1 database instead of a file on your Mac.
 *
 * Who you are comes from Cloudflare Access (the login in front of the site):
 * every request carries a token Access signed, and this Worker checks it
 * against Access's public keys. Until ACCESS_TEAM and ACCESS_AUD are set, every
 * /api call is refused, so nothing is ever served to someone who isn't signed in.
 *
 * Data is kept per person (the token's `sub`), so more people can use it later
 * without changing how it's stored.
 */
import { health, log } from '../server/brain.js'
import { sameSecret, serve } from '../server/mcp.js'

const json = (status, body) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } })

export default {
  async fetch(req, env) {
    const url = new URL(req.url)
    if (url.pathname.startsWith('/mcp/')) return mcp(req, env, url)
    if (!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(req)

    const user = await whoIs(req, env)
    if (!user) return json(401, { error: 'sign in first' })
    if (env.ANTHROPIC_API_KEY) globalThis.process.env.ANTHROPIC_API_KEY = env.ANTHROPIC_API_KEY

    try {
      if (url.pathname === '/api/health' && req.method === 'GET') return reply(await health())
      if (url.pathname === '/api/log' && req.method === 'POST') return reply(await log(await req.json().catch(() => null)))
      if (url.pathname === '/api/state') {
        if (req.method === 'GET') {
          const now = await current(env.DB, user)
          return now ? json(200, now) : json(404, { error: 'no saved data yet' })
        }
        // PUT from the app, POST from sendBeacon when a tab closes (sent as text)
        if (req.method === 'PUT' || req.method === 'POST') return save(env.DB, user, await req.text())
      }
      return json(404, { error: 'no such endpoint' })
    } catch (e) {
      console.error('[brick]', e)
      return json(500, { error: 'something went wrong' })
    }
  },
}

const reply = ({ status, body }) => json(status, body)

// --- your data ----------------------------------------------------------------

/*
 * Data brought over from the Mac waits under the user "import" until the first
 * person who signs in (you: the login lets only you in) claims it.
 */
async function current(db, user) {
  let row = await db.prepare('SELECT rev, data FROM states WHERE user = ?').bind(user).first()
  if (!row) {
    await db.prepare("UPDATE states SET user = ? WHERE user = 'import'").bind(user).run()
    row = await db.prepare('SELECT rev, data FROM states WHERE user = ?').bind(user).first()
  }
  return row ? { rev: row.rev, state: JSON.parse(row.data) } : null
}

/*
 * Each save carries the revision it was based on. If the data has moved on
 * (another device saved in between), the save is refused with 409 and the
 * current data, so that device merges instead of overwriting.
 */
async function save(db, user, raw) {
  let body
  try { body = JSON.parse(raw) } catch { return json(400, { error: 'not JSON' }) }
  const state = body?.state
  if (!state || !Array.isArray(state.goals) || !Array.isArray(state.bricks) || typeof body.base !== 'number') {
    return json(400, { error: 'not a Brick save' })
  }
  const out = await write(db, user, state, body.base)
  return out.conflict ? json(409, out.conflict) : json(200, { ok: true, rev: out.rev })
}

/** Save `state` if the data is still at revision `base`; otherwise hand back what's there. */
async function write(db, user, state, base) {
  const now = await current(db, user)
  const rev = now?.rev ?? 0
  if (now && base !== rev) return { conflict: now }

  const data = JSON.stringify(state)
  const at = Date.now()
  const today = new Date(at).toISOString().slice(0, 10)
  const steps = []
  // first save of the day: keep what was there as that day's backup; the last 30 days are kept
  if (now) steps.push(db.prepare('INSERT OR IGNORE INTO backups (user, day, data) VALUES (?, ?, ?)').bind(user, today, JSON.stringify(now.state)))
  steps.push(
    now
      ? db.prepare('UPDATE states SET rev = ?, data = ?, updated_at = ? WHERE user = ? AND rev = ?').bind(rev + 1, data, at, user, rev)
      : db.prepare('INSERT INTO states (user, rev, data, updated_at) VALUES (?, 1, ?, ?) ON CONFLICT(user) DO NOTHING').bind(user, data, at),
  )
  steps.push(db.prepare('DELETE FROM backups WHERE user = ? AND day NOT IN (SELECT day FROM backups WHERE user = ? ORDER BY day DESC LIMIT 30)').bind(user, user))
  const done = await db.batch(steps)
  const wrote = done[now ? 1 : 0]
  if (!wrote.meta.changes) return { conflict: await current(db, user) } // another save got in first
  return { rev: rev + 1 }
}

// --- ChatGPT and your dot (MCP) ------------------------------------------------

/*
 * /mcp/<MCP_TOKEN>, outside the Access login (ChatGPT can't sign in there), so
 * the long secret in the address is the key. Set it with
 *   npx wrangler secret put MCP_TOKEN -c cloud/wrangler.toml
 * and leave /mcp/* out of the Access application (see README). Without the
 * secret every call is refused.
 *
 * Whose data: MCP_USER (your Access id), or else the one person saved here.
 */
async function mcp(req, env, url) {
  const secret = url.pathname.slice('/mcp/'.length).replace(/\/+$/, '')
  if (!sameSecret(secret, env.MCP_TOKEN)) return json(404, { error: 'no such endpoint' })
  if (req.method !== 'POST') return new Response(null, { status: 405, headers: { allow: 'POST' } })
  const user = env.MCP_USER || (await onlyUser(env.DB))
  const store = {
    load: () => (user ? current(env.DB, user) : null),
    save: async (state, base) => !(await write(env.DB, user, state, base)).conflict,
  }
  let body
  try { body = await req.json() } catch { return json(400, { jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }) }
  try {
    const out = await serve('POST', body, { store, tz: env.BRICK_TZ || 'America/New_York', domain: env.BRICK_URL || url.origin })
    return out.body == null ? new Response(null, { status: out.status }) : json(out.status, out.body)
  } catch (e) {
    console.error('[brick mcp]', e)
    return json(500, { jsonrpc: '2.0', id: body?.id ?? null, error: { code: -32603, message: 'something went wrong' } })
  }
}

async function onlyUser(db) {
  const { results } = await db.prepare("SELECT user FROM states WHERE user != 'import' LIMIT 2").all()
  return results.length === 1 ? results[0].user : null
}

// --- who's asking -------------------------------------------------------------

async function whoIs(req, env) {
  if (env.DEV_USER) return env.DEV_USER // only ever set in cloud/.dev.vars, for trying it on this Mac
  if (!env.ACCESS_TEAM || !env.ACCESS_AUD) return null // locked until the login is set up
  const cookie = /(?:^|;\s*)CF_Authorization=([^;]+)/.exec(req.headers.get('cookie') ?? '')?.[1]
  const token = req.headers.get('cf-access-jwt-assertion') ?? cookie
  if (!token) return null
  const claims = await verify(token, env).catch(() => null)
  return claims ? String(claims.sub || claims.email) : null
}

const team = (env) => String(env.ACCESS_TEAM).replace(/^https?:\/\//, '').replace(/\/+$/, '')
const b64 = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (s.length % 4)) % 4)), (c) => c.charCodeAt(0))
const parse = (s) => JSON.parse(new TextDecoder().decode(b64(s)))

let certs = { keys: [], at: 0 }
async function keyFor(env, kid) {
  const find = () => certs.keys.find((k) => k.kid === kid)
  if (!find() || Date.now() - certs.at > 60 * 60 * 1000) {
    const r = await fetch(`https://${team(env)}/cdn-cgi/access/certs`)
    if (r.ok) certs = { keys: (await r.json()).keys ?? [], at: Date.now() }
  }
  return find()
}

/** A token Access signed for this app, still valid. */
async function verify(token, env) {
  const [h, p, s] = token.split('.')
  if (!h || !p || !s) return null
  const header = parse(h)
  const claims = parse(p)
  if (header.alg !== 'RS256') return null
  const jwk = await keyFor(env, header.kid)
  if (!jwk) return null
  const key = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify'])
  const ok = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, b64(s), new TextEncoder().encode(`${h}.${p}`))
  if (!ok) return null
  if (![].concat(claims.aud).includes(env.ACCESS_AUD)) return null
  if (claims.iss !== `https://${team(env)}`) return null
  if (!claims.exp || claims.exp * 1000 < Date.now()) return null
  return claims
}
