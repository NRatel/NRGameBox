import { cfg } from './config.js'
import { settings } from './save.js'

const NAMES = ['thud', 'wood', 'egg', 'cat', 'bell', 'trap', 'snip', 'win', 'collapse']
const files = { play: 'assets/audios/bgm_play.mp3', sneak: 'assets/audios/bgm_sneak.mp3' }
for (const n of NAMES) files[n] = `assets/audios/sfx_${n}.mp3`
const raw = {}, buf = {}, last = {}
let ctx, master, sfx, bgm, tone, creak, creakGain, track = null, want = 'play', quiet = false

export async function loadAudio(tick) {
  await Promise.all(Object.entries(files).map(async ([k, url]) => {
    for (const gap of [0, 900]) { // 取不到再取一次；单个声音缺失不影响游玩
      if (gap) await new Promise(r => setTimeout(r, gap))
      try { const r = await fetch(url); if (r.ok) { raw[k] = await r.arrayBuffer(); break } } catch { /* 再试 */ }
    }
    tick()
  }))
}
export function unlock() {
  if (ctx) { if (ctx.state !== 'running') ctx.resume(); return }
  const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return
  ctx = new AC(); master = ctx.createDynamicsCompressor(); master.connect(ctx.destination)
  sfx = ctx.createGain(); sfx.connect(master); bgm = ctx.createGain(); tone = ctx.createBiquadFilter(); tone.type = 'lowpass'; tone.frequency.value = 18000; bgm.connect(tone); tone.connect(master)
  const n = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate), d = n.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1
  buf.noise = n; creak = ctx.createBufferSource(); creak.buffer = n; creak.loop = true
  const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 420; f.Q.value = 3; creak.filter = f
  creakGain = ctx.createGain(); creakGain.gain.value = 0; creak.connect(f); f.connect(creakGain); creakGain.connect(sfx); creak.start()
  volumes(); ctx.resume()
  for (const k in raw) ctx.decodeAudioData(raw[k]).then(b => { buf[k] = b; if (k === want) music(want) }).catch(() => {})
}
export function volumes() {
  if (!ctx) return
  sfx.gain.setTargetAtTime(settings.sfx ? cfg.audio.sfx : 0, ctx.currentTime, 0.03)
  bgm.gain.setTargetAtTime(settings.music ? cfg.audio.bgm * (quiet ? 0.45 : 1) : 0, ctx.currentTime, 0.2)
  tone.frequency.setTargetAtTime(quiet ? 900 : 18000, ctx.currentTime, 0.3)
}
// 每段首尾各留 0.6 秒交叠淡化，避免循环处断开。
function lane(key) {
  const b = buf[key], g = ctx.createGain(); g.connect(bgm); const L = { key, g, on: true, src: [] }
  const go = at => {
    if (!L.on) return
    const s = ctx.createBufferSource(), e = ctx.createGain(), end = at + b.duration; s.buffer = b; s.connect(e); e.connect(g)
    e.gain.setValueAtTime(0, at); e.gain.linearRampToValueAtTime(1, at + 0.6); e.gain.setValueAtTime(1, end - 0.6); e.gain.linearRampToValueAtTime(0, end)
    s.start(at); s.stop(end); L.src.push(s); if (L.src.length > 3) L.src.shift()
    L.timer = setTimeout(() => go(Math.max(ctx.currentTime + 0.02, end - 0.6)), Math.max(200, (end - ctx.currentTime - 2) * 1000))
  }
  go(ctx.currentTime + 0.05); return L
}
export function music(key, soft = false) {
  want = key; quiet = soft; if (!ctx) return; volumes()
  if (!buf[key] || track?.key === key) return
  if (track) { const t = track; t.on = false; clearTimeout(t.timer); t.g.gain.setTargetAtTime(0, ctx.currentTime, 0.25); setTimeout(() => t.src.forEach(s => { try { s.stop() } catch { /* 已停 */ } }), 1500) }
  track = lane(key)
}
export function duck(sec = 0.5) { if (!ctx || !settings.music) return; const t = ctx.currentTime, v = cfg.audio.bgm * (quiet ? 0.45 : 1); bgm.gain.setTargetAtTime(v * 0.12, t, 0.03); bgm.gain.setTargetAtTime(v, t + sec, 0.25) }
const ready = (k, gap) => { const t = performance.now(); if (!ctx || t - (last[k] || 0) < gap) return false; last[k] = t; return true }
export function hit(name, vol = 1, rate = 1) {
  if (!buf[name] || !ready(name, 50)) return
  const s = ctx.createBufferSource(), g = ctx.createGain(); s.buffer = buf[name]; s.playbackRate.value = rate * (0.94 + Math.random() * 0.12); g.gain.value = vol; s.connect(g); g.connect(sfx); s.start()
}
const VOICE = {
  wool: { f: 262, w: 'triangle', d: 0.09, v: 0.3, n: 0.05 }, rope: { f: 131, w: 'triangle', d: 0.12, v: 0.4, n: 0.16 },
  silk: { f: 784, w: 'sine', d: 0.2, v: 0.16, n: 0 }, wire: { f: 330, w: 'square', d: 0.07, v: 0.1, n: 0.03 },
}
const SCALE = [0, 2, 4, 7, 9]
export function pop(mat, n) {
  if (!ready('pop', 34)) return
  const v = VOICE[mat], k = Math.min(24, Math.floor(n / 3)), f = v.f * 2 ** (Math.floor(k / 5) + SCALE[k % 5] / 12), t = ctx.currentTime
  const o = ctx.createOscillator(), g = ctx.createGain(); o.type = v.w; o.frequency.setValueAtTime(f * 1.25, t); o.frequency.exponentialRampToValueAtTime(f, t + 0.025)
  g.gain.setValueAtTime(v.v, t); g.gain.exponentialRampToValueAtTime(0.001, t + v.d); o.connect(g); g.connect(sfx); o.start(t); o.stop(t + v.d + 0.02)
  if (v.n) { const s = ctx.createBufferSource(), q = ctx.createGain(); s.buffer = buf.noise; q.gain.setValueAtTime(v.n, t); q.gain.exponentialRampToValueAtTime(0.001, t + 0.04); s.connect(q); q.connect(sfx); s.start(t, Math.random() * 0.8, 0.05) }
}
// 铁丝弹开：一声带回弹的“嘣”
export function spring() {
  if (!ready('spring', 90)) return
  const t = ctx.currentTime, o = ctx.createOscillator(), w = ctx.createOscillator(), wg = ctx.createGain(), g = ctx.createGain(); o.type = 'triangle'; o.frequency.setValueAtTime(520, t); o.frequency.exponentialRampToValueAtTime(150, t + 0.26)
  w.frequency.value = 26; wg.gain.value = 70; w.connect(wg); wg.connect(o.frequency); g.gain.setValueAtTime(0.34, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.3); o.connect(g); g.connect(sfx); o.start(t); w.start(t); o.stop(t + 0.32); w.stop(t + 0.32)
}
export function blip(up = true) {
  if (!ready('blip', 60)) return
  const t = ctx.currentTime, o = ctx.createOscillator(), g = ctx.createGain(); o.type = 'triangle'; o.frequency.setValueAtTime(up ? 300 : 420, t); o.frequency.exponentialRampToValueAtTime(up ? 520 : 240, t + 0.07)
  g.gain.setValueAtTime(0.3, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.1); o.connect(g); g.connect(sfx); o.start(t); o.stop(t + 0.12)
}
export function tension(v) { if (ctx) { creakGain.gain.setTargetAtTime(v * 0.14, ctx.currentTime, 0.04); creak.filter.frequency.setTargetAtTime(320 + v * 520, ctx.currentTime, 0.05) } }
document.addEventListener('visibilitychange', () => { if (ctx) document.hidden ? ctx.suspend() : ctx.resume() })
