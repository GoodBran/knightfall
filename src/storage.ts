import type { Progress } from './game'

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
