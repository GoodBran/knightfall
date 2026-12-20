// Play the final move against saved streaks in an isolated offline profile.
import { chromium, webkit } from 'playwright-core'
import { mkdirSync } from 'node:fs'
import { strict as assert } from 'node:assert'
const [url = 'http://127.0.0.1:4207/', engine = 'chromium'] = process.argv.slice(2)
const folder = 'test-results/streak-' + engine
mkdirSync(folder, { recursive: true })
const browser = await { chromium, webkit }[engine].launch()
const context = await browser.newContext({
  viewport: { width: 393, height: 852 },
  deviceScaleFactor: 2,
  hasTouch: true,
  isMobile: true,
})
const page = await context.newPage()
page.setDefaultTimeout(6600)
const errors = []
page.on('pageerror', (error) => errors.push(error.message))
const tracks = new Set()
page.on('request', (request) => {
  const name = new URL(request.url()).pathname
  if (name.startsWith('/audio/')) tracks.add(name)
})
if (engine === 'chromium')
  await page.addInitScript(() => {
    window.vibrations = []
    Object.defineProperty(navigator, 'vibrate', {
      value: (pattern) => {
        window.vibrations.push(pattern)
        return true
      },
    })
  })
const tap = (name) => page.getByRole('button', { name, exact: true }).tap()
const square = (sq) => page.locator('[data-square="' + sq + '"]').tap()
const wait = (ms) => page.waitForTimeout(ms)
const active = page.locator('.celebration')
const shot = (name) => page.screenshot({ path: folder + '/' + name + '.png', scale: 'css' })
const freeze = async () => {
  await active.waitFor()
  await page.evaluate(() => {
    const a = document.getAnimations().find((a) => a.id === 'victory')
    a.pause()
    a.currentTime = a.effect.getTiming().delay + 584
  })
  await wait(420)
}
async function checkPlacement() {
  const layout = await active.evaluate((art) => {
    const box = (selector) => document.querySelector(selector).getBoundingClientRect()
    const rect = art.getBoundingClientRect()
    const title = box('.puzzle-title')
    const apart = (b) =>
      rect.left >= b.right - 0.1 ||
      rect.right <= b.left + 0.1 ||
      rect.bottom <= b.top + 0.1 ||
      rect.top >= b.bottom - 0.1
    const detail = document.querySelector('.stats .detail')
    return {
      inside:
        rect.top >= title.top - 0.1 &&
        rect.bottom <= title.bottom + 0.1 &&
        rect.left >= title.left &&
        rect.right <= title.right + 0.1,
      clear:
        ['.bar', '.board', 'h1', '.streak', '.actions'].every((s) => apart(box(s))) &&
        (!document.querySelector('.rating') || apart(box('.rating'))),
      passive: getComputedStyle(art).pointerEvents === 'none' && !art.closest('.board'),
      legible: detail.scrollWidth <= detail.clientWidth + 1,
      painted:
        art.width > 0 &&
        art.height > 0 &&
        art
          .getContext('2d')
          .getImageData(0, 0, art.width, art.height)
          .data.some((b, i) => i % 4 === 3 && b > 200),
    }
  })
  assert.deepEqual(layout, { inside: true, clear: true, passive: true, legible: true, painted: true })
  return active.boundingBox()
}
const finish = async () => {
  await square('d3')
  await square('h7')
}
const seed = async (streak, auto = false, bottom = false) => {
  tracks.clear()
  await page.evaluate(
    ({ streak, auto, bottom }) => {
      const s = JSON.parse(localStorage['knightfall.v1.session'])
      delete s.suspended
      s.round = {
        id: bottom ? 'm9uCk' : '120Gk',
        number: streak + 1,
        played: bottom ? [] : ['g4f6', 'g7f6'],
        missed: false,
        hint: 0,
        review: false,
      }
      s.attempts = s.streak = s.best = s.clean = s.solved = streak
      s.serial = streak + 1
      localStorage['knightfall.v1.session'] = JSON.stringify(s)
      const settings = JSON.parse(localStorage['knightfall.v1.settings'])
      settings.auto = auto
      settings.showRating = streak % 2 === 1
      localStorage['knightfall.v1.settings'] = JSON.stringify(settings)
    },
    { streak, auto, bottom },
  )
  await page.reload()
  await page
    .locator(
      bottom ? '[data-square=h8][aria-label*="Black rook"]' : '[data-square=f6][aria-label*="Black pawn"]',
    )
    .waitFor()
  assert.equal(await active.count(), 0)
}
try {
  await page.goto(url, { timeout: 40000 })
  await page.locator('.more[data-ready=true]').waitFor({ timeout: 45000 })
  await context.setOffline(true)
  let topWin
  for (const [count, tier] of [
    [1, 'laurel'],
    [3, 'ember'],
    [5, 'volt'],
    [10, 'orbit'],
    [25, 'crown'],
    [50, 'phoenix'],
    [100, 'prism'],
    [2, 'ember'],
    [101, 'prism'],
  ]) {
    await seed(count - 1)
    const before = await page.locator('.board').boundingBox()
    await finish()
    if (count === 5) {
      await active.waitFor()
      const timing = await page.evaluate(() => {
        const heat = document
          .querySelector('.stats .streak-icon')
          .getAnimations()
          .find((a) => a.id === 'heat')
        const contact = parseFloat(document.querySelector('.board').style.getPropertyValue('--contact'))
        const { delay, duration } = heat.effect.getTiming()
        return { afterContact: delay - contact, duration }
      })
      assert.deepEqual(timing, { afterContact: 65, duration: 540 })
    }
    await freeze()
    assert.equal(await active.getAttribute('data-tier'), tier)
    assert.equal(await active.getAttribute('data-streak'), String(count))
    const box = await checkPlacement()
    assert.equal(box.width, 120)
    assert(box.x > 393 / 2)
    if (count === 5) topWin = box
    assert.deepEqual(await page.locator('.board').boundingBox(), before)
    const milestone = [3, 5, 10, 25, 50, 100].includes(count)
    assert.ok(
      tracks.has('/audio/' + (milestone ? tier : 'solved') + '.wav'),
      'Expected celebration audio for ' + count,
    )
    if (engine === 'chromium')
      assert.deepEqual(
        await page.evaluate(() => window.vibrations.at(-1)),
        milestone ? [12, 52, 14, 84, 28] : [13, 53, 24],
      )
    assert.equal(await page.locator('.streak strong').textContent(), String(count))
    await shot('win-' + count)
    console.log('Award', count, tier)
    await tap('Analyze')
    assert.equal(await active.count(), 0)
    await tap('Back to puzzle')
    assert.equal(await active.count(), 0)
  }
  await page.emulateMedia({ colorScheme: 'dark' })
  await seed(4, false, true)
  await square('h8')
  await square('c8')
  await freeze()
  assert.deepEqual(await checkPlacement(), topWin)
  await page.addStyleTag({ content: ':root{--safe-top:59px;--safe-bottom:34px}' })
  await wait(100)
  await checkPlacement()
  await shot('dark-phone')
  await active.screenshot({ path: folder + '/dark-ring.png' })
  await seed(29999)
  await finish()
  await freeze()
  for (const [width, height] of [
    [393, 852],
    [320, 568],
    [320, 480],
    [568, 320],
    [1024, 768],
    [393, 852],
  ]) {
    await page.setViewportSize({ width, height })
    await wait(120)
    await checkPlacement()
    await shot('long-' + width + 'x' + height)
  }
  console.log(
    'Award clear of controls, text and both winning ranks through rotation and a five-digit streak',
  )
  await seed(4)
  await finish()
  await active.waitFor()
  await tap('Replay')
  await square('g4')
  await square('f6')
  await page.locator('[data-square=f6][aria-label*="Black pawn"]').waitFor()
  await finish()
  await active.waitFor()
  assert.equal(await active.getAttribute('data-tier'), 'laurel')
  assert.equal(await active.getAttribute('data-streak'), '0')
  await page.getByText('Puzzle solved').waitFor()
  assert.equal(await page.locator('.streak strong').textContent(), '5')
  await seed(9)
  await tap('Get a hint')
  assert(await page.locator('.streak').isHidden())
  assert.equal(await page.evaluate(() => JSON.parse(localStorage['knightfall.v1.session']).streak), 9)
  await finish()
  await active.waitFor()
  assert.equal(await active.getAttribute('data-streak'), '0')
  await tap('Next puzzle')
  await page.getByText('Puzzle 11', { exact: true }).waitFor()
  assert.equal(await page.locator('.streak strong').textContent(), '0')
  assert(await page.locator('.streak').isHidden())
  assert.equal(await active.count(), 0)
  await tap('Get a hint')
  await tap('Show move')
  await tap('Show solution')
  await page.getByText('Solution shown', { exact: true }).waitFor()
  assert.equal(await active.count(), 0)
  await seed(4)
  await finish()
  await active.waitFor()
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await active.waitFor({ state: 'detached' })
  await seed(4)
  await finish()
  await page.getByText('Puzzle solved').waitFor()
  assert.equal(await active.count(), 0)
  assert.equal(await page.locator('.streak strong').textContent(), '5')
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await seed(24, true)
  await finish()
  await active.waitFor()
  await active.waitFor({ state: 'detached' })
  await page.getByText('Puzzle 26', { exact: true }).waitFor()
  assert.equal(await active.count(), 0)
  assert.deepEqual(errors, [])
  console.log(
    'Passed replay, assisted solve, early next, reveal, motion change, reduced mode and auto-advance',
  )
} finally {
  await browser.close()
}
