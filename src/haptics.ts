import type { Move } from 'chess.js'
import type { Cue } from './motion'

// Touch Safari gives a native tick on a real switch tap. It has no API for
// arbitrary patterns, so only the square selection control uses that path.
export function feedbackMode() {
  if (!navigator.maxTouchPoints) return 'none'
  if (typeof navigator.vibrate === 'function') return 'vibration'
  return 'switch' in HTMLInputElement.prototype ? 'switch' : 'none'
}

const pulses = {
  tap: 8,
  move: 12,
  capture: 19,
  check: [16, 38, 8],
  miss: [14, 48, 14],
  solved: [13, 53, 24],
  milestone: [12, 52, 14, 84, 28],
}
let timer: number | undefined
let until = 0

function send(pattern: VibratePattern) {
  try {
    return navigator.vibrate(pattern)
  } catch {
    // A permissions policy or device setting may disable the motor.
    return false
  }
}

export function cancelHaptics() {
  clearTimeout(timer)
  timer = undefined
  if (until > performance.now()) send(0)
  until = 0
}

export function pulse(kind: keyof typeof pulses, delay = 0) {
  if (feedbackMode() !== 'vibration' || document.hidden) return
  clearTimeout(timer)
  const play = () => {
    timer = undefined
    if (document.hidden) return
    const pattern = pulses[kind]
    if (send(pattern)) {
      const duration = typeof pattern === 'number' ? pattern : pattern.reduce((sum, n) => sum + n, 0)
      until = performance.now() + duration
    }
  }
  if (delay > 0) timer = window.setTimeout(play, delay)
  else play()
}

// Only a player's own moves trigger the motor. Replays, automatic replies,
// and scrubbing the analysis timeline stay quiet.
export function landingPulse(move: Move, cue: Cue, delay: number, milestone = false) {
  if (milestone) pulse('milestone', delay)
  else if (cue === 'miss' || cue === 'solved') pulse(cue, delay)
  else if (cue === 'move')
    pulse(/[+#]$/.test(move.san) ? 'check' : move.captured ? 'capture' : 'move', delay)
}
