const SAVE_KEY = 'save', SETTINGS_KEY = 'settings', SAVE_VERSION = 1
const FRESH = () => ({ cleared: {}, stars: {}, seen: {}, length: 0, finale: false, at: '' })
const SET = { music: true, sfx: true, calm: false }

function read(key) { try { const v = JSON.parse(localStorage.getItem(key)); return v && typeof v === 'object' ? v : null } catch { return null } }
function write(key, v) { try { localStorage.setItem(key, JSON.stringify(v)) } catch { /* 存不下时照常游玩 */ } }
const obj = v => (v && typeof v === 'object' && !Array.isArray(v) ? v : {})

function load() {
  const raw = read(SAVE_KEY), d = raw && raw.version === SAVE_VERSION ? obj(raw.data) : {}, f = FRESH()
  for (const k in obj(d.cleared)) if (d.cleared[k] === true) f.cleared[k] = true
  for (const k in obj(d.stars)) f.stars[k] = Math.max(0, Math.min(3, Number(d.stars[k]) || 0))
  for (const k in obj(d.seen)) if (d.seen[k] === true) f.seen[k] = true
  f.length = Math.max(0, Number(d.length) || 0); f.finale = d.finale === true; f.at = typeof d.at === 'string' ? d.at : ''
  return f
}
export const save = load()
export const settings = (() => { const raw = obj(read(SETTINGS_KEY)), s = { ...SET }; for (const k in SET) if (typeof raw[k] === 'boolean') s[k] = raw[k]; return s })()
export const commit = () => write(SAVE_KEY, { version: SAVE_VERSION, data: save })
export const commitSettings = () => write(SETTINGS_KEY, { version: 1, ...settings })
export function wipeSave() { Object.assign(save, FRESH()); commit() }
