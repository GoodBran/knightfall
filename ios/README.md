# Rook for iPhone

A portrait SwiftUI chess puzzle game for iOS 17 and later. The install includes 30,000 puzzles, the chess pieces, sound effects and Stockfish 19 Lite. You can start in airplane mode.

## Run in Xcode

1. From the repository root, run `npm ci` with Node.js 22.12 or newer. This installs the pinned chess rules, build tools and engine.
2. Open [Knightfall.xcodeproj](Knightfall.xcodeproj) and select the **Knightfall** scheme. The scheme builds **Rook.app**. The original bundle identifier keeps saved progress available when updating an existing installation.
3. Select an iPhone simulator and press **⌘R**. For a physical iPhone, select the device and check **Signing & Capabilities** first. Automatic signing uses the Kun Lu team (`FZ2K2K5TEJ`) and the bundle identifier `com.goodbran.knightfall`.

Xcode runs [bundle.sh](bundle.sh) during the build. The web app and development server can stay closed. Use **⌘U** for the unit and interface tests. The UI tests use separate save data and preferences.

## Play and review

- Tap a piece and its destination or drag to move. **Next Puzzle** draws from the full collection. The clock opens your last 100 puzzles. Tap one to practice it again.
- Tap the flame for your current streak, personal best and six badges. The ring around it fills as you approach the next badge. Solve on the first try without hints or analysis to extend a streak. Practice leaves your streak unchanged.
- **Analyze** opens the current line with Stockfish. Tap a move to inspect it, the grade to learn what it means, or the best line to explore a continuation. The analysis menu controls automatic replies and the best move arrow.
- The colors come from the app icon. Light mode is navy on gold and dark mode is gold on navy. The board sits in a plain rounded frame. Gold marks the last move and sky blue the selected piece. The classic pieces stay the same in both modes. To show file and rank labels, turn on **Settings → Board Coordinates**.
- The rook beside the status line blinks while you think, jumps when you find the move and shakes its head at a miss.
- At checkmate the king shakes and stays standing on a solid red square with a # badge. The **Checkmate** callout stays clear of the king.
- The board's frame catches fire at a streak of 5 and burns higher at 10 and 25. Each step adds taller fire and more sparks, sound and haptic beats. The frame cools when the streak ends and stays cold in practice and analysis. Debug builds can start at any streak with the launch arguments `-uitest -fresh -streak 24`, which use separate save data.
- Stockfish grades the puzzle line while you think, so the badge stamps down as your piece lands. When your opponent replies, the badge flies to the tray under the status line. The effects follow the system Reduce Motion setting.

## Keep your progress

Progress saves on this iPhone after each move. To transfer a game, open **Settings → Transfer Progress** in Rook or **More → Settings → Transfer progress** on the web. Choose **Save progress file** on the source device and save it in Files. On the destination choose **Load progress file**, check the preview and select **Replace progress**. This transfers the active round, practice session, history and statistics. Rook doesn't show bookmarks from the web game, but keeps them in the file. Rook resumes the current puzzle even if the file used a difficulty or tactic filter. Subsequent puzzles come from the full collection. Control preferences stay on each device.

## Project layout

- [Knightfall](Knightfall) contains the SwiftUI board, analysis controls, settings, progress storage, haptics and audio. Rebuild the rising cues for correct moves, collected badges and streak fire in [Sounds](Knightfall/Sounds) with `python3 scripts/audio.py steps`.
- [Theme.swift](Knightfall/Theme.swift) holds the icon's colors and the buttons. [Heat.swift](Knightfall/Heat.swift) draws the board's frame and sets it on fire. [Rook.swift](Knightfall/Rook.swift) draws the bird, and [BadgeEffects.swift](Knightfall/BadgeEffects.swift) has the badge stamp, callout, flight and tray.
- [Shared/game.ts](Shared/game.ts) runs in JavaScriptCore. It uses the web game's chess.js rules, puzzle selection, scoring and progress validation. The board accepts the puzzle line and any legal checkmate.
- [Shared/engine.ts](Shared/engine.ts) runs the bundled WebAssembly worker in an offscreen WebKit document. The app uses local files for all play and analysis. The worker shares the web game's search limits and move grades. See [credits](../CREDITS.md) and **Settings → How to play & credits** for license texts and source links.
- [project.yml](project.yml) is the XcodeGen source. After adding Swift files or changing target settings, run `cd ios && xcodegen generate` from the repository root. Commit the generated project with the spec.
- The Rook icon is a rook, the bird, wearing a castle crown. Its light and dark versions and the launch screen mark come from [Artwork](Artwork). Gameplay, analysis and thumbnails share the web game's [classic chess pieces](../public/pieces) by Cburnett ([CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/)). Run `sh ios/artwork.sh` with `rsvg-convert` installed to regenerate the asset catalog images. Controls, badges and move grades use SF Symbols.

To run the simulator checks from the repository root, substitute an available iPhone simulator if needed.

```sh
xcodebuild -project ios/Knightfall.xcodeproj -scheme Knightfall \
  -destination 'platform=iOS Simulator,name=iPhone 17 Pro' \
  -derivedDataPath ios/DerivedData -parallel-testing-enabled NO test
```
