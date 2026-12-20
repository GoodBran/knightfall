import { createRoot } from 'react-dom/client'
import { App } from './App'
import { deckUrl, type Puzzle } from './game'
import { primeSound } from './audio'
import { defaults, read } from './storage'
import './style.css'

const root = createRoot(document.getElementById('root')!)
const deck = fetch(deckUrl)
if (!document.hidden && read('settings', defaults).audio) primeSound()
deck
  .then(async (response) => {
    if (!response.ok) throw new Error('Puzzle deck unavailable')
    const puzzles: Puzzle[] = await response.json()
    if (!puzzles.length) throw new Error('Puzzle deck empty')
    root.render(<App deck={puzzles} />)
  })
  .catch(() => {
    root.render(
      <div className="empty startup">
        <h1>Puzzles unavailable</h1>
        <p>Connect to the internet once to save the puzzle library on this device.</p>
        <button className="primary" onClick={() => location.reload()}>
          Retry
        </button>
      </div>,
    )
  })
