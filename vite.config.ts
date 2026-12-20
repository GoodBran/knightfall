import { defineConfig } from 'vite'

// A cached worker's URL may lose its fragment. Stockfish falls back to loading
// a sibling WASM file with the same basename, so keep this pair together.
export default defineConfig({
  build: {
    rollupOptions: {
      output: {
        assetFileNames(asset) {
          return asset.names.some((n) => n.startsWith('stockfish-19-lite-single.'))
            ? 'engine/19.0.2/[name][extname]'
            : 'assets/[name]-[hash][extname]'
        },
      },
    },
  },
})
