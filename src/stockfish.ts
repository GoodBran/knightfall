import type { Chess } from 'chess.js'
import { updateSearch, terminal, type Score } from './grading'

// Only one search can own the worker's UCI response stream at a time.
export class Engine {
  private worker: Worker
  private tail: Promise<unknown>
  private cache = new Map<string, Score>()
  private reject?: (reason: Error) => void

  constructor(worker: Worker) {
    this.worker = worker
    this.worker.onerror = () => this.reject?.(new Error('Stockfish worker unavailable'))
    this.tail = this.command<void>('uci', (line, done) => {
      if (line === 'uciok') {
        this.worker.postMessage('setoption name Hash value 16')
        this.worker.postMessage('setoption name MultiPV value 2')
        this.worker.postMessage('isready')
      }
      if (line === 'readyok') done()
    })
  }
  private command<T>(cmd: string, handle: (line: string, done: (v: T) => void) => void) {
    return new Promise<T>((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error('Engine timed out')), 15000)
      this.reject = (reason) => {
        clearTimeout(timeout)
        reject(reason)
      }
      this.worker.onmessage = (e) =>
        handle(e.data, (result) => {
          clearTimeout(timeout)
          resolve(result)
        })
      this.worker.postMessage(cmd)
    })
  }
  search(game: Chess, signal: AbortSignal, onDepth?: (v: Score) => void) {
    const fen = game.fen()
    const run = async () => {
      if (signal.aborted) return
      const cached = terminal(game) ?? this.cache.get(fen)
      if (cached) return cached
      let last: Score | undefined
      this.worker.postMessage('position fen ' + fen)
      const score = await this.command<Score | undefined>('go depth 15 nodes 110000', (line, done) => {
        if (line.startsWith('bestmove')) {
          // Only a completed search can move a piece. The live PV may still change.
          const bestMove = line.split(' ')[1]
          if (!last || !game.moves({ verbose: true }).some((move) => move.lan === bestMove))
            return done(undefined)
          return done({ ...last, bestMove })
        }
        const info = updateSearch(last, line, game.turn() === 'w')
        if (info && info !== last) {
          last = info
          if (!signal.aborted && info.depth >= 8) onDepth?.(info)
        }
      })
      if (!score) throw new Error('No evaluation')
      if (this.cache.size > 500) this.cache.clear()
      this.cache.set(fen, score)
      return score
    }
    const result = this.tail.then(run)
    this.tail = result.catch(() => undefined)
    return result
  }
  destroy() {
    this.reject?.(new Error('Analysis closed'))
    this.worker.terminate()
  }
}
