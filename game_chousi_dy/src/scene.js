import * as Phaser from '../vendor/phaser.esm.min.js'
import { World, W, H, FLOOR } from './sim.js'
import { buildTextures, SEG } from './tex.js'
import { cfg } from './config.js'
import { settings } from './save.js'
import * as audio from './audio.js'

// 视口自适应：原作 720×1280（9:16）是唯一设计坐标系，也是离屏渲染的固定分辨率。
// 上屏画布铺满宿主视口（黑底），把整幅 9:16 画面按 scale = min(cw/720, ch/1280)
// 等比缩放后水平、垂直居中绘制，绝不拉伸、不裁切、不超出屏幕：
//   - 长屏（如 9:18）：左右贴边，上下留黑边；
//   - 宽屏（如 9:10）：上下贴边，左右留黑边；
//   - 恰好 9:16：铺满全屏。
// dx / dy 是 9:16 画面在上屏画布里的设备像素偏移，黑边由画布黑底自然形成。
export const view = { dpr: 1, scale: 1, cw: W, ch: H, dx: 0, dy: 0 }
const clamp = (v, a, b) => Math.max(a, Math.min(b, v))

function layout() {
  const dpr = clamp(window.devicePixelRatio || 1, 1, 2)
  const display = document.getElementById('display')
  const rect = display?.getBoundingClientRect?.()
  const w = Math.max(1, rect?.width || window.innerWidth || W)
  const h = Math.max(1, rect?.height || window.innerHeight || H)
  const cw = Math.max(1, Math.round(w * dpr)), ch = Math.max(1, Math.round(h * dpr))
  const scale = Math.max(0.01, Math.min(cw / W, ch / H))
  // 贴边方向偏移为 0；另一方向按剩余空间对半分（取整误差 ≤ 1 设备像素）
  const dx = Math.max(0, Math.round((cw - W * scale) / 2))
  const dy = Math.max(0, Math.round((ch - H * scale) / 2))
  return { dpr, cw, ch, scale, dx, dy }
}

export function applyCanvasSize() {
  const next = layout(), display = document.getElementById('display')
  if (display && (display.width !== next.cw || display.height !== next.ch)) { display.width = next.cw; display.height = next.ch }
  let changed = false
  for (const k in next) if (view[k] !== next[k]) { view[k] = next[k]; changed = true }
  return changed
}

// 离屏渲染画布固定 720×1280，视口变化只需重算上屏画布的缩放比例与居中偏移
export function relayout() { return applyCanvasSize() }

const LAG = 2
// 图片宽度相对半径的倍数；anchor 是主体中心在图中的高度
const LOOK = {
  apple: { w: 2.2, ay: 0.55 }, egg: { w: 1.9, ay: 0.52 }, bell: { w: 1.75, ay: 0.55 }, crate: { w: 2.15, ay: 0.5 }, pot: { w: 1.95, ay: 0.66 },
  scissors: { w: 1.7, ay: 0.5 }, spider: { w: 2.7, ay: 0.5 }, title: { w: 3, ay: 0.5 }, star: { w: 2.4, ay: 0.5 }, button: { w: 2.1, ay: 0.5 },
}

const PEEK = new Set(['apple', 'egg', 'bell', 'pot'])

class Pool {
  constructor(scene, depth, ox = 0.5) { this.scene = scene; this.depth = depth; this.ox = ox; this.list = []; this.n = 0 }
  begin() { this.n = 0 }
  put(key, x, y, rot = 0, sx = 0.5, sy = 0.5) {
    let o = this.list[this.n]; if (!o) { o = this.scene.add.image(0, 0, key).setDepth(this.depth); this.list.push(o) }
    this.n++; if (o.texture.key !== key) o.setTexture(key)
    o.visible = true; o.setPosition(x, y); o.rotation = rot; o.scaleX = sx; o.scaleY = sy; o.alpha = 1; return o
  }
  end() { for (let i = this.n; i < this.list.length; i++) this.list[i].visible = false }
}

export class Play extends Phaser.Scene {
  constructor(images, on) { super('play'); this.images = images; this.on = on; this.mode = 'idle' }
  create() {
    const cam = this.cameras.main; cam.setZoom(1); cam.setViewport(0, 0, W, H); cam.setScroll(0, 0); this.cx = 0; this.cy = 0
    for (const k in this.images) if (this.images[k]?.naturalWidth && !this.textures.exists(k)) this.textures.addImage(k, this.images[k])
    buildTextures(this.textures, this.images)
    this.pShadow = new Pool(this, 3); this.pCell = new Pool(this, 10); this.pBase = new Pool(this, 11); this.pVee = new Pool(this, 12)
    this.pLine = new Pool(this, 13); this.pCord = new Pool(this, 14); this.pTop = new Pool(this, 22); this.pKnot = new Pool(this, 15); this.pPin = new Pool(this, 16); this.pFlow = new Pool(this, 24)
    this.pBurst = new Pool(this, 29); this.balls = new Pool(this, 30); this.sprites = []; this.loose = []
    this.lint = this.add.particles(0, 0, 'lint_red', { lifespan: { min: 380, max: 720 }, speed: { min: 50, max: 190 }, gravityY: 420, scale: { start: 0.55, end: 0.15 }, rotate: { min: 0, max: 360 }, emitting: false }).setDepth(26)
    this.dust = this.add.particles(0, 0, 'dust', { lifespan: { min: 260, max: 520 }, speedX: { min: -170, max: 170 }, speedY: { min: -90, max: -10 }, scale: { start: 0.55, end: 0 }, alpha: { start: 0.9, end: 0 }, emitting: false }).setDepth(25)
    this.burst = this.add.image(0, 0, 'burst').setDepth(27).setVisible(false)
    this.bgView = this.add.image(0, 0, 'bg0').setOrigin(0, 0).setDepth(-100)
    this.floorView = this.add.graphics().setDepth(-90)
    this.paintBackdrop(0, false)
    this.acc = 0; this.ready = true; this.on('ready')
  }
  paintBackdrop(n, live) {
    const key = 'bg' + n; if (!this.textures.exists(key)) return
    if (this.bgView.texture.key !== key) this.bgView.setTexture(key)
    // 背景（1008×1792，同为 9:16）等比铺满 720×1280 舞台；铺满多层背景时居中
    const im = this.bgView, k = Math.max(W / im.width, H / im.height)
    im.setScale(k)
    im.setPosition(-(im.displayWidth - W) / 2, -(im.displayHeight - H) / 2)
    this.floorView.clear()
    if (live) {
      this.floorView.fillStyle(0x280820, 0.2).fillRect(0, FLOOR, W, H - FLOOR)
      this.floorView.fillStyle(0xfbf0d9, 0.75)
      for (let x = 0; x < W; x += 44) this.floorView.fillRect(x, FLOOR + 16, 24, 6)
    }
  }
  resize() {
    const cam = this.cameras.main
    cam.setViewport(0, 0, W, H)
    cam.setScroll(0, 0)
    this.cx = 0; this.cy = 0
  }
  // ---------- 关卡 ----------
  open(level, { retried = false } = {}) {
    this.close(); this.level = level
    const w = this.world = new World(this.level, cfg.feel); w.retried = retried
    this.mode = 'play'; this.slow = 0; this.combo = 0; this.lastPop = -99; this.popped = 0; this.heat = 0; this.shakeV = 0; this.shakeT = 0; this.cameras.main.setScroll(this.cx, this.cy); this.frames = []; this.tick = 0; this.ends = 0; this.hint = null; this.flow = null; this.crit = 0; this.fin = 0
    this.total = w.strands.reduce((n, s) => n + s.total * s.S, 0)
    for (const s of w.strands) if (s.map) {
      const get = (c, r) => s.map.get(c + ',' + r) ?? -1
      s.nb = s.nodes.slice(0, s.total).map(p => [get(p.c - 1, p.r), get(p.c + 1, p.r), get(p.c, p.r - 1), get(p.c, p.r + 1)])
    }
    for (const q of w.statics) {
      const im = this.add.image(q.x, FLOOR, q.kind === 'cat' ? 'cat_sleep' : q.kind).setOrigin(0.5, 1).setDepth(q.kind === 'basket' ? 7 : 5)
      const k = Math.max(q.w / im.width, q.h / im.height); im.base = [k, k]; im.sq = 0; im.sv = 0; im.q = q; q.view = im; this.sprites.push(im)
      if (q.kind === 'basket' && this.textures.exists('basket_front')) { q.front = this.add.image(q.x, FLOOR, 'basket_front').setOrigin(0.5, 1).setDepth(8.5); this.sprites.push(q.front) }
    }
    for (const b of w.bodies) {
      const L = LOOK[b.kind], key = b.kind === 'button' && level.final ? 'button_' + b.id : b.kind
      const im = this.add.image(b.x, b.y, key).setOrigin(0.5, L.ay).setDepth(b.kind === 'crate' ? 6 : level.strands.some(s => s.catch) ? 9 : 20)
      const k = L.w * b.r / im.width; im.base = [k, k]; im.sq = 0; im.sv = 0; b.view = im; b.depth = im.depth; this.sprites.push(im)
    }
    this.ropes = w.links.map(l => ({ l, at: null }))
    this.faces = (level.faces || []).filter(f => w.strands[f.s]?.map && w.strands[f.s].ref(f.at) !== undefined).map(f => {
      const im = this.add.image(0, 0, 'face_worry').setDepth(18), s = w.strands[f.s]; this.sprites.push(im); return { ...f, s, n: s.ref(f.at), im, off: null, px: 0, py: 0 }
    })
    this.frames.push(w.snapshot()); this.draw()
  }
  close() { for (const s of this.sprites || []) s.destroy(); this.sprites = []; for (const s of this.loose || []) s.destroy(); this.loose = []; this.held = null; this.world = null; this.mode = 'idle'; this.burst?.setVisible(false); for (const p of this.pools()) { p.begin(); p.end() } audio.tension(0) }
  pools() { return [this.pShadow, this.pCell, this.pBase, this.pVee, this.pLine, this.pCord, this.pTop, this.pKnot, this.pPin, this.pFlow, this.pBurst, this.balls].filter(Boolean) }
  // ---------- 输入（逻辑坐标） ----------
  ballAt(x, y, r = 105) {
    let best = null, bd = r
    for (const s of this.world.strands) if (s.lo <= s.hi) for (const e of s.ends) if (e.on && e.chain.length) { const h = e.chain.at(-1), d = Math.hypot(h.x - x, h.y - y); if (d < bd) { bd = d; best = { s, e } } }
    // 没点中线团时，捏住露在外面的线也算
    if (!best) { bd = 62; for (const s of this.world.strands) if (s.lo <= s.hi) for (const e of s.ends) if (e.on) for (const p of e.chain) { const d = Math.hypot(p.x - x, p.y - y); if (d < bd) { bd = d; best = { s, e } } } }
    return best
  }
  down(x, y) {
    const w = this.world; if (!w) return
    if (this.mode === 'rewind') { this.rw.v *= 4; return }
    if (this.mode === 'rest') { this.on('rest'); return }
    if (this.mode !== 'play') return
    const f = this.ballAt(x, y); if (!f) { for (const b of w.bodies) if (this.level.final && b.kind === 'button' && Math.hypot(b.x - x, b.y - y) < 60) this.on('worldbutton', b.id); return }
    this.held = w.grab(f.s.i, f.e.side); this.heldS = f.s; this.grab = { x, y, moved: 0 }; w.drag(this.held, x, y); audio.blip(true); this.on('grab', f)
  }
  move(x, y) { if (this.held && this.mode === 'play') { this.grab.moved = Math.max(this.grab.moved, Math.hypot(x - this.grab.x, y - this.grab.y)); this.world.drag(this.held, x, y) } }
  up() {
    if (!this.held) return
    this.world.drop(this.held); audio.tension(0)
    if (this.grab.moved < 14 && this.level.hard) this.flow = { s: this.heldS, e: this.held.side, t: 0 }
    this.held = null; this.on('drop')
  }
  // ---------- 回织 ----------
  rewind(done, dur = 1.2) {
    this.up(); this.mode = 'rewind'; this.frames.push(this.world.snapshot()); this.flow = null; this.hint = null
    for (const b of this.world.bodies) if (b.state === 'broken') b.view.setTexture('egg')
    for (const f of this.faces) f.off = null
    this.rw = { i: this.frames.length - 1, v: this.frames.length / (dur * 60), done, n: 0 }
  }
  update(_, dt) {
    const w = this.world; if (!w) return
    const f = Math.min(dt, 50) / 1000 * 60
    if (this.mode === 'rewind') {
      const r = this.rw; r.i -= r.v * f; this.world.restore(this.frames[Math.max(0, Math.round(r.i))]); audio.pop(w.strands[0].matName, Math.max(0, r.i / this.frames.length * 60)); this.draw()
      if (r.i <= 0) { this.mode = 'idle'; r.done() } return
    }
    if (this.mode === 'pause' || this.mode === 'idle') return
    this.acc += f * (this.slow > 0 ? 0.22 : 1); if (this.slow > 0) this.slow -= dt
    let n = 0; while (this.acc >= 1 && n < 4) { this.acc--; n++; this.stepOnce() } if (n === 4) this.acc = 0
    this.shakeV *= 0.88 ** f; if (this.shakeV < 0.2) this.shakeV = 0; this.shakeT = this.shakeV ? this.shakeT + f : 0
    this.cameras.main.setScroll(this.cx, this.cy + Math.sin(this.shakeT * 0.6) * this.shakeV * 0.5) // 只上下沉一下，不乱抖
    this.blend(this.acc)
  }
  // 屏幕刷新和物理步长对不齐时，画在两步之间，免得一顿一顿
  things() { const w = this.world, a = []; for (const s of w.strands) for (const n of s.nodes) a.push(n); for (const b of w.bodies) a.push(b); return a }
  blend(k) {
    const all = this.things(); k = clamp(k, 0, 1)
    for (const p of all) { p.rx = p.x; p.ry = p.y; p.rpx = p.px; if (p.ox === undefined) continue; const dx = (p.ox - p.x) * (1 - k); p.x += dx; p.px += dx; p.y += (p.oy - p.y) * (1 - k); if (p.rot !== undefined) { p.rr = p.rot; p.rot += (p.or - p.rot) * (1 - k) } }
    this.draw()
    for (const p of all) { p.x = p.rx; p.y = p.ry; p.px = p.rpx; if (p.rr !== undefined) { p.rot = p.rr; p.rr = undefined } }
  }
  stepOnce() {
    for (const p of this.things()) { p.ox = p.x; p.oy = p.y; p.or = p.rot }
    const w = this.world; w.step(); this.tick++; this.heat *= 0.93; if (this.crit > 0) this.crit--
    if (this.tick % 4 === 0) { this.frames.push(w.snapshot()); if (this.frames.length > 900) this.frames = this.frames.filter((_, i) => i % 2 === 0) }
    for (const s of this.sprites) if (s.base) { s.sv += -s.sq * 0.22; s.sv *= 0.8; s.sq += s.sv }
    if (this.held) audio.tension(this.held.tension)
    const ev = w.events; w.events = []; for (const e of ev) this.event(e)
    this.loose = this.loose.filter(o => { o.vy += 0.5; o.x += o.vx; o.y += o.vy; o.rotation += o.vr; if (o.y > H + 200) { o.destroy(); return false } return true })
    if (this.tick % 15 === 0) this.on('goals', w)
  }
  quake(v) { if (!settings.calm) this.shakeV = Math.min(10, Math.max(this.shakeV, v * cfg.visual.shake)) }
  drop(key, x, y, scale, vx = 0, depth = 19) { const o = this.add.image(x, y, key).setDepth(depth).setScale(scale); o.vx = vx; o.vy = -3; o.vr = (Math.random() - 0.5) * 0.12; this.loose.push(o); return o }
  puff(x, y, k = 1) { this.burst.setPosition(x, y).setScale(0.22 * k).setAlpha(1).setVisible(true).setAngle(Math.random() * 25); this.tweens.killTweensOf(this.burst); this.tweens.add({ targets: this.burst, scale: 0.5 * k, alpha: 0, duration: 340, ease: 'Cubic.out' }) }
  event(e) {
    const w = this.world, b = e.b && w.bodies.find(q => q.id === e.b)
    switch (e.type) {
      case 'pop': {
        const s = w.strands[e.s]; this.combo = this.tick - this.lastPop < 24 ? this.combo + 1 : 0; this.lastPop = this.tick; this.popped++; this.heat += 1
        audio.pop(s.matName, this.combo); if (this.popped % 2 === 0 || e.free) { this.lint.setTexture('lint_' + s.color); this.lint.emitParticleAt(e.x, e.y, e.free ? 2 : 1) }
        for (const n of s.nodes.slice(0, s.total)) if (n.pinView && !n.pin) { n.pinView = false; this.drop('pin', n.x, n.y - 22, 0.62, (Math.random() - 0.5) * 7, 17) }
        for (const f of this.faces) if (!f.off && f.s === s && w.popped(s, f.n)) { f.off = true; f.im.setTexture('face_panic'); f.vx = (Math.random() - 0.5) * 5; f.vy = -7; f.vr = (Math.random() - 0.5) * 0.09 }
        this.on('pop', this.popped); break
      }
      case 'critical': if (cfg.visual.slowmo && !settings.calm) this.slow = 180; this.crit = 200; audio.duck(0.5); this.quake(3); break
      case 'unravel': audio.hit('collapse', 0.8); this.quake(8); break
      case 'spring': audio.spring(); this.puff(e.x, e.y, 0.5); break
      case 'chain': { const f = this.faces.find(q => q.s.i === e.s); if (f) f.jump = 1; audio.hit('snip', 0.5, 0.8); audio.hit('collapse', 0.5, 1.2); this.quake(6); this.puff(e.x, e.y, 1); break }
      case 'release': if (b.view) { b.view.sv += 0.16; if (b.kind === 'apple') b.view.setTexture('apple_panic') } break
      case 'knot': audio.hit('snip', 0.5, 1.6); this.puff(e.x, e.y, 1.1); this.lint.setTexture('lint_' + (this.heldS?.color || 'red')); this.lint.emitParticleAt(e.x, e.y, 12); this.on('knot', e); break
      case 'locked': audio.blip(false); this.lockT = this.tick; this.on('locked', e); break
      case 'hit': {
        const v = e.v, soft = e.on === 'cushion' || e.on === 'basket', st = w.statics.find(q => q.kind === e.on && Math.abs(q.x - e.x) < q.w)
        if (v < 2.2) break
        b.view.sv -= clamp(v * 0.009, 0.02, 0.15); if (st?.view) st.view.sv -= clamp(v * 0.02, 0.04, 0.2)
        this.dust.emitParticleAt(e.x, Math.min(FLOOR, e.y + b.r), soft ? 3 : Math.round(clamp(v / 2, 2, 10)))
        const vol = clamp(v / 18, 0.12, 1)
        audio.hit(e.kind === 'crate' || e.kind === 'star' ? 'wood' : e.kind === 'bell' && !soft ? 'bell' : 'thud', vol, soft ? 0.8 : 1)
        if (v > 13) { this.puff(e.x, e.y, 1); this.quake(v / 4) }
        if (b.kind === 'apple' && v < 9) b.view.setTexture('apple')
        break
      }
      case 'land': if (b.kind === 'egg' && b.state !== 'broken' && (e.on === 'cushion' || e.v < 10)) b.view.setTexture('egg_happy'); break
      case 'basket': audio.hit('win', 0.25, 1.5); w.statics.filter(q => q.kind === 'basket').forEach(q => { q.view.sv += 0.16 }); if (b.kind === 'apple') b.view.setTexture('apple'); break
      case 'egg': { const v = w.bodies.find(q => q.kind === 'egg'); v.view.setTexture('egg_broken').setOrigin(0.5, 0.75); audio.hit('egg'); break }
      case 'cat': { const c = w.statics.find(q => q.kind === 'cat'); c.view.setTexture('cat_awake'); c.view.sv += 0.24; this.puff(c.x, FLOOR - 90, 1.2); audio.hit('cat'); break }
      case 'trap': audio.hit('trap'); { const c = w.statics.filter(q => q.kind === 'trap' && q.pressed).at(-1); if (c) { c.view.setTexture('trap_pressed'); c.view.sv -= 0.2; this.puff(c.x, FLOOR - 60, 1.4) } } break
      case 'fail': audio.tension(0); this.quake(8); this.up(); this.mode = 'failed'; if (/剪刀/.test(e.why)) audio.hit('snip'); this.on('fail', e); break
      case 'done': this.mode = 'done'; this.on('done', w); break
    }
  }
  // ---------- 绘制 ----------
  smooth(pts) { // Catmull-Rom 等距取样
    const out = []
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i - 1] || pts[i], b = pts[i], c = pts[i + 1], d = pts[i + 2] || c, n = Math.max(1, Math.round(Math.hypot(c.x - b.x, c.y - b.y) / SEG))
      for (let k = 0; k < n; k++) { const t = k / n, t2 = t * t, t3 = t2 * t, f = (p, q, r, s) => 0.5 * (2 * q + (r - p) * t + (2 * p - 5 * q + 4 * r - s) * t2 + (3 * q - p - 3 * r + s) * t3); out.push({ x: f(a.x, b.x, c.x, d.x), y: f(a.y, b.y, c.y, d.y) }) }
    }
    out.push(pts.at(-1)); return out
  }
  line(pool, pts, color, width, tight = 0) {
    if (pts.length < 2) return
    const q = pts.length > 400 ? pts : this.smooth(pts), w = width * cfg.visual.threadWidth * (1 - tight * 0.22), key = 'seg_' + color, n = q.length - 1, ink = (w + Math.min(9, 4 + w * 0.35)) / 52, body = w / 32
    const seg = (i, k, sy, ow) => { const a = q[i], b = q[i + 1], dx = b.x - a.x, dy = b.y - a.y; pool.put(k, (a.x + b.x) / 2, (a.y + b.y) / 2, Math.atan2(dy, dx), (Math.hypot(dx, dy) + ow) / (k === 'ink' ? 60 : 44), sy) }
    for (let i = 0; i < n + LAG; i++) { if (i < n) seg(i, 'ink', ink, w * 0.7 + 4); if (i >= LAG) seg(i - LAG, key, body, w * 0.55) }
  }
  draw() {
    const w = this.world; if (!w) return
    const P = this.pools(), t = this.time.now, solo = this.level.final
    this.fin = solo && ['done', 'rest'].includes(this.mode) ? Math.min(1, this.fin + 0.014) : this.mode === 'rewind' ? Math.max(0, this.fin - 0.05) : this.fin
    const F1 = this.fin * this.fin * (3 - 2 * this.fin); for (const p of P) p.begin()
    for (const s of w.strands) {
      const N = s.nodes, col = s.color, width = s.mat.width
      if (s.nb && s.lo <= s.hi) this.fabric(s)
      else if (s.lo < s.hi) this.line(this.pLine, N.slice(s.lo, s.hi + 1), col, width)
      for (let i = s.lo; i <= s.hi; i++) {
        const p = N[i]; if (!p.pin || (p.r === 1 && N[s.map?.get(p.c + ',0')]?.pin) || s.kind === 'path' || (s.kind === 'tangle' && p.y > s.def.y - s.def.r * 0.45)) continue
        p.pinView = true; this.pPin.put('pin', p.x, p.y - 22, 0, 0.62, 0.62)
      }
      for (const k of s.knots) if (!k.done && !w.popped(s, k.i)) { const p = N[k.i], st = s.ends.some(e => e.stuck === k), z = st ? 0.66 + Math.sin(t / 45) * 0.05 : 0.56; this.pKnot.put('knot_' + col, p.x, p.y, Math.sin(t / 60) * (st ? 0.16 : 0), z, z) }
      for (const e of s.ends) if (e.on && e.chain.length) {
        const q = w.edge(s, e), pts = q ? [q, ...e.chain] : e.chain, tight = e.held ? e.tension : 0
        if (F1 < 0.1) this.line(this.pTop, pts, col, width, tight)
        const H0 = e.chain.at(-1), h = F1 ? { x: H0.x + (360 - H0.x) * F1, y: H0.y + (620 - H0.y) * F1 } : H0, size = Math.min(150, 74 + Math.sqrt(e.wound) * 5.4), sel = this.mode === 'play' && !this.held && s.lo <= s.hi
        const pulse = sel ? 1 + Math.sin(t / 260 + e.side) * 0.035 : 1 + (e.held ? 0.05 : 0), k = size / 220 * pulse * (1 + F1 * 1.1), hint = this.hint && this.hint[0] === s.i && this.hint[1] === e.side
        if (hint) this.pFlow.put('glow', h.x, h.y, 0, 1.3 + Math.sin(t / 150) * 0.2, 1.3 + Math.sin(t / 150) * 0.2)
        const hot = e.held && this.mode === 'play' ? clamp((w.mo * cfg.feel.momentum - 0.3) / 0.7, 0, 1) : 0
        if (hot) { const o = this.pBurst.put('burst', h.x, h.y, settings.calm ? 0 : t / 420, (0.27 + hot * 0.14) * size / 100, (0.27 + hot * 0.14) * size / 100); o.alpha = 0.35 + hot * 0.65 }
        this.balls.put('ball_' + col, h.x, h.y, h.x / 46 + e.wound * 0.21 + (e.ang || 0) + (e.stuck && e.held ? Math.sin(t / 25) * 0.06 : 0), k, k)
      }
    }
    for (const l of w.locks) if (!w.popped(l.by, l.bi) && !w.popped(l.s, l.i)) {
      const a = l.by.nodes[l.bi], b = l.s.nodes[l.i], hot = this.tick - (this.lockT ?? -99) < 30 ? Math.sin(t / 22) * 9 : 0, m = { x: (a.x + b.x) / 2 + 26 + hot, y: (a.y + b.y) / 2 + 16 }
      this.line(this.pCord, [a, m, { x: b.x + 22, y: b.y - 18 }, { x: b.x + 24, y: b.y + 18 }, { x: b.x - 22, y: b.y + 20 }, { x: b.x - 24, y: b.y - 14 }, { x: b.x + 20, y: b.y - 20 }], l.by.color, l.by.mat.width * 0.8)
    }
    // 连环：上一块还没拆完时，牵着下一块的那股线
    for (const r of this.ropes) {
      const { from, to, side } = r.l; if (from.lo > from.hi || r.l.used || to.lo > to.hi) continue
      const q = to.nodes[side ? to.hi : to.lo]; let n = null, bd = 1e9
      for (let i = from.lo; i <= from.hi; i++) { const p = from.nodes[i], d = Math.hypot(p.x - q.x, p.y - q.y); if (d < bd) { bd = d; n = p } }
      r.at = r.at ? { x: r.at.x + (n.x - r.at.x) * 0.3, y: r.at.y + (n.y - r.at.y) * 0.3 } : { x: n.x, y: n.y }
      this.line(this.pTop, [r.at, { x: (r.at.x + q.x) / 2, y: (r.at.y + q.y) / 2 + Math.min(34, bd * 0.18) }, q], to.color, to.mat.width * 0.8)
    }
    for (const b of w.bodies) {
      for (const h of b.holds) if (!b.fixed) { const n = h.s.nodes[h.i]; this.line(this.pCord, [n, { x: b.x, y: b.y - b.r * 0.75 }], 'silk', 6) }
      const v = b.view, still = b.on && Math.hypot(b.x - b.px, b.y - b.py) < 0.6
      if (b.y > FLOOR - 420 && !b.inside && !this.fin) { const k = clamp(1 - (FLOOR - b.y - b.r) / 380, 0, 1), o = this.pShadow.put('shadow', b.x, FLOOR + 2, 0, b.r / 58 * (0.5 + k * 0.5), 0.5); o.alpha = k }
      const nervous = b.holds.length && this.heat > 4 ? Math.sin(t / 28 + b.i) * 0.05 : 0
      if (PEEK.has(b.kind) && (v.texture.key === b.kind || v.texture.key.length === b.kind.length + 2)) { // 眼睛先瞟向要掉的那边
        const hx = this.held && this.mode === 'play' && !b.on ? this.held.chain.at(-1).x - b.x : 0, air = !b.holds.length && !b.on ? (b.x - b.px) * 60 : 0, d = hx || air, k = b.kind + (d > 70 ? '_r' : d < -70 ? '_l' : '')
        if (v.texture.key !== k && this.textures.exists(k)) v.setTexture(k)
      }
      const into = !this.fin && !b.holds.length && w.statics.some(q => q.kind === 'basket' && Math.abs(b.x - q.x) < q.w / 2 && b.y > FLOOR - q.h - b.r - q.w * 0.2), dp = into ? 8 : b.depth
      if (v.depth !== dp) v.setDepth(dp)
      v.setPosition(b.x, b.y + (this.fin ? Math.max(0, this.fin * 1.5 - (b.i % 4) * 0.14) ** 2 * 700 : 0)); v.rotation = b.state === 'broken' ? 0 : b.kind === 'title' && b.fixed ? 0 : b.rot + nervous + (still ? 0 : 0); v.scaleX = v.base[0] * (1 - v.sq * 0.8) * (b.state === 'broken' ? 1.5 : 1); v.scaleY = v.base[1] * (1 + v.sq) * (b.state === 'broken' ? 1.5 : 1)
    }
    for (const q of w.statics) {
      const v = q.view, br = q.kind === 'cat' && !q.awake ? Math.sin(t / 620) * 0.025 : 0; this.pShadow.put('shadow', q.x, FLOOR + 2, 0, q.w / 118, 0.62)
      if (this.mode === 'rewind') { const k = q.kind === 'cat' ? (q.awake ? 'cat_awake' : 'cat_sleep') : q.kind === 'trap' ? (q.pressed ? 'trap_pressed' : 'trap') : null; if (k && v.texture.key !== k) v.setTexture(k) }
      v.scaleX = v.base[0] * (1 - v.sq * 0.7); v.scaleY = v.base[1] * (1 + v.sq + br); if (q.front) q.front.setPosition(v.x, v.y).setScale(v.scaleX, v.scaleY)
    }
    for (const f of this.faces) {
      const im = f.im, panic = this.heat > 5 || this.crit > 0 || f.s.run
      if (f.off) { f.vy += 0.35; im.x += f.vx; im.y += f.vy; im.rotation += f.vr; im.visible = im.y < H + 200; continue }
      const n = f.s.nodes[f.n], k = panic ? 'face_panic' : 'face_worry'; if (im.texture.key !== k) im.setTexture(k)
      const l = f.s.nb[f.n][0], r = f.s.nb[f.n][1], live = i => i >= f.s.lo && i <= f.s.hi && i >= 0
      const a = live(l) && live(r) ? Math.atan2(f.s.nodes[r].y - f.s.nodes[l].y, f.s.nodes[r].x - f.s.nodes[l].x) : 0, z = f.size / im.height * (panic ? 1.08 + Math.sin(t / 30) * 0.03 : 1 + this.heat * 0.012)
      im.visible = true; im.setPosition(n.x + (panic ? Math.sin(t / 21) * 2.5 : 0), n.y); im.rotation = clamp(a, -0.5, 0.5); im.setScale(z)
    }
    if (this.flow) { const F = this.flow, s = F.s; F.t += 0.55; let on = false; for (let k = 0; k < 7; k++) { const i = F.e ? s.hi - Math.floor(F.t) + k : s.lo + Math.floor(F.t) - k; if (i >= s.lo && i <= s.hi) { on = true; const p = s.nodes[i]; this.pFlow.put('glow', p.x, p.y, 0, 0.42 - k * 0.04, 0.42 - k * 0.04) } } if (!on && F.t > 8) this.flow = null }
    for (const p of P) p.end()
  }
  fabric(s) {
    const N = s.nodes, d = s.def, dx = d.dx || 32, dy = d.dy || 28, net = s.matName === 'wire', col = s.color, ok = i => i >= s.lo && i <= s.hi && i >= 0
    for (let i = s.lo; i <= s.hi; i++) {
      const p = N[i], [l, r, u, v] = s.nb[i]
      let ux = 0, uy = 0, vx = 0, vy = 0, un = 0, vn = 0
      if (ok(l)) { ux += p.x - N[l].x; uy += p.y - N[l].y; un++ } if (ok(r)) { ux += N[r].x - p.x; uy += N[r].y - p.y; un++ }
      if (ok(u)) { vx += p.x - N[u].x; vy += p.y - N[u].y; vn++ } if (ok(v)) { vx += N[v].x - p.x; vy += N[v].y - p.y; vn++ }
      const ul = un ? Math.hypot(ux, uy) / un : dx, vl = vn ? Math.hypot(vx, vy) / vn : dy
      let ax = 0, ay = 0; if (un) { ax += ux / un / dx; ay += uy / un / dx } if (vn) { ax += vy / vn / dy; ay -= vx / vn / dy }
      const a = Math.atan2(ay, ax || 0.001), sx = clamp(ul / dx, 0.72, 1.7), sy = clamp(vl / dy, 0.72, 1.7)
      if (net) { this.pVee.put('link_' + col, p.x, p.y, a, (dx + 14) / 112 * sx, (dy + 20) / 112 * sy); continue }
      this.pCell.put('ink', p.x, p.y, a, (dx * sx + 17) / 60, (dy * sy + 19) / 52); this.pBase.put('cell_' + col, p.x, p.y, a, (dx * sx + 4) / 96, (dy * sy + 6) / 96)
      this.pVee.put('vee_' + col, p.x, p.y + dy * 0.1, a, dx * sx / 88, dy * sy * 1.45 / 120)
    }
  }
}
export function createGame(images, on, ui) {
  applyCanvasSize()
  const display = document.getElementById('display')
  const scene = new Play(images, on)
  const game = new Phaser.Game({ type: Phaser.CANVAS, width: W, height: H, zoom: 1, transparent: true, banner: false, audio: { noAudio: true }, input: { mouse: false, touch: false, keyboard: false }, render: { pixelArt: false, roundPixels: false, antialias: true, antialiasGL: true, powerPreference: 'high-performance' }, scale: { mode: Phaser.Scale.NONE }, scene })
  // Phaser 在固定 720×1280 的离屏画布渲染；上屏只有 #display 这一块画布。
  // 每帧把整幅 9:16 画面等比缩放后居中贴到上屏画布，剩余区域保持黑底（黑边）。
  game.canvas.remove?.()
  const out = display.getContext('2d')
  addEventListener('resize', applyCanvasSize)
  game.events.on('postrender', () => {
    applyCanvasSize()
    out.setTransform(1, 0, 0, 1, 0, 0)
    out.fillStyle = '#000'
    out.fillRect(0, 0, view.cw, view.ch)
    out.setTransform(view.scale, 0, 0, view.scale, view.dx, view.dy)
    out.drawImage(game.canvas, 0, 0)
    if (ui) {
      ui.draw(out, performance.now())
      const s = ui.s
      if (scene.bgView) scene.paintBackdrop(s.screen === 'play' ? s.hud.bg : 0, s.screen === 'play')
    }
  })
  return { game, scene }
}
