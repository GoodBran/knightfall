# Knightfall

Solve 30,000 chess puzzles on your phone. Try a different move and see how Stockfish responds, even in airplane mode.

**[Play Knightfall](https://knightfall.goodbran.com/)** · [iPhone app](ios/README.md) · [Guide](docs/guide.md) · [Credits](CREDITS.md)

<p align="center">
  <img src="docs/knightfall.png" width="560" alt="White selects the knight on g4 in light mode. In dark mode, Stockfish replies to Nxf6+ and shows mate in one.">
</p>

## Rook for iPhone

Run `npm ci` in the repository root, open [Knightfall.xcodeproj](ios/Knightfall.xcodeproj) in Xcode, select an iPhone or simulator and press Run. Rook runs on iOS 17 or later with all puzzles and Stockfish available offline. To move your game, use **Settings → Transfer Progress** in Rook and **More → Settings → Transfer progress** in the browser.

## Play offline in a browser

Add Knightfall to your Home Screen and open it while connected. Once **More** shows **Offline ready**, the puzzles and engine are saved on your device. Your progress stays there too.

## Run locally

Use Node.js 22.12 or later.

```sh
npm ci
npm run dev
```

Run `npm test` to verify the puzzle set and `npm run build` to build the offline app.
