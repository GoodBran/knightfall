// Relaunch the browser process with only its own previously installed data.
// A fresh temporary user data directory ensures we never read a personal profile.
import { chromium } from 'playwright-core'
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import assert from 'node:assert/strict'

const origin = process.argv[2] ?? 'http://127.0.0.1:4207/'
const profile = mkdtempSync(join(tmpdir(), 'knightfall-test-'))
for (const offline of [false, true]) {
  const context = await chromium.launchPersistentContext(profile, {
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    offline,
    args: offline ? ['--host-resolver-rules=MAP * ~NOTFOUND'] : [],
  })
  try {
    const page = context.pages()[0]
    page.setDefaultTimeout(offline ? 12000 : 50000)
    const failures = []
    page.on('pageerror', (err) => failures.push(err.message))
    page.on('requestfailed', (req) => failures.push(req.url()))
    await page.goto(origin)
    await page.locator('.more[data-ready=true]').waitFor()
    if (!offline) {
      const release = await page.evaluate(async () => (await (await fetch('/sw.js')).text()).split('\n')[0])
      assert.equal(release, readFileSync('dist/sw.js', 'utf8').split('\n')[0])
      await page.getByRole('button', { name: 'Save puzzle', exact: true }).tap()
      await page.waitForTimeout(1000)
      console.log('Online build matches', release.slice(0, 37))
    } else {
      assert.equal(await page.evaluate(() => navigator.onLine), false)
      const cachedPage = await page.evaluate(async () => (await caches.match('/')).text())
      assert.equal(cachedPage, readFileSync('dist/index.html', 'utf8'), 'Cached HTML changed in transit')
      await page.getByRole('button', { name: 'Remove bookmark' }).waitFor()
      await page.getByRole('button', { name: 'Analyze' }).tap()
      await page.getByText('M2', { exact: true }).waitFor()
      const sizes = await page.evaluate(async () => {
        const assets = await (await caches.open((await caches.keys())[0])).keys()
        let bytes = 0
        for (const req of assets) {
          const response = await fetch(req.url)
          if (!response.ok) throw new Error('Unavailable ' + req.url)
          bytes += (await response.arrayBuffer()).byteLength
        }
        return { count: assets.length, bytes }
      })
      assert.deepEqual(failures, [])
      console.log('Cold start, saved progress, offline Stockfish, and cached assets verified', sizes)
    }
  } finally {
    await context.close()
  }
}
