#!/bin/sh
# Two 1080p60 exports from one decode. Keep the optics and ident ungraded.
set -eu
dir=${1:?Usage: northstar-encode.sh CAPTURE_DIR OUTPUT_DIR}
out=${2:?Specify output directory}
python3 - "$dir" <<'PY'
from hashlib import sha256
from pathlib import Path
import sys
before=None
for n in range(3600):
    file=Path(sys.argv[1])/'frames'/f'{n:04d}.jpg'
    data=file.read_bytes()
    if data[:2]!=b'\xff\xd8' or data[-2:]!=b'\xff\xd9':
        raise SystemExit(f'Truncated {file}')
    digest=sha256(data).digest()
    if digest==before and 5<n<3583 and not 3119<=n<=3125:
        raise SystemExit(f'Unexpected duplicate at {file}')
    before=digest
print('Verified all 3,600 frames',flush=True)
PY
grade="scale=1920:1080:in_range=pc:out_range=tv:in_color_matrix=bt601:out_color_matrix=bt709:flags=lanczos+accurate_rnd,format=yuv420p,setsar=1,eq=contrast=1.045:brightness=0.006:saturation=1.06:gamma=1.035:enable='lt(n,2070)+between(n,2490,3119)'"
master="$out/F-16 Fighting Falcon - Northstar.mp4"
web="$out/F-16 Fighting Falcon - Northstar - Web.mp4"
# All shared options apply independently to both MP4 streams.
set -- -map 0:v:0 -map 1:a:0 -t 60 -r 60 -vf "$grade" -c:v libx264 -profile:v high -level:v 4.2 -g 120 \
  -colorspace bt709 -color_trc bt709 -color_primaries bt709 -color_range tv \
  -c:a aac -ar 48000 -movflags +faststart -metadata title="F-16 Fighting Falcon — Northstar" -metadata comment="Original score • First Light"
ffmpeg -hide_banner -v error -n -progress pipe:1 -stats_period 15 -framerate 60 -start_number 0 -threads 5 \
  -i "$dir/frames/%04d.jpg" -i "$dir/mix.wav" \
  "$@" -threads 7 -preset slow -crf 14 -b:a 320k "$master" \
  "$@" -threads 4 -preset medium -crf 19 -maxrate 16M -bufsize 24M -b:a 224k "$web"
for file in "$master" "$web"; do
  ffprobe -v error -show_entries stream=codec_name,width,height,pix_fmt,avg_frame_rate,sample_rate,channels,nb_frames,duration:format=size,duration -of compact "$file"
done
