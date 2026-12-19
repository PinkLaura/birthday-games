import { useEffect, useState } from 'react'
import { dbPromise } from './db'
import { seedDemo, seedLiveGame } from './demo'
import { DEMO_MODE, EMBED } from './db'
import SplitView from './views/SplitView'
import Curtains from './Curtains'
import GuestView from './views/Guest'
import HostView from './views/Host'
import ScreenView from './views/Screen'
import { FinaleBanner } from './views/FinaleCountdown'
import FitScreen from './views/FitScreen'

function useHash() {
  const [hash, setHash] = useState(location.hash)
  useEffect(() => {
    const on = () => setHash(location.hash)
    window.addEventListener('hashchange', on)
    return () => window.removeEventListener('hashchange', on)
  }, [])
  return hash.replace(/^#\/?/, '')
}

export default function App() {
  const route = useHash()
  const [demo, setDemo] = useState(false)
  const [menu, setMenu] = useState(false)
  useEffect(() => {
    dbPromise.then((db) => {
      if (db.mode === 'locale' && EMBED) setDemo(true)
      else if (db.mode === 'locale') seedDemo(db).then(() => seedLiveGame(db)).then(() => setDemo(true))
    })
  }, [])
  const isHost = route.startsWith('regia')
  const isSplit = route.startsWith('tutto')
  const view = isSplit ? (
    <SplitView />
  ) : (
    <>
      {!isHost && !DEMO_MODE && !EMBED && <Curtains key={route.startsWith('schermo') ? 's' : 'g'} />}
      {route.startsWith('schermo') ? <FitScreen><ScreenView /></FitScreen> : isHost ? <HostView /> : <GuestView />}
      {!isHost && <FinaleBanner />}
    </>
  )
  if (DEMO_MODE && !demo) return null
  if (!demo || EMBED || isSplit) return view
  const tabs: [string, string][] = [['', 'Telefono ospite'], ['schermo', 'Proiettore'], ['regia', 'Regia']]
  const current = route.startsWith('schermo') ? 'schermo' : route.startsWith('regia') ? 'regia' : ''
  return (
    <>
      <nav className={`demo-fab ${menu ? 'open' : ''}`} aria-label="Anteprima demo">
        {menu && (
          <div className="demo-menu">
            <span>Anteprima demo</span>
            {tabs.map(([r, label]) => (
              <button key={r} className={current === r ? 'on' : ''} onClick={() => { location.hash = '/' + r; setMenu(false) }}>
                {label}
              </button>
            ))}
            <button onClick={() => { try { localStorage.clear() } catch { /* */ } location.hash = '/'; location.reload() }}>Ricomincia</button>
          </div>
        )}
        <button className="demo-toggle" aria-expanded={menu} onClick={() => setMenu(!menu)}>
          {menu ? '✕' : 'Demo'}
        </button>
      </nav>
      {view}
    </>
  )
}
