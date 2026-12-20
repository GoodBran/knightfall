import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { newRound, start, type Puzzle } from '../src/game'
import { exportProgress, importProgress, type Session } from '../src/progressFile'

const puzzles: Puzzle[] = JSON.parse(readFileSync('public/puzzles.json', 'utf8')).slice(0, 2)
const deck = new Map(puzzles.map((p) => [p[0], p]))
const state = start(puzzles)
const id = state.round.id
test('A file carries a bookmark, a partially solved position, and a suspended round between installs', () => {
  const session: Session = {
    ...state,
    saved: [{ id, number: 1 }],
    round: newRound(puzzles[1][0], 2, true),
    suspended: { ...state.round, played: ['g4f6', 'g7f6'] },
    serial: 2,
  }
  assert.deepEqual(importProgress(exportProgress(session), deck), session)
})
test('Older progress files restore without carrying over the puzzle clock', () => {
  const legacy = { format: 'knightfall.progress.1', session: state, time: { id: '1-' + id, seconds: 65 } }
  const restored = importProgress(JSON.stringify(legacy), deck)
  assert.deepEqual(restored, state)
  assert.equal('time' in JSON.parse(exportProgress(restored)), false)
})
test('Reject incompatible files, unknown puzzles, illegal moves and false results before restoring', () => {
  const encoded = exportProgress(state)
  for (const fields of [
    { saved: [{ id: 'gone', number: 1 }] },
    { filters: { theme: 'missing', level: 2 } },
    { streak: -3 },
    { round: { ...state.round, played: ['d3h7'] } },
    { round: { ...state.round, done: 'solved' } },
  ]) {
    assert.throws(() =>
      importProgress(JSON.stringify({ ...JSON.parse(encoded), session: { ...state, ...fields } }), deck),
    )
  }
  assert.throws(() => importProgress('{"format":"unrecognized"}', deck))
})
