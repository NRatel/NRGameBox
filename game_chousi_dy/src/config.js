import fileConfig from './game.config.json'
import { DEFAULTS as FEEL } from './sim.js'

const DEFAULTS = {
  feel: { ...FEEL },
  visual: { threadWidth: 1, shake: 0, slowmo: true },
  audio: { sfx: 0.9, bgm: 0.4 },
}
export const cfg = {}
export function applyConfig(next = {}) {
  for (const g in DEFAULTS) cfg[g] = Object.assign(cfg[g] || {}, DEFAULTS[g], fileConfig[g], next[g])
}
applyConfig(window.__museGameConfig ?? {})
