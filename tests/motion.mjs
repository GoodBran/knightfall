// Inspect live animation state in the browser instead of waiting for a screenshot after the move.
import { chromium, webkit } from 'playwright-core'
import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'

const [url = 'http://127.0.0.1:4207/', type = 'chromium', label = 'after'] = process.argv.slice(2)
const browser = await { chromium, webkit }[type].launch()
const context = await browser.newContext({
  viewport: { width: 393, height: 852 },
  hasTouch: true,
  isMobile: true,
})
const page = await context.newPage()
const dir = 'test-results/motion-' + label + '-' + type
mkdirSync(dir, { recursive: true })
const errors = []
page.on('pageerror', (err) => errors.push(err.message))
page.setDefaultTimeout(6000)
const button = (name) => page.getByRole('button', { name, exact: true }).tap()
const square = (s) => page.locator('[data-square=' + s + ']').tap()
const snap = async (name) => page.screenshot({ path: dir + '/' + name + '.png' })
const ready = async () => {
  await page.goto(url, { timeout: 45000 })
  await page.locator('.more[data-ready=true]').waitFor({ timeout: 45000 })
  await page.waitForTimeout(480)
}
async function sample(name, at = 55) {
  const snapshot = await page.evaluate((at) => {
    const animations = document.getAnimations().filter((a) => a.effect?.target?.closest('.board'))
    for (const a of animations) {
      if (a.effect.getComputedTiming().endTime <= at) {
        a.finish()
        continue
      }
      a.pause()
      a.currentTime = at
    }
    return animations.map((a) => a.id || a.animationName || a.effect.target.tagName)
  }, at)
  console.log(name, [...new Set(snapshot)])
  await snap(name)
  await page.evaluate(() =>
    document
      .getAnimations()
      .filter((a) => a.playState === 'paused')
      .forEach((a) => a.play()),
  )
  return snapshot
}
try {
  await ready()
  await context.setOffline(true)
  await square('g4')
  await square('f6')
  // Stockfish can finish during travel or after contact. A non-mating
  // capture should stamp once it has its grade, never an initial guess.
  const [capture] = await Promise.all([
    sample('capture'),
    page.waitForFunction(() => document.getAnimations().some((a) => a.id === 'stamp')),
  ])
  await page.locator('[data-square=f6][aria-label*="Black pawn"]').waitFor()
  await page.waitForTimeout(300)
  await square('d3')
  await square('h7')
  const win = await sample('mate')

  if (label !== 'before') {
    for (const id of ['travel', 'capture', 'check', 'land']) {
      assert(capture.includes(id), id + ' on knight capture')
      assert(win.includes(id), id + ' on queen capture')
    }
    assert(win.includes('stamp'))
    assert(win.includes('fleck'))
    const duration = await page
      .locator('.board')
      .evaluate((el) => parseFloat(el.style.getPropertyValue('--contact')))
    await page.waitForTimeout(duration + 95)
    await sample('finish', duration + 168)
    await page.waitForTimeout(730)
    assert.deepEqual(
      await page
        .locator('.motion-layer > *')
        .evaluateAll((els) => els.map((e) => [e.className, e.childElementCount])),
      [],
    )
    await snap('end')
    await button('Analyze')
    await button('Next move')
    await button('Previous move')
    const reverse = await sample('reverse')
    assert(reverse.includes('restore'))
    await button('Last position')
    await button('Flip board')
    await button('Flip board')
    await button('Back to puzzle')
    await button('Next puzzle')
    await page.waitForTimeout(600)
    assert.deepEqual(
      await page
        .locator('.motion-layer > *')
        .evaluateAll((els) => els.map((e) => [e.className, e.childElementCount])),
      [],
    )
    assert.equal(await page.locator('.board .badge').count(), 0)
    await button('Get a hint')
    await button('Show move')
    await page.locator('.hint-arrow').waitFor()
    await page.waitForTimeout(300)
    await snap('hint')
    await button('Show solution')
    await page.locator('.board .motion-layer').waitFor()
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.locator('.app[data-motion=false]').waitFor()
    await button('Next puzzle')
    await button('Get a hint')
    await button('Show move')
    const moving = () =>
      page
        .locator('.app')
        .evaluate((el) => el.getAnimations({ subtree: true }).map((a) => a.id || a.animationName))
    assert.deepEqual(await moving(), [])
    await page.emulateMedia({ reducedMotion: 'no-preference' })
    await page.locator('.app[data-motion=true]').waitFor()
    await button('More')
    await button('Settings')
    await page.getByText('Piece animations').tap()
    await button('Close')
    await button('Skip')
    assert.deepEqual(await moving(), [])
    console.log('Rapid seeking, flip, hint and both motion preferences passed')

    // Test the real move handlers against tiny deterministic decks. These
    // are legal positions, separate from the full offline puzzle test above.
    const fixtures = await browser.newContext({
      viewport: { width: 393, height: 852 },
      isMobile: true,
      hasTouch: true,
      serviceWorkers: 'block',
    })
    const tab = await fixtures.newPage()
    tab.on('pageerror', (error) => errors.push(error.message))
    tab.setDefaultTimeout(5000)
    const deck = [
      ['castle', 'r3k2r/p7/8/8/8/8/8/4K2R b Kkq - 0 1', 'a7a6 e1g1', 1200, 'opening'],
      ['ep', '4k3/3p4/8/4P3/8/8/8/4K3 b - - 0 1', 'd7d5 e5d6', 1200, 'endgame'],
      ['promote', '4k3/P6p/8/8/8/8/8/4K3 b - - 0 1', 'h7h6 a7a8n', 1200, 'promotion'],
      ['black', 'r3k2r/8/8/8/8/8/P7/4K3 w kq - 0 1', 'a2a3 e8c8', 1200, 'opening'],
    ]
    await tab.route('**/puzzles.json', (route) => route.fulfill({ json: deck }))
    await tab.goto(url, { timeout: 45000 })
    const action = (name) => tab.getByRole('button', { name, exact: true }).tap()
    const tap = (sq) => tab.locator('[data-square=' + sq + ']').tap()
    async function inspect(name) {
      const result = await tab.locator('.board').evaluate((el) => {
        const list = el.getAnimations({ subtree: true })
        for (const a of list) {
          a.pause()
          a.currentTime = 45
        }
        return list.map((a) => [a.id, a.effect.target.closest('[data-square]')?.dataset.square])
      })
      await tab.screenshot({ path: dir + '/' + name + '.png' })
      await tab.evaluate(() =>
        document
          .getAnimations()
          .filter((a) => a.playState === 'paused')
          .forEach((a) => a.play()),
      )
      return result
    }
    for (const [index, [id, , line]] of deck.entries()) {
      if (index) await action('Next puzzle')
      await tab.waitForTimeout(400)
      const uci = line.split(' ')[1]
      await tap(uci.slice(0, 2))
      await tap(uci.slice(2, 4))
      if (id === 'promote') await tab.locator('.promotions img[src$="wn.svg"]').tap()
      const forward = await inspect(id)
      const travel = (arr) =>
        arr
          .filter(([name]) => name === 'travel')
          .map(([, sq]) => sq)
          .sort()
      if (id === 'castle') assert.deepEqual(travel(forward), ['f1', 'g1'])
      if (id === 'black') assert.deepEqual(travel(forward), ['c8', 'd8'])
      if (id === 'ep') assert(forward.some(([name]) => name === 'capture'))
      if (id === 'promote') assert(forward.some(([name]) => name === 'promote-in'))
      await action('Analyze')
      const backward = await inspect(id + '-undo')
      if (id === 'castle') assert.deepEqual(travel(backward), ['e1', 'h1'])
      if (id === 'black') assert.deepEqual(travel(backward), ['a8', 'e8'])
      if (id === 'ep') assert(backward.some(([name, sq]) => name === 'restore' && sq === 'd5'))
      if (id === 'promote') assert(backward.some(([name]) => name === 'promote-out'))
      await action('Back to puzzle')
    }
    await fixtures.close()
    console.log('Both castling sides, en passant, underpromotion and all reversals passed')
  }
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
