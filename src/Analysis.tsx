import { useLayoutEffect, useMemo, useRef } from 'react'
import {
  ArrowLeft,
  ArrowDownUp,
  ChevronFirst,
  ChevronLast,
  ChevronLeft,
  ChevronRight,
  Cpu,
  Eye,
  EyeOff,
  ListChecks,
  RotateCcw,
  Undo2,
  ArrowRight,
  Play,
  Repeat2,
  LoaderCircle,
  CircleHelp,
} from 'lucide-react'
import { type Chess, type Move } from 'chess.js'
import { colorName, notation, position } from './game'
import { explain, formatScore, variation } from './grading'
import { rememberedGrade, type useEvaluation } from './engine'
import { MoveMark } from './MoveMark'

export type Line = { moves: string[]; at: number; original?: Line }
type Props = {
  report: ReturnType<typeof useEvaluation>
  start: string
  setup: Move
  number: number
  line: Line
  game: Chess
  move?: Move
  exit: () => void
  step: (index: number) => void
  flip: () => void
  reset: () => void
  solve: () => void
  compare: (best: string) => void
  follow: (moves: string[]) => void
  restore: () => void
  grades: () => void
  showArrow: boolean
  toggleArrow: () => void
}

function MoveHistory({
  line,
  moves,
  step,
  setup,
  number,
}: Pick<Props, 'line' | 'step' | 'setup' | 'number'> & { moves: Move[] }) {
  const current = useRef<HTMLButtonElement>(null)
  useLayoutEffect(() => {
    const el = current.current
    if (!el) return
    const row = el.parentElement!
    const center = () => {
      row.scrollLeft = el.offsetLeft - (row.clientWidth - el.clientWidth) / 2
    }
    const resize = new ResizeObserver(center)
    resize.observe(row)
    center()
    return () => resize.disconnect()
  }, [line])
  if (!moves.length)
    return (
      <div className="history origin">
        <strong>Puzzle #{number}</strong>
        <span>After {notation(setup)}</span>
      </div>
    )
  return (
    <div className="history" role="group" aria-label="Move history">
      <button
        className={line.at === 0 ? 'current' : ''}
        ref={line.at === 0 ? current : null}
        onClick={() => step(0)}
      >
        Start
      </button>
      {moves.map((m, i) => (
        <button
          key={i}
          data-grade={rememberedGrade(m)}
          ref={line.at === i + 1 ? current : null}
          className={line.at === i + 1 ? 'current' : ''}
          onClick={() => step(i + 1)}
        >
          {notation(m)}
          {rememberedGrade(m) && <MoveMark mark={rememberedGrade(m)!} />}
        </button>
      ))}
    </div>
  )
}

export function Analysis({
  report,
  start,
  setup,
  number,
  line,
  game,
  move,
  exit,
  step,
  flip,
  reset,
  solve,
  compare,
  follow,
  restore,
  grades,
  showArrow,
  toggleArrow,
}: Props) {
  const { grade, score, before, error } = report
  const pv = score ? variation(game.fen(), score.pv) : []
  const alternative =
    move && before && grade && !game.isCheckmate() && before.pv[0] && before.pv[0] !== move.lan
      ? variation(move.before, before.pv.slice(0, 1))[0]
      : undefined
  const moves = useMemo(() => position(start, line.moves).history, [start, line.moves])
  const terminal = game.isCheckmate() ? 'Checkmate' : game.isDraw() ? 'Draw' : undefined
  const turn = terminal || colorName(game.turn()) + ' to move'
  // Keep the previous position's bar steady while Stockfish searches.
  const meter = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    if (score && meter.current)
      meter.current.style.transform = 'scaleX(' + 1 / (1 + Math.exp(-score.cp / 280)) + ')'
  }, [score])

  const compared = line.original?.moves[line.original.at - 1]
  const priorMove =
    compared && line.original
      ? position(start, line.original.moves, line.original.at).history.at(-1)?.san
      : undefined
  return (
    <section className="analysis-panel panel">
      <div className="analysis-banner">
        <div>
          <div className="analysis-top">
            <button onClick={exit} className="text-btn" aria-label="Back to puzzle">
              <ArrowLeft /> <span>Back to puzzle</span>
            </button>
            <div>
              <button
                onClick={toggleArrow}
                title={showArrow ? 'Hide best move arrow' : 'Show best move arrow'}
                className="icon"
                aria-label={showArrow ? 'Hide best move arrow' : 'Show best move arrow'}
                aria-pressed={showArrow}
              >
                {showArrow ? <Eye /> : <EyeOff />}
              </button>
              <button className="icon" title="Flip board" aria-label="Flip board" onClick={flip}>
                <ArrowDownUp />
              </button>
            </div>
          </div>
          <h1>Analysis</h1>
          <MoveHistory line={line} moves={moves} step={step} setup={setup} number={number} />
          <div className="eval">
            <div className="engine-name">
              <Cpu size={17} /> <b>Stockfish 19</b>
              <span>{score && !terminal ? 'Depth ' + score.depth : terminal}</span>
              <strong data-evaluation>{score ? formatScore(score) : '…'}</strong>
            </div>
            <div
              className="eval-bar"
              role="img"
              aria-label={score ? 'White evaluation ' + formatScore(score) : 'Evaluating'}
            >
              <div ref={meter} />
            </div>
          </div>
        </div>
      </div>
      <div className="analysis-body">
        <div>
          {error ? (
            <button className="outline" onClick={report.retry}>
              Engine unavailable · Retry
            </button>
          ) : (
            <div className="verdict" data-grade={grade} aria-live="polite">
              <div className="grade-line">
                {grade && move && before && score ? (
                  <>
                    <button
                      className="grade-title"
                      title="How moves are graded"
                      onClick={grades}
                      aria-label={move.san + ' ' + grade + '. About move grades'}
                      aria-haspopup="dialog"
                    >
                      <MoveMark mark={grade} />
                      <strong>{move.san}</strong> <span className="grade">{grade}</span>
                      <CircleHelp />
                    </button>
                    <small>
                      {formatScore(before)} <ArrowRight /> {formatScore(score)}
                    </small>
                  </>
                ) : (
                  <>
                    {move ? (
                      <LoaderCircle className="spin" />
                    ) : (
                      <img alt="" src={'/pieces/' + game.turn() + 'p.svg'} />
                    )}
                    <strong>{move ? 'Evaluating ' + move.san + '…' : turn}</strong>
                  </>
                )}
              </div>
              <p>
                {grade && move && before && score
                  ? explain(move, grade, before, score)
                  : move
                    ? turn
                    : 'Play either side to explore this position.'}
              </p>
              {(line.original || (alternative && before)) && (
                <div className="compare">
                  {line.original ? (
                    <button onClick={restore}>
                      <Undo2 /> Return to {priorMove ?? 'start'}
                    </button>
                  ) : (
                    alternative &&
                    before && (
                      <button onClick={() => compare(before.pv[0])}>
                        <Repeat2 /> Try {alternative}
                      </button>
                    )
                  )}
                  {move && (
                    <button onClick={() => step(line.at - 1)}>
                      <RotateCcw /> Retry
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
          <div className="engine-line">
            <span>{terminal ? 'Result' : 'Best line'}</span>
            {terminal || !pv.length || !score ? (
              <strong>{terminal || (error ? 'Unavailable' : 'Thinking…')}</strong>
            ) : (
              <button
                aria-label={'Play best line, ' + pv.join(' ')}
                disabled={!report.ready}
                onClick={() => follow(score.pv.slice(0, 6))}
              >
                <strong>{pv.join('  ')}</strong>
                <Play fill="currentColor" />
              </button>
            )}
          </div>
          <div className="history-holder">
            <MoveHistory line={line} moves={moves} step={step} setup={setup} number={number} />
            <div className="steps">
              <button
                onClick={() => step(0)}
                title="First position"
                aria-label="First position"
                disabled={!line.at}
              >
                <ChevronFirst />
              </button>
              <button
                onClick={() => step(line.at - 1)}
                title="Previous move"
                aria-label="Previous move"
                disabled={!line.at}
              >
                <ChevronLeft />
              </button>
              <button
                onClick={() => step(line.at + 1)}
                title="Next move"
                aria-label="Next move"
                disabled={line.at === line.moves.length}
              >
                <ChevronRight />
              </button>
              <button
                onClick={() => step(line.moves.length)}
                title="Last position"
                aria-label="Last position"
                disabled={line.at === line.moves.length}
              >
                <ChevronLast />
              </button>
            </div>
          </div>
          <div className="pair">
            <button className="outline" title="Reset" aria-label="Reset" onClick={reset}>
              <RotateCcw /> <span>Reset</span>
            </button>
            <button className="outline" title="Solution" aria-label="Solution" onClick={solve}>
              <ListChecks /> <span>Solution</span>
            </button>
          </div>
        </div>
      </div>
    </section>
  )
}
