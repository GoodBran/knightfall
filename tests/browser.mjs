// Exercise a fresh install. No browser profile, backend, or test-only app hooks.
import { chromium, webkit } from 'playwright-core'
import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
const url = process.argv[2] ?? 'http://127.0.0.1:4207/'
const name = process.argv[3] ?? 'chromium'
const browser = await { chromium, webkit }[name].launch()
const context = await browser.newContext({
  viewport: { width: 393, height: 852 },
  deviceScaleFactor: 2,
  isMobile: true,
  hasTouch: true,
})
const errors = []
let page
async function launch() {
  page = await context.newPage()
  page.setDefaultTimeout(10000)
  page.on('pageerror', (e) => {
    console.error(e)
    errors.push(String(e))
  })
  page.on('console', (msg) => {
    if (msg.type() === 'error') console.error(msg.text().slice(0, 240))
  })
  await page.goto(url, { timeout: 45000, waitUntil: 'domcontentloaded' })
  await page.locator('.board').waitFor({ timeout: 45000 })
  await page.locator('.more[data-ready=true]').waitFor({ timeout: 45000 })
}
const exact = (name) => page.getByRole('button', { name, exact: true })
const btn = (name) => exact(name).tap()
const cell = (name) => page.locator('[data-square="' + name + '"]')
const expectText = (text) => page.getByText(text, { exact: true }).first().waitFor()
const square = async (name) => cell(name).tap()
async function play(lan) {
  await square(lan.slice(0, 2))
  await square(lan.slice(2))
}
async function screenshot(file) {
  await page.screenshot({
    path: 'test-results/test-' + name + '-' + file + '.png',
    scale: 'css',
    fullPage: true,
  })
}
async function evaluate() {
  await page.waitForFunction(
    () =>
      document.querySelector('[data-evaluation]')?.textContent !== '…' &&
      !document.querySelector('.grade-line')?.textContent.includes('Evaluating'),
  )
  const info = await page.locator('.eval').innerText()
  const grade = await page.locator('.verdict').innerText()
  console.log(info.replaceAll('\n', ' '), grade.replaceAll('\n', ' '))
  return grade
}
mkdirSync('test-results', { recursive: true })
try {
  console.log('Installing', url, name)
  await launch()
  const cache = await page.evaluate(async () => {
    const keys = await caches.keys()
    const entries = await (await caches.open(keys[0])).keys()
    return entries.map((r) => new URL(r.url).pathname)
  })
  for (const piece of [
    '/',
    '/puzzles.json',
    '/audio/take.wav',
    '/pieces/wn.svg',
    '/knight.svg',
    '/apple-touch-icon.png',
    '/icon-maskable.png',
  ])
    assert(cache.includes(piece), piece + ' is missing')
  assert(cache.some((path) => path.endsWith('.wasm')))
  console.log('Ready, cached', cache.length, 'entries')
  await page.locator('.board[data-theme=alpine]').waitFor()
  assert.doesNotMatch(await page.locator('.message').innerText(), /Mixed tactics/)
  assert.equal(await page.locator('.tray time').count(), 0)
  await btn('More')
  await exact('Offline ready').waitFor()
  await btn('Saved puzzles')
  await expectText('No saved puzzles yet')
  assert.equal(await exact('Back to puzzle').count(), 0)
  assert.equal(await page.locator('.sheet-head h2:focus').count(), 1)
  const closeSize = await exact('Close').evaluate((el) => [el.offsetWidth, el.offsetHeight])
  assert.deepEqual(closeSize, [44, 44])
  if (name === 'chromium') {
    await page.keyboard.press('Tab')
    assert(await exact('Close').evaluate((el) => el.matches(':focus-visible')))
    await page.keyboard.press('Enter')
  } else {
    await btn('Close')
  }
  await btn('More')
  await btn('Dark')
  await page.locator('html[data-appearance=dark]').waitFor()
  await btn('Close')
  await btn('Save puzzle')
  await page.close()
  await context.setOffline(true)
  await launch()
  assert.equal(await page.evaluate(() => navigator.onLine), false)
  await exact('Remove bookmark').waitFor()
  await page.locator('html[data-appearance=dark]').waitFor()
  await screenshot('dark')
  await btn('More')
  await btn('System')
  await btn('Close')
  await page.emulateMedia({ colorScheme: 'light' })
  await page.locator('html[data-appearance=light]').waitFor()
  await page.waitForTimeout(450)
  await screenshot('offline')
  console.log('Reopened offline with saved puzzle')
  await square('g4')
  await page.locator('[data-square="f6"].capture').waitFor()
  await square('f6')
  await page.locator('[data-square=f6][aria-label*="Black pawn"]').waitFor()
  await expectText('White to move')
  await page
    .locator('.stats .detail')
    .filter({ hasText: /Nxf6\+ · (Best|Great|Brilliant)/ })
    .waitFor()
  await page.waitForTimeout(250)
  await page.reload()
  await page.locator('[data-square=f6][aria-label*="Black pawn"]').waitFor()
  await expectText('White to move')
  await page
    .locator('.stats .detail')
    .filter({ hasText: /Nxf6\+ · (Best|Great|Brilliant)/ })
    .waitFor()
  assert.match(await cell('f6').getAttribute('aria-label'), /Black pawn/)
  await play('d3h7')
  await expectText('Puzzle solved')
  await page.waitForTimeout(550)
  await screenshot('solved')
  assert.equal(await page.locator('.streak strong').textContent(), '1')
  console.log('Offline puzzle completed and resumed after mid-line reload')
  await btn('Analyze')
  const autoReply = page.getByRole('switch', { name: 'Auto reply' })
  assert(await autoReply.isChecked())
  await autoReply.tap()
  await evaluate()
  assert.equal(await page.locator('[data-evaluation]').textContent(), 'M2')
  await btn('Next move')
  assert.match(await evaluate(), /Best|Great/)
  await btn('Previous move')
  await play('a3a4')
  assert.match(await evaluate(), /Blunder[\s\S]*Try Nxf6/)
  await page.waitForTimeout(400)
  await screenshot('blunder')
  assert.equal(await cell('a4').getAttribute('data-grade'), 'Blunder')
  await page.locator('.grade-title').tap()
  await page.locator('dialog .grade-guide [data-grade=Blunder][aria-current=true]').waitFor()
  assert.equal(await page.locator('dialog .grade-guide>div').count(), 9)
  await page.waitForTimeout(250)
  await screenshot('grades')
  await btn('Close')
  await btn('Try Nxf6+')
  assert.match(await evaluate(), /Great|Best/)
  assert.match(await cell('f6').getAttribute('aria-label'), /White knight/)
  await page.waitForTimeout(400)
  await screenshot('compare')
  await btn('Return to a4')
  assert.match(await evaluate(), /Blunder/)
  await btn('Retry')
  await evaluate()
  await page.getByRole('button', { name: /Play best line/ }).tap()
  assert.match(await evaluate(), /Great|Best/)
  await btn('Return to start')
  await btn('Flip board')
  assert.equal(await page.locator('.board>[data-square]').first().getAttribute('data-square'), 'h1')
  await btn('Reset')
  await btn('Solution')
  await btn('Last position')
  await expectText('Checkmate')
  await evaluate()
  await btn('Back to puzzle')
  await btn('Next puzzle')
  await expectText('Puzzle 2')
  await btn('Get a hint')
  await page.locator('.board .hint').waitFor()
  await btn('Show move')
  await page.locator('.arrow').waitFor()
  await btn('Show solution')
  await expectText('Solution shown')
  await btn('Next puzzle')
  await btn('More')
  await btn('Saved puzzles')
  assert.doesNotMatch(await page.locator('.library-row').first().textContent(), /Medium|1253/)
  await page.locator('.library-row button').first().tap()
  await expectText('Review 1')
  assert.equal(await page.locator('.rating').count(), 0)
  await btn('Return to active puzzle')
  await expectText('Puzzle 3')
  await btn('Choose puzzles')
  await page.getByLabel('Theme').selectOption('fork')
  await page.getByRole('button', { name: /^Medium/ }).tap()
  await page.waitForTimeout(300)
  await screenshot('filters')
  await btn('Start puzzles')
  await expectText('Puzzle 4')
  assert.doesNotMatch(await page.locator('.message').innerText(), /Forks/)
  await btn('Choose puzzles')
  assert.equal(await page.getByLabel('Theme').inputValue(), 'fork')
  await btn('Close')
  assert.equal(await page.locator('.rating').count(), 0)
  await btn('Skip')
  await expectText('Puzzle 5')
  await btn('More')
  await btn('Statistics')
  await page.waitForTimeout(300)
  assert.doesNotMatch(await page.locator('.library-row').first().textContent(), /Medium/)
  await screenshot('stats')
  await btn('Close')
  await btn('More')
  await btn('Settings')
  assert.equal(await page.getByRole('switch', { name: 'Show puzzle timer' }).count(), 0)
  const ratings = () => page.getByRole('switch', { name: 'Show difficulty and rating' })
  assert.equal(await ratings().isChecked(), false)
  await ratings().tap()
  await btn('Carbon')
  await page.getByText('Sound effects').tap()
  await btn('Close')
  await page.reload()
  await page.locator('.board[data-theme=carbon]').waitFor()
  assert.match(await page.locator('.rating').textContent(), /Medium.*Rating \d+/)
  await btn('More')
  await btn('Settings')
  assert.equal(await ratings().isChecked(), true)
  await ratings().tap()
  await btn('Close')
  assert.equal(await page.locator('.rating').count(), 0)
  await btn('More')
  assert.equal(await page.getByRole('switch', { name: 'Sound effects' }).isChecked(), false)
  await btn('Close')
  console.log('Offline filters, replay, hint flow and preferences passed')
  await btn('Choose puzzles')
  await page.getByLabel('Theme').selectOption('sacrifice')
  await page.getByRole('button', { name: /^All levels/ }).tap()
  await btn('Start puzzles')
  await expectText('Puzzle 6')
  assert.doesNotMatch(await page.locator('.message').innerText(), /Sacrifices/)
  await play('h4h2')
  await page.locator('.turn-row[data-grade="Brilliant"]').waitFor()
  await btn('Analyze')
  await btn('Previous move')
  assert.match(await evaluate(), /Brilliant/)
  await page.locator('[data-square="h2"][data-grade="Brilliant"]').waitFor()
  await page.waitForTimeout(350)
  await screenshot('brilliant')
  console.log('Black queen sacrifice and on-board Brilliant verified offline')
  assert.deepEqual(errors, [])
} catch (e) {
  console.error(
    (
      await page
        .locator('body')
        .innerText()
        .catch(() => '')
    ).slice(-650),
  )
  await screenshot('failure').catch(() => {})
  throw e
} finally {
  await browser.close()
}
