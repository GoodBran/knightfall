import { Chess, type Move } from 'chess.js'
import { colorName, pieces, play } from './game'

// All stored scores are from White's perspective, even after Black's move.
export type Score = {
  cp: number
  mate?: number
  depth: number
  pv: string[]
  secondCp?: number
  bestMove?: string
}
export function parseInfo(line: string, white: boolean): Score | undefined {
  const score = line.match(/\bscore (cp|mate) (-?\d+) /)
  const depth = line.match(/\bdepth (\d+) /)
  const pv = line.match(/\bpv ((?:[a-h][1-8][a-h][1-8][qrbn]?\s*)+)/)
  if (!score || !depth || !pv || /bound/.test(line)) return
  const signed = (white ? 1 : -1) * Number(score[2])
  const mate = score[1] === 'mate' ? signed : undefined
  return {
    cp: mate === undefined ? signed : 10000 * Math.sign(signed),
    mate,
    depth: +depth[1],
    pv: pv[1].trim().split(/\s+/),
  }
}
export function terminal(game: Chess): Score | undefined {
  if (game.isCheckmate()) return { cp: game.turn() === 'w' ? -10000 : 10000, mate: 0, depth: 0, pv: [] }
  if (game.isDraw()) return { cp: 0, depth: 0, pv: [] }
}
export function formatScore(score: Score) {
  if (score.mate === 0) return score.cp > 0 ? '1–0' : '0–1'
  if (score.mate) return (score.mate < 0 ? '−' : '') + 'M' + Math.abs(score.mate)
  return (score.cp > 0 ? '+' : '') + (score.cp / 100).toFixed(2)
}
export function variation(fen: string, pv: string[]) {
  const chess = new Chess(fen)
  return pv.slice(0, 6).map((uci) => play(chess, uci).san)
}
// Only compare variations from the same completed depth. A second PV must
// never replace the suggested move or the value displayed on the board.
export function updateSearch(last: Score | undefined, line: string, white: boolean) {
  const info = parseInfo(line, white)
  if (!info) return last
  const rank = Number(line.match(/\bmultipv (\d+)/)?.[1] ?? 1)
  if (rank === 1) return info
  if (rank === 2 && last && info.depth === last.depth && info.pv[0] !== last.pv[0]) {
    return { ...last, secondCp: info.cp }
  }
  return last
}
export type Grade =
  | 'Brilliant'
  | 'Great'
  | 'Best'
  | 'Excellent'
  | 'Good'
  | 'Inaccuracy'
  | 'Mistake'
  | 'Miss'
  | 'Blunder'
const value = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 }

function sacrifice(move: Move) {
  if (move.promotion || move.piece === 'k' || move.piece === 'p') return false
  const gain = move.captured ? value[move.captured] : 0
  if (value[move.piece] - gain < 2) return false
  const chess = new Chess(move.after)
  // An opponent must be able to take the offered piece with a cheaper piece,
  // or take it without an immediate recapture. Pinned pieces don't count.
  return chess
    .moves({ verbose: true })
    .some(
      (reply) =>
        reply.to === move.to &&
        (value[move.piece] - gain > value[reply.piece] ||
          !new Chess(reply.after).moves({ verbose: true }).some((answer) => answer.to === reply.to)),
    )
}
const chance = (cp: number) => 100 / (1 + Math.exp(-cp / 250))
export function grade(move: Move, before: Score, after: Score): Grade {
  const sign = move.color === 'w' ? 1 : -1
  const start = sign * before.cp,
    end = sign * after.cp
  const runnerUp = before.secondCp === undefined ? undefined : sign * before.secondCp
  const loss = chance(start) - chance(end)
  if (move.san.endsWith('#')) return 'Best'
  const best = before.pv[0] === move.lan
  if ((best || loss <= 2) && end >= 0 && (runnerUp === undefined || runnerUp < 200) && sacrifice(move)) {
    return 'Brilliant'
  }
  if (best) {
    if (runnerUp !== undefined && end >= -60 && chance(Math.min(start, end)) - chance(runnerUp) >= 22)
      return 'Great'
    return 'Best'
  }
  if (start >= 230 && Math.abs(end) <= 65) return 'Miss'
  if (start >= 0 && end < 0 && after.mate) return 'Blunder'
  if (loss <= 2) return 'Excellent'
  if (loss <= 5) return 'Good'
  if (loss <= 10) return 'Inaccuracy'
  if (loss <= 20) return 'Mistake'
  return 'Blunder'
}

export function explain(move: Move, grade: Grade, before: Score, after: Score, response?: Move) {
  const sign = move.color === 'w' ? 1 : -1
  const opponent = colorName(move.color === 'w' ? 'b' : 'w')
  const start = sign * before.cp,
    end = sign * after.cp
  if (move.san.endsWith('#')) return 'Checkmate. The king has no escape.'
  if (response?.san.endsWith('#')) return opponent + ' delivered checkmate with ' + response.san + '.'
  if (grade === 'Brilliant')
    return (
      'You offer your ' +
      pieces[move.piece] +
      (after.mate ? ' to force mate.' : ' without giving up the advantage.')
    )
  if (before.mate && start > 0 && end < 10000)
    return 'You missed a forced mate in ' + Math.abs(before.mate) + '.'
  if (after.mate && end < 0 && start > -10000)
    return (
      opponent + (response ? ' had a forced mate in ' : ' can force mate in ') + Math.abs(after.mate) + '.'
    )
  if (after.mate && end > 0) return 'This forces mate in ' + Math.abs(after.mate) + '.'
  if (grade === 'Great')
    return 'Only this move keeps the position ' + (end >= 180 ? 'winning.' : 'competitive.')
  if (grade === 'Miss') return 'A winning position is now roughly equal.'
  if (grade === 'Blunder' || grade === 'Mistake' || grade === 'Inaccuracy') {
    const reply = response ?? (after.pv.length ? play(new Chess(move.after), after.pv[0]) : null)
    if (reply?.captured)
      return (
        opponent +
        (response ? ' took your ' : ' can take your ') +
        pieces[reply.captured] +
        ' with ' +
        reply.san +
        '.'
      )
    if (response) return opponent + ' played ' + response.san + ' and improved the position.'
    if (reply) return opponent + ' can respond with ' + reply.san + ' and improve the position.'
    return 'This gives up part of your advantage.'
  }
  if (grade === 'Excellent') return 'Nearly as strong as the top engine move.'
  if (grade === 'Good') return 'Playable, with a stronger option available.'
  if (move.captured) return 'Taking the ' + pieces[move.captured] + ' is the strongest continuation.'
  if (move.san.endsWith('+')) return 'This check is the strongest continuation.'
  return 'Stockfish’s first choice in this position.'
}
