# Knightfall

Solve 30,000 chess puzzles on your phone. Try a different move and see how Stockfish responds, even in airplane mode.

**[Play Knightfall](https://knightfall.goodbran.com/)** · [Guide](docs/guide.md) · [Credits](CREDITS.md)

<p align="center">
  <img src="docs/knightfall.png" width="560" alt="White selects the knight on g4 in light mode. In dark mode, Stockfish replies to Nxf6+ and shows mate in one.">
</p>

## Play offline

Add Knightfall to your Home Screen and open it while connected. Once **More** shows **Offline ready**, the puzzles and engine are saved on your device. Your progress stays there too.

## Run locally

Use Node.js 22.12 or later.

```sh
npm ci
npm run dev
```

Run `npm test` to verify the puzzle set and `npm run build` to build the offline app.
