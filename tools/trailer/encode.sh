#!/bin/sh
set -eu
game_root=$(CDPATH= cd "$(dirname "$0")/../.." && pwd)
output=${FALCON_TRAILER_DIR:-"$game_root/build/trailer"}
if [ ! -d "$output/frames" ] || [ ! -f "$output/mix.wav" ]; then
  echo "Capture frames and run audio.py before encoding in $output" >&2
  exit 1
fi
cd "$output"
file="F-16 Fighting Falcon - Official Trailer.mp4"
python3 - <<'PY'
from pathlib import Path
from hashlib import sha256
last=None
for n in range(1800):
    path=Path('frames')/f'{n:04d}.jpg'
    if not path.is_file(): raise SystemExit(f'Missing {path}')
    b=path.read_bytes()
    if b[:2]!=b'\xff\xd8' or b[-2:]!=b'\xff\xd9': raise SystemExit(f'Incomplete JPEG: {path}')
    digest=sha256(b).digest()
    if n<1760 and last==digest: raise SystemExit(f'Unexpected duplicate frame: {path}')
    last=digest
print("Verified 1,800 frames",flush=True)
PY
ffmpeg -hide_banner -loglevel error -n -framerate 60 -start_number 0 -i frames/%04d.jpg -i mix.wav \
  -map 0:v:0 -map 1:a:0 -t 30 -r 60 -vf 'scale=1920:1080:in_range=pc:out_range=tv:in_color_matrix=bt601:out_color_matrix=bt709:flags=lanczos+accurate_rnd,format=yuv420p,setsar=1' \
  -c:v libx264 -threads 6 -preset slow -crf 14 -profile:v high -level:v 4.2 -g 120 \
  -colorspace bt709 -color_trc bt709 -color_primaries bt709 -color_range tv \
  -c:a aac -b:a 320k -ar 48000 -movflags +faststart \
  -metadata title="F-16 Fighting Falcon — Official Trailer" "$file"
ffprobe -v error -show_entries stream=codec_name,width,height,pix_fmt,avg_frame_rate,sample_rate,channels,nb_frames,duration:format=size,duration -of json "$file"
