// Recreate the reported installed iPhone view, including the bishop
// on c8, active streak, safe areas, and the device's dark appearance.
import { chromium, webkit } from 'playwright-core'
import { mkdirSync } from 'node:fs'
import assert from 'node:assert/strict'
const [origin = 'http://127.0.0.1:4207/', engine = 'webkit', stage = 'after'] = process.argv.slice(2)
const browser = await { webkit, chromium }[engine].launch()
const folder = 'test-results/phone-polish/' + stage + '-' + engine + '/'
mkdirSync(folder, { recursive: true })
try {
  const context = await browser.newContext({
    viewport: { width: 393, height: 852 },
    deviceScaleFactor: 3,
    colorScheme: 'dark',
    isMobile: true,
    hasTouch: true,
  })
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.setDefaultTimeout(9000)
  const button = (name) => page.getByRole('button', { name, exact: true })
  const tap = (name) => button(name).tap()
  const snap = async (name) => {
    await page.screenshot({ path: folder + name + '.png', scale: 'css' })
    if (name === 'dark') await page.screenshot({ path: folder + 'phone.png' })
  }
  await page.goto(origin, { timeout: 45000 })
  await page.locator('.more[data-ready=true]').waitFor({ timeout: 45000 })
  await context.setOffline(true)
  await page.evaluate(async () => {
    const deck = await (await fetch('/puzzles.json')).json()
    const s = JSON.parse(localStorage.getItem('knightfall.v1.session'))
    s.round = { ...s.round, id: deck[3][0], number: 4 }
    s.serial = 4
    s.best = s.streak = s.solved = s.attempts = s.clean = 3
    s.seen = deck.slice(0, 4).map((p) => p[0])
    localStorage.setItem('knightfall.v1.session', JSON.stringify(s))
    localStorage.setItem('knightfall.v1.time', JSON.stringify({ id: '4-' + s.round.id, seconds: 21 }))
  })
  await page.reload()
  await page.addStyleTag({ content: ':root{--safe-top:59px;--safe-bottom:34px}' })
  await page.locator('[data-square=c8].last img[src$="wb.svg"]').waitFor()
  await page.waitForTimeout(600)
  const board = page.locator('.board')
  const first = await board.boundingBox()
  assert.equal(first.width, 393)
  assert.equal(first.width, first.height)
  const inspect = () =>
    page.evaluate(() => {
      const box = (sel) => document.querySelector(sel).getBoundingClientRect()
      const style = (sel, pseudo) => getComputedStyle(document.querySelector(sel), pseudo)
      const visible = (sel) => [...document.querySelectorAll(sel)].filter((n) => n.offsetWidth)
      const files = visible('.file, .files > *')
      const h = box('.bar')
      const footer = box('.tray')
      return {
        top: box('.board').top,
        title: parseFloat(style('h1').fontSize),
        nav: h.height - parseFloat(style('.bar').paddingTop),
        iconTop: box('.bar .lucide').top,
        label: parseFloat(style('.rank').fontSize),
        themeHidden: !document.querySelector('.stats .detail'),
        untimed: !document.querySelector('.tray time'),
        singleRow: ['.headline', '.streak', '.save'].every((selector) => {
          const { top, height } = box(selector)
          return Math.abs(top + height / 2 - box('.turn-row').top - box('.turn-row').height / 2) < 1
        }),
        spaced:
          box('.headline h2').right < box('.streak').left && box('.streak').right <= box('.save').left,
        files: files.map((n) => n.textContent).join(''),
        fileTop: files[0]?.getBoundingClientRect().top,
        boardEnd: box('.board').bottom,
        toolbar: box('.actions').height,
        minTap: Math.min(
          ...visible('.bar button,.actions button,.save').map((el) =>
            Math.min(el.offsetHeight, el.offsetWidth),
          ),
        ),
        footerEnd: footer.bottom - parseFloat(style('.tray', '::before').bottom),
        screen: innerHeight,
        clipped: document.body.scrollWidth > innerWidth || document.body.scrollHeight > innerHeight,
        blur: style('.bar button').backdropFilter || style('.bar button').webkitBackdropFilter || 'none',
        logo: document.querySelector('.bar svg.brand-mark')?.getBBox().width,
      }
    })
  const report = await inspect()
  console.log(engine, stage, report)
  await snap('dark')
  if (stage !== 'before') {
    assert.equal(await page.locator('.stats .streak strong').innerText(), '3')
    assert.equal(await page.locator('.puzzle-title .streak').count(), 0)
    const fire = page.locator('.stats .streak .fire')
    assert.equal(await fire.locator('path').count(), 3)
    assert.equal((await fire.boundingBox()).width, 18)
    assert.equal(await page.locator('.rating').count(), 0)
    assert.equal(await page.locator('.turn-row button').count(), 1)
    assert(await button('Save puzzle').isVisible())
    const checkEdge = async (selector) => {
      const result = await page.evaluate((selector) => {
        const el = document.querySelector(selector)
        const rect = el.getBoundingClientRect()
        const style = getComputedStyle(el)
        return {
          covers:
            rect.top === 0 &&
            rect.left === 0 &&
            rect.right === innerWidth &&
            el.contains(document.elementFromPoint(innerWidth / 2, 4)),
          fixed: style.position === 'fixed',
          solid:
            style.backgroundColor === getComputedStyle(document.documentElement).backgroundColor &&
            style.opacity === '1',
          sharp: [el, ...el.querySelectorAll('button,b')].every((node) => {
            const s = getComputedStyle(node)
            return s.filter === 'none' && (s.backdropFilter || s.webkitBackdropFilter || 'none') === 'none'
          }),
        }
      }, selector)
      assert.deepEqual(result, { covers: true, fixed: true, solid: true, sharp: true })
    }
    await checkEdge('.bar')
    assert(report.iconTop >= 104)
    assert.equal(await button('More').evaluate((b) => getComputedStyle(b).boxShadow), 'none')
    assert.equal(report.files, 'hgfedcba')
    assert(report.fileTop >= report.boardEnd)
    assert(report.label >= 10)
    assert(report.themeHidden)
    assert(report.untimed && report.singleRow && report.spaced)
    assert(report.logo > 70)
    assert(report.nav <= 56 && report.title <= 33 && report.top < 230)
    assert(report.toolbar <= 60 && report.minTap >= 44)
    assert(!report.clipped && Math.abs(report.footerEnd - report.screen) < 1)
    assert.equal(report.blur, 'none')
    await page.emulateMedia({ colorScheme: 'light' })
    await page.locator('html[data-appearance=light]').waitFor()
    await checkEdge('.bar')
    await snap('light')
    // A status bar outside the layout viewport reports a zero top inset.
    const flush = await page.addStyleTag({ content: ':root{--safe-top:0px}' })
    await page.setViewportSize({ width: 393, height: 793 })
    await checkEdge('.bar')
    assert.equal((await board.boundingBox()).y, first.y - 59)
    await snap('flush')
    await flush.evaluate((el) => el.remove())
    await page.setViewportSize({ width: 393, height: 852 })
    await page.emulateMedia({ colorScheme: 'dark' })
    await tap('Analyze')
    await page.locator('[data-evaluation]').waitFor()
    await checkEdge('.analysis-banner')
    assert.deepEqual(await board.boundingBox(), first)
    await tap('Flip board')
    assert.equal(await page.locator('.files').textContent(), 'abcdefgh')
    await page.waitForFunction(() => document.querySelector('[data-evaluation]')?.textContent !== '…')
    await snap('flipped')
    await tap('Back to puzzle')
    await tap('More')
    await tap('Settings')
    await page.getByRole('switch', { name: 'Board coordinates' }).tap()
    await tap('Close')
    await page.locator('dialog[open]').waitFor({ state: 'hidden' })
    assert.equal(await page.locator('.file,.files,.rank').count(), 0)
    assert.deepEqual(await board.boundingBox(), first)
    assert.deepEqual(errors, [])
    console.log('Passed offline phone view, safe area, toolbar, board flip and hidden coordinates')
  }
} finally {
  await browser.close()
}
