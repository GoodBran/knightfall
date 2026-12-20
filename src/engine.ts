import { useEffect, useState } from 'react'
import { Chess, type Move } from 'chess.js'
import engineSource from 'stockfish/bin/stockfish-19-lite-single.js?url'
import wasm from 'stockfish/bin/stockfish-19-lite-single.wasm?url'
import { grade, updateSearch, terminal, type Score, type Grade } from './grading'

// Only one search can own the worker's UCI response stream at a time.
class Engine {
  private worker: Worker
  private tail: Promise<unknown>
  private cache = new Map<string, Score>()
  private reject?: (reason: Error) => void

  constructor() {
    const path = encodeURIComponent(new URL(wasm, location.href).href)
    this.worker = new Worker(engineSource + '#' + path)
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

type Analysis = {
  key: string
  score?: Score
  grade?: Grade
  before?: Score
  error?: boolean
  ready?: boolean
}
let engine: Engine | undefined
const grades = new Map<string, Grade>()
export function rememberedGrade(move: Move) {
  return grades.get(move.before + move.lan)
}
export function useEvaluation(game: Chess, last: Move | undefined, enabled: boolean) {
  const key = game.fen() + last?.before + last?.lan
  const [report, setReport] = useState<Analysis>({ key: '' })
  const [retry, setRetry] = useState(0)
  useEffect(() => {
    if (!enabled) return
    const controller = new AbortController()
    const { signal } = controller
    const update = (fields: Omit<Analysis, 'key'>) => {
      if (!signal.aborted) setReport({ key, ...fields })
    }
    async function analyze() {
      update({})
      const sf = (engine ??= new Engine())
      const before = last ? await sf.search(new Chess(last.before), signal) : undefined
      if (signal.aborted) return
      const score = await sf.search(game, signal, (score) => update({ score, before }))
      if (!score || signal.aborted) return
      const result = last && before && grade(last, before, score)
      if (last && result) {
        if (grades.size > 500) grades.clear()
        grades.set(last.before + last.lan, result)
      }
      update({ score, before, grade: result, ready: true })
    }
    analyze().catch(() => {
      if (signal.aborted) return
      engine?.destroy()
      engine = undefined
      update({ error: true })
    })
    return () => controller.abort()
  }, [key, enabled, retry])
  return { ...(key === report.key ? report : { key }), retry: () => setRetry((r) => r + 1) }
}
