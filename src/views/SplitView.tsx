import { useEffect, useRef, useState } from 'react'
import { DEMO_SID, MY_GUEST_KEY } from '../db'
import { useGuests, useValue } from '../model'

// Vista completa (#/tutto): telefono ospite, regia e proiettore insieme, per controllare tutto dal computer.
// Ogni vista è la pagina vera dentro un riquadro, rimpicciolita per starci.

function src(route: string, as?: string) {
  const q = new URLSearchParams(location.search)
  q.set('embed', '1')
  if (DEMO_SID) q.set('sid', DEMO_SID)
  if (as) q.set('as', as)
  return `${location.pathname}?${q}#/${route}`
}

function Scaled({ route, w, h, title, as, ratio }: { route: string; w: number; h: number; title: string; as?: string; ratio?: boolean }) {
  const box = useRef<HTMLDivElement>(null)
  const [scale, setScale] = useState(0.5)
  useEffect(() => {
    const el = box.current
    if (!el) return
    const fit = () => setScale(Math.min(el.clientWidth / w, el.clientHeight / h))
    fit()
    const ro = new ResizeObserver(fit)
    ro.observe(el)
    return () => ro.disconnect()
  }, [w, h])
  return (
    <div className="split-fit" ref={box} style={ratio ? { aspectRatio: `${w} / ${h}`, flex: 'none' } : undefined}>
      <div className="split-frame" style={{ width: w * scale, height: h * scale }}>
        <iframe title={title} src={src(route, as)} style={{ width: w, height: h, transform: `scale(${scale})` }} />
      </div>
    </div>
  )
}

function Pane({ label, route, children, extra, grow }: { label: string; route: string; children: React.ReactNode; extra?: React.ReactNode; grow?: boolean }) {
  return (
    <section className={`split-pane ${grow ? 'grow' : ''}`}>
      <header className="split-head">
        <span className="eyebrow">{label}</span>
        {extra}
        <a className="split-open" href={src(route)} target="_blank" rel="noreferrer">
          Apri da sola ↗
        </a>
      </header>
      {children}
    </section>
  )
}

export default function SplitView() {
  const guests = useGuests() || {}
  const captains = useValue<Record<string, string>>('captains') || {}
  const [other, setOther] = useState('')
  useEffect(() => {
    document.body.classList.add('split-body')
    return () => document.body.classList.remove('split-body')
  }, [])
  let mine: string | null = null
  try {
    mine = localStorage.getItem(MY_GUEST_KEY)
  } catch {
    /* niente */
  }
  // secondo telefono: un ospite con squadra che non è capitano (cambiabile dal menu)
  const capt = new Set(Object.values(captains))
  const players = Object.entries(guests)
    .filter(([, g]) => g.uid && g.teamId && g.attending !== 'no')
    .sort((a, b) => a[1].name.localeCompare(b[1].name))
  const fallback = players.find(([id]) => !capt.has(id) && id !== mine)?.[0] || ''
  const as = other || fallback
  return (
    <div className="split">
      <Pane label="Il tuo telefono" route="">
        <Scaled route="" w={390} h={844} title="Il tuo telefono" />
      </Pane>
      <Pane label="Regia" route="regia">
        <div className="split-fill">
          <iframe title="Regia" src={src('regia')} />
        </div>
      </Pane>
      <div className="split-col">
        <Pane label="Proiettore" route="schermo">
          <Scaled route="schermo" w={1280} h={720} title="Proiettore" ratio />
        </Pane>
        <Pane
          label="Altro ospite"
          route=""
          grow
          extra={
            <select className="input split-select" value={as} onChange={(e) => setOther(e.target.value)}>
              {players.map(([id, g]) => (
                <option key={id} value={id}>
                  {g.name}
                  {capt.has(id) ? ' (capitano)' : ''}
                </option>
              ))}
            </select>
          }
        >
          {as ? <Scaled key={as} route="" w={390} h={844} title="Altro ospite" as={as} /> : <p className="muted">Ancora nessun ospite in squadra.</p>}
        </Pane>
      </div>
    </div>
  )
}
