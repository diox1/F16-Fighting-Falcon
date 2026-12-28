#!/bin/sh
# The share picture and the lab tile: the current title frame with our lettering.
set -e
cd "$(dirname "$0")/../../dist"; T=$(mktemp -d); trap 'rm -rf "$T"' EXIT
dwebp -quiet title-4k.webp -o "$T/t.png"; dwebp -quiet logo.webp -o "$T/l.png"
ffmpeg -v error -y -i "$T/t.png" -i "$T/l.png" -filter_complex "[0]scale=1200:675,crop=1200:630:0:30[b];[1]scale=560:-1[l];[b][l]overlay=30:20" -frames:v 1 -update 1 -q:v 3 share.jpg
[ -z "$1" ] || { ffmpeg -v error -y -i share.jpg -vf "scale=-1:540,crop=960:540" -frames:v 1 -update 1 "$T/p.png"; cwebp -quiet -q 82 "$T/p.png" -o "$1"; }
