import { useConfig } from '../model'

export const Star = ({ size = 20 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
    <path d="M12 2l2.6 6.9H22l-6 4.6 2.3 7.2L12 16.3 5.7 20.7 8 13.5 2 8.9h7.4z" fill="#f2c14e" stroke="#1f0714" strokeWidth="1.2" />
  </svg>
)

export const Corner = ({ style }: { style: React.CSSProperties }) => (
  <svg width="26" height="26" viewBox="0 0 26 26" aria-hidden="true" className="poster-corner" style={style}>
    <path d="M2 24V8Q2 2 8 2H24M7 24V12Q7 7 12 7H24" fill="none" stroke="#1f0714" strokeWidth="2" />
    <circle cx="12" cy="12" r="2.5" fill="#c4005f" />
  </svg>
)

// La locandina: un manifesto da teatro-circo attaccato al muro con lo scotch.
export default function Poster() {
  const c = useConfig()
  const maps = c.address ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(c.address)}` : null
  return (
    <section className="poster-wrap" aria-label="Locandina della festa">
      <div className="poster">
        <div className="poster-frame">
          <Corner style={{ top: 4, left: 4 }} />
          <Corner style={{ top: 4, right: 4, transform: 'scaleX(-1)' }} />
          <Corner style={{ bottom: 4, left: 4, transform: 'scaleY(-1)' }} />
          <Corner style={{ bottom: 4, right: 4, transform: 'scale(-1,-1)' }} />
          <div className="poster-kicker">In cartellone</div>
          <div className="poster-title-row">
            <Star size={22} />
            <h2 className="poster-title">{c.eventName}</h2>
            <Star size={22} />
          </div>
          <div className="poster-date">{c.when}</div>
          <svg width="230" height="150" viewBox="0 0 230 150" aria-hidden="true" className="poster-stage">
            <path d="M8 148V30Q115 -8 222 30V148" fill="none" stroke="#1f0714" strokeWidth="3" />
            <path d="M14 34Q40 90 26 146H14z" fill="#c4005f" stroke="#1f0714" strokeWidth="2" />
            <path d="M216 34Q190 90 204 146H216z" fill="#c4005f" stroke="#1f0714" strokeWidth="2" />
            <path d="M14 30Q115 0 216 30Q190 44 162 34Q140 46 115 36Q90 46 68 34Q40 44 14 30z" fill="#c4005f" stroke="#1f0714" strokeWidth="2" />
            <path d="M115 40L70 148H160z" fill="#fff7e6" opacity="0.85" />
            <path d="M115 72q-6 0-6 6M115 72v6l-18 12h36l-18-12" fill="none" stroke="#1f0714" strokeWidth="2.5" strokeLinecap="round" />
            <path d="M104 90q-4 30-14 52h50q-10-22-14-52z" fill="#c4005f" stroke="#1f0714" strokeWidth="2" />
            <path d="M40 148h150" stroke="#1f0714" strokeWidth="3" />
          </svg>
          <dl className="poster-credits">
            <div>
              <dt>Costume di scena</dt>
              <dd>{c.theme}</dd>
            </div>
            <div>
              <dt>Dove</dt>
              <dd>
                {c.place && (
                  <>
                    {c.place}
                    <br />
                  </>
                )}
                {maps ? (
                  <a href={maps} target="_blank" rel="noreferrer">
                    {c.address}
                  </a>
                ) : (
                  'Da confermare'
                )}
              </dd>
            </div>
            {c.notes && (
              <div>
                <dt>Da sapere</dt>
                <dd>{c.notes}</dd>
              </div>
            )}
          </dl>
          <div className="poster-band">INGRESSO: UN CAPO MAI MESSO</div>
        </div>
      </div>
    </section>
  )
}
