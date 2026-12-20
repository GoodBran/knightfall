// Observe real Web Audio scheduling in a throwaway mobile profile. A fetched
// asset alone doesn't prove that it played, especially on a first visit.
import { chromium, webkit } from 'playwright-core'
import assert from 'node:assert/strict'
const [url = 'http://127.0.0.1:4207/', type = 'chromium', policy = 'allowed'] = process.argv.slice(2)
const browser = await { chromium, webkit }[type].launch({
  args: type === 'chromium' ? ['--autoplay-policy=no-user-gesture-required'] : [],
})
try {
  const context = await browser.newContext({
    viewport: { width: 393, height: 852 },
    isMobile: true,
    hasTouch: true,
  })
  const page = await context.newPage()
  page.setDefaultTimeout(6500)
  const errors = []
  page.on('pageerror', (err) => errors.push(err.message))
  await page.addInitScript((policy) => {
    // Model browsers which start the actual audio device suspended. Only a
    // trusted tap or key should resume it, never the initial puzzle render.
    if (policy === 'blocked')
      window.AudioContext = class extends AudioContext {
        constructor(options) {
          super(options)
          void this.suspend()
        }
        resume() {
          if (!navigator.userActivation.isActive) return Promise.reject(new Error('Missing user gesture'))
          return super.resume()
        }
      }
    const events = []
    let landing = 0
    const animate = Element.prototype.animate
    Element.prototype.animate = function (frames, options) {
      if (options?.id === 'travel') landing = performance.now() + options.duration + options.delay
      return animate.call(this, frames, options)
    }
    const start = AudioBufferSourceNode.prototype.start
    const stop = AudioBufferSourceNode.prototype.stop
    const records = new WeakMap()
    AudioBufferSourceNode.prototype.start = function (time, ...args) {
      const at = performance.now() + 1000 * (time - this.context.currentTime)
      const length = Math.round(this.buffer.duration * 1000)
      const event = {
        length,
        delta: Math.round(at + (length === 190 ? 32 : 2) - landing),
        state: this.context.state,
      }
      records.set(this, event)
      events.push(event)
      return start.call(this, time, ...args)
    }
    AudioBufferSourceNode.prototype.stop = function (...args) {
      const event = records.get(this)
      if (event) event.stopped = true
      return stop.apply(this, args)
    }
    window.sounds = () => events.splice(0)
  }, policy)
  const button = (name) => page.getByRole('button', { name, exact: true }).tap()
  const square = (sq) => page.locator('[data-square=' + sq + ']').tap()
  const wait = (ms) => page.waitForTimeout(ms)
  const events = () => page.evaluate(() => window.sounds())
  const session = () => page.evaluate(() => localStorage['knightfall.v1.session'])
  const streak = () => page.locator('.streak strong').textContent()
  const wood = (e) => [155, 190].includes(e.length) && !e.stopped
  async function expectImpacts(label, expected, measure = true) {
    await wait(475)
    const hits = (await events()).filter(wood)
    console.log(label, hits)
    assert.deepEqual(
      hits.map((h) => h.length),
      expected,
      label,
    )
    for (const hit of hits) {
      assert.equal(hit.state, 'running')
      if (measure) assert(Math.abs(hit.delta) < 80, label + ' appreciably out of sync')
    }
  }

  await page.goto(url, { timeout: 45000 })
  await page.locator('.more[data-ready=true]').waitFor({ timeout: 45000 })
  await context.setOffline(true)
  await wait(550)
  const first = (await events()).filter(wood)
  console.log(type, policy, 'first visit', first)
  assert(first.length <= 1)
  if (type === 'chromium' || policy === 'blocked') assert.equal(first.length, policy === 'blocked' ? 0 : 1)
  if (first.length) {
    assert.equal(first[0].length, 190)
    assert(Math.abs(first[0].delta) < 80)
  }
  assert.equal(await streak(), '0')
  const initial = await session()
  await square('g4')
  await expectImpacts('First selection does not play a stale sound', [])
  assert.equal(await session(), initial)
  await button('Save puzzle')
  await expectImpacts('Bookmark', [])
  await square('f6')
  await page.locator('[data-square=f6][aria-label*="Black pawn"]').waitFor()
  await expectImpacts('Your first move and response', [190, 190])
  await page.reload()
  await page.locator('[data-square=f6][aria-label*="Black pawn"]').waitFor()
  await expectImpacts('Resume mid-puzzle', [])
  await square('d3')
  await square('h7')
  await page.getByText('Puzzle solved').waitFor()
  await expectImpacts('Mate', [190])
  assert.equal(await streak(), '1')
  await button('Replay')
  await expectImpacts('Practice', [190])
  await square('g4')
  await square('f6')
  await page.locator('[data-square=f6][aria-label*="Black pawn"]').waitFor()
  await expectImpacts('Practice response', [190, 190])
  await square('d3')
  await square('h7')
  await page.getByText('Puzzle solved').waitFor()
  await expectImpacts('Practice mate', [190])
  await button('Replay')
  await expectImpacts('Replay the same practice puzzle', [190])
  await button('Return')
  await expectImpacts('Restore solved game', [])
  assert.equal(await streak(), '1')
  await button('Next puzzle')
  await expectImpacts('Next', [190])
  assert.equal(await streak(), '1')
  await square('c6')
  await square('d4')
  await page.locator('[data-square=f2][aria-label*="White queen"]').waitFor()
  await expectImpacts('Two quiet moves', [155, 155])
  await button('More')
  await button('Settings')
  await page.getByRole('switch', { name: 'Automatically start next puzzle' }).tap()
  await button('Close')
  await square('d4')
  await square('c2')
  await page.getByText('Puzzle solved').waitFor()
  await expectImpacts('Second win', [190])
  await page.getByText('Puzzle 3', { exact: true }).waitFor()
  await expectImpacts('Automatic next', [190])
  assert.equal(await streak(), '2')
  await button('Skip')
  await button('Skip')
  await expectImpacts('Only the last opening plays after rapid skips', [190])
  assert.equal(await streak(), '0')
  await button('More')
  await page.getByRole('switch', { name: 'Sound effects' }).tap()
  await button('Close')
  await button('Skip')
  await wait(475)
  assert.deepEqual(await events(), [])
  await page.reload()
  await page.locator('.board').waitFor()
  await expectImpacts('Mute persists offline', [])
  await button('More')
  await page.getByRole('switch', { name: 'Sound effects' }).tap()
  await button('Close')
  await expectImpacts('Sound on', [155], false)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.locator('[data-motion=false]').waitFor()
  await button('Skip')
  await expectImpacts('Reduced motion opening', [190], false)
  await button('Skip')
  await expectImpacts('Reduced motion rook opening', [155], false)
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
