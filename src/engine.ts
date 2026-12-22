import { useEffect, useState } from 'react'
import { Chess, type Move } from 'chess.js'
import engineSource from 'stockfish/bin/stockfish-19-lite-single.js?url'
import wasm from 'stockfish/bin/stockfish-19-lite-single.wasm?url'
import { grade, type Score, type Grade } from './grading'
import { Engine } from './stockfish'

function createEngine() {
  const path = encodeURIComponent(new URL(wasm, location.href).href)
  return new Engine(new Worker(engineSource + '#' + path))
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
      const sf = (engine ??= createEngine())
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
