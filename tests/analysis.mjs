// On a fresh mobile install, inspect the real offline Stockfish worker without
// substituting any moves. Include a branch outside the puzzle's solution.
import assert from 'node:assert/strict'
import { mkdirSync, readFileSync } from 'node:fs'
import { Chess } from 'chess.js'
import { chromium, webkit } from 'playwright-core'

const url = process.argv[2] ?? 'http://127.0.0.1:4207/'
const type = process.argv[3] ?? 'chromium'
const out = 'test-results/auto-reply/' + type
mkdirSync(out, { recursive: true })
const deck = JSON.parse(readFileSync('public/puzzles.json'))
const browser = await { chromium, webkit }[type].launch()
const context = await browser.newContext({
  viewport: { width: 393, height: 852 },
  isMobile: true,
  hasTouch: true,
  deviceScaleFactor: 2,
  colorScheme: 'dark',
})
const page = await context.newPage()
page.setDefaultTimeout(10000)
const errors = []
page.on('pageerror', (err) => errors.push(err.message))
await page.addInitScript(() => {
  window.bestMoves = {}
  const post = Worker.prototype.postMessage
  Worker.prototype.postMessage = function (message, ...args) {
    if (typeof message === 'string' && message.startsWith('position fen ')) {
      const fen = message.slice('position fen '.length)
      const record = ({ data }) => {
        if (typeof data !== 'string' || !data.startsWith('bestmove ')) return
        window.bestMoves[fen] = data.split(' ')[1]
        this.removeEventListener('message', record)
      }
      this.addEventListener('message', record)
    }
    return post.call(this, message, ...args)
  }
})
const button = (name) => page.getByRole('button', { name, exact: true }).tap()
const toggle = page.getByRole('switch', { name: 'Auto reply' })
const cell = (sq) => page.locator('[data-square=' + sq + ']')
const play = async (lan) => {
  await cell(lan.slice(0, 2)).tap()
  await cell(lan.slice(2)).tap()
}
const session = () => page.evaluate(() => localStorage.getItem('knightfall.v1.session'))
const screenshot = (name) => page.screenshot({ path: out + '/' + name + '.png', scale: 'css' })
const caption = page.locator('.engine-name b')
const history = page.locator('.analysis-banner .history button')
const current = () => page.locator('.analysis-banner .history button.current').textContent()
function startingPosition(index) {
  const [, fen, line] = deck[index]
  const game = new Chess(fen)
  game.move(line.split(' ')[0])
  return game
}
async function checkReply(game, lan) {
  const player = game.move(lan)
  await caption.filter({ hasText: /^Stockfish played / }).waitFor()
  const answer = await page.evaluate((fen) => window.bestMoves[fen], game.fen())
  assert(answer, 'No Stockfish search for ' + game.fen())
  const reply = game.move(answer)
  assert.equal(await caption.textContent(), 'Stockfish played ' + reply.san)
  const last = await page
    .locator('.board .last')
    .evaluateAll((squares) => squares.map((s) => s.dataset.square))
  assert.deepEqual(last.sort(), [reply.from, reply.to].sort())
  assert.equal(await page.locator('.grade-title strong').textContent(), player.san)
  assert.equal(await cell(reply.to).getAttribute('aria-disabled'), String(game.isGameOver()))
  assert.equal(await history.count(), game.history().length)
  console.log(type, player.san, '→', reply.san, 'matches Stockfish bestmove', answer)
}
try {
  await page.goto(url, { timeout: 45000, waitUntil: 'domcontentloaded' })
  await page.locator('.more[data-ready=true]').waitFor({ timeout: 45000 })
  await context.setOffline(true)
  await button('Analyze')
  assert(await toggle.isChecked())
  await page.getByText('Stockfish will reply as Black.').waitFor()
  const initial = await session()
  await play('g4f6')
  assert.equal(await cell('g7').getAttribute('aria-disabled'), 'true')
  await checkReply(startingPosition(0), 'g4f6')
  await page.getByRole('button', { name: /Play best line, Qxh7#/ }).waitFor()
  await page.waitForTimeout(900)
  assert.equal(await history.count(), 3)
  await screenshot('reply')
  await play('d3h7')
  await page.locator('.engine-name span').filter({ hasText: 'Checkmate' }).waitFor()
  await page.waitForTimeout(850)
  assert.equal(await history.count(), 4)
  assert.equal(await cell('h7').getAttribute('aria-disabled'), 'true')

  await button('Reset')
  await play('a3a4')
  await page.locator('.grade-title').tap()
  await page.locator('dialog [data-grade=Blunder][aria-current=true]').waitFor()
  await page.waitForTimeout(900)
  assert.equal(await history.count(), 2, 'A reply changed the position underneath the grade guide')
  await button('Close')
  await checkReply(startingPosition(0), 'a3a4')
  await page.locator('.engine-line button:enabled').waitFor()
  await page.waitForTimeout(350)
  await screenshot('blunder')
  await button('Try Nxf6+')
  await page.waitForTimeout(900)
  assert.match(await cell('f6').getAttribute('aria-label'), /White knight/)
  await button('Return to a4')
  await checkReply(startingPosition(0), 'a3a4')
  await button('Retry')
  assert.equal(await current(), 'Start')
  await button('Next move')
  await page.waitForTimeout(900)
  assert.match(await current(), /a4/)
  await button('Previous move')
  await play('c3d5')
  await button('Previous move')
  await page.waitForTimeout(1000)
  assert.equal(await current(), 'Start')
  assert.equal(await history.count(), 2)
  await button('Solution')
  await page.waitForTimeout(900)
  assert.match(await cell('f6').getAttribute('aria-label'), /White knight/)
  await button('Next move')
  assert.match(await cell('f6').getAttribute('aria-label'), /Black pawn/)

  await button('Reset')
  await page.getByRole('button', { name: /Play best line, Nxf6/ }).tap()
  await page.waitForTimeout(900)
  assert.match(await cell('f6').getAttribute('aria-label'), /White knight/)
  await button('Return to start')
  await play('g4f6')
  await toggle.tap()
  await page.waitForTimeout(900)
  assert.equal(await history.count(), 2)
  await play('g7f6')
  await button('Back to puzzle')
  assert.equal(await session(), initial)
  await page.reload()
  await button('Analyze')
  assert.equal(await toggle.isChecked(), false)
  await toggle.tap()
  await play('a3a4')
  await button('Back to puzzle')
  await page.waitForTimeout(950)
  assert.equal(await session(), initial)
  assert.equal(await toggle.count(), 0)
  assert.match(await cell('a3').getAttribute('aria-label'), /White pawn/)

  await play('a3a4')
  await page.getByText('Try again').waitFor()
  await button('Analyze')
  await checkReply(startingPosition(0), 'a3a4')
  await button('Back to puzzle')
  await button('Skip')
  await page.getByText('Puzzle 2', { exact: true }).waitFor()
  await button('Analyze')
  await page.getByText('Stockfish will reply as White.').waitFor()
  await button('Flip board')
  await play('c6d4')
  const variation = startingPosition(1)
  await checkReply(variation, 'c6d4')
  await page.locator('.engine-line button:enabled').waitFor()
  await page.waitForTimeout(300)
  await screenshot('flipped')
  // Keep playing past the end of the supplied solution, alternating with
  // Stockfish. Use legal moves independent of which continuation it chose.
  for (let i = 0; i < 3; i++) {
    const move = variation.moves({ verbose: true }).find((m) => !m.promotion && !m.san.endsWith('#'))
    await play(move.lan)
    await checkReply(variation, move.lan)
  }
  assert.deepEqual(errors, [])
  console.log(
    type,
    'offline replies, checkmate, grade guide, retry, history, cancellation and persistence passed',
  )
} finally {
  await browser.close()
}
