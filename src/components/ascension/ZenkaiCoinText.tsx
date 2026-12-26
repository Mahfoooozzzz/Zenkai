import React, { useEffect, useRef } from 'react'
import { drawZenkai } from './zenkaiEffects'

// Canvas port of the app's ZenkaiCoinEffects.kt: same keyframes, textures and accents.
const ART: Record<string, [fill: string[], depth: string, rim: string, glow: string]> = {
  candy_jelly: [['#ffc1e3', '#ff4fa7', '#c2185b'], '#6a0f49', '#ffe3f2', '#ff4fa7'],
  dragon_hoard: [['#fff8c4', '#ffc83d', '#9a5b00', '#ffe082'], '#4e2a00', '#fff3c0', '#ff9800'],
  frost_throne: [['#ffffff', '#9be7ff', '#1976d2'], '#0a2a6b', '#e1f8ff', '#29b6f6'],
  blood_moon: [['#b71c1c', '#3a0008', '#120003'], '#000000', '#ff5252', '#d50000'],
  time_stop: [['#f5f0e1', '#c9a45c', '#5d4723'], '#24190a', '#ffe7b0', '#b08d57'],
  comic_impact: [['#ffff59', '#ffd600', '#ff6d00'], '#111111', '#ffffff', '#ff3d00'],
  phoenix: [['#fff59d', '#ff8f00', '#d50000'], '#4a0600', '#ffe0b2', '#ff3d00'],
  ukiyo_wave: [['#64b5f6', '#1565c0', '#0d1b52'], '#050a24', '#f5ebd3', '#1e88e5'],
  black_flash: [['#2a0006', '#000000'], '#7f0010', '#ff1744', '#ff1744'],
  kintsugi: [['#4a4a55', '#15151b', '#050507'], '#000000', '#d4af37', '#ffb300'],
  galaxy_core: [['#3d1a8f', '#12063a', '#2a0e5e'], '#08021c', '#c7b8ff', '#7c4dff'],
  divine_judgement: [['#ffffff', '#fff3c4', '#ffc107'], '#8d6200', '#ffffff', '#ffd54f'],
}
export const isCoinEffect = (id?: string | null) => !!id?.startsWith('te_coin_') && id.slice(8) in ART

const TAU = Math.PI * 2
type KF = [number, number]
function kf(p: number, ...k: KF[]) {
  const n = k.findIndex(([at]) => at >= p)
  if (n === 0) return k[0][1]
  if (n < 0) return k[k.length - 1][1]
  const [t0, v0] = k[n - 1], [t1, v1] = k[n]
  const x = (p - t0) / (t1 - t0)
  return v0 + (v1 - v0) * x * x * (3 - 2 * x)
}

type Glyph = { x: number; w: number }
type C = CanvasRenderingContext2D

function draw(c: C, art: C, fx: string, text: string, glyphs: Glyph[], w: number, h: number, size: number, dpr: number, t: number) {
  const [fill, depth, rim, glow] = ART[fx]
  const em = h, base = h / 2 + size * 0.35
  const p = (ms: number, lag = 0) => ((((t % ms) / ms - lag) % 1) + 1) % 1
  const path = (g: C, pts: number[][], color: string | CanvasGradient) => {
    g.beginPath(); pts.forEach(([x, y]) => g.lineTo(x, y)); g.closePath(); g.fillStyle = color; g.fill()
  }
  const line = (g: C, pts: number[][], color: string, width: number) => {
    g.beginPath(); pts.forEach(([x, y]) => g.lineTo(x, y)); g.strokeStyle = color; g.lineWidth = width; g.stroke()
  }
  const dot = (g: C, x: number, y: number, r: number, color: string | CanvasGradient) => {
    g.beginPath(); g.arc(x, y, Math.max(0, r), 0, TAU); g.fillStyle = color; g.fill()
  }
  const linear = (g: C, x0: number, y0: number, x1: number, y1: number, colors: string[]) => {
    const gr = g.createLinearGradient(x0, y0, x1, y1)
    colors.forEach((col, i) => gr.addColorStop(i / (colors.length - 1), col))
    return gr
  }
  const cloud = (g: C, x: number, y: number, r: number, color: string) => {
    const gr = g.createRadialGradient(x, y, 0, x, y, r)
    gr.addColorStop(0, color); gr.addColorStop(1, color.slice(0, 7) + '00')
    dot(g, x, y, r, gr)
  }
  const blade = (g: C, x0: number, y0: number, x1: number, y1: number, thick: number, color: string) => {
    const mx = (x0 + x1) / 2, my = (y0 + y1) / 2
    g.beginPath(); g.moveTo(x0, y0); g.quadraticCurveTo(mx, my - thick, x1, y1); g.quadraticCurveTo(mx, my + thick, x0, y0)
    g.fillStyle = color; g.fill()
  }
  const star = (x: number, y: number, r: number, color: string) => {
    if (r <= 0) return
    cloud(c, x, y, r, color.slice(0, 7) + '99')
    c.beginPath(); c.moveTo(x, y - r)
    for (const [a, b] of [[x + r, y], [x, y + r], [x - r, y], [x, y - r]]) c.quadraticCurveTo(x, y, a, b)
    c.fillStyle = color; c.fill()
  }

  // 1. the lettering (extrusion, rim, textured face), drawn once off-screen
  art.clearRect(-em, -em, w + em * 2, h + em * 2)
  art.globalCompositeOperation = 'source-over'
  art.fillStyle = depth
  for (let d = 4; d > 0; d--) art.fillText(text, d * em * 0.012, base + d * em * 0.022)
  art.strokeStyle = rim; art.lineWidth = em * 0.085; art.lineJoin = 'round'
  art.strokeText(text, 0, base)

  // face on a second layer so textures stay inside the letters
  const face = (art.canvas as any).face as C
  face.clearRect(-em, -em, w + em * 2, h + em * 2)
  face.globalCompositeOperation = 'source-over'
  face.fillStyle = linear(face, 0, em * 0.2, 0, h - em * 0.2, fill)
  face.fillText(text, 0, base)
  face.globalCompositeOperation = 'source-atop'

  const shine = (ms: number, color = '#ffffff') => {
    const x = -em * 2 + p(ms) * (w + em * 4)
    face.fillStyle = linear(face, x, 0, x + em * 0.7, em * 0.35, ['#ffffff00', color, '#ffffff00'])
    face.fillRect(-em, -em, w + em * 2, h + em * 2)
  }
  const bands = (color: string, y0: number, amp: number, ms: number) => {
    const pts = [[-em, h + em]]
    for (let x = -em; x <= w + em; x += em * 0.1) pts.push([x, y0 + Math.sin((x / em) * 4 + p(ms) * TAU) * amp])
    pts.push([w + em, h + em])
    path(face, pts, color)
  }
  switch (fx) {
    case 'candy_jelly':
      bands('#ffffff55', h * 0.68, em * 0.05, 1600)
      face.fillStyle = '#ffffff66'; face.fillRect(0, h * 0.24, w, em * 0.12)
      for (let i = 0; i < 10; i++) dot(face, w * ((i * 0.618) % 1), h * (1 - p(2600, i * 0.1)), em * 0.035, '#ffffffaa')
      break
    case 'dragon_hoard':
      for (let row = 0, y = h * 0.2; y < h; row++, y += em * 0.13)
        for (let x = row % 2 ? em * 0.11 : 0; x < w; x += em * 0.22) {
          face.beginPath(); face.ellipse(x + em * 0.11, y + em * 0.085, em * 0.11, em * 0.085, 0, 0, Math.PI)
          face.strokeStyle = '#7a430088'; face.lineWidth = em * 0.025; face.stroke()
        }
      shine(2400)
      break
    case 'frost_throne':
      for (let i = 0, x = 0; x < w; i++, x += em * 0.33) {
        const a = 0.2 + 0.3 * Math.abs(Math.sin(p(3000) * TAU + i))
        path(face, [[x, h * 0.2], [x + em * 0.4, h * 0.5], [x + em * 0.05, h * 0.85]], `rgba(255,255,255,${a})`)
      }
      shine(3200)
      break
    case 'blood_moon': {
      const y = h * kf(p(6000), [0, 1.3], [0.4, 0.45], [0.8, 0.45], [1, 1.3])
      cloud(face, w / 2, y, em * 1.3, '#ff6e40')
      dot(face, w / 2, y, em * 0.38, '#ff8a65')
      bands('#120003cc', h * 0.66, em * 0.07, 2600)
      break
    }
    case 'time_stop': {
      const turn = kf(p(4000), [0, 0], [0.55, 1], [1, 1]) * TAU
      for (let i = 0; i < 24; i++) {
        const a = turn + (i * TAU) / 24
        line(face, [[w / 2, h / 2], [w / 2 + Math.cos(a) * w, h / 2 + Math.sin(a) * w]], '#3e2c1077', em * 0.04)
      }
      shine(4000)
      break
    }
    case 'comic_impact':
      for (let row = 0, y = h * 0.35; y < h; row++, y += em * 0.1)
        for (let x = row % 2 ? em * 0.06 : 0; x < w; x += em * 0.12) dot(face, x, y, em * 0.045 * (y / h), '#d5000099')
      shine(1800)
      break
    case 'phoenix':
      for (let layer = 0; layer < 2; layer++)
        for (let i = 0, x = 0; x < w + em; i++, x += em * 0.3) {
          const top = h * (0.55 - 0.25 * Math.sin(p(900 + layer * 400) * TAU + i * 1.7) + layer * 0.15)
          face.beginPath(); face.moveTo(x - em * 0.25, h)
          face.quadraticCurveTo(x - em * 0.2, top + em * 0.2, x + em * 0.08, top)
          face.quadraticCurveTo(x, top + em * 0.3, x + em * 0.25, h)
          face.fillStyle = layer ? '#ffee58dd' : '#ff6d00cc'; face.fill()
        }
      break
    case 'ukiyo_wave':
      ;['#1976d2', '#0d47a1', '#08134a'].forEach((col, i) => {
        const y = h * (0.45 + i * 0.14)
        bands('#f5ebd3', y, em * 0.09, 2400 - i * 400)
        bands(col, y + em * 0.05, em * 0.09, 2400 - i * 400)
      })
      break
    case 'black_flash':
      for (let i = 0; i < 5; i++) {
        const x = w * p(700 + i * 130, i * 0.2)
        blade(face, x - em * 0.4, h, x + em * 0.4, 0, em * 0.12, '#ff174499')
      }
      break
    case 'kintsugi':
      for (let i = 0, x = em * 0.2; x < w; i++, x += em * 0.62) {
        const width = em * (0.025 + 0.02 * Math.max(0, Math.sin(p(2400) * TAU - i)))
        line(face, [[x, 0], [x - em * 0.16, h * 0.38], [x + em * 0.1, h * 0.55], [x - em * 0.08, h]], '#ffd54f', width)
        line(face, [[x + em * 0.1, h * 0.55], [x + em * 0.36, h * 0.68]], '#ffd54f', width)
      }
      shine(3000, '#ffecb3cc')
      break
    case 'galaxy_core':
      cloud(face, w * (0.3 + 0.2 * Math.sin(p(7000) * TAU)), h * 0.5, em, '#ff4da6')
      cloud(face, w * (0.7 + 0.2 * Math.cos(p(9000) * TAU)), h * 0.4, em, '#18e0ff')
      for (let i = 0; i < 40; i++) {
        const tw = Math.max(0, Math.sin(p(1800, i * 0.137) * TAU))
        dot(face, (w * i * 0.618 + p(12000) * w) % w, h * (0.15 + 0.7 * ((i * 0.381) % 1)), em * (0.012 + 0.025 * tw), '#ffffff')
      }
      break
    case 'divine_judgement':
      shine(1600); shine(2700, '#ffb300cc')
  }
  art.save(); art.setTransform(1, 0, 0, 1, 0, 0); art.drawImage(face.canvas, 0, 0); art.restore()

  // 2. glow, never clipped
  c.save()
  c.shadowColor = glow; c.shadowBlur = em * 0.5 * dpr
  c.globalAlpha = 0.55 + 0.25 * Math.sin(p(2400) * TAU)
  c.fillStyle = glow; c.fillText(text, 0, base)
  c.restore()

  // 3. each letter moves on its own keyframes
  glyphs.forEach((g, i) => {
    let y = 0, sx = 1, sy = 1, rot = 0, k: number
    switch (fx) {
      case 'candy_jelly':
        k = p(2200, i * 0.07)
        y = kf(k, [0, 0], [0.15, -0.22], [0.3, 0], [1, 0])
        sx = kf(k, [0, 1], [0.15, 0.9], [0.32, 1.18], [0.44, 0.95], [0.55, 1])
        sy = kf(k, [0, 1], [0.15, 1.12], [0.32, 0.82], [0.44, 1.06], [0.55, 1])
        break
      case 'comic_impact':
        k = p(3600, i * 0.045)
        sx = sy = kf(k, [0, 1.7], [0.08, 0.85], [0.14, 1.1], [0.2, 1], [1, 1])
        rot = kf(k, [0, -18], [0.1, 5], [0.2, 0])
        break
      case 'black_flash':
        k = p(2600)
        sx = sy = kf(k, [0, 1], [0.06, 1.22], [0.12, 0.94], [0.2, 1])
        rot = kf(k, [0, 0], [0.06, i % 2 ? 7 : -7], [0.2, 0])
        break
      case 'time_stop':
        rot = kf(p(4000, i * 0.03), [0, 0], [0.1, -8], [0.2, 8], [0.3, -8], [0.4, 8], [0.55, 0])
        break
      case 'blood_moon':
        y = kf(p(3000), [0, 0], [0.1, i % 2 ? 0.1 : -0.1], [0.35, 0])
        break
      case 'phoenix':
        k = p(2800, i * 0.08)
        sx = sy = kf(k, [0, 1], [0.1, 1.2], [0.25, 1])
        y = kf(k, [0, 0], [0.1, -0.14], [0.25, 0])
        break
      case 'kintsugi':
        break
      default:
        y = Math.sin(p(2600, i * 0.08) * TAU) * 0.06
    }
    const cx = g.x + g.w / 2
    c.save()
    c.translate(0, y * em)
    c.translate(cx, h / 2); c.rotate((rot * Math.PI) / 180); c.translate(-cx, -h / 2)
    c.translate(cx, base); c.scale(sx, sy); c.translate(-cx, -base)
    c.beginPath(); c.rect(g.x, -em, g.w, h + em * 2); c.clip()
    c.drawImage(art.canvas, -em, -em, w + em * 2, h + em * 2)
    c.restore()
  })

  // 4. accents
  const twinkles = (color: string, count = 6) => {
    for (let i = 0; i < count; i++)
      star(w * ((i * 0.618 + 0.05) % 1), h * (0.12 + 0.75 * ((i * 0.381) % 1)),
        em * 0.24 * kf(p(1700, i / count), [0, 0], [0.25, 1], [0.55, 0]), color)
  }
  switch (fx) {
    case 'candy_jelly': twinkles('#ffffff', 4); break
    case 'dragon_hoard': twinkles('#fff59d', 8); break
    case 'frost_throne':
      glyphs.forEach((g, i) => {
        const x = g.x + g.w * (i % 2 ? 0.65 : 0.35), len = em * (0.2 + (i % 3) * 0.09)
        path(c, [[x - em * 0.06, base], [x, base + len], [x + em * 0.06, base]], linear(c, 0, base, 0, base + len, ['#e1f8ff', '#29b6f633']))
      })
      twinkles('#e1f5fe')
      break
    case 'blood_moon': {
      const k = p(3000)
      if (k < 0.3) {
        c.globalAlpha = kf(k, [0, 1], [0.1, 1], [0.3, 0])
        blade(c, -em * 0.4, h * 0.8, -em * 0.4 + (w + em * 0.8) * kf(k, [0, 0], [0.08, 1]), h * 0.2, em * 0.14, '#ffffff')
        c.globalAlpha = 1
      }
      break
    }
    case 'time_stop': case 'kintsugi': twinkles('#ffe7b0', 3); break
    case 'comic_impact': case 'black_flash': {
      const black = fx === 'black_flash'
      const grow = kf(p(black ? 2600 : 3600), [0, 0], [0.1, 1], [0.3, 0])
      if (grow > 0) for (let i = 0; i < 10; i++) {
        const dx = Math.cos((i * TAU) / 10), dy = Math.sin((i * TAU) / 10)
        const x = w / 2 + dx * w * 0.56, y = h / 2 + dy * h * 0.55, len = em * (0.3 + (i % 3) * 0.15) * grow
        blade(c, x, y, x + dx * len, y + dy * len, em * 0.08 * grow, black ? '#ff1744' : '#ffffff')
      }
      break
    }
    case 'phoenix':
      for (let i = 0; i < 14; i++) {
        const k = p(1500, i / 14)
        star(w * ((i * 0.618) % 1) + Math.sin(k * TAU + i) * em * 0.15, h * 0.7 - k * h, em * 0.11 * (1 - k), '#ffab40')
      }
      break
    case 'ukiyo_wave': twinkles('#f5ebd3', 4); break
    case 'galaxy_core': twinkles('#d1c4ff', 7); break
    case 'divine_judgement': {
      const y = -em * 0.05 + Math.sin(p(2400) * TAU) * em * 0.04
      c.beginPath(); c.ellipse(w / 2, y, w * 0.25, em * 0.11, 0, 0, TAU)
      c.strokeStyle = linear(c, w * 0.25, 0, w * 0.75, 0, ['#ffb300', '#ffffff', '#ffb300']); c.lineWidth = em * 0.06; c.stroke()
      twinkles('#fff8e1', 9)
    }
  }
}

export function ZenkaiCoinText({ text, effectId, className, style, tint }: { text: string; effectId: string; tint?: string; className?: string; style?: React.CSSProperties }) {
  const span = useRef<HTMLSpanElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const el = span.current!, cv = canvas.current!
    const art = document.createElement('canvas'), face = document.createElement('canvas')
    const c = cv.getContext('2d')!, a = art.getContext('2d')!, f = face.getContext('2d')!
    ;(art as any).face = f
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches
    const Segmenter = (Intl as any).Segmenter
    let frame = 0, key = '', w = 0, h = 0, size = 0, dpr = 1, glyphs: Glyph[] = []

    const layout = () => {
      const s = getComputedStyle(el)
      h = el.offsetHeight
      size = parseFloat(s.fontSize)
      dpr = Math.min(devicePixelRatio || 1, 2)
      const next = [el.offsetWidth, h, s.font, dpr].join()
      if (next === key) return
      key = next
      const setup = (g: C) => {
        g.setTransform(dpr, 0, 0, dpr, h * dpr, h * dpr)
        g.font = `${s.fontStyle} ${s.fontWeight} ${s.fontSize} ${s.fontFamily}`
        ;(g as any).letterSpacing = s.letterSpacing === 'normal' ? '0px' : s.letterSpacing
      }
      a.font = `${s.fontStyle} ${s.fontWeight} ${s.fontSize} ${s.fontFamily}`
      ;(a as any).letterSpacing = s.letterSpacing === 'normal' ? '0px' : s.letterSpacing
      w = a.measureText(text).width
      for (const x of [cv, art, face]) { x.width = Math.ceil((w + h * 2) * dpr); x.height = Math.ceil(h * 3 * dpr) }
      ;[c, a, f].forEach(setup)
      Object.assign(cv.style, { left: `${-h}px`, top: `${-h}px`, width: `${w + h * 2}px`, height: `${h * 3}px` })
      // joined scripts must not be sliced into letters
      const parts: string[] = /[\u0590-\u109F]/.test(text) ? [text]
        : Segmenter ? Array.from(new Segmenter().segment(text), (x: any) => x.segment) : Array.from(text)
      let before = ''
      glyphs = parts.map((ch) => {
        const x = a.measureText(before).width
        before += ch
        return { x, w: a.measureText(before).width - x }
      })
    }
    const render = (t: number) => {
      layout()
      if (w > 0 && h > 0) {
        c.clearRect(-h, -h, w + h * 2, h * 3)
        if (isCoinEffect(effectId)) draw(c, a, effectId.slice(8), text, glyphs, w, h, size, dpr, still ? 1800 : t)
        else drawZenkai(c, a, effectId, text, glyphs, w, h, size, dpr, still ? 1800 : t, tint)
      }
      if (!still) frame = requestAnimationFrame(render)
    }
    // only animate while on screen
    const seen = new IntersectionObserver(([e]) => {
      cancelAnimationFrame(frame)
      if (e.isIntersecting) frame = requestAnimationFrame(render)
    })
    seen.observe(el)
    return () => { seen.disconnect(); cancelAnimationFrame(frame) }
  }, [text, effectId, tint, className, style?.fontFamily, style?.letterSpacing])

  return (
    <span ref={span} className={`relative inline-block select-none whitespace-nowrap ${(className || '').replace(/\btruncate\b/, '')}`} style={style}>
      <span style={{ color: 'transparent' }}>{text}</span>
      <canvas ref={canvas} aria-hidden className="pointer-events-none absolute max-w-none" />
    </span>
  )
}
