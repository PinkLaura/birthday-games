import { useEffect, useMemo, useState } from 'react'
import { dbPromise, type Db } from './db'

export interface Team {
  name: string
  color: string
  order: number
}
export interface Guest {
  name: string
  teamId?: string | null
  // mondo come testo (es. "Lavoro"); il vecchio formato oggetto viene convertito dalla regia
  worlds?: string | Record<string, true>
  emoji?: string
  uid?: string
  joinedAt?: number
  fromList?: boolean
  needsBed?: boolean
  attending?: 'si' | 'no' | 'forse'
  notes?: string
  rsvpAt?: number
  answers?: Record<string, string>
  questionsPrompted?: boolean
  hasPhoto?: boolean
  // nome della squadra scelto dal capitano (la regia lo copia in teams/{id}/name)
  teamName?: string
  // missione "Chi è chi in sala": 3 risposte di altri ospiti, l'ospite sceglie l'autore
  sala?: { items: { author: string; key: string }[]; picks?: Record<string, string> }
}
export interface PointEntry {
  teamId: string
  pts: number
  reason: string
  ts: number
}
export interface Config {
  eventName: string
  tagline: string
  when: string
  place: string
  address: string
  theme: string
  notes: string
  directions: string
  parking: string
}

export const DEFAULT_CONFIG: Config = {
  eventName: 'Laura turns 29',
  tagline: 'Uno spettacolo di festa',
  when: 'Sabato 19 dicembre, dalle 19:00',
  place: '',
  address: 'Via Pace 130, Sesto San Giovanni',
  theme: 'Indossa quella cosa che hai nell’armadio e che non hai mai l’occasione di mettere. Stasera è la sua occasione: esprimiti.',
  notes: 'Non devi portare niente: ci saranno da mangiare e da bere. Porta il telefono carico, si gioca a squadre per tutta la sera.',
  directions: '',
  parking: '',
}

export const DEFAULT_TEAMS: Record<string, Team> = {
  c1: { name: 'Squadra 1', color: '#F2C14E', order: 0 },
  c2: { name: 'Squadra 2', color: '#2EC4B6', order: 1 },
  c3: { name: 'Squadra 3', color: '#A57BFF', order: 2 },
  c4: { name: 'Squadra 4', color: '#FF8A3D', order: 3 },
}

export const EMOJIS = ['👗', '👠', '🕶️', '🎩', '👑', '💄', '🧣', '👒', '🥻', '🩱', '🧤', '💎', '🪩', '🦩', '🍸', '✨']

let dbInstance: Db | null = null
dbPromise.then((d) => (dbInstance = d))

export function useDb(): Db | null {
  const [db, setDb] = useState<Db | null>(dbInstance)
  useEffect(() => {
    if (!db) dbPromise.then(setDb)
  }, [db])
  return db
}

export function useValue<T>(path: string): T | null | undefined {
  const db = useDb()
  const [value, setValue] = useState<T | null | undefined>(undefined)
  useEffect(() => {
    if (!db) return
    return db.subscribe(path, (v) => setValue(v as T | null))
  }, [db, path])
  return value
}

export function useTeams(): [string, Team][] {
  const teams = useValue<Record<string, Team>>('teams')
  return Object.entries(teams || DEFAULT_TEAMS).sort((a, b) => a[1].order - b[1].order)
}

export function useConfig(): Config {
  const c = useValue<Partial<Config>>('config')
  const merged = { ...DEFAULT_CONFIG, ...(c || {}) }
  // la festa è sabato 19 (il compleanno è il 20): una data vecchia salvata in regia non deve restare
  if (/20 dicembre/i.test(merged.when)) merged.when = DEFAULT_CONFIG.when
  return merged
}

// punti con eventuali decimali (Chi l'ha detto? dà frazioni di punto), scritti all'italiana
export const fmtPts = (n: number) => String(Math.round((n || 0) * 100) / 100).replace('.', ',')

// la regia può nascondere cartellone e punti a ospiti e proiettore (verso il finale)
// finale: telefoni e proiettore mostrano il podio
export const useFinale = () => !!useValue<boolean>('state/finale')
export const useBoardHidden = () => !!useValue<boolean>('state/boardHidden')

// Fine dei giochi: la regia scrive state/finaleCountdown (ora di partenza), telefoni e proiettore contano 15 secondi,
// poi la regia accende state/finale (podio). Ritorna i secondi che mancano, o null se non c'è conto alla rovescia.
export const FINALE_SECONDS = 15
// negli ultimi secondi il conto alla rovescia riempie lo schermo e blocca l'app; prima è una striscia piccola
export const FINALE_FULL_AT = 4
export function useFinaleCountdown(): number | null {
  const token = useValue<number>('state/finaleCountdown')
  const finale = useFinale()
  const [left, setLeft] = useState<number | null>(null)
  useEffect(() => {
    if (!token || finale) return setLeft(null)
    // orologi diversi: se lo scarto è strano si parte da 10
    const lag = (Date.now() - token) / 1000
    const start = Date.now() - (lag >= 0 && lag < FINALE_SECONDS ? lag * 1000 : 0)
    const tick = () => setLeft(Math.max(0, Math.ceil(FINALE_SECONDS - (Date.now() - start) / 1000)))
    tick()
    const t = setInterval(tick, 200)
    return () => clearInterval(t)
  }, [token, finale])
  return left
}

export function totals(points: Record<string, PointEntry> | null | undefined): Record<string, number> {
  const t: Record<string, number> = {}
  Object.values(points || {}).forEach((p) => (t[p.teamId] = (t[p.teamId] || 0) + p.pts))
  return t
}

/**
 * Propone una divisione in squadre che mescola i "mondi": ogni persona va nella
 * squadra dove ha meno persone dello stesso mondo, a parità nella più piccola.
 * Chi ha mondi più rari viene sistemato per primo.
 */
export interface TeamRules {
  apart: string[][] // in ogni gruppo: tutti in squadre diverse
  together: string[][] // in ogni gruppo: tutti nella stessa squadra
}

// Squadre equilibrate che mescolano i mondi e rispettano le regole "separati / insieme" (per nome).
// Prova tante combinazioni a caso e tiene la migliore; regole impossibili vengono violate il meno possibile.
export function proposeTeams(guests: Record<string, Guest>, teamIds: string[], rules: TeamRules = { apart: [], together: [] }): Record<string, string> {
  const key = (n: string) => n.trim().toLowerCase().replace(/\s+/g, ' ')
  const ids = Object.keys(guests)
  const byName: Record<string, string> = {}
  ids.forEach((id) => (byName[key(guests[id].name)] = id))
  // unità = persone che devono stare insieme
  const parent: Record<string, string> = Object.fromEntries(ids.map((id) => [id, id]))
  const find = (x: string): string => (parent[x] === x ? x : (parent[x] = find(parent[x])))
  for (const grp of rules.together) {
    const m = grp.map((n) => byName[key(n)]).filter(Boolean)
    m.slice(1).forEach((id) => (parent[find(id)] = find(m[0])))
  }
  const units: Record<string, string[]> = {}
  ids.forEach((id) => (units[find(id)] ||= []).push(id))
  const conflicts: Record<string, Set<string>> = Object.fromEntries(Object.keys(units).map((u) => [u, new Set<string>()]))
  for (const grp of rules.apart) {
    const us = [...new Set(grp.map((n) => byName[key(n)]).filter(Boolean).map(find))]
    us.forEach((u) => us.forEach((v) => u !== v && conflicts[u].add(v)))
  }
  let best: Record<string, string> = {}
  let bestCost = Infinity
  for (let attempt = 0; attempt < 300; attempt++) {
    const order = Object.keys(units)
      .map((u) => ({ u, k: -conflicts[u].size * 10 - units[u].length + Math.random() * 3 }))
      .sort((x, y) => x.k - y.k)
      .map((x) => x.u)
    const unitTeam: Record<string, string> = {}
    const size: Record<string, number> = Object.fromEntries(teamIds.map((t) => [t, 0]))
    const worldCount: Record<string, Record<string, number>> = Object.fromEntries(teamIds.map((t) => [t, {}]))
    let violations = 0
    for (const u of order) {
      const worlds = units[u].flatMap((id) => worldsOf(guests[id]))
      let pick = teamIds[0]
      let pickScore = Infinity
      for (const t of teamIds) {
        const clash = [...conflicts[u]].filter((v) => unitTeam[v] === t).length
        const overlap = worlds.reduce((n, w) => n + (worldCount[t][w] || 0), 0)
        const score = clash * 100000 + size[t] * 100 + overlap * 10 + Math.random()
        if (score < pickScore) {
          pickScore = score
          pick = t
        }
      }
      violations += [...conflicts[u]].filter((v) => unitTeam[v] === pick).length
      unitTeam[u] = pick
      size[pick] += units[u].length
      worlds.forEach((w) => (worldCount[pick][w] = (worldCount[pick][w] || 0) + 1))
    }
    const sizes = Object.values(size)
    const spread = Math.max(...sizes) - Math.min(...sizes)
    const sameWorld = Object.values(worldCount).reduce((n, wc) => n + Object.values(wc).reduce((m, c) => m + (c * (c - 1)) / 2, 0), 0)
    const cost = violations * 100000 + spread * 1000 + sameWorld
    if (cost < bestCost) {
      bestCost = cost
      best = Object.fromEntries(ids.map((id) => [id, unitTeam[find(id)]]))
    }
  }
  return best
}

// Squadra per chi ritira il biglietto senza averne una: la meno numerosa (contando chi viene),
// a parità quella con meno persone dello stesso mondo, così le squadre restano mescolate.
export function smallestTeam(guests: Record<string, Guest>, teamIds: string[], world?: string): string {
  const size: Record<string, number> = Object.fromEntries(teamIds.map((t) => [t, 0]))
  const same: Record<string, number> = Object.fromEntries(teamIds.map((t) => [t, 0]))
  Object.values(guests).forEach((g) => {
    if (!g.teamId || !(g.teamId in size) || g.attending === 'no' || g.attending === 'forse') return
    size[g.teamId]++
    if (world && worldsOf(g).includes(world)) same[g.teamId]++
  })
  return teamIds.reduce((a, b) => (size[b] < size[a] || (size[b] === size[a] && same[b] < same[a]) ? b : a))
}

export const guestUrl = () => `${location.origin}${location.pathname}#/`

export const ATTENDING_LABEL: Record<string, string> = { si: 'Ci sono', forse: 'Forse', no: 'Non ci sono' }

// Domande di "Chi è chi": le risposte servono per il gioco alla festa.
export const QUESTIONS: [string, string, string][] = [
  ['ricordo', 'Un ricordo buffo con Laura', 'Es. quella volta che ci siamo perse a…'],
  ['aneddoto', 'Un aneddoto o una curiosità su di te', 'Es. so recitare l’alfabeto al contrario'],
  ['outfit', 'Da dove arriva il tuo outfit per la festa?', 'Es. armadio della nonna, mercatino… Non lo sai ancora? Lascia vuoto e rispondi più avanti'],
  ['origine', 'Di dove sei? Raccontaci qualcosa di quel posto', 'Es. Bergamo, dove la polenta è una religione'],
]

// I mondi di Laura: servono per mescolare le squadre e per "Le vite di Laura".
export const WORLDS = ['Lavoro', 'Politica', 'Altro'] as const

// Ospiti validi soltanto: un nodo senza nome (resto di una modifica su un ospite cancellato) non deve rompere le pagine.
export function useGuests(): Record<string, Guest> | null | undefined {
  const raw = useValue<Record<string, Guest>>('guests')
  return useMemo(() => (raw ? Object.fromEntries(Object.entries(raw).filter(([, g]) => g && typeof g.name === 'string' && g.name.trim())) : raw), [raw])
}

// Mondi di un ospite, qualunque sia il formato salvato.
export function worldsOf(g: Guest): string[] {
  if (!g.worlds) return []
  return typeof g.worlds === 'string' ? [g.worlds] : Object.keys(g.worlds)
}

// Punti delle missioni (nome squadra, Chi è chi in sala) già conquistati ma non ancora registrati
// dalla regia: si contano subito nel cartellone, anche se la regia è chiusa. Quando la regia li
// registra (state/teamNamed, state/salaPaid) spariscono da qui e restano solo in `points`.
export const TEAM_NAME_POINTS = 1
export function usePointsWithMissions(): Record<string, PointEntry> | null | undefined {
  const raw = useValue<Record<string, PointEntry>>('points')
  const guests = useValue<Record<string, Guest>>('guests')
  const captains = useValue<Record<string, string>>('captains')
  const named = useValue<Record<string, boolean>>('state/teamNamed')
  const paid = useValue<Record<string, boolean>>('state/salaPaid')
  return useMemo(() => {
    if (raw === undefined) return raw
    const out: Record<string, PointEntry> = { ...(raw || {}) }
    if (!guests) return out
    for (const [tid, gid] of Object.entries(captains || {}))
      if (guests[gid]?.teamName?.trim() && !named?.[tid]) out[`pending-name-${tid}`] = { teamId: tid, pts: TEAM_NAME_POINTS, reason: 'Nome della squadra', ts: 0 } as PointEntry
    for (const [gid, g] of Object.entries(guests)) {
      if (!g?.teamId) continue
      const items = g.sala?.items || []
      for (const [i, pick] of Object.entries(g.sala?.picks || {})) {
        const k = `${gid}_${i}`
        if (paid?.[k] || !pick || pick !== items[Number(i)]?.author) continue
        out[`pending-sala-${k}`] = { teamId: g.teamId, pts: 1, reason: `Chi è chi in sala (${g.name})`, ts: 0 } as PointEntry
      }
    }
    return out
  }, [raw, guests, captains, named, paid])
}

// Timer libero sul proiettore (regia): state/screenTimer = istante di fine. Finito, il proiettore torna normale.
export function useScreenTimer(): number | null {
  const until = useValue<number>('state/screenTimer')
  const [now, setNow] = useState(Date.now())
  useEffect(() => {
    if (!until) return
    const t = setInterval(() => setNow(Date.now()), 250)
    return () => clearInterval(t)
  }, [until])
  if (!until || until <= now) return null
  return Math.ceil((until - now) / 1000)
}
