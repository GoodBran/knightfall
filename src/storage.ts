import type { Progress } from './game'

export const boardStyles = { alpine: 'Alpine', carbon: 'Carbon' }

export const defaults = {
  audio: true,
  haptics: true,
  motion: true,
  dots: true,
  coords: true,
  theme: 'alpine',
  auto: false,
  timer: true,
  showRating: false,
  lines: true,
  autoReply: true,
}
export type Settings = typeof defaults

export function loadSettings(): Settings {
  const settings = { ...defaults, ...read<Partial<Settings>>('settings', {}) }
  // Older installs can have a retired board color. Keep every other preference.
  if (!Object.hasOwn(boardStyles, settings.theme)) settings.theme = defaults.theme
  return settings
}

const key = 'knightfall.v1.'
export function read<T>(name: string, fallback: T): T {
  try {
    return JSON.parse(localStorage.getItem(key + name) ?? 'null') ?? fallback
  } catch {
    return fallback
  }
}
export function write(name: string, value: Settings | Progress | { id: string; seconds: number }) {
  try {
    localStorage.setItem(key + name, JSON.stringify(value))
    return true
  } catch {
    return false
  }
}
