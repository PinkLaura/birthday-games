import { DEMO_MODE, MY_GUEST_KEY, type Db } from './db'
import { DEMO_EMOJI_ROUNDS, EMOJI_GAME, EMOJI_PATH } from './games/emoji'
import { DEMO_MIMO_ROUNDS, MIMO_GAME, MIMO_PATH } from './games/mimo'
import { CHI_GAME, CHI_PATH, buildRounds } from './games/chi'
import { DEMO_DISEGNO_ROUNDS, DISEGNO_GAME, DISEGNO_PATH } from './games/disegno'
import type { Guest } from './model'
import { DEFAULT_TEAMS } from './model'

// Dati di esempio per la demo locale: nomi inventati.
const SAMPLE: [string, string, string | null, string | null][] = [
  ['Giulia Rossi', 'Lavoro', 'c1', '👠'],
  ['Marco Testa', 'Politica', 'c2', '🎩'],
  ['Sara Bianchi', 'Altro', 'c3', '💄'],
  ['Davide Lombardi', 'Lavoro', 'c4', '🕶️'],
  ['Chiara Marino', 'Altro', 'c1', '👑'],
  ['Luca Ferri', 'Politica', 'c2', null],
  ['Elena Villa', 'Altro', 'c3', '🦩'],
  ['Paolo Galli', 'Lavoro', 'c4', null],
  ['Francesca De Luca', 'Politica', null, null],
  ['Andrea Sala', 'Altro', null, null],
]

export async function seedDemo(db: Db) {
  if (db.mode !== 'locale') return
  let empty = true
  const off = db.subscribe('teams', (v) => (empty = v === null))
  off()
  if (!empty) return
  await db.set('teams', DEFAULT_TEAMS)
  for (const [name, worlds, teamId, emoji] of SAMPLE) {
    await db.push('guests', { name, worlds, teamId, fromList: true, ...(emoji ? { emoji, uid: 'demo-' + name, joinedAt: Date.now() } : {}) })
  }
  const pts: [string, number, string][] = [
    ['c1', 5, 'Codici segreti'],
    ['c2', 3, 'Bingo umano'],
    ['c3', 8, 'Chi è chi'],
    ['c4', 2, 'Miglior brindisi'],
    ['c1', 3, 'Bingo umano'],
  ]
  for (const [teamId, p, reason] of pts) await db.push('points', { teamId, pts: p, reason, ts: Date.now() })
}

// Anteprima "gioco in corso": io sono Giulia Rossi (Squadra 1), capitana o no a seconda del link.
export async function seedLiveGame(db: Db) {
  if (db.mode !== 'locale' || !['capitano', 'squadra', 'scena', 'attore', 'chi', 'disegno', 'disegnatore'].includes(DEMO_MODE || '')) return
  let me: string | null = null
  const ids: Record<string, string> = {}
  let guests: Record<string, { name: string; teamId: string | null }> = {}
  const off = db.subscribe('guests', (v) => (guests = (v as typeof guests) || {}))
  off()
  for (const [gid, g] of Object.entries(guests)) {
    if (g.teamId && !ids[g.teamId] && g.name !== 'Giulia Rossi') ids[g.teamId] = gid
    if (g.name === 'Giulia Rossi') me = gid
  }
  if (!me) return
  const uid = await db.uid()
  await db.update(`guests/${me}`, { uid, attending: 'si', rsvpAt: Date.now(), questionsPrompted: true })
  // anche gli altri ospiti in squadra hanno già il biglietto (servono per la vista "Altro ospite")
  const demoAns = [
    { ricordo: 'Ci siamo perse a Venezia cercando un bacaro', outfit: 'Dal baule della nonna', origine: 'Bergamo, dove la polenta è una religione', aneddoto: 'So recitare l’alfabeto al contrario in 10 secondi' },
    { ricordo: 'Karaoke fino alle 4 cantando Mina', outfit: 'Mercatino di Senigallia', origine: 'Napoli, il caffè più buono del mondo', aneddoto: 'Da piccola volevo fare la domatrice di leoni' },
    { ricordo: 'Abbiamo sbagliato treno e siamo finite a Chiasso', outfit: 'Prestito di mia sorella', origine: 'Torino, città magica', aneddoto: 'Ho vinto una gara di torte… con una torta comprata' },
    { ricordo: 'Il primo giorno di lavoro mi ha prestato una penna rosa', outfit: 'Vinted, ovviamente', origine: 'Cagliari, mare tutto l’anno', aneddoto: 'Ho stretto la mano a un ministro con il ketchup sulle dita' },
    { ricordo: 'Una torta bruciata a un compleanno', outfit: 'Costume di carnevale del 2009', origine: 'Lecce, barocco ovunque', aneddoto: 'Mi sono addormentata a un concerto in prima fila' },
    { ricordo: 'Abbiamo ballato sotto la pioggia a un concerto', outfit: 'Comprato apposta e mai più messo', origine: 'Trento, montagne e mele', aneddoto: 'Ho un gatto che si chiama Mozart e odia la musica' },
    { ricordo: 'Mi ha convinta a fare un corso di tango', outfit: 'Armadio di mia madre', origine: 'Palermo, arancine (non arancini)', aneddoto: 'Ho fatto la comparsa in un film e mi hanno tagliata' },
    { ricordo: 'Ci siamo vestite uguali per sbaglio', outfit: 'Fondo del cassetto', origine: 'Genova, focaccia a colazione', aneddoto: 'Colleziono cartoline di posti dove non sono mai stata' },
  ]
  let ai = 0
  for (const [gid, g] of Object.entries(guests))
    if (gid !== me && g.teamId) await db.update(`guests/${gid}`, { uid: 'demo-' + gid, attending: 'si', rsvpAt: Date.now(), questionsPrompted: true, emoji: (g as { emoji?: string }).emoji || '🎭', answers: { ...((g as { answers?: Record<string, string> }).answers || {}), ...demoAns[ai++ % demoAns.length] } })
  try {
    localStorage.setItem(MY_GUEST_KEY, me)
  } catch {
    /* niente */
  }
  await db.set('captains', { ...ids, ...(DEMO_MODE === 'capitano' ? { c1: me } : {}), ...(DEMO_MODE === 'scena' || DEMO_MODE === 'disegno' ? { c1: me } : {}) })
  await db.set('state/started', true)
  await db.set('state/teamsRevealed', true)
  if (DEMO_MODE === 'disegno' || DEMO_MODE === 'disegnatore') {
    // Il bozzetto in corso: ?demo=disegno = sono la capitana che indovina, ?demo=disegnatore = disegno io
    const byTeam: Record<string, string[]> = {}
    for (const [gid, g] of Object.entries(guests)) if (g.teamId && gid !== me) (byTeam[g.teamId] ||= []).push(gid)
    const roles: Record<string, { dict: string; draw: string }> = {}
    for (const [tid, list] of Object.entries(byTeam)) if (list.length) roles[tid] = { dict: list[0], draw: list[1] || list[0] }
    if (DEMO_MODE === 'disegnatore') roles.c1 = { dict: byTeam.c1?.[0] || me, draw: me }
    await db.set(DISEGNO_PATH, { rounds: DEMO_DISEGNO_ROUNDS, index: 1, phase: 'play', seconds: 120, endsAt: Date.now() + 120_000, roles: { 1: roles } })
    await db.set('state/activeGame', DISEGNO_GAME)
    return
  }
  if (DEMO_MODE === 'chi') {
    // Chi l'ha detto? in corso: qualche aneddoto finto e tutti con il biglietto ritirato
    const stories = ['Ho vinto una gara di karaoke cantando in giapponese', 'Da piccola volevo fare la domatrice di leoni', 'Una volta sono rimasta chiusa in un camerino per due ore', 'So fare il verso della gallina in modo imbarazzante', 'Ho incontrato un attore famoso in ascensore e non l’ho riconosciuto']
    const all: Record<string, Guest> = {}
    const off2 = db.subscribe('guests', (v) => Object.assign(all, (v as Record<string, Guest>) || {}))
    off2()
    let i = 0
    for (const [gid, g] of Object.entries(all)) {
      if (gid === me || !g.teamId) continue
      const story = stories[i++]
      await db.update(`guests/${gid}`, { uid: g.uid || 'demo-' + gid, ...(story ? { answers: { aneddoto: story } } : {}) })
      all[gid] = { ...g, uid: g.uid || 'demo-' + gid, ...(story ? { answers: { aneddoto: story } } : {}) }
    }
    all[me] = { ...all[me], uid }
    const authors = Object.entries(all).filter(([, g]) => g.answers?.aneddoto).map(([gid]) => gid)
    await db.set(CHI_PATH, { rounds: buildRounds(all, authors), index: 0, phase: 'play', seconds: 20, pts: 0.5, endsAt: Date.now() + 60_000 })
    await db.set('state/activeGame', CHI_GAME)
    return
  }
  if (DEMO_MODE === 'scena' || DEMO_MODE === 'attore') {
    // La scena muta in corso: ?demo=scena = sono la capitana che risponde, ?demo=attore = sono in scena
    const actors = { ...ids, ...(DEMO_MODE === 'attore' ? { c1: me } : {}) }
    await db.set(MIMO_PATH, { rounds: DEMO_MIMO_ROUNDS, index: 0, phase: 'play', seconds: 90, max: 6, endsAt: Date.now() + 90_000, actors: { 0: actors } })
    await db.set('state/activeGame', MIMO_GAME)
    return
  }
  await db.set(EMOJI_PATH, { rounds: DEMO_EMOJI_ROUNDS, index: 1, phase: 'play', seconds: 90, endsAt: Date.now() + 90_000 })
  await db.set('state/activeGame', EMOJI_GAME)
}
