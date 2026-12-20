import { colors, type Reward } from './rewards'

type Context = CanvasRenderingContext2D
const turn = Math.PI * 2
const clamp = (x: number) => Math.max(0, Math.min(1, x))
const out = (x: number) => 1 - (1 - clamp(x)) ** 3
const sparkle = new Path2D('M0-1Q.12-.13.82 0Q.12.13 0 1Q-.12.13-.82 0Q-.12-.13 0-1')
const spectrum = ['#fa4889', '#ff9935', '#23d393', '#0bbef0', '#8660ff', '#da54ed']

// The paths share a 48-unit ring. Each milestone gets a distinct silhouette,
// including when the phone is muted or the player cannot distinguish hues.
const symbols = {
  ember: new Path2D(
    'M-3-14C0-7-7-5-6 0Q-9-1-9-5C-16 4-9 14 0 14C9 14 15 5 9-5Q9-1 6 0Q7-10-3-14ZM1 2C2 6-4 6-3 11Q-8 7 1 2Z',
  ),
  volt: new Path2D('M4-14Q7-16 6-12L3-2H10Q12-2 10 1L-4 15Q-7 17-6 13L-3 3H-10Q-12 3-10 0Z'),
  orbit: new Path2D(
    'M0-15C2-15 1-3 14-2Q17 0 14 1C2 2 2 15 0 15C-2 15-2 2-14 1Q-17 0-14-2C-2-3-2-15 0-15Z',
  ),
  crown: new Path2D(
    'M-14-6Q-15-9-12-7L-6-2L-1-11Q0-13 1-11L6-2L12-7Q15-9 14-6L11 5Q11 6 9 6H-9Q-11 6-11 5ZM-9 8H9A1.5 1.5 0 0 1 9 11H-9A1.5 1.5 0 0 1-9 8',
  ),
  phoenix: new Path2D(
    'M0 14C-2 7-10 10-13 0L-7 3Q-15-3-15-10Q-5-6-2-2L-1-8Q0-11 4-8L2-7L2-2Q5-6 15-10Q15-3 7 3L13 0C10 10 2 7 0 14',
  ),
  prism: new Path2D(
    'M-14-4L-8-11H-5L-8-4ZM-6-4L-3-11H3L6-4ZM8-4L5-11H8L14-4ZM-14-2H-8L-3 11ZM-6-2H6L0 14ZM8-2H14L3 11Z',
  ),
}

function burst(c: Context, { tier, milestone }: Reward, t: number, dark: boolean) {
  const [base, mid, tip] = colors[tier]
  const palette = tier === 'prism' ? spectrum : dark ? [mid, tip, mid] : [base, mid, base]
  // Keep the tips inside the available space, even below a tall status bar.
  const { a: scale } = c.getTransform()
  const roomX = c.canvas.width / (2 * scale) - 24
  const roomY = c.canvas.height / (2 * scale) - 24
  const count = milestone ? 20 : 9
  for (let i = 0; i < count; i++) {
    // Launch a small second wave on the last note of a milestone.
    const late = milestone && i % 3 === 1
    const u = (t - (late ? 570 : 178) - ((i * 43) % 137)) / (milestone ? 740 : 540)
    if (u <= 0 || u >= 1) continue
    const arc = tier === 'orbit' ? 1.6 : tier === 'prism' ? 0.8 : 0
    const a = i * 2.4 + arc * out(u)
    const lift = tier === 'ember' || tier === 'phoenix' ? Math.min(12, roomY * 0.45) * u * u : 0
    const distance = (0.55 + ((i * 17) % 10) / 20) * out(u)
    const dx = Math.min(roomX - 7, tier === 'volt' ? 32 : 26)
    const dy = Math.min(roomY - 7, 19)
    const x = Math.cos(a) * (24 + dx * distance)
    const y = Math.sin(a) * (24 + dy * distance - lift) - lift
    const gleam = Math.sin(Math.PI * u)
    c.save()
    c.translate(x, y)
    c.globalAlpha = gleam
    c.fillStyle = c.strokeStyle = palette[Math.floor(i / 2) % palette.length]
    if (i % 4 === 0 || late) {
      const size = (i % 4 === 0 ? 5.6 : 3) * gleam
      c.scale(size, size)
      c.fill(sparkle)
    } else if (milestone && (i % 2 || tier === 'volt')) {
      c.rotate(a)
      c.lineWidth = 1.6
      c.beginPath()
      c.moveTo(0, 0)
      c.lineTo(
        Math.min((tier === 'volt' ? 12 : 7) * (1 - u), roomX + 22 - Math.abs(x), roomY + 22 - Math.abs(y)),
        0,
      )
      c.stroke()
    } else {
      c.beginPath()
      c.arc(0, 0, 1.65 * gleam, 0, turn)
      c.fill()
    }
    c.restore()
  }
}

function draw(c: Context, reward: Reward, t: number, dark: boolean, compact: boolean) {
  const { tier, milestone, duration } = reward
  const [base, mid, tip] = colors[tier]
  const ink = c.createLinearGradient(-16, 20, 16, -20)
  const ramp =
    tier === 'prism'
      ? ['#ff4a95', '#9051ff', '#327af9', '#18d7bb']
      : dark
        ? [base, mid, tip]
        : [base, base, mid]
  ramp.forEach((color, i) => ink.addColorStop(i / (ramp.length - 1), color))
  c.lineCap = c.lineJoin = 'round'
  if (!compact) burst(c, reward, t, dark)
  const exit = clamp((t - duration + 200) / 200)
  const scale =
    0.76 + 0.24 * out(t / 245) + 0.045 * Math.sin(Math.PI * clamp((t - 130) / 245)) - 0.12 * exit ** 2
  c.scale(scale, scale)
  c.beginPath()
  c.arc(0, 0, 22, 0, turn)
  c.fillStyle = dark ? mid + '19' : base + '0d'
  c.fill()
  c.lineWidth = compact ? 4.5 : 3.6
  c.strokeStyle = dark ? mid + '26' : base + '20'
  c.stroke()
  c.beginPath()
  c.arc(0, 0, 22, -turn / 4, turn * (out(t / 450) - 0.25))
  c.strokeStyle = c.fillStyle = ink
  c.stroke()
  if (milestone && tier !== 'laurel') {
    const pop = out((t - 88) / 210) + 0.12 * Math.sin(Math.PI * clamp((t - 180) / 240))
    if (!pop) return
    c.scale(pop, pop)
    c.fill(symbols[tier], 'evenodd')
  } else {
    // One continuous stroke from the short arm through the bend to the tip.
    const progress = clamp((t - 112) / 235)
    if (!progress) return
    c.lineWidth = 4.8
    c.setLineDash([34 * progress, 40])
    c.beginPath()
    c.moveTo(-10, 0)
    c.lineTo(-3, 7)
    c.lineTo(11, -8)
    c.stroke()
  }
}

// The title owns the space throughout play. Only this small, transparent
// drawing surface exists for the duration of the landing and its fanfare.
export function celebrate(host: HTMLElement, reward: Reward, delay: number) {
  const canvas = document.createElement('canvas')
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  canvas.className = 'celebration'
  canvas.dataset.tier = reward.tier
  canvas.dataset.streak = String(reward.streak)
  host.append(canvas)
  const { duration } = reward
  const timeline = canvas.animate(
    [
      { opacity: 0 },
      { opacity: 1, offset: 0.09 },
      { opacity: 1, offset: 1 - 210 / duration },
      { opacity: 0 },
    ],
    { id: 'victory', duration, delay, fill: 'both' },
  )
  let frame = 0
  let scale = 1
  let compact = false
  const observer = new ResizeObserver(
    ([
      {
        contentRect: { width, height },
      },
    ]) => {
      const density = Math.min(3, window.devicePixelRatio || 1)
      canvas.width = Math.round(width * density)
      canvas.height = Math.round(height * density)
      const limit = Math.min(width, height)
      compact = limit < 54
      const diameter = Math.min(reward.milestone ? 56 : 46, limit * (compact ? 0.73 : 0.6))
      scale = (diameter * density) / 48
    },
  )
  observer.observe(host)
  function stop() {
    cancelAnimationFrame(frame)
    observer.disconnect()
    timeline.cancel()
    canvas.remove()
  }
  const paint = () => {
    const elapsed = Number(timeline.currentTime) - delay
    if (elapsed >= duration || document.hidden || !canvas.isConnected) return stop()
    if (elapsed > 0 && canvas.width && canvas.height) {
      ctx.clearRect(0, 0, canvas.width, canvas.height)
      ctx.save()
      ctx.translate(canvas.width / 2, canvas.height / 2)
      ctx.scale(scale, scale)
      draw(ctx, reward, elapsed, document.documentElement.dataset.appearance === 'dark', compact)
      ctx.restore()
    }
    frame = requestAnimationFrame(paint)
  }
  frame = requestAnimationFrame(paint)
  return stop
}
