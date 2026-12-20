import { chromium } from 'playwright-core'
import { mkdirSync } from 'node:fs'
import assert from 'node:assert/strict'
const url = process.argv[2] ?? 'http://127.0.0.1:4207/'
const browser = await chromium.launch()
mkdirSync('test-results/interactions', { recursive: true })
const context = await browser.newContext({
  viewport: { width: 390, height: 844 },
  hasTouch: true,
  isMobile: true,
})
const page = await context.newPage()
const touch = await context.newCDPSession(page)
const errors = []
page.on('pageerror', (e) => errors.push(e.message))
const button = (name) => page.getByRole('button', { name, exact: true })
const tap = (name) => button(name).tap()
const visibleDialog = page.locator('dialog[open]')
const snap = async (name) => {
  await page.waitForTimeout(285)
  await page.screenshot({ path: 'test-results/interactions/' + name + '.png' })
}
async function dragKnight(to, release = 'touchEnd') {
  const center = async (sq) => {
    const { x, y, width, height } = await page.locator('[data-square=' + sq + ']').boundingBox()
    return { x: x + width / 2, y: y + height / 2 }
  }
  const from = await center('g4')
  const target = await center(to)
  await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [from] })
  for (let i = 1; i <= 6; i++)
    await touch.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [
        {
          x: from.x + ((target.x - from.x) * i) / 6,
          y: from.y + ((target.y - from.y) * i) / 6,
        },
      ],
    })
  await page.locator('[data-square=' + to + '].over').waitFor()
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
  const piece = page.locator('.board .dragging')
  const held = await piece.boundingBox()
  assert(held && held.y + held.height / 2 < target.y - 15, 'dragged knight should lift clear of the finger')
  await touch.send('Input.dispatchTouchEvent', { type: release, touchPoints: [] })
  return page
    .locator('.board')
    .evaluate((el) => el.getAnimations({ subtree: true }).map((a) => [a.id, a.effect.getTiming().duration]))
}
async function dragHeader(distance) {
  const { x, y, width } = await page.locator('.sheet-head').boundingBox()
  const gesture = (type, dy) =>
    touch.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: type === 'touchEnd' ? [] : [{ x: x + width / 2, y: y + 14 + dy }],
    })
  await gesture('touchStart', 0)
  for (let i = 1; i <= 6; i++) await gesture('touchMove', (distance * i) / 6)
  await gesture('touchEnd', distance)
}
try {
  page.setDefaultTimeout(8000)
  await page.goto(url, { timeout: 45000 })
  await page.locator('.more[data-ready=true]').waitFor({ timeout: 45000 })
  await context.setOffline(true)
  await page.waitForTimeout(450)
  assert((await dragKnight('e4')).some(([name]) => name === 'return'))
  await page.waitForTimeout(230)
  await dragKnight('f6', 'touchCancel')
  assert.equal(await page.locator('.dragging,[data-square].over').count(), 0)
  assert((await dragKnight('f6')).some(([id, duration]) => id === 'travel' && duration <= 95))
  await page.locator('[data-square=f6][aria-label*="Black pawn"]').waitFor()
  await page.waitForTimeout(400)
  assert.equal(await page.locator('.motion-layer > *').count(), 0)
  console.log('Touch lift, illegal return, cancelled drag and a short settling capture passed')
  await tap('More')
  await tap('Settings')
  await page.waitForTimeout(370)
  await dragHeader(35)
  await page.waitForTimeout(200)
  assert.equal(await visibleDialog.count(), 1)
  await dragHeader(130)
  await visibleDialog.waitFor({ state: 'hidden' })
  console.log('Phone sheet short drag resets, full drag dismisses')
  await tap('More')
  await tap('Settings')
  await tap('Carbon')
  await page.keyboard.press('Escape')
  await page.reload()
  await page.locator('.board[data-theme=carbon]').waitFor()
  await snap('carbon')
  await tap('More')
  await tap('Settings')
  const colors = new Set()
  const palettes = ['Alpine', 'Carbon']
  assert.equal(await page.locator('.swatches button').count(), palettes.length)
  for (const name of palettes) {
    await tap(name)
    assert.equal(await page.locator('.swatches button[aria-pressed=true]').textContent(), name)
    const board = page.locator('.board[data-theme=' + name.toLowerCase() + ']')
    const color = await board
      .locator('.dark:not(.last)')
      .first()
      .evaluate((el) => getComputedStyle(el).backgroundColor)
    assert.notEqual(color, 'rgba(0, 0, 0, 0)')
    colors.add(color)
  }
  assert.equal(colors.size, palettes.length)
  await tap('Close')
  console.log('All board colors switch, selection restored on offline reload')
  await tap('Choose puzzles')
  await page.getByLabel('Theme').selectOption('discoveredAttack')
  await tap('Start puzzles')
  await page.getByText('Puzzle 2', { exact: true }).waitFor()
  assert.doesNotMatch(await page.locator('.message').innerText(), /Discovered attacks/)
  // Test a late session without playing 10,000 puzzles. This is a throwaway profile.
  await page.evaluate(() => {
    const key = 'knightfall.v1.session'
    const s = JSON.parse(localStorage.getItem(key))
    s.round.number = s.serial = 12751
    s.streak = 105
    s.solved = 11555
    localStorage.setItem(key, JSON.stringify(s))
  })
  await page.reload()
  await page.locator('.puzzle-title').waitFor()
  for (const [width, height] of [
    [390, 844],
    [320, 568],
    [375, 667],
    [667, 375],
    [1024, 768],
    [1440, 900],
    [320, 480],
  ]) {
    await page.setViewportSize({ width, height })
    await snap('long-' + width + 'x' + height)
    const tooWide = await page.evaluate(
      () => document.body.scrollWidth > innerWidth || document.body.scrollHeight > innerHeight,
    )
    if (tooWide) errors.push('Overflow at ' + width + 'x' + height)
  }
  console.log('Inspected long puzzle numbers and streaks without revealing the selected theme')
  await page.setViewportSize({ width: 393, height: 852 })
  await page.addStyleTag({ content: ':root{--safe-top:59px;--safe-bottom:34px}' })
  await snap('insets')
  assert.equal((await page.locator('.board').boundingBox()).width, 393)
  await tap('Analyze')
  await snap('insets-analysis')
  assert.equal((await page.locator('.board').boundingBox()).width, 393)
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
