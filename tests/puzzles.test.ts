import { readFileSync } from 'node:fs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { Chess } from 'chess.js'
import {
  bookmark,
  correct,
  finish,
  levelOf,
  matches,
  newPuzzle,
  newRound,
  parsePuzzle,
  play,
  position,
  start,
  type Puzzle,
} from '../src/game'

const deck: Puzzle[] = JSON.parse(readFileSync('public/puzzles.json', 'utf8'))
test('30,000 unique, balanced positions. Replay every setup and complete solution legally', () => {
  assert.equal(new Set(deck.map((p) => p[0])).size, 30000)
  const counts = [0, 0, 0, 0, 0]
  const boards = new Set<string>()
  for (const p of deck) {
    const game = new Chess(p[1])
    const moves = p[2].split(' ')
    counts[levelOf(p[3])]++
    assert.equal(moves.length % 2, 0)
    for (const [i, m] of moves.entries()) {
      const played = play(game, m)
      assert.equal(played.lan, m)
      if (i === 0) boards.add(game.fen().split(' ').slice(0, 4).join(' '))
    }
    if (p[4].includes('mateIn')) assert(game.isCheckmate(), p[0])
  }
  assert.deepEqual(counts, [6000, 6000, 6000, 6000, 6000])
  assert.equal(boards.size, 30000)
})
test('show after opponent move and accept any immediate mate', () => {
  const { startFen, solution, side } = parsePuzzle(deck[0])
  assert.equal(side, 'w')
  assert.deepEqual(solution, ['g4f6', 'g7f6', 'd3h7'])
  const { chess, history } = position(startFen, solution)
  assert(chess.isCheckmate())
  assert(correct(history.at(-1)!, 'a1a2'))
  assert(!correct(history[0], 'a1a2'))
})
test('solving and reviews count only once, skipping rotates in filter', () => {
  const a = finish(start(deck), 'solved')
  assert.equal(finish(a, 'assisted').solved, 1)
  const f = { theme: 'fork', level: 2 }
  const b = newPuzzle(a, deck, f)
  assert.equal(b.streak, 1)
  assert(matches(deck.find((p) => p[0] === b.round.id)!, f))
  const c = newPuzzle(b, deck)
  assert.notEqual(c.round.id, b.round.id)
  assert.equal(c.streak, 0)
  assert.equal(c.attempts, 2)
  const d = bookmark(c, c.round)
  assert.equal(bookmark(d, c.round).saved.length, 0)
  assert.equal(finish({ ...d, round: newRound(c.round.id, 1, true) }, 'solved').attempts, 2)
})
