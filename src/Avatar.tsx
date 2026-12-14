import { useValue, type Guest } from './model'

// Foto di scena: la foto dell'ospite con un accessorio da circo sopra (un'emoji posizionata).
export interface Photo {
  data: string
  prop: string
}

export const PROPS: { e: string; label: string; pos: React.CSSProperties }[] = [
  { e: '🎩', label: 'Cilindro', pos: { top: '-30%', left: '50%', transform: 'translateX(-50%) rotate(-8deg)', fontSize: '62%' } },
  { e: '👑', label: 'Corona', pos: { top: '-26%', left: '50%', transform: 'translateX(-50%) rotate(6deg)', fontSize: '55%' } },
  { e: '🎀', label: 'Fiocco', pos: { top: '-12%', left: '-8%', transform: 'rotate(-20deg)', fontSize: '46%' } },
  { e: '🪶', label: 'Piuma', pos: { top: '-22%', right: '-6%', transform: 'rotate(20deg)', fontSize: '50%' } },
  { e: '🌹', label: 'Rosa', pos: { bottom: '-8%', right: '-8%', transform: 'rotate(-15deg)', fontSize: '42%' } },
  { e: '🎭', label: 'Maschere', pos: { bottom: '-10%', left: '-10%', transform: 'rotate(-12deg)', fontSize: '42%' } },
]

export const DEFAULT_EMOJIS = ['🎪', '🎩', '🤹', '🎭', '🦁', '🎠', '🪩', '✨']
export const randomEmoji = () => DEFAULT_EMOJIS[Math.floor(Math.random() * DEFAULT_EMOJIS.length)]

export function PhotoView({ data, prop, size }: { data: string; prop?: string; size: number }) {
  const p = PROPS.find((x) => x.e === prop)
  return (
    <span className="avatar" style={{ width: size, height: size, fontSize: size }}>
      <img src={data} alt="" />
      {p && (
        <span className="avatar-prop" style={p.pos} aria-hidden="true">
          {p.e}
        </span>
      )}
    </span>
  )
}

export default function Avatar({ id, guest, size = 40 }: { id: string; guest?: Guest | null; size?: number }) {
  const photo = useValue<Photo>(`photos/${id}`)
  if (photo?.data) return <PhotoView data={photo.data} prop={photo.prop} size={size} />
  return (
    <span className="avatar emoji" style={{ width: size, height: size, fontSize: size * 0.62 }} aria-hidden="true">
      {guest?.emoji || '🎪'}
    </span>
  )
}

// Rimpicciolisce e ritaglia al centro la foto sul telefono: circa 15 KB.
export async function shrinkPhoto(file: File, side = 220, quality = 0.7): Promise<string> {
  const url = URL.createObjectURL(file)
  try {
    const img = await new Promise<HTMLImageElement>((res, rej) => {
      const i = new Image()
      i.onload = () => res(i)
      i.onerror = rej
      i.src = url
    })
    const s = Math.min(img.naturalWidth, img.naturalHeight)
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = side
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(img, (img.naturalWidth - s) / 2, (img.naturalHeight - s) / 2, s, s, 0, 0, side, side)
    return canvas.toDataURL('image/jpeg', quality)
  } finally {
    URL.revokeObjectURL(url)
  }
}
