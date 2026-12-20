import {
  correct,
  parsePuzzle,
  play,
  themes,
  levels,
  type Progress,
  type Puzzle,
  type Round,
  type Entry,
} from './game'
import { Chess } from 'chess.js'

export type Session = Progress & { suspended?: Round }
export const maxFileBytes = 3_000_000
export type TimerValue = { id: string; seconds: number }
const format = 'knightfall.progress.1'
export function exportProgress(session: Session, time: TimerValue) {
  return JSON.stringify({ format, session, time })
}

function check(ok: unknown): asserts ok {
  if (!ok) throw new Error('Invalid Knightfall progress file')
}
const count = (n: number) => Number.isSafeInteger(n) && n >= 0
const results = ['solved', 'assisted', 'revealed', 'skipped']

// Verify the file against this installation's deck before showing a restore
// preview. Only the current position and a suspended puzzle need replaying.
export function importProgress(text: string, deck: Map<string, Puzzle>) {
  check(text.length <= maxFileBytes)
  const file = JSON.parse(text)
  check(file?.format === format)
  const s: Session = file.session
  check([s.solved, s.attempts, s.best, s.clean, s.streak, s.serial].every(count))
  check(
    s.streak <= s.best &&
      s.best <= s.clean &&
      s.clean <= s.solved &&
      s.solved <= s.attempts &&
      s.attempts <= s.serial,
  )
  check(typeof s.filters.theme === 'string' && Object.hasOwn(themes, s.filters.theme))
  check(Number.isInteger(s.filters.level) && s.filters.level >= -1 && s.filters.level < levels.length)
  const entry = (e: Entry) => deck.has(e.id) && count(e.number) && e.number > 0 && e.number <= s.serial
  check(Array.isArray(s.seen) && s.seen.length <= deck.size && s.seen.every((id) => deck.has(id)))
  check(Array.isArray(s.saved) && s.saved.length <= deck.size && s.saved.every(entry))
  check(
    Array.isArray(s.recent) &&
      s.recent.length <= 100 &&
      s.recent.every((e) => entry(e) && results.includes(e.result)),
  )
  function validate(r: Round) {
    check(
      entry(r) &&
        [0, 1, 2].includes(r.hint) &&
        typeof r.missed === 'boolean' &&
        typeof r.review === 'boolean',
    )
    const { startFen, solution } = parsePuzzle(deck.get(r.id)!)
    check(Array.isArray(r.played) && r.played.length <= solution.length)
    const game = new Chess(startFen)
    for (const [i, uci] of r.played.entries()) {
      check(typeof uci === 'string' && /^[a-h][1-8][a-h][1-8][qrbn]?$/.test(uci))
      const move = play(game, uci)
      check(move.lan === uci && (i % 2 === 0 ? correct(move, solution[i]) : uci === solution[i]))
    }
    const complete = r.played.length === solution.length || game.isCheckmate()
    check(
      complete
        ? r.done === 'solved' || r.done === 'assisted' || r.done === 'revealed'
        : r.done === undefined,
    )
  }
  validate(s.round)
  if (s.suspended !== undefined) validate(s.suspended)
  check(s.round.review === !!s.suspended && !s.suspended?.review)
  const current = s.suspended ?? s.round
  const id = current.number + '-' + current.id
  const time: TimerValue = {
    id,
    seconds: file.time?.id === id && count(file.time.seconds) ? file.time.seconds : 0,
  }
  return { session: s, time }
}
