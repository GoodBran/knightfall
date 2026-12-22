// Only the local analysis worker needs WebAssembly. Gameplay and storage never
// depend on WebKit or on an evaluation finishing.
import { Chess } from 'chess.js'
import { Engine } from '../../src/stockfish'
import { position } from '../../src/game'
import { grade, explain, formatScore, variation } from '../../src/grading'

let engine: Engine
let current: AbortController | undefined

export function initialize(source: string, wasm: string) {
  // A file-origin worker cannot reliably fetch a second blob by URL on iOS.
  // Serve the embedded binary directly to Stockfish's streaming loader.
  const loader = `
    self.fetch = async () => {
      const bytes = Uint8Array.from(atob("${wasm}"), c => c.charCodeAt(0))
      return new Response(bytes, { headers: { "Content-Type": "application/wasm" } })
    };
  `
  const script = new Blob([loader, atob(source)], { type: 'text/javascript' })
  engine = new Engine(new Worker(URL.createObjectURL(script)))
}

export async function evaluate(start: string, moves: string[]) {
  current?.abort()
  current = new AbortController()
  const { signal } = current
  const { chess, history } = position(start, moves)
  const last = history.at(-1)
  const before = last ? await engine.search(new Chess(last.before), signal) : undefined
  if (signal.aborted) return
  const score = await engine.search(chess, signal)
  if (signal.aborted || !score) return
  const verdict = last && before ? grade(last, before, score) : undefined
  const alternative = last && before?.pv[0] !== last.lan && !last.san.endsWith('#') && before?.pv[0]
  return JSON.stringify({
    cp: score.cp,
    depth: score.depth,
    value: formatScore(score),
    bestMove: score.bestMove,
    pv: score.pv.slice(0, 6),
    notation: variation(chess.fen(), score.pv),
    verdict: verdict &&
      last &&
      before && {
        grade: verdict,
        san: last.san,
        before: formatScore(before),
        after: formatScore(score),
        reason: explain(last, verdict, before, score),
        alternative: alternative || undefined,
        tryMove: alternative ? variation(last.before, [alternative])[0] : undefined,
      },
  })
}
