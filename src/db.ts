// Strato dati: Firebase Realtime Database quando c'è la configurazione,
// altrimenti una "demo locale" (localStorage + BroadcastChannel) che funziona
// tra schede dello stesso browser. Così l'app si prova anche senza Firebase.
import { firebaseConfig } from './firebaseConfig'

// ?demo=capitano / ?demo=squadra (film muto), ?demo=scena / ?demo=attore (scena muta): anteprima con un gioco in corso, anche sul sito online (dati finti, solo in questo browser).
export const DEMO_MODE = new URLSearchParams(location.search).get('demo')

// ?embed=1: pagina dentro la vista completa (#/tutto): non azzera la demo e non mostra sipario né tasto Demo
export const EMBED = new URLSearchParams(location.search).has('embed')

// ?as=<id> (solo dentro la vista completa): mostra l'app come la vede quell'ospite
export const AS_GUEST = EMBED ? new URLSearchParams(location.search).get('as') : null

// Ogni scheda demo ha i suoi dati: aprire un altro link demo non cancella quelli di una scheda già aperta.
// La vista completa passa il suo ?sid= ai riquadri, così condividono la stessa demo.
export const DEMO_SID = DEMO_MODE ? new URLSearchParams(location.search).get('sid') || Math.random().toString(36).slice(2, 8) : ''
const DEMO_SUFFIX = DEMO_MODE ? '-' + DEMO_MODE + '-' + DEMO_SID : ''

export const MY_GUEST_KEY = 'compleanno-my-guest-v2' + DEMO_SUFFIX

type Listener = (value: unknown) => void

export interface Db {
  mode: 'firebase' | 'locale'
  uid: () => Promise<string>
  subscribe: (path: string, cb: Listener) => () => void
  set: (path: string, value: unknown) => Promise<void>
  update: (path: string, values: Record<string, unknown>) => Promise<void>
  push: (path: string, value: unknown) => Promise<string>
  remove: (path: string) => Promise<void>
  canRead: (path: string) => Promise<boolean>
  // Scrive true in path solo se non c'era già: vero per un solo client in assoluto.
  claimOnce: (path: string) => Promise<boolean>
  // Crea il nodo solo se non esiste (transazione): due regie insieme non fanno doppioni.
  createIfMissing: (path: string, value: unknown) => Promise<void>
}

const split = (path: string) => path.split('/').filter(Boolean)

function newId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8)
}

function createLocalDb(): Db {
  const KEY = 'compleanno-demo-db-v3' + DEMO_SUFFIX
  if (DEMO_MODE && !EMBED) {
    try {
      // pulizia: se si sono accumulate tante demo vecchie, si tengono solo le ultime
      const old = Object.keys(localStorage).filter((k) => k.startsWith('compleanno-demo-db-v3-'))
      if (old.length > 12) old.slice(0, old.length - 6).forEach((k) => localStorage.removeItem(k))
      localStorage.removeItem(KEY)
    } catch {
      /* niente */
    }
  }
  const channel = 'BroadcastChannel' in window ? new BroadcastChannel(KEY) : null
  const listeners = new Set<{ path: string; cb: Listener }>()

  let memory: Record<string, unknown> | null = null
  const load = (): Record<string, unknown> => {
    if (memory) return JSON.parse(JSON.stringify(memory))
    try {
      return JSON.parse(localStorage.getItem(KEY) || '{}')
    } catch {
      return {}
    }
  }
  const get = (tree: unknown, path: string): unknown => {
    let node = tree
    for (const k of split(path)) {
      if (node && typeof node === 'object') node = (node as Record<string, unknown>)[k]
      else return null
    }
    return node ?? null
  }
  const write = (tree: Record<string, unknown>, path: string, value: unknown) => {
    const keys = split(path)
    let node: Record<string, unknown> = tree
    keys.slice(0, -1).forEach((k) => {
      if (!node[k] || typeof node[k] !== 'object') node[k] = {}
      node = node[k] as Record<string, unknown>
    })
    const last = keys[keys.length - 1]
    if (value === null || value === undefined) delete node[last]
    else node[last] = JSON.parse(JSON.stringify(value))
  }
  const notify = () => {
    const tree = load()
    listeners.forEach((l) => l.cb(get(tree, l.path)))
  }
  const commit = (fn: (tree: Record<string, unknown>) => void) => {
    const tree = load()
    fn(tree)
    try {
      localStorage.setItem(KEY, JSON.stringify(tree))
    } catch {
      memory = tree
    }
    notify()
    channel?.postMessage('changed')
  }
  channel?.addEventListener('message', notify)
  window.addEventListener('storage', (e) => e.key === KEY && notify())

  return {
    mode: 'locale',
    uid: async () => {
      try {
        let id = sessionStorage.getItem('demo-uid')
        if (!id) {
          id = 'u' + newId()
          sessionStorage.setItem('demo-uid', id)
        }
        return id
      } catch {
        return 'u-demo'
      }
    },
    subscribe: (path, cb) => {
      const l = { path, cb }
      listeners.add(l)
      cb(get(load(), path))
      return () => listeners.delete(l)
    },
    set: async (path, value) => commit((t) => write(t, path, value)),
    update: async (path, values) =>
      commit((t) => Object.entries(values).forEach(([k, v]) => write(t, `${path}/${k}`, v))),
    push: async (path, value) => {
      const id = newId()
      commit((t) => write(t, `${path}/${id}`, value))
      return id
    },
    remove: async (path) => commit((t) => write(t, path, null)),
    canRead: async () => true,
    createIfMissing: async (path, value) =>
      commit((t) => {
        if (!get(t, path)) write(t, path, value)
      }),
    claimOnce: async (path) => {
      let won = false
      commit((t) => {
        if (get(t, path)) return
        write(t, path, true)
        won = true
      })
      return won
    },
  }
}

async function createFirebaseDb(): Promise<Db> {
  const { initializeApp } = await import('firebase/app')
  const fdb = await import('firebase/database')
  const fauth = await import('firebase/auth')
  const app = initializeApp(firebaseConfig!)
  const database = fdb.getDatabase(app)
  // Persistenza a cascata: alcuni browser dentro le app (WhatsApp, Instagram) o in
  // navigazione privata bloccano IndexedDB; in quel caso si ripiega sulla memoria.
  let auth: import('firebase/auth').Auth
  try {
    auth = fauth.initializeAuth(app, {
      persistence: [fauth.indexedDBLocalPersistence, fauth.browserLocalPersistence, fauth.inMemoryPersistence],
    })
  } catch {
    auth = fauth.getAuth(app)
  }
  const ready = new Promise<string>((resolve, reject) => {
    fauth.onAuthStateChanged(
      auth,
      (user) => {
        if (user) resolve(user.uid)
        else fauth.signInAnonymously(auth).catch(reject)
      },
      reject,
    )
  })
  ready.catch((e) => console.error('Accesso anonimo non riuscito', e))
  const r = (p: string) => fdb.ref(database, p)
  return {
    mode: 'firebase',
    uid: () => ready,
    subscribe: (path, cb) => {
      let off = () => {}
      let cancelled = false
      ready.then(() => {
        if (!cancelled) off = fdb.onValue(r(path), (snap) => cb(snap.val()), () => cb(null))
      })
      return () => {
        cancelled = true
        off()
      }
    },
    set: async (path, value) => {
      await ready
      await fdb.set(r(path), value)
    },
    update: async (path, values) => {
      await ready
      await fdb.update(r(path), values)
    },
    push: async (path, value) => {
      await ready
      const n = fdb.push(r(path))
      await fdb.set(n, value)
      return n.key!
    },
    remove: async (path) => {
      await ready
      await fdb.remove(r(path))
    },
    createIfMissing: async (path, value) => {
      await ready
      await fdb.runTransaction(r(path), (cur) => (cur ? undefined : value), { applyLocally: false })
    },
    claimOnce: async (path) => {
      await ready
      const res = await fdb.runTransaction(r(path), (cur) => (cur ? undefined : true), { applyLocally: false })
      return res.committed
    },
    canRead: async (path) => {
      await ready
      try {
        await fdb.get(r(path))
        return true
      } catch {
        return false
      }
    },
  }
}

export const dbPromise: Promise<Db> = firebaseConfig && !DEMO_MODE ? createFirebaseDb() : Promise.resolve(createLocalDb())
