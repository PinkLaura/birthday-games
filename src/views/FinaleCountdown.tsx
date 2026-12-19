import { FINALE_FULL_AT, useFinaleCountdown } from '../model'

// Conto alla rovescia della fine dei giochi (telefoni e proiettore) e coriandoli del podio.
export function FinaleCountdown({ left, big }: { left: number; big?: boolean }) {
  return (
    <div className={`finale-countdown ${big ? 'big' : ''}`} role="timer" aria-live="assertive">
      <div className="eyebrow">Fine dei giochi</div>
      <div key={left} className="finale-count">{left > 0 ? left : '🏆'}</div>
      <p className="finale-sub">{left > 0 ? 'Tra poco la classifica finale' : 'Ecco la classifica finale!'}</p>
    </div>
  )
}

export function FinaleConfetti() {
  return (
    <div className="confetti finale" aria-hidden="true">
      {Array.from({ length: 18 }, (_, i) => (
        <i key={i} style={{ ['--i' as string]: i }} />
      ))}
    </div>
  )
}

// Striscia piccola in basso nei primi secondi: l'app resta usabile (ultima risposta al volo).
export function FinaleBanner() {
  const left = useFinaleCountdown()
  if (left === null || left <= FINALE_FULL_AT) return null
  return (
    <div className="finale-banner" role="timer" aria-live="polite">
      <span className="eyebrow">Fine dei giochi</span>
      <span key={left} className="finale-banner-n">{left}</span>
    </div>
  )
}
