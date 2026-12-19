import { useLayoutEffect, useRef, useState } from 'react'
import { useValue } from '../model'

// Grandezza e posizione decise dalla regia (Impostazioni > Schermi): sul muro l'immagine può essere troppo grande.
export const SCREEN_SIZE_DEFAULT = 80
export const SCREEN_TOP_DEFAULT = 50

// Proiettore: tutto deve stare in una schermata, senza scorrere, qualunque sia la forma del proiettore.
// Se il contenuto è più alto della finestra, lo si rimpicciolisce e lo si lascia allargare per riempire la larghezza.
export default function FitScreen({ children }: { children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  const [scale, setScale] = useState(1)
  const [contentH, setContentH] = useState(0)
  const size = Math.min(100, Math.max(30, useValue<number>('config/screenSize') ?? SCREEN_SIZE_DEFAULT)) / 100
  const top = Math.min(100, Math.max(0, useValue<number>('config/screenTop') ?? SCREEN_TOP_DEFAULT)) / 100
  const W = typeof window !== 'undefined' ? window.innerWidth : 0
  const H = typeof window !== 'undefined' ? window.innerHeight : 0
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    let busy = false
    // Stabile: la scala può solo diminuire (mai rimbalzare) e la posizione verticale usa l'altezza massima vista.
    // Si ricalcola da zero solo se cambia la finestra.
    let cur = 1
    let maxH = 0
    const fit = (reset = false) => {
      if (busy) return
      busy = true
      const W = window.innerWidth
      const H = window.innerHeight
      if (reset) {
        cur = 1
        maxH = 0
      }
      let s = cur
      el.style.width = `${W / s}px`
      for (let i = 0; i < 6; i++) {
        const h = el.scrollHeight
        if (h * s <= H + 1) break
        s = Math.max(0.35, (H / h) * 0.98)
        el.style.width = `${W / s}px`
      }
      cur = s
      maxH = Math.max(maxH, el.scrollHeight)
      setScale(s)
      setContentH(maxH)
      requestAnimationFrame(() => (busy = false))
    }
    fit()
    const ro = new ResizeObserver(() => fit())
    fit(true)
    Array.from(el.children).forEach((c) => ro.observe(c))
    const mo = new MutationObserver(() => {
      ro.disconnect()
      Array.from(el.children).forEach((c) => ro.observe(c))
      fit()
    })
    mo.observe(el, { childList: true, subtree: true, characterData: true })
    const onResize = () => fit(true)
    window.addEventListener('resize', onResize)
    document.documentElement.classList.add('fit-screen')
    return () => {
      ro.disconnect()
      mo.disconnect()
      window.removeEventListener('resize', onResize)
      document.documentElement.classList.remove('fit-screen')
    }
  }, [])
  return (
    <div ref={ref} className="fit-screen-inner" style={{ transform: `translate(${(W * (1 - size)) / 2}px, ${Math.max(0, H - (contentH || H / scale) * scale * size) * top}px) scale(${scale * size})`, ['--fit' as string]: scale }}>
      {children}
    </div>
  )
}
