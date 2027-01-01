#!/bin/bash
# Radio takes: ElevenLabs recordings in, small mono files with the narrow sound
# of a cockpit radio out. bash tools/vo/make.sh <folder with id.mp3, id-or.mp3>
cd "$(dirname "$0")"; O=../../dist/vo; mkdir -p $O
for f in "$1"/*.mp3; do n=$(basename "$f" .mp3); n=${n/./-}
  ffmpeg -v error -y -i "$f" -af "silenceremove=start_periods=1:start_threshold=-45dB,areverse,silenceremove=start_periods=1:start_threshold=-45dB,areverse,highpass=f=260,lowpass=f=3900,equalizer=f=1900:t=q:w=1:g=3,acompressor=threshold=-22dB:ratio=3.5:attack=6:release=120:makeup=4,loudnorm=I=-17:TP=-2,afade=t=in:d=0.02" -ac 1 -ar 24000 -b:a 40k "$O/$n.mp3" </dev/null
done; ls $O | wc -l; du -sh $O
