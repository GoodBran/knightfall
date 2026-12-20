import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync, readdirSync } from 'node:fs'
const read = (file) => readFileSync(file, 'utf8')
const licenses = [
  'stockfish/Copying.txt',
  'chess.js/LICENSE',
  '@fontsource-variable/dm-sans/LICENSE',
  'react/LICENSE',
  'react-dom/LICENSE',
  'lucide-react/LICENSE',
  'scheduler/LICENSE',
]
writeFileSync(
  'dist/licenses.txt',
  [read('CREDITS.md'), ...licenses.map((pkg) => pkg + '\n\n' + read('node_modules/' + pkg))].join('\n\n'),
)
const files = readdirSync('dist', { recursive: true, withFileTypes: true })
  .filter((f) => f.isFile() && !['_headers', 'sw.js'].includes(f.name))
  .map((f) => f.parentPath + '/' + f.name)
  .sort()
const source = read('scripts/service-worker.js')
// Delivery headers affect the HTML and policy stored by the service worker.
const hash = createHash('sha256').update(source).update(readFileSync('dist/_headers'))
const paths = files.map((file) => {
  hash.update(file).update(readFileSync(file))
  return file === 'dist/index.html' ? '/' : file.slice(4)
})
if (!paths.includes('/') || !paths.some((path) => path.endsWith('.wasm')))
  throw Error('Missing app or engine')
const cache = 'knightfall-' + hash.digest('hex').slice(0, 12)
writeFileSync(
  'dist/sw.js',
  'const CACHE=' + JSON.stringify(cache) + ', URLS=' + JSON.stringify(paths) + '\n' + source,
)
console.log('Offline cache', cache, 'with', paths.length, 'files')
