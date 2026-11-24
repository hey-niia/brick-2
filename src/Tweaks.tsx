import { DEFAULT_DOTS, type Dots } from './palette'

/** A small floating panel for the Riso dots: size, spacing, ink strength and the six inks. Changes show live. */
export function Tweaks({ dots, onChange, onClose }: { dots?: Dots; onChange(d: Dots | undefined): void; onClose(): void }) {
  const d = dots ?? DEFAULT_DOTS
  const set = (patch: Partial<Dots>) => onChange({ ...d, ...patch })
  return (
    <div className="tweaks" role="dialog" aria-label="Tweak the dots">
      <div className="tweaks-head">
        <b>Dots</b>
        <button className="link" onClick={() => onChange(undefined)}>Reset</button>
        <button className="tweaks-x" onClick={onClose} aria-label="Close">✕</button>
      </div>
      <Slider label="Size" value={d.size} min={1} max={6} step={0.1} unit="px" onChange={(size) => set({ size })} />
      <Slider label="Spacing" value={d.gap} min={36} max={160} step={2} unit="px" onChange={(gap) => set({ gap })} />
      <Slider label="Ink" value={d.strength} min={0.05} max={1} step={0.01} unit="%" scale={100} onChange={(strength) => set({ strength })} />
      <div className="tweaks-inks">
        {d.colors.map((c, i) => (
          <label key={i} className="tweaks-ink" style={{ background: c }} title={c}>
            <input type="color" value={c} onChange={(e) => set({ colors: d.colors.map((x, j) => (j === i ? e.target.value.toUpperCase() : x)) })} aria-label={`Ink ${i + 1}`} />
          </label>
        ))}
      </div>
    </div>
  )
}

function Slider({ label, value, min, max, step, unit, scale = 1, onChange }: {
  label: string; value: number; min: number; max: number; step: number; unit: string; scale?: number; onChange(v: number): void
}) {
  return (
    <label className="tweaks-row">
      <span>{label}</span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(+e.target.value)} />
      <em>{Math.round(value * scale * 10) / 10}{unit}</em>
    </label>
  )
}
