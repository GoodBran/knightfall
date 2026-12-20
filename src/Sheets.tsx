import { memo, useMemo, useState } from 'react'
import { Chess, SQUARES } from 'chess.js'
import {
  ArrowRight,
  ArrowRightLeft,
  Bookmark,
  Check,
  ChevronRight,
  ChevronDown,
  CloudCheck,
  CloudOff,
  History,
  Info,
  LoaderCircle,
  Plane,
  ShieldCheck,
  Medal,
} from 'lucide-react'
import {
  levelOf,
  levels,
  matches,
  parsePuzzle,
  colorName,
  themes,
  thresholds,
  type Filters,
  type Puzzle,
  type Progress,
  type Entry,
  type Result,
} from './game'
import { Modal } from './Modal'
import { MoveMark } from './MoveMark'
import type { Grade } from './grading'
import type { Settings } from './storage'
import type { useOffline } from './offline'
import { feedbackMode } from './haptics'

export function Picker({
  deck,
  filters,
  apply,
  close,
}: {
  deck: Puzzle[]
  filters: Filters
  apply: (filters: Filters) => void
  close: () => void
}) {
  const [draft, setDraft] = useState(filters)
  const count = useMemo(() => deck.filter((p) => matches(p, draft)).length, [deck, draft])
  return (
    <Modal title="Choose puzzles" close={close}>
      <label className="field">
        Theme
        <span className="select-wrap">
          <select value={draft.theme} onChange={(e) => setDraft({ ...draft, theme: e.target.value })}>
            {Object.entries(themes).map(([key, name]) => (
              <option value={key} key={key}>
                {name}
              </option>
            ))}
          </select>
          <ChevronDown aria-hidden />
        </span>
      </label>
      <fieldset className="difficulty">
        <legend>Difficulty</legend>
        {['All levels', ...levels].map((level, i) => (
          <button
            key={level}
            aria-pressed={draft.level === i - 1}
            onClick={() => setDraft({ ...draft, level: i - 1 })}
          >
            <span className="pick-indicator" aria-hidden>
              {draft.level === i - 1 && <Check />}
            </span>
            {level}
            <small>{i === 0 ? 'Mixed ratings' : thresholds[i - 1] + '–' + (thresholds[i] - 1)}</small>
          </button>
        ))}
      </fieldset>
      <p className="detail count" role="status">
        {count
          ? count.toLocaleString('en-US') + ' puzzles'
          : 'No puzzles in this range. Try another level.'}
      </p>
      <button className="primary" disabled={!count} onClick={() => apply(draft)}>
        Start puzzles <ArrowRight />
      </button>
    </Modal>
  )
}

const toggleLabels = {
  audio: 'Sound effects',
  haptics: 'Vibration',
  motion: 'Piece animations',
  coords: 'Board coordinates',
  dots: 'Show legal moves',
  timer: 'Show puzzle timer',
  showRating: 'Show difficulty and rating',
  auto: 'Automatically start next puzzle',
  lines: 'Best move arrow in analysis',
}
export function Preferences({
  settings,
  change,
  close,
  about,
  grades,
  offline,
  transfer,
}: {
  settings: Settings
  change: (s: Settings) => void
  close: () => void
  about: () => void
  grades: () => void
  offline: () => void
  transfer: () => void
}) {
  const mode = feedbackMode()
  return (
    <Modal title="Settings" close={close}>
      <fieldset className="swatches">
        <legend>Board color</legend>
        {['Alpine', 'Carbon', 'Baltic', 'Cognac', 'Fig', 'Ocean', 'Forest', 'Walnut', 'Twilight'].map(
          (name) => (
            <button
              key={name}
              data-theme={name.toLowerCase()}
              aria-pressed={settings.theme === name.toLowerCase()}
              onClick={() => change({ ...settings, theme: name.toLowerCase() })}
            >
              <span aria-hidden>
                <img src="/pieces/bn.svg" alt="" />
                <img src="/pieces/wp.svg" alt="" />
                {settings.theme === name.toLowerCase() && <Check />}
              </span>
              {name}
            </button>
          ),
        )}
      </fieldset>
      {(Object.keys(toggleLabels) as (keyof typeof toggleLabels)[])
        .filter((key) => key !== 'haptics' || mode !== 'none')
        .map((key) => (
          <label className="setting" key={key} htmlFor={'setting-' + key}>
            {key === 'haptics' ? (
              <span>
                {mode === 'switch' ? 'Board tap feedback' : 'Vibration'}
                <small>
                  {mode === 'switch'
                    ? 'Light taps on supported iPhones'
                    : 'Short pulses for moves and results'}
                </small>
              </span>
            ) : (
              toggleLabels[key]
            )}
            <input
              id={'setting-' + key}
              type="checkbox"
              role="switch"
              checked={settings[key]}
              onChange={() => change({ ...settings, [key]: !settings[key] })}
            />
          </label>
        ))}
      <button className="setting" onClick={offline}>
        <Plane /> Play offline <ChevronRight />
      </button>
      <button className="setting" onClick={transfer}>
        <ArrowRightLeft /> Transfer progress <ChevronRight />
      </button>
      <button className="setting" onClick={grades}>
        <Medal /> Move grades <ChevronRight />
      </button>
      <button className="setting" onClick={about}>
        <Info /> How to play &amp; credits <ChevronRight />
      </button>
    </Modal>
  )
}

const descriptions: Record<Grade, string> = {
  Brilliant: 'A strong sacrifice that keeps you at least equal.',
  Great: 'The one move that stands out from all the others.',
  Best: 'The engine’s first choice or a checkmate.',
  Excellent: 'Almost as strong as the best move.',
  Good: 'A sound move that gives up a small edge.',
  Inaccuracy: 'A small slip that helps your opponent.',
  Mistake: 'A move that clearly hurts your chances.',
  Miss: 'You let a winning position slip back to equality.',
  Blunder: 'A major loss of winning chances or a forced mate against you.',
}

export function Grades({ close, current }: { close: () => void; current?: Grade }) {
  const labels = Object.keys(descriptions) as Grade[]
  return (
    <Modal close={close} title="Move grades">
      <div className="grade-guide">
        {labels.map((label) => (
          <div key={label} data-grade={label} aria-current={current === label}>
            <MoveMark mark={label} />
            <div>
              <strong>{label}</strong>
              <p>{descriptions[label]}</p>
            </div>
          </div>
        ))}
      </div>
      <p className="grade-note">
        Knightfall uses local Stockfish searches to estimate how a move changes your chances. A short search
        can miss a tactic. The puzzle solution determines which moves advance play.
      </p>
    </Modal>
  )
}

const outcomes: Record<Result, string> = {
  solved: 'Solved',
  assisted: 'Assisted',
  skipped: 'Skipped',
  revealed: 'Revealed',
}
// Render the puzzle after the setup move, from the solver's side.
const MiniBoard = memo(function MiniBoard({ puzzle }: { puzzle: Puzzle }) {
  const { startFen, side, last } = parsePuzzle(puzzle)
  const game = new Chess(startFen)
  const squares = side === 'w' ? SQUARES : [...SQUARES].reverse()
  return (
    <svg aria-hidden className="mini-board" viewBox="0 0 80 80">
      {squares.map((sq, i) => {
        const piece = game.get(sq)
        const x = (i % 8) * 10,
          y = Math.floor(i / 8) * 10
        const highlight = last.from === sq || last.to === sq
        if (!piece && !highlight) return null
        return (
          <g key={sq} transform={'translate(' + x + ' ' + y + ')'}>
            {highlight && <rect width="10" height="10" fill="#dfdb7c" />}
            {piece && (
              <image href={'/pieces/' + piece.color + piece.type + '.svg'} width="10" height="10" />
            )}
          </g>
        )
      })}
    </svg>
  )
})

export function Library({
  state,
  showRating,
  byId,
  review,
  save,
  stats,
  close,
}: {
  state: Progress
  showRating: boolean
  byId: Map<string, Puzzle>
  review: (item: Entry) => void
  save: (item: Entry) => void
  stats: boolean
  close: () => void
}) {
  const [limit, setLimit] = useState(20)
  const items = stats ? state.recent : state.saved
  return (
    <Modal title={stats ? 'Your stats' : 'Saved puzzles'} close={close}>
      {stats && (
        <>
          <div className="numbers">
            <div>
              <strong>{state.solved}</strong>Solved
            </div>
            <div>
              <strong>{state.best}</strong>Best streak
            </div>
            <div>
              <strong>
                {state.attempts ? Math.round((state.clean * 100) / state.attempts) + '%' : '—'}
              </strong>
              First try
            </div>
          </div>
          <p className="detail">
            The flame counts first-try solves in a row. Hints, analysis or a wrong move make a solve
            assisted. Replays leave your streak unchanged.
          </p>
          <h3>
            <History size={18} /> Recent puzzles
          </h3>
        </>
      )}
      {!items.length && (
        <div className="empty">
          {stats ? <History /> : <Bookmark />}
          <h3>{stats ? 'No puzzles finished yet' : 'No saved puzzles yet'}</h3>
          <p>
            {stats
              ? 'Finish a puzzle to see your results here.'
              : 'Use the bookmark beside a puzzle to save it for another session.'}
          </p>
          <button className="outline" onClick={close}>
            Back to puzzle
          </button>
        </div>
      )}
      {items.slice(0, limit).map((item) => {
        const p = byId.get(item.id)!
        const saved = state.saved.some((entry) => entry.id === item.id)
        return (
          <div key={item.number} className="library-row">
            <button onClick={() => review(item)}>
              <MiniBoard puzzle={p} />
              <span className="record">
                <strong>Puzzle #{item.number}</strong>
                {showRating && (
                  <small>
                    {levels[levelOf(p[3])]} · {p[3]}
                  </small>
                )}
                {(!showRating || !('result' in item)) && (
                  <small>{colorName(p[1].split(' ')[1] === 'w' ? 'b' : 'w')} to move</small>
                )}
              </span>
              {'result' in item && (
                <span className={'result ' + item.result}>{outcomes[item.result as Result]}</span>
              )}
            </button>
            <button
              aria-label={saved ? 'Remove bookmark' : 'Save puzzle'}
              aria-pressed={saved}
              className="icon"
              onClick={() => save(item)}
            >
              <Bookmark fill={saved ? 'currentColor' : 'none'} />
            </button>
          </div>
        )
      })}
      {limit < items.length && (
        <button className="outline" onClick={() => setLimit(limit + 30)}>
          Show more
        </button>
      )}
    </Modal>
  )
}

export function Offline({ status, retry, close }: { close: () => void } & ReturnType<typeof useOffline>) {
  return (
    <Modal title="Play offline" close={close}>
      <div className="empty status">
        {status === 'Offline ready' ? (
          <CloudCheck />
        ) : status === 'Saving offline' ? (
          <LoaderCircle className="spin" />
        ) : (
          <CloudOff />
        )}
        <div>
          <h3>{status}</h3>
          <p>
            {status === 'Offline ready'
              ? '30,000 puzzles, Stockfish and sound effects are saved on this device.'
              : status === 'Saving offline'
                ? 'Keep this window open while the puzzles and engine download.'
                : 'Reconnect and retry in a regular browser window. Allow storage on this site.'}
          </p>
        </div>
        {status === 'Not cached' && (
          <button className="primary" onClick={retry}>
            Retry download
          </button>
        )}
      </div>
      <div className="guide">
        <h3>
          <Plane /> Before your flight
        </h3>
        <ol>
          <li>
            Add Knightfall to your Home Screen. Use <b>Share</b> in Safari or <b>Install app</b> in Chrome.
          </li>
          <li>
            Open it from the Home Screen while online and wait for <b>Offline ready</b>.
          </li>
          <li>Turn on airplane mode and reopen the game to check.</li>
        </ol>
        <p>Progress stays in this browser. Clearing site data removes your downloads and stats.</p>
      </div>
    </Modal>
  )
}
export function About({ close }: { close: () => void }) {
  return (
    <Modal title="How to play" close={close}>
      <div className="guide">
        <h3>
          <Check /> Solve the puzzle
        </h3>
        <p>
          The highlighted squares show your opponent’s last move. Tap a piece and its destination, or drag.
          With a keyboard, use arrow keys and Enter. Keep finding the best moves until the puzzle ends.
        </p>
        <p>
          A hint highlights the piece first, then shows an arrow. You can also reveal the full solution. Use
          the puzzle menu to choose a theme and difficulty.
        </p>
        <h3>
          <ShieldCheck /> Stockfish analysis
        </h3>
        <p>
          With Auto reply on, Stockfish answers each move you play. Turn it off to move both sides. Use the
          arrows to review the line at your own pace.
        </p>
        <p>Positive values favor White, negative values favor Black. M indicates a forced mate.</p>
        <p>
          Tap a grade for its meaning. Try the suggested move to compare it with yours, or tap Retry to play
          again from before your move and the reply. Tap the best line to play its first move, then step
          forward to see the rest.
        </p>
        <h3>Credits</h3>
        <p>
          Puzzles from <a href="https://database.lichess.org/#puzzles">Lichess</a> (CC0). Chess pieces by
          Cburnett (CC BY-SA 3.0). Rules by chess.js. Stockfish.js 19 Lite (GPLv3) runs on your device.
        </p>
        <a href="/licenses.txt" target="_blank" rel="noreferrer">
          Licenses and engine source
        </a>
      </div>
    </Modal>
  )
}
