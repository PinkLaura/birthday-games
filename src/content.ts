import { useDb, useValue } from './model'
import type { EmojiRound } from './games/emoji'
import type { MimoRound } from './games/mimo'
import type { DisegnoRound } from './games/disegno'
import { DEMO_EMOJI_ROUNDS } from './games/emoji'
import { DEMO_MIMO_ROUNDS } from './games/mimo'
import { DEMO_DISEGNO_ROUNDS } from './games/disegno'

// Contenuti privati (lista invitati, testi e soluzioni dei giochi): stanno SOLO nel database,
// nel nodo "content" che legge solo la regia. Il codice è pubblico su GitHub: qui niente nomi né soluzioni.
export interface GuestContent {
  list?: string[]
  worlds?: Record<string, string>
  restore?: string[]
  renames?: Record<string, string>
  presetNo?: string[]
  presetForse?: string[]
  presetForse2?: string[]
  presetSi?: string[]
  teamRules?: { apart: string[][]; together: string[][] }
}
export interface Content {
  guests?: GuestContent
  emoji?: EmojiRound[]
  mimo?: MimoRound[]
  disegno?: DisegnoRound[]
}

// funzione (non costante) per evitare problemi di ordine di caricamento tra i file dei giochi
let demo: Content | null = null
export const demoContent = (): Content =>
  (demo ||= { guests: { list: [], teamRules: { apart: [], together: [] } }, emoji: DEMO_EMOJI_ROUNDS, mimo: DEMO_MIMO_ROUNDS, disegno: DEMO_DISEGNO_ROUNDS })

// undefined = sto caricando, null = non ancora caricati (vanno importati da Impostazioni)
export function useContent(): Content | null | undefined {
  const db = useDb()
  const c = useValue<Content>('content')
  if (db?.mode === 'locale') return demoContent()
  return c
}

export const EMPTY_RULES = { apart: [] as string[][], together: [] as string[][] }
