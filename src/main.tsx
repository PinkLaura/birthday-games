import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App'
import ErrorBoundary from './ErrorBoundary'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>,
)

// Aggiornamento automatico: se è uscita una versione nuova, la pagina si ricarica da sola
// (quando non si sta scrivendo), così nessuno resta con la versione vecchia in cache.
const myScript = (document.querySelector('script[type="module"][src*="/assets/"]') as HTMLScriptElement | null)?.getAttribute('src')
async function checkUpdate() {
  if (!myScript || !location.hostname.endsWith('github.io')) return
  try {
    const html = await (await fetch(`${location.pathname}?check=${Date.now()}`, { cache: 'no-store' })).text()
    const m = html.match(/src="([^"]*\/assets\/index-[^"]+\.js)"/)
    if (!m || m[1] === myScript) return
    const typing = () => /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName || '')
    if (!typing()) location.reload()
  } catch {
    /* offline: riprova dopo */
  }
}
setInterval(checkUpdate, 90_000)
document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && checkUpdate())
