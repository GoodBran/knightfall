# Knightfall guide

[Play Knightfall](https://knightfall.goodbran.com/) · [README](../README.md)

A mobile chess tactics game with 30,000 positions, local Stockfish 19 Lite analysis, and browser storage. The game needs no account, API key, or server-side chess service.

## Before a flight

1. Open the game in Safari or Chrome while online. For a full-screen board, add it to the Home Screen or install it from the browser menu.
2. Open the installed app while connected. Tap **More** (•••) and wait for **Offline ready**. This checks all the files needed for offline play.
3. Turn on airplane mode, close and reopen the app, then try **Analyze**. Keep using the same app or browser profile. Private browsing, clearing website data, and storage eviction can remove offline data.

To pick up an update, launch Knightfall online and give it time to download the new version. Close all Knightfall windows, reopen the installed app and check **More** again. Keep the existing install and site data to preserve progress.

## Move to the new address

The [previous address](https://knightfall-puzzles.brancraft.workers.dev/) stays active for existing installs. Each address or Home Screen installation has its own storage. In the copy with your progress, go to **More → Settings → Transfer progress → Save progress file**. In the new install, open **More → Settings → Transfer progress → Load progress file**. Review the puzzle number, bookmarks and stats before confirming. This replaces progress in the destination and keeps its settings. The file stays on your device unless you choose to share it.

## Play

- The first highlighted move belongs to the opponent. Play from the bottom by tapping a piece and its destination or dragging. A keyboard can use the arrow keys and Enter. The opponent replies automatically.
- The opponent’s opening move plays automatically. Browsers can block the first sound until a tap. Turn sound on or off in **More**.
- Puzzle difficulty and rating start hidden. Turn on **More → Settings → Show difficulty and rating** to see them in play, saved puzzles and recent results. Stockfish's position score is always available in analysis.
- Touch feedback is independent of audio. Browsers with vibration support use short pulses for moves, captures, checks, mistakes and solves. A supported iPhone can give the system tick on direct square taps. The device and its system settings determine whether you feel it. Toggle **Vibration** or **Board tap feedback** in Settings.
- New installs start with Alpine. Choose from nine palettes in **More → Settings → Board color**. Alpine, Carbon, Baltic, Cognac, Fig and Ocean adjust to light and dark mode. Existing installs keep their saved board. Choose **System**, **Light** or **Dark** in **More**. Saved and recent puzzles show the starting board from the solver’s side.
- Tap the grid at the top left for themes and difficulty. Use **More** to open saved puzzles, statistics and settings. The deck has 6,000 puzzles per difficulty. Unseen puzzles come first in each filter.
- Hints show the piece, then the move. **Solution** plays out the rest of the line. Any legal checkmate also solves a puzzle.
- **Analyze** starts with **Auto reply** on. Stockfish answers each move you play and can respond to a wrong move you bring into analysis. It runs offline. Your grade stays visible while the evaluation and best line follow the resulting position. Turn off **Auto reply** to play both sides. The device remembers your choice.
- Use the arrows to step through a line, then play a different move to branch. Reviewing history, comparing suggestions and loading **Solution** leave the engine paused until you play. The eye icon hides or shows the best move. Escape returns to the original puzzle. The board uses arrow keys to navigate when focused.
- The score favors White when positive and Black when negative. M indicates a forced mate. Evaluations come from a single-threaded WebAssembly worker capped at depth 15 or 110,000 nodes per position. The engine compares two candidate lines. Limited searches can miss tactics.
- Select a move grade for the icon guide. **Try** plays the stronger move and **Return** restores your variation. **Retry** goes back to the position before your move, including when Stockfish has replied. Tap **Best line** to load the engine continuation, then step through it.
- Knightfall estimates the change in winning chances for the moving side. A strong sacrifice can earn Brilliant. A clear gap between the best two moves can earn Great. A Miss gives up a winning advantage for an approximately equal position. The [Chess.com move guide](https://support.chess.com/en/articles/8572705-how-are-moves-classified-what-is-a-blunder-or-brilliant-etc) inspired the categories. Knightfall confirms correct moves immediately. Each badge appears once the on-device evaluation finishes. Checkmate earns Best immediately. The solution line and legal mates determine completion independently of these estimates.
- The small flame below the board counts consecutive first-try solves. It appears after your first win and makes room for hints and retry messages. A wrong move, hint or analysis before finishing makes the solve assisted. An assisted finish, skip or reveal ends the streak. Saved and recent puzzles open as unscored practice and preserve the active round.
- A completion ring appears beside the puzzle title and leaves the final position visible. Streaks of 3, 5, 10, 25, 50 and 100 unlock distinct symbols, animations and sounds. Milestone celebrations repeat every 25 solves after 50. You can tap **Next puzzle** immediately. The celebrations work offline and follow the animation, sound and vibration settings, including the system preference for reduced motion.
- The app keeps settings, bookmarks, progress, and the last 100 results in local storage. It saves partial puzzle lines. Free analysis branches last for the current analysis session.

## Develop and verify

Use Node 22.12 or later with npm. The generated puzzle pack, icons and sounds are checked in.

```sh
npm ci
npm run dev
npm test
npm run build
npm run preview -- --host 127.0.0.1 --port 4207 --strictPort
```

The development server skips service-worker installation. To test the complete offline app, leave the production preview running and use a second terminal.

```sh
node_modules/.bin/playwright-core install chromium webkit
npm run test:browser
node tests/browser.mjs http://127.0.0.1:4207/ webkit
node tests/analysis.mjs
node tests/analysis.mjs http://127.0.0.1:4207/ webkit
node tests/cold-start.mjs
node tests/play.mjs
node tests/screens.mjs chromium
node tests/screens.mjs webkit
node tests/design.mjs
node tests/interaction.mjs
node tests/haptics.mjs
node tests/haptics.mjs http://127.0.0.1:4207/ webkit
node tests/transfer.mjs
node tests/transfer.mjs http://127.0.0.1:4207/ http://127.0.0.1:4207/ webkit
node tests/motion.mjs
node tests/motion.mjs http://127.0.0.1:4207/ webkit
node tests/badges.mjs
node tests/badges.mjs http://127.0.0.1:4207/ chromium
node tests/sound.mjs
node tests/sound.mjs http://127.0.0.1:4207/ webkit
node tests/sound.mjs http://127.0.0.1:4207/ chromium blocked
node tests/celebrations.mjs
node tests/celebrations.mjs http://127.0.0.1:4207/ webkit
```

To test an upgrade, save the prior production build outside `dist` before rebuilding and run `node tests/upgrade.mjs path/to/prior-dist webkit` and the same command with `chromium`. The test serves both versions from one local origin and checks a mid-puzzle offline restart after the new cache activates.

The tests replay all 30,000 solutions, verify unique starting positions, check engine scoring, exercise touch, keyboard, dragging, and offline restarts, and capture responsive layouts under `test-results/`. The cold start check compares the live service worker with the local production build. The browser scripts accept an optional deployment URL in place of localhost. For screens, pass it after the browser name. The design check collects representative screenshots on a phone and desktop. The interaction check simulates phone gestures, a long session and safe-area insets.

The motion tests sample active animations during capture, checkmate, undo and rapid navigation. Separate legal positions cover castling, en passant and underpromotion in both directions. The tests exercise both the device’s reduced motion setting and the in-game animation switch.

## Deploy

With the Cloudflare `cf` CLI authenticated, run `npm run deploy` to rebuild and publish only `dist/` to the `knightfall-puzzles` Worker. The Worker and both addresses are configured in cloudflare.config.ts. The deployment uses static assets without bindings. To preview the upload plan, run `npm run build` and `cf deploy dist --dry-run`.

The build creates matching JS and WASM filenames for the Stockfish worker, appends third-party license texts and writes a content-versioned service worker. Each new version precaches the entire app before it can replace the previous version. Close all existing app windows to allow an installed update to activate.

## Regenerate assets

The puzzle generator reads the December 2026 [CC0 Lichess CSV](https://database.lichess.org/#puzzles). It filters for at least 1,500 plays, popularity of 92 or higher and rating deviation of 90 or lower. It excludes equality puzzles and samples across solution lengths and rating bands, then removes duplicate positions after the opponent’s move. Different snapshots may need updated quotas or a different opening example.

```sh
zstdcat lichess_db_puzzle.csv.zst | python3 scripts/puzzles.py
npm test
python3 scripts/audio.py
sh scripts/icons.sh
```

Sound generation uses Python, NumPy and ffmpeg. The script downloads and checks the CC0 chess recording or accepts the same MP3 preview as a local file. It renders five taps, three captures and short musical cues for offline playback. The Home Screen icons use rsvg-convert and the master in scripts/artwork/knightfall.svg. The original landscape and its generation prompt are documented in [artwork notes](../scripts/artwork.md). See [credits](../CREDITS.md) for source and license links.
