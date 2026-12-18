import { fmtPts, totals, useTeams, useValue, type PointEntry } from '../model'

// Podio finale: 2° a sinistra, 1° al centro più alto, 3° a destra; gli altri sotto.
export default function Podium({ myTeam, big, reveal }: { myTeam?: string | null; big?: boolean; reveal?: boolean }) {
  const teams = useTeams()
  const points = useValue<Record<string, PointEntry>>('points')
  const t = totals(points)
  const ranked = [...teams].sort((a, b) => (t[b[0]] || 0) - (t[a[0]] || 0))
  const top = ranked.slice(0, 3)
  const order = [top[1], top[0], top[2]].filter(Boolean)
  const rest = ranked.slice(3)
  return (
    <div className={`podium ${big ? 'big' : ''} ${reveal ? 'reveal' : ''}`}>
      <div className="podium-trophy" aria-hidden="true">🏆</div>
      <div className="podium-steps">
        {order.map(([id, team]) => {
          const pos = ranked.findIndex(([x]) => x === id) + 1
          return (
            <div key={id} className={`podium-col p${pos} ${id === myTeam ? 'mine' : ''}`} style={{ ['--team' as string]: team.color }}>
              <div className="podium-name">{team.name}</div>
              <div className="podium-pts">
                {fmtPts(t[id])} <small>pt</small>
              </div>
              <div className="podium-step">
                <span>{pos}°</span>
              </div>
            </div>
          )
        })}
      </div>
      {rest.length > 0 && (
        <ol className="poster-rank podium-rest" start={4}>
          {rest.map(([id, team], i) => (
            <li key={id} className={id === myTeam ? 'mine' : ''} style={{ ['--team' as string]: team.color }}>
              <span className="pos">{i + 4}°</span>
              <span className="name">{team.name}</span>
              <span className="pts">
                {fmtPts(t[id])}
                <small>pt</small>
              </span>
            </li>
          ))}
        </ol>
      )}
    </div>
  )
}
