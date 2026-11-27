import { NUM, SANS, fw } from './palette'
/*
 * The dark before you were born, shared by the timeline and the life grid.
 *
 * Stars hang off the right edge of the dark (your birth) and repeat leftward
 * in tiles, so they travel with that edge when you pan and never stretch.
 */

type Star = { fx: number; fy: number; r: number; phase: number; speed: number }

const SKY: Star[] = (() => {
  let seed = 7
  const r = () => {
    seed = (seed * 16807) % 2147483647
    return seed / 2147483647
  }
  return Array.from({ length: 220 }, () => ({
    fx: r(), fy: r(), r: r() < 0.08 ? 1.6 + r() : 0.5 + r() * 0.9, phase: r() * 6.28, speed: 0.6 + r() * 1.8,
  }))
})()

const TILE = 1100

export function drawSky(
  ctx: CanvasRenderingContext2D,
  o: { edge: number; top: number; bottom: number; width: number; birth: number; rounded?: boolean; textY?: number },
) {
  const { edge, top, bottom, birth } = o
  if (edge <= 0) return
  const t = performance.now() / 1000
  ctx.save()
  const sky = ctx.createLinearGradient(Math.max(0, edge - 900), 0, edge, 0)
  sky.addColorStop(0, '#0B0D1C')
  sky.addColorStop(1, '#1C2140')
  ctx.fillStyle = sky
  ctx.beginPath()
  ctx.roundRect(-20, top, edge + 20, bottom - top, o.rounded ? [0, 10, 10, 0] : 0)
  ctx.fill()
  ctx.clip()
  ctx.fillStyle = '#FFFFFF'
  for (let k = 0; edge - k * TILE > -TILE; k++) {
    for (const s of SKY) {
      const x = edge - k * TILE - s.fx * TILE
      if (x < -4 || x > edge + 4) continue
      const y = top + s.fy * (bottom - top)
      ctx.globalAlpha = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(t * s.speed + s.phase + k))
      ctx.beginPath()
      ctx.arc(x, y, s.r, 0, Math.PI * 2)
      ctx.fill()
    }
  }
  // the words sit in the middle of whatever part of the dark is on screen
  const vis = Math.min(edge, o.width)
  ctx.globalAlpha = Math.min(1, Math.max(0, (vis - 120) / 120))
  if (ctx.globalAlpha > 0) {
    const cx = vis / 2
    const cy = o.textY ?? top + (bottom - top) / 2
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillStyle = '#FFFFFF'
    ctx.font = `${fw(600)} 18px ${SANS}`
    ctx.fillText('You were not born yet', cx, cy - 10)
    ctx.font = `${fw(500)} 13px ${NUM}`
    ctx.fillStyle = 'rgba(255,255,255,0.6)'
    ctx.fillText(`It begins on ${new Date(birth).toLocaleDateString('en-US', { day: 'numeric', month: 'long', year: 'numeric' })}`, cx, cy + 16)
  }
  ctx.restore()
}
