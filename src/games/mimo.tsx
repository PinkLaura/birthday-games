import { useContent } from '../content'
import { useEffect, useState } from 'react'
import RulesButton from './Rules'
import { GameShell, ResultBlock, TimerArc, WaitVerdict, practiceLabel, useSecondsLeft, awardOnce, awardedRounds } from './emoji'
import { useDb, useGuests, useTeams, useValue, type Guest } from '../model'

// ---------------------------------------------------------------------------
// La scena muta: un attore per squadra, i 4 attori mimano insieme la stessa scena.
// Le squadre scrivono cosa hanno capito, la regia dà un voto e pubblica.
// ---------------------------------------------------------------------------

export interface MimoRound {
  category: string
  scene: string
  practice?: boolean
}

// Round di prova (sempre il primo, non vale punti): serve a spiegare il gioco.
export const MIMO_PRACTICE: MimoRound = {
  category: 'Prova generale',
  scene: 'Un attore entra in scena e si accorge di aver dimenticato le battute: chiede aiuto al suggeritore, che però si è addormentato',
  practice: true,
}

export type MimoPhase = 'ready' | 'play' | 'check' | 'reveal' | 'done'

export interface MimoState {
  rounds: MimoRound[]
  index: number
  played?: number
  phase: MimoPhase
  // round di cui la regia ha già mandato la scena agli attori (prima confermi chi recita, poi la mandi)
  shown?: number
  endsAt?: number
  seconds: number
  max: number
  actors?: Record<string, Record<string, string>>
  answers?: Record<string, Record<string, { text: string; at: number }>>
  scores?: Record<string, Record<string, number>>
}

export const MIMO_GAME = 'mimo'
export const MIMO_PATH = 'games/mimo'
const NAME = 'La scena muta'

export const MIMO_RULES = [
  'Ogni round sale sul palco un attore per squadra: gli attori cambiano da soli a ogni round.',
  'La scena compare solo sul telefono degli attori. Sul proiettore c’è solo la categoria.',
  'Gli attori mimano insieme, senza parlare. Si dividono i ruoli a gesti.',
  'Gli altri decidono insieme e il capitano scrive cosa sta succedendo in scena.',
  'Allo scadere la regia legge le risposte e dà un voto a ogni squadra: il voto diventa punti.',
  'Il primo round è di prova e non vale punti.',
]

// Scene di prova per le demo (quelle vere sono nel database, sezione contenuti, mai nel codice pubblico)
export const DEMO_MIMO_ROUNDS: MimoRound[] = [
  { category: 'In cucina', scene: 'Un cuoco prepara la pizza, la lancia in aria e gli cade in testa' },
  { category: 'In spiaggia', scene: 'Una persona prende il sole, arriva un granchio e le pizzica un piede' },
  { category: 'In palestra', scene: 'Qualcuno solleva un bilanciere pesantissimo e resta bloccato a metà' },
]

export const mimoToText = (r: MimoRound[]) => r.map((x) => `${x.category} | ${x.scene}`).join('\n')
export const textToMimo = (t: string): MimoRound[] =>
  t
    .split('\n')
    .map((l) => l.split('|').map((x) => x.trim()))
    .filter((p) => p[0] && p[1])
    .map(([category, ...rest]) => ({ category, scene: rest.join(' | ') }))

export function useMimoGame() {
  return useValue<MimoState>(MIMO_PATH)
}

const fmt = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
const first = (n?: string) => (n || '').split(' ')[0]

// Rotazione: per ogni squadra chi ha recitato meno volte (il capitano solo se non c'è nessun altro).
export function pickActors(state: MimoState | null | undefined, guests: Record<string, Guest>, captains: Record<string, string>, teamIds: string[]) {
  const count: Record<string, number> = {}
  for (const r of Object.values(state?.actors || {})) for (const gid of Object.values(r)) count[gid] = (count[gid] || 0) + 1
  const out: Record<string, string> = {}
  for (const tid of teamIds) {
    const members = Object.entries(guests)
      .filter(([, g]) => g.teamId === tid && g.uid && g.attending !== 'no')
      .map(([gid]) => gid)
    const pool = members.filter((gid) => gid !== captains[tid])
    const list = pool.length ? pool : members
    if (!list.length) continue
    const min = Math.min(...list.map((gid) => count[gid] || 0))
    const best = list.filter((gid) => (count[gid] || 0) === min)
    out[tid] = best[Math.floor(Math.random() * best.length)]
  }
  return out
}

// ===========================================================================
// TELEFONO
// ===========================================================================

export function MimoGuest({ me, myId, guests }: { me: Guest; myId: string; guests: Record<string, Guest> }) {
  const db = useDb()!
  const g = useMimoGame()
  const teams = useTeams()
  const captains = useValue<Record<string, string>>('captains') || {}
  const left = useSecondsLeft(g?.phase === 'play' ? g.endsAt : undefined)
  const [text, setText] = useState('')

  const round = g ? g.rounds[g.index] : undefined
  const teamId = me.teamId || ''
  const team = teams.find(([id]) => id === teamId)?.[1]
  const actors = g?.actors?.[g.index] || {}
  const isActor = Object.values(actors).includes(myId)
  const myActor = actors[teamId]
  const captainId = captains[teamId]
  const isCaptain = captainId === myId
  const sent = g?.answers?.[g.index]?.[teamId]
  const score = g?.scores?.[g.index]?.[teamId]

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
        {NAME} · {practiceLabel(g.rounds, g.index)}
      </span>
      <span className="game-head-right">
        {team && (
          <span className="game-team" style={{ ['--team' as string]: team.color }}>
            {team.name}
          </span>
        )}
        <RulesButton title={NAME} rules={MIMO_RULES} />
      </span>
    </div>
  )

  if (g.phase === 'done')
    return (
      <GameShell>
        {head}
        <p className="game-wait">Fine della scena muta. Guarda il cartellone!</p>
      </GameShell>
    )

  // Gli attori vedono la scena solo quando la regia la manda (o quando parte il tempo).
  const sceneSent = g.phase === 'play' || g.shown === g.index
  if (isActor && g.phase === 'ready' && !sceneSent)
    return (
      <GameShell>
        {head}
        <div className="eyebrow">Tocca a te: sali sul palco</div>
        <div className="mimo-category">{round.category}</div>
        <p className="game-wait">Sei tu l’attore della tua squadra. La scena arriva qui tra poco, quando la regia la manda.</p>
      </GameShell>
    )
  if (isActor && (g.phase === 'ready' || g.phase === 'play'))
    return (
      <GameShell>
        {head}
        {g.phase === 'play' && <TimerArc endsAt={g.endsAt} total={g.seconds} />}
        <div className="eyebrow">{g.phase === 'ready' ? 'Tocca a te: sali sul palco' : 'Sei in scena'}</div>
        <div className="mimo-category">{round.category}</div>
        <p className="mimo-scene">{round.scene}</p>
        <p className="game-wait">Mimate insieme agli altri attori, senza parlare. Dividetevi i ruoli a gesti.</p>
        {g.phase === 'ready' && <p className="muted">Il tempo parte quando la regia dà il via.</p>}
      </GameShell>
    )

  if (g.phase === 'ready')
    return (
      <GameShell>
        {head}
        <div className="mimo-category">{round.category}</div>
        <p className="game-wait">
          {myActor && guests[myActor] ? (
            <>
              In scena per la tua squadra: <strong>{first(guests[myActor].name)}</strong>. Occhi sul palco!
            </>
          ) : (
            'Occhi sul palco!'
          )}
        </p>
      </GameShell>
    )

  if (g.phase === 'check')
    return (
      <GameShell>
        {head}
        <div className="mimo-category">{round.category}</div>
        <WaitVerdict hasTeam={!!teamId} sent={sent?.text} />
      </GameShell>
    )

  if (g.phase === 'reveal')
    return (
      <GameShell>
        {head}
        <div className="mimo-category">{round.category}</div>
        <div className="eyebrow">Era</div>
        <p className="mimo-scene">{round.scene}</p>
        {teamId && <p className="your-answer">La vostra risposta: {sent ? `“${sent.text}”` : 'nessuna'}</p>}
        {teamId && (round.practice ? (
          <ResultBlock pts={null} ok={!!score} sub={`${sent ? `Voto della regia: ${score || 0} su ${g.max}. ` : ''}Il round di prova non vale punti`} />
        ) : (
          <ResultBlock pts={score || 0} ok={!!score} sub={sent ? `Voto della regia: ${score || 0} su ${g.max}` : 'Nessuna risposta'} />
        ))}
      </GameShell>
    )

  // play, per chi guarda
  const send = async () => {
    const t = text.trim().slice(0, 200)
    if (!t || !left) return
    await db.set(`${MIMO_PATH}/answers/${g.index}/${teamId}`, { text: t, at: Date.now() })
  }

  return (
    <GameShell>
      {head}
      <TimerArc endsAt={g.endsAt} total={g.seconds} />
      <div className="mimo-category">{round.category}</div>
      <p className="game-question">Che scena stanno mimando?</p>
      {!teamId ? (
        <p className="game-wait">Guarda il palco e goditi lo spettacolo!</p>
      ) : isCaptain ? (
        <div className="game-form">
          <label className="label game-hint" htmlFor="mimo-answer">
            Sei il capitano: scrivi tu la risposta della squadra
          </label>
          <textarea
            id="mimo-answer"
            className="input area answer"
            rows={3}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault()
                send()
              }
            }}
            placeholder="Chi sono e cosa succede"
            autoComplete="off"
            enterKeyHint="send"
            maxLength={200}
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
          {!captainId && <p className="muted">La regia deve ancora scegliere il capitano della tua squadra.</p>}
          {sent && <p className="game-sent">Risposta inviata: “{sent.text}”</p>}
        </div>
      )}
    </GameShell>
  )
}

// ===========================================================================
// PROIETTORE
// ===========================================================================

export function MimoScreen() {
  const g = useMimoGame()
  const teams = useTeams()
  const guests = useGuests() || {}
  if (!g) return null
  const round = g.rounds[g.index]
  const answers = g.answers?.[g.index] || {}
  const scores = g.scores?.[g.index] || {}
  const actors = g.actors?.[g.index] || {}

  return (
    <div className="screen-game">
      <div className="eyebrow">{NAME}</div>
      {g.phase === 'done' || !round ? (
        <h1 className="title-xl">Fine della scena muta!</h1>
      ) : (
        <>
          <div className="screen-round">{practiceLabel(g.rounds, g.index)}</div>
          <div className="screen-category">{round.category}</div>
          {g.phase === 'ready' && <p className="screen-sub">Attori, sul palco!</p>}
          {g.phase === 'play' && <TimerArc endsAt={g.endsAt} total={g.seconds} big />}
          {g.phase === 'check' && <h2 className="screen-answer">La regia controlla…</h2>}
          {g.phase === 'reveal' && <p className="screen-scene">{round.scene}</p>}
          <ul className="screen-teams">
            {teams.map(([id, t]) => (
              <li key={id} style={{ ['--team' as string]: t.color }} className={g.phase === 'reveal' ? (scores[id] ? 'ok' : 'ko') : answers[id] ? 'sent' : ''}>
                <span className="name">{t.name}</span>
                {g.phase === 'reveal' ? (
                  <>
                    <span className="pts">{round.practice ? 'prova' : `+${scores[id] || 0}`}</span>
                    <span className="ans">{answers[id]?.text || 'Nessuna risposta'}</span>
                  </>
                ) : (
                  <span className="state">
                    {g.phase === 'ready' ? `In scena: ${first(guests[actors[id]]?.name) || '—'}` : answers[id] ? '✓ Risposta inviata' : 'In attesa…'}
                  </span>
                )}
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  )
}

// ===========================================================================
// REGIA
// ===========================================================================

export function MimoHost({ guests }: { guests: Record<string, Guest> }) {
  const db = useDb()!
  const g = useMimoGame()
  const teams = useTeams()
  const active = useValue<string>('state/activeGame')
  const captains = useValue<Record<string, string>>('captains') || {}
  const left = useSecondsLeft(g?.phase === 'play' ? g.endsAt : undefined)
  const [listText, setListText] = useState<string | null>(null)
  const [seconds, setSeconds] = useState(90)
  const [max, setMax] = useState(6)

  const content = useContent()
  const rounds = active === MIMO_GAME && g ? g.rounds : content?.mimo || []
  const round = g ? g.rounds[g.index] : undefined
  const answers = (g && g.answers?.[g.index]) || {}
  const scores = (g && g.scores?.[g.index]) || {}
  const actors = (g && g.actors?.[g.index]) || {}
  const teamIds = teams.map(([id]) => id)

  useEffect(() => {
    if (g?.phase === 'play' && g.endsAt && left === 0 && Date.now() >= g.endsAt) stop()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [left, g?.phase])

  const stop = () => db.update(MIMO_PATH, { phase: 'check', endsAt: null })
  const start = async () => {
    const rs = listText !== null ? textToMimo(listText) : rounds
    if (!rs.length) return alert('Mancano i testi del gioco: caricali in Impostazioni ⚙️ > Contenuti segreti.')
    const fresh: MimoState = { rounds: [MIMO_PRACTICE, ...rs.filter((r) => !r.practice)], index: 0, phase: 'ready', seconds, max }
    fresh.actors = { 0: pickActors(null, guests, captains, teamIds) }
    await db.set(MIMO_PATH, fresh)
    awardedRounds.clear()
    await db.set('state/activeGame', MIMO_GAME)
  }
  const play = () => db.update(MIMO_PATH, { phase: 'play', endsAt: Date.now() + (g?.seconds || seconds) * 1000 })
  const addTime = () => g?.endsAt && db.update(MIMO_PATH, { endsAt: g.endsAt + 30000 })
  const goTo = async (index: number) => {
    if (!g) return
    if (index >= g.rounds.length) return db.update(MIMO_PATH, { phase: 'done' })
    await db.set(`${MIMO_PATH}/actors/${index}`, pickActors(g, guests, captains, teamIds))
    await db.update(MIMO_PATH, { phase: 'ready', index })
  }
  const next = async () => {
    if (!g) return
    if (!g.rounds[g.index]?.practice && awardOnce(`mimo:${g.index}:${g.rounds[g.index]?.scene}`))
      for (const id of teamIds)
        if (scores[id]) await db.push('points', { teamId: id, pts: scores[id], reason: `${NAME}, round ${g.index}`, ts: Date.now() })
    await goTo(g.index + 1)
  }
  const end = async () => {
    await db.set('state/activeGame', null)
    // played = quanti round si sono giocati davvero (serve al riepilogo)
    if (g && g.phase !== 'done') await db.update(MIMO_PATH, { phase: 'done', played: g.phase === 'ready' ? g.index : g.index + 1 })
  }

  if (active !== MIMO_GAME || !g)
    return (
      <section className="card game-setup">
        <h2>🎭 {NAME}</h2>
        <p className="muted">Un attore per squadra mima la scena, le squadre scrivono cosa hanno capito, tu dai il voto. {rounds.length} scene più una di prova.</p>
        <details>
          <summary>✎ Modifica scene, tempo e voto</summary>
          <p className="muted">
            Una riga per round: <code>categoria | scena</code>. Gli attori cambiano da soli a ogni round.
          </p>
          <textarea className="input area tall mono" value={listText ?? mimoToText(rounds)} onChange={(e) => setListText(e.target.value)} />
          <label className="label">
            Secondi per round{' '}
            <input className="input small" type="number" min={30} max={300} step={15} value={seconds} onChange={(e) => setSeconds(Number(e.target.value) || 90)} />
          </label>
          <label className="label">
            Voto massimo{' '}
            <input className="input small" type="number" min={1} max={10} value={max} onChange={(e) => setMax(Number(e.target.value) || 6)} />
          </label>
        </details>
        <button className="btn primary" onClick={start} disabled={!!active}>
          Avvia la scena muta
        </button>
      </section>
    )

  const memberOptions = (tid: string) => Object.entries(guests).filter(([, x]) => x.teamId === tid && x.uid && x.attending !== 'no')

  return (
    <div className="host-grid">
      <section className="card">
        <div className="eyebrow">
          {NAME} · {practiceLabel(g.rounds, g.index)}
        </div>
        {round && g.phase !== 'done' && (
          <>
            <h2>{round.category}</h2>
            <p>
              <strong>{round.scene}</strong>
            </p>
          </>
        )}

        {g.phase === 'ready' && (
          <>
            <p className="muted">
              {g.shown === g.index
                ? 'La scena è sui telefoni degli attori. Quando sono pronti, dai il via.'
                : 'Attori di questo round: controlla che ci siano tutti (se qualcuno manca, cambialo), poi manda la scena ai loro telefoni.'}
            </p>
            <ul className="verdict-list">
              {teams.map(([id, t]) => (
                <li key={id} style={{ ['--team' as string]: t.color }}>
                  <span className="name">{t.name}</span>
                  <select className="input" value={actors[id] || ''} disabled={g.shown === g.index} onChange={(e) => db.set(`${MIMO_PATH}/actors/${g.index}/${id}`, e.target.value || null)}>
                    <option value="">—</option>
                    {memberOptions(id).map(([gid, x]) => (
                      <option key={gid} value={gid}>
                        {x.name}
                      </option>
                    ))}
                  </select>
                  <span />
                </li>
              ))}
            </ul>
            <div className="row">
              {g.shown === g.index ? (
                <button className="btn primary" onClick={play}>
                  Via! ({g.seconds} s)
                </button>
              ) : (
                <button className="btn primary" onClick={() => db.update(MIMO_PATH, { shown: g.index })}>
                  Manda la scena agli attori
                </button>
              )}
              <button className="btn" onClick={() => goTo(g.index + 1)}>
                Salta questo
              </button>
            </div>
          </>
        )}

        {g.phase === 'play' && (
          <>
            <h2>{fmt(left)}</h2>
            <div className="row">
              <button className="btn" onClick={addTime}>
                +30 s
              </button>
              <button className="btn primary" onClick={stop}>
                Stop, controlla le risposte
              </button>
            </div>
          </>
        )}

        {(g.phase === 'play' || g.phase === 'check' || g.phase === 'reveal') && (
          <>
            <p className="muted">
              {g.phase === 'play'
                ? 'Le risposte arrivano qui man mano. Puoi già dare il voto: gli ospiti non vedono niente finché non pubblichi.'
                : g.phase === 'check' ? `Gli ospiti aspettano. Dai un voto da 0 a ${g.max} a ogni squadra, poi pubblica.` : 'Risultato pubblicato su telefoni e proiettore.'}
              {round?.practice && ' Round di prova: i voti non danno punti.'}
            </p>
            <ul className="verdict-list scores">
              {teams.map(([id, t]) => (
                <li key={id} style={{ ['--team' as string]: t.color }}>
                  <span className="name">{t.name}</span>
                  <span className="ans">{answers[id]?.text || '—'}</span>
                  <select
                    className="input score-select"
                    value={scores[id] ?? 0}
                    disabled={g.phase === 'reveal'}
                    onChange={(e) => db.set(`${MIMO_PATH}/scores/${g.index}/${id}`, Number(e.target.value))}
                  >
                    {Array.from({ length: g.max + 1 }, (_, n) => (
                      <option key={n} value={n}>
                        {n}
                      </option>
                    ))}
                  </select>
                </li>
              ))}
            </ul>
            {g.phase === 'play' ? null : g.phase === 'check' ? (
              <button className="btn primary" onClick={() => db.update(MIMO_PATH, { phase: 'reveal' })}>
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
      {g.rounds[g.index + 1] && g.phase !== 'done' && (
        <section className="card">
          <div className="eyebrow">Prossimo (solo tu lo vedi)</div>
          <h2>{g.rounds[g.index + 1].category}</h2>
          <p>{g.rounds[g.index + 1].scene}</p>
        </section>
      )}
    </div>
  )
}
