/** What the player can tune while playing; kept in this browser. */
export interface MotionSettings {
  /** Camera turn per degree of right wrist tilt; 1 is the default feel. */
  sensitivity: number;
  /** Wrist tilt in degrees that is ignored around the resting angle. */
  deadzone: number;
}
export const DEFAULT_SETTINGS: MotionSettings = { sensitivity: 1, deadzone: 4 };
export const SETTING_LIMITS: Record<keyof MotionSettings, { min: number; max: number; step: number }> = {
  sensitivity: { min: 0.25, max: 3, step: 0.25 }, deadzone: { min: 1, max: 12, step: 1 },
};
const KEY = 'nexus.motion.v1';

export function clampSetting(k: keyof MotionSettings, v: number) {
  const { min, max } = SETTING_LIMITS[k]; return Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : DEFAULT_SETTINGS[k];
}
export function loadSettings(): MotionSettings {
  const out = { ...DEFAULT_SETTINGS };
  try { const s = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<MotionSettings>; for (const k of ['sensitivity', 'deadzone'] as const) if (s[k] !== undefined) out[k] = clampSetting(k, Number(s[k])); } catch { /* unreadable: use defaults */ }
  return out;
}
export const saveSettings = (s: MotionSettings) => { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* private mode */ } };
