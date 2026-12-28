#!/bin/sh
# Makes the two sizes of a painting for the viewer. Needs ImageMagick.
# Usage: sh bin/prepare-painting.sh path/to/scan.jpg name-of-the-painting
set -e
[ $# -eq 2 ] || { echo "Usage: sh bin/prepare-painting.sh scan.jpg name"; exit 1; }
out="$(dirname "$0")/../images/paintings"
magick "$1" -auto-orient -strip -interlace Plane -quality 78 -resize '5500x5500>' "$out/$2-large.jpg"
magick "$1" -auto-orient -strip -interlace Plane -quality 80 -resize '2400x2400>' "$out/$2.jpg"
echo "image: /images/paintings/$2.jpg"
echo "image_large: /images/paintings/$2-large.jpg"
magick identify -format 'width: %w\nheight: %h\n' "$out/$2-large.jpg"
