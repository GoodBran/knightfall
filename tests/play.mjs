import { chromium } from 'playwright-core'
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'

const url = process.argv[2] ?? 'http://127.0.0.1:4207/'
const deck = JSON.parse(readFileSync('public/puzzles.json'))
const browser = await chromium.launch()
const context = await browser.newContext({ viewport: { width: 1280, height: 720 } })
const page = await context.newPage()
const errors = []
page.on('pageerror', (err) => errors.push(String(err)))
page.setDefaultTimeout(8000)
const square = (s) => page.locator('[data-square="' + s + '"]')
const button = (name) => page.getByRole('button', { name, exact: true })
const drag = async (from, to) => {
  const a = await square(from).boundingBox()
  const b = await square(to).boundingBox()
  await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2)
  await page.mouse.down()
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 5 })
  await page.mouse.up()
}

try {
  await page.goto(url)
  await page.locator('.more[data-ready=true]').waitFor({ timeout: 40000 })
  await context.setOffline(true)
  await drag('a3', 'a4')
  await page.getByText('Try again').waitFor()
  await page.locator('.turn-row[data-grade=Blunder]').waitFor()
  await button('Analyze').click()
  await page.getByText('Blunder', { exact: false }).waitFor()
  await page.keyboard.press('Escape')
  await page.getByText('Try again').waitFor()
  await drag('g4', 'f6')
  await page.locator('[data-square=f6][aria-label*="Black pawn"]').waitFor()
  await square('d3').focus()
  for (const key of [
    'Enter',
    'ArrowUp',
    'ArrowUp',
    'ArrowUp',
    'ArrowUp',
    'ArrowRight',
    'ArrowRight',
    'ArrowRight',
    'ArrowRight',
    'Enter',
  ])
    await page.keyboard.press(key)
  await page.getByText('Puzzle solved').waitFor()
  assert.equal(await page.locator('.streak strong').textContent(), '0')
  console.log('Wrong move, review, drag recovery, keyboard checkmate passed')
  await button('More').click()
  await button('Settings').click()
  await page.getByText('Piece animations').click()
  await button('Close').click()
  for (let i = 1; i <= 20; i++) {
    await button('Next puzzle').click()
    await page.getByText('Puzzle ' + (i + 1), { exact: true }).waitFor()
    const [, , line] = deck[i]
    const human = line.split(' ').filter((_, idx) => idx % 2 === 1)
    for (const m of human) {
      await page.locator('.board>button[aria-disabled=false]').first().waitFor()
      const from = m.slice(0, 2)
      const dest = m.slice(2, 4)
      await square(from).click()
      await square(dest).click()
      if (m.length > 4) await button({ q: 'queen', r: 'rook', n: 'knight', b: 'bishop' }[m[4]]).click()
    }
    await page.getByText('Puzzle solved').waitFor()
    assert.equal(await page.locator('.streak strong').textContent(), String(i))
    if (i % 5 === 0) console.log('Solved', i, 'more offline')
  }
  await button('Next puzzle').click()
  await button('Choose puzzles').click()
  await page.getByLabel('Theme').selectOption('promotion')
  await button('Start puzzles').click()
  const demo = deck.slice(21).find((row) => row[4].includes('promotion'))
  for (const m of demo[2].split(' ').filter((_, i) => i % 2 === 1)) {
    await page.locator('.board>button[aria-disabled=false]').first().waitFor()
    await square(m.slice(0, 2)).click()
    await square(m.slice(2, 4)).click()
    if (m.length > 4) await button({ q: 'queen', r: 'rook', n: 'knight', b: 'bishop' }[m[4]]).click()
  }
  await page.getByText('Puzzle solved').waitFor()
  assert.deepEqual(errors, [])
  console.log('Promotion puzzle passed', demo[2])
  await button('More').click()
  await button('Settings').click()
  await page.getByText('Automatically start next puzzle').click()
  await button('Close').click()
  await button('Save puzzle').click()
  await page.getByText('Puzzle 24', { exact: true }).waitFor()
  await button('More').click()
  await button('Saved puzzles').click()
  await page.getByText('Puzzle #23', { exact: true }).waitFor()
  console.log('Automatic advance preserved a last-second bookmark')
} catch (err) {
  console.error((await page.locator('body').innerText()).slice(-700), errors)
  throw err
} finally {
  await browser.close()
}
