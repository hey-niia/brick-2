import { useEffect, useRef, useState } from 'react'

type Rec = any

function ctor(): any {
  return (window as any).SpeechRecognition ?? (window as any).webkitSpeechRecognition
}

export const dictationSupported = () => Boolean(ctor())

/**
 * Speech recognition takes one language at a time — there is no setting for
 * "whichever of these two she happens to be speaking". So the app remembers
 * which one you used last and lets you change your mind while it is
 * listening, which is when you find out it guessed wrong.
 */
export type Tongue = 'uk-UA' | 'en-US'
export const TONGUES: { code: Tongue; short: string }[] = [
  { code: 'uk-UA', short: 'УКР' },
  { code: 'en-US', short: 'ENG' },
]

const SAVED = 'brick2.tongue'

function firstTongue(): Tongue {
  try {
    const kept = localStorage.getItem(SAVED)
    if (kept === 'uk-UA' || kept === 'en-US') return kept
  } catch { /* private window */ }
  // the phone's own language, where it is one of the two
  return navigator.languages?.some((l) => l.toLowerCase().startsWith('uk')) ? 'uk-UA' : 'en-US'
}

/** Thin wrapper over Web Speech — appends what you say to whatever is typed. */
export function useDictation(onText: (chunk: string) => void) {
  const [listening, setListening] = useState(false)
  const [tongue, setTongue] = useState<Tongue>(firstTongue)
  const ref = useRef<Rec | null>(null)
  const cb = useRef(onText)
  cb.current = onText
  // a language change stops the old recogniser, which fires onend; without
  // this the stop would read as "she pressed the microphone again"
  const swapping = useRef(false)

  useEffect(() => {
    const C = ctor()
    if (!C) return
    const rec: Rec = new C()
    rec.lang = tongue
    rec.continuous = true
    rec.interimResults = false
    rec.onresult = (e: any) => {
      for (let i = e.resultIndex; i < e.results.length; i++) {
        if (e.results[i].isFinal) cb.current(e.results[i][0].transcript.trim())
      }
    }
    rec.onend = () => { if (!swapping.current) setListening(false) }
    rec.onerror = () => { if (!swapping.current) setListening(false) }
    ref.current = rec
    return () => { try { rec.stop() } catch { /* already stopped */ } }
  }, [tongue])

  /*
   * Switching while it is listening picks the new language straight up: you
   * have just watched it write the wrong alphabet, and asking you to press
   * the microphone twice more to carry on is a punishment for its mistake.
   */
  function speak(next: Tongue) {
    if (next === tongue) return
    try { localStorage.setItem(SAVED, next) } catch { /* private window */ }
    if (listening) {
      swapping.current = true
      try { ref.current?.stop() } catch { /* already stopped */ }
      // the new recogniser is built by the effect above, on the next frame
      setTimeout(() => {
        swapping.current = false
        try { ref.current?.start() } catch { /* double start */ }
      }, 120)
    }
    setTongue(next)
  }

  function toggle() {
    const rec = ref.current
    if (!rec) return
    if (listening) { rec.stop(); setListening(false); return }
    try { rec.start(); setListening(true) } catch { /* double start */ }
  }

  return { listening, toggle, supported: dictationSupported(), tongue, speak }
}
