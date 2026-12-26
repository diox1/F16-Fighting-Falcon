#!/bin/sh
# Rebuild the two share cards from the game's rendered title and logo.
# Run with sh tools/trailer/social.sh. Requires FFmpeg with WebP support.
set -eu
cd "$(dirname "$0")/../.."

card() {
    height=$1
    top=$2
    output=$3
    # A cool, feathered scrim gives the silver type contrast against the mist.
    # The 90 px inset protects the mark in either card's centered 16:9 crop.
    cy=$((height / 2 + 64))
    ffmpeg -v error -nostdin -y -i dist/title-4k.webp -i tools/art/falcon-logo.png \
        -filter_complex "
        [0:v]eq=saturation=1.1:contrast=1.04:brightness=.009,
             scale=1200:675:flags=lanczos,unsharp=5:5:0.24:3:3:0,
             format=rgb24,crop=1200:$height:0:$top[flight];
        gradients=s=1200x$height:t=radial:x0=135:y0=$cy:x1=752:y1=$cy:speed=0:seed=1:
             n=5:c0=0x050f1d@.59:c1=0x050f1d@.49:c2=0x050f1d@.21:
             c3=0x050f1d@.047:c4=0x050f1d@0[shade];
        [flight][shade]overlay=format=rgb[base];
        [1:v]scale=420:140:flags=lanczos,format=rgba,split[mark][matte];
        [matte]pad=iw+48:ih+48:24:24:color=black@0,
             colorchannelmixer=rr=0:gg=0:bb=0:aa=.67,gblur=sigma=6[shadow];
        [base][shadow]overlay=x=90-24:y=(H-h)/2+8:format=rgb[art];
        [art][mark]overlay=x=90:y=(H-h)/2+3:format=rgb,format=yuvj444p" \
        -frames:v 1 -c:v mjpeg -q:v 2 -huffman optimal -update 1 "$output"
}

# Keep a little more sky than a center crop so the top of the tail stays clear.
card 630 18 dist/falcon-social.jpg
card 600 29 dist/falcon-wide.jpg
