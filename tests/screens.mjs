import { chromium, webkit } from 'playwright-core'
import { mkdirSync } from 'node:fs'
import assert from 'node:assert/strict'
mkdirSync('test-results', { recursive: true })
const type = process.argv[2] ?? 'chromium'
const browser = await { chromium, webkit }[type].launch()
const url = process.argv[3] ?? 'http://127.0.0.1:4207/'
const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 })
const page = await context.newPage()
page.on('pageerror', (e) => console.error(e))
page.on('console', (msg) => {
  if (msg.type() === 'error' || msg.type() === 'warning') console.error(msg.text().slice(0, 200))
})
await page.goto(url)
await page.waitForSelector('[data-square=g4]')
await page.waitForTimeout(950)
const problems = []
const sizes = new Map()
async function snap(mode) {
  for (const [width, height] of [
    [1440, 900],
    [1280, 720],
    [1024, 768],
    [912, 1368],
    [820, 1180],
    [768, 1024],
    [430, 932],
    [393, 852],
    [390, 844],
    [375, 812],
    [360, 800],
    [412, 732],
    [375, 667],
    [320, 568],
    [896, 414],
    [844, 390],
    [667, 375],
    [568, 320],
    [1024, 600],
    [1366, 768],
    [1920, 1080],
    [2560, 1440],
    [1180, 820],
    [1024, 1366],
    [900, 600],
    [740, 360],
    [360, 640],
    [414, 650],
    [430, 713],
    [393, 759],
    [540, 720],
    [640, 480],
    [700, 700],
    [1024, 1025],
    [430, 630],
    [320, 480],
    [800, 600],
    [390, 670],
    [360, 641],
    [896, 390],
  ]) {
    await page.setViewportSize({ width, height })
    await page.waitForTimeout(55)
    const stats = await page.evaluate(() => {
      const rect = (sel) => document.querySelector(sel)?.getBoundingClientRect()
      const b = rect('.board')
      const tail = rect('.actions') ?? rect('.analysis-panel .pair')
      return [
        document.body.scrollWidth - innerWidth,
        document.body.scrollHeight - innerHeight,
        Math.round(b.width),
        Math.round(b.y),
        Math.round(tail?.bottom),
        document.querySelector('.more')?.title,
      ]
    })
    console.log(mode, width + 'x' + height, ...stats)
    const key = width + 'x' + height
    if (mode === 'solve') sizes.set(key, stats.slice(2, 4).join())
    const status = await page.evaluate(() => {
      const board = document.querySelector('.board').getBoundingClientRect()
      return [...document.querySelectorAll('button:not(.board button):not(.history button)')]
        .filter((b) => {
          const r = b.getBoundingClientRect()
          const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)
          return (
            r.width &&
            (r.width < 25 ||
              !b.contains(top) ||
              r.top < -0.5 ||
              r.bottom > innerHeight + 0.5 ||
              r.left < -0.5 ||
              r.right > innerWidth + 0.5 ||
              (r.top < board.bottom - 0.5 &&
                r.bottom > board.top + 0.5 &&
                r.left < board.right - 0.5 &&
                r.right > board.left + 0.5))
          )
        })
        .map((b) => b.ariaLabel || b.textContent)
    })
    if (
      (height - width >= 160 && stats[2] !== width) ||
      stats[0] ||
      stats[1] ||
      status.length ||
      sizes.get(key) !== stats.slice(2, 4).join()
    )
      problems.push([mode, key, stats, status])
    await page.screenshot({
      path: 'test-results/' + type + '-' + mode + '-' + width + 'x' + height + '.png',
      fullPage: true,
    })
  }
}
try {
  await snap('solve')
  await page.getByRole('button', { name: 'Analyze' }).click()
  await page.waitForFunction(() => document.querySelector('[data-evaluation]')?.textContent !== '…', null, {
    timeout: 8000,
  })
  await snap('explore')
  await page.locator('[data-square=a3]').click()
  await page.locator('[data-square=a4]').click()
  await page.locator('.grade').waitFor()
  await page.waitForTimeout(450)
  await snap('review')
  if (problems.length) console.error('Clipped', JSON.stringify(problems))
  assert.equal(problems.length, 0)
} finally {
  await browser.close()
}
