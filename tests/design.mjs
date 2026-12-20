// Capture actual game states in a fresh browser. Keep screenshots local.
import { chromium, webkit } from 'playwright-core'
import { mkdirSync } from 'node:fs'
import assert from 'node:assert/strict'

const [url = 'http://127.0.0.1:4207/', label = 'after', type = 'chromium'] = process.argv.slice(2)
const dir = 'test-results/' + label
mkdirSync(dir, { recursive: true })
const browser = await { chromium, webkit }[type].launch()
const context = await browser.newContext({
  viewport: { width: 393, height: 852 },
  hasTouch: true,
  isMobile: true,
})
const page = await context.newPage()
const errors = []
page.on('pageerror', (e) => errors.push(e.message))
page.setDefaultTimeout(10000)
const btn = (name) => page.getByRole('button', { name, exact: true }).tap()
const square = (s) => page.locator('[data-square="' + s + '"]').tap()
async function snap(name, wide = false) {
  await page.waitForTimeout(380)
  for (const [width, height] of wide
    ? [
        [393, 852],
        [1440, 900],
      ]
    : [[393, 852]]) {
    await page.setViewportSize({ width, height })
    await page.waitForTimeout(85)
    const overflow = await page.evaluate(() => {
      const d = document.querySelector('dialog')
      return d ? d.scrollWidth - d.clientWidth : document.body.scrollWidth - innerWidth
    })
    if (overflow > 0) errors.push(name + ' horizontal overflow ' + overflow)
    await page.screenshot({ path: dir + '/' + name + '-' + width + '.png' })
  }
  if (wide) await page.setViewportSize({ width: 393, height: 852 })
}
try {
  await page.goto(url)
  await page.locator('.more[data-ready=true]').waitFor({ timeout: 45000 })
  await context.setOffline(true)
  await snap('play', true)
  await btn('More')
  await snap('menu')
  await btn('Dark')
  await snap('menu-dark')
  await btn('Close')
  await snap('play-dark', true)
  await btn('More')
  await btn('System')
  await btn('Close')
  for (const [name, control] of [
    ['empty', 'Saved puzzles'],
    ['offline', 'Offline ready'],
    ['picker', 'Choose puzzles'],
    ['settings', 'Settings'],
  ]) {
    if (control !== 'Choose puzzles') await btn('More')
    await btn(control)
    await snap(name, name === 'settings')
    await btn('Close')
  }
  await btn('More')
  await btn('Settings')
  await btn('How to play & credits')
  await snap('help')
  await btn('Close')
  await btn('Save puzzle')
  await btn('More')
  await btn('Saved puzzles')
  await snap('saved')
  await btn('Close')
  await square('g4')
  await snap('selected')
  await square('f6')
  await page.locator('.board [data-square="f6"][aria-label*="Black pawn"]').waitFor()
  await snap('correct', true)
  await square('d3')
  await square('h7')
  await snap('solved', true)
  await btn('Analyze')
  await snap('analysis')
  await square('a3')
  await square('a4')
  await page.locator('.grade').waitFor()
  await snap('review', true)
  await page.locator('.grade-title').tap()
  await snap('grades')
  await btn('Close')
  await btn('Back to puzzle')
  await btn('Next puzzle')
  await btn('Skip')
  await btn('More')
  await btn('Statistics')
  await snap('stats', true)
  await btn('Close')
  await btn('Get a hint')
  await snap('hint')
  assert.deepEqual(errors, [])
  console.log('Saved review screenshots in', dir)
} finally {
  await browser.close()
}
