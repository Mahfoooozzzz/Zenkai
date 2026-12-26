import { useEffect, useRef, useState, type ImgHTMLAttributes } from 'react'

let anilistCdnBlocked = false

function toProxyImg(src?: string): string | undefined {
  if (!src || src.startsWith('/') || src.startsWith('data:') || src.startsWith('blob:')) return src
  return `/api/img?url=${encodeURIComponent(src)}`
}

/** <img> that shows a skeleton until fully loaded, then fades in. Automatically falls back through /api/img if CDN DNS fails. */
export function Img({ src, className, style, onLoad, onError, ...p }: ImgHTMLAttributes<HTMLImageElement>) {
  const initialSrc = anilistCdnBlocked && src?.includes('anilist.co') ? toProxyImg(src) : src
  const [activeSrc, setActiveSrc] = useState(initialSrc)
  const [retried, setRetried] = useState(false)
  const [done, setDone] = useState(false)
  const el = useRef<HTMLImageElement>(null)

  useEffect(() => {
    const next = anilistCdnBlocked && src?.includes('anilist.co') ? toProxyImg(src) : src
    setActiveSrc(next)
    setRetried(false)
    setDone(!!el.current?.complete && !!el.current.naturalWidth)
  }, [src])

  return (
    <>
      {!done && <span aria-hidden className="skeleton absolute inset-0 rounded-[inherit]" />}
      <img
        ref={el}
        {...p}
        src={activeSrc}
        className={done ? `${className ?? ''} img-in` : className}
        style={done ? style : { ...style, opacity: 0 }}
        onLoad={(e) => (setDone(true), onLoad?.(e))}
        onError={(e) => {
          if (!retried && src && !src.startsWith('/') && !activeSrc?.startsWith('/api/img')) {
            if (src.includes('anilist.co')) anilistCdnBlocked = true
            setRetried(true)
            setActiveSrc(toProxyImg(src))
            return
          }
          setDone(true)
          onError?.(e)
        }}
      />
    </>
  )
}
