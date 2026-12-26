// 原 DOM 界面的 Canvas 2D 实现：共用 720x1280 设计坐标、原素材、文案与命中区
export const W = 720, H = 1280
// 进度列表滚动视口：对照原作 #mapView（left/right 0、top 150、bottom 84、上下各 7px 边框）
// 边框盒 150..1196，内容区 157..1189（clientHeight = 1032），滚动量按内容区计算
export const MAPV = { top: 150, bottom: 1196, pad: 7, innerTop: 157, innerH: 1032 }
const INK = '#3a1230', CREAM = '#fbf0d9', RED = '#e3262b'
const FONT = '"PingFang SC","Hiragino Sans GB","Microsoft YaHei","Noto Sans CJK SC",sans-serif'
const F = (size, weight = 800) => `${weight} ${size}px ${FONT}`
const clamp = (v, a, b) => Math.max(a, Math.min(b, v))
// CSS cubic-bezier(x1,y1,x2,y2)：转场遮罩滑入/滑出沿用原作缓动曲线
const ease = (p, x1, y1, x2, y2) => {
  const fx = s => 3 * (1 - s) * (1 - s) * s * x1 + 3 * (1 - s) * s * s * x2 + s * s * s
  const fy = s => 3 * (1 - s) * (1 - s) * s * y1 + 3 * (1 - s) * s * s * y2 + s * s * s
  let lo = 0, hi = 1
  for (let i = 0; i < 24; i++) { const m = (lo + hi) / 2; if (fx(m) < p) lo = m; else hi = m }
  return fy((lo + hi) / 2)
}

// 主界面标题的线尾：从「毛」字最后一笔垂到线团，Verlet 绳索 + title_rope 纹理贴合
const LOGO = { x: 40, y: 172, ox: 320 }, CUT = { x: 574, y: 262, dx: -0.616, dy: 0.788 }
const END = { x: 646, y: 1082, dx: 0, dy: 1 }, N = 44, SLACK = 5
class TitleRope {
  constructor() {
    const X = LOGO.x + CUT.x, Y = LOGO.y + CUT.y
    this.L = (Math.hypot(END.x - X, END.y - Y) + SLACK) / (N - 1)
    this.P = Array.from({ length: N }, (_, i) => {
      const k = i / (N - 1), x = X + (END.x - X) * k - Math.sin(k * Math.PI) * 9, y = Y + (END.y - Y) * k
      return { x, y, px: x, py: y }
    })
    this.roll = 0; this.rv = 0; this.acc = 0; this.last = 0; this.init = false
  }
  at(sway, ix, iy) {
    const dx = ix - LOGO.ox, dy = iy, c = Math.cos(sway), s = Math.sin(sway)
    return [LOGO.x + LOGO.ox + dx * c - dy * s, LOGO.y + dx * s + dy * c]
  }
  step(sway) {
    const P = this.P, L = this.L, X = LOGO.x + CUT.x, Y = LOGO.y + CUT.y
    const a = this.at(sway, CUT.x, CUT.y), b = this.at(sway, CUT.x + CUT.dx * L, CUT.y + CUT.dy * L)
    this.rv = (this.rv + (a[1] - Y - this.roll) * 0.03) * 0.84; this.roll += this.rv
    const ex = END.x + END.dx * this.roll, ey = END.y + END.dy * this.roll
    for (const p of P) {
      const vx = (p.x - p.px) * 0.988, vy = (p.y - p.py) * 0.988
      p.px = p.x; p.py = p.y; p.x += vx; p.y += vy + 0.22
    }
    const set = (p, x, y) => { p.x = x; p.y = y; p.px = x; p.py = y }
    const link = (p, q) => {
      const dx = q.x - p.x, dy = q.y - p.y, d = Math.hypot(dx, dy) || 0.01, f = (d - L) / d * 0.5
      p.x += dx * f; p.y += dy * f; q.x -= dx * f; q.y -= dy * f
    }
    for (let n = 0; n < 24; n++) {
      set(P[0], a[0], a[1]); set(P[1], b[0], b[1]); set(P[N - 1], ex, ey); set(P[N - 2], ex - END.dx * L, ey - END.dy * L)
      for (let i = 0; i < N - 1; i++) link(P[i], P[i + 1])
      for (let i = 1; i < N - 1; i++) {
        const p0 = P[i - 1], p1 = P[i], p2 = P[i + 1]
        const x = ((p0.x + p2.x) / 2 - p1.x) * 0.24, y = ((p0.y + p2.y) / 2 - p1.y) * 0.24
        p1.x += x; p1.y += y; p0.x -= x / 2; p0.y -= y / 2; p2.x -= x / 2; p2.y -= y / 2
      }
    }
  }
  draw(ctx, yarn, sway) {
    const pts = [this.at(sway, CUT.x - CUT.dx * 13, CUT.y - CUT.dy * 13), this.at(sway, CUT.x, CUT.y), ...this.P.slice(1).map(p => [p.x, p.y])]
    for (let n = 0; n < 3; n++) for (let i = 2, q = pts[1]; i < pts.length - 1; i++) {
      const b = pts[i], c = pts[i + 1]; pts[i] = [(q[0] + 2 * b[0] + c[0]) / 4, (q[1] + 2 * b[1] + c[1]) / 4]; q = b
    }
    const C = []
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[Math.max(0, i - 1)], b = pts[i], c = pts[i + 1], d = pts[Math.min(pts.length - 1, i + 2)]
      for (let k = 0; k < 6; k++) {
        const t = k / 6, f = j => 0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t * t * t)
        C.push([f(0), f(1)])
      }
    }
    C.push(pts[pts.length - 1])
    const base = ctx.getTransform()
    ctx.save(); ctx.setTransform(base)
    ctx.lineJoin = 'round'; ctx.lineCap = 'butt'
    ctx.beginPath(); C.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])))
    for (const [c, w] of [['#fdf5e4', 49.4], ['#0d0209', 31.1], ['#c0141a', 15]]) { ctx.strokeStyle = c; ctx.lineWidth = w; ctx.stroke() }
    const W = 16.4, U = yarn?.naturalHeight, z = yarn?.naturalWidth / 14.6, S = 1.8
    if (yarn?.naturalWidth && U) {
      let s = 0, d = 0
      for (let i = 1; i < C.length; i++) {
        const [x0, y0] = C[i - 1], [x1, y1] = C[i], D = Math.hypot(x1 - x0, y1 - y0) || 0.01
        const co = (y1 - y0) / D, si = -(x1 - x0) / D
        for (; s <= d + D; s += S) {
          const k = (s - d) / D, h = 2 * z, v = Math.min(U - h, (s * z) % U)
          ctx.setTransform(base)
          ctx.transform(co, si, -si, co, x0 + (x1 - x0) * k, y0 + (y1 - y0) * k)
          ctx.drawImage(yarn, 0, v, yarn.naturalWidth, h, -W / 2, 0, W, 2)
        }
        d += D
      }
    }
    ctx.restore()
  }
  update(ctx, yarn, sway, now, calm) {
    if (!this.last) this.last = now
    if (!this.init) { for (let i = 0; i < 240; i++) this.step(sway); this.init = true }
    else if (!calm) { this.acc = Math.min(this.acc + now - this.last, 60); while (this.acc >= 16.6) { this.step(sway); this.acc -= 16.6 } }
    this.last = now
    this.draw(ctx, yarn, sway)
  }
}

export class CanvasUI {
  constructor(img, onAction) {
    this.img = img
    this.onAction = onAction
    this.hits = []
    this.s = {
      screen: 'loading', calm: false, wipe: '', wipeT: 0,
      loading: { pct: 0, ball: { x: 240, y: 640 }, show: true },
      title: { t: 0 },
      map: { scroll: 0, at: 0, all: false, done: 0, length: 0, items: [], canReset: false },
      hud: {
        title: '', goals: [], tip: '', tipOn: false, fg: INK,
        pause: true, again: true, shout: '', shoutOn: false, guide: null,
      },
      result: { show: false, title: '', stars: 0, goals: [], hasGoals: false, len: 0, next: '下一关' },
      pause: { show: false, inGame: false, music: true, sfx: true, calm: false, help: [], wipeAsk: false },
      ask: { show: false },
    }
  }
  // ---------- 通用绘制 ----------
  pic(ctx, key, x, y, w, h, rot = 0, alpha = 1) {
    const im = this.img[key]; if (!im || !im.complete || !im.naturalWidth) return
    ctx.save(); ctx.globalAlpha = alpha; ctx.translate(x + w / 2, y + h / 2); if (rot) ctx.rotate(rot)
    ctx.drawImage(im, -w / 2, -h / 2, w, h); ctx.restore()
  }
  picPivot(ctx, key, x, y, w, h, rot = 0, px = w / 2, py = h / 2) {
    const im = this.img[key]; if (!im || !im.complete || !im.naturalWidth) return
    ctx.save(); ctx.translate(x + px, y + py); if (rot) ctx.rotate(rot)
    ctx.drawImage(im, -px, -py, w, h); ctx.restore()
  }
  text(ctx, str, x, y, size, color = INK, align = 'center', weight = 800, stroke = 0, strokeColor = INK) {
    if (!str) return
    ctx.save(); ctx.font = F(size, weight); ctx.textAlign = align; ctx.textBaseline = 'middle'
    if (stroke) { ctx.lineWidth = stroke; ctx.lineJoin = 'round'; ctx.strokeStyle = strokeColor; ctx.strokeText(String(str), x, y) }
    ctx.fillStyle = color; ctx.fillText(String(str), x, y); ctx.restore()
  }
  fitText(ctx, str, maxW, size, min = 24, weight = 900) {
    ctx.save(); ctx.font = F(size, weight)
    const w = ctx.measureText(String(str)).width; ctx.restore()
    return w > maxW ? Math.max(min, Math.floor(size * maxW / w)) : size
  }
  panel9(ctx, x, y, w, h, b = 48) {
    const im = this.img.panel; if (!im || !im.complete || !im.naturalWidth) return
    const n = 512, s = 48
    ctx.drawImage(im, 0, 0, s, s, x, y, b, b)
    ctx.drawImage(im, n - s, 0, s, s, x + w - b, y, b, b)
    ctx.drawImage(im, 0, n - s, s, s, x, y + h - b, b, b)
    ctx.drawImage(im, n - s, n - s, s, s, x + w - b, y + h - b, b, b)
    ctx.drawImage(im, s, 0, n - 2 * s, s, x + b, y, w - 2 * b, b)
    ctx.drawImage(im, s, n - s, n - 2 * s, s, x + b, y + h - b, w - 2 * b, b)
    ctx.drawImage(im, 0, s, s, n - 2 * s, x, y + b, b, h - 2 * b)
    ctx.drawImage(im, n - s, s, s, n - 2 * s, x + w - b, y + b, b, h - 2 * b)
    ctx.drawImage(im, s, s, n - 2 * s, n - 2 * s, x + b, y + b, w - 2 * b, h - 2 * b)
  }
  // plain 对应原作的 .btn.plain（CSS hue-rotate(188deg) saturate(.75) brightness(1.05) 滤镜）：
  // 用预染好的同形圆角素材 btn_wide_plain（透明圆角完整保留），不再给矩形叠色块
  btnWide(ctx, x, y, w, h, label, act, opts = {}) {
    const size = opts.size || Math.round(h * 0.42), plain = !!opts.plain
    this.pic(ctx, plain ? 'btn_wide_plain' : 'btn_wide', x, y, w, h)
    this.text(ctx, label, x + w / 2, y + h / 2 + 2, size, plain ? '#f7fcff' : CREAM, 'center', 900, 4, plain ? '#003a31' : '#7d0b25')
    this.hits.push({ x, y, w, h, act })
  }
  btnRound(ctx, x, y, size, icon, act, opts = {}) {
    this.pic(ctx, 'btn_round', x, y, size, size)
    if (opts.off) this.pic(ctx, icon, x + size * 0.29, y + size * 0.29, size * 0.42, size * 0.42, 0, 0.28)
    else this.pic(ctx, icon, x + size * 0.29, y + size * 0.29, size * 0.42, size * 0.42)
    this.hits.push({ x, y, w: size, h: size, act })
  }
  lineBtn(ctx, x, y, w, label, act, opts = {}) {
    const h = 64
    this.text(ctx, label, x + w / 2, y + h / 2, opts.size || 34, opts.color || INK, 'center', 800)
    ctx.save(); ctx.strokeStyle = opts.color || INK; ctx.lineWidth = 4; ctx.setLineDash([10, 8])
    ctx.beginPath(); ctx.moveTo(x + 10, y + h); ctx.lineTo(x + w - 10, y + h); ctx.stroke(); ctx.restore()
    this.hits.push({ x, y, w, h: h + 8, act })
  }
  hit(x, y) {
    for (let i = this.hits.length - 1; i >= 0; i--) {
      const h = this.hits[i]
      if (x >= h.x && x <= h.x + h.w && y >= h.y && y <= h.y + h.h) return h
    }
    return null
  }
  // ---------- 主绘制 ----------
  draw(ctx, now) {
    this.hits = []
    const s = this.s
    ctx.save()
    if (s.screen === 'loading') this.drawLoading(ctx, now)
    else if (s.screen === 'title') this.drawTitle(ctx, now)
    else if (s.screen === 'map') this.drawMap(ctx, now)
    else if (s.screen === 'play') this.drawHud(ctx, now)
    if (s.result.show) this.drawResult(ctx, now)
    if (s.pause.show) this.drawPause(ctx, now)
    if (s.ask.show) this.drawAsk(ctx, now)
    if (s.wipe) this.drawWipe(ctx, now)
    ctx.restore()
  }
  // 把绘制限定在 720×1280 舞台内：先画进一张复用的普通离屏画布（平台不支持 ctx.clip），
  // 再整幅贴回舞台区域，超出舞台的内容不会溢出到黑边和宿主界面
  stageLayer(paint) {
    const q = 1.5, w = Math.round(W * q), h = Math.round(H * q)
    if (!this.stageC) {
      const c = this.stageC = document.createElement('canvas'); c.width = w; c.height = h
      this.stageG = c.getContext('2d')
    }
    const g = this.stageG
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, w, h)
    g.setTransform(q, 0, 0, q, 0, 0)
    paint(g)
    return this.stageC
  }
  drawLoading(ctx, now) {
    const l = this.s.loading
    if (l.show) {
      // 加载小球从舞台左侧滚入，经舞台离屏层裁剪，滚入过程不会画到黑边上
      ctx.drawImage(this.stageLayer(g => {
        this.pic(g, 'ballLoad', l.ball.x - 95, l.ball.y - 95, 190, 190, now / 260)
        const dots = '.'.repeat(1 + Math.floor(now / 380) % 3)
        this.text(g, '加载中' + dots, 360, 850, 46, INK, 'center', 900)
        g.save(); g.fillStyle = 'rgba(58,18,48,.18)'; g.fillRect(180, 910, 360, 14)
        g.fillStyle = RED; g.fillRect(180, 910, 360 * clamp(l.pct, 0, 1), 14); g.restore()
      }), 0, 0, W, H)
    }
  }
  drawTitle(ctx, now) {
    const t = now / 1000, sway = this.s.calm ? 0 : Math.sin(t * 1.65) * 0.035
    // 从「毛」字最后一笔垂到线团的动态毛线（先画，压在招牌和线团之下）
    if (!this.rope) this.rope = new TitleRope()
    this.rope.update(ctx, this.img.title_rope, sway, now, this.s.calm)
    this.picPivot(ctx, 'title_cut', 40, 172, 640, 298, sway, 320, 0)
    this.pic(ctx, 'egg', 178, 610, 118, 118, -0.12)
    this.pic(ctx, 'apple', 374, 606, 136, 136, 0.14)
    this.pic(ctx, 'cat_sleep', 24, 984, 280, 220)
    this.pic(ctx, 'yarnball', 488, 1022, 214, 214, this.rope.roll / 107)
    this.btnWide(ctx, 112, 748, 440, 136, '开始拆', 'start', { size: 58 })
    // 左上角：查看进度；右上角：设置
    this.hits.push({ x: 14, y: 14, w: 300, h: 104, act: 'map' })
    this.btnRound(ctx, 14, 14, 104, 'ic_progress', 'map')
    this.text(ctx, '查看进度', 134, 66, 36, INK, 'left', 800)
    this.btnRound(ctx, 602, 14, 104, 'ic_sound', 'pause')
  }
  // 进度列表的离屏裁切层：按当前内容区尺寸只建一次，之后清空复用
  // （平台 Web 策略不支持 ctx.clip，改用普通离屏画布做滚动视口裁切；单边 ≤ 2048）
  mapLayer() {
    const w = Math.round(W * 1.9), h = Math.round(MAPV.innerH * 1.9)
    if (!this.mapC) {
      const c = this.mapC = document.createElement('canvas'); c.width = w; c.height = h
      this.mapG = c.getContext('2d')
    }
    const g = this.mapG
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, w, h)
    // 之后沿用 720 设计坐标作画：内容区顶边 innerTop 对齐离屏画布顶边
    g.setTransform(w / W, 0, 0, h / MAPV.innerH, 0, -MAPV.innerTop * h / MAPV.innerH)
    return this.mapC
  }
  drawMap(ctx, now) {
    const m = this.s.map
    this.text(ctx, '拆除进度', 360, 78, 58, INK, 'center', 900)
    this.btnRound(ctx, 14, 26, 104, 'ic_home', 'title')
    if (m.canReset) this.btnRound(ctx, 602, 26, 104, 'ic_restart', 'ask')
    // 列表视口：与原作 #mapView 相同（150..1196，上下各 7px 边框；内容区 157..1189）
    const { top, bottom, pad: bw, innerTop, innerH } = MAPV, viewH = bottom - top
    ctx.save(); ctx.fillStyle = 'rgba(217,154,38,.2)'; ctx.fillRect(0, top, W, viewH); ctx.restore()
    const ROW = 204, PX = 150
    // 内容坐标 contentY 映射到屏幕：内容区顶边对齐视口内侧，再减去滚动量（原作 scrollTop）
    const y = i => innerTop + 110 + i * ROW - m.scroll
    const end = m.all ? m.items.length - 1 : m.at
    const path = (from, to) => {
      let d = `M ${PX} ${y(from)}`
      for (let i = from + 1; i <= to; i++) {
        const k = i % 2 ? 46 : -46
        d += ` C ${PX + k} ${y(i - 1) + 60} ${PX + k} ${y(i) - 60} ${PX} ${y(i)}`
      }
      return d
    }
    const drawCurve = (g, d, col, width, dash) => {
      if (!d) return
      g.save(); g.strokeStyle = col; g.lineWidth = width; g.lineCap = 'round'; g.lineJoin = 'round'
      if (dash) g.setLineDash(dash)
      g.stroke(new Path2D(d)); g.restore()
    }
    // 线、定位球、条目都画进离屏裁切层（尺寸 = 内容区），滚出上下边界的部分不会溢到标题/底栏
    const layer = this.mapLayer(), g = this.mapG
    for (const [col, w] of [['#3a1230', 25], ['#e3262b', 16], ['#ff7a66', 4]]) {
      drawCurve(g, `M ${PX} ${innerTop - 200 - m.scroll} L ${path(0, Math.max(0, end)).slice(2)}`, col, w)
    }
    if (end < m.items.length - 1) drawCurve(g, path(end, m.items.length - 1), '#9a7a52', 8, [20, 20])
    for (let i = 0; i < m.items.length; i++) {
      const cy = y(i); if (cy < innerTop - 80 || cy > innerTop + innerH + 80) continue
      const it = m.items[i], can = it.cleared || i === m.at, n = it.stars || (it.cleared ? 1 : 0)
      this.panel9(g, 75, cy - 75, 150, 150, 27)
      if (!can) {
        g.save(); g.setLineDash([6, 6]); g.strokeStyle = '#9a7a52'; g.lineWidth = 6
        g.strokeRect(78, cy - 72, 144, 144); g.restore()
      }
      const picKey = can ? (it.pic || 'yarnball') : 'ic_lock'
      this.pic(g, picKey, 100, cy - 47, 100, 94)
      if (i === m.at) this.pic(g, 'yarnball', 199, cy + 53, 78, 78, Math.sin(now / 260) * 0.04)
      const title = can ? it.name : '还没拆到'
      this.text(g, title, 250, cy - (n ? 14 : 0), i === m.at ? 54 : 44, i === m.at ? '#b5162c' : INK, 'left', 900)
      if (can && it.cleared && it.hasGoals) {
        for (let k = 1; k <= 3; k++) {
          this.pic(g, 'star', 250 + (k - 1) * 56, cy + 26, 52, 52, 0, k <= n ? 1 : 0.3)
        }
      }
    }
    ctx.drawImage(layer, 0, innerTop, W, innerH)
    // 上下边框压在滚动内容之上（与原作边框在内容区外一致）
    ctx.save(); ctx.fillStyle = INK; ctx.fillRect(0, top, W, bw); ctx.fillRect(0, bottom - bw, W, bw); ctx.restore()
    this.text(ctx, m.done ? `拆了 ${m.done} 关，抽出 ${m.length} 米线` : '还没开始拆', 360, 1244, 34, INK, 'center', 800)
  }
  drawHud(ctx, now) {
    const h = this.s.hud
    this.btnRound(ctx, 10, 10, 104, 'ic_pause', 'pause')
    if (h.again) this.btnRound(ctx, 606, 10, 104, 'ic_restart', 'again')
    if (h.guide) {
      const g = h.guide
      if (g.arrow) this.drawArrow(ctx, g.arrow.x, g.arrow.y, now)
      if (g.ring) this.drawRing(ctx, g.ring.x, g.ring.y, now)
      if (g.hand) {
        const tug = this.s.calm ? 0 : Math.sin(now / 300) * 18
        this.pic(ctx, 'hand', g.hand.x - 65, g.hand.y + 4 + tug, 112, 180)
      }
      this.text(ctx, g.say || '', 360, 148, 52, CREAM, 'center', 900, 9, INK)
    } else {
      this.text(ctx, h.title, 360, 60, this.fitText(ctx, h.title, 460, 38, 26), h.fg, 'center', 900)
      for (let i = 0; i < h.goals.length; i++) {
        const g = h.goals[i]
        const label = (g.must ? '目标：' : '') + g.text + (g.cnt || '')
        this.text(ctx, label, 360, 104 + i * 38, g.lost ? 25 : 28, g.lost ? 'rgba(120,90,110,.5)' : h.fg, 'center', 800)
      }
    }
    if (h.tipOn && h.tip) this.text(ctx, h.tip, 360, 1226, 40, CREAM, 'center', 900, 7, INK)
    if (h.shoutOn && h.shout) this.text(ctx, h.shout, 360, 540, 74, CREAM, 'center', 900, 16, INK)
  }
  drawArrow(ctx, x, y, now) {
    ctx.save(); ctx.translate(x - 40, y - 10); ctx.lineCap = 'round'; ctx.lineJoin = 'round'
    ctx.strokeStyle = INK; ctx.lineWidth = 20; ctx.setLineDash([22, 30])
    ctx.beginPath(); ctx.moveTo(8, 48); ctx.lineTo(56, 236); ctx.stroke()
    ctx.strokeStyle = CREAM; ctx.lineWidth = 10; ctx.stroke()
    ctx.setLineDash([]); ctx.fillStyle = CREAM; ctx.strokeStyle = INK; ctx.lineWidth = 6
    ctx.beginPath(); ctx.moveTo(22, 226); ctx.lineTo(64, 268); ctx.lineTo(86, 212); ctx.closePath(); ctx.fill(); ctx.stroke()
    ctx.restore()
  }
  drawRing(ctx, x, y, now) {
    ctx.save(); ctx.translate(x, y); ctx.lineCap = 'round'; ctx.lineJoin = 'round'
    ctx.strokeStyle = INK; ctx.lineWidth = 20; ctx.setLineDash([22, 30])
    ctx.beginPath(); ctx.arc(0, 0, 103, -2.35, 0.2); ctx.stroke()
    ctx.strokeStyle = CREAM; ctx.lineWidth = 10; ctx.stroke()
    ctx.setLineDash([]); ctx.fillStyle = CREAM; ctx.strokeStyle = INK; ctx.lineWidth = 6
    ctx.beginPath(); ctx.moveTo(70, -122); ctx.lineTo(22, -96); ctx.lineTo(68, -58); ctx.closePath(); ctx.fill(); ctx.stroke()
    ctx.restore()
  }
  lenText(ctx, len, cx, cy) {
    const a = '抽出 ', b = String(len), c = ' 米线'
    ctx.save(); ctx.textBaseline = 'middle'; ctx.textAlign = 'left'
    ctx.font = F(38, 800); const wa = ctx.measureText(a).width
    ctx.font = F(62, 900); const wb = ctx.measureText(b).width
    ctx.font = F(38, 800); const wc = ctx.measureText(c).width
    const x0 = cx - (wa + wb + wc) / 2
    ctx.font = F(38, 800); ctx.fillStyle = INK; ctx.fillText(a, x0, cy)
    ctx.font = F(62, 900); ctx.fillStyle = RED; ctx.fillText(b, x0 + wa, cy)
    ctx.font = F(38, 800); ctx.fillStyle = INK; ctx.fillText(c, x0 + wa + wb, cy)
    ctx.restore()
  }
  stackPanel(ctx, blocks) {
    const gap = 28, padT = 62, padB = 54
    const contentH = blocks.reduce((a, b) => a + b.h, 0) + gap * (blocks.length - 1)
    const ph = padT + contentH + padB, py = Math.round((H - ph) / 2)
    this.panel9(ctx, 60, py, 600, ph, 60)
    let y = py + padT
    for (const b of blocks) { b.draw(y); y += b.h + gap }
  }
  drawResult(ctx, now) {
    const r = this.s.result
    ctx.save(); ctx.fillStyle = 'rgba(40,8,32,.5)'; ctx.fillRect(0, 0, W, H); ctx.restore()
    const blocks = [
      { h: 76, draw: y => this.text(ctx, r.title, 360, y + 38, 58, INK, 'center', 900) },
    ]
    if (r.hasGoals) {
      blocks.push({ h: 150, draw: y => { for (let k = 1; k <= 3; k++) this.pic(ctx, 'star', 145 + (k - 1) * 154, y, 150, 150, 0, k <= r.stars ? 1 : 0.3) } })
      const list = r.goals || []
      blocks.push({ h: Math.max(1, list.length) * 54, draw: y => list.forEach((g, i) => this.text(ctx, g.text, 360, y + 27 + i * 54, 36, g.ok ? INK : 'rgba(58,18,48,.45)', 'center', 800)) })
    }
    blocks.push({ h: 62, draw: y => this.lenText(ctx, r.len, 360, y + 31) })
    blocks.push({ h: 118, draw: y => this.btnWide(ctx, 170, y, 380, 118, r.next, 'next', { size: 50 }) })
    blocks.push({ h: 104, draw: y => { this.btnRound(ctx, 208, y, 104, 'ic_restart', 'again'); this.btnRound(ctx, 408, y, 104, 'ic_home', 'title') } })
    this.stackPanel(ctx, blocks)
  }
  drawPause(ctx, now) {
    const p = this.s.pause
    ctx.save(); ctx.fillStyle = 'rgba(40,8,32,.5)'; ctx.fillRect(0, 0, W, H); ctx.restore()
    const help = (p.help || []).slice(0, 6)
    const blocks = [
      { h: 76, draw: y => this.text(ctx, p.inGame ? '歇一会儿' : '设置', 360, y + 38, 58, INK, 'center', 900) },
      { h: 104, draw: y => { this.btnRound(ctx, 218, y, 104, 'ic_music', 'music', { off: !p.music }); this.btnRound(ctx, 398, y, 104, 'ic_sound', 'sfx', { off: !p.sfx }) } },
      { h: 64, draw: y => this.lineBtn(ctx, 140, y, 440, p.calm ? '减少晃动：开' : '减少晃动：关', 'calm') },
    ]
    if (help.length) blocks.push({ h: help.length * 52, draw: y => help.forEach((t, i) => this.text(ctx, t, 360, y + 26 + i * 52, 34, INK, 'center', 700)) })
    blocks.push({ h: 118, draw: y => this.btnWide(ctx, 170, y, 380, 118, p.inGame ? '接着拆' : '好了', 'resume', { size: 50 }) })
    if (p.inGame) blocks.push({ h: 99, draw: y => this.btnWide(ctx, 200, y, 320, 99, '回主界面', 'title', { size: 42, plain: true }) })
    else blocks.push({ h: 64, draw: y => this.lineBtn(ctx, 140, y, 440, p.wipeAsk ? '真的清空？再点一次' : '清空进度', 'wipe', { color: '#a50f2b' }) })
    this.stackPanel(ctx, blocks)
  }
  drawAsk(ctx, now) {
    ctx.save(); ctx.fillStyle = 'rgba(40,8,32,.5)'; ctx.fillRect(0, 0, W, H); ctx.restore()
    this.stackPanel(ctx, [
      { h: 76, draw: y => this.text(ctx, '重置进度？', 360, y + 38, 58, INK, 'center', 900) },
      { h: 108, draw: y => { this.text(ctx, '关卡、星星和线长都会清空', 360, y + 28, 36, INK, 'center', 800); this.text(ctx, '清空后找不回来', 360, y + 80, 36, INK, 'center', 800) } },
      { h: 99, draw: y => this.btnWide(ctx, 200, y, 320, 99, '先留着', 'askNo', { size: 42, plain: true }) },
      { h: 64, draw: y => this.lineBtn(ctx, 180, y, 360, '确定重置', 'askYes', { color: '#a50f2b', size: 38 }) },
    ])
  }
  // 转场遮罩：整张 112% 高的条纹幕布在 720×1280 舞台离屏层内滑动（in 滑入 260ms / out 滑出 340ms，
  // 缓动曲线对照原作 CSS），幕布超出舞台的部分被离屏层裁掉，只覆盖 9:16 内容区
  drawWipe(ctx, now) {
    const s = this.s, dir = s.wipe
    if (dir !== 'in' && dir !== 'out') return
    const Hs = H * 1.12
    const p = clamp((now - (s.wipeT || 0)) / (dir === 'in' ? 260 : 340), 0, 1)
    const e = dir === 'in' ? ease(p, 0.4, 0, 0.7, 1) : ease(p, 0.3, 0, 0.2, 1)
    const y = -Hs * 1.02 * (dir === 'in' ? 1 - e : e)
    ctx.drawImage(this.stageLayer(g => {
      g.save(); g.translate(0, y)
      g.fillStyle = '#b5162c'; g.fillRect(0, 0, W, Hs)
      g.fillStyle = 'rgba(255,255,255,.09)'
      for (let x = -Hs; x < W + Hs; x += 28) {
        g.beginPath(); g.moveTo(x, 0); g.lineTo(x + 12, 0); g.lineTo(x + 12 - Hs, Hs); g.lineTo(x - Hs, Hs); g.closePath(); g.fill()
      }
      g.fillStyle = INK; g.fillRect(0, Hs - 14, W, 14); g.restore()
    }), 0, 0, W, H)
  }
}
