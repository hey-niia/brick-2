/* The api, on a laptop. A thin wrapper over brain.js, which /api shares. */
import 'dotenv/config'
import express from 'express'
import { health, log } from './brain.js'

const app = express()
app.use(express.json({ limit: '256kb' }))

const carry = (fn) => async (req, res) => {
  const { status, body } = await fn(req.body)
  res.status(status).json(body)
}

app.get('/api/health', carry(health))
app.post('/api/log', carry(log))

const port = process.env.API_PORT || 8788
app.listen(port, () => console.log(`[brick] api on :${port}`))
