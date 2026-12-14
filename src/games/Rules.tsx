import { useState } from 'react'

// Tasto "i" con le regole del gioco: lo usa ogni gioco, sempre nello stesso punto.
export default function RulesButton({ title, rules }: { title: string; rules: string[] }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button className="info-btn" aria-label={`Regole di ${title}`} onClick={() => setOpen(true)}>
        i
      </button>
      {open && (
        <div className="rules-sheet" role="dialog" aria-modal="true" aria-label={`Regole di ${title}`} onClick={() => setOpen(false)}>
          <div className="rules-card" onClick={(e) => e.stopPropagation()}>
            <div className="eyebrow">Come si gioca</div>
            <h2>{title}</h2>
            <ul>
              {rules.map((r) => (
                <li key={r}>{r}</li>
              ))}
            </ul>
            <button className="btn primary" onClick={() => setOpen(false)}>
              Ho capito
            </button>
          </div>
        </div>
      )}
    </>
  )
}
