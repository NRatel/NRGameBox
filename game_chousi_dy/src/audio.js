import { cfg } from './config.js'
import { settings } from './save.js'

const NAMES = ['thud', 'wood', 'egg', 'cat', 'bell', 'trap', 'snip', 'win', 'collapse']
const files = { play: 'assets/audios/bgm_play.mp3', sneak: 'assets/audios/bgm_sneak.mp3' }
for (const n of NAMES) files[n] = `assets/audios/sfx_${n}.mp3`
for (const m of ['wool', 'rope', 'silk', 'wire']) files['pop_' + m] = `assets/audios/sfx_pop_${m}.mp3`
files.spring = 'assets/audios/sfx_spring.mp3'
files.blip_up = 'assets/audios/sfx_blip_up.mp3'
files.blip_down = 'assets/audios/sfx_blip_down.mp3'
files.creak = 'assets/audios/sfx_creak.mp3'
export const AUDIO_COUNT = Object.keys(files).length

const raw = {}, buf = {}, last = {}
let ctx, sfx, bgm, creak, creakGain, track = null, want = 'play', quiet = false

export async function loadAudio(tick) {
  await Promise.all(Object.entries(files).map(async ([k, url]) => {
    for (const gap of [0, 900]) {
      if (gap) await new Promise(r => setTimeout(r, gap))
      try {
        const r = await fetch(url)
        if (r.ok) { raw[k] = await r.arrayBuffer(); break }
      } catch { /* 再试一次 */ }
    }
    tick()
  }))
}
// 每次重设自动化都先取消旧时间轴、以当前值为锚点再线性过渡，避免事件叠加或跳变
function ramp(param, value, dur) {
  if (!ctx || !param) return
  const t = ctx.currentTime
  if (typeof param.cancelScheduledValues === 'function') param.cancelScheduledValues(t)
  if (typeof param.setValueAtTime === 'function') param.setValueAtTime(typeof param.value === 'number' ? param.value : value, t)
  if (typeof param.linearRampToValueAtTime === 'function') param.linearRampToValueAtTime(value, t + dur)
  else param.value = value
}
// 吱呀声的循环源：等预制的 creak 解码完成后再装 buffer 并起播
function startCreak() {
  if (!ctx || !buf.creak || creak) return
  try {
    creakGain = ctx.createGain(); creakGain.gain.value = 0; creakGain.connect(sfx)
    creak = ctx.createBufferSource(); creak.buffer = buf.creak; creak.loop = true; creak.connect(creakGain); creak.start()
  } catch { creak = null }
}
export function unlock() {
  if (ctx) { if (ctx.state !== 'running' && typeof ctx.resume === 'function') ctx.resume(); return }
  const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return
  ctx = new AC()
  sfx = ctx.createGain(); sfx.connect(ctx.destination)
  bgm = ctx.createGain(); bgm.connect(ctx.destination)
  volumes()
  for (const k in raw) ctx.decodeAudioData(raw[k]).then(b => {
    buf[k] = b
    if (k === 'creak') startCreak()
    if (k === want) music(want)
  }).catch(() => {})
  if (typeof ctx.resume === 'function') ctx.resume()
}
export function volumes() {
  if (!ctx) return
  const v = cfg.audio.bgm * (quiet ? 0.45 : 1)
  ramp(sfx.gain, settings.sfx ? cfg.audio.sfx : 0, 0.03)
  ramp(bgm.gain, settings.music ? v : 0, 0.2)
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
  if (track) { const t = track; t.on = false; clearTimeout(t.timer); ramp(t.g.gain, 0, 0.25); setTimeout(() => t.src.forEach(s => { try { s.stop() } catch { /* 已停 */ } }), 1500) }
  track = lane(key)
}
export function duck(sec = 0.5) {
  if (!ctx || !settings.music) return
  const t = ctx.currentTime, v = cfg.audio.bgm * (quiet ? 0.45 : 1), p = bgm.gain, hold = Math.max(0.07, sec)
  if (typeof p.cancelScheduledValues === 'function') p.cancelScheduledValues(t)
  if (typeof p.setValueAtTime === 'function') p.setValueAtTime(typeof p.value === 'number' ? p.value : v, t)
  if (typeof p.linearRampToValueAtTime === 'function') {
    p.linearRampToValueAtTime(v * 0.12, t + 0.06)
    p.setValueAtTime(v * 0.12, t + hold)
    p.linearRampToValueAtTime(v, t + hold + 0.25)
  }
}
const ready = (k, gap) => { const t = performance.now(); if (!ctx || t - (last[k] || 0) < gap) return false; last[k] = t; return true }
function play(key, vol = 1, rate = 1) {
  const b = buf[key]; if (!b || !ctx) return
  const s = ctx.createBufferSource(), g = ctx.createGain(); s.buffer = b
  s.playbackRate.value = rate; g.gain.value = vol; s.connect(g); g.connect(sfx); s.start()
}
export function hit(name, vol = 1, rate = 1) {
  if (!ready(name, 50)) return
  play(name, vol, rate * (0.94 + Math.random() * 0.12))
}
const VOICE = { wool: 262, rope: 131, silk: 784, wire: 330 }
const SCALE = [0, 2, 4, 7, 9]
export function pop(mat, n) {
  if (!ready('pop', 34)) return
  const base = VOICE[mat] || 262, k = Math.min(24, Math.floor(n / 3))
  const f = base * 2 ** (Math.floor(k / 5) + SCALE[k % 5] / 12)
  play('pop_' + mat, 1, f / base)
}
// 铁丝弹开：一声带回弹的“嘣”
export function spring() { if (ready('spring', 90)) play('spring', 1, 0.94 + Math.random() * 0.12) }
export function blip(up = true) { if (ready('blip', 60)) play(up ? 'blip_up' : 'blip_down') }
export function tension(v) {
  if (!ctx || !creak || !creakGain) return
  ramp(creakGain.gain, v * 0.14, 0.04)
  ramp(creak.playbackRate, 0.7 + v * 0.7, 0.05)
}
export function pause() {
  if (ctx && ctx.state === 'running' && typeof ctx.suspend === 'function') { try { ctx.suspend() } catch { /* 忽略 */ } }
}
export function resume() {
  if (ctx && ctx.state === 'suspended' && typeof ctx.resume === 'function') { try { ctx.resume() } catch { /* 忽略 */ } }
}
document.addEventListener('visibilitychange', () => {
  if (!ctx) return
  if (document.hidden) pause()
  else resume()
})
