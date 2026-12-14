import Avatar from '../Avatar'
import type { Guest } from '../model'

// Persone di una squadra con la loro foto (o emoji): stessa griglia sul retro del cartellone e in regia.
export function teamMembers(guests: Record<string, Guest>, teamId: string) {
  return Object.entries(guests)
    .filter(([, g]) => g.teamId === teamId && g.attending !== 'no' && g.attending !== 'forse')
    .sort((a, b) => Number(!!b[1].uid) - Number(!!a[1].uid) || a[1].name.localeCompare(b[1].name))
}

export default function TeamMembers({ guests, teamId, me, size = 56 }: { guests: Record<string, Guest>; teamId: string; me?: string; size?: number }) {
  const list = teamMembers(guests, teamId)
  if (!list.length) return <p className="muted">Ancora nessuno.</p>
  return (
    <ul className="team-faces">
      {list.map(([gid, g]) => (
        <li key={gid} className={`${gid === me ? 'me' : ''} ${g.uid ? '' : 'no-ticket'}`}>
          <Avatar id={gid} guest={g} size={size} />
          <span className="face-name">{g.name}</span>
        </li>
      ))}
    </ul>
  )
}
