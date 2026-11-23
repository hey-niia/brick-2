import { health } from '../server/brain.js'

export default async function handler(_req, res) {
  const { status, body } = await health()
  res.status(status).json(body)
}
