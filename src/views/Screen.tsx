import { QRCodeSVG } from 'qrcode.react'
import { EMOJI_GAME, EmojiScreen } from '../games/emoji'
import { MIMO_GAME, MimoScreen } from '../games/mimo'
import { CHI_GAME, ChiScreen } from '../games/chi'
import { DISEGNO_GAME, DisegnoScreen } from '../games/disegno'
import Avatar from '../Avatar'
import Podium from './Podium'
import Slideshow, { useSlideshow } from './Slideshow'
import { FinaleConfetti, FinaleCountdown } from './FinaleCountdown'
import { useScreenTimer, usePointsWithMissions, fmtPts, guestUrl, useBoardHidden, useFinale, totals, useConfig, useTeams, useValue, useGuests, useFinaleCountdown, FINALE_FULL_AT } from '../model'

export default function ScreenView() {
  const config = useConfig()
  const teams = useTeams()
  const guests = useGuests() || {}
  const points = usePointsWithMissions()
  const finale = useFinale()
  const hidden = useBoardHidden()
  const t = hidden ? {} : totals(points)
  const max = Math.max(10, ...Object.values(t))
  const ranked = hidden ? teams : [...teams].sort((a, b) => (t[b[0]] || 0) - (t[a[0]] || 0))
  const arrived = Object.values(guests).filter((g) => g.uid && g.attending !== 'no')
  const revealed = !!useValue<boolean>('state/teamsRevealed')
  const activeGame = useValue<string>('state/activeGame')
  const countdown = useFinaleCountdown()
  const timerLeft = useScreenTimer()
  const slideshow = useSlideshow()
  if (timerLeft !== null)
    return (
      <div className="screen finale-screen">
        <div className="finale-countdown big screen-timer" role="timer">
          <div className="eyebrow">Tempo</div>
          <div className="finale-count">{Math.floor(timerLeft / 60)}:{String(timerLeft % 60).padStart(2, '0')}</div>
        </div>
      </div>
    )
  if (slideshow && countdown === null) return <Slideshow start={slideshow} />
  if (countdown !== null && countdown <= FINALE_FULL_AT)
    return (
      <div className="screen finale-screen">
        <FinaleCountdown left={countdown} big />
      </div>
    )
  if (finale)
    return (
      <div className="screen finale-screen">
        <FinaleConfetti />
        <div className="eyebrow">{config.eventName}</div>
        <h1 className="title-xl">Il gran finale</h1>
        <Podium big reveal />
      </div>
    )
  if (activeGame === EMOJI_GAME) return <EmojiScreen />
  if (activeGame === MIMO_GAME) return <MimoScreen />
  if (activeGame === CHI_GAME) return <ChiScreen />
  if (activeGame === DISEGNO_GAME) return <DisegnoScreen />

  return (
    <div className="screen">
      <aside className="screen-side">
        <div className="eyebrow">{config.tagline}</div>
        <h1 className="title-xl">{config.eventName}</h1>
        <div className="qr-frame">
          <QRCodeSVG value={guestUrl()} size={260} bgColor="#ffffff" fgColor="#2a0a1e" marginSize={2} />
        </div>
        <p className="screen-cta">Inquadra e ritira il tuo biglietto</p>
        <p className="muted">{arrived.length} in sala</p>
      </aside>
      <main className="runway">
        <div className="eyebrow">{hidden ? 'Le squadre' : 'Classifica'}</div>
        <h2 className="title-lg">Il cartellone</h2>
        {hidden && <p className="board-hidden">I punti sono nascosti fino al gran finale.</p>}
        <ol className="runway-list">
          {ranked.map(([id, team], i) => {
            const members = Object.entries(guests).filter(([, g]) => g.teamId === id && g.uid && g.attending !== 'no')
            const score = t[id] || 0
            return (
              <li key={id} className="runway-row" style={{ ['--team' as string]: team.color }}>
                <div className="runway-pos">{hidden ? '' : i + 1}</div>
                <div className="runway-body">
                  <div className="runway-top">
                    <span className="runway-name">{team.name}</span>
                    {!hidden && <span className="runway-score">{fmtPts(score)}</span>}
                  </div>
                  {!hidden && (
                    <div className="runway-track">
                      <div className="runway-bar" style={{ width: `${Math.max(2, (score / max) * 100)}%` }} />
                    </div>
                  )}
                  <div className="runway-members">
                    {members.map(([gid, g]) => (
                      <span key={gid} title={revealed ? g.name : undefined}>
                        <Avatar id={gid} guest={g} size={44} />
                      </span>
                    ))}
                  </div>
                </div>
              </li>
            )
          })}
        </ol>
      </main>
    </div>
  )
}
