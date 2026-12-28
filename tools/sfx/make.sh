#!/bin/bash
# Cuts and levels every sound of the game from our own ElevenLabs takes. The
# sources live in our other repositories next to this one; see sources.json.
cd "$(dirname "$0")"; G=../../..; H=$G/HonestApps/public/games; O=../../dist/sfx; mkdir -p $O
loop(){ ffmpeg -v error -y -ss $3 -t $4 -i "$1" -af "loudnorm=I=-20:TP=-3" -ac 1 -ar 44100 -b:a 80k "$O/$2.mp3"; }
shot(){ ffmpeg -v error -y -i "$1" -af "silenceremove=start_periods=1:start_threshold=-50dB,volume=${3}dB,alimiter=limit=0.85:level=false" -ac 1 -ar 44100 -b:a 80k "$O/$2.mp3"; }
U=$G/umbra/public/sfx
loop $U/engine_loop.mp3 engine 0.1 7.3; loop $U/afterburner_loop.mp3 burner 0.1 6.1; loop $U/wind_loop.mp3 wind 0.1 7.3
loop $U/storm_buffet.mp3 buffet 0.1 3.7; loop $H/wreck-de-triomphe/sfx/tyres.mp3 tyres 0.1 6.8; loop $G/heist60/web/public/sfx/rain_roof.mp3 rain 0.1 5.8
loop raw_lock.mp3 lock 0.1 0.9
shot $U/afterburner_on.mp3 burner-on 3; shot $U/warn.mp3 warn 9; shot $U/thunder_far.mp3 thunder 1; shot $U/jetstream.mp3 rush 5; shot $U/ui_go.mp3 gate 3
shot raw_missile.mp3 missile -2; shot raw_flares.mp3 flares -2; shot raw_chirp.mp3 chirp 3
shot $G/heist60/web/public/sfx/lift.mp3 gear 1; shot $H/uap/sfx/bolt_disc.mp3 boom 0; shot $H/wreck-de-triomphe/sfx/explosion.mp3 blast 0
shot $H/call-out-fee/sfx/boom1.mp3 hit 0; shot $H/call-out-fee/sfx/crash.mp3 crash 0; shot $H/call-out-fee/sfx/splash.mp3 splash 1; shot $H/call-out-fee/sfx/ui.mp3 ui 0
shot $H/scp096/sfx/tear.mp3 tear -1; shot $H/hotwire/sfx/latch.mp3 latch 0; shot $H/backrooms/sfx/beep.mp3 done 3
