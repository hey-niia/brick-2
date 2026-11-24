import { useEffect, useRef, useState } from 'react'
import { useDictation, TONGUES } from './useDictation'
import type { Goal } from './types'

const EXAMPLES = [
  'This morning I applied for a job',
  'Yesterday evening: 8k run, then 20 min of German',
  'Rewrote my portfolio case study after lunch',
  'Вчора ввечері подала заявку на роботу',
]

export function Composer({ busy, onSubmit, goals, colors = [] }: { busy: boolean; onSubmit(text: string): Promise<boolean>; goals: Goal[]; colors?: string[] }) {
  const [text, setText] = useState('')
  const [hint, setHint] = useState(0)
  const input = useRef<HTMLInputElement>(null)
  const dict = useDictation((chunk) => setText((t) => (t ? `${t} ${chunk}` : chunk)))

  useEffect(() => {
    const t = setInterval(() => setHint((h) => (h + 1) % EXAMPLES.length), 4200)
    return () => clearInterval(t)
  }, [])

  // "/" or any letter focuses the box, the way a search field would
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if (e.key === '/' && document.activeElement !== input.current) {
        e.preventDefault()
        input.current?.focus()
      }
    }
    window.addEventListener('keydown', on)
    return () => window.removeEventListener('keydown', on)
  }, [])

  async function go(e?: React.FormEvent) {
    e?.preventDefault()
    const t = text.trim()
    if (!t || busy) return
    if (dict.listening) dict.toggle()
    const ok = await onSubmit(t)
    if (ok) setText('')
  }

  return (
    <form className={`composer ${busy ? 'busy' : ''}`} onSubmit={go}>
      <span className="brick-mark" aria-hidden>
        {[0, 1, 2].map((i) => <i key={i} style={colors[i] ? { background: colors[i] } : undefined} />)}
      </span>
      <input
        ref={input}
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder={goals.length ? `${EXAMPLES[hint]}…` : 'What did you do?'}
        aria-label="What did you do?"
        disabled={busy}
        enterKeyHint="send"
      />
      {dict.supported && (
        <>
          {dict.listening && (
            <button type="button" className="tongue" onClick={() => dict.speak(dict.tongue === 'uk-UA' ? 'en-US' : 'uk-UA')}>
              {TONGUES.find((t) => t.code === dict.tongue)?.short}
            </button>
          )}
          <button type="button" className={`mic ${dict.listening ? 'on' : ''}`} onClick={dict.toggle} aria-label={dict.listening ? 'Stop listening' : 'Say it'}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><rect x="9" y="2" width="6" height="12" rx="3" /><path d="M5 10a7 7 0 0 0 14 0M12 17v5" /></svg>
          </button>
        </>
      )}
      <button type="submit" className="send" disabled={!text.trim() || busy} aria-label="Lay the brick">
        {busy ? <span className="spinner" /> : (
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="M12 19V5M5 12l7-7 7 7" /></svg>
        )}
      </button>
    </form>
  )
}
