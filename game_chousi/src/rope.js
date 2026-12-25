// 主界面标题的线尾：从“毛”字最后一笔接着长出来的真毛线，另一头绕进线团，字一摆就被带着晃
const LOGO = { x: 40, y: 172, ox: 320 }, CUT = { x: 574, y: 262, dx: -0.616, dy: 0.788 } // 字图左上角、旋转轴；断口中心和线的走向（字图内坐标）
const END = { x: 646, y: 1082, dx: 0, dy: 1 }, BOX = { x: 500, y: 400, w: 220, h: 760 } // 线钻进线团的位置和走向
const N = 44, SLACK = 5, K = Math.min(2, Math.max(1.5, window.devicePixelRatio || 1))
let raf = 0

export function swingRope(cv, logo, ball, yarn, on, still) {
  cancelAnimationFrame(raf)
  cv.width = BOX.w * K; cv.height = BOX.h * K; const g = cv.getContext('2d')
  const matrix = () => { const t = getComputedStyle(logo).transform, m = new DOMMatrix(t === 'none' ? '' : t); return (x, y) => { const p = m.transformPoint({ x: x - LOGO.ox, y }); return [p.x + LOGO.x + LOGO.ox, p.y + LOGO.y] } }
  const X = LOGO.x + CUT.x, Y = LOGO.y + CUT.y, L = (Math.hypot(END.x - X, END.y - Y) + SLACK) / (N - 1)
  const P = Array.from({ length: N }, (_, i) => { const k = i / (N - 1), x = X + (END.x - X) * k - Math.sin(k * Math.PI) * 9, y = Y + (END.y - Y) * k; return { x, y, px: x, py: y } })
  let roll = 0, rv = 0, acc = 0, last = performance.now()
  const set = (p, x, y) => { p.x = x; p.y = y; p.px = x; p.py = y }
  const link = (p, q, len, k) => { const dx = q.x - p.x, dy = q.y - p.y, d = Math.hypot(dx, dy) || 0.01, f = (d - len) / d * 0.5 * k; p.x += dx * f; p.y += dy * f; q.x -= dx * f; q.y -= dy * f }
  const step = at => {
    const a = at(CUT.x, CUT.y), b = at(CUT.x + CUT.dx * L, CUT.y + CUT.dy * L)
    rv = (rv + (a[1] - Y - roll) * 0.03) * 0.84; roll += rv // 字往上提就从线团上放线，往下落就收回去，线团跟着转
    const ex = END.x + END.dx * roll, ey = END.y + END.dy * roll
    for (const p of P) { const vx = (p.x - p.px) * 0.988, vy = (p.y - p.py) * 0.988; p.px = p.x; p.py = p.y; p.x += vx; p.y += vy + 0.22 }
    for (let n = 0; n < 24; n++) {
      set(P[0], ...a); set(P[1], ...b); set(P[N - 1], ex, ey); set(P[N - 2], ex - END.dx * L, ey - END.dy * L)
      for (let i = 0; i < N - 1; i++) link(P[i], P[i + 1], L, 1)
      for (let i = 1; i < N - 1; i++) { const a = P[i - 1], b = P[i], c = P[i + 1], x = ((a.x + c.x) / 2 - b.x) * 0.24, y = ((a.y + c.y) / 2 - b.y) * 0.24; b.x += x; b.y += y; a.x -= x / 2; a.y -= y / 2; c.x -= x / 2; c.y -= y / 2 } // 毛线有点硬度，弯得圆，不打死折
    }
  }
  const draw = at => {
    // 起点往字里多伸一截，藏在断口的渐隐下面；再把折线抹成光滑曲线
    const pts = [at(CUT.x - CUT.dx * 13, CUT.y - CUT.dy * 13), at(CUT.x, CUT.y), ...P.slice(1).map(p => [p.x, p.y])], C = []
    for (let n = 0; n < 3; n++) for (let i = 2, q = pts[1]; i < pts.length - 1; i++) { const b = pts[i], c = pts[i + 1]; pts[i] = [(q[0] + 2 * b[0] + c[0]) / 4, (q[1] + 2 * b[1] + c[1]) / 4]; q = b }
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[Math.max(0, i - 1)], b = pts[i], c = pts[i + 1], d = pts[Math.min(pts.length - 1, i + 2)]
      for (let k = 0; k < 6; k++) { const t = k / 6, f = j => 0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t * t * t); C.push([f(0), f(1)]) }
    }
    C.push(pts.at(-1))
    g.setTransform(K, 0, 0, K, -BOX.x * K, -BOX.y * K); g.clearRect(BOX.x, BOX.y, BOX.w, BOX.h); g.lineJoin = 'round'; g.lineCap = 'butt'
    g.beginPath(); C.forEach((p, i) => (i ? g.lineTo(...p) : g.moveTo(...p)))
    for (const [c, w] of [['#fdf5e4', 49.4], ['#0d0209', 31.1], ['#c0141a', 15]]) { g.strokeStyle = c; g.lineWidth = w; g.stroke() }
    // 毛线纹理取自标题字本身，沿线一小条一小条地贴
    const W = 16.4, U = yarn?.naturalHeight, z = yarn?.naturalWidth / 14.6, S = 1.2; let s = 0, d = 0
    if (yarn?.naturalWidth) for (let i = 1; i < C.length; i++) {
      const [x0, y0] = C[i - 1], [x1, y1] = C[i], D = Math.hypot(x1 - x0, y1 - y0) || 0.01, co = (y1 - y0) / D, si = -(x1 - x0) / D
      for (; s <= d + D; s += S) {
        const k = (s - d) / D, h = 2 * z, v = Math.min(U - h, (s * z) % U)
        g.setTransform(co * K, si * K, -si * K, co * K, (x0 + (x1 - x0) * k - BOX.x) * K, (y0 + (y1 - y0) * k - BOX.y) * K); g.drawImage(yarn, 0, v, yarn.naturalWidth, h, -W / 2, 0, W, 2)
      }
      d += D
    }
    ball.style.transform = `rotate(${(roll / 107).toFixed(4)}rad)`
  }
  for (let i = 0, at = matrix(); i < 240; i++) step(at)
  draw(matrix()); if (still) return
  const loop = now => { if (!on()) return; acc = Math.min(acc + now - last, 60); last = now; const at = matrix(); while (acc >= 16.6) { step(at); acc -= 16.6 } draw(at); raf = requestAnimationFrame(loop) }
  raf = requestAnimationFrame(loop)
}
