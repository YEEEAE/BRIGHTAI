#!/bin/bash
set -eu
cd "$(dirname "$0")"
# Shared working coordinates use the 800 × 450 registration image.
box() {
  magick -size 800x450 xc:black -fill white -stroke none -draw "$1" -resize 1600x900! "$2"
}
box 'polygon 257,252 296,247 296,304 261,315 255,311 255,254' layers/left-mask.png
box 'polygon 296,247 326,241 334,242 336,293 296,304' layers/right-mask.png
magick layers/left-mask.png layers/right-mask.png -evaluate-sequence max layers/gates-mask.png
magick source/canyon-closed.png -resize 1600x900! /tmp/bright032-closed-reg.png
magick source/canyon-open-reference.png -resize 1600x900! /tmp/bright032-open-reg.png
box 'polygon 735,0 730,33 729,61 719,88 705,124 695,154 700,183 684,204 679,227 665,242 660,267 674,288 657,310 641,332 656,356 647,375 627,402 606,423 568,450 800,450 800,0' layers/foreground-mask.png
magick source/canyon-distant-reference.png -resize 1600x900! /tmp/bright032-distant-reg.png
magick /tmp/bright032-distant-reg.png layers/foreground-mask.png -alpha off -compose CopyOpacity -composite /tmp/bright032-distant-patch.png
magick /tmp/bright032-open-reg.png layers/gates-mask.png -alpha off -compose CopyOpacity -composite /tmp/bright032-open-patch.png
magick /tmp/bright032-closed-reg.png /tmp/bright032-open-patch.png -compose Over -composite /tmp/bright032-distant-patch.png -composite layers/plate.png
magick /tmp/bright032-closed-reg.png layers/foreground-mask.png -alpha off -compose CopyOpacity -composite layers/foreground.png
magick layers/foreground.png -quality 92 layers/foreground.webp
for side in left right; do
  magick /tmp/bright032-closed-reg.png layers/"$side"-mask.png -alpha off -compose CopyOpacity -composite layers/gate-"$side".png
  magick layers/gate-"$side".png -define webp:lossless=true layers/gate-"$side".webp
done
# Occluding sandstone piers cover the leaves as they retract towards the jambs.
box 'polygon 218,246 254,237 255,307 261,321 226,335 polygon 336,237 366,233 383,297 336,303 336,281' layers/piers-mask.png
magick /tmp/bright032-closed-reg.png layers/piers-mask.png -alpha off -compose CopyOpacity -composite layers/terrain.png
magick layers/terrain.png -define webp:lossless=true layers/terrain.webp
magick layers/plate.png -quality 91 layers/plate.webp
magick layers/plate.png layers/gate-left.png -compose Over -composite layers/gate-right.png -composite layers/terrain.png -composite layers/foreground.png -composite evidence/canyon-recomposed.png
magick compare -metric RMSE /tmp/bright032-closed-reg.png evidence/canyon-recomposed.png null: 2>evidence/canyon-recomposition-rmse.txt || test "$?" -eq 1
