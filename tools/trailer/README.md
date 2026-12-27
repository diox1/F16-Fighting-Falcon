# Falcon trailer studio · 0.1.0

These optional tools capture a 30-second trailer at 60 fps using the game renderer. The game runs independently of this workflow. The checkout includes the art and sound effects needed for an effects-only trailer. No paid assets or external score are required.

Run the commands below from the game root. Use Python 3.9 or later, a browser with WebGL 2, and a POSIX shell. For audio and video, install NumPy and an FFmpeg build with ffprobe, libx264, AAC, ebur128 and alimiter.

```sh
python3 -m venv .venv
. .venv/bin/activate
python3 -m pip install numpy
ffmpeg -version
ffprobe -version
```

All three scripts use `build/trailer/` by default. To choose a different destination, set the same variable in each terminal before starting.

```sh
export FALCON_TRAILER_DIR="$HOME/falcon-capture"
```

Use a fresh directory for a new edit. Captures replace matching JPEGs, and the mixer replaces existing WAV outputs. The encoder refuses to overwrite the MP4.

## Review the shots

```sh
python3 tools/trailer/studio.py
```

Open [the local studio](http://127.0.0.1:8763/) in one browser tab. It samples the edit at quarter-second intervals and selected action frames, and writes numbered images to `review/`. To preview a single shot, open [the Glacier Pursuit preview](http://127.0.0.1:8763/?clip=glacier). The `clip` query accepts a comma-separated selection of `carrier`, `burn`, `boom`, `storm`, `dogfight`, `night`, `glacier`, `pass` and `logo`.

Wait for the tab title to show “Done” or check `director.log` in the output directory. From a second terminal, generate a contact sheet with frame numbers and times.

```sh
python3 tools/trailer/studio.py --contact-sheet
```

Open the printed `review/index.html` path locally. Select any frame to inspect its JPEG. The index includes existing review images from previous partial captures in that directory.

## Capture all frames

With the studio still running, open [the full capture](http://127.0.0.1:8763/?job=render). Keep the tab in the foreground. The studio renders flight shots at 3840 × 2160 and saves 1920 × 1080 JPEGs in `frames/`, numbered `0000.jpg` through `1799.jpg`. Allow several gigabytes of free space. Capture speed depends on the GPU.

To repeat a shot, use a URL such as [render Glacier Pursuit](http://127.0.0.1:8763/?job=render&clip=glacier). The original frame numbers are preserved. After capture, stop the local server with Ctrl+C. It binds to the loopback interface and patches camera access in memory, leaving the game files unchanged.

## Mix the audio

```sh
python3 tools/trailer/audio.py
```

This writes `sfx.wav` and `mix.wav` as 30-second stereo, 48 kHz, 24-bit audio. The default mix uses only bundled effects and procedural sounds.

To add a score you own or have permission to use, put `score.wav` in the output directory and run the first command below. The second command shows how to select a different local file and trim its relative level.

```sh
python3 tools/trailer/audio.py --score
python3 tools/trailer/audio.py --score ./my-score.wav --score-db -2
```

For custom effects, supply any subset of the named layers in a directory. WAV takes precedence over MP3 with the same stem. Missing layers use their bundled defaults. The durations below allow for offsets and pitch changes.

| Layer filenames | Default in `dist/sfx/` | Suggested minimum length |
| --- | --- | ---: |
| `fan.wav`, `turbine.wav` | `turbine.mp3` | 7 s |
| `core.wav`, `exhaust.wav` | `exhaust.mp3` | 13 s |
| `blast.wav`, `ignition.wav` | `ignition.mp3` | 2.5 s |
| `snap.wav`, `double.wav`, `roll.wav`, `boom.wav` | `boom.mp3` | 3.5 s |
| `reheat.wav` | `reheat.mp3` | 4 s |

```sh
python3 tools/trailer/audio.py --source-dir ./my-effects
```

## Encode

```sh
sh tools/trailer/encode.sh
```

The encoder checks the 1,800 JPEGs for missing frames, incomplete files and unexpected consecutive duplicates. It combines them with `mix.wav` and prints the resulting stream details. The output is `F-16 Fighting Falcon - Official Trailer.mp4` with 1080p60 H.264 video and stereo AAC audio.

## Northstar / one-minute edit

For the longer edit, choose a fresh output directory and opt in before starting the director. The default 30-second timeline stays available.

```sh
export FALCON_TRAILER_DIR="$HOME/falcon-northstar"
NORTHSTAR=1 python3 tools/trailer/studio.py
```

Open the [preview](http://127.0.0.1:8763/) and then [capture all 3,600 frames](http://127.0.0.1:8763/?job=render). Allow at least 5 GB. To divide the capture into shorter sessions, select shots using the `clip` parameter. The sequence is `sunrise,burn,compression,storm,cross,dogfight,glacier,sensor,night,cockpit,pass,ident`. The pod shot uses the actual Deep Freeze instrument, with a higher-resolution capture and its strips reframed for 16:9. The last eight seconds use a separate 3D logo camera.

The instrumental master is a separate production asset. Place the original 60-second stereo cue in the capture directory as `First Light.wav`. Use the dry cue, since the mixer applies the dialogue-free level automation itself. The sound-effects pass can also run by itself. In another terminal with the same environment, run the following from the game root.

```sh
python3 tools/trailer/northstar-sfx.py --out-dir "$FALCON_TRAILER_DIR"
python3 tools/trailer/northstar-mix.py "$FALCON_TRAILER_DIR" "$FALCON_TRAILER_DIR"
sh tools/trailer/northstar-encode.sh "$FALCON_TRAILER_DIR" "$FALCON_TRAILER_DIR"
```

The encoder checks frame continuity and writes a 1080p60 master and a smaller H.264 copy, both with stereo AAC audio and a fast-start MP4 index.
