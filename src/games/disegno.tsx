import { useContent } from '../content'
import { useEffect, useState } from 'react'
import RulesButton from './Rules'
import { GameShell, ResultBlock, TimerArc, WaitVerdict, autoCheck, useSecondsLeft, awardOnce, awardedRounds } from './emoji'
import { useDb, useGuests, useTeams, useValue, type Guest } from '../model'

// ---------------------------------------------------------------------------
// Il bozzetto: per ogni squadra uno detta e uno disegna.
// Chi detta vede il disegno e può dare solo istruzioni geometriche; chi disegna non sa cos'è.
// La squadra prova a indovinare, la regia vota il disegno (0-4) e dà +2 se hanno indovinato.
// ---------------------------------------------------------------------------

export interface DisegnoRound {
  title: string
  alts?: string[]
  svg: string // contenuto di un <svg viewBox="0 0 100 100">
  tips?: string[] // esempi di istruzioni (solo nel tutorial)
  // secondo disegno dello stesso livello: va alle squadre 2 e 4, così squadre vicine non si copiano
  pair?: { title: string; alts?: string[]; svg: string }
}

// disegno della squadra in questo round (squadre 1 e 3 il primo, 2 e 4 il secondo)
export function drawingFor(round: DisegnoRound, teamIndex: number) {
  return round.pair && teamIndex % 2 === 1 ? round.pair : round
}

export type DisegnoPhase = 'ready' | 'play' | 'check' | 'reveal' | 'done'

export interface DisegnoState {
  rounds: DisegnoRound[]
  index: number
  played?: number
  phase: DisegnoPhase
  endsAt?: number
  seconds: number
  roles?: Record<string, Record<string, { dict: string; draw: string }>>
  drawings?: Record<string, Record<string, string>>
  answers?: Record<string, Record<string, { text: string; at: number }>>
  votes?: Record<string, Record<string, number>>
  guessed?: Record<string, Record<string, boolean>>
}

export const DISEGNO_GAME = 'disegno'
export const DISEGNO_PATH = 'games/disegno'
const NAME = 'Il bozzetto'
export const DRAW_MAX = 4
export const GUESS_BONUS = 2

export const DISEGNO_RULES = [
  'Ogni round, per ogni squadra, una persona detta e una disegna. Cambiano da sole a ogni round.',
  'Chi detta vede un disegno sul telefono e può usare solo parole geometriche: cerchio, quadrato, rettangolo, triangolo, linea, curva, righe, più dove e quanto grandi. Vietato nominare forme di oggetti (stella, cuore, bandiera…) e dire cos’è!',
  'Squadre vicine hanno disegni diversi dello stesso livello: niente copiare.',
  'Chi disegna usa carta e penna e non sa cosa sta disegnando.',
  'Gli altri guardano solo il foglio della propria squadra, in silenzio, e il capitano scrive cosa secondo loro è.',
  'La regia vota il disegno da 0 a 4 e dà 2 punti in più se avete indovinato. Il primo round è un tutorial e non vale punti.',
]

const DICT_YES = 'Sì a: cerchio, quadrato, rettangolo, triangolo, linea, curva, righe, e dove e quanto grandi.'
const DICT_NO = 'No a: stella, cuore, bandiera o qualsiasi oggetto. Vietato dire cos’è o a cosa assomiglia!'

// Disegni di prova per le demo (quelli veri sono nel database, sezione contenuti, mai nel codice pubblico)
export const DEMO_DISEGNO_ROUNDS: DisegnoRound[] = [
  {
    title: 'Una casetta',
    alts: ['Casa', 'Casetta'],
    svg: '<rect x="25" y="45" width="50" height="40"/><polyline points="20,45 50,18 80,45"/><rect x="44" y="62" width="12" height="23"/>',
    tips: [
      '«Disegna un quadrato grande al centro, largo metà del foglio.»',
      '«Sopra il quadrato fai un triangolo con la base larga come il quadrato.»',
      '«In basso al centro del quadrato fai un rettangolo stretto e alto.»',
    ],
  },
  { title: 'Un sole', alts: ['Sole'], svg: '<circle cx="50" cy="50" r="18"/><line x1="50" y1="10" x2="50" y2="24"/><line x1="50" y1="76" x2="50" y2="90"/><line x1="10" y1="50" x2="24" y2="50"/><line x1="76" y1="50" x2="90" y2="50"/>', pair: { title: 'Un albero', alts: ['Albero'], svg: '<rect x="45" y="60" width="10" height="28"/><circle cx="50" cy="42" r="22"/>' } },
]

export function useDisegnoGame() {
  return useValue<DisegnoState>(DISEGNO_PATH)
}

const first = (n?: string) => (n || '').split(' ')[0]
const isTutorial = (i: number) => i === 0
const roundLabel = (i: number, total: number) => (isTutorial(i) ? 'Tutorial' : `Round ${i} di ${total - 1}`)
const pointsOf = (vote: number, guessed: boolean) => (vote || 0) + (guessed ? GUESS_BONUS : 0)

export function Picture({ svg, className = '' }: { svg: string; className?: string }) {
  return <svg className={`bozzetto-pic ${className}`} viewBox="0 0 100 100" aria-hidden="true" dangerouslySetInnerHTML={{ __html: svg }} />
}

// Disegno salvato come testo: tratti separati da "|", punti "x,y" da 0 a 1000.
export function DrawingView({ data, className = '' }: { data?: string; className?: string }) {
  const strokes = (data || '').split('|').filter(Boolean)
  return (
    <svg className={`bozzetto-sheet ${className}`} viewBox="0 0 1000 1000" aria-hidden="true">
      {strokes.map((s, i) => (
        <polyline key={i} points={s} />
      ))}
    </svg>
  )
}

// Rotazione: per ogni squadra due persone diverse, chi ha già avuto meno ruoli (il capitano solo se servono).
export function pickRoles(state: DisegnoState | null | undefined, guests: Record<string, Guest>, captains: Record<string, string>, teamIds: string[]) {
  const count: Record<string, number> = {}
  for (const r of Object.values(state?.roles || {}))
    for (const x of Object.values(r)) {
      count[x.dict] = (count[x.dict] || 0) + 1
      count[x.draw] = (count[x.draw] || 0) + 1
    }
  const out: Record<string, { dict: string; draw: string }> = {}
  for (const tid of teamIds) {
    const members = Object.entries(guests)
      .filter(([, g]) => g.teamId === tid && g.uid && g.attending !== 'no')
      .map(([gid]) => gid)
      .sort(() => Math.random() - 0.5)
      .sort((a, b) => (count[a] || 0) - (count[b] || 0))
    const pool = members.filter((gid) => gid !== captains[tid])
    const list = pool.length >= 2 ? pool : members
    if (list.length < 2) continue
    out[tid] = { dict: list[0], draw: list[1] }
  }
  return out
}

// ===========================================================================
// TELEFONO
// ===========================================================================

export function DisegnoGuest({ me, myId, guests }: { me: Guest; myId: string; guests: Record<string, Guest> }) {
  const db = useDb()!
  const g = useDisegnoGame()
  const teams = useTeams()
  const captains = useValue<Record<string, string>>('captains') || {}
  const left = useSecondsLeft(g?.phase === 'play' ? g.endsAt : undefined)
  const [text, setText] = useState('')

  const teamId = me.teamId || ''
  const team = teams.find(([id]) => id === teamId)?.[1]
  const teamIdx = Math.max(0, teams.findIndex(([id]) => id === teamId))
  const baseRound = g ? g.rounds[g.index] : undefined
  const round = baseRound && { ...baseRound, ...drawingFor(baseRound, teamIdx) }
  const role = g?.roles?.[g.index]?.[teamId]
  const isDict = role?.dict === myId
  const isDraw = role?.draw === myId
  const captainId = captains[teamId]
  const isCaptain = captainId === myId && !isDict && !isDraw
  const sent = g?.answers?.[g.index]?.[teamId]

  useEffect(() => setText(''), [g?.index])

  if (!g || !round)
    return (
      <GameShell>
        <p className="game-wait">Il gioco sta per cominciare…</p>
      </GameShell>
    )

  const head = (
    <div className="game-head">
      <span className="eyebrow">
        {NAME} · {roundLabel(g.index, g.rounds.length)}
      </span>
      <span className="game-head-right">
        {team && (
          <span className="game-team" style={{ ['--team' as string]: team.color }}>
            {team.name}
          </span>
        )}
        <RulesButton title={NAME} rules={DISEGNO_RULES} />
      </span>
    </div>
  )

  if (g.phase === 'done')
    return (
      <GameShell>
        {head}
        <p className="game-wait">Fine del bozzetto. Guarda il cartellone!</p>
      </GameShell>
    )

  const roleLine = role && (
    <p className="muted">
      Detta {first(guests[role.dict]?.name)}, disegna {first(guests[role.draw]?.name)}.
    </p>
  )

  // chi detta: vede il disegno da subito
  if (isDict && (g.phase === 'ready' || g.phase === 'play'))
    return (
      <GameShell>
        {head}
        {g.phase === 'play' && <TimerArc endsAt={g.endsAt} total={g.seconds} />}
        <div className="eyebrow">{g.phase === 'ready' ? 'Tocca a te: detti tu' : 'Detta!'}</div>
        <Picture svg={round.svg} />
        <p className="game-wait">
          Fai disegnare a <strong>{first(guests[role!.draw]?.name)}</strong> questo disegno.
        </p>
        <div className="dict-rule">
          <p>{DICT_YES}</p>
          <p>{DICT_NO}</p>
        </div>
        {round.tips && (
          <ul className="bozzetto-tips">
            {round.tips.map((t) => (
              <li key={t}>{t}</li>
            ))}
          </ul>
        )}
        {g.phase === 'ready' && <p className="muted">Il tempo parte quando la regia dà il via.</p>}
      </GameShell>
    )

  if (isDraw && (g.phase === 'ready' || g.phase === 'play'))
    return (
      <GameShell>
        {head}
        {g.phase === 'play' && <TimerArc endsAt={g.endsAt} total={g.seconds} />}
        <div className="eyebrow">{g.phase === 'ready' ? 'Tocca a te: disegni tu' : 'Disegna!'}</div>
        <p className="game-wait">
          Prendi foglio e penna e disegna al meglio quello che ti detta <strong>{first(guests[role!.dict]?.name)}</strong>. Non sai cos’è: fidati delle istruzioni.
        </p>
        {g.phase === 'ready' && <p className="muted">Il tempo parte quando la regia dà il via.</p>}
      </GameShell>
    )

  if (g.phase === 'ready')
    return (
      <GameShell>
        {head}
        {roleLine}
        <p className="game-wait">Mettetevi intorno a chi disegna nella vostra squadra, in silenzio. Niente sbirciate agli altri fogli!</p>
      </GameShell>
    )

  if (g.phase === 'check')
    return (
      <GameShell>
        {head}
        <WaitVerdict hasTeam={!!teamId} sent={sent?.text} />
      </GameShell>
    )

  if (g.phase === 'reveal') {
    const vote = g.votes?.[g.index]?.[teamId] || 0
    const ok = !!g.guessed?.[g.index]?.[teamId]
    const pts = pointsOf(vote, ok)
    return (
      <GameShell>
        {head}
        <div className="eyebrow">Era</div>
        <h2 className="game-answer">{round.title}</h2>
        <Picture svg={round.svg} />
        {teamId && <p className="your-answer">La vostra risposta: {sent ? `“${sent.text}”` : 'nessuna'}</p>}
        {teamId &&
          (isTutorial(g.index) ? (
            <ResultBlock pts={null} ok={ok} sub="Il tutorial non vale punti" />
          ) : (
            <ResultBlock pts={pts} ok={pts > 0} sub={`${vote} per il disegno${ok ? ` + ${GUESS_BONUS} indovinato` : ''}`} />
          ))}
      </GameShell>
    )
  }

  // play, per chi guarda
  const send = async () => {
    const t = text.trim().slice(0, 120)
    if (!t || !left) return
    await db.set(`${DISEGNO_PATH}/answers/${g.index}/${teamId}`, { text: t, at: Date.now() })
  }
  return (
    <GameShell>
      {head}
      <TimerArc endsAt={g.endsAt} total={g.seconds} />
      {role && (
        <p className="game-wait">
          <strong>{first(guests[role.draw]?.name)}</strong> sta disegnando: osservalo, non fiatare e prova a indovinare cosa disegna.
        </p>
      )}
      <p className="game-question">Cosa sta disegnando?</p>
      {!teamId ? (
        <p className="game-wait">Goditi lo spettacolo!</p>
      ) : isCaptain ? (
        <div className="game-form">
          <label className="label game-hint" htmlFor="disegno-answer">
            Sei il capitano: scrivi tu la risposta della squadra
          </label>
          <textarea
            id="disegno-answer"
            className="input area answer"
            rows={2}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault()
                send()
              }
            }}
            placeholder="Cos’è?"
            autoComplete="off"
            enterKeyHint="send"
            maxLength={120}
            disabled={!left}
          />
          <button className="btn primary" onClick={send} disabled={!text.trim() || !left}>
            {sent ? 'Cambia risposta' : 'Invia'}
          </button>
          {sent && <p className="muted">Inviata: “{sent.text}”. Puoi cambiarla fino allo scadere.</p>}
        </div>
      ) : (
        <div className="game-form">
          <p className="game-wait">
            Decidete insieme: risponde {captainId && guests[captainId] ? <strong>{first(guests[captainId].name)}</strong> : 'il capitano'}.
          </p>
          {sent && <p className="game-sent">Risposta inviata: “{sent.text}”</p>}
        </div>
      )}
    </GameShell>
  )
}

// ===========================================================================
// PROIETTORE
// ===========================================================================

export function DisegnoScreen() {
  const g = useDisegnoGame()
  const teams = useTeams()
  const guests = useGuests() || {}
  if (!g) return null
  const round = g.rounds[g.index]
  const roles = g.roles?.[g.index] || {}
  const answers = g.answers?.[g.index] || {}

  return (
    <div className="screen-game">
      <div className="eyebrow">{NAME}</div>
      {g.phase === 'done' || !round ? (
        <h1 className="title-xl">Fine del bozzetto!</h1>
      ) : (
        <>
          <div className="screen-round">{roundLabel(g.index, g.rounds.length)}</div>
          {g.phase === 'ready' && (
            <>
              <p className="screen-sub">Chi detta vede il disegno, chi disegna non sa cos’è.</p>
              {isTutorial(g.index) && round.tips && (
                <div className="bozzetto-tutorial">
                  <p className="screen-sub">Esempi di istruzioni:</p>
                  <ul className="bozzetto-tips big">
                    {round.tips.map((t) => (
                      <li key={t}>{t}</li>
                    ))}
                  </ul>
                </div>
              )}
            </>
          )}
          {g.phase === 'play' && (
            <>
              <p className="screen-sub">Si disegna su carta. Guardate solo il foglio della vostra squadra, in silenzio!</p>
              <TimerArc endsAt={g.endsAt} total={g.seconds} big />
            </>
          )}
          {g.phase === 'check' && <h2 className="screen-answer">La regia controlla…</h2>}
          {g.phase === 'reveal' && (
            <div className="bozzetto-reveal">
              <div className="bozzetto-original">
                <Picture svg={round.svg} />
                <div className="screen-round">{round.title}</div>
              </div>
              {round.pair && (
                <div className="bozzetto-original">
                  <Picture svg={round.pair.svg} />
                  <div className="screen-round">{round.pair.title}</div>
                </div>
              )}
            </div>
          )}
          <ul className="screen-teams">
            {teams.map(([id, t]) => {
              const vote = g.votes?.[g.index]?.[id] || 0
              const ok = !!g.guessed?.[g.index]?.[id]
              return (
                <li key={id} style={{ ['--team' as string]: t.color }} className={g.phase === 'reveal' ? (pointsOf(vote, ok) ? 'ok' : 'ko') : answers[id] ? 'sent' : ''}>
                  <span className="name">{t.name}</span>
                  {g.phase === 'reveal' ? (
                    <>
                      {!isTutorial(g.index) && <span className="pts">+{pointsOf(vote, ok)}</span>}
                      <span className="ans">{answers[id]?.text || 'Nessuna risposta'}</span>
                    </>
                  ) : (
                    <span className="state">
                      {g.phase === 'ready'
                        ? roles[id]
                          ? `Detta ${first(guests[roles[id].dict]?.name)}, disegna ${first(guests[roles[id].draw]?.name)}`
                          : '—'
                        : answers[id]
                          ? '✓ Risposta inviata'
                          : 'In attesa…'}
                    </span>
                  )}
                </li>
              )
            })}
          </ul>
        </>
      )}
    </div>
  )
}

// ===========================================================================
// REGIA
// ===========================================================================

export function DisegnoHost({ guests }: { guests: Record<string, Guest> }) {
  const db = useDb()!
  const g = useDisegnoGame()
  const teams = useTeams()
  const active = useValue<string>('state/activeGame')
  const captains = useValue<Record<string, string>>('captains') || {}
  const left = useSecondsLeft(g?.phase === 'play' ? g.endsAt : undefined)
  const [seconds, setSeconds] = useState(120)
  const DEFAULT_DISEGNO_ROUNDS = useContent()?.disegno || []
  const [countSet, setCount] = useState<number | null>(null)
  const count = countSet ?? DEFAULT_DISEGNO_ROUNDS.length

  const round = g ? g.rounds[g.index] : undefined
  const roles = (g && g.roles?.[g.index]) || {}
  const answers = (g && g.answers?.[g.index]) || {}
  const votes = (g && g.votes?.[g.index]) || {}
  const guessed = (g && g.guessed?.[g.index]) || {}
  const teamIds = teams.map(([id]) => id)

  useEffect(() => {
    if (g?.phase === 'play' && g.endsAt && left === 0 && Date.now() >= g.endsAt) stop()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [left, g?.phase])

  const drawOf = (id: string) => (round ? drawingFor(round, Math.max(0, teamIds.indexOf(id))) : undefined)
  const shownGuess = (id: string) => {
    const d = drawOf(id)
    return guessed[id] !== undefined ? guessed[id] : !!answers[id] && !!d && autoCheck(answers[id].text, { emoji: '', title: d.title, alts: d.alts })
  }
  const stop = async () => {
    if (!g) return
    const v: Record<string, boolean> = {}
    teamIds.forEach((id) => (v[id] = shownGuess(id)))
    await db.set(`${DISEGNO_PATH}/guessed/${g.index}`, v)
    await db.update(DISEGNO_PATH, { phase: 'check', endsAt: null })
  }
  const start = async () => {
    if (!DEFAULT_DISEGNO_ROUNDS.length) return alert('Mancano i testi del gioco: caricali in Impostazioni ⚙️ > Contenuti segreti.')
    const fresh: DisegnoState = { rounds: DEFAULT_DISEGNO_ROUNDS.slice(0, count), index: 0, phase: 'ready', seconds }
    fresh.roles = { 0: pickRoles(null, guests, captains, teamIds) }
    await db.set(DISEGNO_PATH, fresh)
    awardedRounds.clear()
    await db.set('state/activeGame', DISEGNO_GAME)
  }
  const play = () => db.update(DISEGNO_PATH, { phase: 'play', endsAt: Date.now() + (g?.seconds || seconds) * 1000 })
  const addTime = () => g?.endsAt && db.update(DISEGNO_PATH, { endsAt: g.endsAt + 30000 })
  const goTo = async (index: number) => {
    if (!g) return
    if (index >= g.rounds.length) return db.update(DISEGNO_PATH, { phase: 'done', played: g.rounds.length })
    await db.set(`${DISEGNO_PATH}/roles/${index}`, pickRoles(g, guests, captains, teamIds))
    await db.update(DISEGNO_PATH, { phase: 'ready', index })
  }
  const next = async () => {
    if (!g) return
    if (!isTutorial(g.index) && awardOnce(`disegno:${g.index}:${g.rounds.length}`))
      for (const id of teamIds) {
        const p = pointsOf(votes[id] || 0, !!guessed[id])
        if (p) await db.push('points', { teamId: id, pts: p, reason: `${NAME}, round ${g.index}`, ts: Date.now() })
      }
    await goTo(g.index + 1)
  }
  const end = async () => {
    await db.set('state/activeGame', null)
    if (g && g.phase !== 'done') await db.update(DISEGNO_PATH, { phase: 'done', played: g.phase === 'ready' ? g.index : g.index + 1 })
  }

  if (active !== DISEGNO_GAME || !g)
    return (
      <section className="card game-setup">
        <h2>✏️ {NAME}</h2>
        <p className="muted">Uno detta e uno disegna per ogni squadra, gli altri indovinano. Un tutorial e {count - 1} disegni.</p>
        <details>
          <summary>✎ Disegni e tempo</summary>
          <ul className="bozzetto-list">
            {DEFAULT_DISEGNO_ROUNDS.map((r, i) => (
              <li key={r.title} className={i >= count ? 'off' : ''}>
                <Picture svg={r.svg} className="tiny" /> {r.pair && <Picture svg={r.pair.svg} className="tiny" />} {i === 0 ? 'Tutorial: ' : ''}
                {r.title}
                {r.pair ? ` / ${r.pair.title}` : ''}
              </li>
            ))}
          </ul>
          <label className="label">
            Quanti disegni (tutorial compreso){' '}
            <input className="input small" type="number" min={2} max={DEFAULT_DISEGNO_ROUNDS.length} value={count} onChange={(e) => setCount(Math.max(2, Math.min(DEFAULT_DISEGNO_ROUNDS.length, Number(e.target.value) || 5)))} />
          </label>
          <label className="label">
            Secondi per disegno{' '}
            <input className="input small" type="number" min={30} max={300} step={15} value={seconds} onChange={(e) => setSeconds(Number(e.target.value) || 120)} />
          </label>
        </details>
        <button className="btn primary" onClick={start} disabled={!!active}>
          Avvia il bozzetto
        </button>
      </section>
    )

  const memberOptions = (tid: string) => Object.entries(guests).filter(([, x]) => x.teamId === tid && x.uid && x.attending !== 'no')

  return (
    <div className="host-grid">
      <section className="card">
        <div className="eyebrow">
          {NAME} · {roundLabel(g.index, g.rounds.length)}
        </div>
        {round && g.phase !== 'done' && (
          <div className="bozzetto-host-head">
            <Picture svg={round.svg} className="tiny" />
            {round.pair && <Picture svg={round.pair.svg} className="tiny" />}
            <h2>
              {round.title}
              {round.pair ? ` / ${round.pair.title}` : ''}
            </h2>
          </div>
        )}

        {g.phase === 'ready' && (
          <>
            <p className="muted">Chi detta e chi disegna in questo round. Se qualcuno manca, cambialo.</p>
            <ul className="verdict-list roles">
              {teams.map(([id, t]) => (
                <li key={id} style={{ ['--team' as string]: t.color }}>
                  <span className="name">{t.name}</span>
                  {(['dict', 'draw'] as const).map((k) => (
                    <select key={k} className="input" aria-label={k === 'dict' ? 'Detta' : 'Disegna'} value={roles[id]?.[k] || ''} onChange={(e) => db.set(`${DISEGNO_PATH}/roles/${g.index}/${id}/${k}`, e.target.value)}>
                      <option value="">{k === 'dict' ? 'Detta: —' : 'Disegna: —'}</option>
                      {memberOptions(id).map(([gid, x]) => (
                        <option key={gid} value={gid}>
                          {k === 'dict' ? 'Detta: ' : 'Disegna: '}
                          {x.name}
                        </option>
                      ))}
                    </select>
                  ))}
                </li>
              ))}
            </ul>
            <div className="row">
              <button className="btn primary" onClick={play}>
                Via! ({g.seconds} s)
              </button>
              <button className="btn" onClick={() => goTo(g.index + 1)}>
                Salta questo
              </button>
            </div>
          </>
        )}

        {g.phase === 'play' && (
          <div className="row">
            <button className="btn" onClick={addTime}>
              +30 s
            </button>
            <button className="btn primary" onClick={stop}>
              Stop, controlla
            </button>
          </div>
        )}

        {(g.phase === 'play' || g.phase === 'check' || g.phase === 'reveal') && (
          <>
            <p className="muted">
              {g.phase === 'play'
                ? `${left} s. Le risposte arrivano qui man mano: puoi già votare i disegni su carta, gli ospiti non vedono niente finché non pubblichi.`
                : g.phase === 'check'
                  ? `Voto del disegno da 0 a ${DRAW_MAX}, e ✓ se hanno indovinato (+${GUESS_BONUS}). Poi pubblica.`
                  : 'Risultato pubblicato.'}
              {isTutorial(g.index) ? ' Tutorial: nessun punto.' : ''}
            </p>
            <ul className="bozzetto-host-list">
              {teams.map(([id, t]) => (
                <li key={id} style={{ ['--team' as string]: t.color }}>
                  <div className="bozzetto-host-info">
                    <span className="name">
                      {t.name}
                      {round?.pair ? <span className="muted"> · {drawOf(id)?.title}</span> : null}
                    </span>
                    <span className="ans">{answers[id]?.text || '—'}</span>
                    <div className="row">
                      <select className="input score-select" value={votes[id] ?? 0} disabled={g.phase === 'reveal'} onChange={(e) => db.set(`${DISEGNO_PATH}/votes/${g.index}/${id}`, Number(e.target.value))}>
                        {Array.from({ length: DRAW_MAX + 1 }, (_, n) => (
                          <option key={n} value={n}>
                            {n}
                          </option>
                        ))}
                      </select>
                      <button className={`verdict ${shownGuess(id) ? 'ok' : 'ko'}`} disabled={g.phase === 'reveal'} onClick={() => db.set(`${DISEGNO_PATH}/guessed/${g.index}/${id}`, !shownGuess(id))}>
                        {shownGuess(id) ? '✓' : '✗'}
                      </button>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
            {g.phase === 'check' && (
              <button className="btn primary" onClick={() => db.update(DISEGNO_PATH, { phase: 'reveal' })}>
                Pubblica il risultato
              </button>
            )}
            {g.phase === 'reveal' && (
              <button className="btn primary" onClick={next}>
                {isTutorial(g.index) ? 'Tutorial finito, si comincia' : g.index + 1 >= g.rounds.length ? 'Chiudi il gioco' : 'Prossimo round ›'}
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
