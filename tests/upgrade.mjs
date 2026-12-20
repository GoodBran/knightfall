// Host two successive releases on the same loopback origin. Start with a
// fresh browser profile, keep the old tab open during update, then go offline.
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { createServer } from 'node:http'
import { join, extname } from 'node:path'
import { once } from 'node:events'
import { chromium, webkit } from 'playwright-core'

const [previous, browserName = 'chromium'] = process.argv.slice(2)
if (!previous) throw Error('Pass the path to the previous dist directory')
const mime = {
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.html': 'text/html',
  '.wasm': 'application/wasm',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.json': 'application/json',
  '.wav': 'audio/wav',
  '.webmanifest': 'application/manifest+json',
  '.woff2': 'font/woff2',
}
function release(dir) {
  const assets = new Map()
  for (const f of readdirSync(dir, { recursive: true, withFileTypes: true })) {
    if (!f.isFile()) continue
    const path = join(f.parentPath, f.name)
    assets.set(path.slice(dir.length), readFileSync(path))
  }
  return assets
}
const old = release(previous.replace(/\/$/, ''))
const current = release('dist')
assert(old.has('/sw.js') && !old.get('/sw.js').equals(current.get('/sw.js')))
let files = old
const server = createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost').pathname
  const path = url === '/' ? '/index.html' : url
  const data = files.get(path)
  res.writeHead(data ? 200 : 404, {
    'Cache-Control': 'no-store',
    'Content-Type': mime[extname(path)] || 'text/plain',
  })
  res.end(data)
})
server.listen(0, '127.0.0.1')
await once(server, 'listening')
const origin = 'http://127.0.0.1:' + server.address().port + '/'
let browser
try {
  browser = await { chromium, webkit }[browserName].launch()
  const context = await browser.newContext({
    viewport: { width: 393, height: 852 },
    isMobile: true,
    hasTouch: true,
  })
  context.setDefaultTimeout(12000)
  const errors = []
  context.on('page', (page) => page.on('pageerror', (err) => errors.push(err.message)))
  const first = await context.newPage()
  await first.goto(origin)
  await first.locator('header [data-ready=true]').waitFor()
  await first.getByRole('button', { name: 'More', exact: true }).tap()
  await first.getByRole('button', { name: 'Settings', exact: true }).tap()
  await first.locator('.swatches button').first().waitFor()
  const option = first.getByRole('button', { name: process.argv[4] ?? 'Ocean', exact: true })
  if (await option.count()) await option.tap()
  await first.getByRole('button', { name: 'Close', exact: true }).tap()
  await first.getByRole('button', { name: 'Save puzzle', exact: true }).tap()
  await first.locator('[data-square=g4]').tap()
  await first.locator('[data-square=f6]').tap()
  await first.locator('[data-square=f6][aria-label*="Black pawn"]').waitFor()
  const initial = await first.evaluate(() => ({
    session: localStorage.getItem('knightfall.v1.session'),
    theme: document.querySelector('.board').dataset.theme,
  }))
  assert(initial.session)
  const cacheKey = async (page) =>
    page.evaluate(async () => (await caches.keys()).filter((k) => k.startsWith('knightfall-')))
  const [before] = await cacheKey(first)
  files = current
  await first.reload()
  const registration = await first.evaluateHandle(() => navigator.serviceWorker.ready)
  await first.waitForFunction((reg) => reg.waiting?.state === 'installed', registration)
  assert.equal((await cacheKey(first)).length, 2)
  await first.close()
  const next = await context.newPage()
  await context.setOffline(true)
  await next.goto(origin)
  await next.locator('.more[data-ready=true]').waitFor()
  const versions = await cacheKey(next)
  assert.equal(versions.length, 1)
  assert.notEqual(versions[0], before)
  assert.equal(await next.evaluate(() => localStorage.getItem('knightfall.v1.session')), initial.session)
  const expected = initial.theme === 'carbon' ? 'carbon' : 'alpine'
  assert.equal(await next.locator('.board').getAttribute('data-theme'), expected)
  assert.equal(
    await next.evaluate(() => JSON.parse(localStorage['knightfall.v1.settings']).theme),
    expected,
  )
  assert.equal(await next.locator('.puzzle-title .rating').count(), 0)
  await next.getByRole('button', { name: 'Remove bookmark' }).waitFor()
  await next.locator('[data-square=f6][aria-label*="Black pawn"]').waitFor()
  await next.getByRole('button', { name: 'Analyze', exact: true }).tap()
  assert(await next.getByRole('switch', { name: 'Auto reply' }).isChecked())
  await next.getByText('M1', { exact: true }).first().waitFor()
  assert.deepEqual(errors, [])
  console.log(
    browserName,
    before,
    '→',
    versions[0],
    'offline upgrade restored progress, bookmark and engine. Board style',
    initial.theme,
    '→',
    expected,
  )
} finally {
  await browser?.close()
  server.close()
}
