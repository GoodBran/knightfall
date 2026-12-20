import {
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
  type RefObject,
} from 'react'
import { Chess, SQUARES, type Square, type Move, type Color } from 'chess.js'
import { colorName, origin, target, pieces } from './game'
import { Modal } from './Modal'
import { MoveMark, type Mark } from './MoveMark'
import type { Settings } from './storage'
import { animatePosition, snapBack, type Position, type Release, type Cue } from './motion'
import { clack, cancelSounds, sound } from './audio'
import { celebrate } from './celebration'
import { rewardFor } from './rewards'
import { feedbackMode, cancelHaptics, landingPulse, pulse } from './haptics'

type Drag = {
  id: number
  start: Square
  x: number
  y: number
  rect: DOMRect
  piece?: HTMLImageElement
  moving: boolean
  original?: Square
  hover?: HTMLElement
  offset?: Release
}
type Props = {
  game: Chess
  last: Move
  orientation: Color
  disabled: boolean
  settings: Settings
  hint?: string
  arrow?: string
  badge?: Mark
  opening: boolean
  streak: number
  rewardSlot: RefObject<HTMLDivElement | null>
  pending: RefObject<Cue | undefined>
  onImpact: (cue: Cue, delay: number) => void
  onMove: (m: Move) => void
}
const reverse = [...SQUARES].reverse()
const label = (square: Square, game: Chess) => {
  const piece = game.get(square)
  return square + (piece ? ', ' + colorName(piece.color) + ' ' + pieces[piece.type] : ', empty')
}

export function Board({
  game,
  last,
  orientation,
  disabled,
  settings,
  hint,
  arrow,
  badge,
  onMove,
  opening,
  pending,
  streak,
  rewardSlot,
  onImpact,
}: Props) {
  const root = useRef<HTMLDivElement>(null)
  const pointer = useRef<Drag | null>(null)
  const [selected, setSelected] = useState<Square>()
  const [focus, setFocus] = useState<Square>('e4')
  const [promotions, setPromotions] = useState<Move[]>([])
  const release = useRef<Release>(undefined)
  const previous = useRef<Position>(undefined)
  const landing = useRef(0)
  const tactileSquares = settings.haptics && feedbackMode() === 'switch'
  const Cell = tactileSquares ? 'label' : 'button'
  const nativeTap = useRef<Square>(undefined)
  const squares = orientation === 'w' ? SQUARES : reverse
  const moves = useMemo(
    () => (selected ? game.moves({ square: selected, verbose: true }) : []),
    [game, selected],
  )
  const checked = game.inCheck()
  const fen = game.fen()

  function resetPointer() {
    const drag = pointer.current
    if (!drag) return
    drag.piece?.removeAttribute('style')
    drag.piece?.classList.remove('dragging')
    drag.hover?.classList.remove('over')
    pointer.current = null
  }
  useLayoutEffect(() => {
    setSelected(undefined)
    setPromotions([])
    resetPointer()
  }, [fen, orientation, disabled])

  useLayoutEffect(() => {
    const prior = previous.current
    const now = { fen, last, orientation }
    previous.current = now
    const drop = release.current
    release.current = undefined
    if (prior?.fen === fen && prior.orientation === orientation) {
      landing.current = 0
      if (!settings.motion) root.current!.getAnimations({ subtree: true }).forEach((a) => a.cancel())
      return
    }
    const board = root.current!
    const cue = pending.current
    pending.current = undefined
    const scene = settings.motion
      ? animatePosition(board, squares, now, prior, drop, opening, cue)
      : undefined
    const impact = scene?.impact ?? 0
    landing.current = performance.now() + impact
    board.style.setProperty('--contact', impact + 'ms')
    const reward = cue === 'solved' ? rewardFor(streak) : undefined
    const finish =
      reward && settings.motion && rewardSlot.current
        ? celebrate(rewardSlot.current, reward, impact)
        : undefined
    // The opponent's opening move has no player input cue. Only the new
    // board plays it, never a flip, a takeback or a restored mid-line position.
    const setup = !prior && opening
    const audible = settings.audio && (setup || !!cue)
    if (audible) {
      if (cue === 'step') sound('move1', impact / 1000, 0.48)
      else {
        const level = setup || cue === 'reply' || cue === 'demo' ? 0.86 : 1
        clack(last, impact / 1000, level, cue === 'miss' ? 'miss' : reward?.sound)
      }
    }
    if (cue) {
      if (settings.haptics) landingPulse(last, cue, impact, reward?.milestone)
      onImpact(cue, impact)
    }
    return () => {
      finish?.()
      scene?.stop()
      if (audible) cancelSounds()
      if (cue && settings.haptics) cancelHaptics()
    }
  }, [fen, orientation, settings.motion])

  const engineArrow = !!arrow && !hint && !selected
  useLayoutEffect(() => {
    if (!engineArrow || !settings.motion) return
    const el = root.current!.querySelector('.arrow')
    const delay = Math.max(0, landing.current - performance.now() - 18)
    const fade = el?.animate([{ opacity: 0 }, { opacity: 0.85 }], {
      duration: 145,
      delay,
      fill: 'backwards',
      id: 'engine-arrow',
    })
    return () => fade?.cancel()
  }, [engineArrow, fen, orientation, settings.motion])

  // Grades can arrive asynchronously. Wait only for the remaining travel.
  const hasBadge = !!badge
  useLayoutEffect(() => {
    if (!settings.motion || !hasBadge) return
    const delay = Math.max(0, landing.current - performance.now() - 15)
    const mark = root.current!.querySelector('.badge')!
    const stamp = mark.animate(
      [
        { transform: 'translateY(12%) scale(.45)', opacity: 0 },
        { transform: 'translateY(-2%) scale(1.1)', opacity: 1, offset: 0.54 },
        { transform: 'scale(1)', opacity: 1 },
      ],
      { duration: 225, delay, fill: 'backwards', easing: 'ease-out', id: 'stamp' },
    )
    const tint = root
      .current!.querySelector('.grade-tint')!
      .animate([{ opacity: 0 }, { opacity: 1 }], { duration: 110, delay, fill: 'backwards', id: 'tint' })
    return () => {
      stamp.cancel()
      tint.cancel()
    }
  }, [fen, hasBadge, settings.motion, orientation])

  function choose(sq: Square, source?: Square, drag?: Drag) {
    if (disabled) return
    if (source && source !== sq) {
      const options = game.moves({ square: source, verbose: true }).filter((m) => m.to === sq)
      if (options.length) {
        setSelected(undefined)
        if (options.length > 1) return setPromotions(options)
        if (drag?.offset) {
          const a = squares.indexOf(drag.start),
            b = squares.indexOf(sq)
          release.current = {
            x: drag.offset.x + 100 * ((a % 8) - (b % 8)),
            y: drag.offset.y + 100 * (Math.floor(a / 8) - Math.floor(b / 8)),
            scale: drag.offset.scale,
          }
        }
        onMove(options[0])
        return
      }
    }
    if (settings.motion && drag?.offset && drag.piece) snapBack(drag.piece, drag.offset)
    setSelected(sq !== source && game.get(sq)?.color === game.turn() ? sq : undefined)
  }
  function down(e: PointerEvent<HTMLElement>, sq: Square) {
    nativeTap.current = undefined
    if (disabled || !e.isPrimary || e.button !== 0 || pointer.current) return
    e.currentTarget.setPointerCapture(e.pointerId)
    const movable = game.get(sq)?.color === game.turn()
    pointer.current = {
      id: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      start: sq,
      original: selected,
      rect: root.current!.getBoundingClientRect(),
      moving: false,
      piece: movable ? e.currentTarget.querySelector('img')! : undefined,
    }
    if (movable) setSelected(sq)
  }
  function squareUnder(e: PointerEvent, rect: DOMRect) {
    const x = Math.floor((8 * (e.clientX - rect.left)) / rect.width)
    const y = Math.floor((8 * (e.clientY - rect.top)) / rect.height)
    return x < 0 || y < 0 || x > 7 || y > 7 ? undefined : squares[y * 8 + x]
  }
  function move(e: PointerEvent) {
    const d = pointer.current
    if (!d?.piece || d.id !== e.pointerId) return
    const dx = e.clientX - d.x,
      dy = e.clientY - d.y
    if (!d.moving && Math.hypot(dx, dy) < 5) return
    if (!d.moving) {
      d.moving = true
      d.piece.getAnimations().forEach((a) => a.cancel())
      d.piece.classList.add('dragging')
    }
    const point = squareUnder(e, d.rect)
    const next = point ? (root.current!.children[squares.indexOf(point)] as HTMLElement) : undefined
    if (d.hover !== next) {
      d.hover?.classList.remove('over')
      d.hover = next
      d.hover?.classList.add('over')
    }
    const unit = d.rect.width / 8
    const touch = e.pointerType === 'touch'
    const index = squares.indexOf(d.start)
    // Ease into the finger offset. Keep the piece visible at the edges,
    // while always taking the drop square from the actual pointer.
    const lift = Math.min(1, Math.hypot(dx, dy) / (unit * 0.48))
    const clamp = (v: number, start: number) => Math.max(-start, Math.min(7 - start, v))
    const x = 100 * (touch ? clamp(dx / unit, index % 8) : dx / unit)
    const y = 100 * (touch ? clamp(dy / unit - 0.56 * lift, Math.floor(index / 8)) : dy / unit)
    const scale = 1 + (touch ? 0.29 : 0.1) * lift
    d.offset = { x, y, scale }
    d.piece.style.transform = 'translate3d(' + x + '%,' + y + '%,0) scale(' + scale + ')'
  }
  function up(e: PointerEvent) {
    const d = pointer.current
    if (!d || d.id !== e.pointerId) return
    const dest = squareUnder(e, d.rect)
    resetPointer()
    if (!dest) {
      if (settings.motion && d.piece && d.offset) snapBack(d.piece, d.offset)
      return setSelected(undefined)
    }
    if (d.moving) choose(dest, d.start, d)
    else {
      if (settings.haptics && e.pointerType === 'touch') {
        const selecting = d.piece && d.start !== d.original
        if (selecting) pulse('tap')
        if (tactileSquares && (selecting || moves.some((m) => m.to === d.start)))
          nativeTap.current = d.start
      }
      choose(d.start, d.original)
    }
  }
  function navigate(e: KeyboardEvent, i: number) {
    if (e.key === 'Escape') return setSelected(undefined)
    if (tactileSquares && (e.key === ' ' || e.key === 'Enter')) {
      e.preventDefault()
      choose(squares[i], selected)
      return
    }
    const offsets: Record<string, number> = { ArrowUp: -8, ArrowDown: 8, ArrowLeft: -1, ArrowRight: 1 }
    const step = offsets[e.key]
    if (!step) return
    e.preventDefault()
    if ((step === 1 && i % 8 === 7) || (step === -1 && i % 8 === 0) || !squares[i + step]) return
    const next = i + step
    setFocus(squares[next])
    ;(root.current!.children[next] as HTMLElement).focus()
  }
  const from = arrow ? squares.indexOf(origin(arrow)) : -1
  const to = arrow ? squares.indexOf(target(arrow)) : -1
  const x = (i: number) => (i % 8) * 100 + 50
  const y = (i: number) => Math.floor(i / 8) * 100 + 50
  return (
    <>
      <div
        ref={root}
        className="board"
        data-theme={settings.theme}
        role="group"
        aria-label={
          'Chessboard, ' + colorName(orientation) + ' at bottom. Use arrow keys, Enter to select and move.'
        }
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={resetPointer}
        onLostPointerCapture={resetPointer}
        onContextMenu={(e) => e.preventDefault()}
      >
        {squares.map((sq, i) => {
          const p = game.get(sq)
          const hasMove = settings.dots && moves.some((m) => m.to === sq)
          const cls = [
            (i + Math.floor(i / 8)) % 2 === 0 ? 'light' : 'dark',
            (last.from === sq || last.to === sq) && 'last',
            selected === sq && 'selected',
            hasMove && (p ? 'capture' : 'destination'),
            hint === sq && 'hint',
            checked && p?.type === 'k' && p.color === game.turn() && 'check',
            p?.color === game.turn() && !disabled && 'movable',
          ]
            .filter(Boolean)
            .join(' ')
          return (
            <Cell
              key={sq}
              role={tactileSquares ? 'button' : undefined}
              tabIndex={focus === sq ? 0 : -1}
              data-square={sq}
              data-grade={last.to === sq ? badge : undefined}
              aria-pressed={selected === sq}
              aria-label={label(sq, game) + (badge && last.to === sq ? ', ' + badge : '')}
              aria-disabled={disabled}
              className={cls}
              onFocus={() => setFocus(sq)}
              onPointerDown={(e) => down(e, sq)}
              onKeyDown={(e) => navigate(e, i)}
              onClick={(e) => {
                // A switch label forwards an extra activation to its input.
                // The board already handled the move on pointer release.
                if (e.target instanceof HTMLInputElement) return
                if (tactileSquares && nativeTap.current !== sq) e.preventDefault()
                nativeTap.current = undefined
                if (!e.detail) choose(sq, selected)
              }}
            >
              {tactileSquares && (
                <input
                  type="checkbox"
                  {...{ switch: '' }}
                  className="square-selection"
                  checked={selected === sq}
                  readOnly
                  tabIndex={-1}
                  aria-hidden
                />
              )}
              {badge && last.to === sq && <span className="grade-tint" aria-hidden />}
              {settings.coords && i % 8 === 0 && (
                <small aria-hidden className="rank">
                  {sq[1]}
                </small>
              )}
              {settings.coords && i >= 56 && (
                <small aria-hidden className="file">
                  {sq[0]}
                </small>
              )}
              {p && (
                <img
                  key={p.color + p.type}
                  decoding="sync"
                  src={'/pieces/' + p.color + p.type + '.svg'}
                  alt=""
                  draggable={false}
                />
              )}
              {badge && last.to === sq && (
                <MoveMark
                  key={last.lan}
                  mark={badge}
                  className={'badge' + (i < 8 ? ' top' : '') + (i % 8 === 7 ? ' right' : '')}
                />
              )}
            </Cell>
          )
        })}
        <div className="motion-layer" aria-hidden />
        {arrow && !selected && from >= 0 && to >= 0 && (
          <svg
            key={hint ? arrow : 'engine'}
            className={hint ? 'arrow hint-arrow' : 'arrow'}
            viewBox="0 0 800 800"
            aria-hidden
          >
            <defs>
              <marker id="point" markerWidth="4" markerHeight="4" refX="2.8" refY="2" orient="auto">
                <path d="M0 0 4 2 0 4 1 2Z" fill="currentColor" />
              </marker>
            </defs>
            <line
              style={{ transformOrigin: x(from) / 8 + '% ' + y(from) / 8 + '%' }}
              x1={x(from)}
              y1={y(from)}
              x2={x(to)}
              y2={y(to)}
              stroke="currentColor"
              strokeWidth="15"
              strokeLinecap="round"
              markerEnd="url(#point)"
            />
          </svg>
        )}
      </div>
      {settings.coords && (
        <div className="files" aria-hidden>
          {squares.slice(-8).map((sq) => (
            <span key={sq}>{sq[0]}</span>
          ))}
        </div>
      )}
      {promotions.length > 0 && (
        <Modal title="Promote pawn" close={() => setPromotions([])}>
          <div className="promotions">
            {promotions.map((m) => (
              <button
                key={m.lan}
                onClick={() => {
                  setPromotions([])
                  onMove(m)
                }}
              >
                <img src={'/pieces/' + m.color + m.promotion + '.svg'} alt={pieces[m.promotion!]} />
              </button>
            ))}
          </div>
        </Modal>
      )}
    </>
  )
}
