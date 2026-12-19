import { EMOJI_FIRST_BONUS, EMOJI_POINTS, GAME_NAMES, isGameReason, isPractice, practiceLabel, useEmojiGame } from './emoji'
import { useMimoGame } from './mimo'
import { useChiGame, withLaura } from './chi'
import { fmtPts, useBoardHidden, useTeams, useValue, type Guest, type PointEntry } from '../model'

// Riepilogo di un gioco finito: punti di ogni squadra e, round per round, cosa ha risposto la tua squadra.
export default function GameRecap({ gid, me, myId, guests, onBack }: { gid: string; me: Guest; myId: string; guests: Record<string, Guest>; onBack: () => void }) {
  const teams = useTeams()
  const points = useValue<Record<string, PointEntry>>('points')
  const emoji = useEmojiGame()
  const mimo = useMimoGame()
  const chi = useChiGame()
  const tid = me.teamId || ''
  const hidden = useBoardHidden()
  const name = GAME_NAMES[gid] || 'Gioco'

  const byTeam: Record<string, number> = {}
  for (const p of Object.values(points || {})) if (isGameReason(p.reason, gid)) byTeam[p.teamId] = (byTeam[p.teamId] || 0) + (p.pts || 0)
  const ranked = [...teams].sort((a, b) => (byTeam[b[0]] || 0) - (byTeam[a[0]] || 0))

  // righe: [round, domanda, risposta, esito, punti]
  type Row = { label: string; prompt: string; answer: string; ok: boolean | null; pts: string }
  const rows: Row[] = []
  if (gid === 'emoji' && emoji) {
    emoji.rounds.forEach((r, i) => {
      const a = emoji.answers?.[i]?.[tid]
      const v = emoji.verdict?.[i]
      if (i >= (emoji.played ?? emoji.index + 1)) return
      const ok = !!v?.[tid]
      const firstTeam = Object.entries(v || {})
        .filter(([, x]) => x)
        .map(([t]) => t)
        .sort((x, y) => (emoji.answers?.[i]?.[x]?.at || 0) - (emoji.answers?.[i]?.[y]?.at || 0))[0]
      const p = isPractice(i) || !ok ? 0 : EMOJI_POINTS + (firstTeam === tid ? EMOJI_FIRST_BONUS : 0)
      rows.push({ label: isPractice(i) ? 'Prova' : `Round ${i}`, prompt: `${r.emoji} ${r.title}`, answer: a?.text || '—', ok, pts: isPractice(i) ? '–' : `+${p}` })
    })
  }
  if (gid === 'mimo' && mimo) {
    mimo.rounds.forEach((r, i) => {
      const s = mimo.scores?.[i]
      const a = mimo.answers?.[i]?.[tid]
      if (i >= (mimo.played ?? mimo.index + 1)) return
      const p = s?.[tid] || 0
      rows.push({ label: r.practice ? 'Prova' : practiceLabel(mimo.rounds, i).replace(/ di \d+$/, ''), prompt: r.scene, answer: a?.text || '—', ok: p > 0, pts: r.practice ? '–' : `+${p}` })
    })
  }
  if (gid === 'chi' && chi) {
    chi.rounds.forEach((r, i) => {
      const gs = chi.guesses?.[i] || {}
      if (i >= (chi.played ?? chi.index + 1)) return
      const mine = gs[myId]
      const teamOk = Object.entries(gs).filter(([g, x]) => guests[g]?.teamId === tid && x.pick === r.author && g !== r.author).length
      rows.push({
        label: r.practice ? 'Prova' : practiceLabel(chi.rounds, i).replace(/ di \d+$/, ''),
        prompt: `“${r.text}” · ${withLaura(guests)[r.author]?.name || ''}`,
        answer: r.author === myId ? 'L’avevi scritto tu' : mine ? `Tu: ${withLaura(guests)[mine.pick]?.name || '—'}` : 'Tu: nessuna risposta',
        ok: r.author === myId ? null : mine?.pick === r.author,
        pts: r.practice ? '–' : `+${fmtPts(teamOk * chi.pts)}`,
      })
    })
  }

  return (
    <div className="hero-band full mission-page">
      <div className="hero-inner">
        <section className="form-page">
          <button className="back-btn" onClick={onBack}>
            <span aria-hidden="true">‹</span> Indietro
          </button>
          <div className="eyebrow">Gioco finito</div>
          <h2>{name}</h2>

          {!hidden && <div className="eyebrow recap-sub">Punti delle squadre</div>}
          {!hidden && <ul className="screen-teams recap-teams">
            {ranked.map(([id, t]) => (
              <li key={id} style={{ ['--team' as string]: t.color }} className={id === tid ? 'mine' : ''}>
                <span className="name">
                  {t.name}
                  {id === tid ? ' · la tua' : ''}
                </span>
                <span className="state">+{fmtPts(byTeam[id] || 0)}</span>
              </li>
            ))}
          </ul>}

          {rows.length > 0 && (
            <>
              <div className="eyebrow recap-sub">La tua squadra, round per round</div>
              <ol className="recap-rounds">
                {rows.map((r, i) => (
                  <li key={i}>
                    <div className="recap-top">
                      <span className="recap-label">{r.label}</span>
                      <span className={`recap-pts ${r.ok ? 'ok' : r.ok === false ? 'ko' : ''}`}>
                        {r.ok === null ? '' : r.ok ? '✓ ' : '✗ '}
                        {hidden ? '' : r.pts}
                      </span>
                    </div>
                    <div className="recap-prompt">{r.prompt}</div>
                    <div className="muted">{r.answer}</div>
                  </li>
                ))}
              </ol>
            </>
          )}
        </section>
      </div>
    </div>
  )
}
