// Check vibration scheduling and WebKit control activation separately. Only
// a physical phone can confirm the motor or Taptic Engine actually fired.
import { chromium, webkit } from 'playwright-core'
import { strict as assert } from 'node:assert'
import { mkdirSync } from 'node:fs'
const [url = 'http://127.0.0.1:4207/', browserName = 'chromium'] = process.argv.slice(2)
const browser = await { chromium, webkit }[browserName].launch()
const ctx = await browser.newContext({
  viewport: { width: 393, height: 852 },
  isMobile: true,
  hasTouch: true,
})
const page = await ctx.newPage()
const errors = []
page.on('pageerror', (err) => errors.push(err.message))
page.setDefaultTimeout(6000)
const square = (sq) => page.locator('[data-square="' + sq + '"]')
const tap = (name) => page.getByRole('button', { name, exact: true }).tap()
const wait = (ms) => page.waitForTimeout(ms)
const taps = () => page.evaluate(() => window.ticks)
const native = browserName === 'webkit'
const setting = page.getByRole('switch', { name: native ? /Board tap feedback/ : /Vibration/ })
await page.addInitScript((native) => {
  window.ticks = []
  // Desktop WebKit exposes real switch controls and accepts touch input,
  // but reports zero touch points even for a mobile Playwright context.
  if (native && !navigator.maxTouchPoints) Object.defineProperty(navigator, 'maxTouchPoints', { value: 5 })
  if (!native) {
    Object.defineProperty(navigator, 'vibrate', {
      configurable: true,
      value: (pattern) => {
        if (pattern !== 0) window.ticks.push(pattern)
        return true
      },
    })
  }
  document.addEventListener(
    'change',
    (e) => {
      if (e.target.matches('.square-selection[switch]') && e.isTrusted)
        window.ticks.push(e.target.closest('[data-square]').dataset.square)
    },
    true,
  )
}, native)
mkdirSync('test-results/feedback', { recursive: true })
try {
  await page.goto(url, { timeout: 45000 })
  await page.locator('.more[data-ready=true]').waitFor({ timeout: 45000 })
  await ctx.setOffline(true)
  console.log(
    'Features',
    await page.evaluate(() => ({
      switch: 'switch' in HTMLInputElement.prototype,
      touch: navigator.maxTouchPoints,
      count: document.querySelectorAll('[switch]').length,
    })),
  )
  await tap('More')
  await tap('Settings')
  await setting.waitFor()
  await wait(320)
  await page.screenshot({ path: 'test-results/feedback/' + browserName + '.png' })
  await page.getByText('Sound effects').tap()
  await tap('Close')
  await square('b4').tap()
  await square('a3').tap()
  await square('a4').tap()
  await wait(970)
  console.log('Miss', await taps())
  assert.deepEqual(await taps(), native ? ['a3', 'a4'] : [8, [14, 48, 14]])
  await square('g4').tap()
  await square('f6').tap()
  await page.locator('[data-square=f6][aria-label*="Black pawn"]').waitFor()
  await wait(280)
  await square('d3').tap()
  await square('h7').tap()
  await page.getByText('Puzzle solved').waitFor()
  await wait(560)
  const result = await taps()
  console.log('Check and solve', result)
  assert.deepEqual(
    result,
    native ? ['a3', 'a4', 'g4', 'f6', 'd3', 'h7'] : [8, [14, 48, 14], 8, [16, 38, 8], 8, [13, 53, 24]],
  )
  await tap('Analyze')
  await tap('Next move')
  await tap('Previous move')
  await wait(400)
  assert.deepEqual(await taps(), result)
  await tap('Back to puzzle')
  await tap('More')
  await tap('Settings')
  await setting.tap()
  await tap('Close')
  await page.reload()
  await tap('More')
  await tap('Settings')
  assert.equal(await setting.isChecked(), false)
  await tap('Close')
  await tap('Next puzzle')
  await square('c6').tap()
  await square('d4').tap()
  await wait(480)
  assert.deepEqual(await taps(), [])
  assert.deepEqual(errors, [])
  console.log('Manual input, replay, mute, toggle and offline preferences passed')
} finally {
  await browser.close()
}
