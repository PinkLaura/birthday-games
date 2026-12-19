import { useEffect, useRef, useState } from 'react'
import Poster, { Corner, Star } from './Info'
import { AS_GUEST, MY_GUEST_KEY } from '../db'
import { EMOJI_GAME, EmojiGuest, GAME_ICONS, GAME_NAMES, isGameReason, GameBackContext, useEmojiGame } from '../games/emoji'
import { MIMO_GAME, MimoGuest, useMimoGame } from '../games/mimo'
import { CHI_GAME, ChiGuest, useChiGame } from '../games/chi'
import { DISEGNO_GAME, DisegnoGuest, useDisegnoGame } from '../games/disegno'
import GameRecap from '../games/Recap'
import Podium from './Podium'
import { FinaleConfetti, FinaleCountdown } from './FinaleCountdown'
import TeamMembers, { teamMembers } from './TeamMembers'
import Avatar, { PROPS, PhotoView, randomEmoji, shrinkPhoto } from '../Avatar'
import { usePointsWithMissions, DEFAULT_TEAMS, useFinale, useBoardHidden, ATTENDING_LABEL, QUESTIONS, fmtPts, smallestTeam, totals, useConfig, useDb, useTeams, useValue, type Guest, type PointEntry, useGuests, worldsOf, useFinaleCountdown, FINALE_FULL_AT } from '../model'

const MY_KEY = MY_GUEST_KEY

export default function GuestView() {
  const db = useDb()
  const config = useConfig()
  const guests = useGuests()
  const [myId, setMyId] = useState<string | null>(() => {
    if (AS_GUEST) return AS_GUEST
    try {
      return localStorage.getItem(MY_KEY)
    } catch {
      return null
    }
  })
  const [uid, setUid] = useState<string | null>(null)
  const [tab, setTab] = useState<Tab>('biglietto')
  const [mission, setMission] = useState<string | null>(null)
  // i giochi arrivano sui telefoni solo a festa accesa (Si va in scena): le prove in regia prima della festa restano lì
  const showStarted = !!useValue<boolean>('state/started')
  const rawGame = useValue<string>('state/activeGame')
  const activeGame = showStarted ? rawGame : null

  // Il gioco in corso prende lo schermo, ma si può sempre tornare all'app e rientrare.
  const [outOfGame, setOutOfGame] = useState(false)
  useEffect(() => setOutOfGame(false), [activeGame])

  // Quando la regia chiude un gioco, si resta in "Si va in scena" sul riepilogo di quel gioco.
  const prevGame = useRef<string | null | undefined>(undefined)
  useEffect(() => {
    const prev = prevGame.current
    prevGame.current = activeGame
    if (prev && !activeGame) {
      setTab('scena')
      setMission('recap:' + prev)
    }
  }, [activeGame])

  // Fine dei giochi: conto alla rovescia a tutto schermo, poi tutti su "Si va in scena" con il podio.
  const countdown = useFinaleCountdown()
  const fullCountdown = countdown !== null && countdown <= FINALE_FULL_AT
  const finaleOn = useFinale()
  useEffect(() => {
    if (!fullCountdown && !finaleOn) return
    setTab('scena')
    setMission(null)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fullCountdown, finaleOn])

  // Dentro una missione: pagina a sé, senza sipario né navbar.
  const inGame = !!activeGame && !outOfGame

  // Il gesto "indietro" del telefono dentro un gioco fa come "‹ Torna all'app".
  useEffect(() => {
    if (!inGame) return
    history.pushState({ gameLayer: true }, '')
    const onPop = () => {
      setOutOfGame(true)
      setTab('scena')
    }
    window.addEventListener('popstate', onPop)
    return () => {
      window.removeEventListener('popstate', onPop)
      if (history.state?.gameLayer) history.back()
    }
  }, [inGame])
  useEffect(() => {
    document.body.classList.toggle('in-mission', !!mission || inGame)
    window.scrollTo(0, 0)
    return () => document.body.classList.remove('in-mission')
  }, [mission, inGame])

  const [authFailed, setAuthFailed] = useState(false)
  useEffect(() => {
    db?.uid().then(setUid, () => setAuthFailed(true))
  }, [db])

  const me = myId && guests ? guests[myId] : null

  // Stesso telefono ma sessione nuova (browser dentro WhatsApp/Instagram, dati cancellati...): il biglietto
  // ha ancora il vecchio uid e ogni salvataggio viene rifiutato. Si chiede alla regia di riassegnarlo (auto: la regia
  // aperta lo conferma da sola, perché questo telefono aveva già il biglietto). Se il biglietto non ha uid, lo si riprende.
  const healed = useRef(false)
  useEffect(() => {
    if (!db || db.mode === 'locale' || AS_GUEST || !uid || !myId || !guests?.[myId] || healed.current) return
    const g = guests[myId]
    if (g.uid === uid) return
    healed.current = true
    if (!g.uid) db.update(`guests/${myId}`, { uid }).catch(() => db.set(`transfers/${myId}`, { uid, at: Date.now(), auto: true }))
    else db.set(`transfers/${myId}`, { uid, at: Date.now(), auto: true }).catch(() => {})
  }, [db, uid, myId, guests])

  // Se la regia ha cancellato la persona, si torna all'iscrizione.
  useEffect(() => {
    if (guests !== undefined && myId && !guests?.[myId]) {
      if (AS_GUEST) return
      try {
        localStorage.removeItem(MY_KEY)
      } catch {
        /* niente */
      }
      setMyId(null)
    }
  }, [guests, myId])

  const remember = (id: string) => {
    if (AS_GUEST) return setMyId(id)
    try {
      localStorage.setItem(MY_KEY, id)
    } catch {
      /* niente */
    }
    setMyId(id)
  }

  if (guests === undefined || !uid) return <Loading failed={authFailed} />

  const header = (
    <header className="hero-head">
      <div className="hero-kicker">{config.tagline}</div>
      <h1 className="hero-title">{config.eventName}</h1>
      <div className="hero-date">{config.when}</div>
    </header>
  )

  const billboard = (
    <section className="billboard">
      <Poster />
    </section>
  )

  if (me && me.rsvpAt && me.attending === 'no') return <NotComing id={myId!} me={me} header={header} billboard={billboard} />

  // Percorso dopo il ritiro: 1 risposte, 2 oggetto di scena, 3 biglietto pronto (compila o salta le domande).
  if (!me || !me.rsvpAt || !me.emoji || !me.questionsPrompted)
    return (
      <div className={me ? '' : 'home-rays'}>
        <div className={`hero-band ${me ? 'full' : ''}`}>
          <div className="hero-inner">
            {!me && header}
            {!me ? (
              <Join guests={guests || {}} uid={uid} onJoined={remember} />
            ) : !me.rsvpAt ? (
              <Rsvp id={myId!} me={me} first />
            ) : !me.emoji ? (
              <PickPhoto id={myId!} />
            ) : (
              <Ready
                id={myId!}
                me={me}
                onDone={(where) => {
                  setTab(where)
                }}
              />
            )}
          </div>
        </div>
        {!me && <div className="phone">{billboard}</div>}
      </div>
    )

  if (me && fullCountdown) return <FinaleCountdown left={countdown} />

  if (inGame && (activeGame === EMOJI_GAME || activeGame === MIMO_GAME || activeGame === CHI_GAME || activeGame === DISEGNO_GAME))
    return (
      <GameBackContext.Provider value={() => { setOutOfGame(true); setTab('scena') }}>
        {activeGame === DISEGNO_GAME ? <DisegnoGuest me={me} myId={myId!} guests={guests || {}} /> : activeGame === CHI_GAME ? <ChiGuest me={me} myId={myId!} guests={guests || {}} /> : activeGame === MIMO_GAME ? <MimoGuest me={me} myId={myId!} guests={guests || {}} /> : <EmojiGuest me={me} myId={myId!} guests={guests || {}} />}
      </GameBackContext.Provider>
    )


  if (mission?.startsWith('recap:'))
    return <GameRecap gid={mission.slice(6)} me={me} myId={myId!} guests={guests || {}} onBack={() => setMission(null)} />

  if (mission === 'sala')
    return (
      <div className="hero-band full mission-page">
        <div className="hero-inner">
          <SalaMission id={myId!} me={me} guests={guests || {}} onDone={() => setMission(null)} />
        </div>
      </div>
    )

  if (mission === 'foto')
    return (
      <div className="hero-band full mission-page">
        <div className="hero-inner">
          <PickPhoto id={myId!} me={me} onDone={() => setMission(null)} />
        </div>
      </div>
    )

  if (mission === 'nome')
    return (
      <div className="hero-band full mission-page">
        <div className="hero-inner">
          <TeamNameForm id={myId!} me={me} onDone={() => setMission(null)} />
        </div>
      </div>
    )

  if (mission === 'domande')
    return (
      <div className="hero-band full mission-page">
        <div className="hero-inner">
          <QuestionsForm id={myId!} me={me} onSaved={() => setMission(null)} onCancel={() => setMission(null)} />
        </div>
      </div>
    )

  return (
    <div className="phone with-nav">
      {tab === 'info' && <InfoPage billboard={billboard} />}
      {tab === 'biglietto' && <TicketPage id={myId!} me={me} guests={guests || {}} />}
      {tab === 'scena' && (
        <>
          <Stage me={me} myId={myId!} guests={guests || {}} tasks={<Tasks me={me} myId={myId!} onOpen={setMission} activeGame={activeGame} onGame={() => setOutOfGame(false)} />} />
        </>
      )}
      <BottomNav tab={tab} onTab={setTab} />
    </div>
  )
}

type Tab = 'info' | 'biglietto' | 'scena'

function BottomNav({ tab, onTab }: { tab: Tab; onTab: (t: Tab) => void }) {
  const started = !!useValue<boolean>('state/started')
  const side = (id: Tab, label: string, icon: React.ReactNode) => (
    <button className={`side ${tab === id ? 'on' : ''}`} aria-current={tab === id ? 'page' : undefined} onClick={() => onTab(id)}>
      {icon}
      <span>{label}</span>
    </button>
  )
  return (
    <nav className="bottom-nav" aria-label="Sezioni">
      {side(
        'biglietto',
        'Biglietto',
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
          <path d="M3 8a2 2 0 0 0 2-2h14a2 2 0 0 0 2 2v2a2 2 0 0 0 0 4v2a2 2 0 0 0-2 2H5a2 2 0 0 0-2-2v-2a2 2 0 0 0 0-4z" />
          <path d="M14 6v12" strokeDasharray="2 2" />
        </svg>,
      )}
      <button
        className={`center ${tab === 'scena' ? 'on' : ''} ${started ? 'live' : ''}`}
        aria-current={tab === 'scena' ? 'page' : undefined}
        onClick={() => onTab('scena')}
      >
        <span className="center-disc">
          <svg width="30" height="30" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M12 2l2.6 6.9H22l-6 4.6 2.3 7.2L12 16.3 5.7 20.7 8 13.5 2 8.9h7.4z" fill="currentColor" />
          </svg>
        </span>
        <span>Si va in scena</span>
      </button>
      {side(
        'info',
        'Info',
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
          <path d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21z" />
          <circle cx="12" cy="9.5" r="2.5" />
        </svg>,
      )}
    </nav>
  )
}

// Festa: sabato 19 dicembre 2026, 19:00-23:30 ora italiana (18:00-22:30 UTC).
function calendarLinks(location: string) {
  const title = 'Laura turns 29'
  const details = 'Il compleanno di Laura. Dress code: indossa quella cosa nell\'armadio che non hai mai occasione di mettere. https://pinklaura.github.io/birthday-games/'
  const start = '20261219T180000Z'
  const end = '20261219T223000Z'
  const google =
    'https://calendar.google.com/calendar/render?action=TEMPLATE' +
    `&text=${encodeURIComponent(title)}&dates=${start}/${end}` +
    `&details=${encodeURIComponent(details)}&location=${encodeURIComponent(location)}`
  const esc = (t: string) => t.replace(/[\\;,]/g, (m) => '\\' + m)
  const ics = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//birthday-games//IT', 'BEGIN:VEVENT',
    'UID:laura-turns-29@birthday-games', `DTSTAMP:${start}`, `DTSTART:${start}`, `DTEND:${end}`,
    `SUMMARY:${esc(title)}`, `DESCRIPTION:${esc(details)}`, `LOCATION:${esc(location)}`,
    'END:VEVENT', 'END:VCALENDAR',
  ].join('\r\n')
  return { google, ics: 'data:text/calendar;charset=utf-8,' + encodeURIComponent(ics) }
}

function InfoPage({ billboard }: { billboard: React.ReactNode }) {
  const c = useConfig()
  const maps = c.address ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(c.address)}` : null
  const cal = calendarLinks(c.place ? `${c.place}, ${c.address}` : c.address)
  return (
    <>
      <section className="page-section arrive">
        <h2>Come arrivare</h2>
        <dl className="arrive-list">
          <div>
            <dt>Quando</dt>
            <dd>
              {c.when}
              <br />
              <span className="muted">Il compleanno di Laura è il 20, ma si festeggia il&nbsp;19.</span>
              <br />
              <a href={cal.google} target="_blank" rel="noreferrer">Aggiungi a Google Calendar</a>
              {' · '}
              <a href={cal.ics} download="laura-turns-29.ics">Apple / Outlook</a>
            </dd>
          </div>
          <div>
            <dt>Indirizzo</dt>
            <dd>
              {maps ? (
                <a href={maps} target="_blank" rel="noreferrer">
                  {c.place ? `${c.place}, ` : ''}
                  {c.address}
                </a>
              ) : (
                'Da confermare'
              )}
            </dd>
          </div>
          <div>
            <dt>La stanza</dt>
            <dd className={c.directions ? '' : 'muted'}>{c.directions || 'Le indicazioni arrivano a breve.'}</dd>
          </div>
          {c.parking && (
            <div>
              <dt>Parcheggio</dt>
              <dd>{c.parking}</dd>
            </div>
          )}
        </dl>
      </section>
      {billboard}
    </>
  )
}

function Marquee({ lit, children }: { lit: boolean; children: React.ReactNode }) {
  const row = (n: number, k: string) => Array.from({ length: n }, (_, i) => <i key={k + i} style={{ ['--i' as string]: i }} />)
  return (
    <div className={`marquee ${lit ? 'lit' : ''}`}>
      <div className="bulbs top">{row(11, 't')}</div>
      <div className="bulbs left">{row(4, 'l')}</div>
      <div className="marquee-body">{children}</div>
      <div className="bulbs right">{row(4, 'r')}</div>
      <div className="bulbs bottom">{row(11, 'b')}</div>
    </div>
  )
}

function Stage({ me, myId, guests, tasks }: { me: Guest; myId: string; guests: Record<string, Guest>; tasks: React.ReactNode }) {
  const [flipped, setFlipped] = useState(false)
  const revealed = !!useValue<boolean>('state/teamsRevealed')
  const teams = useTeams()
  const myTeam = teams.find(([id]) => id === me.teamId)?.[1]
  const points = usePointsWithMissions()
  const started = !!useValue<boolean>('state/started')
  const finale = useFinale()
  const hidden = useBoardHidden() && !finale
  const t = totals(points)
  const ranked = [...teams].sort((a, b) => (t[b[0]] || 0) - (t[a[0]] || 0))
  if (!started)
    return (
      <>
        <section className="page-section stage-show">
          <Marquee lit={false}>
            <div className="marquee-title">Le luci sono ancora spente</div>
          </Marquee>
        </section>
        {tasks}
      </>
    )
  return (
    <>
      {finale && <FinaleConfetti />}
      <section className="page-section board poster-wrap" aria-label="Il cartellone">
        <div role="button" tabIndex={0} className={`flip ${flipped ? 'flipped' : ''}`} onClick={() => setFlipped(!flipped)} onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && setFlipped(!flipped)} aria-label={flipped ? 'Torna al cartellone' : 'Gira il cartellone: la tua squadra'}>
          <div className="flip-inner">
            <div className="flip-face front">
        <div className="poster">
          <div className="poster-frame">
            <Corner style={{ top: 4, left: 4 }} />
            <Corner style={{ top: 4, right: 4, transform: 'scaleX(-1)' }} />
            <Corner style={{ bottom: 4, left: 4, transform: 'scaleY(-1)' }} />
            <Corner style={{ bottom: 4, right: 4, transform: 'scale(-1,-1)' }} />
            <div className="poster-title-row">
              <Star size={16} />
              <h2 className="poster-title board-title">{finale ? 'Il gran finale' : 'Il cartellone'}</h2>
              <Star size={16} />
            </div>
            {finale && <Podium myTeam={me.teamId} reveal />}
            {hidden && <p className="board-hidden">I punti sono nascosti fino al gran finale.</p>}
            {!hidden && !finale && <ol className="poster-rank">
              {ranked.map(([id, team], i) => (
                <li key={id} className={id === me.teamId ? 'mine' : ''} style={{ ['--team' as string]: team.color }}>
                  <span className="pos">{i + 1}°</span>
                  <span className="name">
                    {team.name}
                    {id === me.teamId && <span className="you">La tua squadra</span>}
                  </span>
                  <span className="pts">
                    {fmtPts(t[id])}
                    <small>pt</small>
                  </span>
                </li>
              ))}
            </ol>}
            <div className="flip-hint">Tocca per vedere la tua squadra</div>
          </div>
        </div>
            </div>
            <div className="flip-face back">
        <div className="poster">
          <div className="poster-frame">
            <Corner style={{ top: 4, left: 4 }} />
            <Corner style={{ top: 4, right: 4, transform: 'scaleX(-1)' }} />
            <Corner style={{ bottom: 4, left: 4, transform: 'scaleY(-1)' }} />
            <Corner style={{ bottom: 4, right: 4, transform: 'scale(-1,-1)' }} />
            <div className="poster-kicker">La tua squadra</div>
            <div className="poster-title-row">
              <Star size={16} />
              <h2 className="poster-title board-title">{myTeam?.name || 'In arrivo'}</h2>
              <Star size={16} />
            </div>
            {me.teamId && revealed ? (
              <TeamMembers guests={guests} teamId={me.teamId} me={myId} size={52} />
            ) : (
              <p className="board-hidden">{me.teamId ? `Siete in ${teamMembers(guests, me.teamId).length}. I nomi si svelano presto.` : 'La squadra arriva a breve.'}</p>
            )}
            <div className="flip-hint">Tocca per tornare al cartellone</div>
          </div>
        </div>
            </div>
          </div>
        </div>
      </section>
      {tasks}
    </>
  )
}

// Se dopo qualche secondo non si è ancora connessi, mai lasciare la persona davanti a una rotella.
function Loading({ failed }: { failed?: boolean }) {
  const [slow, setSlow] = useState(false)
  useEffect(() => {
    const t = setTimeout(() => setSlow(true), 10000)
    return () => clearTimeout(t)
  }, [])
  if (!failed && !slow) {
    return (
      <div className="phone center">
        <div className="spinner" />
      </div>
    )
  }
  return <StuckHelp />
}

export function StuckHelp() {
  return (
    <div className="phone center">
      <div className="stuck-help">
        <h1>La pagina non si carica</h1>
        <p>Succede quando il link si apre dentro WhatsApp o Instagram, o con un browser vecchio.</p>
        <ol>
          <li>Tocca i tre puntini (⋯ o ⋮) in alto a destra</li>
          <li>Scegli «Apri in Safari» o «Apri in Chrome»</li>
        </ol>
        <p>Se non va ancora, chiudi le schede private e riprova.</p>
        <button className="primary" onClick={() => location.reload()}>Riprova</button>
      </div>
    </div>
  )
}

function norm(s: string) {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9 ]/g, ' ')
    .replace(/ +/g, ' ')
    .trim()
}

function Join({ guests, uid, onJoined }: { guests: Record<string, Guest>; uid: string; onJoined: (id: string) => void }) {
  const db = useDb()!
  const teams = useTeams()
  const [q, setQ] = useState('')
  const [results, setResults] = useState<[string, Guest][] | null>(null)
  const [picked, setPicked] = useState<string | null>(null)
  const [newName, setNewName] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const teamIds = teams.map(([id]) => id)

  // Nessun elenco da sfogliare: si scrive il proprio nome, si invia, e solo allora compaiono le corrispondenze.
  const search = (e: React.FormEvent) => {
    e.preventDefault()
    const words = norm(q).split(' ').filter(Boolean)
    if (!words.length) return
    // lista non arrivata (connessione o browser dentro un'app): mai dire "non sei in lista", mai creare doppioni
    if (!Object.keys(guests).length) {
      setResults(null)
      setError('Non riesco a leggere la lista degli invitati. Apri il link in Safari o Chrome e riprova.')
      return
    }
    setError('')
    const match = (name: string) => {
      const nameWords = norm(name).split(' ')
      return words.every((w) => nameWords.some((n) => n.startsWith(w)))
    }
    setResults(Object.entries(guests).filter(([, g]) => match(g.name)).slice(0, 5))
  }

  const [moving, setMoving] = useState<string | null>(null)
  const [requested, setRequested] = useState(false)

  // Cambio telefono: quando la regia sposta il biglietto su questo telefono, si entra.
  useEffect(() => {
    if (moving && requested && guests[moving]?.uid === uid) onJoined(moving)
  }, [moving, requested, guests, uid, onJoined])

  const requestMove = async (id: string) => {
    setBusy(true)
    setError('')
    try {
      await db.set(`transfers/${id}`, { uid, at: Date.now() })
      setRequested(true)
    } catch {
      setError('Non sono riuscita a mandare la richiesta. Riprova o chiedi alla regia.')
    }
    setBusy(false)
  }

  const claim = async (id: string) => {
    if (guests[id]?.uid && guests[id].uid !== uid) {
      setMoving(id)
      return
    }
    setBusy(true)
    setError('')
    try {
      const g = guests[id]
      await db.update(`guests/${id}`, {
        uid,
        joinedAt: Date.now(),
        ...(g.teamId ? {} : { teamId: smallestTeam(guests, teamIds, worldsOf(g)[0]) }),
      })
      onJoined(id)
    } catch {
      setError('Questo biglietto è già stato ritirato. Chiedi alla regia.')
    }
    setBusy(false)
  }

  const createNew = async (name = newName) => {
    if (!name?.trim()) return
    setBusy(true)
    const id = await db.push('guests', {
      name: name.trim(),
      uid,
      joinedAt: Date.now(),
      fromList: false,
      teamId: smallestTeam(guests, teamIds),
    })
    onJoined(id)
    setBusy(false)
  }

  if (moving)
    return (
      <section className="card box-office">
        <div className="eyebrow">Cambio telefono</div>
        <h2>{guests[moving].name}, il tuo biglietto è su un altro telefono</h2>
        {requested ? (
          <>
            <p className="muted">Richiesta inviata. Appena la regia la conferma, il biglietto si apre qui da solo.</p>
            <div className="spinner" />
          </>
        ) : (
          <>
            <p className="muted">Hai cambiato telefono o browser? Chiedi alla regia di spostare qui il biglietto, con le tue risposte e la tua squadra.</p>
            <div className="choice-row">
              <button className="btn primary" disabled={busy} onClick={() => requestMove(moving)}>
                Sì, sposta qui il biglietto
              </button>
              <button className="btn primary" disabled={busy} onClick={() => setMoving(null)}>
                No, non sono io
              </button>
            </div>
          </>
        )}
        {error && <p className="error">{error}</p>}
      </section>
    )

  if (newName !== null)
    return (
      <section className="card box-office">
        <h2>Come ti chiami?</h2>
        <input className="input" autoFocus value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="Nome e cognome" maxLength={40} />
        <button className="btn primary" disabled={busy || !newName.trim()} onClick={() => createNew()}>
          Ritira il biglietto
        </button>
        <button className="btn link" onClick={() => setNewName(null)}>
          Torna indietro
        </button>
      </section>
    )

  if (picked)
    return (
      <section className="card box-office">
        <h2>Sei proprio {guests[picked].name}?</h2>
        <button className="btn primary" disabled={busy} onClick={() => claim(picked)}>
          Sì, sono io
        </button>
        <button className="btn link" onClick={() => setPicked(null)}>
          No, torna indietro
        </button>
        {error && <p className="error">{error}</p>}
      </section>
    )

  return (
    <section className="card box-office">
      <div className="eyebrow">Botteghino</div>
      <h2>Ritira il tuo biglietto</h2>
      <p className="muted">Scrivi nome e cognome e premi Cerca.</p>
      <form className="search-row" onSubmit={search}>
        <input
          className="input"
          value={q}
          onChange={(e) => {
            setQ(e.target.value)
            setResults(null)
          }}
          placeholder="Nome e cognome"
          autoComplete="name"
          enterKeyHint="search"
        />
        <button className="btn primary" type="submit" disabled={!q.trim()}>
          Cerca
        </button>
      </form>
      {!results && error && <p className="error">{error}</p>}
      {results && results.length > 0 && (
        <>
          <p className="muted">{results.length === 1 ? 'Sei tu? Tocca il tuo nome.' : 'Quale di questi sei tu? Tocca il tuo nome.'}</p>
          <ul className="name-list">
            {results.map(([id, g]) => (
              <li key={id}>
                <button className="name-btn" disabled={busy} onClick={() => claim(id)}>
                  {g.name}
                </button>
              </li>
            ))}
          </ul>
          {error && <p className="error">{error}</p>}
          <button className="btn link" disabled={busy} onClick={() => createNew(q)}>
            Nessuno di questi: ritira il biglietto come “{q.trim()}”
          </button>
        </>
      )}
      {results && results.length === 0 && (
        <>
          <p className="muted">Non ti troviamo in lista, ma nessun problema: c'è posto anche per te.</p>
          <button className="btn primary" disabled={busy} onClick={() => createNew(q)}>
            Ritira il biglietto come “{q.trim()}”
          </button>
        </>
      )}
    </section>
  )
}

function PickPhoto({ id, me, onDone }: { id: string; me?: Guest; onDone?: () => void }) {
  const db = useDb()!
  const [data, setData] = useState<string | null>(null)
  const [prop, setProp] = useState(PROPS[0].e)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const onFile = async (f?: File) => {
    if (!f) return
    setError('')
    try {
      setData(await shrinkPhoto(f))
    } catch {
      setError('Non riesco a leggere questa foto, prova con un’altra.')
    }
  }
  const confirm = async () => {
    if (!data) return
    setBusy(true)
    setError('')
    try {
      await db.set(`photos/${id}`, { data, prop })
      await db.update(`guests/${id}`, { emoji: me?.emoji || randomEmoji(), hasPhoto: true })
      setBusy(false)
      onDone?.()
    } catch {
      setBusy(false)
      setError('Non riesco a salvare: la regia sta riassegnando il biglietto a questo telefono. Riprova tra qualche secondo.')
    }
  }
  const skip = () => db.update(`guests/${id}`, { emoji: randomEmoji() }).catch(() => {})

  return (
    <section className={onDone ? 'form-page photo-step' : 'card box-office photo-step'}>
      {onDone && (
        <button className="back-btn" onClick={onDone}>
          <span aria-hidden="true">‹</span> Indietro
        </button>
      )}
      <div className="eyebrow">{onDone ? 'Missione' : 'Passo 2 di 3'}</div>
      <h2>La tua foto di scena</h2>
      <p className="muted">Comparirà sul proiettore durante la festa, con un accessorio da circo.</p>
      {data ? (
        <>
          <div className="photo-preview">
            <PhotoView data={data} prop={prop} size={180} />
          </div>
          <div className="prop-row" role="radiogroup" aria-label="Accessorio">
            {PROPS.map((p) => (
              <button key={p.e} role="radio" aria-checked={prop === p.e} aria-label={p.label} className={`prop-btn ${prop === p.e ? 'on' : ''}`} onClick={() => setProp(p.e)}>
                {p.e}
              </button>
            ))}
          </div>
          <button className="btn primary" disabled={busy} onClick={confirm}>
            Usa questa foto
          </button>
          <label className="btn link file-btn">
            Riprova
            <input type="file" accept="image/*" capture="user" onChange={(e) => {
              onFile(e.target.files?.[0])
              e.target.value = ''
            }} />
          </label>
        </>
      ) : (
        <>
          <label className="btn primary file-btn">
            Scatta la foto
            <input type="file" accept="image/*" capture="user" onChange={(e) => {
              onFile(e.target.files?.[0])
              e.target.value = ''
            }} />
          </label>
          {error && <p className="error">{error}</p>}
          {!onDone && (
            <button className="btn link" onClick={skip}>
              Salta
            </button>
          )}
        </>
      )}
    </section>
  )
}

function TicketPage({ id, me, guests }: { id: string; me: Guest; guests: Record<string, Guest> }) {
  const teams = useTeams()
  const revealed = !!useValue<boolean>('state/teamsRevealed')
  const locked = !!useValue<boolean>('state/rsvpLocked')
  const [editing, setEditing] = useState(false)
  const team = teams.find(([tid]) => tid === me.teamId)?.[1]
  const mates = Object.entries(guests).filter(([gid, g]) => g.teamId === me.teamId && gid !== id && g.uid && g.attending !== 'no')
  const groups = worldsOf(me)

  if (editing && !locked) return <Rsvp id={id} me={me} onDone={() => setEditing(false)} />

  return (
    <section className="ticket-page">
      <article className="ticket2" style={{ ['--team' as string]: team?.color || '#ff1f8e' }}>
        <div className="t2-top">
          <div className="t2-label">Biglietto nominativo</div>
          <div className="t2-name">{me.name}</div>
          {groups.length > 0 && <div className="t2-group">{groups.join(' · ')}</div>}
          <div className="t2-emoji" aria-hidden="true">
            <Avatar id={id} guest={me} size={64} />
          </div>
        </div>
        <div className="t2-perf" aria-hidden="true" />
        <dl className="t2-rows">
          <div>
            <dt>Squadra</dt>
            <dd>
              <span className="t2-dot" />
              {team?.name || 'In arrivo'}
            </dd>
          </div>
          <div>
            <dt>Presenza</dt>
            <dd>{ATTENDING_LABEL[me.attending || 'si']}</dd>
          </div>
          <div>
            <dt>Posto per dormire</dt>
            <dd>{me.needsBed ? 'Sì' : 'No'}</dd>
          </div>
          {me.notes && (
            <div className="wide">
              <dt>Note</dt>
              <dd>{me.notes}</dd>
            </div>
          )}
        </dl>
      </article>
      {!locked && (
        <button className="btn link" onClick={() => setEditing(true)}>
          Modifica le risposte
        </button>
      )}
      {team && (
        <p className="muted center-text">
          {revealed
            ? mates.length
              ? `In squadra con te: ${mates.map(([, g]) => g.name).join(', ')}.`
              : 'Per ora sei l’unica persona della tua squadra.'
            : mates.length
              ? mates.length === 1
                ? 'Nella tua squadra c’è già un’altra persona. Scoprirai chi è alla festa.'
                : `Nella tua squadra ci sono già altre ${mates.length} persone. Scoprirai chi sono alla festa.`
              : 'Sei la prima persona della tua squadra. Scoprirai chi si aggiunge alla festa.'}
        </p>
      )}
    </section>
  )
}

function Ready({ id, me, onDone }: { id: string; me: Guest; onDone: (t: Tab) => void }) {
  const db = useDb()!
  const [filling, setFilling] = useState(false)
  const finish = async (where: Tab) => {
    await db.update(`guests/${id}`, { questionsPrompted: true })
    onDone(where)
  }
  if (filling) return <QuestionsForm id={id} me={me} onSaved={() => finish('biglietto')} onCancel={() => setFilling(false)} />
  return (
    <section className="card box-office">
      <div className="eyebrow">Passo 3 di 3</div>
      <h2>Il tuo biglietto è pronto</h2>
      <p className="muted">Lo trovi sempre qui nell'app. Prima di finire: rispondi a {QUESTIONS.length} domande veloci, servono per un gioco alla festa.</p>
      <button className="btn primary" onClick={() => setFilling(true)}>
        Compila ora
      </button>
      <button className="btn link" onClick={() => finish('scena')}>
        Salta, lo faccio dopo
      </button>
    </section>
  )
}

function Rsvp({ id, me, first, onDone }: { id: string; me: Guest; first?: boolean; onDone?: () => void }) {
  const db = useDb()!
  const [attending, setAttending] = useState(me.attending)
  const [bed, setBed] = useState(me.needsBed)
  const [notes, setNotes] = useState(me.notes || '')
  const [busy, setBusy] = useState(false)
  const ok = !!attending && (attending === 'no' || (bed !== undefined && bed !== null))
  const save = async () => {
    setBusy(true)
    await db.update(`guests/${id}`, { attending, needsBed: attending === 'no' ? false : bed, notes: notes.trim().slice(0, 500), rsvpAt: Date.now() })
    setBusy(false)
    onDone?.()
  }
  const choice = <T,>(value: T | undefined, set: (v: T) => void, options: [T, string][]) => (
    <div className="choice" style={{ gridTemplateColumns: `repeat(${options.length}, 1fr)` }}>
      {options.map(([v, label]) => (
        <button key={String(v)} type="button" className={`choice-btn ${value === v ? 'on' : ''}`} onClick={() => set(v)}>
          {label}
        </button>
      ))}
    </div>
  )
  return (
    <section className="card box-office">
      {first && <div className="eyebrow">Passo 1 di 3</div>}
      <h2>{first ? `Ciao ${me.name.split(' ')[0]}!` : 'Modifica le tue risposte'}</h2>
      <label className="label">Ci sarai?</label>
      {choice(attending, setAttending, [
        ['si', 'Sì'],
        ['forse', 'Forse'],
        ['no', 'No'],
      ])}
      {attending !== 'no' && (
        <>
          <label className="label">Ti serve un posto per dormire?</label>
          {choice(bed, setBed, [
            [true, 'Sì'],
            [false, 'No'],
          ])}
        </>
      )}
      <label className="label">Note per Laura (facoltativo)</label>
      <textarea className="input area short" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Allergie, a che ora arrivi, con chi vieni…" maxLength={500} />
      <button className="btn primary" disabled={!ok || busy} onClick={save}>
        {first ? 'Invia e continua' : 'Salva'}
      </button>
      {!first && (
        <button className="btn link" onClick={onDone}>
          Annulla
        </button>
      )}
    </section>
  )
}

// Chi è chi in sala: 3 risposte (ricordo, outfit, origine) di 3 persone diverse; per ognuna si sceglie l'autore.
// L'aneddoto resta per il gioco "Chi l'ha detto?". 1 punto alla squadra per ogni risposta giusta (lo dà la regia).
export const SALA_COUNT = 3
export const SALA_KEYS = ['ricordo', 'outfit', 'origine']
// Va bene come autore per me? Mai chi è nelle mie regole "separati"; di preferenza un mondo diverso dal mio.
function salaOk(myId: string, gid: string, avoid: Record<string, Record<string, boolean>> | null) {
  return gid !== myId && !avoid?.[myId]?.[gid] && !avoid?.[gid]?.[myId]
}
function otherWorld(me: Guest | undefined, g: Guest) {
  const mine = me ? worldsOf(me) : []
  return !mine.length || !worldsOf(g).some((w) => mine.includes(w))
}
// Candidati in ordine: prima mondi diversi dal mio, poi altre squadre (se di altri mondi non ce n'è abbastanza, si completa col mio).
function salaPool(myId: string, guests: Record<string, Guest>, avoid: Record<string, Record<string, boolean>> | null) {
  const me = guests[myId]
  const pool = Object.entries(guests).filter(([gid, g]) => salaOk(myId, gid, avoid) && g.uid && g.attending !== 'no' && SALA_KEYS.some((k) => g.answers?.[k]?.trim()))
  const rank = (g: Guest) => (otherWorld(me, g) ? 0 : 2) + (g.teamId === me?.teamId ? 1 : 0)
  return pool.sort(() => Math.random() - 0.5).sort((a, b) => rank(a[1]) - rank(b[1]))
}

function SalaMission({ id, me, guests, onDone }: { id: string; me: Guest; guests: Record<string, Guest>; onDone: () => void }) {
  const db = useDb()!
  const items = me.sala?.items || []
  const picks = me.sala?.picks || {}
  const [draft, setDraft] = useState<Record<number, string>>({})
  const avoid = useValue<Record<string, Record<string, boolean>>>('state/salaAvoid')
  // le 3 risposte si scelgono la prima volta che si apre (e si completano se prima erano meno di 3).
  // Una risposta non ancora indovinata che ora va contro le regole (separati, stesso mondo) viene sostituita.
  useEffect(() => {
    if (avoid === undefined) return
    // Regole: 3 domande diverse (una per tipo), 3 persone diverse, mai chi è nei "separati", di preferenza altri mondi.
    // Le risposte già indovinate non si toccano; le altre si sostituiscono se non rispettano le regole.
    const me = guests[id]
    const pool = salaPool(id, guests, avoid)
    const next: { author: string; key: string }[] = []
    const usedKey = (k: string, skip: number) => next.some((x, j) => j !== skip && x.key === k)
    const usedAuthor = (a: string, skip: number) => next.some((x, j) => j !== skip && x.author === a)
    // un candidato per la posizione i: una domanda non ancora usata, una persona non ancora usata
    const find = (i: number, needOtherWorld: boolean) => {
      for (const [gid, g] of pool) {
        if (usedAuthor(gid, i) || (needOtherWorld && !otherWorld(me, g))) continue
        const keys = SALA_KEYS.filter((k) => g.answers?.[k]?.trim() && !usedKey(k, i))
        if (keys.length) return { author: gid, key: keys[Math.floor(Math.random() * keys.length)] }
      }
      return null
    }
    let changed = false
    items.forEach((it, i) => {
      next.push(it)
      if (picks[i]) return
      const okRule = salaOk(id, it.author, avoid) && !!guests[it.author]
      const dup = usedKey(it.key, i) || usedAuthor(it.author, i)
      const sameWorld = okRule && !otherWorld(me, guests[it.author])
      if (okRule && !dup && !sameWorld) return
      // da cambiare: se era solo dello stesso mondo, si cambia solo con uno di un altro mondo
      const swap = find(i, okRule && !dup) || (okRule && !dup ? null : find(i, false))
      if (swap) {
        next[i] = swap
        changed = true
      }
    })
    while (next.length < SALA_COUNT) {
      next.push({ author: '', key: '' })
      const c = find(next.length - 1, false)
      if (!c) {
        next.pop()
        break
      }
      next[next.length - 1] = c
      changed = true
    }
    if (changed) db.set(`guests/${id}/sala/items`, next)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items.length, avoid, Object.keys(guests).length])
  const people = Object.entries(guests)
    .filter(([gid, g]) => gid !== id && g.attending !== 'no')
    .sort((a, b) => a[1].name.localeCompare(b[1].name))
  const qLabel = (k: string) => QUESTIONS.find(([key]) => key === k)?.[1] || ''
  return (
    <section className="form-page">
      <button className="back-btn" onClick={onDone}>
        <span aria-hidden="true">‹</span> Indietro
      </button>
      <div className="eyebrow">Missione</div>
      <h2>Chi è chi in sala</h2>
      <p className="muted">Chi ha scritto queste risposte? Gira per la sala, fai domande, poi scegli il nome. Ogni risposta giusta vale 1 punto per la tua squadra.</p>
      {items.length === 0 && <p className="muted">Ancora poche risposte in giro: riprova tra poco.</p>}
      {items.map((it, i) => {
        if (!picks[i] && !salaOk(id, it.author, avoid ?? null)) return null
        const a = guests[it.author]
        const pick = picks[i]
        return (
          <div key={i} className="sala-item">
            <div className="label">{qLabel(it.key)}</div>
            <p className="sala-answer">“{a?.answers?.[it.key] || '…'}”</p>
            {pick ? (
              <p className={pick === it.author ? 'sala-ok' : 'sala-ko'}>
                {pick === it.author ? `✓ Giusto: ${guests[pick]?.name}` : `✗ Sbagliato: non è ${guests[pick]?.name || '—'}`}
              </p>
            ) : (
              <div className="search-row">
                <select className="input" value={draft[i] || ''} onChange={(e) => setDraft({ ...draft, [i]: e.target.value })}>
                  <option value="">Scegli dall'elenco</option>
                  {people.map(([gid, g]) => (
                    <option key={gid} value={gid}>
                      {g.name}
                    </option>
                  ))}
                </select>
                <button className="btn primary" disabled={!draft[i]} onClick={() => db.set(`guests/${id}/sala/picks/${i}`, draft[i])}>
                  Conferma
                </button>
              </div>
            )}
          </div>
        )
      })}
    </section>
  )
}

function TeamNameForm({ id, me, onDone }: { id: string; me: Guest; onDone: () => void }) {
  const db = useDb()!
  const teams = useTeams()
  const team = teams.find(([tid]) => tid === me.teamId)?.[1]
  const [name, setName] = useState(me.teamName || (team && me.teamId && team.name !== DEFAULT_TEAMS[me.teamId]?.name ? team.name : ''))
  const [busy, setBusy] = useState(false)
  const save = async () => {
    const n = name.trim().slice(0, 30)
    if (!n || !me.teamId) return
    setBusy(true)
    await db.set(`guests/${id}/teamName`, n)
    // la regia lo copia sulla squadra; se le regole lo permettono, cambia subito
    try {
      await db.set(`teams/${me.teamId}/name`, n)
    } catch {
      /* ci pensa la regia */
    }
    setBusy(false)
    onDone()
  }
  return (
    <section className="form-page">
      <button className="back-btn" onClick={onDone}>
        <span aria-hidden="true">‹</span> Indietro
      </button>
      <div className="eyebrow">Missione del capitano</div>
      <h2>Dai un nome alla squadra</h2>
      <p className="muted">Decidetelo insieme: scrivilo tu e salva. Comparirà sul cartellone e sul proiettore.</p>
      <input className="input" autoFocus value={name} maxLength={30} placeholder="Il nome della squadra" onChange={(e) => setName(e.target.value)} />
      <button className="btn primary" disabled={busy || !name.trim()} onClick={save}>
        Salva il nome
      </button>
    </section>
  )
}

function QuestionsForm({ id, me, onSaved, onCancel }: { id: string; me: Guest; onSaved: () => void; onCancel: () => void }) {
  const db = useDb()!
  const [draft, setDraft] = useState<Record<string, string>>(me.answers || {})
  const store = (d: Record<string, string>) =>
    db.set(`guests/${id}/answers`, Object.fromEntries(QUESTIONS.map(([k]) => [k, (d[k] || '').trim().slice(0, 300)])))
  // Salvataggio automatico mentre si scrive: tornando indietro le risposte parziali restano.
  useEffect(() => {
    const t = setTimeout(() => store(draft).catch(() => {}), 600)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft])
  const [err, setErr] = useState('')
  const save = async () => {
    try {
      await store(draft)
      onSaved()
    } catch {
      setErr('Non riesco a salvare: la regia sta riassegnando il biglietto a questo telefono. Riprova tra qualche secondo.')
    }
  }
  const leave = async () => {
    try {
      await store(draft)
    } catch {
      /* resta nella bozza: si riprova al prossimo salvataggio */
    }
    onCancel()
  }
  return (
    <section className="form-page">
      <button className="back-btn" onClick={leave}>
        <span aria-hidden="true">‹</span> Indietro
      </button>
      <div className="eyebrow">Domande</div>
      <h2>Raccontaci qualcosa</h2>
      {QUESTIONS.map(([k, q, hint]) => (
        <div key={k} className="q-field">
          <label className="label" htmlFor={`q-${k}`}>
            {q}
          </label>
          <textarea id={`q-${k}`} className="input area short" value={draft[k] || ''} placeholder={hint} maxLength={300} onChange={(e) => setDraft({ ...draft, [k]: e.target.value })} />
        </div>
      ))}
      <button className="btn primary" onClick={save}>
        Salva le risposte
      </button>
      {err && <p className="error">{err}</p>}
      <button className="btn link" onClick={leave}>
        Più tardi
      </button>
      <p className="muted small-note">Le risposte si salvano mentre scrivi.</p>
    </section>
  )
}

function Tasks({ me, myId, onOpen, activeGame, onGame }: { me: Guest; myId: string; onOpen: (m: string) => void; activeGame?: string | null; onGame: () => void }) {
  const locked = !!useValue<boolean>('state/rsvpLocked')
  const points = useValue<Record<string, PointEntry>>('points')
  const emoji = useEmojiGame()
  const mimo = useMimoGame()
  const chi = useChiGame()
  const disegno = useDisegnoGame()
  // giochi finiti: in fondo, con i punti della propria squadra
  const phases: Record<string, string | undefined> = { [EMOJI_GAME]: emoji?.phase, [MIMO_GAME]: mimo?.phase, [CHI_GAME]: chi?.phase, [DISEGNO_GAME]: disegno?.phase }
  const finished = [EMOJI_GAME, MIMO_GAME, CHI_GAME, DISEGNO_GAME].filter((gid) => gid !== activeGame && phases[gid] === 'done')
  const hideBoard = useBoardHidden()
  const teamPts = (gid: string) =>
    Object.values(points || {})
      .filter((p) => p.teamId === me.teamId && isGameReason(p.reason, gid))
      .reduce((n, p) => n + (p.pts || 0), 0)
  const started = !!useValue<boolean>('state/started')
  const captains = useValue<Record<string, string>>('captains') || {}
  const teams = useTeams()
  const captainId = me.teamId ? captains[me.teamId] : undefined
  const isCaptain = captainId === myId
  const myTeam = teams.find(([id]) => id === me.teamId)?.[1]
  const named = !!myTeam && !!me.teamId && myTeam.name !== DEFAULT_TEAMS[me.teamId]?.name
  const answered = QUESTIONS.filter(([k]) => me.answers?.[k]?.trim()).length
  const total = QUESTIONS.length

  const status =
    answered === total ? (
      <span className="task-status done">✓ Fatto</span>
    ) : answered > 0 ? (
      <span className="task-status partial">{answered} di {total}</span>
    ) : (
      <span className="task-status todo">Da fare</span>
    )

  // da fare in cima, fatte sotto (Laura)
  const missions: { done: boolean; node: React.ReactNode }[] = []
  if (started && captainId)
    missions.push({
      done: named,
      node: (
        <li key="nome">
          <button className="task-row" disabled={!isCaptain} onClick={() => onOpen('nome')}>
            <span className="task-icon" aria-hidden="true">🎪</span>
            <span className="task-name">{named ? `Il nome: ${myTeam?.name}` : 'Dai un nome alla squadra'}</span>
            {named && !hideBoard && <span className="task-pts">+1 pt</span>}
            {named ? <span className="task-status done">✓ Fatto</span> : isCaptain ? <span className="task-status todo">Da fare</span> : <span className="task-status partial">Lo sceglie il capitano</span>}
            {isCaptain && <span className="task-chev" aria-hidden="true">›</span>}
          </button>
        </li>
      ),
    })
  if (started) {
    const picked = Object.keys(me.sala?.picks || {}).length
    const salaDone = picked >= SALA_COUNT
    const salaItems = me.sala?.items || []
    const salaPts = Object.entries(me.sala?.picks || {}).filter(([i, p]) => p === salaItems[Number(i)]?.author).length
    missions.push({
      done: salaDone,
      node: (
        <li key="sala">
          <button className="task-row" onClick={() => onOpen('sala')}>
            <span className="task-icon" aria-hidden="true">🔍</span>
            <span className="task-name">Chi è chi in sala</span>
            {picked > 0 && !hideBoard && <span className="task-pts">+{salaPts} pt</span>}
            {salaDone ? <span className="task-status done">✓ Fatto</span> : picked > 0 ? <span className="task-status partial">{picked} di {SALA_COUNT}</span> : <span className="task-status todo">Da fare</span>}
            <span className="task-chev" aria-hidden="true">›</span>
          </button>
        </li>
      ),
    })
  }
  missions.push({
    done: !!me.hasPhoto,
    node: (
      <li key="foto">
        <button className="task-row" onClick={() => onOpen('foto')}>
          <span className="task-icon" aria-hidden="true">📸</span>
          <span className="task-name">Imposta una foto</span>
          {me.hasPhoto ? <span className="task-status done">✓ Fatto</span> : <span className="task-status todo">Da fare</span>}
          <span className="task-chev" aria-hidden="true">›</span>
        </button>
      </li>
    ),
  })
  missions.push({
    done: answered === total,
    node: (
      <li key="domande">
        <button className="task-row" disabled={locked} onClick={() => onOpen('domande')}>
          <span className="task-icon" aria-hidden="true">✍️</span>
          <span className="task-name">Rispondi a {total} domande</span>
          {status}
          <span className="task-chev" aria-hidden="true">›</span>
        </button>
      </li>
    ),
  })

  return (
    <section className="page-section tasks">
      <ul className="task-list">
        {activeGame && (
          <li>
            <button className="task-row active" onClick={onGame}>
              <span className="bulbs top" aria-hidden="true">
                {Array.from({ length: 14 }, (_, i) => (
                  <i key={i} style={{ ['--i' as string]: i }} />
                ))}
              </span>
              <span className="bulbs bottom" aria-hidden="true">
                {Array.from({ length: 14 }, (_, i) => (
                  <i key={i} style={{ ['--i' as string]: i + 3 }} />
                ))}
              </span>
              <span className="task-icon" aria-hidden="true">{GAME_ICONS[activeGame] || '🎬'}</span>
              <span className="task-name">{GAME_NAMES[activeGame] || 'Gioco'}</span>
              <span className="task-status live">In corso</span>
              <span className="task-chev" aria-hidden="true">›</span>
            </button>
          </li>
        )}
        {missions.filter((m) => !m.done).map((m) => m.node)}
        {missions.filter((m) => m.done).map((m) => m.node)}
        {started && finished.map((gid) => (
          <li key={gid}>
            <button className="task-row done-game" onClick={() => onOpen('recap:' + gid)}>
              <span className="task-icon" aria-hidden="true">{GAME_ICONS[gid] || '🎬'}</span>
              <span className="task-name">{GAME_NAMES[gid]}</span>
              <span className="task-status done">{hideBoard ? '✓ Fatto' : `✓ +${fmtPts(teamPts(gid))} pt`}</span>
              <span className="task-chev" aria-hidden="true">›</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}

function NotComing({ id, me, header, billboard }: { id: string; me: Guest; header: React.ReactNode; billboard: React.ReactNode }) {
  const [editing, setEditing] = useState(false)
  return (
    <>
      <div className={`hero-band ${editing ? 'full' : ''}`}>
        <div className="hero-inner">
          {editing ? (
            <Rsvp id={id} me={me} onDone={() => setEditing(false)} />
          ) : (
            <>
              {header}
              <section className="card box-office">
                <h2>Ci mancherai, {me.name.split(' ')[0]}!</h2>
                <p className="muted">Grazie per avercelo detto. Se cambi idea, la porta è aperta.</p>
                <button className="btn primary" onClick={() => setEditing(true)}>
                  Ho cambiato idea
                </button>
              </section>
            </>
          )}
        </div>
      </div>
      {!editing && <div className="phone">{billboard}</div>}
    </>
  )
}
