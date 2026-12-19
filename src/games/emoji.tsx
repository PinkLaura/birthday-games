import { useContent } from '../content'
import { createContext, useContext, useEffect, useState } from 'react'
import RulesButton from './Rules'
import { fmtPts, useDb, useTeams, useValue, type Guest } from '../model'

// ---------------------------------------------------------------------------
// Il film muto: un film o una serie raccontati solo con le emoji.
// Il capitano di ogni squadra scrive la risposta, la regia conferma e dà i punti.
// ---------------------------------------------------------------------------

export interface EmojiRound {
  emoji: string
  title: string
  alts?: string[]
}

// check = tempo scaduto, la regia controlla le risposte prima di pubblicarle
export type EmojiPhase = 'ready' | 'play' | 'check' | 'reveal' | 'done'

export interface EmojiState {
  rounds: EmojiRound[]
  index: number
  played?: number
  phase: EmojiPhase
  endsAt?: number
  seconds: number
  answers?: Record<string, Record<string, { text: string; at: number }>>
  verdict?: Record<string, Record<string, boolean>>
}

export const EMOJI_GAME = 'emoji'
export const GAME_NAMES: Record<string, string> = { emoji: 'Indovina il film', mimo: 'La scena muta', chi: 'Chi l’ha detto?', disegno: 'Il bozzetto' }
// punti salvati con il nome vecchio del gioco (14 dic: Il film muto -> Indovina il film)
const OLD_NAMES: Record<string, string[]> = { emoji: ['Il film muto'] }
export const isGameReason = (reason: string | undefined, gid: string) => !!reason && [GAME_NAMES[gid], ...(OLD_NAMES[gid] || [])].some((n) => reason.startsWith(n))
export const GAME_ICONS: Record<string, string> = { emoji: '🎬', mimo: '🎭', chi: '🤫', disegno: '✏️' }
export const EMOJI_PATH = 'games/emoji'
// Un round dà punti una volta sola, anche se si tocca due volte "Prossimo round".
export const awardedRounds = new Set<string>()
export const awardOnce = (key: string) => (awardedRounds.has(key) ? false : (awardedRounds.add(key), true))

export const EMOJI_POINTS = 3
export const EMOJI_FIRST_BONUS = 1
export const EMOJI_OPTIONAL_LAST = 2

export const EMOJI_RULES = [
  'Sul proiettore e sul telefono compaiono delle emoji: raccontano un film o una serie TV.',
  'Ogni round dura 60 secondi. Decidete insieme: risponde solo il capitano, dal suo telefono.',
  'Il capitano può cambiare la risposta fino allo scadere del tempo.',
  'Risposta giusta: 3 punti alla squadra. La prima squadra che indovina prende 1 punto in più.',
  'Il primo round è di prova e non vale punti. Allo scadere la regia controlla le risposte e poi pubblica il risultato.',
]

// Film di prova per le demo (quelli veri sono nel database, sezione contenuti, mai nel codice pubblico)
export const DEMO_EMOJI_ROUNDS: EmojiRound[] = [
  { emoji: '🦁👑🌅', title: 'Il re leone' },
  { emoji: '⚡🧙‍♂️🦉', title: 'Harry Potter' },
  { emoji: '❄️👸⛄', title: 'Frozen' },
  { emoji: '🦖🏝️🚙', title: 'Jurassic Park' },
  { emoji: '🧸🤠🚀', title: 'Toy Story' },
]

// --- correzione automatica -------------------------------------------------

const ARTICLES = /^(il|lo|la|i|gli|le|l|un|uno|una|the|a|an)\s+/
export function normalize(s: string) {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[’']/g, ' ')
    .replace(/[^a-z0-9 ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(ARTICLES, '')
}

function distance(a: string, b: string) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)])
  for (let j = 1; j <= b.length; j++) d[0][j] = j
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++)
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
  return d[a.length][b.length]
}

export function autoCheck(answer: string, round: EmojiRound) {
  const a = normalize(answer)
  if (!a) return false
  return [round.title, ...(round.alts || [])].some((t) => {
    const n = normalize(t)
    return a === n || distance(a, n) <= Math.max(1, Math.floor(n.length * 0.2))
  })
}

// --- testo dell'elenco modificabile dalla regia ------------------------------

export const roundsToText = (r: EmojiRound[]) => r.map((x) => [x.emoji, x.title, ...(x.alts || [])].join(' | ')).join('\n')
export const textToRounds = (t: string): EmojiRound[] =>
  t
    .split('\n')
    .map((l) => l.split('|').map((x) => x.trim()))
    .filter((p) => p[0] && p[1])
    .map(([emoji, title, ...alts]) => ({ emoji, title, alts: alts.filter(Boolean) }))

// --- hook comuni -------------------------------------------------------------

export function useEmojiGame() {
  return useValue<EmojiState>(EMOJI_PATH)
}

// Timer a mezzo cerchio: l'arco si accorcia mentre il tempo scende.
export function TimerArc({ endsAt, total, big = false }: { endsAt?: number; total: number; big?: boolean }) {
  const [now, setNow] = useState(Date.now())
  useEffect(() => {
    if (!endsAt) return
    const t = setInterval(() => setNow(Date.now()), 100)
    return () => clearInterval(t)
  }, [endsAt])
  const ms = endsAt ? Math.max(0, endsAt - now) : 0
  const left = Math.ceil(ms / 1000)
  const frac = total > 0 ? Math.min(1, ms / (total * 1000)) : 0
  const hurry = left <= 10
  return (
    <div className={`timer-arc ${big ? 'big' : ''} ${hurry ? 'hurry' : ''}`} role="timer" aria-label={`${left} secondi`}>
      <div className="timer-label">Tempo</div>
      <svg viewBox="0 0 200 110" aria-hidden="true">
        <path className="track" d="M 12 100 A 88 88 0 0 1 188 100" pathLength={100} />
        <path className="bar" d="M 12 100 A 88 88 0 0 1 188 100" pathLength={100} strokeDasharray="100 100" strokeDashoffset={100 * (1 - frac)} />
      </svg>
      <div className="timer-num">{fmt(left)}</div>
    </div>
  )
}

export function useSecondsLeft(endsAt?: number) {
  const [now, setNow] = useState(Date.now())
  useEffect(() => {
    if (!endsAt) return
    const t = setInterval(() => setNow(Date.now()), 250)
    return () => clearInterval(t)
  }, [endsAt])
  return endsAt ? Math.max(0, Math.ceil((endsAt - now) / 1000)) : 0
}

// Il primo round è di prova: non dà punti e non conta nella numerazione.
export const isPractice = (i: number) => i === 0
export const roundLabel = (i: number, total: number) => (isPractice(i) ? 'Round di prova' : `Round ${i} di ${total - 1}`)

const fmt = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`

// ===========================================================================
// TELEFONO
// ===========================================================================

export function EmojiGuest({ me, myId, guests }: { me: Guest; myId: string; guests: Record<string, Guest> }) {
  const db = useDb()!
  const g = useEmojiGame()
  const teams = useTeams()
  const captains = useValue<Record<string, string>>('captains') || {}
  const left = useSecondsLeft(g?.phase === 'play' ? g.endsAt : undefined)
  const [text, setText] = useState('')

  const round = g ? g.rounds[g.index] : undefined
  const teamId = me.teamId || ''
  const team = teams.find(([id]) => id === teamId)?.[1]
  const captainId = captains[teamId]
  const isCaptain = captainId === myId
  const sent = g?.answers?.[g.index]?.[teamId]
  const verdict = g?.verdict?.[g.index]?.[teamId]
  // la squadra giusta più veloce prende il punto in più
  const firstRight = Object.entries(g?.verdict?.[g?.index ?? 0] || {})
    .filter(([, v]) => v)
    .map(([t]) => t)
    .sort((a, b) => (g?.answers?.[g.index]?.[a]?.at || 0) - (g?.answers?.[g.index]?.[b]?.at || 0))[0]

  useEffect(() => setText(''), [g?.index])

  if (!g || !round)
    return (
      <GameShell>
        <p className="game-wait">Il gioco sta per cominciare…</p>
      </GameShell>
    )

  const head = (
    <div className="game-head">
      <span className="eyebrow">Indovina il film · {roundLabel(g.index, g.rounds.length)}</span>
      <span className="game-head-right">
        {team && (
          <span className="game-team" style={{ ['--team' as string]: team.color }}>
            {team.name}
          </span>
        )}
        <RulesButton title="Indovina il film" rules={EMOJI_RULES} />
      </span>
    </div>
  )

  if (g.phase === 'done')
    return (
      <GameShell>
        {head}
        <p className="game-wait">Fine di Indovina il film. Guarda il cartellone!</p>
      </GameShell>
    )

  if (g.phase === 'ready')
    return (
      <GameShell>
        {head}
        <p className="game-wait">Prossimo round in arrivo. Occhi sul proiettore!</p>
      </GameShell>
    )

  if (g.phase === 'check')
    return (
      <GameShell>
        {head}
        <div className="game-emoji">{round.emoji}</div>
        <WaitVerdict hasTeam={!!teamId} sent={sent?.text} />
      </GameShell>
    )

  if (g.phase === 'reveal')
    return (
      <GameShell>
        {head}
        <div className="game-emoji">{round.emoji}</div>
        <div className="eyebrow">Era</div>
        <h2 className="game-answer">{round.title}</h2>
        {teamId && <p className="your-answer">La vostra risposta: {sent ? `“${sent.text}”` : 'nessuna'}</p>}
        {teamId &&
          (isPractice(g.index) ? (
            <ResultBlock pts={null} ok={!!verdict} sub={verdict ? 'Giusto! Il round di prova non vale punti' : 'Il round di prova non vale punti'} />
          ) : (
            <ResultBlock
              pts={verdict ? EMOJI_POINTS + (firstRight === teamId ? EMOJI_FIRST_BONUS : 0) : 0}
              ok={!!verdict}
              sub={verdict ? `${EMOJI_POINTS} risposta giusta${firstRight === teamId ? ` + ${EMOJI_FIRST_BONUS} primi a rispondere` : ''}` : sent ? 'Risposta sbagliata' : 'Nessuna risposta'}
            />
          ))}
      </GameShell>
    )

  // play
  const send = async () => {
    const t = text.trim().slice(0, 120)
    if (!t || !left) return
    await db.set(`${EMOJI_PATH}/answers/${g.index}/${teamId}`, { text: t, at: Date.now() })
  }

  return (
    <GameShell>
      {head}
      <TimerArc endsAt={g.endsAt} total={g.seconds} />
      <div className="game-emoji">{round.emoji}</div>
      <p className="game-question">A che film o serie TV corrispondono queste emoji?</p>
      {!teamId ? (
        <p className="game-wait">Guarda il proiettore e aiuta chi gioca!</p>
      ) : isCaptain ? (
        <div className="game-form">
          <label className="label game-hint" htmlFor="emoji-answer">
            Sei il capitano: scrivi tu la risposta della squadra
          </label>
          <textarea
            id="emoji-answer"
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
            placeholder="Film o serie TV"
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
            Decidete insieme: risponde {captainId && guests[captainId] ? <strong>{guests[captainId].name.split(' ')[0]}</strong> : 'il capitano'}.
          </p>
          {!captainId && <p className="muted">La regia deve ancora scegliere il capitano della tua squadra.</p>}
          {sent && <p className="game-sent">Risposta inviata: “{sent.text}”</p>}
        </div>
      )}
    </GameShell>
  )
}

// Chi apre un gioco può passare onBack: compare "‹ Torna all'app" in cima.
export const GameBackContext = createContext<(() => void) | null>(null)

export function GameShell({ children }: { children: React.ReactNode }) {
  const onBack = useContext(GameBackContext)
  return (
    <div className="hero-band full mission-page game-page">
      <div className="hero-inner">
        <section className="form-page game">
          {onBack && (
            <button className="back-btn" onClick={onBack}>
              <span aria-hidden="true">‹</span> Torna all'app
            </button>
          )}
          {children}
        </section>
      </div>
    </div>
  )
}

// Esito comune a tutti i giochi: i punti in grande, sotto da cosa vengono.
// Giochi con un round di prova marcato practice: numerazione che salta la prova.
export function practiceLabel(rounds: { practice?: boolean }[], i: number) {
  if (rounds[i]?.practice) return 'Round di prova'
  const real = rounds.filter((r) => !r.practice).length
  const n = rounds.slice(0, i + 1).filter((r) => !r.practice).length
  return `Round ${n} di ${real}`
}

export function ResultBlock({ pts, ok, sub }: { pts: number | string | null; ok: boolean; sub: string }) {
  const n = typeof pts === 'number' ? fmtPts(pts) : pts
  return (
    <div className={`result-block ${ok ? 'ok' : 'ko'}`}>
      {pts !== null && <div className="result-pts">+{n} {n === '1' ? 'punto' : 'punti'}</div>}
      <div className="result-sub">{sub}</div>
    </div>
  )
}

// Schermata d'attesa comune a tutti i giochi: tempo scaduto, la regia controlla.
export function WaitVerdict({ hasTeam, sent }: { hasTeam: boolean; sent?: string }) {
  return (
    <div className="wait-verdict">
      <div className="eyebrow">Tempo scaduto</div>
      {hasTeam && <p className="game-sent">{sent ? `Risposta inviata: “${sent}”` : 'Nessuna risposta inviata'}</p>}
      <div className="spinner" />
      <p className="game-wait">La regia sta controllando le risposte…</p>
    </div>
  )
}

// ===========================================================================
// PROIETTORE
// ===========================================================================

export function EmojiScreen() {
  const g = useEmojiGame()
  const teams = useTeams()
  if (!g) return null
  const round = g.rounds[g.index]
  const answers = g.answers?.[g.index] || {}
  const verdict = g.verdict?.[g.index] || {}
  const firstRight = Object.keys(verdict)
    .filter((t) => verdict[t])
    .sort((a, b) => (answers[a]?.at || 0) - (answers[b]?.at || 0))[0]

  return (
    <div className="screen-game">
      <div className="eyebrow">Indovina il film</div>
      {g.phase === 'done' ? (
        <h1 className="title-xl">Fine di Indovina il film!</h1>
      ) : g.phase === 'ready' ? (
        <>
          <h1 className="title-xl">{isPractice(g.index) ? 'Round di prova' : `Round ${g.index}`}</h1>
          <p className="screen-sub">Capitani, pronti a scrivere: film o serie TV?</p>
        </>
      ) : (
        <>
          <div className="screen-round">
            {roundLabel(g.index, g.rounds.length)}
            {isPractice(g.index) ? ' · non vale punti' : ''}
          </div>
          <div className="screen-emoji">{round.emoji}</div>
          {g.phase === 'play' ? (
            <TimerArc endsAt={g.endsAt} total={g.seconds} big />
          ) : g.phase === 'check' ? (
            <h2 className="screen-answer">La regia controlla…</h2>
          ) : (
            <h2 className="screen-answer">{round.title}</h2>
          )}
          <ul className="screen-teams">
            {teams.map(([id, t]) => (
              <li key={id} style={{ ['--team' as string]: t.color }} className={g.phase === 'reveal' ? (verdict[id] ? 'ok' : 'ko') : answers[id] ? 'sent' : ''}>
                <span className="name">{t.name}</span>
                {g.phase === 'reveal' ? (
                  <>
                    <span className="pts">{isPractice(g.index) ? (verdict[id] ? '✓' : '✗') : `+${verdict[id] ? EMOJI_POINTS + (id === firstRight ? EMOJI_FIRST_BONUS : 0) : 0}`}</span>
                    <span className="ans">{answers[id]?.text || 'Nessuna risposta'}</span>
                  </>
                ) : (
                  <span className="state">{answers[id] ? '✓ Risposta inviata' : 'In attesa…'}</span>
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

export function EmojiHost(_props: { guests: Record<string, Guest> }) {
  const db = useDb()!
  const g = useEmojiGame()
  const teams = useTeams()
  const active = useValue<string>('state/activeGame')
  const left = useSecondsLeft(g?.phase === 'play' ? g.endsAt : undefined)
  const [listText, setListText] = useState<string | null>(null)
  const [seconds, setSeconds] = useState(60)

  const content = useContent()
  const rounds = active === EMOJI_GAME && g ? g.rounds : content?.emoji || []
  const round = g ? g.rounds[g.index] : undefined
  const answers = (g && g.answers?.[g.index]) || {}
  const verdict = (g && g.verdict?.[g.index]) || {}

  // Quando il tempo scade si passa da soli al controllo: la regia vede la correzione automatica,
  // la sistema e poi pubblica il risultato su telefoni e proiettore.
  useEffect(() => {
    if (g?.phase === 'play' && g.endsAt && left === 0 && Date.now() >= g.endsAt) reveal()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [left, g?.phase])

  const reveal = async () => {
    if (!g || !round) return
    const v: Record<string, boolean> = {}
    teams.forEach(([id]) => (v[id] = shown(id)))
    await db.set(`${EMOJI_PATH}/verdict/${g.index}`, v)
    await db.update(EMOJI_PATH, { phase: 'check', endsAt: null })
  }
  const publish = () => db.update(EMOJI_PATH, { phase: 'reveal' })
  // giudizio mostrato in regia: quello deciso a mano, altrimenti la correzione automatica
  const shown = (id: string) => (verdict[id] !== undefined ? verdict[id] : !!answers[id] && !!round && autoCheck(answers[id].text, round))
  const verdictList = (
    <ul className="verdict-list">
      {teams.map(([id, t]) => (
        <li key={id} style={{ ['--team' as string]: t.color }}>
          <span className="name">{t.name}</span>
          <span className="ans">{answers[id]?.text || '—'}</span>
          <button className={`verdict ${shown(id) ? 'ok' : 'ko'}`} onClick={() => db.set(`${EMOJI_PATH}/verdict/${g!.index}/${id}`, !shown(id))}>
            {shown(id) ? '✓' : '✗'}
          </button>
        </li>
      ))}
    </ul>
  )

  const start = async () => {
    const rs = listText !== null ? textToRounds(listText) : rounds
    if (!rs.length) return alert('Mancano i testi del gioco: caricali in Impostazioni ⚙️ > Contenuti segreti.')
    await db.set(EMOJI_PATH, { rounds: rs, index: 0, phase: 'ready', seconds } satisfies EmojiState)
    awardedRounds.clear()
    await db.set('state/activeGame', EMOJI_GAME)
  }
  const play = () => db.update(EMOJI_PATH, { phase: 'play', endsAt: Date.now() + (g?.seconds || seconds) * 1000 })
  const addTime = () => g?.endsAt && db.update(EMOJI_PATH, { endsAt: g.endsAt + 30000 })
  const next = async (award: boolean) => {
    if (!g) return
    if (award && !isPractice(g.index) && awardOnce(`emoji:${g.index}:${g.rounds[g.index]?.title}`)) {
      const correct = teams.filter(([id]) => verdict[id]).map(([id]) => id)
      const first = correct.sort((a, b) => (answers[a]?.at || 0) - (answers[b]?.at || 0))[0]
      for (const id of correct)
        await db.push('points', {
          teamId: id,
          pts: EMOJI_POINTS + (id === first ? EMOJI_FIRST_BONUS : 0),
          reason: `Indovina il film, round ${g.index}${id === first ? ' (prima)' : ''}`,
          ts: Date.now(),
        })
    }
    const last = g.index + 1 >= g.rounds.length
    await db.update(EMOJI_PATH, last ? { phase: 'done' } : { phase: 'ready', index: g.index + 1 })
  }
  const end = async () => {
    await db.set('state/activeGame', null)
    // played = quanti round si sono giocati davvero (serve al riepilogo)
    if (g && g.phase !== 'done') await db.update(EMOJI_PATH, { phase: 'done', played: g.phase === 'ready' ? g.index : g.index + 1 })
  }


  if (active !== EMOJI_GAME || !g)
    return (
      <section className="card game-setup">
        <h2>🎬 Indovina il film</h2>
        <p className="muted">Emoji sul proiettore, i capitani scrivono il film o la serie. {rounds.length - 1} round più uno di prova.</p>
        <details>
          <summary>✎ Modifica round e tempo</summary>
          <p className="muted">
            Una riga per round: <code>emoji | titolo | altri titoli accettati</code>. Il primo è di prova e non dà punti. Gli ultimi {EMOJI_OPTIONAL_LAST} sono facoltativi.
          </p>
          <textarea className="input area tall mono" value={listText ?? roundsToText(rounds)} onChange={(e) => setListText(e.target.value)} />
          <label className="label">
            Secondi per round{' '}
            <input className="input small" type="number" min={15} max={300} step={15} value={seconds} onChange={(e) => setSeconds(Number(e.target.value) || 60)} />
          </label>
        </details>
        <button className="btn primary" onClick={start} disabled={!!active}>
          Avvia Indovina il film
        </button>
      </section>
    )

  const upcoming = g.phase === 'ready' ? round : g.rounds[g.index + 1]
  const isOptional = g.index >= g.rounds.length - EMOJI_OPTIONAL_LAST

  return (
    <div className="host-grid">
      <section className="card">
        <div className="eyebrow">
          Indovina il film · {roundLabel(g.index, g.rounds.length)}
          {isOptional && g.phase !== 'done' ? ' · facoltativo' : ''}
        </div>

        {g.phase === 'ready' && round && (
          <>
            <h2>Pronto: {round.emoji}</h2>
            <p>
              Risposta: <strong>{round.title}</strong>
            </p>
            <p className="muted">Il proiettore mostra solo il numero del round.{isPractice(g.index) ? ' Questo è di prova: non dà punti.' : ''}</p>
            <div className="row">
              <button className="btn primary" onClick={play}>
                Via! ({g.seconds} s)
              </button>
              <button className="btn" onClick={() => next(false)}>
                Salta questo
              </button>
            </div>
          </>
        )}

        {g.phase === 'play' && round && (
          <>
            <h2>
              {round.emoji} · {fmt(left)}
            </h2>
            <p>
              Risposta: <strong>{round.title}</strong>
            </p>
            <div className="row">
              <button className="btn" onClick={addTime}>
                +30 s
              </button>
              <button className="btn primary" onClick={reveal}>
                Stop, controlla le risposte
              </button>
            </div>
            <p className="muted">Le risposte arrivano qui man mano. Puoi già giudicarle: gli ospiti non vedono niente finché non pubblichi.</p>
            {verdictList}
          </>
        )}

        {g.phase === 'check' && round && (
          <>
            <h2>{round.title}</h2>
            <p className="muted">
              Gli ospiti aspettano. Correzione automatica: tocca ✓/✗ per ribaltare, poi pubblica.{' '}
              {isPractice(g.index) ? 'Round di prova: nessun punto.' : `Giusta = ${EMOJI_POINTS} punti, +${EMOJI_FIRST_BONUS} alla prima.`}
            </p>
            {verdictList}
            <button className="btn primary" onClick={publish}>
              Pubblica il risultato
            </button>
          </>
        )}

        {g.phase === 'reveal' && round && (
          <>
            <h2>{round.title}</h2>
            <p className="muted">Risultato pubblicato su telefoni e proiettore.</p>
            <ul className="verdict-list">
              {teams.map(([id, t]) => (
                <li key={id} style={{ ['--team' as string]: t.color }}>
                  <span className="name">{t.name}</span>
                  <span className="ans">{answers[id]?.text || '—'}</span>
                  <span className={`verdict ${verdict[id] ? 'ok' : 'ko'}`}>{verdict[id] ? '✓' : '✗'}</span>
                </li>
              ))}
            </ul>
            <button className="btn primary" onClick={() => next(true)}>
              {isPractice(g.index) ? 'Prova finita, si comincia' : g.index + 1 >= g.rounds.length ? 'Chiudi il gioco' : 'Prossimo round ›'}
            </button>
          </>
        )}

        {g.phase === 'done' && <h2>Gioco finito</h2>}

        <button className="btn link" onClick={end}>
          {g.phase === 'done' ? 'Torna al cartellone' : 'Termina il gioco adesso'}
        </button>
      </section>

      {upcoming && g.phase !== 'done' && g.phase !== 'ready' && (
        <section className="card">
          <div className="eyebrow">Prossimo (solo tu lo vedi)</div>
          <h2>{upcoming.emoji}</h2>
          <p>
            <strong>{upcoming.title}</strong>
          </p>
        </section>
      )}
    </div>
  )
}
