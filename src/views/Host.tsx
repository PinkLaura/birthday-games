import { useEffect, useRef, useState } from 'react'
import { useSlideshow, useSlides, useNow, slideIndex, wrap, SLIDE_SECONDS } from './Slideshow'
import {
  DEFAULT_CONFIG,
  DEFAULT_TEAMS,
  proposeTeams,
  totals,
  TEAM_NAME_POINTS,
  useScreenTimer,
  useConfig,
  useDb,
  useTeams,
  useValue,
  ATTENDING_LABEL,
  WORLDS,
  worldsOf,
  type Guest,
  type PointEntry,
  type Team,
  useGuests,
  fmtPts,
  QUESTIONS,
  useBoardHidden,
  useFinale,
  FINALE_SECONDS,
} from '../model'
import { EMBED } from '../db'
import { EMOJI_GAME, EmojiHost, GAME_NAMES, isGameReason } from '../games/emoji'
import TeamMembers, { teamMembers } from './TeamMembers'
import { MIMO_GAME, MimoHost } from '../games/mimo'
import { CHI_GAME, ChiHost } from '../games/chi'
import { DISEGNO_GAME, DisegnoHost } from '../games/disegno'
import { EMPTY_RULES, useContent, type Content } from '../content'
import { SCREEN_SIZE_DEFAULT, SCREEN_TOP_DEFAULT } from './FitScreen'

type Tab = 'giochi' | 'punti' | 'squadre' | 'impostazioni'

let importStarted = false
const slug = (n: string) => n.trim().toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g, '-')

export default function HostView() {
  const db = useDb()
  const [uid, setUid] = useState<string | null>(null)
  useEffect(() => {
    db?.uid().then(setUid)
  }, [db])
  const isHost = useValue<string>(uid ? `hosts/${uid}` : 'hosts/_')
  const teamsRaw = useValue<Record<string, Team>>('teams')
  const [tab, setTab] = useState<Tab>('punti')
  const guestsAll = useGuests()

  // Durante il controllo del codice la regia non si apre: niente lampo se il codice è sbagliato.
  const [checking, setChecking] = useState(false)
  const authorized = db?.mode === 'locale' || (!!isHost && !checking)

  // Al primo accesso della regia importa la lista invitati UNA volta sola (transazione sul flag),
  // e a ogni apertura toglie i doppioni della lista (stesso nome, mai ritirati).
  const content = useContent()
  useEffect(() => {
    // senza i contenuti privati (lista invitati) non si tocca niente
    if (!db || db.mode !== 'firebase' || !isHost || guestsAll === undefined || !content?.guests || importStarted) return
    importStarted = true
    const C = content.guests
    const GUEST_LIST = C.list || []
    const GUEST_RENAMES = C.renames || {}
    const GUEST_WORLDS = C.worlds || {}
    const GUEST_RESTORE = C.restore || []
    const PRESET_NO = C.presetNo || []
    const PRESET_FORSE = C.presetForse || []
    const PRESET_FORSE_2 = C.presetForse2 || []
    const PRESET_SI = C.presetSi || []
    ;(async () => {
      const all = guestsAll || {}
      const key = (n: string) => n.trim().toLowerCase().replace(/\s+/g, ' ')
      // via i resti senza nome (modifiche arrivate su ospiti già cancellati)
      const raw = (await new Promise<Record<string, Partial<Guest>> | null>((res) => {
        const off = db.subscribe('guests', (v) => {
          res(v as Record<string, Partial<Guest>> | null)
          setTimeout(() => off())
        })
      })) || {}
      for (const [gid, g] of Object.entries(raw)) if (!g || typeof g.name !== 'string' || !g.name.trim()) await db.remove(`guests/${gid}`)
      // mondi dal vecchio formato oggetto a testo (l'oggetto bloccava il ritiro del biglietto)
      for (const [gid, g] of Object.entries(all)) if (g.worlds && typeof g.worlds === 'object') await db.set(`guests/${gid}/worlds`, worldsOf(g)[0] || null)
      // pulizia doppioni
      const groups: Record<string, [string, Guest][]> = {}
      for (const e of Object.entries(all)) if (e[1].fromList) (groups[key(e[1].name)] ||= []).push(e)
      const score = (g: Guest) => (g.uid ? 8 : 0) + (g.rsvpAt ? 4 : 0) + (g.teamId ? 2 : 0) + (worldsOf(g).length ? 1 : 0)
      for (const list of Object.values(groups)) {
        if (list.length < 2) continue
        list.sort((x, y) => score(y[1]) - score(x[1]))
        for (const [gid, g] of list.slice(1)) if (!g.uid) await db.remove(`guests/${gid}`)
      }
      // correzioni di nomi
      for (const [gid, g] of Object.entries(all)) {
        const to = GUEST_RENAMES[g.name.trim()]
        if (to && g.fromList) await db.set(`guests/${gid}/name`, to)
      }
      // mondo dei nuovi invitati, se non è ancora stato scelto
      for (const [gid, g] of Object.entries(all)) {
        const w = GUEST_WORLDS[g.name.trim()]
        if (w && !worldsOf(g).length) await db.set(`guests/${gid}/worlds`, w)
      }
      // chi ha già detto di no (una volta sola, solo se non ha risposto dall'app)
      if (await db.claimOnce('state/presetNoApplied')) {
        const no = new Set(PRESET_NO.map(key))
        for (const [gid, g] of Object.entries(all)) if (no.has(key(g.name)) && !g.rsvpAt) await db.update(`guests/${gid}`, { attending: 'no', teamId: null })
      }
      if (await db.claimOnce('state/presetForseApplied')) {
        const maybe = new Set(PRESET_FORSE.map(key))
        for (const [gid, g] of Object.entries(all)) if (maybe.has(key(g.name)) && !g.rsvpAt && !g.attending) await db.update(`guests/${gid}`, { attending: 'forse', teamId: null })
      }
      if (await db.claimOnce('state/presetForse2Applied')) {
        const maybe = new Set(PRESET_FORSE_2.map(key))
        for (const [gid, g] of Object.entries(all)) if (maybe.has(key(g.name)) && !g.rsvpAt && g.attending !== 'si') await db.update(`guests/${gid}`, { attending: 'forse', teamId: null })
      }
      if (await db.claimOnce('state/presetSiApplied')) {
        const yes = new Set(PRESET_SI.map(key))
        for (const [gid, g] of Object.entries(all)) if (yes.has(key(g.name)) && g.attending !== 'si') await db.update(`guests/${gid}`, { attending: 'si' })
      }
      // ogni nome della lista deve esserci (mai cancellare: si aggiunge solo chi manca,
      // tranne chi la regia ha tolto apposta con ✕)
      const removed = (await new Promise<Record<string, true> | null>((res) => {
        const off = db.subscribe('state/removedNames', (v) => {
          res(v as Record<string, true> | null)
          setTimeout(() => off())
        })
      })) || {}
      // tolti per sbaglio (14 dic): tornano in lista anche se erano stati tolti con ✕
      for (const name of GUEST_RESTORE)
        if (removed[slug(name)]) {
          await db.remove(`state/removedNames/${slug(name)}`)
          delete removed[slug(name)]
        }
      const have = new Set(Object.values(all).map((g) => key(GUEST_RENAMES[g.name.trim()] || g.name)))
      for (const name of GUEST_LIST) {
        const k = key(name)
        if (have.has(k) || removed[slug(name)]) continue
        await db.createIfMissing(`guests/list-${slug(name)}`, { name, teamId: null, fromList: true, ...(GUEST_WORLDS[name] ? { worlds: GUEST_WORLDS[name] } : {}) })
      }
    })()
  }, [db, isHost, guestsAll, content])

  // Missione del capitano: il nome scelto passa alla squadra (+1 punto la prima volta).
  const captainsAll = useValue<Record<string, string>>('captains')
  useEffect(() => {
    if (!db || !authorized || !teamsRaw || !captainsAll || !guestsAll) return
    for (const [tid, gid] of Object.entries(captainsAll)) {
      const n = guestsAll[gid]?.teamName?.trim()
      if (!n || !teamsRaw[tid]) continue
      if (teamsRaw[tid].name !== n) db.set(`teams/${tid}/name`, n)
      if (namedClaimed.has(tid)) continue
      namedClaimed.add(tid)
      db.claimOnce(`state/teamNamed/${tid}`).then((first) => {
        if (first) db.push('points', { teamId: tid, pts: TEAM_NAME_POINTS, reason: 'Nome della squadra', ts: Date.now() })
      })
    }
  }, [db, authorized, teamsRaw, captainsAll, guestsAll])

  // Chi è chi in sala: 1 punto alla squadra per ogni autore indovinato (una volta per risposta).
  useEffect(() => {
    if (!db || !authorized || !guestsAll) return
    for (const [gid, g] of Object.entries(guestsAll)) {
      const items = g.sala?.items || []
      for (const [i, pick] of Object.entries(g.sala?.picks || {})) {
        const k = `${gid}_${i}`
        if (!g.teamId || salaPaid.has(k) || pick !== items[Number(i)]?.author) continue
        salaPaid.add(k)
        db.claimOnce(`state/salaPaid/${k}`).then((first) => {
          if (first) db.push('points', { teamId: g.teamId, pts: 1, reason: `Chi è chi in sala (${g.name})`, ts: Date.now() })
        })
      }
    }
  }, [db, authorized, guestsAll])

  // Cambio telefono automatico: lo stesso telefono con una sessione nuova (auto: true) si riassegna da solo.
  const transfersAll = useValue<Record<string, { uid: string; at: number; auto?: boolean }>>('transfers')
  useEffect(() => {
    if (!db || !authorized || !transfersAll || !guestsAll) return
    for (const [gid, t] of Object.entries(transfersAll))
      if (t?.auto && t.uid && guestsAll[gid]) db.update(`guests/${gid}`, { uid: t.uid }).then(() => db.remove(`transfers/${gid}`))
  }, [db, authorized, transfersAll, guestsAll])

  // Link rapido mandato in chat: ?ospite=Nome&ricordo=...&aneddoto=...&outfit=...&origine=...#/regia
  // scrive le risposte di un ospite al posto suo (chiede conferma). I testi stanno solo nel link.
  const ansDone = useRef(false)
  useEffect(() => {
    if (!db || !authorized || !guestsAll || ansDone.current) return
    const q = new URLSearchParams(location.search)
    const who = q.get('ospite')
    if (!who) return
    ansDone.current = true
    const clean = () => history.replaceState(null, '', location.pathname + location.hash)
    const norm = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase()
    const hits = Object.entries(guestsAll).filter(([, g]) => norm(g.name).startsWith(norm(who)))
    if (hits.length !== 1) {
      alert(hits.length ? 'Più ospiti con questo nome: ' + hits.map(([, g]) => g.name).join(', ') + '. Scrivi nome e cognome nel link.' : 'Nessun ospite trovato: ' + who)
      return clean()
    }
    const [gid, g] = hits[0]
    const ans: Record<string, string> = {}
    for (const [k] of QUESTIONS) {
      const v = q.get(k)
      if (v && v.trim()) ans[k] = v.trim().slice(0, 300)
    }
    if (!Object.keys(ans).length) return clean()
    if (!confirm('Scrivo le risposte di ' + g.name + ':\n\n' + Object.values(ans).map((v) => '• ' + v).join('\n') + '\n\nConfermi?')) return clean()
    db.update(`guests/${gid}/answers`, ans).then(() => {
      alert('Fatto: risposte di ' + g.name + ' salvate.')
      clean()
    })
  }, [db, authorized, guestsAll])

  // Link rapido: ?risposte=1#/regia accende (0 spegne) le risposte degli ospiti sul proiettore.
  const slideDone = useRef(false)
  useEffect(() => {
    if (!db || !authorized || slideDone.current) return
    const raw = new URLSearchParams(location.search).get('risposte')
    if (raw === null) return
    slideDone.current = true
    history.replaceState(null, '', location.pathname + location.hash)
    if (raw === '0') db.remove('state/slideshow')
    else db.set('state/slideSeed', Date.now()).then(() => db.set('state/slideshow', Date.now())).then(() => alert('Fatto: sul proiettore girano le risposte degli ospiti. Per fermarle: Giochi, «Ferma le risposte sul proiettore».'))
  }, [db, authorized])

  // Link rapido: ?timer=4:30#/regia fa partire un timer sul proiettore (chiede conferma).
  const timerDone = useRef(false)
  useEffect(() => {
    if (!db || !authorized || timerDone.current) return
    const raw = new URLSearchParams(location.search).get('timer')
    if (!raw) return
    timerDone.current = true
    const [m, sec] = raw.split(':').map((x) => parseInt(x, 10) || 0)
    const secs = m * 60 + (raw.includes(':') ? sec : 0)
    history.replaceState(null, '', location.pathname + location.hash)
    if (secs > 0 && confirm(`Parte il timer di ${raw} sul proiettore. Confermi?`)) db.set('state/screenTimer', Date.now() + secs * 1000)
  }, [db, authorized])

  // Link rapido mandato in chat: ?no=Nome1,Nome2#/regia segna "non vengono" (chiede conferma con i nomi completi).
  // I nomi stanno solo nel link, mai nel codice.
  const noDone = useRef(false)
  useEffect(() => {
    if (!db || !authorized || !guestsAll || noDone.current) return
    const raw = new URLSearchParams(location.search).get('no')
    if (!raw) return
    noDone.current = true
    const norm = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase()
    const tokens = raw.split(',').map(norm).filter(Boolean)
    const hits = Object.entries(guestsAll).filter(([, g]) => g.attending !== 'no' && tokens.some((t) => norm(g.name).startsWith(t) || norm(g.name) === t))
    const clean = () => history.replaceState(null, '', location.pathname + location.hash)
    if (!hits.length) {
      alert('Nessun ospite trovato con questi nomi: ' + raw)
      return clean()
    }
    if (!confirm('Segno "non vengono":\n' + hits.map(([, g]) => '• ' + g.name).join('\n') + '\n\nEscono dalle squadre. Confermi?')) return clean()
    Promise.all(hits.map(([gid]) => db.update(`guests/${gid}`, { attending: 'no', teamId: null }))).then(() => {
      alert('Fatto: ' + hits.map(([, g]) => g.name).join(', ') + ' ora sono in "Non vengono".')
      clean()
    })
  }, [db, authorized, guestsAll])

  // Chi è chi in sala: chi non può stare in squadra insieme (regole "separati") non riceve le risposte dell'altro.
  // La regia scrive la mappa per id in state/salaAvoid (i contenuti segreti non sono leggibili dagli ospiti).
  const salaRules = useContent()?.guests?.teamRules
  const salaAvoidNow = useValue<Record<string, Record<string, boolean>>>('state/salaAvoid')
  useEffect(() => {
    if (!db || !authorized || !guestsAll || !salaRules || salaAvoidNow === undefined) return
    const key = (n: string) => n.trim().toLowerCase().replace(/\s+/g, ' ')
    const byName: Record<string, string> = {}
    Object.entries(guestsAll).forEach(([id, g]) => (byName[key(g.name)] = id))
    const avoid: Record<string, Record<string, boolean>> = {}
    for (const grp of salaRules.apart || []) {
      const ids = grp.map((n) => byName[key(n)]).filter(Boolean)
      ids.forEach((a) => ids.forEach((b) => a !== b && ((avoid[a] ||= {})[b] = true)))
    }
    if (JSON.stringify(avoid) !== JSON.stringify(salaAvoidNow || {})) db.set('state/salaAvoid', avoid)
  }, [db, authorized, guestsAll, salaRules, salaAvoidNow])

  // Fine dei giochi: finiti i 10 secondi, la regia accende il podio.
  const finaleToken = useValue<number>('state/finaleCountdown')
  useEffect(() => {
    if (!db || !authorized || !finaleToken) return
    const t = setTimeout(async () => {
      await db.set('state/activeGame', null)
      await db.set('state/finale', true)
      await db.remove('state/finaleCountdown')
    }, Math.max(0, finaleToken + FINALE_SECONDS * 1000 + 400 - Date.now()))
    return () => clearTimeout(t)
  }, [db, authorized, finaleToken])

  // Alla prima apertura della regia, scrive le squadre di default.
  useEffect(() => {
    if (db && authorized && teamsRaw === null) db.set('teams', DEFAULT_TEAMS)
  }, [db, authorized, teamsRaw])

  if (!db || !uid || isHost === undefined) return <div className="host center"><div className="spinner" /></div>
  if (!authorized) return <HostLogin uid={uid} onChecking={setChecking} />

  return (
    <div className="host">
      <header className="host-head">
        <div>
          <div className="eyebrow">Regia{db.mode === 'locale' ? ' · demo locale' : ''}</div>
          <h1 className="title-sm">Dietro le quinte</h1>
        </div>
        <nav className="tabs">
          {(['giochi', 'punti', 'squadre'] as Tab[]).map((t) => (
            <button key={t} className={`tab ${tab === t ? 'on' : ''}`} onClick={() => setTab(t)}>
              {t[0].toUpperCase() + t.slice(1)}
            </button>
          ))}
          <button className={`tab icon-tab ${tab === 'impostazioni' ? 'on' : ''}`} aria-label="Impostazioni" title="Impostazioni" onClick={() => setTab('impostazioni')}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <circle cx="12" cy="12" r="3" />
              <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
            </svg>
          </button>
        </nav>
      </header>
      <Transfers guests={guestsAll || {}} />
      <SlideTop />
      {tab === 'giochi' && <Games guests={guestsAll || {}} />}
      {tab === 'punti' && <Points />}
      {tab === 'squadre' && <Teams />}
      {tab === 'impostazioni' && <Settings />}
    </div>
  )
}

function HostLogin({ uid, onChecking }: { uid: string; onChecking: (v: boolean) => void }) {
  const db = useDb()!
  const [code, setCode] = useState('')
  const [show, setShow] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const submit = async () => {
    if (!code.trim() || busy) return
    setError('')
    setBusy(true)
    onChecking(true)
    try {
      await db.set(`hosts/${uid}`, code.trim())
    } catch (e) {
      // Se non si riesce a leggere nemmeno una parte pubblica, le regole del database non sono state pubblicate.
      const rulesOk = await db.canRead('config')
      const detail = e instanceof Error ? e.message : String(e)
      setError(
        rulesOk
          ? 'Codice sbagliato. Controlla di averlo scritto uguale a quello salvato in Firebase, spazi compresi.'
          : 'Il database blocca ancora tutto: vanno pubblicate le regole in Firebase (scheda Regole).',
      )
      console.warn('Accesso regia rifiutato:', detail)
    }
    setBusy(false)
    onChecking(false)
  }
  return (
    <div className="host center">
      <section className="card narrow">
        <h2>Accesso regia</h2>
        <form
          className="password-row"
          onSubmit={(e) => {
            e.preventDefault()
            submit()
          }}
        >
          <input
            className="input"
            type={show ? 'text' : 'password'}
            value={code}
            onChange={(e) => {
              setCode(e.target.value)
              setError('')
            }}
            placeholder="Codice regia"
            autoCapitalize="none"
            autoCorrect="off"
            autoComplete="current-password"
          />
          <button type="button" className="btn ghost eye" aria-label={show ? 'Nascondi codice' : 'Mostra codice'} onClick={() => setShow(!show)}>
            {show ? '🙈' : '👁️'}
          </button>
        </form>
        <button className="btn primary" disabled={busy || !code.trim()} onClick={submit}>
          {busy ? 'Controllo…' : 'Entra'}
        </button>
        {error && <p className="error">{error}</p>}
      </section>
    </div>
  )
}


const namedClaimed = new Set<string>()
const salaPaid = new Set<string>()

function Points() {
  const db = useDb()!
  const teams = useTeams()
  const points = useValue<Record<string, PointEntry>>('points')
  const hidden = useBoardHidden()
  const [reason, setReason] = useState('')
  const t = totals(points)
  const ranked = [...teams].sort((a, b) => (t[b[0]] || 0) - (t[a[0]] || 0))
  const log = Object.entries(points || {})
    .sort((a, b) => b[1].ts - a[1].ts)
    .slice(0, 20)
  const give = (teamId: string, pts: number) => db.push('points', { teamId, pts, reason: reason.trim() || 'Bonus regia', ts: Date.now() })
  const teamName = (id: string) => teams.find(([tid]) => tid === id)?.[1].name || id
  // punti per gioco: dal motivo (i giochi scrivono il loro nome all'inizio), il resto è "Altri punti"
  const games = Object.values(GAME_NAMES)
  const OTHER = 'Altri punti'
  const byGame: Record<string, Record<string, number>> = {}
  for (const p of Object.values(points || {})) {
    const gid = Object.keys(GAME_NAMES).find((k) => isGameReason(p.reason, k))
    const g = gid ? GAME_NAMES[gid] : OTHER
    ;(byGame[g] ||= {})[p.teamId] = (byGame[g][p.teamId] || 0) + (p.pts || 0)
  }
  const cols = [...games.filter((g) => byGame[g]), ...(byGame[OTHER] ? [OTHER] : [])]

  return (
    <div className="host-grid">
      <section className="card">
        <h2>Classifica</h2>
        <ol className="rank-list">
          {ranked.map(([id, team], i) => (
            <li key={id} style={{ ['--team' as string]: team.color }}>
              <span className="pos">{i + 1}°</span>
              <span className="name">{team.name}</span>
              <strong>{fmtPts(t[id])}</strong>
            </li>
          ))}
        </ol>
        <details className="answers-q">
          <summary>Punti per gioco</summary>
          {cols.length ? (
            <div className="table-scroll">
              <table className="pts-table">
                <thead>
                  <tr>
                    <th />
                    {cols.map((g) => (
                      <th key={g}>{g}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {ranked.map(([id, team]) => (
                    <tr key={id} style={{ ['--team' as string]: team.color }}>
                      <th>{team.name}</th>
                      {cols.map((g) => (
                        <td key={g}>{fmtPts(byGame[g]?.[id] || 0)}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="muted">Nessun gioco ancora giocato.</p>
          )}
        </details>
        <hr />
        <p className="muted">{hidden ? 'Ospiti e proiettore non vedono classifica e punti.' : 'Ospiti e proiettore vedono la classifica.'}</p>
        <button className={`btn ${hidden ? 'primary' : 'ghost'}`} onClick={() => db.set('state/boardHidden', !hidden)}>
          {hidden ? 'Mostra il cartellone' : 'Nascondi il cartellone'}
        </button>
      </section>
      <section className="card">
        <h2>Dai punti</h2>
        <label className="label">Motivo (facoltativo, compare nello storico)</label>
        <input className="input" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Es. miglior outfit" />
        <div className="points-grid">
          {teams.map(([id, team]) => (
            <div key={id} className="points-team" style={{ ['--team' as string]: team.color }}>
              <div className="points-head">
                <span>{team.name}</span>
                <strong>{fmtPts(t[id])}</strong>
              </div>
              <div className="points-btns">
                {[1, 3, 5].map((n) => (
                  <button key={n} className="pbtn" onClick={() => give(id, n)}>
                    +{n}
                  </button>
                ))}
                <button className="pbtn minus" onClick={() => give(id, -1)}>
                  −1
                </button>
              </div>
            </div>
          ))}
        </div>
      </section>
      <section className="card">
        <h2>Storico</h2>
        <ul className="log">
          {log.map(([pid, p]) => (
            <li key={pid}>
              <span className={p.pts < 0 ? 'neg' : 'pos'}>{p.pts > 0 ? `+${fmtPts(p.pts)}` : fmtPts(p.pts)}</span>
              <span>
                {teamName(p.teamId)} · {p.reason}
              </span>
              <button className="btn link small" onClick={() => db.remove(`points/${pid}`)}>
                Annulla
              </button>
            </li>
          ))}
          {log.length === 0 && <li className="muted">Ancora nessun punto.</li>}
        </ul>
      </section>
    </div>
  )
}

function parseWorlds(s: string): string | null {
  const x = s.split(',')[0]?.trim().toLowerCase()
  if (!x) return null
  return WORLDS.find((k) => k.toLowerCase() === x) || 'Altro'
}

function Captains({ guests }: { guests: Record<string, Guest> }) {
  const db = useDb()!
  const teams = useTeams()
  const captains = useValue<Record<string, string>>('captains') || {}
  return (
    <section className="card">
      <h2>Capitani</h2>
      <p className="muted">Nei giochi a squadre scrive la risposta per tutti. Puoi cambiarlo in qualsiasi momento, anche a gioco in corso.</p>
      {teams.map(([id, t]) => (
        <label key={id} className="captain-row" style={{ ['--team' as string]: t.color }}>
          <span className="name">{t.name}</span>
          <select className="input" value={captains[id] || ''} onChange={(e) => db.set(`captains/${id}`, e.target.value || null)}>
            <option value="">— nessuno —</option>
            {Object.entries(guests)
              .filter(([, x]) => x.teamId === id && x.attending !== 'no')
              .map(([gid, x]) => (
                <option key={gid} value={gid}>
                  {x.name}
                </option>
              ))}
          </select>
        </label>
      ))}
    </section>
  )
}

function Teams() {
  const db = useDb()!
  const TEAM_RULES = useContent()?.guests?.teamRules || EMPTY_RULES
  const teams = useTeams()
  const guests = useGuests() || {}
  const [bulk, setBulk] = useState('')
  const [adding, setAdding] = useState(false)
  const columns: [string, string, string][] = [...teams.map(([id, t]) => [id, t.name, t.color] as [string, string, string]), ['', 'Senza squadra', '#777'], ['forse', 'In forse', '#8a6d7c'], ['no', 'Non vengono', '#555']]

  const addBulk = async () => {
    const lines = bulk.split('\n').map((l) => l.trim()).filter(Boolean)
    for (const line of lines) {
      const [name, worlds = ''] = line.split(/[;:]/)
      await db.push('guests', { name: name.trim(), worlds: parseWorlds(worlds), teamId: null, fromList: true })
    }
    setBulk('')
  }

  const propose = async () => {
    if (db.mode !== 'locale' && !confirm('Rifaccio tutte le squadre mescolando i mondi? Le modifiche a mano andranno perse.')) return
    const plan = proposeTeams(Object.fromEntries(Object.entries(guests).filter(([, g]) => g.attending !== 'no' && g.attending !== 'forse')), teams.map(([id]) => id), TEAM_RULES)
    await db.update('guests', Object.fromEntries(Object.entries(plan).map(([gid, tid]) => [`${gid}/teamId`, tid])))
  }

  const present = Object.values(guests).filter((g) => g.uid).length
  const revealed = !!useValue<boolean>('state/teamsRevealed')
  const count = (a: string) => Object.values(guests).filter((g) => g.attending === a).length
  const withNotes = Object.values(guests).filter((g) => g.notes)

  return (
    <div className="host-grid">
      <Captains guests={guests} />
      <Tickets guests={guests} />
      <section className="card">
        <h2>Invitati</h2>
        <p>
          {Object.keys(guests).length} invitati · {present} con il biglietto
        </p>
        <p>
          Risposte: {count('si')} ci sono · {count('forse')} forse · {count('no')} non ci sono
        </p>
        {withNotes.length > 0 && (
          <details>
            <summary>Note degli ospiti ({withNotes.length})</summary>
            <ul className="notes-list">
              {withNotes.map((g, i) => (
                <li key={i}>
                  <strong>{g.name}</strong>: {g.notes}
                </li>
              ))}
            </ul>
          </details>
        )}
        {Object.values(guests).some((g) => g.needsBed) && (
          <p>
            🛏️ Posto per dormire:{' '}
            {Object.values(guests)
              .filter((g) => g.needsBed)
              .map((g) => g.name)
              .join(', ')}
          </p>
        )}
        {adding ? (
          <>
            <p className="muted">Uno per riga: nome e cognome; mondo (Lavoro, Politica o Altro).</p>
            <textarea className="input area" value={bulk} onChange={(e) => setBulk(e.target.value)} placeholder={'Giulia Rossi; Lavoro\nMarco Testa; Politica'} />
            <div className="row">
              <button className="btn primary" disabled={!bulk.trim()} onClick={() => addBulk().then(() => setAdding(false))}>
                Aggiungi
              </button>
              <button className="btn ghost" onClick={() => setAdding(false)}>
                Annulla
              </button>
            </div>
          </>
        ) : (
          <button className="btn ghost" onClick={() => setAdding(true)}>
            Aggiungi invitati
          </button>
        )}
        <hr />
        <p className="muted">
          {revealed ? 'Gli ospiti vedono i nomi dei compagni di squadra.' : 'Gli ospiti vedono solo quante persone ci sono nella loro squadra, non chi.'}
        </p>
        <button className={`btn ${revealed ? 'ghost' : 'primary'}`} onClick={() => db.set('state/teamsRevealed', !revealed)}>
          {revealed ? 'Nascondi di nuovo i compagni' : 'Svela le squadre'}
        </button>
        <details>
          <summary>Rifai le squadre da zero</summary>
          <p className="muted">Cancella le squadre attuali e ne propone di nuove, mescolando i mondi e rispettando queste regole:</p>
          <ul className="notes-list">
            {TEAM_RULES.apart.map((g, i) => (
              <li key={'a' + i}>Separati: {g.join(', ')}</li>
            ))}
            {TEAM_RULES.together.map((g, i) => (
              <li key={'t' + i}>Insieme: {g.join(', ')}</li>
            ))}
          </ul>
          <button className="btn ghost" onClick={propose} disabled={!Object.keys(guests).length}>
            Proponi squadre nuove
          </button>
        </details>
      </section>
      <section className="card wide">
        <h2>Le squadre</h2>
        <p className="muted">Come le vedono gli ospiti sul retro del cartellone, con le loro foto. Sbiadito chi non ha ancora ritirato il biglietto.</p>
        <div className="team-faces-grid">
          {teams.map(([tid, t]) => (
            <div key={tid} className="team-faces-block" style={{ ['--team' as string]: t.color }}>
              <h3>
                {t.name} <span className="muted">({teamMembers(guests, tid).length})</span>
              </h3>
              <TeamMembers guests={guests} teamId={tid} size={48} />
            </div>
          ))}
        </div>
      </section>
      <div className="team-columns wide">
        {columns.map(([tid, name, color]) => {
          const list = Object.entries(guests)
            .filter(([, g]) => (tid === 'no' || tid === 'forse' ? g.attending === tid : g.attending !== 'no' && g.attending !== 'forse' && (g.teamId || '') === tid))
            .sort((a, b) => a[1].name.localeCompare(b[1].name))
          if ((!tid || tid === 'no' || tid === 'forse') && list.length === 0) return null
          return (
            <section key={tid || 'none'} className="team-col" style={{ ['--team' as string]: color }}>
              <h3>
                {name} <span className="muted">({list.length})</span>
              </h3>
              <ul>
                {list.map(([gid, g]) => (
                  <GuestRow key={gid} id={gid} g={g} teams={teams} />
                ))}
              </ul>
            </section>
          )
        })}
      </div>
    </div>
  )
}

// Cambio telefono: l'ospite chiede di spostare il biglietto, la regia conferma.
function Transfers({ guests }: { guests: Record<string, Guest> }) {
  const db = useDb()!
  const transfers = useValue<Record<string, { uid: string; at: number }>>('transfers')
  const list = Object.entries(transfers || {}).filter(([gid]) => guests[gid])
  if (!list.length) return null
  return (
    <section className="card">
      <h2>Cambio telefono ({list.length})</h2>
      <p className="muted">Conferma solo se la persona è lì con te o te l'ha chiesto.</p>
      <ul className="notes-list">
        {list.map(([gid, t]) => (
          <li key={gid}>
            <strong>{guests[gid].name}</strong> vuole spostare il biglietto su un nuovo telefono.{' '}
            <button
              className="btn primary small"
              onClick={async () => {
                await db.update(`guests/${gid}`, { uid: t.uid })
                await db.remove(`transfers/${gid}`)
              }}
            >
              Sposta
            </button>{' '}
            <button className="btn ghost small" onClick={() => db.remove(`transfers/${gid}`)}>
              Rifiuta
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}

function GuestRow({ id, g, teams }: { id: string; g: Guest; teams: [string, Team][] }) {
  const db = useDb()!
  return (
    <li className="guest-row">
      <div className="guest-main">
        <span className={`dot ${g.uid ? 'on' : ''}`} title={g.uid ? 'Arrivato' : 'Non ancora arrivato'} />
        <span>
          {g.emoji} {g.name}
          {g.fromList === false && <em className="muted"> (fuori lista)</em>}
          {g.attending && <span className={`pill tiny att-${g.attending}`}>{ATTENDING_LABEL[g.attending]}</span>}
          {g.needsBed && <span title="Ha bisogno di un posto per dormire"> 🛏️</span>}
          {g.notes && <span title={g.notes}> 📝</span>}
        </span>
      </div>
      <div className="guest-tools">
        <select className="input tiny" value={worldsOf(g)[0] || ''} onChange={(e) => db.set(`guests/${id}/worlds`, e.target.value || null)}>
          <option value="">mondo</option>
          {WORLDS.map((w) => (
            <option key={w} value={w}>
              {w}
            </option>
          ))}
        </select>
        <select
          className="input tiny"
          value={g.attending || ''}
          onChange={(e) => db.update(`guests/${id}`, { attending: e.target.value || null, ...(e.target.value === 'no' || e.target.value === 'forse' ? { teamId: null } : {}) })}
        >
          <option value="">presenza</option>
          {Object.entries(ATTENDING_LABEL).map(([v, l]) => (
            <option key={v} value={v}>
              {l}
            </option>
          ))}
        </select>
        <select className="input tiny" value={g.teamId || ''} onChange={(e) => db.set(`guests/${id}/teamId`, e.target.value || null)}>
          <option value="">—</option>
          {teams.map(([tid, t]) => (
            <option key={tid} value={tid}>
              {t.name}
            </option>
          ))}
        </select>
        <button
          className="btn link small"
          onClick={() => {
            const name = prompt('Nuovo nome', g.name)?.trim()
            if (name && name !== g.name) db.set(`guests/${id}/name`, name)
          }}
        >
          Rinomina
        </button>
        {g.uid && (
          <button className="btn link small" title="Libera il nome se qualcuno ha toccato quello sbagliato" onClick={() => (db.mode === 'locale' || confirm(`Liberare il pass di ${g.name}?`)) && db.update(`guests/${id}`, { uid: null, emoji: null, joinedAt: null })}>
            Libera
          </button>
        )}
        <button
          className="btn link small"
          onClick={async () => {
            if (db.mode !== 'locale' && !confirm(`Eliminare ${g.name}?`)) return
            if (g.fromList) await db.set(`state/removedNames/${slug(g.name)}`, true)
            await db.remove(`guests/${id}`)
          }}
        >
          ✕
        </button>
      </div>
    </li>
  )
}

// Contenuti privati (lista invitati, film, scene, disegni): si caricano una volta da un file,
// stanno solo nel database e li legge solo la regia.
function ContentCard() {
  const db = useDb()!
  const content = useContent()
  const [msg, setMsg] = useState('')
  if (db.mode === 'locale') return null
  const load = async (f?: File) => {
    if (!f) return
    setMsg('')
    try {
      const c = JSON.parse(await f.text()) as Content
      if (!c || (!c.guests && !c.emoji && !c.mimo && !c.disegno)) throw new Error('vuoto')
      // update: tiene ciò che si scrive in regia (es. gli aneddoti su Laura in content/chiLaura)
      await db.update('content', c as Record<string, unknown>)
      setMsg('Fatto: contenuti caricati.')
    } catch (e) {
      setMsg(String(e).includes('PERMISSION') ? 'Il database rifiuta: prima incolla le regole nuove in Firebase.' : 'Questo file non va bene: usa quello che ti ho mandato (contenuti.json).')
    }
  }
  const n = (x?: unknown[]) => x?.length || 0
  return (
    <section className="card">
      <h2>🔒 Contenuti segreti</h2>
      {content === undefined ? (
        <p className="muted">Controllo…</p>
      ) : content ? (
        <p className="muted">
          Caricati: {n(content.guests?.list)} invitati, {n(content.emoji)} film, {n(content.mimo)} scene, {n(content.disegno)} disegni. Li vede solo la regia.
        </p>
      ) : (
        <p className="muted">Non ancora caricati: senza, i giochi non hanno testi e la lista invitati non si aggiorna.</p>
      )}
      <label className="btn ghost file-btn">
        {content ? 'Sostituisci con un file nuovo' : 'Carica il file dei contenuti'}
        <input type="file" accept="application/json,.json,.txt" onChange={(e) => {
          load(e.target.files?.[0])
          e.target.value = ''
        }} />
      </label>
      {msg && <p className={msg.startsWith('Fatto') ? 'muted' : 'error'}>{msg}</p>}
    </section>
  )
}

function Settings() {
  const db = useDb()!
  const config = useConfig()
  const teams = useTeams()
  const [form, setForm] = useState(config)
  const field = (key: keyof typeof config, label: string, area = false) => (
    <>
      <label className="label">{label}</label>
      {area ? (
        <textarea className="input area" value={form[key]} onChange={(e) => setForm({ ...form, [key]: e.target.value })} />
      ) : (
        <input className="input" value={form[key]} onChange={(e) => setForm({ ...form, [key]: e.target.value })} />
      )}
    </>
  )

  const resetGames = async () => {
    if (!confirm('Azzero tutti i giochi? Spariscono punti, risposte dei giochi e giochi finiti (anche il round di prova). Ospiti, squadre, capitani, biglietti, foto e risposte alle domande restano.')) return
    for (const path of ['games', 'points', 'state/activeGame', 'state/finale', 'state/finaleCountdown', 'state/boardHidden', 'state/teamNamed', 'state/salaPaid']) await db.remove(path)
    await db.set('state/started', false)
    alert('Fatto: giochi azzerati e pagina Si va in scena spenta.')
  }

  return (
    <div className="host-grid">
      <ContentCard />
      <section className="card">
        <h2>Prima della festa</h2>
        <p className="muted">Riporta l'app come se nessun gioco fosse mai partito: niente punti, niente giochi finiti, luci spente. Ospiti, squadre, capitani, biglietti, foto e risposte alle domande restano.</p>
        <button className="btn ghost" onClick={resetGames}>
          Azzera i giochi
        </button>
      </section>
      <section className="card">
        <h2>Schermi</h2>
        <ScreenAdjust />
        <p>
          <a href="#/schermo" target="_blank" rel="noreferrer">
            Apri il proiettore ↗
          </a>
        </p>
        {!EMBED && (
          <p>
            <a href="#/tutto" target="_blank" rel="noreferrer">
              Vista completa: telefoni, regia e proiettore insieme ↗
            </a>
          </p>
        )}
      </section>
      <section className="card">
        <h2>La serata e le info</h2>
        {field('eventName', 'Nome')}
        {field('tagline', 'Sottotitolo')}
        {field('when', 'Quando')}
        {field('place', 'Dove (nome del posto)')}
        {field('address', 'Indirizzo (diventa un link a Google Maps)')}
        {field('theme', 'Il tema', true)}
        {field('notes', 'Da sapere', true)}
        {field('directions', 'Come trovare la stanza (portone, citofono, piano, porta)', true)}
        {field('parking', 'Parcheggio', true)}
        <button className="btn primary" onClick={() => db.set('config', form)}>
          Salva
        </button>
        <button className="btn link" onClick={() => { setForm(DEFAULT_CONFIG); db.set('config', DEFAULT_CONFIG) }}>
          Ripristina default
        </button>
      </section>
      <section className="card">
        <h2>Squadre</h2>
        {teams.map(([id, t]) => (
          <div key={id} className="team-edit">
            <input type="color" value={t.color} onChange={(e) => db.set(`teams/${id}/color`, e.target.value)} />
            <input className="input" defaultValue={t.name} onBlur={(e) => db.set(`teams/${id}/name`, e.target.value.trim() || t.name)} />
          </div>
        ))}
      </section>
      <section className="card">
        <h2>Zona pericolosa</h2>
        <button className="btn ghost" onClick={() => (db.mode === 'locale' || confirm('Azzero tutti i punti?')) && db.remove('points')}>
          Azzera punti
        </button>
      </section>
    </div>
  )
}

// Un gioco alla volta: se uno è in corso si vede solo quello, altrimenti tutti i giochi da avviare.
function Games({ guests }: { guests: Record<string, Guest> }) {
  const active = useValue<string>('state/activeGame')
  const game =
    active === MIMO_GAME ? <MimoHost guests={guests} /> : active === CHI_GAME ? <ChiHost guests={guests} /> : active === DISEGNO_GAME ? <DisegnoHost guests={guests} /> : active === EMOJI_GAME ? <EmojiHost guests={guests} /> : null
  if (game) return game
  return (
    <div className="games-layout">
      <div className="games-col">
        <div className="eyebrow col-title">Missioni</div>
        <Missions guests={guests} />
      </div>
      <div className="games-col">
        <div className="eyebrow col-title">Giochi</div>
        <EmojiHost guests={guests} />
        <MimoHost guests={guests} />
        <DisegnoHost guests={guests} />
        <ChiHost guests={guests} />
      </div>
    </div>
  )
}

// Missioni: le cose che gli ospiti fanno da soli prima dei giochi, e gli interruttori della serata.
// Fine dei giochi: 15 secondi di conto alla rovescia poi podio.
// Grandezza e posizione dell'immagine sul proiettore, regolabili dal telefono mentre si guarda il muro.
function ScreenAdjust() {
  const db = useDb()!
  const size = useValue<number>('config/screenSize') ?? SCREEN_SIZE_DEFAULT
  const top = useValue<number>('config/screenTop') ?? SCREEN_TOP_DEFAULT
  const set = (k: string, v: number, lo: number, hi: number) => db.set(`config/${k}`, Math.min(hi, Math.max(lo, v)))
  return (
    <>
      <p className="muted">Grandezza sul proiettore: {size}%</p>
      <div className="row">
        <button className="btn ghost" onClick={() => set('screenSize', size - 5, 30, 100)}>− Più piccolo</button>
        <button className="btn ghost" onClick={() => set('screenSize', size + 5, 30, 100)}>+ Più grande</button>
      </div>
      <p className="muted">Posizione: {top === 0 ? 'in alto' : top >= 100 ? 'in basso' : `${top}% verso il basso`}</p>
      <div className="row">
        <button className="btn ghost" onClick={() => set('screenTop', top - 25, 0, 100)}>↑ Su</button>
        <button className="btn ghost" onClick={() => set('screenTop', top + 25, 0, 100)}>↓ Giù</button>
      </div>
      <hr />
    </>
  )
}

function ScreenTimerButton() {
  const db = useDb()!
  const left = useScreenTimer()
  const [min, setMin] = useState('4:30')
  const secs = (() => {
    const [m, sec] = min.split(':').map((x) => parseInt(x, 10) || 0)
    return m * 60 + (min.includes(':') ? sec : 0)
  })()
  return (
    <>
      <p className="muted">{left !== null ? `Timer sul proiettore: ${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}` : 'Timer a tutto schermo sul proiettore; finito, torna da solo alla vista normale.'}</p>
      {left !== null ? (
        <button className="btn ghost" onClick={() => db.remove('state/screenTimer')}>Ferma il timer</button>
      ) : (
        <div className="row">
          <input className="input" value={min} onChange={(e) => setMin(e.target.value)} inputMode="numeric" style={{ maxWidth: 110 }} aria-label="Minuti:secondi" />
          <button className="btn primary" disabled={secs <= 0} onClick={() => db.set('state/screenTimer', Date.now() + secs * 1000)}>⏱ Avvia il timer</button>
        </div>
      )}
    </>
  )
}

function SlideTop() {
  const db = useDb()!
  const on = useSlideshow()
  const seed = useValue<number>('state/slideSeed')
  // giro avviato prima dei controlli: si fissa l'ordine attuale, così pausa e frecce non lo rimescolano
  useEffect(() => {
    if (on && seed === null) db.set('state/slideSeed', on)
  }, [db, on, seed])
  if (!on) return null
  return (
    <section className="card">
      <h2>Risposte sul proiettore</h2>
      <SlideshowButton />
    </section>
  )
}

function SlideshowButton({ startOnly }: { startOnly?: boolean }) {
  const db = useDb()!
  const on = useSlideshow()
  const paused = useValue<number>('state/slidePaused')
  const { slides, guests } = useSlides(on)
  const now = useNow(1000)
  const T = SLIDE_SECONDS * 1000
  if (!on)
    return (
      <>
        <p className="muted">{`Dopo i giochi: sul proiettore girano a caso le risposte alle 4 domande con nome e foto, una ogni ${SLIDE_SECONDS} secondi (senza gli aneddoti già usati in Chi l’ha detto).`}</p>
        <button className="btn primary" onClick={async () => { const t = Date.now(); await db.set('state/slideSeed', t); await db.set('state/slideshow', t) }}>💬 Proietta le risposte degli ospiti</button>
      </>
    )
  if (startOnly) return <p className="muted">Le risposte girano sul proiettore: i controlli sono in cima alla pagina.</p>
  const cur = slideIndex(on, paused, now)
  const isPaused = typeof paused === 'number'
  const go = (i: number) => (isPaused ? db.set('state/slidePaused', i) : db.set('state/slideshow', Date.now() - i * T - 100))
  const n = slides.length
  const s = n ? slides[wrap(cur, n)] : null
  return (
    <>
      <p className="muted">
        {isPaused ? 'In pausa' : 'In giro'} · {n ? `${wrap(cur, n) + 1} di ${n}` : 'nessuna risposta'}
        {s ? ` · ${guests[s.gid]?.name || ''}` : ''}
      </p>
      <div className="row slide-controls">
        <button className="btn ghost" onClick={() => go(cur - 1)}>‹ Indietro</button>
        <button
          className="btn primary"
          onClick={async () => {
            if (isPaused) {
              await db.set('state/slideshow', Date.now() - cur * T - 100)
              await db.remove('state/slidePaused')
            } else await db.set('state/slidePaused', cur)
          }}
        >
          {isPaused ? '▶ Riprendi' : '⏸ Pausa'}
        </button>
        <button className="btn ghost" onClick={() => go(cur + 1)}>Avanti ›</button>
      </div>
      <button className="btn ghost" onClick={async () => { await db.remove('state/slidePaused'); await db.remove('state/slideshow') }}>Ferma le risposte sul proiettore</button>
    </>
  )
}

function FinaleButton() {
  const db = useDb()!
  const finale = useFinale()
  const countdown = useValue<number>('state/finaleCountdown')
  return (
    <>
      <p className="muted">
        {finale
          ? 'Telefoni e proiettore mostrano il podio con il trofeo.'
          : countdown
            ? 'Conto alla rovescia in corso su telefoni e proiettore…'
            : `A fine serata: ${FINALE_SECONDS} secondi di conto alla rovescia su telefoni e proiettore poi podio con coriandoli.`}
      </p>
      <button
        className={`btn ${finale ? 'ghost' : 'primary'}`}
        onClick={async () => {
          if (finale || countdown) {
            await db.remove('state/finaleCountdown')
            return db.set('state/finale', false)
          }
          if (!confirm(`Fine dei giochi? Parte il conto alla rovescia di ${FINALE_SECONDS} secondi, poi tutti vedono la classifica finale.`)) return
          await db.set('state/started', true)
          await db.set('state/boardHidden', false)
          await db.set('state/finaleCountdown', Date.now())
        }}
      >
        {finale ? 'Torna al cartellone' : countdown ? 'Annulla il conto alla rovescia' : '🏆 Fine dei giochi: conto alla rovescia e podio'}
      </button>
    </>
  )
}

function Missions({ guests }: { guests: Record<string, Guest> }) {
  const db = useDb()!
  const locked = !!useValue<boolean>('state/rsvpLocked')
  const started = !!useValue<boolean>('state/started')
  const people = Object.values(guests).filter((g) => g.uid && g.attending !== 'no')
  return (
    <>
      <section className="card">
        <h2>Si va in scena</h2>
        <p className="muted">{started ? 'La pagina è accesa: gli ospiti vedono il cartellone e i giochi.' : 'La pagina è spenta: gli ospiti vedono solo l’insegna e le missioni.'}</p>
        <button className={`btn ${started ? 'ghost' : 'primary'}`} onClick={() => db.set('state/started', !started)}>
          {started ? 'Spegni la pagina Si va in scena' : 'Si va in scena: accendi la festa'}
        </button>
        <hr />
        <FinaleButton />
        <hr />
        <SlideshowButton startOnly />
        <hr />
        <ScreenTimerButton />
        <hr />
        <p className="muted">{locked ? 'Gli ospiti non possono più cambiare presenza, posto letto e note.' : 'Gli ospiti possono ancora cambiare presenza, posto letto e note.'}</p>
        <button className="btn ghost" onClick={() => db.set('state/rsvpLocked', !locked)}>
          {locked ? 'Riapri le modifiche alle risposte' : 'Chiudi le modifiche alle risposte'}
        </button>
      </section>
      <section className="card">
        <h2>✍️ Le {QUESTIONS.length} domande</h2>
        <p className="muted">Tocca una domanda per leggere le risposte.</p>
        {(() => {
          const missing = people.filter((g) => QUESTIONS.some(([k]) => !g.answers?.[k]?.trim())).sort((a, b) => a.name.localeCompare(b.name))
          return (
            <details className="answers-q">
              <summary>
                Chi deve ancora rispondere <span className="muted">({missing.length})</span>
              </summary>
              {missing.length ? (
                <ul className="notes-list">
                  {missing.map((g) => (
                    <li key={g.name}>
                      <strong>{g.name}</strong>: mancano {QUESTIONS.filter(([k]) => !g.answers?.[k]?.trim()).length} di {QUESTIONS.length}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="muted">Hanno risposto tutti.</p>
              )}
            </details>
          )
        })()}
        {QUESTIONS.map(([k, q]) => {
          const list = people.filter((g) => g.answers?.[k]?.trim()).sort((a, b) => a.name.localeCompare(b.name))
          return (
            <details key={k} className="answers-q">
              <summary>
                {q} <span className="muted">({list.length} di {people.length})</span>
              </summary>
              {list.length ? (
                <ul className="notes-list">
                  {list.map((g) => (
                    <li key={g.name}>
                      <strong>{g.name}</strong>: {g.answers?.[k]}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="muted">Ancora nessuna risposta.</p>
              )}
              {list.length < people.length && (
                <p className="muted">Manca: {people.filter((g) => !g.answers?.[k]?.trim()).map((g) => g.name).sort().join(', ')}</p>
              )}
            </details>
          )
        })}
      </section>
    </>
  )
}

// Ultimi biglietti ritirati, con l'orario. Se la regia è aperta, avvisa anche con una notifica del computer.
function Tickets({ guests }: { guests: Record<string, Guest> }) {
  const list = Object.entries(guests)
    .filter(([, g]) => g.uid && g.joinedAt)
    .sort((a, b) => (b[1].joinedAt || 0) - (a[1].joinedAt || 0))
  const [perm, setPerm] = useState(() => ('Notification' in window ? Notification.permission : 'denied'))
  const seen = useRef<Set<string> | null>(null)
  useEffect(() => {
    const ids = new Set(list.map(([id]) => id))
    if (seen.current && perm === 'granted')
      for (const [id, g] of list) if (!seen.current.has(id)) new Notification('Biglietto ritirato', { body: g.name })
    seen.current = ids
  }, [list, perm])
  const time = (t?: number) => (t ? new Date(t).toLocaleString('it-IT', { weekday: 'short', hour: '2-digit', minute: '2-digit' }) : '')
  return (
    <section className="card">
      <h2>🎟️ Biglietti ritirati ({list.length})</h2>
      {list.length ? (
        <ul className="notes-list">
          {list.slice(0, 8).map(([id, g]) => (
            <li key={id}>
              <strong>{g.name}</strong> <span className="muted">· {time(g.joinedAt)}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="muted">Ancora nessuno.</p>
      )}
      {list.length > 8 && (
        <details>
          <summary>Tutti</summary>
          <ul className="notes-list">
            {list.slice(8).map(([id, g]) => (
              <li key={id}>
                <strong>{g.name}</strong> <span className="muted">· {time(g.joinedAt)}</span>
              </li>
            ))}
          </ul>
        </details>
      )}
      {'Notification' in window && perm !== 'granted' && perm !== 'denied' && (
        <button className="btn ghost" onClick={() => Notification.requestPermission().then(setPerm)}>
          Avvisami sul computer quando la regia è aperta
        </button>
      )}
    </section>
  )
}
