// Exercise the same file flow a player uses between two independent installs.
import { chromium, webkit } from 'playwright-core'
import { strict as assert } from 'node:assert'
import { mkdirSync, readFileSync } from 'node:fs'
const [from = 'http://127.0.0.1:4207/', to = from, type = 'chromium'] = process.argv.slice(2)
const browser = await { chromium, webkit }[type].launch()
mkdirSync('test-results/transfer', { recursive: true })
const issues = []
async function open(url) {
  const ctx = await browser.newContext({
    viewport: { width: 393, height: 852 },
    hasTouch: true,
    isMobile: true,
    acceptDownloads: true,
  })
  const page = await ctx.newPage()
  page.setDefaultTimeout(8000)
  page.on('pageerror', (e) => issues.push(e.message))
  await page.goto(url, { timeout: 45000 })
  await page.locator('.more[data-ready=true]').waitFor({ timeout: 45000 })
  await ctx.setOffline(true)
  const tap = (name) => page.getByRole('button', { name, exact: true }).tap()
  const transfer = async () => {
    await tap('More')
    await tap('Settings')
    await tap('Transfer progress')
    await page.waitForTimeout(350)
  }
  return { ctx, page, tap, transfer }
}
try {
  const original = await open(from)
  await original.tap('Save puzzle')
  const sq = async (sq) => original.page.locator('[data-square=' + sq + ']').tap()
  await sq('g4')
  await sq('f6')
  await original.page.locator('[data-square=f6][aria-label*="Black pawn"]').waitFor()
  await original.transfer()
  const download = original.page.waitForEvent('download')
  await original.tap('Save progress file')
  const bytes = readFileSync(await (await download).path())
  assert.equal(JSON.parse(bytes).session.saved.length, 1)
  await original.ctx.close()
  const { page, tap, transfer } = await open(to)
  await transfer()
  await page.screenshot({ path: 'test-results/transfer/' + type + '.png' })
  const file = page.locator('input[type=file]')
  const send = (buffer) =>
    file.setInputFiles({ name: 'Knightfall.json', mimeType: 'application/json', buffer })
  await send(Buffer.from('{}'))
  await page.getByRole('alert').waitFor()
  await send(bytes)
  await page.getByText('Replace progress', { exact: true }).waitFor()
  await page.screenshot({ path: 'test-results/transfer/' + type + '-preview.png' })
  await tap('Cancel')
  assert.equal(await page.evaluate(() => JSON.parse(localStorage['knightfall.v1.session']).saved.length), 0)
  await send(bytes)
  await tap('Replace progress')
  await page.getByRole('button', { name: 'Remove bookmark' }).waitFor()
  await page.locator('[data-square=f6][aria-label*="Black pawn"]').waitFor()
  const icons = await page.evaluate(async () => {
    const links = [...document.querySelectorAll('link[rel=apple-touch-icon]')].map((l) => [
      l.href,
      l.sizes.value,
    ])
    const manifest = await (await fetch(document.querySelector('link[rel=manifest]').href)).json()
    for (const icon of manifest.icons) links.push([icon.src, icon.sizes])
    return Promise.all(
      links.map(async ([src, sizes]) => {
        const img = new Image()
        img.src = src
        await img.decode()
        return [sizes, img.naturalWidth + 'x' + img.naturalHeight]
      }),
    )
  })
  assert.equal(icons.length, 6)
  assert(icons.every(([a, b]) => a === b))
  assert.deepEqual(issues, [])
  console.log(
    type,
    'offline files, cancellation, bookmark, partial position and six launcher icons passed',
    icons.map(([size]) => size),
  )
} finally {
  await browser.close()
}
