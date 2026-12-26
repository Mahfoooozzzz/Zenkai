import { LOOKS, LEVEL } from './zenkaiTables'

type C = CanvasRenderingContext2D
export type Glyph = { x: number; w: number }
export const styleKey = (id: string) => id.replace(/^te_/, '').replace('rgb_glitch', 'glitch')
export const isStandard = (id: string) => styleKey(id).replace(/_/g, '') in LOOKS
export const isLevel = (id: string) => styleKey(id) in LEVEL

const TAU = Math.PI * 2
const fr = (x: number) => ((x % 1) + 1) % 1
const rgba = (hex: string, a: number) => {
  const n = parseInt(hex.slice(1), 16)
  return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${Math.max(0, Math.min(1, a))})`
}
const rand = (seed: number) => () => fr(Math.sin(++seed * 12.9898) * 43758.5453)

export function drawZenkai(c: C, art: C, id: string, text: string, glyphs: Glyph[], w: number, h: number, size: number, dpr: number, t: number, tint?: string) {
  const em = h, base = h / 2 + size * 0.35, mx = w / 2, my = h / 2
  const p = (ms: number, lag = 0) => fr((t % ms) / ms - lag)
  const sin = (turn: number) => Math.sin(turn * TAU), cos = (turn: number) => Math.cos(turn * TAU)
  const wave = (ms: number) => 0.5 - 0.5 * cos(p(ms))
  const grad = (g: C, colors: string[], x0: number, y0: number, x1: number, y1: number) => {
    const gr = g.createLinearGradient(x0, y0, x1, y1)
    colors.forEach((col, i) => gr.addColorStop(i / (colors.length - 1), col))
    return gr
  }
  const line = (col: string | CanvasGradient, x0: number, y0: number, x1: number, y1: number, width = 0.05) => {
    c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1); c.strokeStyle = col; c.lineWidth = em * width; c.lineCap = 'round'; c.stroke()
  }
  const dot = (col: string | CanvasGradient, x: number, y: number, r: number) => {
    c.beginPath(); c.arc(x, y, Math.max(0, r), 0, TAU); c.fillStyle = col; c.fill()
  }
  const oval = (col: string, x: number, y: number, rx: number, ry: number, width: number, from = 0, to = 1) => {
    c.beginPath(); c.ellipse(x, y, Math.max(0, rx), Math.max(0, ry), 0, from * TAU, to * TAU); c.strokeStyle = col; c.lineWidth = em * width; c.stroke()
  }
  const poly = (pts: number[][]) => { c.beginPath(); pts.forEach(([x, y]) => c.lineTo(x, y)); c.closePath() }
  const write = (col: string | CanvasGradient, alpha = 1, dx = 0, dy = 0) => {
    c.save(); c.globalAlpha = Math.max(0, Math.min(1, alpha)); c.fillStyle = col; c.fillText(text, dx, base + dy); c.restore()
  }
  const bloom = (col: string, alpha: number, blur = 0.42) => {
    c.save(); c.shadowColor = col; c.shadowBlur = em * blur * dpr; c.globalAlpha = Math.max(0, Math.min(1, alpha)); c.fillStyle = col; c.fillText(text, 0, base); c.restore()
  }
  const clipped = (x: number, y: number, cw: number, ch: number, fn: () => void) => {
    c.save(); c.beginPath(); c.rect(x, y, cw, ch); c.clip(); fn(); c.restore()
  }
  // the face is built off-screen once, then stamped whole or letter by letter
  const build = (fill: string | CanvasGradient, rim?: string, rimWidth = 0.04) => {
    art.clearRect(-em, -em, w + em * 2, h * 3)
    art.lineJoin = 'round'
    if (rim) { art.strokeStyle = rim; art.lineWidth = em * rimWidth; art.strokeText(text, 0, base) }
    art.fillStyle = fill; art.fillText(text, 0, base)
  }
  const stamp = (alpha = 1) => { c.save(); c.globalAlpha *= Math.max(0, Math.min(1, alpha)); c.drawImage(art.canvas, -em, -em, w + em * 2, h * 3); c.restore() }
  type Pose = { x?: number; y?: number; sx?: number; sy?: number; rot?: number; a?: number }
  const letters = (pose: (i: number, cx: number) => Pose) => glyphs.forEach((g, i) => {
    const cx = g.x + g.w / 2, m = pose(i, cx)
    c.save()
    c.translate(cx + (m.x ?? 0), my + (m.y ?? 0) * em); c.rotate(((m.rot ?? 0) * Math.PI) / 180); c.scale(m.sx ?? 1, m.sy ?? 1); c.translate(-cx, -my)
    c.beginPath(); c.rect(g.x, -em, g.w, h * 3); c.clip(); stamp(m.a ?? 1); c.restore()
  })
  const sparkles = (col: string, count = 5) => {
    for (let i = 0; i < count; i++) {
      const clock = t + (i * 1900) / count, a = Math.sin(fr(clock / 1900) * Math.PI) ** 3
      const r = rand(Math.floor(clock / 1900) * 31 + i), x = r() * w, y = r() * h, len = em * 0.2 * a
      line(rgba(col, a), x - len, y, x + len, y, 0.035); line(rgba(col, a), x, y - len, x, y + len, 0.035)
    }
  }

  const key = styleKey(id)
  if (key in LEVEL) {
    const [A, B] = LEVEL[key]
    const brush = grad(c, [A, B, A], 0, 0, w, 0)
    build(brush)
    const full = () => { bloom(B, 0.5, 0.3); stamp() }
    switch (key) {
      case 'katana': {
        const q = p(3000), cut = q > 0.8 ? Math.sin((q - 0.8) * 5 * Math.PI) : 0
        for (const s of [1, -1]) {
          c.save(); c.translate(s * cut * em * 0.25, -s * cut * em * 0.06)
          poly([[-em, s > 0 ? -em : h + em], [w + em, s > 0 ? -em : h + em], [w + em, h * 0.3], [-em, h * 0.7]]); c.clip(); full(); c.restore()
        }
        if (q > 0.76 && q < 0.86) line(B, -em, h * 0.72, w + em, h * 0.28, 0.07)
        break
      }
      case 'shockwave':
        for (let i = 0; i < 3; i++) { const q = p(1800, i / 3); oval(rgba(B, 1 - q), mx, my, w * (0.2 + q * 0.6), h * (0.2 + q), 0.06 * (1 - q)) }
        full(); break
      case 'card_flip': letters((i) => { const q = p(3200, i * 0.05); return { sx: q < 0.3 ? cos(q / 0.3) : 1 } }); break
      case 'scanner': {
        const x = w * Math.min(1, p(3000) * 1.6)
        c.save(); c.globalAlpha = 0.6; c.strokeStyle = brush; c.lineWidth = em * 0.025; c.strokeText(text, 0, base); c.restore()
        clipped(-em, -em, x + em, h * 3, full)
        if (x < w) line(A, x, -em * 0.15, x, h + em * 0.15, 0.08)
        break
      }
      case 'tide': {
        c.strokeStyle = brush; c.lineWidth = em * 0.03; c.strokeText(text, 0, base)
        const level = h * (0.45 - 0.25 * sin(p(4000)))
        c.save(); const pts = [[0, h + em]]
        for (let i = 0; i <= 24; i++) pts.push([(w * i) / 24, level + Math.sin(i * 0.7 + p(1200) * TAU) * em * 0.1])
        pts.push([w, h + em]); poly(pts); c.clip(); full(); c.restore()
        break
      }
      case 'meteor_drop': letters((i) => { const k = Math.min(1, p(4000, i * 0.025) / 0.18); return { y: -(1 - k * k) * 1.5 } }); break
      case 'spin_wave': letters((i) => { const q = p(2800, i * 0.06); return { rot: q < 0.25 ? q * 1440 : 0 } }); break
      case 'dash': {
        const q = p(2200), v = q < 0.3 ? sin(q / 0.3) : 0
        for (let i = 4; i >= 1; i--) { c.save(); c.translate(-v * i * em * 0.18, 0); stamp((Math.abs(v) * 0.35) / i); c.restore() }
        c.translate(v * em * 0.15, 0); full(); break
      }
      case 'reflection':
        full()
        for (let i = 0; i < 6; i++) clipped(-em, h + i * h * 0.09, w + em * 2, h * 0.09, () => {
          c.translate(sin(p(1600) + i / TAU) * em * 0.06, h); c.scale(1, -0.55); c.translate(0, -h); stamp(0.4 - i * 0.06)
        })
        break
      case 'circuit':
        write(B, 0.35)
        c.save(); c.strokeStyle = brush; c.lineWidth = em * 0.045; c.setLineDash([em * 0.5, em * 0.3]); c.lineDashOffset = -p(900) * em * 0.8; c.strokeText(text, 0, base); c.restore()
        break
      case 'reroll':
        glyphs.forEach((g, i) => {
          const q = p(3600, i * 0.04), y = q < 0.2 ? fr((q / 0.2) * 3) : 0
          clipped(g.x, 0, g.w, h, () => { c.translate(0, (y > 0.5 ? y - 1 : y) * h * 2); stamp() })
        })
        break
      case 'spotlight': {
        write(B, 0.3)
        const x = mx + sin(p(3400)) * mx, gr = c.createRadialGradient(x, my, 0, x, my, em * 2)
        gr.addColorStop(0, A); gr.addColorStop(0.5, A); gr.addColorStop(1, rgba(A, 0)); write(gr); break
      }
      case 'shards': {
        const q = p(4000), gap = q < 0.2 ? 1 - q / 0.2 : q > 0.9 ? (q - 0.9) * 10 : 0
        for (let i = 0; i < 4; i++) {
          c.save(); c.translate((i % 2 ? 1 : -1) * gap * em * (1 + i * 0.3), 0)
          clipped(-em, (h * i) / 4, w + em * 2, h / 4, () => stamp(1 - gap)); c.restore()
        }
        break
      }
      case 'constellation': {
        full()
        const pts = Array.from({ length: 8 }, (_, i) => [(w * i) / 7, (i % 2 ? 0.25 : -0.05) * em + Math.sin(p(3000) * TAU + i) * em * 0.1])
        const lit = Math.floor(p(2400) * 8)
        pts.forEach(([x, y], i) => {
          if (i > 0 && i <= lit) line(rgba(B, 0.7), pts[i - 1][0], pts[i - 1][1], x, y, 0.025)
          dot(A, x, y, em * (i === lit ? 0.11 : 0.05))
        })
        break
      }
      case 'singularity': {
        oval(B, mx, my, w * 0.58, h * 0.6, 0.08, 0.5, 1)
        const q = p(3000), pull = q > 0.75 ? Math.sin((q - 0.75) * 4 * Math.PI) : 0
        letters((_, cx) => ({ x: (mx - cx) * pull * 0.3, sx: 1 - pull * 0.3, sy: 1 - pull * 0.3 }))
        oval(A, mx, my, w * 0.58, h * 0.6, 0.05, 0, 0.5)
        dot(A, mx + cos(p(1400)) * w * 0.58, my + sin(p(1400)) * h * 0.6, em * 0.1); break
      }
      case 'seraph': {
        const flap = sin(p(2200))
        for (const s of [-1, 1]) for (let i = 0; i < 5; i++) {
          const x = s < 0 ? -em * 0.15 : w + em * 0.15, y = h * 0.6
          line(i % 2 ? B : A, x, y, x + s * em * (1.3 - i * 0.15), y + em * (-0.6 + i * 0.22 - flap * 0.25), 0.09 - i * 0.01)
        }
        full(); break
      }
      case 'dragon': {
        const body = (front: boolean) => {
          for (let i = 0; i < 28; i++) {
            const q = p(4500, i * 0.009)
            if ((cos(q * 3) > 0) === front) dot(i ? rgba(B, 1 - i / 32) : A, mx + sin(q) * (mx + em * 0.5), my + sin(q * 3) * h * 0.55, em * (0.14 - i * 0.004))
          }
        }
        body(false); full(); body(true); break
      }
      case 'rune_circle': {
        const r = Math.max(h * 1.1, em * 1.4)
        c.save(); c.translate(mx, my); c.scale(1, 0.45); c.rotate(p(9000) * TAU)
        oval(B, 0, 0, r * 2, r * 2, 0.06); oval(B, 0, 0, r * 1.6, r * 1.6, 0.03)
        const at = (turn: number, len: number) => [cos(turn) * len, sin(turn) * len]
        for (let i = 0; i < 6; i++) { const a = at(i / 6, r * 1.6), b = at((i + 2) / 6, r * 1.6); line(rgba(B, 0.7), a[0], a[1], b[0], b[1], 0.03) }
        for (let i = 0; i < 24; i++) { const a = at(i / 24, r * 1.7), b = at(i / 24, r * 1.9); line(A, a[0], a[1], b[0], b[1], 0.06) }
        c.restore(); full(); break
      }
      case 'crown': {
        build(grad(art, [A, B], 0, 0, 0, h)); full()
        const y = sin(p(2400)) * em * 0.08, x = mx - em * 0.5
        poly([[0, 0], [0, -0.45], [0.25, -0.2], [0.5, -0.55], [0.75, -0.2], [1, -0.45], [1, 0]].map(([dx, dy]) => [x + dx * em, y + dy * em]))
        c.fillStyle = grad(c, [A, B], 0, y - em * 0.5, 0, y); c.fill()
        for (let i = -1; i <= 1; i++) dot('#ff0000', mx + i * em * 0.25, y - em * 0.1, em * 0.05)
        break
      }
      case 'domain': {
        const q = p(4200), open = Math.min(1, q / 0.15) * Math.min(1, (1 - q) / 0.08)
        if (open > 0.01) {
          c.save(); c.translate(mx, my); c.scale((mx + em) * open, h * open)
          const gr = c.createRadialGradient(0, 0, 0, 0, 0, 1)
          gr.addColorStop(0, '#000000'); gr.addColorStop(0.4, '#000000'); gr.addColorStop(0.75, rgba(B, 0.5)); gr.addColorStop(1, rgba(B, 0))
          dot(gr, 0, 0, 1); c.restore()
        }
        for (let i = 0; i < 10; i++) {
          const dx = cos(i / 10), dy = sin(i / 10), x = mx + dx * w * 0.55, y = my + dy * h * 0.8
          const kx = x + dx * em * 0.35 * open, ky = y + dy * em * 0.35 * open + ((i % 3) - 1) * em * 0.2 * open
          line(rgba(B, open), x, y, kx, ky); line(rgba(B, open), kx, ky, kx + dx * em * 0.35 * open, ky + dy * em * 0.35 * open, 0.025)
        }
        build(A); stamp()
      }
    }
    return
  }

  // ---- standard effects ----
  const k = key.replace(/_/g, '')
  const [colors, period, glow, vertical, glint] = LOOKS[k]
  const inside = (v: number, a: number, b: number) => v >= a && v <= b
  const flash = (k === 'thunderstorm' && (inside(p(4200), 0.12, 0.15) || inside(p(4200), 0.2, 0.22))) ||
    (k.startsWith('electric') && (inside(p(2600), 0.18, 0.21) || inside(p(2600), 0.55, 0.58)))
  let fill: string | CanvasGradient
  if (flash) fill = '#ffffff'
  else if (k === 'glitch' && tint) fill = tint
  else if (colors.length === 1) fill = colors[0]
  else if (!period) fill = vertical ? grad(art, colors, 0, 0, 0, h) : grad(art, colors, 0, 0, w, 0)
  else {
    const span = vertical ? h * 2 : Math.max(w, em * 6), start = p(period) * (vertical ? span : span + (h * h) / span)
    fill = art.createLinearGradient(vertical ? 0 : start, vertical ? start : 0, vertical ? 0 : start + span, vertical ? start + span : h)
    const loop = [...colors, colors[0]], n = colors.length
    // repeat the palette three times around the text so the sweep is seamless
    fill = art.createLinearGradient(vertical ? 0 : start - span, vertical ? start - span : 0, vertical ? 0 : start + span * 2, vertical ? start + span * 2 : h)
    for (let i = 0; i <= n * 3; i++) fill.addColorStop(i / (n * 3), loop[i % n])
  }
  const alpha = k === 'flicker' ? (inside(p(3200), 0.2, 0.23) || inside(p(3200), 0.72, 0.75) ? 0.55 : 1)
    : k === 'phantom' ? 0.72 + 0.28 * wave(3600) : k === 'fog' ? 0.82 + 0.18 * wave(4400) : 1

  // behind
  const echo = (col: string, ms: number, grow: number) => {
    const q = p(ms)
    c.save(); c.translate(mx, my); c.scale(1 + q * grow, 1 + q * grow * 2); c.translate(-mx, -my); write(col, (1 - q) * 0.35); c.restore()
  }
  const mist = (clock: number, ms: number, strength: number) => {
    const r = h * 1.3, x = -r + fr(clock / ms) * (w + r * 2), gr = c.createRadialGradient(x, my, 0, x, my, r)
    gr.addColorStop(0, rgba('#e2e8f0', strength)); gr.addColorStop(1, rgba('#e2e8f0', 0)); dot(gr, x, my, r)
  }
  if (k === 'heartbeat') echo('#ff2d55', 1500, 0.22)
  if (k === 'pulse' || k === 'astralmonarch') echo('#7c8cff', 2400, 0.14)
  if (k === 'phantom') for (let i = 0; i < 3; i++) write('#a78bfa', 0.2, sin(p(3000) + i / 3) * em * 0.22, -i * em * 0.04)
  if (k === 'matrix') for (let i = 0; i < 12; i++) {
    const x = (w * (i + 0.5)) / 12, ms = 1100 + (i % 4) * 260, y = -em + fr((t + i * 431) / ms) * (h + em * 2)
    line(grad(c, ['rgba(34,197,94,0)', 'rgba(34,197,94,0.6)'], 0, y - em, 0, y), x, y - em, x, y)
  }
  if (k === 'fog' || k === 'mistveil') mist(t, 9000, 0.32)

  c.save()
  const beat = (a: number, b: number) => (inside(p(1500), a, b) ? Math.sin(((p(1500) - a) / (b - a)) * Math.PI) : 0)
  const scale = k === 'pulse' ? 1 + 0.025 * wave(2400) : k === 'heartbeat' ? 1 + 0.06 * beat(0, 0.12) + 0.09 * beat(0.18, 0.32) : 1
  c.translate(mx, my); c.scale(scale, scale); c.translate(-mx, -my)

  const swing = (i: number, ms: number, lag: number) => sin(p(ms) - i * lag)
  const motion = (i: number): Pose | null => {
    switch (k) {
      case 'bounce': {
        const q = p(1600, i * 0.06), hop = q < 0.4 ? sin(q / 0.8) : 0, squash = q >= 0.4 && q <= 0.55 ? sin((q - 0.4) / 0.3) : 0
        return { y: -hop * 0.3, sy: 1 + hop * 0.1 - squash * 0.16 }
      }
      case 'flow': case 'aurora': case 'prism': case 'holographic': case 'sunset': case 'sakurafree':
        return { y: swing(i, 2600, 0.08) * 0.08 }
      case 'neonprism': case 'cyberwave': case 'synthwave': {
        const kick = Math.max(0, swing(i, 1800, 0.07)) ** 3
        return { y: -kick * 0.12, sy: 1 + kick * 0.12 }
      }
      case 'melt': case 'acid': { const s = Math.max(0, swing(i, 3200, 0.13)); return { sy: 1 + 0.14 * s, y: 0.04 * s } }
      case 'phantom': case 'fog': case 'mistveil': return { y: swing(i, 3800, 0.11) * 0.07, a: 0.75 + 0.25 * swing(i, 2900, 0.17) }
      case 'molten': case 'inferno': return { y: swing(i, 900, 0.19) * 0.025, sy: 1 + 0.06 * Math.max(0, swing(i, 700, 0.31)) }
      case 'flicker': case 'tokyo': { const q = fr(p(4200) + i * 0.137); return { a: inside(q, 0.9, 0.92) || inside(q, 0.95, 0.96) ? 0.25 : 1 } }
      case 'matrix': return { a: 0.65 + 0.35 * swing(i, 1400, 0.23) }
      case 'electric': case 'electricsurge': { const live = swing(i, 1300, 0.09) > 0.92; return { y: live ? -0.07 : 0, sy: live ? 1.08 : 1 } }
      default: return null
    }
  }
  if (glow) bloom(glow, (flash ? 0.9 : 0.4 + 0.3 * wave(3000)) * alpha)
  build(fill, k === 'eclipse' ? glow : undefined, 0.1)
  if (k === 'eclipse') { art.fillStyle = '#07070d'; art.fillText(text, 0, base) }
  if (glint) {
    const q = p(3400) / 0.4
    if (q < 1) {
      const band = em * 1.4, x = -band + q * (w + band * 2)
      art.fillStyle = grad(art, ['rgba(255,255,255,0)', 'rgba(255,255,255,0.85)', 'rgba(255,255,255,0)'], x, 0, x + band, h * 0.5)
      art.fillText(text, 0, base)
    }
  }
  const face = () => (motion(0) ? letters((i) => { const m = motion(i)!; return { ...m, a: alpha * (m.a ?? 1) } }) : stamp(alpha))
  if (k === 'glitch' && t % 3000 >= 2740) {
    const r = rand(Math.floor(t / 65)), shift = 1.4
    write('#ff2d6a', 0.7, -shift); write('#00e5ff', 0.7, shift)
    const top = r() * h * 0.65, bottom = top + h * (0.14 + r() * 0.16), dx = (r() - 0.5) * shift * 4
    clipped(-h, -h, w + h * 2, top + h, face)
    clipped(-h, top, w + h * 2, bottom - top, () => { c.translate(dx, 0); face() })
    clipped(-h, bottom, w + h * 2, h * 2 - bottom, face)
  } else face()
  c.restore()

  // in front
  const drift = (col: string, count: number, ms: number, rise: boolean, sway: number, r0: number, petal = false) => {
    for (let i = 0; i < count; i++) {
      const q = fr((t + (i * ms) / count) / ms), y = rise ? h * 0.9 - q * (h + em * 0.3) : q * (h + em * 0.4) - em * 0.1
      const x = w * fr(i * 0.618 + 0.07) + Math.sin((q * 2 + i * 0.3) * TAU) * em * sway, a = Math.sin(q * Math.PI) * 0.9, r = em * r0 * (0.6 + (i % 3) * 0.3)
      if (petal) { c.beginPath(); c.ellipse(x, y, r, r * 0.55, q * TAU + i, 0, TAU); c.fillStyle = rgba(col, a); c.fill() }
      else { dot(rgba(col, a * 0.3), x, y, r * 2.4); dot(rgba(col, a), x, y, r) }
    }
  }
  const bolts = (col: string) => {
    if (t % 1100 > 190) return
    const r = rand(Math.floor(t / 60)), s = rand(Math.floor(t / 1100)), y0 = s() > 0.5 ? h * 0.08 : h * 0.92, from = s() * w * 0.55
    let x = from, y = y0
    for (let i = 0; i < 7; i++) {
      const nx = from + (w * 0.45 * (i + 1)) / 7, ny = y0 + (r() - 0.5) * em * 0.45
      line(rgba(col, 0.35), x, y, nx, ny, 0.14); line('#ffffff', x, y, nx, ny, 0.035); x = nx; y = ny
    }
  }
  const orbit = (col: string, count: number, ms: number) => {
    for (let i = 0; i < count; i++) for (let j = 0; j < 6; j++) {
      const a = (p(ms) + i / count) * TAU - j * 0.09
      dot(rgba(col, (Math.sin(a) > 0 ? 1 : 0.35) * (1 - j / 6)), mx + Math.cos(a) * (mx + em * 0.3), my + Math.sin(a) * h * 0.48, em * 0.065 * (1 - j / 8))
    }
  }
  const extras: Record<string, () => void> = {
    shimmer: () => sparkles('#bae6fd'), gold: () => sparkles('#fde68a'), chrome: () => sparkles('#ffffff', 3),
    holographic: () => sparkles('#e9d5ff', 6), frost: () => sparkles('#e0f2fe', 4),
    frostbite: () => { sparkles('#bae6fd', 3); drift('#e0f2fe', 9, 3600, false, 0.2, 0.035) },
    molten: () => drift('#fb923c', 10, 2200, true, 0.15, 0.04),
    inferno: () => { drift('#f97316', 14, 1500, true, 0.22, 0.05); drift('#fde68a', 7, 1100, true, 0.1, 0.025) },
    acid: () => drift('#a3e635', 8, 2400, true, 0.08, 0.05), melt: () => drift('#e11d48', 6, 2600, false, 0, 0.05),
    sakura: () => drift('#fbcfe8', 4, 5200, false, 0.45, 0.09, true), sakurafree: () => drift('#f9a8d4', 5, 7000, false, 0.5, 0.09, true),
    blossomstorm: () => drift('#ffb7d1', 12, 3200, false, 0.7, 0.1, true),
    electric: () => bolts('#38bdf8'), electricsurge: () => { bolts('#00f0ff'); sparkles('#cffafe', 3) },
    thunderstorm: () => { bolts('#818cf8'); drift('#94a3b8', 8, 900, false, 0, 0.02) },
    starfall: () => {
      sparkles('#c7d2fe')
      for (let i = 0; i < 3; i++) {
        const q = fr((t + i * 800) / 2400), x = w * i * 0.33 + q * w * 0.5, y = -em * 0.2 + q * (h + em * 0.4), x0 = x - em * 0.7, y0 = y - em * 0.4
        line(grad(c, ['rgba(255,255,255,0)', rgba('#ffffff', Math.sin(q * Math.PI))], x0, y0, x, y), x0, y0, x, y, 0.045)
      }
    },
    supernova: () => {
      const q = p(2600)
      for (let i = 0; i < 14; i++) {
        const dx = cos(i / 14) * w * 0.6, dy = sin(i / 14) * h * 0.8, x = mx + dx * q, y = my + dy * q
        line(rgba('#fde68a', (1 - q) * 0.8), x, y, x + dx * 0.08, y + dy * 0.08, 0.04)
      }
    },
    eclipse: () => orbit('#fbbf24', 1, 3400), halo: () => orbit('#e0e7ff', 2, 4200),
    pulse: () => orbit('#a5b4fc', 3, 3800), astralmonarch: () => orbit('#a5b4fc', 3, 3800),
    mistveil: () => mist(t + 4000, 13000, 0.18),
  }
  extras[k]?.()
  if (k === 'cyberwave' || k === 'synthwave') {
    const x = p(1800) * w * 1.4 - w * 0.2
    line(grad(c, ['rgba(34,211,238,0)', '#22d3ee', '#e879f9', 'rgba(232,121,249,0)'], x - w * 0.3, 0, x + w * 0.3, 0), 0, h * 0.98, w, h * 0.98, 0.06)
  }
}
