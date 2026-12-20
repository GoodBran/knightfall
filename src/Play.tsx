import {
  type ReactNode,
  type RefObject,
  memo,
  useEffect,
  useMemo,
  useState,
  useLayoutEffect,
  useRef,
} from 'react'
import {
  ArrowRight,
  Bookmark,
  ChartColumnIncreasing,
  CircleCheck,
  Clock3,
  Flame,
  Lightbulb,
  RotateCcw,
  ListChecks,
  SkipForward,
} from 'lucide-react'
import type { Move } from 'chess.js'
import {
  colorName,
  levels,
  levelOf,
  notation,
  parsePuzzle,
  pieces,
  type Progress,
  type Puzzle,
} from './game'
import { rememberedGrade } from './engine'
import { colors, fireTier } from './rewards'
import { read, write } from './storage'
import { MoveMark, type Mark } from './MoveMark'

// Retain the previous announcement and scores during flight. Actions and
// the board still update on the input event, even with fast repeated taps.
const AtContact = memo(
  function AtContact({ children }: { children: ReactNode; inFlight: boolean }) {
    return children
  },
  (_, next) => next.inFlight,
)

type Props = {
  rewardSlot: RefObject<HTMLDivElement | null>
  inFlight: boolean
  puzzle: Puzzle
  state: Progress
  timer: boolean
  showRating: boolean
  paused: boolean
  last: Move
  history: Move[]
  mark?: Mark
  playerMove?: Move
  mistake?: Move
  busy: boolean
  hintMove?: Move
  reveal?: number
  save: () => void
  hint: () => void
  analyze: () => void
  next: () => void
  restart: () => void
  resume: () => void
}
function StreakFire({ count }: { count: number }) {
  if (count === 0) return <Flame />
  const [base, mid, tip] = colors[fireTier(count)]
  return (
    <svg aria-hidden viewBox="0 0 28 32" className="lucide fire">
      <path
        fill={base}
        d="M13 31C5 31 1 25 2 18Q2 14 6 10Q5 15 9 15C7 8 16 7 12 0Q22 4 21 14Q24 13 24 10C31 22 24 31 13 31Z"
      />
      <path
        fill={mid}
        d="M13 31Q3 28 6 18Q8 21 10 20C9 15 17 12 16 6Q21 12 19 19Q22 18 23 16C26 24 21 31 13 31Z"
      />
      <path fill={tip} d="M14 31Q6 29 11 23Q15 20 15 16Q17 19 17 23L19 22Q22 30 14 31Z" />
    </svg>
  )
}
function Timer({ id, paused }: { id: string; paused: boolean }) {
  const [time, setTime] = useState(() => {
    const previous = read('time', { id: '', seconds: 0 })
    return id === previous.id ? previous.seconds : 0
  })
  useEffect(() => {
    if (paused) return
    const tick = setInterval(() => {
      if (!document.hidden) setTime((t) => t + 1)
    }, 1000)
    return () => clearInterval(tick)
  }, [paused])
  useEffect(() => {
    write('time', { id, seconds: time })
  }, [id, time])
  return (
    <time aria-label="Time spent">
      <Clock3 aria-hidden />
      {String(Math.floor(time / 60)).padStart(2, '0')}:{String(time % 60).padStart(2, '0')}
    </time>
  )
}

// Start with the last move of the source game. Include only the moves
// already played, so the notation never gives away the solution.
function ScoreSheet({ setup, history, waiting }: { setup: Move; history: Move[]; waiting: boolean }) {
  const rows = new Map<number, { w?: Move; b?: Move }>()
  const list = useRef<HTMLDivElement>(null)
  for (const move of [setup, ...history]) {
    const number = Number(move.before.split(' ')[5])
    rows.set(number, { ...rows.get(number), [move.color]: move })
  }
  const last = history.at(-1) ?? setup
  const fullmove = Number(last.after.split(' ')[5])
  if (waiting && !rows.has(fullmove)) rows.set(fullmove, {})
  useLayoutEffect(() => {
    const el = list.current!
    const showLast = () => {
      el.scrollTop = el.scrollHeight
    }
    const observer = new ResizeObserver(showLast)
    observer.observe(el)
    showLast()
    return () => observer.disconnect()
  }, [history])
  return (
    <div className="scoresheet" aria-label="Moves">
      <div className="notation-head">
        <span>Move</span>
        <span>White</span>
        <span>Black</span>
      </div>
      <div ref={list} className="lines">
        {Array.from(rows, ([number, pair]) => (
          <div className="notation-row" key={number}>
            <small>{number}.</small>
            {(['w', 'b'] as const).map((side) => {
              const move = pair[side]
              const turn = waiting && number === fullmove && side !== last.color
              const grade = move && move !== setup && rememberedGrade(move)
              return (
                <span key={side} className={turn ? 'to-play' : move === last ? 'recent' : ''}>
                  {move?.san ?? (turn ? '•••' : '–')}
                  {grade && <MoveMark mark={grade} />}
                </span>
              )
            })}
          </div>
        ))}
      </div>
    </div>
  )
}

export function Play({
  rewardSlot,
  inFlight,
  puzzle,
  state,
  timer,
  showRating,
  paused,
  last,
  history,
  mark,
  playerMove,
  mistake,
  busy,
  hintMove,
  reveal,
  save,
  hint,
  analyze,
  next,
  restart,
  resume,
}: Props) {
  const { round, saved, streak } = state
  const { played, done, review, number } = round
  const { side, last: setup } = useMemo(() => parsePuzzle(puzzle), [puzzle])
  const marked = saved.some((s) => s.id === puzzle[0])
  const complete = !!done && reveal === undefined
  const showMove = playerMove && !hintMove
  const timeId = number + '-' + round.id
  const title =
    reveal !== undefined
      ? 'Solution'
      : done === 'revealed'
        ? 'Solution shown'
        : done
          ? 'Puzzle solved'
          : mistake
            ? 'Try again'
            : busy
              ? 'Correct'
              : colorName(side) + ' to move'
  function detail() {
    if (reveal !== undefined) return notation(last)
    if (done === 'revealed') return 'Replay to try it yourself'
    if (hintMove)
      return round.hint === 1
        ? 'Look at the ' + pieces[hintMove.piece] + ' on ' + hintMove.from + '.'
        : 'Try ' + hintMove.san + '.'
    if (showMove && mark !== 'Retry') return mark ? playerMove.san + ' · ' + mark : playerMove.san
    if (mistake) return 'Find a stronger move'
    if (busy) return 'Waiting for a reply…'
    if (played.length && !done) return 'Keep going'
    return review ? 'Practice' : null
  }
  const info = detail()
  return (
    <>
      <section className="puzzle-title">
        <div className="puzzle-copy">
          <h1 key={timeId}>
            {review ? 'Review' : 'Puzzle'} {number}
          </h1>
          {showRating && (
            <p className="rating">
              {levels[levelOf(puzzle[3])]}
              <span>·</span>
              Rating {puzzle[3]}
            </p>
          )}
        </div>
        <div ref={rewardSlot} className="reward-slot" aria-hidden />
      </section>
      <ScoreSheet setup={setup} history={history} waiting={!complete} />
      <section className="tray">
        <div className="turn-row" data-grade={hintMove ? undefined : mark}>
          <AtContact inFlight={inFlight}>
            <div className="message" data-focused={!!mistake || !!hintMove}>
              <div role="status">
                <div className="headline">
                  {showMove ? (
                    mark ? (
                      <MoveMark mark={mark} className="turn-icon" />
                    ) : (
                      <span className="turn-icon pending-mark" aria-hidden />
                    )
                  ) : complete ? (
                    <CircleCheck className="completed turn-icon" />
                  ) : (
                    <span className={'turn-icon stone ' + side} aria-hidden />
                  )}
                  <h2>{title}</h2>
                </div>
                <p className="stats" hidden={!info && !streak}>
                  {info && <span className="detail">{info}</span>}
                  {!mistake && !hintMove && (
                    <span className="streak" data-empty={streak === 0} aria-label={streak + ' in a row'}>
                      <span className="streak-icon" aria-hidden>
                        <StreakFire count={streak} />
                      </span>
                      <strong>{streak}</strong> <span className="streak-label">in a row</span>
                    </span>
                  )}
                </p>
              </div>
              {timer && !done && <Timer key={timeId} id={timeId} paused={paused} />}
            </div>
          </AtContact>
          <button
            className="save"
            title={marked ? 'Remove bookmark' : 'Save puzzle'}
            aria-label={marked ? 'Remove bookmark' : 'Save puzzle'}
            aria-pressed={marked}
            onClick={save}
          >
            <Bookmark fill={marked ? 'currentColor' : 'none'} />
          </button>
        </div>
        <div className={'actions glass' + (hintMove ? ' showing' : '')}>
          <button className="analyze" disabled={busy} onClick={analyze}>
            <ChartColumnIncreasing />
            <span>Analyze</span>
          </button>
          {complete ? (
            <button className="primary next" onClick={review ? resume : next}>
              <ArrowRight />
              <span>{review ? 'Return' : 'Next puzzle'}</span>
            </button>
          ) : (
            <button
              className="hint"
              disabled={busy || !!done}
              onClick={hint}
              aria-label={['Get a hint', 'Show move', 'Show solution'][round.hint]}
            >
              {round.hint === 2 ? <ListChecks /> : <Lightbulb />}
              <span>{['Hint', 'Show move', 'Solution'][round.hint]}</span>
            </button>
          )}
          {complete ? (
            <button className="replay" onClick={restart}>
              <RotateCcw />
              <span>Replay</span>
            </button>
          ) : (
            <button className="skip" onClick={review ? resume : next} disabled={busy}>
              <SkipForward />
              <span>{review ? 'Return' : 'Skip'}</span>
            </button>
          )}
        </div>
      </section>
    </>
  )
}
