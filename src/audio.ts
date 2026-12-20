import type { Move } from 'chess.js'
import type { Reward } from './rewards'

const taps = ['move0', 'move1', 'move2'] as const
const heavy = ['move3', 'move4'] as const
const captures = ['take', 'take1', 'take2'] as const
const impacts = [...taps, ...heavy, ...captures] as const
type Outcome = 'miss' | Reward['sound']
type Sound = Outcome | (typeof impacts)[number] | 'hint' | 'check'
const buffers = new Map<Sound, Promise<AudioBuffer>>()
const sources = new Map<AudioBufferSourceNode, { at: number; gain: GainNode; impact: boolean }>()
let ctx: AudioContext | undefined
let generation = 0
let tap = 0,
  weight = 0,
  capture = 0

// Retire queued sounds on a jump or a new position. Let a wooden tap decay
// naturally, but fade a fanfare before the next board arrives.
export function cancelSounds(mute = false) {
  generation++
  for (const [source, { at, gain, impact }] of sources) {
    const now = source.context.currentTime
    if (at > now || mute) source.stop()
    else if (impact) continue
    else {
      gain.gain.setTargetAtTime(0, now, 0.009)
      source.stop(now + 0.04)
    }
    sources.delete(source)
  }
}

function audioContext() {
  try {
    return (ctx ??= new AudioContext({ latencyHint: 'interactive' }))
  } catch {
    // The board is still playable without Web Audio.
    return undefined
  }
}

// Safari requires resume to run synchronously inside a user gesture.
export function unlockSound() {
  const context = audioContext()
  if (context && context.state !== 'running') void context.resume().catch(() => {})
}

function load(key: Sound, context: AudioContext) {
  if (!buffers.has(key)) {
    const buffer = fetch('/audio/' + key + '.wav')
      .then((r) => r.arrayBuffer())
      .then((data) => context.decodeAudioData(data))
    buffers.set(key, buffer)
  }
  return buffers.get(key)!
}

// Creating the system output device can block for several frames. Do it
// while the deck loads and fetch the first capture before the board appears.
export function primeSound() {
  const context = audioContext()
  if (context) void load(captures[0], context).catch(() => buffers.delete(captures[0]))
}

export function prepareSound() {
  unlockSound()
  if (ctx) {
    for (const key of [...impacts, 'solved', 'miss', 'hint', 'check'] as const)
      void load(key, ctx).catch(() => buffers.delete(key))
  }
}

// On a cold launch autoplay may be blocked. Allow a tap during the opening
// animation to unlock it, but never queue a stale tap for the next interaction.
function whenRunning(context: AudioContext, deadline: number, start: () => void) {
  if (context.state === 'running') return start()
  const clear = () => {
    clearTimeout(timer)
    context.removeEventListener('statechange', resume)
  }
  const resume = () => {
    if (context.state !== 'running') return
    clear()
    start()
  }
  const timer = setTimeout(clear, Math.max(0, deadline - performance.now()))
  context.addEventListener('statechange', resume)
}

export function sound(key: Sound, offset = 0, level = 1) {
  if (document.hidden) return
  const context = audioContext()
  if (!context) return
  const impact = key.startsWith('move') || key.startsWith('take')
  const target = performance.now() + offset * 1000
  const deadline = target + (impact ? 90 : 150)
  const request = generation
  load(key, context)
    .then((buffer) => {
      if (request !== generation) return
      whenRunning(context, deadline, () => {
        const now = performance.now()
        if (request !== generation || now > deadline || document.hidden) return
        const at = context.currentTime + Math.max(0, (target - now) / 1000)
        const source = context.createBufferSource()
        const gain = context.createGain()
        gain.gain.value = level
        source.buffer = buffer
        source.connect(gain).connect(context.destination)
        sources.set(source, { at, gain, impact })
        source.onended = () => sources.delete(source)
        source.start(at)
      })
    })
    .catch(() => buffers.delete(key))
}

export function clack(move: Move, arrival: number, level: number, outcome?: Outcome) {
  const key = move.captured
    ? captures[capture++ % captures.length]
    : ['r', 'q', 'k'].includes(move.piece)
      ? heavy[weight++ % heavy.length]
      : taps[tap++ % taps.length]
  // The two-part captures have a lighter strike 32 ms before the main impact.
  const latency = Math.min(audioContext()?.baseLatency || 0.01, 0.03)
  sound(key, Math.max(0, arrival - (move.captured ? 0.032 : 0.002) - latency), level)
  if (outcome) sound(outcome, arrival + 0.065)
  else if (move.san.endsWith('+') || move.san.endsWith('#')) sound('check', arrival + 0.055, level)
}
