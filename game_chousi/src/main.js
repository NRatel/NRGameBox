import { cfg, applyConfig } from './config.js'
import { save, settings, commit, commitSettings, wipeSave } from './save.js'
import * as audio from './audio.js'
import { createGame } from './scene.js'
import panelUrl from './ui/panel.webp'
import wideUrl from './ui/btn_wide.webp'
import roundUrl from './ui/btn_round.webp'
import { swingRope } from './rope.js'

const $ = id => document.getElementById(id)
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

// ---------- 素材 ----------
async function load(key, url, tick) {
  for (const gap of [0, 700, 1800]) { // 偶尔取不到就再取两次，仍失败也放行
    if (gap) await wait(gap)
    const i = new Image(); i.src = gap ? `${url}${url.includes('?') ? '&' : '?'}r=${gap}` : url; keep.push(i); if (key) img[key] = i
    try { await i.decode(); break } catch { /* 再试 */ }
  }
  tick?.()
}
const fetchLevels = async () => {
  for (const gap of levels.length ? [0] : [0, 700, 1800, 3000]) { // 已有内容时读不到就沿用上一次的
    if (gap) await wait(gap)
    try { const d = await (await fetch('data/levels.json')).json(); if (Array.isArray(d.levels) && d.levels.length) { levels = d.levels; return } } catch { /* 再试 */ }
  }
}

function thread(g, d, part = 1) {
  g.innerHTML = [['#3a1230', 25], ['#e3262b', 16], ['#ff7a66', 4]].map(([c, w], i) => `<path d="${d}" stroke="${c}" stroke-width="${w}"${i === 2 ? ' stroke-dasharray="3 13"' : ''}/>`).join('')
  const L = g.firstChild.getTotalLength()
  if (part < 1) g.querySelectorAll('path').forEach((p, i) => { if (i < 2) p.setAttribute('stroke-dasharray', `${L * part} ${L + 50}`); else p.setAttribute('visibility', 'hidden') })
  return L
}
const LOADPATH = 'M -1200 420 L -300 420 C 60 420 40 640 240 640 S 330 470 430 500 S 420 760 560 740 S 640 560 560 540'

async function boot() {
  document.body.classList.toggle('calm', settings.calm)
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) { settings.calm = true; document.body.classList.add('calm') }
  await Promise.all([load('ballLoad', 'assets/images/items/yarnball_load.webp'), load('bg0', B + 'bg0.webp')])
  backdrop(0); $('loadBall').src = img.ballLoad.src; $('loading').hidden = false
  const g = $('loadThread'), jobs = [], t0 = performance.now(); let done = 0, all = 1, shown = 0
  const tick = () => { done++ }
  for (const c of CHARS) jobs.push(load(c, C + c + '.webp', tick))
  for (const u of UIS) jobs.push(load(u, U + u + '.webp', tick))
  jobs.push(load('yarnball', 'assets/images/items/yarnball.webp', tick), load('pin', 'assets/images/items/pin.webp', tick), load('btn_round', roundUrl, tick), load(null, panelUrl, tick), load(null, wideUrl, tick))
  for (const n of [1, 2, 3]) jobs.push(load('bg' + n, B + `bg${n}.webp`, tick))
  all = jobs.length + 11 + 1
  jobs.push(audio.loadAudio(tick), fetchLevels().then(tick))
  thread(g, LOADPATH); const main = g.firstChild, L = main.getTotalLength(); let run = true
  const roll = () => {
    if (!run) return
    shown += (done / all - shown) * 0.2; const at = 900 + (L - 900) * shown, p = main.getPointAtLength(at), s = 1.15 - shown * 0.45
    g.querySelectorAll('path').forEach((q, i) => { q.setAttribute('stroke-dasharray', i < 2 ? `${at} ${L + 50}` : '3 13'); if (i === 2) q.setAttribute('visibility', 'hidden') })
    $('loadBall').style.transform = `translate(${p.x}px,${p.y}px) scale(${s}) rotate(${shown * 900}deg)`; requestAnimationFrame(roll)
  }
  roll(); await Promise.all(jobs)
  document.querySelectorAll('img[data-src]').forEach(i => { if (img[i.dataset.src]) i.src = img[i.dataset.src].src })
  const tex = { ...img }; delete tex.bg0; delete tex.bg1; delete tex.bg2; delete tex.bg3; delete tex.ballLoad
  await new Promise(r => { ({ game, scene } = createGame(tex, (type, d) => (type === 'ready' ? r() : onScene(type, d)))) })
  await wait(Math.max(0, 500 - (performance.now() - t0))); run = false
  await wipe(() => enter(progress().id)) // 打开就直接玩当前关，主界面从暂停里回
}

// ---------- 界面切换 ----------
let bgNow = null
function backdrop(n) { if (bgNow === n) return; bgNow = n; $('bg').style.backgroundImage = `url(${img['bg' + n]?.src || ''})`; document.documentElement.style.setProperty('--fg', n > 1 ? '#fbf0d9' : '#3a1230') }
function only(name) { screen = name; for (const s of ['loading', 'title', 'map', 'hud']) $(s).hidden = s !== (name === PLAYSCR ? 'hud' : name); $('result').hidden = true; $('pause').hidden = true; $('ask').hidden = true; $('floor').hidden = name !== PLAYSCR; $('game').classList.toggle('live', name === PLAYSCR); if (name !== PLAYSCR) { scene?.close(); setTip(null) } }
async function wipe(fn) {
  if (busy) return; busy = true; const w = $('wipe'); w.className = 'in'; await wait(settings.calm ? 20 : 270)
  try { await fn() } finally { w.className = 'out'; busy = false; setTimeout(() => { if (!busy) w.className = '' }, 380) }
}
const cleared = id => !!save.cleared[id]
const index = id => levels.findIndex(l => l.id === id)

// 进度停在哪一关：第一个没拆过的；全拆完后从头再来一轮
const progress = () => levels.find(l => !cleared(l.id)) || levels.find(l => l.id === save.at) || levels[0]

function showTitle() {
  only('title'); backdrop(0); audio.music('play')
  hangRope()
}
const ROW = 204, TOP = 110, PX = 150
function showMap() { // 只看不点：一根线从头串到尾，抽到哪关线团就停在哪关
  only('map'); backdrop(0); audio.music('play')
  const at = levels.indexOf(progress()), all = levels.every(l => cleared(l.id)), H = TOP + (levels.length - 1) * ROW + 120, y = i => TOP + i * ROW
  const path = (from, to) => { let d = `M ${PX} ${y(from)}`; for (let i = from + 1; i <= to; i++) { const k = i % 2 ? 46 : -46; d += ` C ${PX + k} ${y(i - 1) + 60} ${PX + k} ${y(i) - 60} ${PX} ${y(i)}` } return d }
  const end = all ? levels.length - 1 : at
  $('mapRoll').style.height = H + 'px'; const svg = $('mapThread').parentNode; svg.setAttribute('viewBox', `0 0 720 ${H}`)
  $('mapSeam').setAttribute('d', end < levels.length - 1 ? path(end, levels.length - 1) : ''); thread($('mapThread'), `M ${PX} -200 L ${path(0, end).slice(2)}`)
  $('patches').innerHTML = levels.map((l, i) => {
    const can = cleared(l.id) || i === at, n = save.stars[l.id] || (cleared(l.id) ? 1 : 0)
    return `<li class="patch${can ? '' : ' shut'}${i === at ? ' now' : ''}" data-id="${esc(l.id)}" style="top:${y(i)}px"><span class="sq"><img class="pic" alt="" src="${(can ? (img[PIC[l.id]] || img[l.bodies?.[0]?.kind] || img.yarnball) : img.ic_lock).src}">${i === at ? `<img class="ball" alt="" src="${img.yarnball.src}">` : ''}</span><span class="nm">${can ? esc(l.name) : '还没拆到'}${cleared(l.id) && l.goals?.length ? `<span class="st">${[1, 2, 3].map(k => `<img alt="" class="${k <= n ? '' : 'no'}" src="${img.star.src}">`).join('')}</span>` : ''}</span></li>`
  }).join('')
  const done = levels.filter(l => cleared(l.id)).length
  $('bReset').hidden = !done && !save.length
  $('mapLen').textContent = done ? `拆了 ${done} 关，抽出 ${save.length} 米线` : '还没开始拆'
  $('mapView').scrollTop = y(at) - $('mapView').clientHeight / 2
}
{ // 鼠标也能像手指一样拖着看
  const v = $('mapView'); let from = null
  v.addEventListener('pointerdown', e => { if (e.pointerType === 'mouse' && !e.button) { from = [e.clientY, v.scrollTop]; v.setPointerCapture(e.pointerId) } })
  v.addEventListener('pointermove', e => { if (from) v.scrollTop = from[1] - (e.clientY - from[0]) / Math.min(innerWidth / 720, innerHeight / 1280) })
  for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) v.addEventListener(t, () => { from = null })
}

// ---------- 关卡流程 ----------
async function start(id) { fails = 0; await wipe(async () => { await fetchLevels(); enter(id || progress().id) }) }
function enter(id, retried = false) {
  const l = levels.find(q => q.id === id) || levels[0], fin = l.final; cur = l; token++
  only(PLAYSCR); backdrop(fin ? 0 : l.ch); $('floor').hidden = false; audio.music(l.ch === 3 ? 'sneak' : 'play', !!fin)
  $('bPause').hidden = $('bAgain').hidden = !!fin; $('goals').hidden = !!fin; $('shout').className = ''
  scene.open(l, { retried }); goalsUI(l)
  if (l.tip === 'pull' && !cleared(id)) { setTip(null); guideOn() }
  else if (l.hard || (l.tip && (fails || !save.seen[l.tip]))) setTip(l.tip === 'shake' ? null : l.tip)
  else setTip(null)
  if (l.solve && fails >= (l.hard ? 3 : 1)) hint() // 教学章失败一次就指路，解谜章三次
}
function goalsUI(l) {
  $('goals').innerHTML = `<h1>关卡${index(l.id) + 1}-${esc(l.name)}</h1>` + (l.goals || []).map((g, i) => `<div data-i="${i}" class="${g.must ? 'must' : ''}">${g.must ? '目标：' : `<img alt="" src="${img.star.src}">`}${esc(g.text)}${g.type === 'all' ? '<span class="cnt"></span>' : ''}</div>`).join('')
  const h = $('goals').firstChild; h.style.fontSize = ''; if (h.scrollWidth > h.clientWidth) h.style.fontSize = Math.max(28, Math.floor(38 * h.clientWidth / h.scrollWidth)) + 'px' // 自己起的长名字缩一缩
}
const esc = s => String(s ?? '').replace(/[<>&"]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' })[c])
function setTip(k) { guideOff(); tipNow = k; const t = $('tip'); if (k) { t.textContent = TIPS[k]; t.className = 'on' } else t.className = '' }
function learn(k) { if (!save.seen[k]) { save.seen[k] = true; commit() } }
// 第一关引导：看玩家正在做什么，只说下一步；开始塌了就收
let guideT = 0
const put = (el, x, y) => { el.style.left = x + 'px'; el.style.top = y + 'px' }
function guideOff() { clearInterval(guideT); guideT = 0; $('guide').hidden = true }
const READ = 2600, READ2 = 3200 // 两句话各自至少停留多久（毫秒），够慢慢读完
function guideOn() {
  let last = -1, still = 0, idle = 99, loops = 0, seen = 0, told = 0 // loops：转圈多久；seen/told：两句各显示了多久
  const tick = () => {
    const w = scene.world, s = w?.strands[0], e = s?.ends.find(q => q.on), box = $('guide'); if (!e) return
    if (!['play', 'done'].includes(scene.mode)) { box.hidden = true; return }
    const over = !!s.run || !w.left(s), n = s.total - w.left(s), h = e.chain.at(-1); if (over) learn('pull')
    still = e.held && n === last ? still + 1 : 0; last = n; idle = e.held ? 0 : idle + 1; if (e.held && e.loop) loops++
    const both = told > 0 || (seen >= READ && (loops >= 14 || over)) // 第一句读够了，且转过圈或已经开塌，才换第二句
    let say, ring = false, show = false
    if (both && told < READ2) { say = '来回拽、转圈，都行'; told += 60 }
    else if (over) { if (both) { guideOff(); return } say = '转着圈拽，也能出线'; seen += 60 }
    else {
      show = !e.held && idle >= 9; ring = e.held && n > 0 && (both ? still >= 16 : n >= 4 || still >= 16)
      say = !e.held ? (!show ? '' : n ? '捏住线团，接着拽' : '按住线团，往外拽') : ring ? '转着圈拽，也能出线' : both ? '' : still >= 16 ? '往外拽远一点' : '别松手，一直拽'
      if (ring) seen += 60
    }
    if (h && !e.held) { put($('hand'), h.x, h.y); put($('gArrow'), h.x, h.y) }
    if (h && ring && $('gRing').classList.contains('off')) put($('gRing'), Math.max(140, Math.min(580, h.x)), h.y)
    $('gRing').classList.toggle('off', !ring); $('hand').hidden = !show; $('gArrow').classList.toggle('off', !(show || (e.held && n < 4 && !ring && !over))); $('gText').textContent = say; box.hidden = false
  }
  tick(); guideT = setInterval(tick, 60)
}
function hint() { const w = scene.world, q = cur.solve?.find(([s]) => w && w.left(w.strands[s]) > 0); scene.hint = q || null; if (q && scene.mode === 'play') { setTip('hint'); if (cur.hint) $('tip').textContent = cur.hint } }

function reweave(dur) {
  if (busy || !scene.world || scene.mode === 'rewind') return
  const id = cur.id, my = token, fresh = fetchLevels(); $('result').hidden = true; $('pause').hidden = true; setTip(null); audio.music(cur.ch === 3 ? 'sneak' : 'play', !!cur.final)
  scene.rewind(async () => { await fresh; if (my === token) enter(id, true) }, dur)
}
async function onScene(type, d) {
  if (type === 'pop') {
    if (d === 14 && tipNow && !['hint', 'shake'].includes(tipNow)) { learn(tipNow); setTip(null) }
    if (d % 6 === 0 && scene.hint) hint()
  } else if (type === 'goals') {
    if (!cur?.goals) return
    cur.goals.forEach((g, i) => { const el = $('goals').querySelector(`[data-i="${i}"]`); if (!el) return; if (g.type === 'all') el.lastChild.textContent = ` ${d.bodies.filter(b => d.on(b, g.on)).length}/${d.bodies.length}`; const early = ['unbroken', 'cat', 'soft', 'retry', 'hold'].includes(g.type) || (g.type === 'first' && d.log.some(e => e.type === 'release')) || (g.type === 'on' && d.bodies.find(b => b.id === g.b)?.on && g.on !== 'basket'); el.classList.toggle('lost', (early || d.doom?.g === g || (g.type === 'all' && d.bodies.some(b => b.on === 'floor'))) && !d.goal(g)) })
    if (d.strands.some(s => s.ends.some(e => e.stuck && 'load' in e.stuck)) && tipNow !== 'shake') setTip('shake')
  } else if (type === 'knot') { if (tipNow === 'shake') setTip(null); learn('shake') }
  else if (type === 'locked') { learn('lock'); if (!scene.hint) { setTip('lock'); $('tip').textContent = `先拆${{ red: '红', blue: '蓝', yellow: '黄' }[scene.world.strands[d.by].color] || '上面'}线，它捆着这一根` } }
  else if (type === 'worldbutton') { d === 'r' ? reweave(0.8) : pause() }
  else if (type === 'fail') {
    fails++; setTip(null); const s = $('shout'); s.textContent = d.why + '！'; void s.offsetWidth; s.className = 'on'; const my = token
    await wait(950); if (my === token) { s.className = ''; reweave(1.2) }
  } else if (type === 'done') finish(d)
  else if (type === 'rest') { setTip(null); if (cur.final) { const my = token; scene.rewind(async () => { if (my === token) { save.finale = true; commit(); await wait(250); wipe(showTitle) } }, 2.2) } else reweave(1) }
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
  while (guideT) { await wait(100); if (my !== token) return } // 引导的话读完再结算
  audio.hit('win', 0.8); await wait(settings.calm ? 200 : 650); if (my !== token) return
  $('rTitle').textContent = !l.goals ? ['拆光了', '一根不剩', '全散架了', '干干净净'][index(l.id) % 4] : n === 3 ? '拆得漂亮' : '拆光了'
  $('rStars').hidden = $('rGoals').hidden = !l.goals
  if (l.goals) {
    $('rStars').innerHTML = [1, 2, 3].map(k => `<img alt="" class="${k <= n ? 'yes' : 'no'}" style="animation-delay:${0.25 + k * 0.2}s" src="${img.star.src}">`).join('')
    $('rGoals').innerHTML = l.goals.map((g, i) => `<div class="${got[i] ? '' : 'no'}">${esc(g.text)}</div>`).join('')
    for (let k = 1; k <= n; k++) setTimeout(() => { if (my === token) audio.blip() }, 350 + k * 200)
  }
  $('rNext').textContent = levels[index(l.id) + 1]?.final ? '最后一根' : '下一关'; $('result').hidden = false; roll($('rLen'), len)
}
function roll(el, len) { const t0 = performance.now(), f = t => { const k = Math.min(1, (t - t0) / 700); el.innerHTML = `抽出 <b>${Math.round(len * (1 - (1 - k) ** 3))}</b> 米线`; if (k < 1 && !$('result').hidden) requestAnimationFrame(f) }; f(t0) }

// ---------- 暂停与设置 ----------
let before = null
function pause() {
  if (!$('pause').hidden || busy) return
  if (screen === PLAYSCR) { if (!scene.world || !['play', 'rest'].includes(scene.mode) || !$('result').hidden) return; scene.up(); before = scene.mode; scene.mode = 'pause' }
  const inGame = screen === PLAYSCR; $('pTitle').textContent = inGame ? '歇一会儿' : '设置'; $('pGo').textContent = inGame ? '接着拆' : '好了'; $('pMap').hidden = !inGame; $('pWipe').hidden = inGame; $('pWipe').textContent = '清空进度'; wipeAsk = false
  $('help').innerHTML = Object.keys(HELP).filter(k => k === 'pull' || save.seen[k]).map(k => `<li>${HELP[k]}</li>`).join(''); toggles(); $('pause').hidden = false
}
function resume() { $('pause').hidden = true; if (screen === PLAYSCR && scene.mode === 'pause') scene.mode = before }
function toggles() { $('tMusic').classList.toggle('off', !settings.music); $('tSfx').classList.toggle('off', !settings.sfx); $('tCalm').textContent = settings.calm ? '减少晃动：开' : '减少晃动：关' }
let wipeAsk = false
const tap = (id, fn) => { $(id).onclick = () => { audio.unlock(); audio.blip(); fn() } }
const hangRope = () => swingRope($('tail'), $('logo'), $('tBall'), img.title_rope, () => screen === 'title', settings.calm)
const toggle = k => { settings[k] = !settings[k]; commitSettings(); audio.volumes(); document.body.classList.toggle('calm', settings.calm); toggles(); if (k === 'calm' && screen === 'title') hangRope() }
tap('bStart', () => start()); tap('bProg', () => wipe(showMap)); tap('bSet', pause); tap('bHome', () => wipe(showTitle)); tap('bReset', () => { if (!busy) $('ask').hidden = false }); tap('askNo', () => { $('ask').hidden = true }); tap('askYes', () => { if (busy) return; wipeSave(); $('ask').hidden = true; wipe(showTitle) }); tap('bPause', pause); tap('bAgain', () => { if (['play', 'rest'].includes(scene.mode)) reweave(0.7) })
tap('pGo', resume); tap('pMap', () => wipe(showTitle)); tap('tMusic', () => toggle('music')); tap('tSfx', () => toggle('sfx')); tap('tCalm', () => toggle('calm'))
tap('pWipe', () => { if (!wipeAsk) { wipeAsk = true; $('pWipe').textContent = '真的清空？再点一次'; return } wipeSave(); $('pause').hidden = true; showTitle() })
tap('rAgain', () => reweave(0.9)); tap('rMap', () => wipe(showTitle))
tap('rNext', () => { const n = levels[index(cur.id) + 1]; n ? start(n.id) : wipe(showTitle) })

// ---------- 指针 ----------
const pad = $('game'); let pid = null
const at = e => { const s = Math.min(innerWidth / 720, innerHeight / 1280); return [(e.clientX - innerWidth / 2) / s + 360, (e.clientY - innerHeight / 2) / s + 640] }
pad.addEventListener('pointerdown', e => { if (screen !== PLAYSCR || pid !== null || e.button > 0) return; pid = e.pointerId; try { pad.setPointerCapture(pid) } catch { /* 合成指针 */ } scene.down(...at(e)) })
pad.addEventListener('pointermove', e => { if (e.pointerId === pid) scene.move(...at(e)) })
for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) pad.addEventListener(t, e => { if (e.pointerId === pid) { pid = null; scene.up() } })
addEventListener('pointerdown', () => audio.unlock(), true); addEventListener('keydown', e => { audio.unlock(); if (e.key === 'Escape') if (!$('ask').hidden) $('ask').hidden = true; else $('pause').hidden ? pause() : resume(); if ((e.key === 'r' || e.key === 'R') && screen === PLAYSCR && scene.mode === 'play') reweave(0.7) })
addEventListener('blur', () => { pid = null; scene?.up?.() }); addEventListener('contextmenu', e => e.preventDefault())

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
if (import.meta.env.DEV) window.__chousi = { get scene() { return scene }, start, get cur() { return cur }, get screen() { return screen } }
boot()
