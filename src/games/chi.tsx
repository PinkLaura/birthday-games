import { useEffect, useState } from 'react'
import RulesButton from './Rules'
import { GameShell, ResultBlock, TimerArc, WaitVerdict, practiceLabel, useSecondsLeft, awardOnce, awardedRounds } from './emoji'
import Avatar from '../Avatar'
import { fmtPts, useDb, useGuests, useTeams, useValue, type Guest } from '../model'

// ---------------------------------------------------------------------------
// Chi l'ha detto?: sul proiettore un aneddoto scritto da un ospite.
// Ognuno indovina dal suo telefono fra 4 nomi; ogni risposta giusta vale una frazione di punto per la squadra.
// ---------------------------------------------------------------------------

export interface ChiRound {
  author: string
  text: string
  options: string[]
  practice?: boolean
}

export type ChiPhase = 'ready' | 'play' | 'check' | 'reveal' | 'done'

export interface ChiState {
  rounds: ChiRound[]
  index: number
  played?: number
  phase: ChiPhase
  endsAt?: number
  seconds: number
  pts: number
  guesses?: Record<string, Record<string, { pick: string; at: number }>>
}

export const CHI_GAME = 'chi'
export const CHI_PATH = 'games/chi'
const NAME = 'Chi l’ha detto?'

export const CHI_RULES = [
  'Sul proiettore compare un aneddoto scritto da uno degli ospiti.',
  'Ognuno gioca per sé: sul telefono scegli chi l’ha scritto fra 4 nomi. Puoi cambiare idea fino allo scadere.',
  'Chi l’ha scritto non risponde e resta zitto, senza farsi scoprire!',
  'Ogni risposta giusta porta una frazione di punto alla tua squadra.',
  'Il primo round è di prova e non vale punti.',
]

export function useChiGame() {
  return useValue<ChiState>(CHI_PATH)
}


function shuffle<T>(a: T[]) {
  const r = [...a]
  for (let i = r.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[r[i], r[j]] = [r[j], r[i]]
  }
  return r
}

// Chi può comparire fra le opzioni: ha ritirato il biglietto e non ha detto di no.
const present = (guests: Record<string, Guest>) => Object.entries(guests).filter(([, g]) => g.uid && g.attending !== 'no')

// Laura non è fra gli invitati: compare come opzione "finta" (a volte anche quando non è lei)
// e con i suoi aneddoti, che scrive in regia (content/chiLaura, letto solo dalla regia).
export const LAURA_ID = 'laura-festeggiata'
export const withLaura = (guests: Record<string, Guest>): Record<string, Guest> => ({ ...guests, [LAURA_ID]: { name: 'Laura', emoji: '🎂' } as Guest })
const LAURA_DECOY = 0.3

// Round di prova (sempre il primo, non vale punti): la risposta è Laura.
export const CHI_PRACTICE_TEXT = 'Domani compio 29 anni e stasera vi ho invitati tutti qui.'
export function practiceRound(guests: Record<string, Guest>): ChiRound {
  const others = shuffle(present(guests).map(([gid]) => gid)).slice(0, 3)
  return { author: LAURA_ID, text: CHI_PRACTICE_TEXT, options: shuffle([LAURA_ID, ...others]), practice: true }
}

export function buildRounds(guests: Record<string, Guest>, authors: string[], laura: string[] = []): ChiRound[] {
  const pool = present(guests).map(([gid]) => gid)
  const decoys = (author: string) => {
    const others = shuffle(pool.filter((x) => x !== author))
    return author !== LAURA_ID && Math.random() < LAURA_DECOY ? [LAURA_ID, ...others.slice(0, 2)] : others.slice(0, 3)
  }
  const items = [
    ...authors.map((author) => ({ author, text: guests[author]?.answers?.aneddoto?.trim() || '' })),
    ...laura.map((text) => ({ author: LAURA_ID, text: text.trim() })),
  ].filter((x) => x.text)
  return shuffle(items).map((x) => ({ ...x, options: shuffle([x.author, ...decoys(x.author)]) }))
}

function Option({ gid, guests, on, onClick, disabled, state, size = 44 }: { gid: string; guests: Record<string, Guest>; on?: boolean; onClick?: () => void; disabled?: boolean; state?: 'ok' | 'ko' | ''; size?: number }) {
  return (
    <button className={`chi-option ${on ? 'on' : ''} ${state || ''}`} onClick={onClick} disabled={disabled}>
      <Avatar id={gid} guest={guests[gid]} size={size} />
      <span>{guests[gid]?.name || '—'}</span>
    </button>
  )
}

// ===========================================================================
// TELEFONO
// ===========================================================================

export function ChiGuest({ me, myId, guests: realGuests }: { me: Guest; myId: string; guests: Record<string, Guest> }) {
  const guests = withLaura(realGuests)
  const db = useDb()!
  const g = useChiGame()
  const teams = useTeams()
  const left = useSecondsLeft(g?.phase === 'play' ? g.endsAt : undefined)
  const round = g ? g.rounds[g.index] : undefined
  const team = teams.find(([id]) => id === me.teamId)?.[1]
  const mine = g?.guesses?.[g.index]?.[myId]
  const isAuthor = round?.author === myId

  if (!g || !round)
    return (
      <GameShell>
        <p className="game-wait">Il gioco sta per cominciare…</p>
      </GameShell>
    )

  const head = (
    <div className="game-head">
      <span className="eyebrow">
        {NAME} · {practiceLabel(g.rounds, g.index)}
      </span>
      <span className="game-head-right">
        {team && (
          <span className="game-team" style={{ ['--team' as string]: team.color }}>
            {team.name}
          </span>
        )}
        <RulesButton title={NAME} rules={CHI_RULES} />
      </span>
    </div>
  )

  if (g.phase === 'done')
    return (
      <GameShell>
        {head}
        <p className="game-wait">Fine del gioco. Guarda il cartellone!</p>
      </GameShell>
    )

  if (g.phase === 'ready')
    return (
      <GameShell>
        {head}
        <p className="game-wait">Prossimo aneddoto in arrivo. Occhi sul proiettore!</p>
      </GameShell>
    )

  const quote = <p className="chi-quote">“{round.text}”</p>

  if (g.phase === 'check')
    return (
      <GameShell>
        {head}
        {quote}
        {isAuthor ? <WaitVerdict hasTeam={false} /> : <WaitVerdict hasTeam sent={mine ? guests[mine.pick]?.name : undefined} />}
      </GameShell>
    )

  if (g.phase === 'reveal') {
    const right = mine?.pick === round.author
    return (
      <GameShell>
        {head}
        {quote}
        <div className="eyebrow">L’ha scritto</div>
        <div className="chi-author">
          <Avatar id={round.author} guest={guests[round.author]} size={64} />
          <h2 className="game-answer">{guests[round.author]?.name}</h2>
        </div>
        {isAuthor ? (
          <ResultBlock pts={null} ok sub="Eri tu! Complimenti per il silenzio 🤫" />
        ) : (
          <>
            <p className="your-answer">La tua risposta: {mine ? guests[mine.pick]?.name : 'nessuna'}</p>
            {round.practice ? (
              <ResultBlock pts={null} ok={right} sub={`${right ? 'Giusto!' : mine ? 'Sbagliato.' : 'Nessuna risposta.'} Il round di prova non vale punti`} />
            ) : (
              <ResultBlock pts={right ? g.pts : 0} ok={right} sub={right ? `${fmtPts(g.pts)} alla tua squadra per la risposta giusta` : mine ? 'Risposta sbagliata' : 'Nessuna risposta'} />
            )}
          </>
        )}
      </GameShell>
    )
  }

  // play
  if (isAuthor)
    return (
      <GameShell>
        {head}
        <TimerArc endsAt={g.endsAt} total={g.seconds} />
        {quote}
        <p className="game-wait">
          <strong>L’hai scritto tu!</strong> Stai zitto e non farti scoprire 🤫
        </p>
      </GameShell>
    )

  // si invia al tocco, una volta sola (Laura)
  const pick = (gid: string) => left && !mine && db.set(`${CHI_PATH}/guesses/${g.index}/${myId}`, { pick: gid, at: Date.now() })
  return (
    <GameShell>
      {head}
      <TimerArc endsAt={g.endsAt} total={g.seconds} />
      {quote}
      <p className="game-question">Chi l’ha scritto?</p>
      <div className="chi-options">
        {round.options.map((gid) => (
          <Option key={gid} gid={gid} guests={guests} on={mine?.pick === gid} disabled={!left || (!!mine && mine.pick !== gid)} onClick={() => pick(gid)} />
        ))}
      </div>
      {mine && <p className="muted">Risposta inviata: {guests[mine.pick]?.name}.</p>}
    </GameShell>
  )
}

// ===========================================================================
// PROIETTORE
// ===========================================================================

export function ChiScreen() {
  const g = useChiGame()
  const guests = withLaura(useGuests() || {})
  if (!g) return null
  const round = g.rounds[g.index]
  const guesses = g.guesses?.[g.index] || {}
  const votes = (gid: string) => Object.values(guesses).filter((x) => x.pick === gid).length

  return (
    <div className="screen-game">
      <div className="eyebrow">{NAME}</div>
      {g.phase === 'done' || !round ? (
        <h1 className="title-xl">Fine del gioco!</h1>
      ) : g.phase === 'ready' ? (
        <>
          <h1 className="title-xl">{round.practice ? 'Round di prova' : practiceLabel(g.rounds, g.index).replace(/ di \d+$/, '')}</h1>
          <p className="screen-sub">Telefoni in mano: chi ha scritto questo aneddoto?</p>
        </>
      ) : (
        <>
          <div className="screen-round">{practiceLabel(g.rounds, g.index)}</div>
          <p className="screen-quote">“{round.text}”</p>
          <div className="chi-options on-screen">
            {round.options.map((gid) => (
              <Option key={gid} gid={gid} guests={guests} size={64} state={g.phase === 'reveal' ? (gid === round.author ? 'ok' : 'ko') : ''} />
            ))}
          </div>
          {g.phase === 'play' && (
            <div className="chi-timer">
              <TimerArc endsAt={g.endsAt} total={g.seconds} />
            </div>
          )}
          {g.phase === 'check' && <h2 className="screen-answer">La regia controlla…</h2>}
          {g.phase === 'reveal' ? (
            <p className="screen-sub">
              L’ha scritto <strong>{guests[round.author]?.name}</strong> · {votes(round.author)} {votes(round.author) === 1 ? 'ha indovinato' : 'hanno indovinato'}
            </p>
          ) : (
            <p className="screen-sub">{Object.keys(guesses).length} hanno risposto</p>
          )}
        </>
      )}
    </div>
  )
}

// ===========================================================================
// REGIA
// ===========================================================================

export function ChiHost({ guests: realGuests }: { guests: Record<string, Guest> }) {
  const guests = withLaura(realGuests)
  const lauraAll = useValue<string[]>('content/chiLaura') || []
  const [lauraDraft, setLauraDraft] = useState('')
  const saveLaura = (list: string[]) => db.set('content/chiLaura', list.length ? list : null)
  const db = useDb()!
  const g = useChiGame()
  const teams = useTeams()
  const active = useValue<string>('state/activeGame')
  const left = useSecondsLeft(g?.phase === 'play' ? g.endsAt : undefined)
  const [skip, setSkip] = useState<Record<string, boolean>>({})
  const [seconds, setSeconds] = useState(20)
  const [pts, setPts] = useState(0.5)

  const withStory = present(guests).filter(([, x]) => x.answers?.aneddoto?.trim())
  const round = g ? g.rounds[g.index] : undefined
  const guesses = (g && g.guesses?.[g.index]) || {}

  useEffect(() => {
    if (g?.phase === 'play' && g.endsAt && left === 0 && Date.now() >= g.endsAt) stop()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [left, g?.phase])

  // se hanno risposto tutti (autore escluso), il tempo finisce prima
  const expected = round ? present(guests).filter(([gid]) => gid !== round.author).length : 0
  const answeredCount = Object.keys(guesses).filter((gid) => gid !== round?.author).length
  useEffect(() => {
    if (g?.phase === 'play' && expected > 0 && answeredCount >= expected) stop()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [answeredCount, expected, g?.phase])

  const stop = () => db.update(CHI_PATH, { phase: 'check', endsAt: null })
  const start = async () => {
    const authors = withStory.map(([gid]) => gid).filter((gid) => !skip[gid])
    const laura = lauraAll.filter((_, i) => !skip['laura:' + i])
    if (!authors.length && !laura.length) return
    await db.set(CHI_PATH, { rounds: [practiceRound(realGuests), ...buildRounds(realGuests, authors, laura)], index: 0, phase: 'ready', seconds, pts } satisfies ChiState)
    awardedRounds.clear()
    await db.set('state/activeGame', CHI_GAME)
  }
  const play = () => db.update(CHI_PATH, { phase: 'play', endsAt: Date.now() + (g?.seconds || seconds) * 1000 })
  const addTime = () => g?.endsAt && db.update(CHI_PATH, { endsAt: g.endsAt + 10000 })

  // punti per squadra di questo round: una frazione per ogni risposta giusta
  const teamPts: Record<string, number> = {}
  if (g && round)
    for (const [gid, x] of Object.entries(guesses)) {
      const tid = guests[gid]?.teamId
      if (tid && !round.practice && x.pick === round.author && gid !== round.author) teamPts[tid] = (teamPts[tid] || 0) + g.pts
    }
  const next = async () => {
    if (!g) return
    if (awardOnce(`chi:${g.index}:${round?.text}`)) for (const [tid, p] of Object.entries(teamPts)) if (p) await db.push('points', { teamId: tid, pts: p, reason: `${NAME} round ${g.index}`, ts: Date.now() })
    const last = g.index + 1 >= g.rounds.length
    await db.update(CHI_PATH, last ? { phase: 'done' } : { phase: 'ready', index: g.index + 1 })
  }
  const end = async () => {
    await db.set('state/activeGame', null)
    // played = quanti round si sono giocati davvero (serve al riepilogo)
    if (g && g.phase !== 'done') await db.update(CHI_PATH, { phase: 'done', played: g.phase === 'ready' ? g.index : g.index + 1 })
  }

  if (active !== CHI_GAME || !g)
    return (
      <section className="card game-setup">
        <h2>🤫 {NAME}</h2>
        <p className="muted">
          L’aneddoto di un ospite sul proiettore, ognuno indovina chi l’ha scritto. {withStory.length + lauraAll.length - Object.values(skip).filter(Boolean).length} aneddoti pronti{lauraAll.length ? ` (${lauraAll.length} su Laura)` : ''}, più un round di prova.
        </p>
        <details>
          <summary>✎ Scegli aneddoti, tempo e punti</summary>
          <ul className="chi-pick">
            {withStory.map(([gid, x]) => (
              <li key={gid}>
                <label>
                  <input type="checkbox" checked={!skip[gid]} onChange={() => setSkip({ ...skip, [gid]: !skip[gid] })} /> <strong>{x.name}</strong>: {x.answers?.aneddoto}
                </label>
              </li>
            ))}
          </ul>
          <div className="label">Aneddoti su Laura (la risposta giusta è Laura)</div>
          <ul className="chi-pick">
            {lauraAll.map((t, i) => (
              <li key={i}>
                <label>
                  <input type="checkbox" checked={!skip['laura:' + i]} onChange={() => setSkip({ ...skip, ['laura:' + i]: !skip['laura:' + i] })} /> <strong>Laura</strong>: {t}
                </label>{' '}
                <button className="btn link" onClick={() => saveLaura(lauraAll.filter((_, j) => j !== i))}>✕</button>
              </li>
            ))}
          </ul>
          <div className="search-row">
            <input className="input" placeholder="Scrivi un aneddoto su di te" value={lauraDraft} onChange={(e) => setLauraDraft(e.target.value)} />
            <button
              className="btn ghost"
              disabled={!lauraDraft.trim()}
              onClick={async () => {
                await saveLaura([...lauraAll, lauraDraft.trim()])
                setLauraDraft('')
              }}
            >
              Aggiungi
            </button>
          </div>
          <label className="label">
            Secondi per round{' '}
            <input className="input small" type="number" min={10} max={120} step={5} value={seconds} onChange={(e) => setSeconds(Number(e.target.value) || 20)} />
          </label>
          <label className="label">
            Punti alla squadra per ogni risposta giusta{' '}
            <input className="input small" type="number" min={0.1} max={5} step={0.1} value={pts} onChange={(e) => setPts(Number(e.target.value) || 0.5)} />
          </label>
        </details>
        <button className="btn primary" onClick={start} disabled={!!active || (!withStory.length && !lauraAll.length)}>
          Avvia {NAME}
        </button>
        {!withStory.length && !lauraAll.length && <p className="muted">Nessun ospite presente ha ancora scritto l’aneddoto.</p>}
      </section>
    )

  const answered = Object.keys(guesses).length
  const correct = Object.entries(guesses).filter(([gid, x]) => round && x.pick === round.author && gid !== round.author).length

  return (
    <div className="host-grid">
      <section className="card">
        <div className="eyebrow">
          {NAME} · {practiceLabel(g.rounds, g.index)}
        </div>
        {round && g.phase !== 'done' && (
          <>
            <h2>“{round.text}”</h2>
            <p>
              L’ha scritto: <strong>{guests[round.author]?.name}</strong> (solo tu lo vedi)
            </p>
          </>
        )}
        {g.phase === 'ready' && (
          <div className="row">
            <button className="btn primary" onClick={play}>
              Via! ({g.seconds} s)
            </button>
            <button className="btn" onClick={() => db.update(CHI_PATH, g.index + 1 >= g.rounds.length ? { phase: 'done' } : { index: g.index + 1 })}>
              Salta questo
            </button>
          </div>
        )}
        {g.phase === 'play' && (
          <>
            <h2>
              {left} s · {answered} risposte
            </h2>
            <div className="row">
              <button className="btn" onClick={addTime}>
                +10 s
              </button>
              <button className="btn primary" onClick={stop}>
                Stop, controlla le risposte
              </button>
            </div>
          </>
        )}
        {(g.phase === 'check' || g.phase === 'reveal') && (
          <>
            <p className="muted">
              {answered} risposte, {correct} giuste.{g.phase === 'check' ? ' Gli ospiti aspettano: pubblica quando vuoi.' : ' Risultato pubblicato.'}
            </p>
            <ul className="verdict-list">
              {teams.map(([id, t]) => (
                <li key={id} style={{ ['--team' as string]: t.color }}>
                  <span className="name">{t.name}</span>
                  <span className="ans">+{fmtPts(teamPts[id] || 0)} punti</span>
                  <span />
                </li>
              ))}
            </ul>
            {g.phase === 'check' ? (
              <button className="btn primary" onClick={() => db.update(CHI_PATH, { phase: 'reveal' })}>
                Pubblica il risultato
              </button>
            ) : (
              <button className="btn primary" onClick={next}>
                {g.index + 1 >= g.rounds.length ? 'Chiudi il gioco' : 'Prossimo round ›'}
              </button>
            )}
          </>
        )}
        {g.phase === 'done' && <h2>Gioco finito</h2>}
        <button className="btn link" onClick={end}>
          {g.phase === 'done' ? 'Torna al cartellone' : 'Termina il gioco adesso'}
        </button>
      </section>
    </div>
  )
}
