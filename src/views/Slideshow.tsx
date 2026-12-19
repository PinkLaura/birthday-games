import { useEffect, useMemo, useState } from 'react'
import Avatar from '../Avatar'
import { CHI_PATH, type ChiState } from '../games/chi'
import { QUESTIONS, useGuests, useValue } from '../model'

// Dopo i giochi: sul proiettore girano a caso le risposte degli ospiti alle 4 domande, con chi le ha scritte.
// Esclusi gli aneddoti già usati in "Chi l'ha detto?". Avvio dalla regia: state/slideshow = istante di avvio.
export const SLIDE_SECONDS = 15

// ordine casuale ma uguale su ogni schermo (seme = istante di avvio)
function seeded(seed: number) {
  let s = seed % 2147483647 || 1
  return () => (s = (s * 16807) % 2147483647) / 2147483647
}

export function useSlideshow() {
  return useValue<number>('state/slideshow')
}

export const slideIndex = (start: number, paused: number | null | undefined, now: number) =>
  typeof paused === 'number' ? paused : Math.floor((now - start) / (SLIDE_SECONDS * 1000))
export const wrap = (i: number, n: number) => ((i % n) + n) % n

export function useNow(ms = 1000) {
  const [now, setNow] = useState(Date.now())
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), ms)
    return () => clearInterval(t)
  }, [ms])
  return now
}

export function useSlides(start: number | null | undefined) {
  const seed = useValue<number>('state/slideSeed') || start
  const guests = useGuests() || {}
  const chi = useValue<ChiState>(CHI_PATH)
  const used = useMemo(() => {
    const rounds = chi?.rounds || []
    return new Set(rounds.slice(0, chi?.played ?? rounds.length).map((r) => r.author))
  }, [chi])
  const slides = useMemo(() => {
    const out: { gid: string; key: string; text: string }[] = []
    for (const [gid, g] of Object.entries(guests))
      for (const [key] of QUESTIONS) {
        const text = g.answers?.[key]?.trim()
        if (!text || (key === 'aneddoto' && used.has(gid))) continue
        out.push({ gid, key, text })
      }
    out.sort((a, b) => (a.gid + a.key).localeCompare(b.gid + b.key))
    const rnd = seeded(seed || 1)
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1))
      ;[out[i], out[j]] = [out[j], out[i]]
    }
    return out
  }, [guests, used, seed])
  return { slides, guests }
}

export default function Slideshow({ start }: { start: number }) {
  const { slides, guests } = useSlides(start)
  const paused = useValue<number>('state/slidePaused')
  const now = useNow()
  if (!slides.length) return <div className="screen finale-screen"><p className="muted">Nessuna risposta da mostrare.</p></div>
  const i = wrap(slideIndex(start, paused, now), slides.length)
  const s = slides[i]
  const g = guests[s.gid]
  const label = QUESTIONS.find(([k]) => k === s.key)?.[1] || ''
  return (
    <div className="screen finale-screen slideshow" key={i}>
      <div className="eyebrow">{label}</div>
      <p className="slide-text">«{s.text}»</p>
      <div className="chi-author">
        <Avatar id={s.gid} guest={g} size={96} />
        <h2 className="game-answer">{g?.name}</h2>
      </div>
    </div>
  )
}
