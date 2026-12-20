import { useSyncExternalStore } from 'react'
import { Chess, type Color, type Move, type Square } from 'chess.js'

// Keep the system preference live, including a change while a move is playing.
const reduced = window.matchMedia('(prefers-reduced-motion: reduce)')
function subscribe(listener: () => void) {
  reduced.addEventListener('change', listener)
  return () => reduced.removeEventListener('change', listener)
}
export function useMotion(enabled: boolean) {
  const reduce = useSyncExternalStore(subscribe, () => reduced.matches)
  return enabled && !reduce
}

export type Release = { x: number; y: number; scale: number }
export type Position = { fen: string; last: Move; orientation: Color }
export type Cue = 'move' | 'demo' | 'reply' | 'step' | 'miss' | 'solved'

const settle = 'cubic-bezier(.18,.76,.25,1)'
const glide = 'cubic-bezier(.25,.1,.34,1)'
const pose = (x: number, y: number, s = 1) => 'translate3d(' + x + '%,' + y + '%,0) scale(' + s + ')'

export function snapBack(piece: HTMLImageElement, offset: Release) {
  const { x, y, scale } = offset
  piece.animate(
    [
      { transform: pose(x, y, scale), zIndex: 8 },
      { transform: pose(0, 0), zIndex: 8 },
    ],
    { duration: Math.min(205, 110 + Math.hypot(x, y) * 0.17), easing: settle, id: 'return' },
  )
}

// A position owns all the animation work it starts. A second tap, a seek or a
// board flip can retire the entire group without waiting for any timers.
export function animatePosition(
  board: HTMLElement,
  squares: Square[],
  now: Position,
  prior: Position | undefined,
  release: Release | undefined,
  opening: boolean,
  cue?: Cue,
) {
  const layer = board.querySelector<HTMLElement>('.motion-layer')!
  const animations: Animation[] = []
  const cell = (sq: Square) => board.children[squares.indexOf(sq)] as HTMLElement
  const image = (sq: Square) => cell(sq).querySelector<HTMLImageElement>('img')
  function run(
    el: Element,
    id: string,
    frames: Keyframe[],
    duration: number,
    delay = 0,
    easing = 'linear',
  ) {
    const a = el.animate(frames, { duration, delay, easing, fill: 'backwards', id })
    animations.push(a)
    return a
  }
  function stop() {
    animations.forEach((a) => a.cancel())
    layer.replaceChildren()
  }
  function place(el: HTMLElement, sq: Square) {
    const i = squares.indexOf(sq)
    el.style.left = (i % 8) * 12.5 + '%'
    el.style.top = Math.floor(i / 8) * 12.5 + '%'
    layer.append(el)
    return el
  }
  function copy(sq: Square, code: string) {
    const el = new Image()
    el.alt = ''
    el.decoding = 'sync'
    el.src = '/pieces/' + code + '.svg'
    return place(el, sq)
  }
  function fade(el: HTMLElement, delay: number, duration: number, id: string, shrink = 1) {
    el.style.opacity = '0'
    const a = run(
      el,
      id,
      [
        { opacity: 1, transform: 'scale(1)' },
        { opacity: 0, transform: 'scale(' + shrink + ')' },
      ],
      duration,
      delay,
      'ease-out',
    )
    a.onfinish = () => el.remove()
  }
  const reverse = prior?.last.before === now.fen
  const adjacent = prior ? reverse || prior.fen === now.last.before : opening
  const flipped = prior && prior.orientation !== now.orientation
  if (!adjacent || flipped) {
    // A jump between variations is a change of position, not a legal move.
    // Dissolve only the changed pieces and keep every rank and file still.
    if (prior) {
      const previous = new Chess(prior.fen)
      for (const [index, sq] of squares.entries()) {
        const from = previous.get(flipped ? squares[63 - index] : sq)
        const next = image(sq)
        const code = from && from.color + from.type
        if (code ? next?.getAttribute('src') === '/pieces/' + code + '.svg' : !next) continue
        if (code) fade(copy(sq, code), 0, 105, 'depart', 0.95)
        if (next)
          run(
            next,
            'arrive',
            [
              { opacity: 0, transform: 'scale(.96)' },
              { opacity: 1, transform: 'scale(1)' },
            ],
            135,
            20,
            'ease-out',
          )
      }
    }
    return { impact: prior ? 62 : 0, stop }
  }

  const move = reverse ? prior.last : now.last
  const start = reverse ? move.to : move.from
  const end = reverse ? move.from : move.to
  const delta = (a: Square, b: Square) => {
    const i = squares.indexOf(a),
      j = squares.indexOf(b)
    return { x: 100 * ((i % 8) - (j % 8)), y: 100 * (Math.floor(i / 8) - Math.floor(j / 8)) }
  }
  const { x, y } = delta(start, end)
  const distance = Math.hypot(x, y) / 100
  const setup = !prior
  const castle = move.isKingsideCastle() || move.isQueensideCastle()
  const edge = squares.indexOf(end) < 8 ? 1 : -1
  const lead = setup ? 80 : 0
  const length = release
    ? 75
    : Math.round(Math.min(230, 118 + distance * 16) * (setup ? 1.38 : reverse || cue === 'step' ? 0.82 : 1))
  const impact = lead + length
  // Let the receiving square light up with the piece, keeping the source
  // square visible during travel. Skip a recapture on an already lit square.
  if (!reverse && prior?.last.to !== end && prior?.last.from !== end) {
    const target = cell(end)
    const base = target.classList.contains('dark') ? 'var(--dark)' : 'var(--light)'
    run(target, 'destination', [{ backgroundColor: base }, {}], 100, Math.max(0, impact - 86), 'ease-out')
  }
  function glidePiece(el: HTMLElement, dx: number, dy: number, drop?: Release, rook = false) {
    const delay = rook && !release ? 23 : 0
    const zIndex = rook ? 6 : 7
    const leap = castle && !rook
    const knight = move.piece === 'n'
    const rise = leap ? edge * 40 : knight ? -19 : -3
    const t = length - delay
    const dx0 = drop?.x ?? dx,
      dy0 = drop?.y ?? dy
    const frames: Keyframe[] = [{ transform: pose(dx0, dy0, drop?.scale ?? 1), zIndex, offset: 0 }]
    if (!drop) {
      // A small lift keeps a knight legible as it crosses other pieces.
      frames.push({
        transform: pose(dx * 0.5, dy * 0.5 + rise, knight || leap ? 1.075 : 1.025),
        zIndex,
        offset: 0.5,
      })
    }
    frames.push({ transform: pose(0, 0, 1), zIndex, offset: 1 })
    run(el, 'travel', frames, t, lead + delay, drop ? settle : glide)
  }
  const mover = image(end)!
  if (setup) {
    // Bring the next position in as one, without scaling the board or its labels.
    for (const piece of board.querySelectorAll('[data-square] img')) {
      if (piece !== mover) run(piece, 'deal', [{ opacity: 0.45 }, { opacity: 1 }], 130, 0, 'ease-out')
    }
  }
  if (move.promotion) {
    // The pawn travels before the promoted piece is revealed. Reverse this
    // order when stepping back through an analysis line.
    const code = move.color + (reverse ? move.promotion : 'p')
    const oldPiece = copy(end, code)
    oldPiece.style.opacity = '0'
    glidePiece(oldPiece, x, y, release)
    run(oldPiece, 'promote-out', [{ opacity: 1 }, { opacity: 0 }], 84, impact - 18).onfinish = () =>
      oldPiece.remove()
    run(
      mover,
      'promote-in',
      [
        { opacity: 0, transform: 'scale(.72)' },
        { opacity: 1, transform: 'scale(1)' },
      ],
      142,
      impact - 20,
      settle,
    )
  } else {
    glidePiece(mover, x, y, release)
    const land: Keyframe[] = [
      { transform: pose(0, 0) },
      { transform: pose(0, 0.65, 0.98), offset: 0.33 },
      { transform: pose(0, 0) },
    ]
    if (cue === 'miss') {
      land.splice(
        1,
        1,
        { transform: pose(-5, 0), offset: 0.26 },
        { transform: pose(4, 0), offset: 0.54 },
        { transform: pose(-1.7, 0), offset: 0.78 },
      )
    }
    // No backwards fill: the travel animation still owns transform until contact.
    const a = mover.animate(land, {
      duration: cue === 'miss' ? 153 : 88,
      delay: impact,
      easing: 'ease-out',
      id: 'land',
    })
    animations.push(a)
  }
  if (castle) {
    const rank = move.to[1]
    const src = ((move.isKingsideCastle() ? 'h' : 'a') + rank) as Square
    const dest = ((move.isKingsideCastle() ? 'f' : 'd') + rank) as Square
    const rook = reverse ? src : dest
    const d = delta(reverse ? dest : src, rook)
    glidePiece(image(rook)!, d.x, d.y, undefined, true)
  }
  if (move.captured) {
    const taken = move.isEnPassant() ? ((move.to[0] + move.from[1]) as Square) : move.to
    if (reverse) {
      const restored = image(taken)
      if (restored)
        run(
          restored,
          'restore',
          [
            { opacity: 0, transform: 'scale(.84)' },
            { opacity: 1, transform: 'scale(1)' },
          ],
          110,
          20,
          settle,
        )
    } else {
      const victim = copy(taken, (move.color === 'w' ? 'b' : 'w') + move.captured)
      victim.className = 'captured'
      fade(victim, lead + length * (release ? 0.1 : 0.56), Math.min(length * 0.62, 98), 'capture', 0.8)
    }
  }
  if (!reverse) {
    const check = board.querySelector('.check')
    if (check) {
      const pulse = place(document.createElement('div'), check.getAttribute('data-square') as Square)
      pulse.className = 'check-wave'
      run(
        pulse,
        'check',
        [
          { opacity: 0, transform: 'scale(.68)' },
          { opacity: 0.86, offset: 0.32 },
          { opacity: 0, transform: 'scale(1.28)' },
        ],
        345,
        impact - 12,
      ).onfinish = () => pulse.remove()
    }
  }
  if (cue === 'solved') {
    // A quick glint at contact ties the title animation to the move.
    // Keep the upper-right corner clear for the grade.
    const burst = place(document.createElement('div'), end)
    burst.className = 'finish'
    for (const angle of [0, 86, 128, 169, 216, 264, 306]) {
      const dot = document.createElement('i')
      burst.append(dot)
      const ray = (radius: number, scale: number) =>
        'rotate(' + angle + 'deg) translateY(-' + radius + 'cqw) scale(' + scale + ')'
      run(
        dot,
        'fleck',
        [
          { transform: ray(4.1, 0.45), opacity: 0 },
          { transform: ray(5.6, 1), opacity: 1, offset: 0.34 },
          { transform: ray(7.6, 0.28), opacity: 0 },
        ],
        335,
        impact + (angle % 45),
        'ease-out',
      ).onfinish = () => {
        dot.remove()
        if (!burst.childElementCount) burst.remove()
      }
    }
  }
  return { impact, stop }
}

// Let feedback follow the piece. Never delay a hit target or a game-state update.
export function feedback(app: HTMLElement, cue: Cue, impact: number, totals: { streak: number }) {
  const group: Animation[] = []
  function change(selector: string, offset = 0) {
    const el = app.querySelector(selector)
    if (!el) return
    // The text is replaced in the low-opacity interval around contact.
    const duration = offset + Math.min(240, impact * 2)
    const start = Math.max(0, impact - 110)
    group.push(
      el.animate(
        [
          { opacity: 1, transform: 'translateY(0)' },
          {
            opacity: 0,
            transform: cue === 'solved' ? 'translateY(-3px)' : 'translateY(-2px)',
            offset: 0.24,
          },
          {
            opacity: 0,
            transform: cue === 'solved' ? 'translateY(5px)' : 'translateY(3px)',
            offset: 0.39,
            easing: settle,
          },
          { opacity: 1, transform: 'translateY(0)' },
        ],
        { duration, delay: start, id: 'feedback' },
      ),
    )
  }
  change(cue === 'reply' ? '.headline h2' : '.message')
  if (cue === 'solved') {
    change('.turn-icon')
    const changed = app.querySelector('.streak strong')?.textContent !== String(totals.streak)
    if (changed) change('.streak strong', 35)
    const fire = app.querySelector('.streak-icon')
    if (fire && totals.streak > 0 && changed) {
      group.push(
        fire.animate(
          [
            { transform: 'scale(1)' },
            { transform: 'scale(1.53) rotate(-9deg)', offset: 0.32 },
            { transform: 'scale(1.2) rotate(7deg)', offset: 0.58 },
            { transform: 'scale(1)' },
          ],
          { delay: impact + 65, duration: 540, id: 'heat', easing: 'ease-out' },
        ),
      )
    }
    const next = app.querySelector('.actions .primary')
    if (next)
      group.push(
        next.animate(
          [
            { transform: 'scale(.985)' },
            { transform: 'scale(1.012)', offset: 0.44 },
            { transform: 'scale(1)' },
          ],
          { delay: impact - 20, duration: 280, easing: 'ease-out', id: 'advance' },
        ),
      )
  }
  return group
}
