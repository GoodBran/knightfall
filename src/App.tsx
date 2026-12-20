import { useEffect, useLayoutEffect, useMemo, useState, useRef } from 'react'
import { type Move } from 'chess.js'
import { Board } from './Board'
import { Analysis, type Line } from './Analysis'
import { Play } from './Play'
import { Header, type Sheet } from './Header'
import { About, Grades, Library, Offline, Picker, Preferences } from './Sheets'
import {
  bookmark,
  correct,
  finish,
  newPuzzle,
  newRound,
  origin,
  parsePuzzle,
  play,
  position,
  start,
  type Entry,
  type Puzzle,
  type Round,
} from './game'
import type { Mark } from './MoveMark'
import { rememberedGrade, useEvaluation } from './engine'
import { defaults, read, write, type Settings } from './storage'
import { prepareSound, cancelSounds, sound, unlockSound } from './audio'
import { useOffline } from './offline'
import { cancelHaptics, pulse } from './haptics'
import { useMotion, feedback, type Cue } from './motion'
import type { Session } from './progressFile'
import { Transfer } from './Transfer'

export function App({ deck }: { deck: Puzzle[] }) {
  const byId = useMemo(() => new Map(deck.map((p) => [p[0], p])), [deck])
  const [state, setState] = useState<Session>(() => {
    const initial = start(deck)
    const saved = read<Session>('session', initial)
    return byId.has(saved?.round?.id) ? saved : initial
  })
  const [storageFailed, setStorageFailed] = useState(false)
  const [settings, setSettings] = useState(() => ({ ...defaults, ...read('settings', {}) }))
  const motion = useMotion(settings.motion)
  const app = useRef<HTMLDivElement>(null)
  const rewardSlot = useRef<HTMLDivElement>(null)
  const pending = useRef<Cue>(undefined)
  const [reviewAttempt, setReviewAttempt] = useState(0)
  const contactAt = useRef(0)
  const [inFlight, setInFlight] = useState(false)
  const releasePanel = useRef<number>(undefined)
  const panelAnimations = useRef<Animation[]>([])
  function queue(cue: Cue) {
    pending.current = cue
    if (motion && cue !== 'step' && !line) setInFlight(true)
  }
  function resetFeedback() {
    clearTimeout(releasePanel.current)
    setInFlight(false)
    panelAnimations.current.forEach((a) => a.cancel())
    panelAnimations.current = []
  }
  function onImpact(cue: Cue, delay: number) {
    if (cue === 'move' || cue === 'miss') contactAt.current = performance.now() + delay
    clearTimeout(releasePanel.current)
    panelAnimations.current.forEach((a) => a.cancel())
    if (!motion || cue === 'step' || line) {
      setInFlight(false)
      return
    }
    releasePanel.current = window.setTimeout(() => setInFlight(false), Math.max(0, delay - 40))
    panelAnimations.current = feedback(app.current!, cue, delay, state)
  }
  useLayoutEffect(() => {
    if (!motion) resetFeedback()
    return () => clearTimeout(releasePanel.current)
  }, [motion])
  const [sheet, open] = useState<Sheet>(null)
  const [line, setLine] = useState<Line>()
  const [flipped, setFlipped] = useState(false)
  const [mistake, setMistake] = useState<Move>()
  const [bounce, setBounce] = useState(false)
  const [reveal, setReveal] = useState<number>()
  const offline = useOffline()
  const { round } = state
  const puzzle = byId.get(round.id)!
  const { side, solution, startFen, last: setup } = useMemo(() => parsePuzzle(puzzle), [puzzle])
  const { played, done, hint } = round
  const replying = !done && played.length % 2 === 1
  const busy = replying || bounce
  const moves = line?.moves ?? played
  const cursor = line?.at ?? reveal ?? moves.length
  const { chess, history } = useMemo(() => position(startFen, moves, cursor), [startFen, moves, cursor])
  const actual = history.at(-1)
  // Keep grading the player's move while the scripted reply is on the board.
  // The engine never decides whether the supplied puzzle line was followed.
  const attempt = line
    ? actual
    : done === 'revealed'
      ? undefined
      : (mistake ?? history.at(played.length % 2 ? -1 : -2))
  const evaluated = useMemo(
    () => (line || !attempt ? chess : position(attempt.before, [attempt.lan]).chess),
    [line, attempt, chess],
  )
  const report = useEvaluation(evaluated, attempt, !!line || !!attempt)
  const gameOver = !!line && chess.isGameOver()
  const awaitingReply = !!line?.pendingReply && settings.autoReply && !gameOver && !report.error
  const last = bounce && mistake ? mistake : (actual ?? setup)
  const shown = useMemo(
    () => (bounce && mistake ? position(startFen, [...played, mistake.lan]).chess : chess),
    [bounce, mistake, chess, startFen, played],
  )
  const tip = useMemo(() => {
    if (line || done || !hint || busy) return
    return play(position(startFen, played).chess, solution[played.length])
  }, [startFen, solution, line, done, played, hint, busy])

  useEffect(() => setStorageFailed(!write('session', state)), [state])
  useEffect(() => {
    write('settings', settings)
  }, [settings])
  useEffect(() => {
    const hide = () => {
      if (document.hidden) {
        cancelSounds(true)
        cancelHaptics()
      }
    }
    document.addEventListener('visibilitychange', hide)
    return () => {
      document.removeEventListener('visibilitychange', hide)
      cancelHaptics()
    }
  }, [settings.haptics])
  useEffect(() => {
    if (!settings.audio) return cancelSounds(true)
    window.addEventListener('pointerdown', prepareSound, { once: true, capture: true })
    // Touch browsers can defer activation until release, or interrupt audio
    // after a lock-screen visit. Resume inside the next accepted gesture.
    window.addEventListener('pointerup', unlockSound, true)
    window.addEventListener('touchend', unlockSound, true)
    window.addEventListener('keydown', unlockSound, true)
    return () => {
      window.removeEventListener('pointerdown', prepareSound, true)
      window.removeEventListener('pointerup', unlockSound, true)
      window.removeEventListener('touchend', unlockSound, true)
      window.removeEventListener('keydown', unlockSound, true)
    }
  }, [settings.audio])

  function patchRound(partial: Partial<Round>) {
    setState((s) => ({ ...s, round: { ...s.round, ...partial } }))
  }
  // Keep the pause after contact consistent for drags, taps and long moves.
  function afterContact(pause: number) {
    return pause + (motion ? Math.max(0, contactAt.current - performance.now()) : 0)
  }
  // Only a new player move requests an answer. Seeking, loading a variation
  // and Stockfish's own move must all leave the position still.
  const { ready, grade, before, score } = report
  useEffect(() => {
    if (!line || !awaitingReply || sheet || !actual || !ready || !grade || !before || !score?.bestMove)
      return
    const bestMove = score.bestMove
    const id = setTimeout(() => {
      queue('reply')
      setLine({
        moves: [...line.moves, bestMove],
        at: line.at + 1,
        original: line.original,
        verdict: { move: actual, before, score, grade },
      })
    }, afterContact(450))
    return () => clearTimeout(id)
  }, [line, awaitingReply, sheet, actual, ready, grade, before, score, motion])
  useEffect(() => {
    if (!replying) return
    const reply = setTimeout(() => {
      const response = solution[played.length]
      queue('reply')
      patchRound({ played: [...played, response] })
    }, afterContact(330))
    return () => clearTimeout(reply)
  }, [replying, played, startFen, solution, motion])
  useEffect(() => {
    if (!bounce) return
    const id = setTimeout(() => setBounce(false), afterContact(360))
    return () => clearTimeout(id)
  }, [bounce, motion])
  useEffect(() => {
    if (reveal === undefined || sheet) return
    const id = setTimeout(
      () => {
        queue('demo')
        setReveal(reveal + 1 === solution.length ? undefined : reveal + 1)
      },
      reveal === 0 ? 250 : 800,
    )
    return () => clearTimeout(id)
  }, [reveal, sheet, solution])
  useEffect(() => {
    if (!settings.auto || line || sheet || round.review || !done || done === 'revealed') return
    // Read the most recent session, including any bookmark made during the delay.
    const id = setTimeout(() => {
      clear()
      setState((current) => newPuzzle(current, deck))
    }, 2100)
    return () => clearTimeout(id)
  }, [settings.auto, sheet, done, line, round.review, round.number])

  function clear() {
    resetFeedback()
    pending.current = undefined
    cancelSounds()
    setMistake(undefined)
    setBounce(false)
    setReveal(undefined)
    setFlipped(false)
    setLine(undefined)
    open(null)
  }
  function advance(filters = state.filters) {
    clear()
    const current = active(state)
    setState(newPuzzle(current, deck, filters))
  }
  function active(s: Session): Session {
    const { suspended, ...rest } = s
    return suspended ? { ...rest, round: suspended } : rest
  }
  function resume() {
    clear()
    setState((s) => (s.suspended ? active(s) : newPuzzle(s, deck)))
  }
  function review({ id, number }: Entry) {
    clear()
    // Replaying a review can keep both the puzzle number and its ID.
    setReviewAttempt((attempt) => attempt + 1)
    setState((s) => ({ ...s, suspended: s.suspended ?? s.round, round: newRound(id, number, true) }))
  }
  function change(next: Settings) {
    if (next.audio && !settings.audio) {
      prepareSound()
      sound('move0', 0, 0.8)
    }
    if (next.haptics && !settings.haptics) pulse('capture')
    setSettings(next)
  }
  function save(entry: Entry) {
    setState((s) => ({ ...s, saved: bookmark(s, entry).saved }))
  }
  function move(m: Move) {
    if (line) {
      if (awaitingReply || gameOver) return
      queue('move')
      setLine({
        moves: [...moves.slice(0, cursor), m.lan],
        at: cursor + 1,
        original: line.original,
        pendingReply: settings.autoReply,
      })
      return
    }
    if (done || busy) return
    if (!correct(m, solution[played.length])) {
      queue('miss')
      setMistake(m)
      setBounce(true)
      patchRound({ missed: true })
      return
    }
    setMistake(undefined)
    const complete = m.san.endsWith('#') || played.length === solution.length - 1
    queue(complete ? 'solved' : 'move')
    const next = { ...state, round: { ...round, played: [...played, m.lan], hint: 0 } }
    setState(complete ? finish(next, round.missed ? 'assisted' : 'solved') : next)
  }
  function showHint() {
    if (busy || done) return
    if (settings.audio) sound('hint')
    setMistake(undefined)
    if (hint < 2) patchRound({ hint: hint + 1, missed: true })
    else {
      setReveal(played.length)
      setState(finish({ ...state, round: { ...round, played: solution, hint: 0 } }, 'revealed'))
    }
  }
  function analyze() {
    resetFeedback()
    setReveal(undefined)
    if (!done) patchRound({ missed: true })
    const variations = done ? played : mistake ? [...played, mistake.lan] : played
    setLine({
      moves: variations,
      at: reveal ?? (done ? 0 : variations.length),
      pendingReply: settings.autoReply && !done && !!mistake,
    })
  }
  function exit() {
    setFlipped(false)
    setLine(undefined)
  }
  function step(at: number) {
    if (!line || at < 0 || at > moves.length || at === cursor) return
    queue('step')
    setLine({ moves, at, original: line.original })
  }
  function compare(best: string, from: number) {
    if (!line || from < 0) return
    queue('step')
    setLine({
      moves: [...moves.slice(0, from), best],
      at: from + 1,
      original: { ...line, pendingReply: false },
    })
  }
  useEffect(() => {
    if (!line || sheet) return
    const key = (e: KeyboardEvent) => {
      if (
        e.defaultPrevented ||
        e.altKey ||
        e.ctrlKey ||
        e.metaKey ||
        document.querySelector('dialog[open]')
      )
        return
      if (e.key === 'ArrowLeft') step(cursor - 1)
      if (e.key === 'ArrowRight') step(cursor + 1)
      if (e.key === 'Escape') exit()
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [line, sheet, settings.audio])

  const orientation = flipped ? (side === 'w' ? 'b' : 'w') : side
  // A move gets one badge. Mate is conclusive on contact. Other grades
  // wait for the finished search, even if the automatic reply comes first.
  const assessed = attempt
    ? attempt.san.endsWith('#')
      ? 'Best'
      : (report.grade ?? rememberedGrade(attempt))
    : undefined
  const exceptional = assessed === 'Great' || assessed === 'Brilliant'
  const result: Mark | undefined =
    !attempt || (!assessed && !report.error)
      ? undefined
      : mistake
        ? assessed && !exceptional && assessed !== 'Best'
          ? assessed
          : 'Retry'
        : exceptional
          ? assessed
          : 'Best'
  // A slow evaluation can finish a frame before a reply or a takeback.
  // In that case leave the grade in the caption and skip the brief flash.
  const [late, setLate] = useState<Move>()
  useEffect(() => {
    if (!busy || result || !attempt) return
    const id = setTimeout(() => setLate(attempt), afterContact(145))
    return () => clearTimeout(id)
  }, [busy, result, attempt, motion])
  const badge = line
    ? line.verdict
      ? undefined
      : assessed
    : done || (busy && late !== attempt)
      ? result
      : undefined
  const controls = { close: () => open(null) }
  return (
    <div ref={app} className="app" data-motion={motion} data-theme={settings.theme}>
      <Header
        audio={settings.audio}
        status={offline.status}
        open={open}
        menu={sheet === 'more'}
        review={!!round.review}
        home={() => (round.review ? resume() : open('filters'))}
        toggle={() => change({ ...settings, audio: !settings.audio })}
      />
      <main className={line ? 'analyzing' : ''}>
        <div className="game">
          <Board
            key={round.id + '-' + round.number + '-' + round.review + '-' + reviewAttempt}
            game={shown}
            last={last}
            orientation={orientation}
            settings={{ ...settings, motion }}
            streak={round.review ? 0 : state.streak}
            rewardSlot={rewardSlot}
            pending={pending}
            opening={!actual && !mistake}
            onImpact={onImpact}
            hint={tip && origin(tip.lan)}
            badge={badge}
            arrow={
              line
                ? settings.lines && !awaitingReply
                  ? report.score?.pv[0]
                  : undefined
                : hint === 2
                  ? tip?.lan
                  : undefined
            }
            disabled={line ? gameOver || awaitingReply : !!done || busy}
            onMove={move}
          />
          {line ? (
            <Analysis
              game={chess}
              move={actual}
              start={startFen}
              setup={setup}
              number={round.number}
              report={report}
              line={line}
              autoReply={settings.autoReply}
              awaitingReply={awaitingReply}
              toggleReply={() => {
                if (line.pendingReply) setLine({ ...line, pendingReply: false })
                change({ ...settings, autoReply: !settings.autoReply })
              }}
              exit={exit}
              step={step}
              flip={() => setFlipped((f) => !f)}
              reset={() => setLine({ moves: [], at: 0 })}
              solve={() => setLine({ moves: solution, at: 1 })}
              compare={compare}
              grades={() => open('grades')}
              follow={(pv) => {
                queue('step')
                setLine({
                  moves: [...moves.slice(0, cursor), ...pv],
                  at: cursor + 1,
                  original: line.original ?? { ...line, pendingReply: false },
                })
              }}
              restore={() => setLine(line.original)}
              showArrow={settings.lines}
              toggleArrow={() => change({ ...settings, lines: !settings.lines })}
            />
          ) : (
            <Play
              rewardSlot={rewardSlot}
              inFlight={inFlight}
              puzzle={puzzle}
              state={state}
              timer={settings.timer && !round.review}
              showRating={settings.showRating}
              paused={!!sheet}
              last={last}
              history={history}
              mark={result}
              playerMove={attempt}
              busy={busy}
              mistake={mistake}
              hintMove={tip}
              reveal={reveal}
              save={() => save(round)}
              hint={showHint}
              analyze={analyze}
              next={() => advance()}
              restart={() => review(round)}
              resume={resume}
            />
          )}
        </div>
      </main>
      {sheet === 'settings' && (
        <Preferences
          {...controls}
          settings={settings}
          change={change}
          about={() => open('about')}
          grades={() => open('grades')}
          offline={() => open('offline')}
          transfer={() => open('transfer')}
        />
      )}
      {sheet === 'transfer' && <Transfer {...controls} state={state} deck={byId} />}
      {sheet === 'filters' && <Picker {...controls} deck={deck} filters={state.filters} apply={advance} />}
      {sheet === 'offline' && <Offline {...controls} {...offline} />}
      {sheet === 'about' && <About {...controls} />}
      {sheet === 'grades' && (
        <Grades {...controls} current={line ? (line.verdict?.grade ?? report.grade) : undefined} />
      )}
      {(sheet === 'stats' || sheet === 'saved') && (
        <Library
          {...controls}
          showRating={settings.showRating}
          stats={sheet === 'stats'}
          state={state}
          byId={byId}
          review={review}
          save={save}
        />
      )}
      {storageFailed && (
        <div role="alert" className="warn">
          Storage unavailable. Progress will last for this session only.
        </div>
      )}
    </div>
  )
}
