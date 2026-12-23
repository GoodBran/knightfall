#!/bin/sh
# Regenerate the native asset catalog with rsvg-convert. Xcode uses the checked-in renders.
set -eu
cd "$(dirname "$0")"
assets=Knightfall/Assets.xcassets
for style in "" Dark; do
  rsvg-convert -w 1024 -h 1024 "Artwork/Rook$style.svg" -o "$assets/AppIcon.appiconset/AppIcon$style.png"
done
# The launch screen shows the bird on a 120-point disc.
rsvg-convert -w 360 -h 360 Artwork/RookMark.svg -o "$assets/RookMark.imageset/RookMark.png"
# Use the same classic Cburnett artwork as the web board, including each color's linework.
for side in w b; do
  for piece in k q r b n p; do
    name="$side$piece"
    target="$assets/$name.imageset"
    mkdir -p "$target"
    rsvg-convert -w 256 -h 256 "../public/pieces/$name.svg" -o "$target/$name.png"
    cat > "$target/Contents.json" <<JSON
{
  "images": [{ "filename": "$name.png", "idiom": "universal" }],
  "info": { "author": "xcode", "version": 1 }
}
JSON
  done
done
