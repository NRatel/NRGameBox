// 拆个毛物理核心：纯逻辑，不依赖画面，可在 Node 中运行自动试玩。
export const W = 720, H = 1280, FLOOR = 1170
export const MATS = {
  wool: { slack: 9, run: 0.28, max: 3, gear: 0.5, every: 5, width: 15 },
  rope: { slack: 14, run: 0.2, max: 2, gear: 0.45, every: 4, width: 17 },
  silk: { slack: 6, run: 0.35, max: 3, gear: 0.5, every: 3, width: 6 },
  wire: { slack: 16, run: 0.18, max: 4, gear: 0.3, every: 3, width: 9, burst: 6 },
}
export const BODY = {
  apple: { r: 40, m: 3 }, egg: { r: 40, m: 2.5 }, bell: { r: 42, m: 3.5 }, crate: { r: 58, m: 5 },
  pot: { r: 48, m: 4 }, scissors: { r: 44, m: 3 }, spider: { r: 36, m: 1.5 },
  title: { r: 150, m: 4 }, star: { r: 42, m: 1.5 }, button: { r: 44, m: 2 },
}
export const STATIC = {
  cushion: { w: 210, h: 105 }, basket: { w: 180, h: 140 }, cat: { w: 190, h: 150 }, trap: { w: 170, h: 120 },
}
export const DEFAULTS = {
  gravity: 0.45, damping: 0.982, slackMul: 1, runMul: 1, runSpeed: 1, follow: 0.55, shakes: 3, fling: 1, momentum: 1,
}
const lim = (v, a, b) => Math.max(a, Math.min(b, v))
const rnd = seed => () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296 }
const pt = (x, y, im = 1) => ({ x, y, px: x, py: y, im, pin: false, hand: false })

function gridSpan(shape, r, cols, rows) {
  if (shape === 'sweater') { const a = Math.floor(cols * 0.27); return r < rows * 0.4 ? [0, cols - 1] : [a, cols - 1 - a] }
  if (shape === 'sock') return r < rows * 0.58 ? [0, Math.floor(cols * 0.5)] : [0, cols - 1]
  return [0, cols - 1]
}

function buildStrand(d) {
  const s = { def: d, mat: MATS[d.mat || 'wool'], matName: d.mat || 'wool', color: d.color || 'red', nodes: [], cross: [], kind: d.type, S: 30, run: null }
  const map = new Map()
  const add = (x, y, key) => { const p = pt(x, y); p.i = s.nodes.length; if (key !== undefined) { map.set(key, p.i); p.key = key } s.nodes.push(p); return p }
  if (d.type === 'knit' || d.type === 'fence') {
    const { cols, rows, dx = 32, dy = 28, sag = 0 } = d
    const col = d.orient === 'col' || d.type === 'fence'
    const x0 = d.x - (cols - 1) * dx / 2
    const pos = (c, r) => {
      const zig = d.type === 'fence' ? ((r + c) % 2 ? dx * 0.44 : -dx * 0.44) : 0
      return [x0 + c * dx + zig, d.y + r * dy + sag * Math.sin(Math.PI * c / (cols - 1))]
    }
    if (col) for (let c = 0; c < cols; c++) for (let k = 0; k < rows; k++) { const r = c % 2 ? rows - 1 - k : k; const p = add(...pos(c, r), c + ',' + r); p.c = c; p.r = r }
    else for (let r = 0; r < rows; r++) {
      const [a, b] = gridSpan(d.shape, r, cols, rows)
      for (let k = a; k <= b; k++) { const c = r % 2 ? a + b - k : k; const p = add(...pos(c, r), c + ',' + r); p.c = c; p.r = r }
    }
    for (const p of s.nodes) for (const [c, r] of [[p.c + 1, p.r], [p.c, p.r + 1]]) {
      const j = map.get(c + ',' + r); if (j === undefined || Math.abs(j - p.i) === 1) continue
      s.cross.push([Math.min(p.i, j), Math.max(p.i, j)])
    }
    s.S = d.type === 'fence' ? Math.hypot(dx * 0.88, dy) : col ? dy : dx
    s.map = map
    s.ref = v => Array.isArray(v) ? map.get(v[0] + ',' + v[1]) : v < 0 ? s.nodes.length + v : v
  } else {
    let pts = d.pts, bind = d.bind || 0
    if (d.type === 'web') {
      pts = []; const R = d.r, sp = d.spokes || 8, turns = d.turns || 5
      for (let i = 0; i < sp; i++) { const a = i / sp * Math.PI * 2 + 0.2; pts.push([d.x, d.y], [d.x + Math.cos(a) * R, d.y + Math.sin(a) * R]) }
      pts.push([d.x, d.y])
      for (let i = 1; i <= turns * sp; i++) { const a = i / sp * Math.PI * 2 + 0.2, q = R * 0.94 * i / (turns * sp); pts.push([d.x + Math.cos(a) * q, d.y + Math.sin(a) * q]) }
      bind = 24
    } else if (d.type === 'tangle') {
      const q = rnd(d.seed || 7); pts = []
      for (let i = 0; i < d.n; i++) { const a = i * 2.17 + q() * 0.7, k = 0.45 + q() * 0.55; pts.push([d.x + Math.cos(a) * d.r * k, d.y + Math.sin(a) * d.r * k * 0.8]) }
      bind = 26
    }
    s.S = d.step || 26; s.at = []
    for (let i = 0; i < pts.length; i++) {
      if (i) {
        const [ax, ay] = pts[i - 1], [bx, by] = pts[i], n = Math.max(1, Math.round(Math.hypot(bx - ax, by - ay) / s.S))
        for (let k = 1; k <= n; k++) add(ax + (bx - ax) * k / n, ay + (by - ay) * k / n)
      } else add(...pts[0])
      s.at.push(s.nodes.length - 1)
    }
    if (bind) for (let i = 0; i < s.nodes.length; i++) for (let j = i + 3; j < s.nodes.length; j++) {
      const a = s.nodes[i], b = s.nodes[j]; if (Math.hypot(a.x - b.x, a.y - b.y) < bind) s.cross.push([i, j])
    }
    s.ref = v => v < 0 ? s.nodes.length + v : s.at[v]
    if (d.type === 'web') for (let i = 0; i < (d.spokes || 8); i++) s.nodes[s.at[i * 2 + 1]].pin = true
    if (d.pins === 'all') for (const i of s.at) s.nodes[i].pin = true
  }
  if (Array.isArray(d.pins)) for (const v of d.pins) { const i = s.ref(v); if (i !== undefined) s.nodes[i].pin = true }
  s.total = s.nodes.length; s.hung = s.nodes.some(n => n.pin)
  const dist = (i, j) => Math.hypot(s.nodes[i].x - s.nodes[j].x, s.nodes[i].y - s.nodes[j].y)
  s.rest = []; for (let i = 0; i < s.total - 1; i++) s.rest.push(Math.max(4, dist(i, i + 1)))
  s.cross = s.cross.map(([a, b]) => [a, b, Math.max(3, dist(a, b))])
  s.lo = 0; s.hi = s.total - 1
  s.knots = (d.knots || []).map(v => ({ i: s.ref(v), done: false, load: 0, hold: 0 })).filter(k => k.i !== undefined)
  const avail = d.ends || [0, 1]
  s.min = Math.max(2, Math.min(5, Math.round(108 / s.S)))
  s.ends = [0, 1].map(e => {
    const n = s.nodes[e ? s.total - 1 : 0], dir = (d.dirs && d.dirs[e]) || [e ? 1 : -1, 1.2], L = Math.hypot(...dir), chain = []
    if (avail.includes(e)) for (let k = 1; k <= s.min; k++) { const p = pt(n.x + dir[0] / L * s.S * k, n.y + dir[1] / L * s.S * k); p.i = s.nodes.length; s.nodes.push(p); chain.push(p) }
    if (chain.length) chain[chain.length - 1].im = 0.5
    return { side: e, chain, wound: 0, on: chain.length > 0, turns: 0, last: 0, tt: 0, windAcc: 0, tension: 0, stuck: null, v: 0, burst: 0 }
  })
  s.gear = d.gear ?? s.mat.gear
  return s
}

export class World {
  constructor(level, cfg = {}) {
    this.cfg = { ...DEFAULTS, ...cfg }; this.level = level; this.t = 0; this.events = []; this.log = []; this.failed = null; this.doom = null; this.done = false; this.endT = 0
    this.statics = (level.statics || []).map((d, i) => ({ ...STATIC[d.kind], ...d, i, awake: false, pressed: false }))
    for (const q of this.statics) if (q.kind === 'basket') q.h = Math.max(q.h, q.w * 0.52) // 篮口高度跟着画面走
    this.strands = level.strands.map(buildStrand)
    this.strands.forEach((s, i) => { s.i = i })
    this.locks = (level.locks || []).filter(l => this.strands[l.s] && this.strands[l.by]).map(l => ({ s: this.strands[l.s], i: this.strands[l.s].ref(l.at), by: this.strands[l.by], bi: this.strands[l.by].ref(l.byAt), warned: 0 })).filter(l => l.i !== undefined && l.bi !== undefined)
    // 连环：from 整块拆完后，扯着 to 跟着自己塌
    this.links = (level.links || []).filter(l => l.from !== l.to && this.strands[l.from] && this.strands[l.to]).map(l => ({ from: this.strands[l.from], to: this.strands[l.to], side: l.side ? 1 : 0, used: false }))
    this.mo = 0; this.popT = -999
    this.bodies = (level.bodies || []).map((d, i) => {
      const k = BODY[d.kind], b = pt(d.x, d.y, 1 / k.m); Object.assign(b, { kind: d.kind, id: d.id || d.kind, r: d.r || k.r, i, rot: 0, vr: 0, state: 'idle', on: null, fixed: !!d.fix, holds: [] })
      if (d.hold && this.strands[d.hold.s]) for (const v of d.hold.at) { const s = this.strands[d.hold.s], n = s.ref(v); if (n === undefined) continue; b.holds.push({ s, i: n, L: d.fix ? 0 : (d.len ?? Math.max(b.r * 0.9, Math.hypot(s.nodes[n].x - b.x, s.nodes[n].y - b.y))) }) }
      b.fixed = b.fixed && b.holds.length > 0; return b
    })
    this.quiet = true; for (let i = 0; i < 100; i++) this.step(); this.quiet = false; this.t = 0; this.events = []; this.log = []
    for (const b of this.bodies) { b.rot = 0; b.vr = 0; b.on = null; b.hit = 0 }
  }
  edge(s, e) { return s.lo > s.hi ? null : s.nodes[e.side ? s.hi : s.lo] }
  popped(s, i) { return i < s.lo || i > s.hi }
  left(s) { return Math.max(0, s.hi - s.lo + 1) }
  emit(type, d = {}) { if (!this.quiet) { const e = { type, t: this.t, ...d }; this.events.push(e); if (type !== 'pop') this.log.push(e) } }
  grab(si, ei) { const e = this.strands[si].ends[ei]; if (!e.on || !e.chain.length) return null; const h = e.chain[e.chain.length - 1]; h.hand = true; e.tx = h.x; e.ty = h.y; e.turns = 0; e.pull = 0; e.v = 0; e.vp = 0; e.grabT = this.t; e.burst = 0; e.held = true; e.loop = false; e.lc = null; e.raw = null; e.from = this.left(this.strands[si]); return e }
  drag(e, x, y) { e.tx = Math.max(16, Math.min(W - 16, x)); e.ty = Math.max(16, Math.min(FLOOR + 60, y)) }
  drop(e) {
    const s = this.strands.find(q => q.ends.includes(e)); if (e.held && !s.run && this.left(s) > 0 && this.left(s) < e.from) this.letGo = true // 抽了几针又松开；只点一下不算
    e.held = false; e.v = 0; e.freeT = this.t; const h = e.chain[e.chain.length - 1]; if (h) h.hand = false; e.tension = 0 }
  blocked(s, e) {
    const i = e.side ? s.hi : s.lo
    for (const l of this.locks) if (l.s === s && l.i === i && !this.popped(l.by, l.bi)) { if (this.t - l.warned > 40) { l.warned = this.t; this.emit('locked', { s: s.i, by: l.by.i, x: s.nodes[i].x, y: s.nodes[i].y }) } return l }
    for (const k of s.knots) if (!k.done && k.i === i) return k
    return null
  }
  pop(s, e, free) {
    if (s.lo > s.hi) return false
    const i = e.side ? s.hi-- : s.lo++, p = s.nodes[i]; p.pin = false; e.chain.unshift(p)
    if (e.held) { this.mo = Math.min(1, this.mo + 0.007); this.popT = this.t }
    const fly = e.held ? (e.loop ? 0.3 : lim((e.v - 11) / 12, 0, 1)) * this.cfg.fling : 0, hand = e.held && (e.loop ? e.lc : e.chain[e.chain.length - 1]) // 转圈时看圈心在哪边，稳稳地往那边落
    if (!free && e.held) { e.windAcc += s.gear ? s.gear + this.mo * 0.35 * this.cfg.momentum : 0; if (e.windAcc >= 1 && e.chain.length > s.min) { e.windAcc--; this.wind(e) } }
    this.emit('pop', { s: s.i, x: p.x, y: p.y, free })
    for (const b of this.bodies) if (b.holds.length) {
      b.holds = b.holds.filter(h => !(h.s === s && h.i === i))
      if (!b.holds.length) { b.fixed = false; b.px = b.x - Math.max(-9, Math.min(9, b.x - b.px)); b.vr = (b.i % 2 ? 1 : -1) * 0.025; b.released = this.t; const go = e.held && e.loop ? 0.35 * this.cfg.fling : e.held && e.vp > 5 ? lim(0.35 + (e.vp - 5) / 14, 0, 1) * this.cfg.fling : 0
        if (go) { const vx = b.x - b.px; if (vx * (hand.x - b.x) < 0) b.px = b.x - vx * Math.max(0, 1 - go * 4); this.toss(b, hand, go * 10, go * 3) } // 先抵掉往回荡的劲，再甩出去
         this.emit('release', { b: b.id, x: b.x, y: b.y }) }
    }
    // 托在布上的东西，被快抽一针一针往手那边颠
    if (fly && s.def.catch) for (const b of this.bodies) if (!b.fixed && !b.holds.length && this.t - (b.net ?? -99) < 4) this.toss(b, hand, fly * 3, fly * 1.2)
    if (s.lo > s.hi) {
      this.emit('unravel', { s: s.i })
      for (const l of this.links) if (l.from === s && !l.used && l.to.lo <= l.to.hi) { l.used = true; const e2 = l.to.ends[l.side]; e2.on = true; if (!l.to.run) { l.to.run = { e: e2, t: 0, chained: true }; this.emit('chain', { s: l.to.i, x: p.x, y: p.y }) } }
    }
    return true
  }
  // 认出“转着圈绕线”：绕着手的平均位置持续同向扫角；来回拽扫角互相抵消
  spin(e, h, vx, vy) {
    const c = e.lc ??= { x: h.x, y: h.y, a: 0, b: 0, w: 0 }
    c.x += (h.x - c.x) * 0.025; c.y += (h.y - c.y) * 0.025
    const rx = h.x - c.x, ry = h.y - c.y, R = Math.hypot(rx, ry), V = Math.hypot(vx, vy), k = rx * vy - ry * vx, q = R > 12 && V > 1 ? k / (R * R) : 0
    c.a = c.a * 0.95 + k; c.b = c.b * 0.95 + R * V; c.w = c.w * 0.97 + lim(q, -0.5, 0.5)
    const round = c.b > 1 ? Math.abs(c.a) / c.b : 0
    e.loop = e.loop ? round > 0.4 && Math.abs(c.w) > 0.7 : round > 0.62 && Math.abs(c.w) > 1.8
    if (e.loop) { e.turns = 0; e.pull = Math.min(140, (e.pull || 0) + Math.min(0.35, Math.abs(q)) * 20); e.ang = (e.ang || 0) + q }
  }
  toss(b, hand, vx, vy) {
    const d = lim((hand.x - b.x) / 160, -1, 1); b.px = b.x - lim(b.x - b.px + d * vx, -12, 12); b.py = b.y - Math.max(-9, b.y - b.py - vy)
  }
  wind(e) { if (e.chain.length < 2) return; e.chain.splice(e.chain.length - 2, 1); e.wound++ }
  link(a, b, L, k = 1) {
    let dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 0.01
    const t = d > L ? L : d < L * 0.35 ? L * 0.35 : d; if (t === d) return
    const ma = a.pin || a.hand || a.fixed ? 0 : a.im, mb = b.pin || b.hand || b.fixed ? 0 : b.im, m = ma + mb; if (!m) return
    const f = (d - t) / d / m * k; dx *= f; dy *= f; a.x += dx * ma; a.y += dy * ma; b.x -= dx * mb; b.y -= dy * mb
  }
  step() {
    this.t++; const c = this.cfg
    for (const s of this.strands) for (const e of s.ends) if (e.held) {
      const h = e.chain[e.chain.length - 1], ox = h.x, oy = h.y
      let tx = e.tx, ty = e.ty
      if (e.stuck) { // 被压住或打结：手只能把线绷紧，拽不走整块布
        const q = this.edge(s, e); if (!e.anchor && q) e.anchor = [q.x, q.y]
        if (e.anchor) { const dx = tx - e.anchor[0], dy = ty - e.anchor[1], D = Math.hypot(dx, dy) || 1, M = e.chain.length * s.S + 26; if (D > M) { tx = e.anchor[0] + dx / D * M; ty = e.anchor[1] + dy / D * M } }
      } else e.anchor = null
      h.x += (tx - h.x) * c.follow; h.y += (ty - h.y) * c.follow
      e.v = this.t - e.grabT < 6 ? 0 : e.v * 0.72 + Math.hypot(h.x - ox, h.y - oy) * 0.28
      e.vp = Math.max(e.v, (e.vp || 0) * 0.94) // 这一把刚才的最快手速，东西脱手时按它甩
      const ed = this.edge(s, e)
      if (ed) { const dx = h.x - ed.x, dy = h.y - ed.y, D = Math.hypot(dx, dy) || 1; if (D > (e.chain.length - 0.7) * s.S) e.pull = Math.min(140, (e.pull || 0) + Math.max(0, ((h.x - ox) * dx + (h.y - oy) * dy) / D)) }
      const g = e.raw ??= { x: ox, y: oy }, gx = g.x, gy = g.y; g.x += (e.tx - gx) * c.follow; g.y += (e.ty - gy) * c.follow
      this.spin(e, g, g.x - gx, g.y - gy) // 看手指真实走的圈；线绷死时线团只能沿弧来回滑，会像在抖
      const v = e.loop ? 0 : h.x - ox, dir = Math.abs(v) > 2.5 ? Math.sign(v) : 0
      if (dir && dir !== e.last) { e.turns = this.t - e.tt < 38 ? e.turns + 1 : 1; e.tt = this.t; e.last = dir }
      if (this.t - e.tt > 60) e.turns = 0
    }
    // 松手后线团自己收线，像溜溜球一样挂回织物边上，下一把永远有往外抽的余地
    for (const s of this.strands) for (const e of s.ends) e.reel = s.lo <= s.hi && !e.held && e.freeT !== undefined && e.chain.length > s.min
    for (const s of this.strands) for (const e of s.ends) if (e.reel && this.t - e.freeT > 8) {
      if (this.t % 2 === 0) this.wind(e)
      const h = e.chain[e.chain.length - 1], n = e.chain[e.chain.length - 2] || this.edge(s, e), dx = n.x - h.x, dy = n.y - h.y, D = Math.hypot(dx, dy) || 1, k = Math.min(1, 26 / D)
      h.x += dx * k; h.y += dy * k; h.px = h.x - dx * k * 0.3; h.py = h.y - dy * k * 0.3
    }
    const move = (p, g, damp) => {
      if (p.pin || p.hand || p.fixed) { p.px = p.x; p.py = p.y; return }
      const lim = 28, vx = Math.max(-lim, Math.min(lim, (p.x - p.px) * damp)), vy = Math.max(-lim, Math.min(lim, (p.y - p.py) * damp))
      p.px = p.x; p.py = p.y; p.x += vx; p.y += vy + g
    }
    for (const s of this.strands) {
      const damp = s.matName === 'silk' ? 0.94 : c.damping, g = c.gravity * (s.matName === 'silk' ? 0.45 : 1)
      for (let i = s.lo; i <= s.hi; i++) move(s.nodes[i], g, damp * 0.985)
      for (const e of s.ends) for (const p of e.chain) move(p, g, damp)
    }
    for (const b of this.bodies) { move(b, c.gravity, 0.997); b.touch = false }
    for (let n = 0; n < 12; n++) {
      for (const s of this.strands) {
        const N = s.nodes
        for (let i = s.lo; i < s.hi; i++) this.link(N[i], N[i + 1], s.rest[i])
        for (const [a, b, L] of s.cross) if (a >= s.lo && b <= s.hi) this.link(N[a], N[b], L)
        for (const e of s.ends) { let q = this.edge(s, e); for (const p of e.chain) { if (q) this.link(q, p, s.S); q = p } }
      }
      for (const b of this.bodies) for (const h of b.holds) if (!b.fixed) this.link(h.s.nodes[h.i], b, h.L)
      this.collide(n)
    }
    for (const s of this.strands) for (const e of s.ends) for (const p of e.chain) {
      if (p.y > FLOOR - 4) { p.y = FLOOR - 4; p.px = p.x - (p.x - p.px) * 0.5 }
      p.x = Math.max(8, Math.min(W - 8, p.x))
    }
    if (!this.quiet) for (const s of this.strands) for (let i = s.lo; i <= s.hi; i++) { const p = s.nodes[i]; if (p.y > FLOOR - 4 && !p.pin) { p.y = FLOOR - 4; p.px = p.x - (p.x - p.px) * 0.5 } } // 布也落在地上，不会沉下去
    if (!this.quiet) this.unravel()
    for (const b of this.bodies) {
      if (b.fixed) continue
      const vx = b.x - b.px
      if (b.holds.length) b.rot += (Math.max(-0.35, Math.min(0.35, vx * 0.04)) - b.rot) * 0.1
      else if (b.kind === 'title') b.rot += (0.12 - b.rot) * 0.05
      else if (b.touch) { b.vr = vx / b.r * 0.8; b.rot += b.vr } else b.rot += b.vr
    }
    if (!this.quiet) this.judge()
  }
  collide(n) {
    for (const b of this.bodies) {
      if (b.fixed) continue
      for (const s of this.strands) if (s.def.catch) {
        for (let i = s.lo; i <= s.hi; i++) {
          const p = s.nodes[i], dx = b.x - p.x, dy = b.y - p.y, R = b.r + 6, d = Math.hypot(dx, dy) || 0.01
          if (d < R) { const mp = p.pin ? 0 : p.im, f = (R - d) / d / (mp + b.im); b.x += dx * f * b.im; b.y += dy * f * b.im; p.x -= dx * f * mp; p.y -= dy * f * mp; b.px += (b.x - b.px) * 0.004; b.net = this.t }
        }
      }
      for (const o of this.bodies) if (o.i > b.i && !o.fixed) {
        const dx = o.x - b.x, dy = o.y - b.y, d = Math.hypot(dx, dy) || 0.01, R = (b.r + o.r) * 0.92
        if (d < R) { const f = (R - d) / d / (b.im + o.im) * 0.8; b.x -= dx * f * b.im; b.y -= dy * f * b.im; o.x += dx * f * o.im; o.y += dy * f * o.im }
      }
      for (const q of this.statics) {
        const top = FLOOR - q.h, L = q.x - q.w / 2, R = q.x + q.w / 2
        if (q.kind === 'basket') {
          const rest = top - q.h * 0.15, side = Math.min(q.w / 2, b.r + q.w * 0.07) // 堆在篮口，露出半张脸；左右不许戳出篮壁
          if (b.x > L + 8 && b.x < R - 8 && b.inside !== q && b.y > rest) { b.inside = q; this.emit('basket', { b: b.id }) }
          if (b.inside === q) { const dx = (Math.max(L + side, Math.min(R - side, b.x)) - b.x) * 0.03; b.x += dx; b.px += dx; this.land(b, rest, q, n) }
          if (b.inside === q || (b.x > L + 8 && b.x < R - 8)) continue
        }
        const cx = Math.max(L, Math.min(R, b.x)), cy = Math.max(top, Math.min(FLOOR, b.y)), dx = b.x - cx, dy = b.y - cy, d = Math.hypot(dx, dy)
        if (d < b.r) {
          if (b.y < top + 8 || d < 0.01) {
            const off = b.x < L ? -1 : b.x > R ? 1 : 0, y = top - (d < 0.01 ? b.r : Math.sqrt(Math.max(0, b.r * b.r - dx * dx)))
            if (b.y > y) { this.land(b, y, q, n, !!off); const roll = off || (q.kind === 'basket' ? (b.x < q.x ? 1 : -1) : 0); b.px -= roll * 0.5 } // 搭在边沿上站不住，重心在哪边就往哪边滑
          }
          else { b.x = cx + dx / d * b.r; b.y = cy + dy / d * b.r; this.contact(b, q, Math.hypot(b.x - b.px, b.y - b.py), true) }
        }
      }
      this.land(b, FLOOR - b.r, null, n)
      if (b.x < b.r) { b.x = b.r; b.px = b.x + (b.x - b.px) * 0.3 } if (b.x > W - b.r) { b.x = W - b.r; b.px = b.x + (b.x - b.px) * 0.3 }
    }
  }
  land(b, y, q, n, side) {
    if (b.y <= y) return
    const v = b.y - b.py; b.y = y; b.touch = true
    if (n < 11 && b.stepT === this.t) return
    b.stepT = this.t; this.contact(b, q, v, side)
    const soft = q && (q.kind === 'cushion' || q.kind === 'basket')
    b.py = b.y + (v > 5 ? v * (soft ? 0.12 : 0.28) : 0); b.px = b.x - (b.x - b.px) * (soft ? 0.6 : 0.88)
  }
  contact(b, q, v, side) {
    const kind = q ? q.kind : 'floor'
    const soft = kind === 'cushion' || kind === 'basket', power = v * (soft ? 0.32 : 1)
    if (!b.on && !b.holds.length && !(side && soft)) { b.on = kind; // 只擦到篮子外沿、软垫侧面，不算落上去
      this.emit('land', { b: b.id, on: kind, v: power, x: b.x }) }
    if (q && q.kind === 'trap' && !q.pressed && !b.holds.length) { q.pressed = true; this.emit('trap', { b: b.id }); this.fail('按钮被压到了') }
    if (this.quiet || (v < 3 && b.hit)) return
    if (this.t - (b.hitT || -99) < 8) return
    b.hitT = this.t; b.hit = Math.max(b.hit || 0, power); this.emit('hit', { b: b.id, kind: b.kind, v: power, on: kind, x: b.x, y: b.y })
    if (b.kind === 'egg' && power > 13 && b.state !== 'broken') { b.state = 'broken'; this.emit('egg') }
    for (const z of this.statics) if (z.kind === 'cat' && !z.awake && (q === z || (!soft && (b.kind === 'bell' && power > 5 || power > 14 && Math.abs(b.x - z.x) < 250)))) { z.awake = true; this.emit('cat', { x: z.x }) }
  }
  unravel() {
    const c = this.cfg
    if (this.t - this.popT > 80) this.mo *= 0.96
    for (const s of this.strands) {
      if (s.lo > s.hi) continue
      for (const e of s.ends) {
        if (!e.held) continue
        const h = e.chain[e.chain.length - 1], m = s.mat; let pops = 0, slack = m.slack * c.slackMul * (1 - 0.45 * this.mo * Math.min(1, c.momentum)); if (m.burst) slack *= 1.6; e.stuck = s.lo <= s.hi && e.stuck && this.blocked(s, e) || null
        for (;;) {
          const q = this.edge(s, e); if (!q) break
          const over = Math.hypot(h.x - q.x, h.y - q.y) - e.chain.length * s.S
          e.tension = Math.max(0, Math.min(1, over / (slack + 14)))
          const need = s.S * 0.9 + slack
          if ((!e.burst && over <= slack && (e.pull || 0) < need) || pops >= m.max) break
          const b = this.blocked(s, e)
          if (b) {
            e.stuck = b; e.burst = 0
            if ('load' in b) {
              b.load = Math.min(8, b.load + 0.12); if (over > 16) b.hold++
              if (e.turns >= c.shakes || b.hold > 110) { b.done = true; const forced = e.turns < c.shakes; b.forced = forced; this.emit('knot', { x: q.x, y: q.y, forced }); for (let k = 0; k < Math.round(b.load) && !this.blocked(s, e); k++) this.pop(s, e); e.turns = 0 }
            }
            break
          }
          if (m.burst) { if (!e.burst) { e.burst = m.burst; this.emit('spring', { s: s.i, x: q.x, y: q.y }) } e.burst-- }
          e.pull = Math.max(0, (e.pull || 0) - s.S); this.pop(s, e); pops++
        }
        // 结：线绷紧时来回抖也算
        const b = s.lo <= s.hi && this.blocked(s, e)
        if (b && 'load' in b && e.turns >= c.shakes) { b.done = true; this.emit('knot', { x: h.x, y: h.y, forced: false }); for (let k = 0; k < 3 + Math.round(b.load) && !this.blocked(s, e); k++) this.pop(s, e); e.turns = 0 }
        const q = this.edge(s, e), D = q ? Math.hypot(h.x - q.x, h.y - q.y) : 0
        if (e.chain.length > s.min && D < (e.chain.length - 1) * s.S) this.wind(e)
        if (!s.run && this.left(s) <= s.total * Math.min(0.6, (s.def.run ?? m.run) * c.runMul * (1 + 0.5 * this.mo * c.momentum)) && s.knots.every(k => k.done || this.popped(s, k.i))) { s.run = { e, t: 0 }; this.emit('critical', { s: s.i }) }
      }
      this.fallen(s)
      if (s.run && s.lo <= s.hi) {
        s.run.t++; const every = Math.max(1, Math.round((s.mat.every + 3 - s.run.t / 10) / c.runSpeed))
        if (s.run.t > 14 && s.run.t % every === 0) { const n = s.run.t > 90 ? (s.run.chained ? 3 : 2) : 1; for (let k = 0; k < n; k++) { const b = this.blocked(s, s.run.e); if (b) break; this.pop(s, s.run.e, true) } }
      }
    }
    for (const s of this.strands) if (s.lo > s.hi) for (const e of s.ends) { if (e.on && e.chain.length > 2) { this.wind(e); if (e.chain.length > 60) this.wind(e) } }
  }
  // 钉子全脱、整块布掉下来：没东西绷着就抽不动了，停手片刻自己散开，不能僵在那里
  fallen(s) {
    if (s.lo > s.hi || s.run || !s.hung) return
    for (let i = s.lo; i <= s.hi; i++) if (s.nodes[i].pin) return
    if (this.bodies.some(b => b.fixed && b.holds.some(h => h.s === s))) return
    s.down = (s.down || 0) + 1
    if (s.down < 45 || this.t - this.popT < 40) return
    for (const k of s.knots) if (!k.done && !this.popped(s, k.i)) { k.done = true; k.forced = true }
    const e = s.ends.find(q => q.held) || s.ends.filter(q => q.on).sort((a, b) => (b.freeT || 0) - (a.freeT || 0))[0]
    if (e) { s.run = { e, t: 0 }; this.emit('critical', { s: s.i }) }
  }
  // 先记下“没做到”，等手松开、掉下来的东西都停稳，再真正判失败
  fail(why, g) { if (!this.failed && !this.doom && !this.quiet && (g || this.level.hard)) this.doom = { why, g, t: this.t, still: 0 } }
  settle() {
    const d = this.doom; if (d.g && this.goal(d.g)) { this.doom = null; return } // 在篮沿上弹了一下又进去了
    const moving = this.bodies.some(b => !b.fixed && !b.holds.length && this.t - (b.net ?? -99) > 10 && Math.hypot(b.x - b.px, b.y - b.py) >= 0.9)
    d.still = moving ? 0 : d.still + 1
    const held = this.strands.some(s => s.ends.some(e => e.held))
    if (d.still > (held ? 60 : 18) || this.t - d.t > 200) { this.failed = d.why; this.emit('fail', { why: d.why }) } // 一直不松手，也只多等一秒
  }
  judge() {
    if (this.done || this.failed) return
    if (this.doom) { this.settle(); return }
    for (const r of this.level.rules || []) if (r.type === 'order') {
      const a = this.bodies.find(b => b.id === r.first), b = this.bodies.find(q => q.id === r.then)
      if (a && b && b.released && !a.released) { this.fail(r.why); return }
    }
    for (const g of this.level.goals || []) if (g.must && this.lost(g)) { this.fail(this.missed(g), g); return }
    if (this.strands.every(s => s.lo > s.hi)) {
      if (!this.endT) this.endT = this.t
      const still = this.bodies.every(b => Math.hypot(b.x - b.px, b.y - b.py) < 0.9), k = this.t - this.endT
      if ((k > 55 && still) || k > 260) {
        const g = (this.level.goals || []).find(q => q.must && !this.goal(q)); if (g) { this.fail(this.missed(g), g); return }
        this.done = true; this.emit('done')
      }
    }
  }
  // 过关目标已经救不回来了：不用等全拆完
  lost(g) {
    const b = g.b && this.bodies.find(q => q.id === g.b)
    if (g.type === 'on') return !!b?.on && !this.goal(g)
    if (g.type === 'all') return this.bodies.some(q => q.on && !this.on(q, g.on))
    if (g.type === 'knots') return this.strands.some(s => s.knots.some(k => k.done && k.forced))
    if (g.type === 'first') return this.log.some(e => e.type === 'release') && !this.goal(g)
    return ['cat', 'soft', 'unbroken'].includes(g.type) && !this.goal(g)
  }
  missed(g) { return { on: g.on === 'basket' ? '没进篮子' : '没落上软垫', first: '先掉错了', cat: '猫被吵醒了', soft: '摔得太重了', unbroken: '摔碎了', knots: '结没抖开', hold: '中途松手了' }[g.type] || '没做到' }
  on(b, where) { return where === 'basket' ? !!b.inside : b.on === where }
  goal(g) {
    const b = g.b && this.bodies.find(q => q.id === g.b)
    if (g.b && !b) return true
    switch (g.type) {
      case 'unbroken': return b.state !== 'broken'
      case 'on': return this.on(b, g.on)
      case 'all': return this.bodies.every(q => this.on(q, g.on))
      case 'soft': return (b.hit || 0) < (g.v || 13)
      case 'first': { const l = this.log.filter(e => e.type === 'release'); return l.length > 0 && l[0].b === g.b }
      case 'cat': return this.statics.filter(q => q.kind === 'cat').every(q => !q.awake)
      case 'knots': return this.strands.every(s => s.knots.every(k => k.done && !k.forced))
      case 'nolock': return !this.log.some(e => e.type === 'locked')
      case 'retry': return !this.retried
      case 'hold': return !this.letGo
    }
    return true
  }
  snapshot() {
    return {
      s: this.strands.map(s => ({ p: Float32Array.from(s.nodes.flatMap(n => [n.x, n.y])), lo: s.lo, hi: s.hi, k: s.knots.map(k => k.done), e: s.ends.map(e => [e.chain.map(p => p.i), e.wound]) })),
      b: this.bodies.map(b => [b.x, b.y, b.rot, b.state]), q: this.statics.map(q => [q.awake, q.pressed]),
    }
  }
  restore(f) {
    f.s.forEach((d, i) => { const s = this.strands[i]; s.nodes.forEach((n, k) => { n.x = d.p[k * 2]; n.y = d.p[k * 2 + 1] }); s.lo = d.lo; s.hi = d.hi; d.k.forEach((v, k) => { s.knots[k].done = v }); d.e.forEach(([ids, w], k) => { s.ends[k].chain = ids.map(j => s.nodes[j]); s.ends[k].wound = w }) })
    f.b.forEach((d, i) => { const b = this.bodies[i]; b.x = d[0]; b.y = d[1]; b.rot = d[2]; b.state = d[3] })
    f.q.forEach((d, i) => { this.statics[i].awake = d[0]; this.statics[i].pressed = d[1] })
  }
}
