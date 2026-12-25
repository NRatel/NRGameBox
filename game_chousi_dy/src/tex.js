// 程序绘制的线材贴图：描边、线体捻纹、针脚、结、碎屑。
export const INK = '#3a1230'
export const PAL = {
  red: { base: '#e3262b', dark: '#a50f2b', light: '#ff6a58' }, blue: { base: '#3f9ee6', dark: '#1d62b0', light: '#8fd0ff' },
  yellow: { base: '#f3b52c', dark: '#bd7414', light: '#ffe07a' }, hemp: { base: '#cc8f4c', dark: '#8c5429', light: '#efc486' },
  silk: { base: '#f3ecdc', dark: '#b9adb8', light: '#ffffff' }, wire: { base: '#93a2b5', dark: '#55627a', light: '#dfe8f2' },
}
const R = 2
function make(tm, key, w, h, draw) {
  if (tm.exists(key)) return
  const c = document.createElement('canvas'); c.width = w * R; c.height = h * R; const g = c.getContext('2d'); g.scale(R, R); draw(g, w, h); tm.addCanvas(key, c)
}
const rr = (g, x, y, w, h, r) => { g.beginPath(); g.roundRect(x, y, w, h, r) }
export const SEG = 14
export function buildTextures(tm, images) {
  make(tm, 'ink', SEG + 16, 26, (g, w, h) => { g.fillStyle = INK; rr(g, 0, 0, w, h, h / 2); g.fill() })
  for (const k in PAL) {
    const p = PAL[k]
    make(tm, 'seg_' + k, SEG + 8, 16, (g, w, h) => {
      g.fillStyle = p.base; rr(g, 0, 0, w, h, h / 2); g.fill()
      g.fillStyle = p.dark; g.globalAlpha = 0.55; rr(g, 0, h * 0.72, w, h * 0.28, 3); g.fill(); g.globalAlpha = 1
      g.strokeStyle = p.dark; g.lineWidth = 2; g.beginPath(); g.moveTo(w / 2 - 5, h - 2); g.quadraticCurveTo(w / 2, h / 2, w / 2 + 5, 2); g.stroke()
      g.strokeStyle = p.light; g.lineWidth = 2.4; g.lineCap = 'round'; g.beginPath(); g.moveTo(4, 5); g.lineTo(w / 2 - 1, 4.5); g.stroke()
    })
    make(tm, 'cell_' + k, 48, 48, (g, w, h) => { g.fillStyle = p.dark; rr(g, 0, 0, w, h, 10); g.fill() })
    make(tm, 'vee_' + k, 48, 60, (g, w) => {
      for (const s of [-1, 1]) {
        g.save(); g.translate(w / 2 + s * 11, 29); g.rotate(s * 0.42); g.fillStyle = p.base; g.beginPath(); g.ellipse(0, 0, 10.5, 25, 0, 0, 7); g.fill()
        g.strokeStyle = p.dark; g.lineWidth = 2; g.stroke(); g.strokeStyle = p.light; g.lineWidth = 3.4; g.lineCap = 'round'; g.globalAlpha = 0.85; g.beginPath(); g.moveTo(-3, -14); g.quadraticCurveTo(-5, -4, -3, 4); g.stroke(); g.restore()
      }
    })
    make(tm, 'link_' + k, 56, 56, (g, w, h) => {
      const path = () => { g.beginPath(); g.moveTo(w / 2, 5); g.lineTo(w - 5, h / 2); g.lineTo(w / 2, h - 5); g.lineTo(5, h / 2); g.closePath() }
      g.lineJoin = 'round'; g.strokeStyle = INK; g.lineWidth = 10; path(); g.stroke(); g.strokeStyle = p.base; g.lineWidth = 5.5; path(); g.stroke()
      g.strokeStyle = p.light; g.lineWidth = 2; g.beginPath(); g.moveTo(9, h / 2 - 3); g.lineTo(w / 2 - 2, 8); g.stroke()
    })
    make(tm, 'knot_' + k, 76, 76, g => {
      g.translate(6, 7)
      const loop = (x, y, a) => { g.save(); g.translate(x, y); g.rotate(a); g.beginPath(); g.ellipse(0, 0, 19, 11, 0, 0, 7); g.restore() }
      const L = [[20, 22, 0.7], [44, 22, -0.7], [32, 40, 0]]
      g.strokeStyle = '#fff3dc'; g.lineWidth = 23; for (const l of L) { loop(...l); g.stroke() }
      g.strokeStyle = INK; g.lineWidth = 17; for (const l of L) { loop(...l); g.stroke() }
      for (const l of L) { g.strokeStyle = INK; g.lineWidth = 13; loop(...l); g.stroke(); g.strokeStyle = k === 'silk' ? p.base : p.light; g.lineWidth = 9; loop(...l); g.stroke(); g.strokeStyle = '#fff3dc'; g.lineWidth = 2.2; loop(...l); g.stroke() }
    })
    make(tm, 'lint_' + k, 16, 8, g => { g.strokeStyle = p.base; g.lineWidth = 4; g.lineCap = 'round'; g.beginPath(); g.moveTo(3, 5); g.quadraticCurveTo(8, 0, 13, 5); g.stroke() })
    ball(tm, 'ball_' + k, images.yarnball, p)
  }
  basketFront(tm, images.basket)
  make(tm, 'dust', 32, 32, g => { g.fillStyle = '#fff3dc'; g.beginPath(); g.arc(16, 16, 14, 0, 7); g.fill() })
  make(tm, 'burst', 260, 260, (g, w) => { g.strokeStyle = '#fff3dc'; g.lineCap = 'round'; for (let i = 0; i < 14; i++) { const a = i / 14 * 6.283, q = i % 2 ? 92 : 80; g.lineWidth = i % 2 ? 7 : 10; g.beginPath(); g.moveTo(w / 2 + Math.cos(a) * q, w / 2 + Math.sin(a) * q); g.lineTo(w / 2 + Math.cos(a) * 118, w / 2 + Math.sin(a) * 118); g.stroke() } })
  make(tm, 'shadow', 128, 32, g => { g.fillStyle = 'rgba(40,8,32,.30)'; g.beginPath(); g.ellipse(64, 16, 62, 14, 0, 0, 7); g.fill() })
  make(tm, 'glow', 128, 128, g => { g.save(); g.globalAlpha = 1; const q = g.createRadialGradient(64, 64, 20, 64, 64, 64); q.addColorStop(0, 'rgba(255,248,214,.95)'); q.addColorStop(1, 'rgba(255,248,214,0)'); g.fillStyle = q; g.fillRect(0, 0, 128, 128); g.restore() })
  for (const [k, tint, icon] of [['button', '#41b3ad'], ['button_p', '#f4e7cb', 'ic_pause'], ['button_r', '#f4e7cb', 'ic_restart']]) make(tm, k, 100, 100, g => {
    const im = images.btn_round; if (im?.naturalWidth) g.drawImage(im, 0, 0, 100, 100)
    const tintRgb = hex(tint), px = g.getImageData(0, 0, 100 * R, 100 * R), data = px.data
    for (let y = 0; y < 100 * R; y++) for (let x = 0; x < 100 * R; x++) {
      const dx = x / R - 50, dy = y / R - 50; if (dx * dx + dy * dy > 48 * 48) continue
      const i = (y * 100 * R + x) * 4
      for (let c = 0; c < 3; c++) data[i + c] = data[i + c] * tintRgb[c] / 255
    }
    g.putImageData(px, 0, 0)
    if (icon) { const q = images[icon]; if (q?.naturalWidth) g.drawImage(q, 32, 31, 36 * q.naturalWidth / 160, 36 * q.naturalHeight / 160) } else { g.fillStyle = INK; for (const x of [40, 60]) for (const y of [40, 60]) { g.beginPath(); g.arc(x, y, 5.5, 0, 7); g.fill() } }
  })
}
// 篮子的前半层：前沿、篮身和眼睛；掉进去的东西夹在它和整张篮子之间
function basketFront(tm, img) {
  if (tm.exists('basket_front') || !img?.naturalWidth) return
  const c = document.createElement('canvas'), g = c.getContext('2d'); c.width = img.naturalWidth; c.height = img.naturalHeight
  const k = c.width / 340, p = new Path2D(), edge = [[0, 40], [20, 41], [25, 55], [34, 60], [38, 63], [55, 66], [66, 71], [93, 72], [100, 88], [165, 97], [171, 97], [235, 88], [238, 74], [268, 73], [280, 67], [296, 65], [303, 58], [312, 56], [313, 46], [340, 44], [340, 266], [0, 266]]
  edge.forEach(([x, y], i) => p[i ? 'lineTo' : 'moveTo'](x * k, y * k)); p.closePath()
  for (const x of [131.5, 201.5]) { p.moveTo((x + 36.5) * k, 68 * k); p.ellipse(x * k, 68 * k, 36.5 * k, 41 * k, 0, 0, Math.PI * 2) }
  const mask = document.createElement('canvas'), mg = mask.getContext('2d')
  mask.width = c.width; mask.height = c.height
  mg.fillStyle = '#fff'; mg.fill(p)
  g.drawImage(img, 0, 0)
  g.globalCompositeOperation = 'destination-in'; g.drawImage(mask, 0, 0); g.globalCompositeOperation = 'source-over'
  tm.addCanvas('basket_front', c)
}
const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16))
// 将红线团的明暗映射到其他线色，描边保持原样。
function ball(tm, key, img, p) {
  if (tm.exists(key) || !img?.naturalWidth) return
  const c = document.createElement('canvas'), w = c.width = 220, h = c.height = Math.round(220 * img.naturalHeight / img.naturalWidth), g = c.getContext('2d', { willReadFrequently: true })
  g.drawImage(img, 0, 0, w, h)
  if (key !== 'ball_red') {
    const d = g.getImageData(0, 0, w, h), a = d.data, D = hex(p.dark), B = hex(p.base), L = hex(p.light)
    for (let i = 0; i < a.length; i += 4) {
      const r = a[i], m = a[i + 1]; if (r < 115) continue
      const t = Math.min(1, (r - 115) / 115), q = Math.min(1, m / 130)
      for (let k = 0; k < 3; k++) a[i + k] = (D[k] + (B[k] - D[k]) * t) * (1 - q) + L[k] * q
    }
    g.putImageData(d, 0, 0)
  }
  tm.addCanvas(key, c)
}
