// Delay the real engine past the end of piece travel, as on a cold phone.
// Check what was actually visible on every frame, including the auto-reply.
import { chromium, webkit } from 'playwright-core'
import assert from 'node:assert/strict'

const [url = 'http://127.0.0.1:4207/', engine = 'webkit'] = process.argv.slice(2)
const browser = await { webkit, chromium }[engine].launch()
try {
  const context = await browser.newContext({
    viewport: { width: 393, height: 852 },
    isMobile: true,
    hasTouch: true,
  })
  const page = await context.newPage()
  page.setDefaultTimeout(7000)
  await page.addInitScript(() => {
    const post = Worker.prototype.postMessage
    Worker.prototype.postMessage = function (...args) {
      if (String(args[0]).startsWith('go depth')) setTimeout(() => post.apply(this, args), 170)
      else post.apply(this, args)
    }
    window.observeBadges = () => {
      cancelAnimationFrame(window.badgeFrame)
      window.badgeLog = []
      const start = performance.now()
      let previous
      function observe() {
        const visible = (node) =>
          node && Number(getComputedStyle(node).opacity) > 0 && node.getBoundingClientRect().width > 0
        const badge = document.querySelector('.board .badge')
        const icon = document.querySelector('.message .move-mark')
        const board = visible(badge) ? badge.dataset.grade : null
        const panel =
          visible(icon) && visible(document.querySelector('.message')) ? icon.dataset.grade : null
        const label = board + '/' + panel
        if (label !== previous) {
          window.badgeLog.push({ ms: Math.round(performance.now() - start), board, panel })
          previous = label
        }
        window.badgeFrame = requestAnimationFrame(observe)
      }
      observe()
    }
  })
  await page.goto(url, { timeout: 45000 })
  await page.locator('.more[data-ready=true]').waitFor({ timeout: 45000 })
  await context.setOffline(true)
  const tap = (name) => page.getByRole('button', { name, exact: true }).tap()
  const play = async (move) => {
    await page.locator('[data-square=' + move.slice(0, 2) + ']').tap()
    await page.evaluate(() => window.observeBadges())
    await page.locator('[data-square=' + move.slice(2) + ']').tap()
    await page.waitForTimeout(1170)
    const frames = await page.evaluate(() => window.badgeLog)
    console.log(engine, move, frames)
    return frames
  }
  const wrong = await play('a3a4')
  assert(!wrong.some((frame) => frame.board), 'A late grade should stay in the caption')
  const correct = await play('g4f6')
  const win = await play('d3h7')
  await tap('Choose puzzles')
  await page.getByLabel('Theme').selectOption('sacrifice')
  await page.getByRole('button', { name: /^All levels/ }).tap()
  await tap('Start puzzles')
  const sacrifice = await play('h4h2')
  for (const [frames, expected] of [
    [wrong, 'Blunder'],
    [correct, correct.at(-1).panel],
    [win, 'Best'],
    [sacrifice, 'Brilliant'],
  ]) {
    assert.ok(expected)
    assert.equal(frames.at(-1).panel, expected)
    // The previous caption stays in place while the new piece travels.
    for (const { board, panel } of frames.slice(1)) {
      if (board) assert.equal(board, expected)
      if (panel) assert.equal(panel, expected)
    }
  }
  assert.ok(win.some((f) => f.board === 'Best'))
  assert.equal(await page.locator('.board .celebration').count(), 0)
  console.log('No provisional grades in the board or move caption')
} finally {
  await browser.close()
}
