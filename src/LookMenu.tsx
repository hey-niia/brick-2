import { useEffect, useRef, useState } from 'react'
import { THEMES, THEME_KEYS, surface, type ThemeKey } from './palette'

/** The look button: your goal colours; tap for a menu of every look. */
export function LookMenu({ theme, swatch, onPick }: { theme: string; swatch: string[]; onPick(k: ThemeKey): void }) {
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const away = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false) }
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('pointerdown', away, true)
    document.addEventListener('keydown', esc)
    return () => { document.removeEventListener('pointerdown', away, true); document.removeEventListener('keydown', esc) }
  }, [open])
  return (
    <div className="look-menu" ref={box}>
      <button className="pill look" onClick={() => setOpen(!open)} aria-haspopup="menu" aria-expanded={open} aria-label="Choose a look" title={THEMES[theme as ThemeKey]?.name}>
        <span className="look-dots">{swatch.map((c, i) => <i key={i} style={{ background: c }} />)}</span>
      </button>
      {open && (
        <div className="look-pop" role="menu">
          {THEME_KEYS.map((k) => {
            const t = THEMES[k]
            return (
              <button
                key={k}
                role="menuitemradio"
                aria-checked={theme === k}
                className={`look-opt ${theme === k ? 'on' : ''}`}
                style={{ background: surface(t) }}
                title={t.name}
                aria-label={t.name}
                onClick={() => { onPick(k); setOpen(false) }}
              >
                {[...new Set(t.goals)].slice(0, 4).map((c, i) => <i key={i} style={{ background: c }} />)}
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}
