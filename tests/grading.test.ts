import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Chess } from 'chess.js'
import { parseInfo, formatScore, grade, terminal, updateSearch, explain, type Score } from '../src/grading'

test('UCI scores from Black turn are inverted for a white evaluation bar', () => {
  const score = parseInfo('info depth 14 score cp 351 nodes 1728 pv g8f6 e2e4', false)!
  assert.equal(formatScore(score), '-3.51')
  assert.deepEqual(score.pv, ['g8f6', 'e2e4'])
  const mate = parseInfo('info depth 11 seldepth 3 score mate -2 nodes 184 pv h7h6', false)!
  assert.equal(formatScore(mate), 'M2')
  assert(!parseInfo('info depth 9 score cp 400 lowerbound nodes 812 pv a1a2', true))
})
test('a second line never displaces the preferred move or mixes search depths', () => {
  const top = updateSearch(undefined, 'info depth 12 multipv 1 score cp 310 nodes 2170 pv c7c5', false)!
  assert.equal(top.cp, -310)
  const other = 'info depth 12 multipv 2 score cp 1 nodes 2170 pv e7e5'
  assert.equal(updateSearch(top, other.replace('12', '11'), false), top)
  const combined = updateSearch(top, other, false)!
  assert.deepEqual(combined, { ...top, secondCp: -1 })
  const black = new Chess()
  black.move('e4')
  const move = black.move('c5')
  assert.equal(grade(move, combined, { ...combined, cp: -303 }), 'Great')
  assert.equal(grade(move, { ...combined, secondCp: -307 }, { ...combined, cp: -303 }), 'Best')
})
test('the same loss of winning chances earns the same grade for either side', () => {
  const game = new Chess()
  const white = game.move('a4'),
    black = game.move('a5')
  const score = (cp: number): Score => ({ cp, pv: [], depth: 14 })
  for (const [loss, label] of [
    [10, 'Excellent'],
    [40, 'Good'],
    [80, 'Inaccuracy'],
    [160, 'Mistake'],
    [300, 'Blunder'],
  ] as const) {
    assert.equal(grade(white, score(0), score(-loss)), label)
    assert.equal(grade(black, score(0), score(loss)), label)
  }
  assert.equal(grade(black, score(-400), score(20)), 'Miss')
  assert.match(
    explain(white, 'Blunder', { ...score(10000), mate: 2 }, score(-100)),
    /missed a forced mate in 2/,
  )
})
test('the verdict describes the actual engine reply once it has been played', () => {
  const game = new Chess()
  const before = { cp: 0, depth: 15, pv: ['e2e4'] }
  const after = { cp: -300, depth: 15, pv: ['d8d5'] }
  game.move('e4')
  game.move('d5')
  const pawn = game.move('exd5')
  assert.equal(explain(pawn, 'Mistake', before, after), 'Black can take your pawn with Qxd5.')
  assert.equal(
    explain(pawn, 'Mistake', before, after, game.move('Qxd5')),
    'Black took your pawn with Qxd5.',
  )
  game.reset()
  game.move('f3')
  game.move('e5')
  const blunder = game.move('g4')
  assert.equal(
    explain(blunder, 'Blunder', before, { ...after, mate: -1 }, game.move('Qh4#')),
    'Black delivered checkmate with Qh4#.',
  )
})
test('grade scores from the mover perspective, with credit for a sound sacrifice', () => {
  const score = (cp: number, move: string) => ({ cp, depth: 15, pv: [move] })
  const game = new Chess()
  const first = game.move('f3')
  const second = game.move('e5')
  assert.equal(grade(first, score(10, 'e2e4'), score(-500, 'e7e5')), 'Blunder')
  assert.equal(grade(second, score(-10, 'c7c5'), score(20, 'g2g4')), 'Good')
  game.move('g4')
  game.move('Qh4#')
  assert.equal(formatScore(terminal(game)!), '0–1')
  const mateInTwo = new Chess('r1bq1rk1/5ppp/p1n1pn2/1p1p4/3P1bN1/P1NQP3/1P3PPP/RB3RK1 w - - 0 15')
  assert.equal(grade(mateInTwo.move('Nxf6+'), score(10000, 'g4f6'), score(10000, 'g7f6')), 'Best')
  const queenOffer = new Chess('4r1rk/pp3p1p/2pqnPpQ/3p2P1/3P1R2/2N4P/PPP5/3R2K1 w - - 4 28')
  assert.equal(grade(queenOffer.move('Qxh7+'), score(10000, 'h6h7'), score(10000, 'h8h7')), 'Brilliant')
})
