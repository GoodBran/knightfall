#!/bin/sh
set -eu
source_svg=scripts/artwork/knightfall.svg
# Full-bleed opaque artwork. Each launcher supplies its own corner mask.
icon() {
  rsvg-convert -w "$1" -h "$1" "$source_svg" -o "public/$2.png"
}
icon 180 apple-touch-icon
icon 167 apple-touch-icon-167
icon 152 apple-touch-icon-152
icon 192 icon-192
icon 512 icon-512
scaled() {
  sed "s/scale(1)/scale($1)/" "$source_svg" | rsvg-convert -w "$2" -h "$2" -o "public/$3.png"
}
# A little larger for small tabs and inset for circular launcher masks.
scaled 1.1 32 favicon
scaled .805 512 icon-maskable
