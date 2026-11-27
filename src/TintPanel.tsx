import { THEMES, badgeOf, type ThemeKey } from './palette'

type Tints = { goals?: (string | null)[]; text?: (string | null)[] }

const toHex = (c: string) => {
  if (c.startsWith('#')) return c.slice(0, 7)
  // hsl()/rgb() from the computed badge: read it back through the browser
  const el = document.createElement('i')
  el.style.color = c
  document.body.appendChild(el)
  const m = getComputedStyle(el).color.match(/\d+/g) ?? ['0', '0', '0']
  el.remove()
  return '#' + m.slice(0, 3).map((v) => (+v).toString(16).padStart(2, '0')).join('')
}

/**
 * Pick your own shades for the Light or Dark look: for each goal colour, its
 * fill and its text. Each look keeps its own. Changes show at once.
 */
export function TintPanel({ look, tints, onChange, onClose }: { look: ThemeKey; tints?: Tints; onChange(t: Tints | undefined): void; onClose(): void }) {
  const base = THEMES[look]
  const fills = base.goals.map((c, i) => tints?.goals?.[i] || c)
  const texts = fills.map((f, i) => tints?.text?.[i] || base.badgeText?.[i] || badgeOf(f).text)
  const set = (kind: 'goals' | 'text', i: number, v: string) => {
    const arr = [...(tints?.[kind] ?? Array(base.goals.length).fill(null))]
    arr[i] = v
    onChange({ ...tints, [kind]: arr })
  }
  return (
    <div className="tweaks tints" role="dialog" aria-label={`Shades for ${base.name}`}>
      <div className="tweaks-head">
        <b>{base.name} shades</b>
        <button className="link" onClick={() => onChange(undefined)}>Reset</button>
        <button className="tweaks-x" onClick={onClose} aria-label="Close">✕</button>
      </div>
      <p className="muted small">Each goal colour has a fill and a text colour. Click a square to change it.</p>
      <div className="tint-rows">
        {fills.map((f, i) => (
          <div key={i} className="tint-row">
            <span className="tint-chip" style={{ background: f, color: toHex(texts[i]), boxShadow: `inset 0 0 0 1px ${badgeOf(f).line}` }}>Brick {i + 1}</span>
            <label className="tint-well" style={{ background: f }} title="Fill">
              <input type="color" value={toHex(f)} onChange={(e) => set('goals', i, e.target.value.toUpperCase())} aria-label={`Fill ${i + 1}`} />
            </label>
            <label className="tint-well" style={{ background: toHex(texts[i]) }} title="Text">
              <input type="color" value={toHex(texts[i])} onChange={(e) => set('text', i, e.target.value.toUpperCase())} aria-label={`Text ${i + 1}`} />
            </label>
          </div>
        ))}
      </div>
    </div>
  )
}
