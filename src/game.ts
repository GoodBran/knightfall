import { Chess, type Color, type Move, type Square } from 'chess.js'

export type Puzzle = [id: string, fen: string, line: string, rating: number, tags: string]
export const levels = ['Easy', 'Medium', 'Hard', 'Expert', 'Master']
export const thresholds = [450, 1100, 1500, 1900, 2200, 2600]
export const themes: Record<string, string> = {
  all: 'Mixed tactics',
  mateIn1: 'Mate in 1',
  mateIn2: 'Mate in 2',
  mateIn3: 'Mate in 3',
  fork: 'Forks',
  pin: 'Pins',
  skewer: 'Skewers',
  sacrifice: 'Sacrifices',
  discoveredAttack: 'Discovered attacks',
  backRankMate: 'Back rank mates',
  defensiveMove: 'Defensive moves',
  hangingPiece: 'Hanging pieces',
  promotion: 'Promotions',
  opening: 'Openings',
  middlegame: 'Middlegames',
  endgame: 'Endgames',
}
export type Filters = { theme: string; level: number }
export type Result = 'solved' | 'assisted' | 'skipped' | 'revealed'
export type Entry = { id: string; number: number }
export type RecordItem = Entry & { result: Result }
export type Round = Entry & {
  played: string[]
  hint: number
  missed: boolean
  done?: Result
  review: boolean
}
export type Progress = {
  round: Round
  filters: Filters
  seen: string[]
  saved: Entry[]
  recent: RecordItem[]
  solved: number
  clean: number
  streak: number
  best: number
  attempts: number
  serial: number
}
export function newRound(id: string, number: number, review = false): Round {
  return { id, number, review, played: [], hint: 0, missed: false }
}
export function start(deck: Puzzle[]): Progress {
  const id = deck[0][0]
  return {
    round: newRound(id, 1),
    serial: 1,
    filters: { theme: 'all', level: -1 },
    seen: [id],
    saved: [],
    recent: [],
    solved: 0,
    clean: 0,
    streak: 0,
    best: 0,
    attempts: 0,
  }
}
export function levelOf(rating: number) {
  return thresholds.findIndex((n) => rating < n) - 1
}
export function matches(p: Puzzle, { theme, level }: Filters) {
  return (level === -1 || levelOf(p[3]) === level) && (theme === 'all' || p[4].includes(theme))
}
export function newPuzzle(state: Progress, deck: Puzzle[], filters = state.filters): Progress {
  const seen = new Set(state.seen)
  const eligible = (p: Puzzle) => matches(p, filters)
  let next = deck.find((p) => !seen.has(p[0]) && eligible(p))
  if (!next) {
    // Recycle just this pool once it is exhausted, retaining the other pools' history.
    const pool = deck.filter(eligible)
    if (!pool.length) return state
    for (const p of pool) seen.delete(p[0])
    next = pool.find((p) => p[0] !== state.round.id) ?? pool[0]
  }
  seen.add(next[0])
  const serial = state.serial + 1
  return { ...finish(state, 'skipped'), filters, seen: [...seen], serial, round: newRound(next[0], serial) }
}
export function finish(state: Progress, result: Result): Progress {
  const { round } = state
  if (round.done) return state
  const end = { ...state, round: { ...round, done: result } }
  if (round.review) return end
  const streak = result === 'solved' ? state.streak + 1 : 0
  return {
    ...end,
    streak,
    best: Math.max(streak, state.best),
    attempts: state.attempts + 1,
    solved: state.solved + Number(result === 'solved' || result === 'assisted'),
    clean: state.clean + Number(result === 'solved'),
    recent: [{ id: round.id, number: round.number, result }, ...state.recent].slice(0, 100),
  }
}
export function bookmark(state: Progress, { id, number }: Entry) {
  const saved = state.saved.some((s) => s.id === id)
    ? state.saved.filter((s) => s.id !== id)
    : [{ id, number }, ...state.saved]
  return { ...state, saved }
}
export const colorName = (c: Color) => (c === 'w' ? 'White' : 'Black')
export const pieces = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' }
export const origin = (uci: string) => uci.slice(0, 2) as Square
export const target = (uci: string) => uci.slice(2, 4) as Square
export function play(chess: Chess, uci: string) {
  return chess.move({ from: origin(uci), to: target(uci), promotion: uci[4] })
}
export function parsePuzzle(p: Puzzle) {
  const chess = new Chess(p[1])
  const [setup, ...solution] = p[2].split(' ')
  const last = play(chess, setup)
  return { last, startFen: chess.fen(), side: chess.turn(), solution }
}
export function position(startFen: string, moves: string[], cursor = moves.length) {
  const chess = new Chess(startFen)
  const history = moves.slice(0, cursor).map((m) => play(chess, m))
  return { chess, history }
}
export function correct(move: Move, expected: string) {
  return move.lan === expected || move.san.endsWith('#')
}
export function notation(m: Move) {
  return m.before.split(' ')[5] + (m.color === 'w' ? '. ' : '... ') + m.san
}
export function tagName(tag: string) {
  return tag.replace(/([a-z])([A-Z0-9])/g, '$1 $2').toLowerCase()
}
export const deckUrl = '/puzzles.json'
