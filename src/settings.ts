/** App-wide preferences (per-device). Career difficulty lives on the career itself. */
export interface Settings { speed: number; pbp: boolean; sound: boolean; music: boolean }
const KEY = 'bcg-settings';
const DEF: Settings = { speed: 4, pbp: true, sound: true, music: true };
export function getSettings(): Settings {
  try { return { ...DEF, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') }; } catch { return DEF; }
}
export function setSettings(s: Partial<Settings>) {
  try { localStorage.setItem(KEY, JSON.stringify({ ...getSettings(), ...s })); } catch { /* ignore */ }
}
