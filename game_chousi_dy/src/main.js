import { cfg, applyConfig } from './config.js'
import { save, settings, commit, commitSettings, wipeSave, hydrate, flushSoon, retryHydrate } from './save.js'
import * as audio from './audio.js'
import { createGame, view } from './scene.js'
import { CanvasUI, MAPV } from './uiCanvas.js'

const roundUrl = './ui/btn_round.png'
const panelUrl = './ui/panel.png'
const wideUrl = './ui/btn_wide.png'
const plainUrl = './ui/btn_wide_plain.png'
const wait = ms => new Promise(r => setTimeout(r, ms))
const img = {}, keep = []
const C = 'assets/images/characters/', U = 'assets/images/ui/', B = 'assets/images/backgrounds/'
const CHARS = ['apple', 'apple_l', 'apple_panic', 'apple_r', 'basket', 'bell', 'bell_l', 'bell_r', 'cat_awake', 'cat_sleep', 'crate', 'cushion', 'egg', 'egg_broken', 'egg_happy', 'egg_l', 'egg_r', 'face_panic', 'face_worry', 'pot', 'pot_l', 'pot_r', 'scissors', 'spider', 'trap', 'trap_pressed']
const UIS = ['title', 'title_cut', 'title_rope', 'star', 'hand', 'ic_pause', 'ic_restart', 'ic_home', 'ic_sound', 'ic_music', 'ic_lock', 'ic_progress']
const TIPS = {
  pull: '捏住线团，往外拽', slow: '慢慢抽，快了会甩飞', both: '另一头也能抽', stop: '抽哪边的线头，就往哪边掉', shake: '左右抖一抖，结就开了',
  trap: '快抽，把花盆甩过按钮', lock: '红线被蓝线捆住了', scissors: '花盆落地前，剪刀不能掉', mix: '铃铛掉地上，会吵醒猫', cat: '东西砸地上，会吵醒猫', avoid: '别让苹果压到按钮', duo: '蓝线上有个结，先抖开', hint: '试试发亮的这一头', world: '点一下线团，把世界织回来',
}
const HELP = { pull: '往外拽，或转着圈绕，都能出线', slow: '转圈稳稳落，猛拽甩出去', both: '两头都能抽，先后不一样', stop: '抽哪边的线头，就往哪边掉', shake: '遇到结，左右抖几下', cat: '东西重重砸地，猫就醒了', avoid: '压到坏笑按钮就得重来', trap: '快抽能把东西甩得更远', lock: '被捆住的线，要先拆外面那根' }
const PIC = { '1-1': 'yarnball', '1-2': 'face_worry', '1-3': 'crate', fruit: 'apple', '1-4': 'spider', wire: 'btn_round', chain: 'face_panic', '2-1': 'egg', '2-2': 'bell', '2-3': 'basket', steer: 'apple_l', '2-4': 'cat_sleep', button: 'trap', '3-1': 'pot', '3-2': 'bell_l', '3-3': 'scissors', duo: 'bell_r', '3-4': 'apple_panic', end: 'title' }

let levels = [], scene, game, cur = null, fails = 0, busy = false, tipNow = null, screen = 'loading', token = 0
const PLAYSCR = 'play'
const feedReady = dy.deferFeedReady()
const ui = new CanvasUI(img, action)

// ---------- 素材 ----------
async function load(key, url, tick) {
  for (const gap of [0, 700, 1800]) {
    if (gap) await wait(gap)
    const i = new Image(); i.src = gap ? `${url}${url.includes('?') ? '&' : '?'}r=${gap}` : url; keep.push(i); if (key) img[key] = i
    try { await i.decode(); break } catch { /* 再试 */ }
  }
  tick?.()
}
const fetchLevels = async () => {
  for (const gap of levels.length ? [0] : [0, 700, 1800, 3000]) {
    if (gap) await wait(gap)
    try { const d = await (await fetch('data/levels.json')).json(); if (Array.isArray(d.levels) && d.levels.length) { levels = d.levels; return } } catch { /* 再试 */ }
  }
}

async function boot() {
  await hydrate()
  ui.s.calm = settings.calm
  if (typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches) settings.calm = ui.s.calm = true
  await Promise.all([load('ballLoad', 'assets/images/items/yarnball_load.png'), load('bg0', B + 'bg0.jpg')])
  const s = ui.s, jobs = [], t0 = performance.now(); let done = 0, all = 1
  const tick = () => { done++; s.loading.pct = done / all }
  for (const c of CHARS) jobs.push(load(c, C + c + '.png', tick))
  for (const u of UIS) jobs.push(load(u, U + u + '.png', tick))
  jobs.push(load('yarnball', 'assets/images/items/yarnball.png', tick), load('pin', 'assets/images/items/pin.png', tick), load('btn_round', roundUrl, tick), load('panel', panelUrl, tick), load('btn_wide', wideUrl, tick), load('btn_wide_plain', plainUrl, tick))
  for (const n of [1, 2, 3]) jobs.push(load('bg' + n, B + `bg${n}.jpg`, tick))
  all = jobs.length + audio.AUDIO_COUNT + 1
  jobs.push(audio.loadAudio(tick), fetchLevels().then(tick))
  // 加载线团沿曲线路径滚动
  const path = [[-1200, 420], [-300, 420], [60, 420], [40, 640], [240, 640], [330, 470], [430, 500], [420, 760], [560, 740], [640, 560], [560, 540]]
  let run = true
  const roll = () => {
    if (!run) return
    const p = clamp(done / all, 0, 1) * (path.length - 1), i = Math.min(path.length - 2, Math.floor(p)), k = p - i
    s.loading.ball.x = path[i][0] + (path[i + 1][0] - path[i][0]) * k
    s.loading.ball.y = path[i][1] + (path[i + 1][1] - path[i][1]) * k
    requestAnimationFrame(roll)
  }
  roll(); await Promise.all(jobs)
  const tex = { ...img }; delete tex.ballLoad
  await new Promise(r => { ({ game, scene } = createGame(tex, (type, d) => (type === 'ready' ? r() : onScene(type, d)), ui)) })
  await wait(Math.max(0, 500 - (performance.now() - t0))); run = false
  s.loading.show = false
  suspendTitleRope()
  await wipe(() => enter(progress().id))
  feedReady()
}
const clamp = (v, a, b) => Math.max(a, Math.min(b, v))

// ---------- 界面切换 ----------
function only(name) {
  screen = name
  const s = ui.s
  s.screen = name
  s.result.show = false; s.pause.show = false; s.ask.show = false
  s.hud.tipOn = false; s.hud.shoutOn = false; s.hud.guide = null
  if (name !== PLAYSCR) { scene?.close(); setTip(null) }
}
async function wipe(fn) {
  if (busy) return
  busy = true; ui.s.wipe = 'in'; ui.s.wipeT = performance.now()
  await wait(settings.calm ? 20 : 270)
  try { await fn() } finally { ui.s.wipe = 'out'; ui.s.wipeT = performance.now(); busy = false; setTimeout(() => { if (!busy) ui.s.wipe = '' }, 380) }
}
const cleared = id => !!save.cleared[id]
const index = id => levels.findIndex(l => l.id === id)
const progress = () => levels.find(l => !cleared(l.id)) || levels.find(l => l.id === save.at) || levels[0]

function showTitle() {
  only('title'); ui.s.title.t = performance.now(); audio.music('play')
  hangRope()
}
const ROW = 204, TOP = 110, PX = 150
// 进度列表总高与最大滚动量：与原作 #mapView 内容区高度（clientHeight = 1032）一致
const mapScrollMax = () => Math.max(0, TOP + Math.max(0, levels.length - 1) * ROW + 120 - MAPV.innerH)
function showMap() {
  only('map'); audio.music('play')
  const m = ui.s.map
  const at = Math.max(0, levels.indexOf(progress())), all = levels.every(l => cleared(l.id))
  m.at = at; m.all = all
  m.items = levels.map((l, i) => {
    const can = cleared(l.id) || i === at
    return {
      name: l.name, cleared: cleared(l.id), stars: save.stars[l.id] || (cleared(l.id) ? 1 : 0),
      pic: can ? (PIC[l.id] || (img[l.bodies?.[0]?.kind] ? l.bodies?.[0]?.kind : 'yarnball')) : 'ic_lock',
      hasGoals: !!(l.goals && l.goals.length),
    }
  })
  m.done = levels.filter(l => cleared(l.id)).length
  m.length = save.length
  m.canReset = !!m.done || !!save.length
  m.scroll = clamp(TOP + at * ROW - MAPV.innerH / 2, 0, mapScrollMax())
}

// ---------- 关卡流程 ----------
async function start(id) { fails = 0; await wipe(async () => { await fetchLevels(); enter(id || progress().id) }) }
function enter(id, retried = false) {
  const l = levels.find(q => q.id === id) || levels[0], fin = l.final; cur = l; token++
  only(PLAYSCR); ui.s.hud.bg = fin ? 0 : l.ch; ui.s.hud.fg = l.ch > 1 ? '#fbf0d9' : '#3a1230'
  audio.music(l.ch === 3 ? 'sneak' : 'play', !!fin)
  ui.s.hud.again = !fin; ui.s.hud.shout = ''; ui.s.hud.shoutOn = false
  scene.open(l, { retried }); goalsUI(l)
  if (l.tip === 'pull' && !cleared(id)) { setTip(null); guideOn() }
  else if (l.hard || (l.tip && (fails || !save.seen[l.tip]))) setTip(l.tip === 'shake' ? null : l.tip)
  else setTip(null)
  if (l.solve && fails >= (l.hard ? 3 : 1)) hint()
}
function goalsUI(l) {
  const h = ui.s.hud
  h.title = `关卡${index(l.id) + 1}-${l.name}`
  h.goals = (l.goals || []).map(g => ({ text: g.text, must: !!g.must, star: !g.must, lost: false, cnt: '' }))
}
function setTip(k) { guideOff(); tipNow = k; ui.s.hud.tip = k ? TIPS[k] : ''; ui.s.hud.tipOn = !!k }
function learn(k) { if (!save.seen[k]) { save.seen[k] = true; commit() } }
let guideT = 0
function guideOff() { clearInterval(guideT); guideT = 0; ui.s.hud.guide = null }
const READ = 2600, READ2 = 3200
function guideOn() {
  let last = -1, still = 0, idle = 99, loops = 0, seen = 0, told = 0
  const tick = () => {
    const w = scene.world, s = w?.strands[0], e = s?.ends.find(q => q.on); if (!e) return
    if (!['play', 'done'].includes(scene.mode)) { ui.s.hud.guide = null; return }
    const over = !!s.run || !w.left(s), n = s.total - w.left(s), h = e.chain.at(-1)
    still = e.held && n === last ? still + 1 : 0; last = n; idle = e.held ? 0 : idle + 1; if (e.held && e.loop) loops++
    const both = told > 0 || (seen >= READ && (loops >= 14 || over))
    let say, ring = false, show = false
    if (both && told < READ2) { say = '来回拽、转圈，都行'; told += 60 }
    else if (over) { if (both) { guideOff(); return } say = '转着圈拽，也能出线'; seen += 60 }
    else {
      show = !e.held && idle >= 9; ring = e.held && n > 0 && (both ? still >= 16 : n >= 4 || still >= 16)
      say = !e.held ? (!show ? '' : n ? '捏住线团，接着拽' : '按住线团，往外拽') : ring ? '转着圈拽，也能出线' : both ? '' : still >= 16 ? '往外拽远一点' : '别松手，一直拽'
      if (ring) seen += 60
    }
    ui.s.hud.guide = {
      say,
      hand: show ? { x: h.x, y: h.y } : null,
      arrow: show || (e.held && n < 4 && !ring && !over) ? { x: h.x, y: h.y } : null,
      ring: ring ? { x: Math.max(140, Math.min(580, h.x)), y: h.y } : null,
    }
  }
  tick(); guideT = setInterval(tick, 60)
}
function hint() {
  const w = scene.world, q = cur.solve?.find(([s]) => w && w.left(w.strands[s]) > 0)
  scene.hint = q || null
  if (q && scene.mode === 'play') { setTip('hint'); if (cur.hint) ui.s.hud.tip = cur.hint }
}

function reweave(dur) {
  if (busy || !scene.world || scene.mode === 'rewind') return
  const id = cur.id, my = token, fresh = fetchLevels()
  ui.s.result.show = false; ui.s.pause.show = false; setTip(null)
  audio.music(cur.ch === 3 ? 'sneak' : 'play', !!cur.final)
  scene.rewind(async () => { await fresh; if (my === token) enter(id, true) }, dur)
}
async function onScene(type, d) {
  if (type === 'pop') {
    if (d === 14 && tipNow && !['hint', 'shake'].includes(tipNow)) { learn(tipNow); setTip(null) }
    if (d % 6 === 0 && scene.hint) hint()
  } else if (type === 'goals') {
    if (!cur?.goals) return
    const hs = ui.s.hud.goals
    cur.goals.forEach((g, i) => {
      const el = hs[i]; if (!el) return
      if (g.type === 'all') el.cnt = ` ${d.bodies.filter(b => d.on(b, g.on)).length}/${d.bodies.length}`
      const early = ['unbroken', 'cat', 'soft', 'retry', 'hold'].includes(g.type) || (g.type === 'first' && d.log.some(e => e.type === 'release')) || (g.type === 'on' && d.bodies.find(b => b.id === g.b)?.on && g.on !== 'basket')
      el.lost = (early || d.doom?.g === g || (g.type === 'all' && d.bodies.some(b => b.on === 'floor'))) && !d.goal(g)
    })
    if (d.strands.some(s => s.ends.some(e => e.stuck && 'load' in e.stuck)) && tipNow !== 'shake') setTip('shake')
  } else if (type === 'knot') { if (tipNow === 'shake') setTip(null); learn('shake') }
  else if (type === 'locked') {
    learn('lock')
    if (!scene.hint) { setTip('lock'); ui.s.hud.tip = `先拆${{ red: '红', blue: '蓝', yellow: '黄' }[scene.world.strands[d.by].color] || '上面'}线，它捆着这一根` }
  }
  else if (type === 'worldbutton') { d === 'r' ? reweave(0.8) : pause() }
  else if (type === 'fail') {
    fails++; setTip(null); const h = ui.s.hud; h.shout = d.why + '！'; h.shoutOn = true; const my = token
    await wait(950); if (my === token) { h.shoutOn = false; reweave(1.2) }
  } else if (type === 'done') finish(d)
  else if (type === 'rest') {
    setTip(null)
    if (cur.final) {
      const my = token
      scene.rewind(async () => { if (my === token) { save.finale = true; commit(); await wait(250); wipe(showTitle) } }, 2.2)
    } else reweave(1)
  }
}
async function finish(w) {
  const l = cur, my = token, len = Math.max(1, Math.round(scene.total / 100)); if (!guideT) setTip(null)
  save.at = levels[(index(l.id) + 1) % levels.length].id
  if (l.final) {
    save.cleared[l.id] = true; save.length += len; commit()
    await wait(500); if (my !== token) return; scene.mode = 'rest'; setTip('world'); return
  }
  const got = (l.goals || []).map(g => w.goal(g)), n = 1 + (got.length ? Math.round(2 * got.filter(Boolean).length / got.length) : 0)
  save.cleared[l.id] = true; save.length += len; if (l.goals) save.stars[l.id] = Math.max(save.stars[l.id] || 0, n); commit()
  while (guideT) { await wait(100); if (my !== token) return }
  audio.hit('win', 0.8); await wait(settings.calm ? 200 : 650); if (my !== token) return
  const r = ui.s.result
  r.title = !l.goals ? ['拆光了', '一根不剩', '全散架了', '干干净净'][index(l.id) % 4] : n === 3 ? '拆得漂亮' : '拆光了'
  r.hasGoals = !!l.goals; r.stars = n; r.len = 0
  r.goals = (l.goals || []).map((g, i) => ({ text: g.text, ok: got[i] }))
  r.next = levels[index(l.id) + 1]?.final ? '最后一根' : '下一关'
  r.show = true
  const t0 = performance.now()
  const f = t => { if (!r.show || my !== token) return; const k = Math.min(1, (t - t0) / 700); r.len = Math.round(len * (1 - (1 - k) ** 3)); if (k < 1) requestAnimationFrame(f) }
  f(t0)
  for (let k = 1; k <= n && l.goals; k++) setTimeout(() => { if (my === token) audio.blip() }, 350 + k * 200)
}

// ---------- 暂停与设置 ----------
let before = null
function pause() {
  const p = ui.s.pause
  if (p.show || busy) return
  if (screen === PLAYSCR) { if (!scene.world || !['play', 'rest'].includes(scene.mode) || ui.s.result.show) return; scene.up(); before = scene.mode; scene.mode = 'pause' }
  const inGame = screen === PLAYSCR
  p.inGame = inGame; p.music = settings.music; p.sfx = settings.sfx; p.calm = settings.calm; p.wipeAsk = false
  p.help = Object.keys(HELP).filter(k => k === 'pull' || save.seen[k]).map(k => HELP[k])
  p.show = true
}
function resume() {
  ui.s.pause.show = false
  if (screen === PLAYSCR && scene.mode === 'pause') scene.mode = before
}
const toggle = k => {
  settings[k] = !settings[k]; commitSettings(); audio.volumes()
  ui.s.calm = ui.s.pause.calm = settings.calm
  if (k === 'calm' && screen === 'title') hangRope()
}
function action(act) {
  audio.unlock(); audio.blip()
  switch (act) {
    case 'start': start(); break
    case 'map': wipe(showMap); break
    case 'title': wipe(showTitle); break
    case 'ask': if (!busy) ui.s.ask.show = true; break
    case 'askNo': ui.s.ask.show = false; break
    case 'askYes': if (busy) return; wipeSave(); ui.s.ask.show = false; wipe(showTitle); break
    case 'pause': pause(); break
    case 'resume': resume(); break
    case 'again': if (screen === PLAYSCR) { if (['play', 'rest'].includes(scene.mode)) reweave(0.7) } else reweave(0.9); break
    case 'next': { const n = levels[index(cur.id) + 1]; n ? start(n.id) : wipe(showTitle); break }
    case 'music': toggle('music'); break
    case 'sfx': toggle('sfx'); break
    case 'calm': toggle('calm'); break
    case 'wipe': {
      const p = ui.s.pause
      if (!p.wipeAsk) { p.wipeAsk = true; return }
      wipeSave(); p.show = false; showTitle(); break
    }
  }
}
let ropeT = 0
function hangRope() { clearInterval(ropeT); ropeT = setInterval(() => { if (screen === 'title') ui.s.title.t = performance.now() }, 100) }
function suspendTitleRope() { clearInterval(ropeT); ropeT = 0 }

// ---------- 指针（统一换算到 720×1280 设计坐标） ----------
// 触控/指针统一按标准 clientX/Y 归一化到上屏画布，再还原为设计坐标（与 scene.js 的等比居中变换严格互逆）。
// 上屏画布是 fixed inset:0 的全视口层，clientX/Y 以视口左上角为原点；但真机原生
// getBoundingClientRect() 可能返回带系统栏/窗口偏移的原生矩形（left/top>0，宽高仍等于视口），
// 此时再扣一次 left/top 会把命中区整体上移（要偏下点才中）。因此：
//   - 画布尺寸≈视口（铺满视口）：原点就是视口左上角，不再减 rect.left/top；
//   - 画布确实小于视口（嵌在容器里）：沿用 rect.left/top 扣除。
const at = e => {
  const display = document.getElementById('display'), r = display.getBoundingClientRect()
  const vw = window.innerWidth || 0, vh = window.innerHeight || 0
  // cover：画布尺寸≈视口（铺满视口）→ clientX/Y 原点就是视口左上角，不再减 rect.left/top
  //（真机原生 rect 可能带系统栏/窗口偏移；窗口 innerHeight 也可能因宿主叠层与画布高度不一致，故仍用 rect 宽高做比例）
  const cover = vw > 0 && vh > 0 && r.width >= vw - 2 && r.height >= vh - 2
  const left = cover ? 0 : r.left, top = cover ? 0 : r.top
  const px = r.width > 0 ? (e.clientX - left) * display.width / r.width : 0
  const py = r.height > 0 ? (e.clientY - top) * display.height / r.height : 0
  return [(px - view.dx) / view.scale, (py - view.dy) / view.scale]
}
const SLOP = 40
let pid = null, uiDrag = null
addEventListener('pointerdown', e => {
  audio.unlock()
  if (pid !== null) return
  const [x, y] = at(e)
  const h = ui.hit(x, y)
  if (h) { pid = e.pointerId; uiDrag = { act: h.act, x, y, down: y, scroll: 0 }; return }
  // 只有落在列表视口内的拖动才滚动（原作滚动发生在 #mapView 内）
  if (screen === 'map' && y >= MAPV.top && y <= MAPV.bottom) { pid = e.pointerId; uiDrag = { act: 'scroll', x, y, down: y, scroll: ui.s.map.scroll }; return }
  if (screen !== PLAYSCR) return
  pid = e.pointerId; scene.down(x, y)
}, true)
addEventListener('pointermove', e => {
  if (e.pointerId !== pid) return
  const [x, y] = at(e)
  if (uiDrag?.act === 'scroll') {
    ui.s.map.scroll = clamp(uiDrag.scroll - (y - uiDrag.down), 0, mapScrollMax())
    return
  }
  // 在按钮上按下后滑动/拖拽离开视为取消，不误触发
  if (uiDrag) { if (Math.abs(x - uiDrag.x) > SLOP || Math.abs(y - uiDrag.down) > SLOP) { uiDrag = null; pid = null } return }
  if (screen === PLAYSCR) scene.move(x, y)
}, true)
for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) {
  addEventListener(t, e => {
    if (e.pointerId !== pid) return
    if (uiDrag && uiDrag.act !== 'scroll' && t === 'pointerup') {
      const [x, y] = at(e)
      if (Math.abs(x - uiDrag.x) < SLOP && Math.abs(y - uiDrag.down) < SLOP) action(uiDrag.act)
    }
    uiDrag = null; pid = null; scene?.up()
  }, true)
}
addEventListener('keydown', e => {
  audio.unlock()
  if (e.key === 'Escape') { if (ui.s.ask.show) ui.s.ask.show = false; else ui.s.pause.show ? resume() : pause() }
  if ((e.key === 'r' || e.key === 'R') && screen === PLAYSCR && scene.mode === 'play') reweave(0.7)
})
const cancelPointer = () => { pid = null; uiDrag = null; scene?.up?.() }
addEventListener('blur', cancelPointer)
addEventListener('contextmenu', e => e.preventDefault())
addEventListener('pagehide', () => { flushSoon(); audio.pause() })
// 宿主生命周期：切后台停声、清触点并尽量落盘；回前台恢复声音、刷新安全区并重试读档
function onLifecycle(state) {
  if (!state) return
  if (state.type === 'hide') { cancelPointer(); audio.pause(); flushSoon() }
  else if (state.type === 'show') { audio.resume(); retryHydrate() }
}
if (typeof dy !== 'undefined' && typeof dy.onLifecycleChange === 'function') {
  try { dy.onLifecycleChange(onLifecycle) } catch { /* 旧宿主忽略 */ }
}

// ---------- 调节面板 ----------
addEventListener('muse:config-updated', e => { applyConfig(e.detail || {}); if (scene?.world) Object.assign(scene.world.cfg, cfg.feel); audio.volumes() })
addEventListener('muse:tuning-action', e => {
  const k = e.detail?.key; if (!scene) return
  if (k === 'debug.restart' && screen === PLAYSCR && scene.mode === 'play') reweave(0.5)
  if (k === 'debug.next') { const n = levels[(cur && screen === PLAYSCR ? index(cur.id) + 1 : 0) % levels.length]; if (n) start(n.id) }
  if (k === 'debug.unlock') { levels.forEach(l => { save.cleared[l.id] = true }); commit(); if (screen === 'map') showMap() }
})
window.__museMonitors = {
  'debug.left': () => scene?.world ? scene.world.strands.reduce((n, s) => n + scene.world.left(s), 0) : 0,
  'debug.points': () => scene?.world ? scene.world.strands.reduce((n, s) => n + scene.world.left(s) + s.ends.reduce((m, e) => m + e.chain.length, 0), 0) : 0,
  'debug.fps': () => game ? Math.round(game.loop.actualFps) : 0,
}
if (globalThis.__CHOUSI_DEV__) window.__chousi = { get scene() { return scene }, start, get cur() { return cur }, get screen() { return screen } }
boot()
