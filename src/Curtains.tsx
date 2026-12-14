import { useState } from 'react'

const KEY = 'sipario-aperto'

function wasOpened() {
  try {
    return sessionStorage.getItem(KEY) === '1'
  } catch {
    return false
  }
}

// Fanfara originale sintetizzata con Web Audio: rullo di tamburo + accordi di ottoni.
// I browser permettono l'audio solo dopo un tocco, per questo il sipario si apre con un pulsante.
function playFanfare() {
  try {
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
    const ctx = new Ctx()
    const master = ctx.createGain()
    master.gain.value = 0.35
    master.connect(ctx.destination)
    const t0 = ctx.currentTime + 0.05

    // rullo di tamburo: colpi di rumore filtrato sempre più forti
    const noise = ctx.createBuffer(1, ctx.sampleRate * 0.05, ctx.sampleRate)
    const data = noise.getChannelData(0)
    for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length)
    for (let i = 0; i < 28; i++) {
      const src = ctx.createBufferSource()
      src.buffer = noise
      const g = ctx.createGain()
      const f = ctx.createBiquadFilter()
      f.type = 'bandpass'
      f.frequency.value = 1800
      g.gain.value = 0.25 + (i / 28) * 0.75
      src.connect(f).connect(g).connect(master)
      src.start(t0 + i * 0.045)
    }
    // colpo di piatto
    const crash = ctx.createBufferSource()
    const crashBuf = ctx.createBuffer(1, ctx.sampleRate * 1.2, ctx.sampleRate)
    const cd = crashBuf.getChannelData(0)
    for (let i = 0; i < cd.length; i++) cd[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / cd.length, 3)
    crash.buffer = crashBuf
    const hp = ctx.createBiquadFilter()
    hp.type = 'highpass'
    hp.frequency.value = 5000
    const cg = ctx.createGain()
    cg.gain.value = 0.5
    crash.connect(hp).connect(cg).connect(master)
    const tHit = t0 + 28 * 0.045
    crash.start(tHit)

    // ottoni: tre accordi in salita, l'ultimo lungo
    const chords: [number[], number, number][] = [
      [[261.63, 329.63, 392.0], 0, 0.22],
      [[293.66, 369.99, 440.0], 0.26, 0.22],
      [[392.0, 493.88, 587.33, 783.99], 0.52, 1.8],
    ]
    for (const [notes, at, dur] of chords) {
      for (const freq of notes) {
        const o = ctx.createOscillator()
        o.type = 'sawtooth'
        o.frequency.value = freq
        const lp = ctx.createBiquadFilter()
        lp.type = 'lowpass'
        lp.frequency.setValueAtTime(900, tHit + at)
        lp.frequency.linearRampToValueAtTime(2600, tHit + at + 0.08)
        const g = ctx.createGain()
        const start = tHit + at
        g.gain.setValueAtTime(0, start)
        g.gain.linearRampToValueAtTime(0.12, start + 0.04)
        g.gain.setValueAtTime(0.12, start + dur - 0.15)
        g.gain.linearRampToValueAtTime(0, start + dur)
        o.connect(lp).connect(g).connect(master)
        o.start(start)
        o.stop(start + dur + 0.05)
      }
    }
    setTimeout(() => ctx.close(), 6000)
  } catch {
    /* niente audio: va bene lo stesso */
  }
}

// Tende di velluto: chiuse finché non tocchi "Apri il sipario", poi si aprono con la musica e restano ai lati.
export default function Curtains() {
  const [already] = useState(wasOpened)
  const [open, setOpen] = useState(already)
  const openCurtain = () => {
    playFanfare()
    setOpen(true)
    try {
      sessionStorage.setItem(KEY, '1')
    } catch {
      /* niente */
    }
  }
  return (
    <>
      <div className={`curtains ${already ? 'gone' : open ? 'open' : 'closed'}`} aria-hidden="true">
        <div className="valance" />
        <div className="curtain left" />
        <div className="curtain right" />
      </div>
      {!open && (
        <div className="curtain-gate">
          <button className="btn primary gate-btn" onClick={openCurtain}>
            Apri il sipario ♪
          </button>
        </div>
      )}
    </>
  )
}
