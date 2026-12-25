// 云存档：仅通过 dy.loadArchive / dy.saveArchive 读写；失败时保留内存进度并按退避重试
const SAVE_VERSION = 1
const RATE = 3000, RETRY_MAX = 30000
const FRESH = () => ({ cleared: {}, stars: {}, seen: {}, length: 0, finale: false, at: '' })
const SET = { music: true, sfx: true, calm: false }
const obj = v => (v && typeof v === 'object' && !Array.isArray(v) ? v : {})

export const save = FRESH()
export const settings = { ...SET }

let hydrated = false, timer = 0, lastWrite = 0, writing = false, retry = 0
let rev = 0, sentRev = -1

function merge(d) {
  const src = obj(d)
  for (const k in obj(src.cleared)) if (src.cleared[k] === true) save.cleared[k] = true
  for (const k in obj(src.stars)) save.stars[k] = Math.max(save.stars[k] || 0, Math.max(0, Math.min(3, Number(src.stars[k]) || 0)))
  for (const k in obj(src.seen)) if (src.seen[k] === true) save.seen[k] = true
  save.length = Math.max(save.length, Math.max(0, Number(src.length) || 0))
  save.finale = save.finale || src.finale === true
  if (!save.at && typeof src.at === 'string') save.at = src.at
  const st = obj(src.settings)
  for (const k in SET) if (typeof st[k] === 'boolean') settings[k] = st[k]
}

// 先成功读档，再允许写档；读档失败保留内存状态、不覆盖云档，回到前台时重试
export async function hydrate() {
  if (hydrated) return
  if (typeof dy === 'undefined' || typeof dy.loadArchive !== 'function') { hydrated = true; schedule(); return }
  try {
    const res = await dy.loadArchive()
    if (res && res.ok) {
      if (res.exist && typeof res.archive === 'string') {
        const raw = JSON.parse(res.archive)
        if (raw && raw.version === SAVE_VERSION) merge(raw.data)
      }
      hydrated = true
      schedule()
    } else if (res && res.ok === false) console.info('[save] load failed', res.code, res.logid)
  } catch { /* 读档失败不阻断游玩 */ }
}
export async function retryHydrate() {
  if (hydrated) return
  await hydrate()
}

function schedule() {
  if (!hydrated || writing || timer) return
  const wait = Math.max(retry, RATE - (Date.now() - lastWrite))
  timer = setTimeout(flush, Math.max(0, wait))
}

async function flush() {
  timer = 0
  if (!hydrated || writing || sentRev === rev) return
  if (typeof dy === 'undefined' || typeof dy.saveArchive !== 'function') return
  writing = true
  const myRev = rev
  try {
    const res = await dy.saveArchive(JSON.stringify({ version: SAVE_VERSION, data: save, settings }))
    if (res && res.ok) { sentRev = myRev; lastWrite = Date.now(); retry = 0 }
    else {
      retry = Math.min(RETRY_MAX, Math.max(RATE, retry ? retry * 2 : RATE))
      if (res && res.ok === false) console.info('[save] failed', res.code, res.logid)
    }
  } catch {
    retry = Math.min(RETRY_MAX, Math.max(RATE, retry ? retry * 2 : RATE))
  }
  writing = false
  if (sentRev !== rev) schedule()
}

export function commit() {
  rev++
  schedule()
}
export const commitSettings = commit
export function wipeSave() {
  Object.assign(save, FRESH())
  Object.assign(settings, SET)
  commit()
}
// 切后台时尽量把已到节流间隔的变更立即写回；写入中和退避中的快照留给定时器
export function flushSoon() {
  if (!hydrated || writing || !timer || retry) return
  if (Date.now() - lastWrite < RATE) return
  clearTimeout(timer); timer = 0; flush()
}
