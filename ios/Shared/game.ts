// One instance per JavaScriptCore context. Keep the large deck and seen set
// here. Swift receives a small snapshot and owns presentation and timing.
import { Chess, SQUARES, type Move } from 'chess.js'
import {
  colorName,
  correct,
  finish,
  newPuzzle,
  newRound,
  notation,
  parsePuzzle,
  pieces,
  play,
  position,
  start,
  type Puzzle,
  type Round,
} from '../../src/game'
import { exportProgress, importProgress, maxFileBytes, type Session } from '../../src/progressFile'
import { rewardFor } from '../../src/rewards'

let deck: Puzzle[]
let byId: Map<string, Puzzle>
let session: Session

export function load(json: string) {
  deck = JSON.parse(json)
  byId = new Map(deck.map((p) => [p[0], p]))
  session = start(deck)
  return JSON.stringify({ count: deck.length, maxFileBytes })
}

export function save() {
  return exportProgress(session)
}

export function preview(file: string) {
  const s = importProgress(file, byId)
  return JSON.stringify({
    number: (s.suspended ?? s.round).number,
    solved: s.solved,
    best: s.best,
  })
}

export function restore(file: string) {
  session = importProgress(file, byId)
}

// Bookmarks from the web game stay in the session, so exporting returns them intact.
export function history() {
  return JSON.stringify(session.recent)
}

// Resolve just the visible thumbnails in the history list. The solver
// always sits at the bottom, as on the full board.
export function thumbnail(id: string) {
  const { startFen, side, last } = parsePuzzle(byId.get(id)!)
  const chess = new Chess(startFen)
  const squares = [...SQUARES]
  if (side === 'b') squares.reverse()
  return JSON.stringify({
    images: squares.map((sq) => {
      const p = chess.get(sq)
      return p ? p.color + p.type : null
    }),
    from: squares.indexOf(last.from),
    to: squares.indexOf(last.to),
  })
}

export function snapshot() {
  const { round, solved, clean, streak, best, attempts } = session
  const puzzle = byId.get(round.id)!
  const { last, startFen, side, solution } = parsePuzzle(puzzle)
  return JSON.stringify({
    round,
    solved,
    clean,
    streak,
    best,
    attempts,
    startFen,
    side,
    solution,
    setup: notation(last),
    reward: rewardFor(round.review || round.done !== 'solved' ? 0 : streak),
  })
}

function patch(changes: Partial<Round>) {
  session = { ...session, round: { ...session.round, ...changes } }
}

export function resume() {
  const { suspended, ...rest } = session
  if (suspended) session = { ...rest, round: suspended }
}

export function advance() {
  resume()
  // Preserve imported positions, but never carry a hidden web filter into the next puzzle.
  session = newPuzzle(session, deck, { theme: 'all', level: -1 })
}

export function review(id: string, number: number) {
  if (!byId.has(id)) return
  session.suspended ??= session.round
  session.round = newRound(id, number, true)
}

export function assist() {
  if (!session.round.done) patch({ missed: true })
}

export function hint() {
  const { done, played, hint, id } = session.round
  if (done || played.length % 2) return
  if (hint < 2) return patch({ hint: hint + 1, missed: true })
  patch({ played: parsePuzzle(byId.get(id)!).solution, hint: 0 })
  session = finish(session, 'revealed')
}

// The puzzle line decides correctness, even while Stockfish is calculating.
export function attempt(uci: string) {
  const { done, played, id, missed } = session.round
  if (done || played.length % 2) return false
  const { startFen, solution } = parsePuzzle(byId.get(id)!)
  const move = play(position(startFen, played).chess, uci)
  if (!correct(move, solution[played.length])) {
    assist()
    return false
  }
  patch({ played: [...played, uci], hint: 0 })
  if (move.san.endsWith('#') || played.length + 1 === solution.length)
    session = finish(session, missed ? 'assisted' : 'solved')
  return true
}

export function reply() {
  const { played, id, done } = session.round
  if (done || played.length % 2 === 0) return
  const { solution } = parsePuzzle(byId.get(id)!)
  patch({ played: [...played, solution[played.length]] })
}

function describe(move: Move) {
  return {
    uci: move.lan,
    from: move.from,
    to: move.to,
    piece: pieces[move.piece],
    san: move.san,
    notation: notation(move),
    capture: !!move.captured,
  }
}

// An identity travels with its piece, including the rook during castling.
// This keeps SwiftUI animation reversible when stepping through variations.
function identities(moves: Move[]) {
  const ids = new Map<string, string>()
  function transfer(from: string, to: string) {
    ids.set(to, ids.get(from) ?? from)
    ids.delete(from)
  }
  for (const m of moves) {
    transfer(m.from, m.to)
    const rank = m.from[1]
    if (m.isKingsideCastle()) transfer('h' + rank, 'f' + rank)
    if (m.isQueensideCastle()) transfer('a' + rank, 'd' + rank)
    if (m.isEnPassant()) ids.delete(m.to[0] + rank)
  }
  return ids
}

export function board(moves: string[], at: number) {
  const puzzle = byId.get(session.round.id)!
  const { startFen, last, solution } = parsePuzzle(puzzle)
  const { chess, history } =
    at < 0 ? { chess: new Chess(puzzle[1]), history: [] as Move[] } : position(startFen, moves, at)
  const ids = identities(at < 0 ? [] : [last, ...history])
  const all = chess
    .board()
    .flat()
    .filter((p) => p !== null)
    .map((p) => ({
      square: p.square,
      id: ids.get(p.square) ?? p.square,
      image: p.color + p.type,
      name: colorName(p.color) + ' ' + pieces[p.type],
      checked: p.type === 'k' && p.color === chess.turn() && chess.inCheck(),
    }))
  const { hint, played } = session.round
  const tip =
    hint && played.length < solution.length
      ? describe(play(position(startFen, played).chess, solution[played.length]))
      : undefined
  const full = at >= 0 && at < moves.length ? position(startFen, moves).history : history
  return JSON.stringify({
    fen: chess.fen(),
    ply: at,
    pieces: all,
    turn: chess.turn(),
    tip,
    legal: chess.moves({ verbose: true }).map((m) => m.lan),
    last: at < 0 ? undefined : describe(history.at(-1) ?? last),
    history: full.map(describe),
    terminal: chess.isCheckmate() ? 'Checkmate' : chess.isDraw() ? 'Draw' : undefined,
  })
}
