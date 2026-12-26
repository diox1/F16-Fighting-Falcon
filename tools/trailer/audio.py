"""Render the 30-second Falcon trailer. Requires NumPy and FFmpeg.

python3 tools/trailer/audio.py                # effects only
python3 tools/trailer/audio.py --score        # also mix score.wav from the output directory
python3 tools/trailer/audio.py --score FILE   # use an alternate original score
"""
import argparse
import os
import re
import subprocess
from functools import lru_cache
from pathlib import Path

import numpy as np

GAME = Path(__file__).resolve().parents[2]
OUT = Path(os.environ.get('FALCON_TRAILER_DIR') or GAME / 'build' / 'trailer')
SFX = GAME / 'dist' / 'sfx'
SR, LENGTH = 48000, 30
N = SR * LENGTH
TITLE = 26.75 + 6/60  # Frame six of the title shot, as in logo.js.
TAU = 2 * np.pi
# Several trailer layers share one game effect with different filters,
# playback speeds and envelopes. Optional stems replace individual layers.
aliases = {'fan': 'turbine', 'core': 'exhaust', 'blast': 'ignition',
           'snap': 'boom', 'double': 'boom', 'roll': 'boom'}
assets = {key: SFX / (aliases.get(key, key) + '.mp3')
          for key in (*aliases, 'turbine', 'exhaust', 'ignition', 'boom', 'reheat')}
rng = np.random.default_rng(72)
mix = np.zeros((N, 2))
space = np.zeros_like(mix)


def samples(s):
    return round(s * SR)


def gain(db):
    return 10 ** (db / 20)


def smooth(x):
    x = np.clip(x, 0, 1)
    return x * x * (3 - 2 * x)


@lru_cache(None)
def decode(path):
    raw = subprocess.check_output(['ffmpeg', '-v', 'error', '-i', str(path),
                                   '-ar', str(SR), '-ac', '2', '-f', 'f32le', '-'])
    return np.frombuffer(raw, '<f4').reshape(-1, 2)


def source(key):
    return decode(assets[key])


def band(x, low, high):
    """Zero-phase spectral slopes with guard samples at both ends."""
    n = 1 << (len(x) + 4095).bit_length()
    f = np.fft.rfftfreq(n, 1 / SR)
    h = 1 / np.sqrt((1 + (low / np.maximum(.1, f)) ** 6) * (1 + (f / high) ** 6))
    return np.fft.irfft(np.fft.rfft(x, n, axis=0) * h[:, None], n, axis=0)[:len(x)]


def cue(at, duration, key, db, *, rate=1, offset=0, pan=0, cut=None, env=1,
        attack=.005, tail=.05, send=0, reverse=False):
    """Position by seconds. Scalar or time-varying rate, pan and gain.

    Levels refer to the loudest short window, so a long echo cannot inflate
    a source's transient gain. Positive pan is towards the right.
    """
    n = samples(duration)
    t = np.arange(n) / SR
    def value(x):
        return x(t) if callable(x) else x
    if callable(key):
        x = key(t)
        if x.ndim == 1:
            x = np.column_stack([x, x])
    else:
        data = source(key)
        speed = value(rate)
        read = np.cumsum(speed) if np.ndim(speed) else np.arange(n) * speed
        read = read + samples(offset)
        if read[-1] >= len(data):
            raise SystemExit(f'{assets[key]} is too short for the {key} cue at {at:.3f} s '
                             f'(needs at least {(read[-1]+1)/SR:.3f} s)')
        index = np.minimum(read.astype(int), len(data)-2)
        x = data[index] + (data[index+1]-data[index]) * (read-index)[:, None]
    if cut:
        x = band(x, *cut)
    if reverse:
        x = x[::-1]
    window = min(n, samples(.085))
    peak = np.sqrt(np.mean(x[:n//window*window].reshape(-1, window, 2)**2, axis=(1, 2)).max())
    amp = smooth(t/attack) * smooth((duration-t)/tail) * value(env) * gain(db)/max(1e-8, peak)
    p = np.clip(value(pan), -.97, .97)
    y = x * amp[:, None] * np.sqrt(np.stack([1-p, 1+p], axis=-1))
    start = samples(at)
    a, b = max(0, start), min(N, start+n)
    mix[a:b] += y[a-start:b-start]
    if send:
        space[a:b] += send*y[a-start:b-start]


def noise(t):
    return rng.normal(size=(len(t), 2))


def hit(at, db, pitch=1, length=.9):
    # Coherent pressure transient underneath the wider recorded crack.
    def front(t):
        k = 25 * pitch
        phase = TAU * (39*pitch*t + 115*pitch*(1-np.exp(-k*t))/k)
        return np.sin(phase)*np.exp(-4*t/length)
    cue(at, length, front, db, attack=.0025, tail=.08, send=.12)


def metal(at, db, pan=0, scale=1, length=.25):
    # Damped sheet and fastener resonances, with a brief broadband contact.
    def buckle(t):
        return sum(np.sin(TAU*f*scale*t)*np.exp(-decay*t/length)
                   for f, decay in [(295, 5), (687, 8), (1053, 6), (2466, 15), (3772, 20)])
    cue(at, length, buckle, db, attack=.0007, tail=.035, pan=pan, send=.48)
    cue(at, .061, noise, db-3, cut=(470, 7200), attack=.0006, tail=.057, pan=pan, send=.25)


def passby(at, db, direction=1, width=.17, distance=1, rocket=False):
    # Approach and recession share a continuous read cursor. The leading
    # turbine whine passes the camera before the rear-facing hot exhaust.
    before = 5*width
    def sweep(t):
        return np.tanh((t-before)/width)
    def rate(t):
        return (1.21 - .54*sweep(t)) * (1.48 if rocket else 1)
    def pan(t):
        return direction*.84*sweep(t)
    def layer(key, level, lag, spread, cutoff, offset):
        cue(at-before, 12*width, key, db+level, rate=rate, offset=offset, pan=pan,
            cut=cutoff, attack=width, tail=3*width, send=.41,
            env=lambda t:(1+((t-before-lag*width)/(spread*width))**2)**(-.77))
    layer('fan', -4, -.52, 1.8, (525, 11500/distance), 1.74)
    layer('core', -2, .75, 1.72, (65 if rocket else 38, 2900/distance), 4.7)
    layer('reheat', -5, 1.12, 1.21, (420 if rocket else 90, 8500/distance), .37)
    cue(at-2*width, 5*width, noise, db-8, pan=lambda t:direction*np.tanh(t/width-2),
        cut=(185 if rocket else 43, 1350), attack=2*width, tail=3*width)
    hit(at, db-7, 2.75 if rocket else 1.25, 3*width)


def rocket(at, side):
    metal(at, -25, side*.6, 1+side*.21)
    cue(at+.018, .65, 'snap', -18, offset=.185, rate=1.38+side*.19, pan=side*.5, send=.6)
    cue(at+.043, 1.09, 'reheat', -19, rate=lambda t:1.97-.93*t, offset=.41,
        cut=(185, 9900), pan=lambda t:side*.76*np.exp(-6*t), attack=.022, tail=.96, send=.42)
    cue(at+.055, .68, noise, -24, cut=(1650, 9500), attack=.024, tail=.58, pan=side*.38)
    hit(at+.024, -19, 1.85, .43)


def detonate(at, ship):
    cue(at, 1.54, 'blast', -16, offset=.107, rate=.72 if ship else 1.43,
        cut=(48, 3200 if ship else 8600), attack=.001, send=.83)
    cue(at+.026, 2.2, 'roll', -17, offset=.185, rate=.82 if ship else 1.29,
        attack=.003, tail=1.03, send=.48)
    hit(at+.037, -14, .91 if ship else 1.32, 1.23 if ship else .77)
    # Fragments lose energy independently. Stagger the secondary charges.
    for i in range(13):
        metal(at+.066+rng.uniform(0, .69), -36-rng.uniform(0, 10),
              rng.uniform(-.95, .95), rng.uniform(.45, 2.45), rng.uniform(.13, .42))
    if ship:
        cue(at+.24, 1.66, noise, -29, cut=(810, 6800), attack=.27, tail=1.18)
        cue(at+.48, 1.26, 'double', -23, pan=-.39, offset=.188, rate=.86, send=.8)
        hit(at+.55, -22, .8)


def carrier_launch():
    cue(0, 2.43, 'turbine', -22, rate=lambda t:.61+.18*t, offset=1.25,
        env=lambda t:.35+.65*smooth(t/1.78), attack=.19, tail=.28)
    cue(0, 2.47, 'core', -20, rate=lambda t:.59+.27*t, attack=.67, tail=.31,
        env=lambda t:.44+.56*smooth((t-.95)/.5), cut=(33, 890))
    metal(.54, -32, -.32, .59, .13)
    metal(.63, -36, .27, 1.08, .16)
    cue(.58, .5, noise, -34, cut=(218, 3000), attack=.04, tail=.37, pan=-.32)
    cue(.74, .6, 'ignition', -28, reverse=True, rate=1.4, tail=.029)
    metal(1.285, -23, .08, .5, .42)
    hit(1.3, -18, 1.45, .53)
    cue(1.316, 1.03, noise, -28, cut=(740, 8100), attack=.062, tail=.43, send=.24)
    cue(1.41, .89, 'fan', -27, rate=lambda t:1.07+1.4*t, cut=(760, 6800),
        pan=lambda t:-.51+1.26*t, attack=.2, tail=.14, send=.4)
    for i in range(9):
        metal(1.39+.126*i-.0052*i*i, -34-i*.85, .2*(-1)**i, .48+.03*i, .092)
    # Nozzle close-up. A slight vacuum precedes the fuel valve opening.
    cue(2.17, .48, 'fan', -27, offset=3, rate=1.8, attack=.11, tail=.11)
    metal(2.568, -28, -.17, .64)
    cue(2.58, 2.2, 'ignition', -14, rate=.9, attack=.012, tail=.69, send=.35)
    hit(2.612, -17, 1.04)
    cue(2.623, 1.93, 'reheat', -20, rate=lambda t:.82+.19*t, attack=.054, tail=.26)
    cue(2.71, 1.78, 'exhaust', -22, offset=6.8, rate=1.31, attack=.18, tail=.16)
    cue(3.7, .78, noise, -25, cut=(320, 4300), attack=.68, tail=.099, pan=lambda t:1.9*t-.7)


def mach_and_storm():
    cue(4.37, 1.1, 'fan', -29, cut=(390, 3500), rate=1.42, pan=.34, attack=.3, tail=.24)
    cue(4.39, 1.03, noise, -35, cut=(60, 380), attack=.12, tail=.38)
    # The picture outruns the acoustic front. Leave a brief hole before it arrives.
    cue(5.57, 3.33, 'boom', -12.5, attack=.004, tail=1.54, send=.54)
    hit(5.603, -16, .92, 1.26)
    cue(5.665, .97, 'snap', -21, rate=1.25, offset=.192, pan=-.37, send=.56)
    cue(5.626, 1.2, 'turbine', -23, rate=lambda t:.72+1.41*np.exp(-5*t),
        pan=lambda t:.78-1.6*smooth(t/.58), attack=.062, tail=1.04, send=.46)
    cue(5.685, 1.66, 'core', -23, rate=lambda t:1.09-.35*t,
        cut=(56, 1660), pan=lambda t:.27-.54*t, attack=.11, tail=1.27)
    cue(7.21, 2.1, 'exhaust', -27, cut=(42, 535), rate=1.14, attack=.069, tail=.14)
    cue(7.21, 2.09, noise, -33, cut=(1350, 7800), attack=.078, tail=.125)
    # Individual raindrops ring at slightly different points on the canopy.
    rain = np.zeros((samples(2.03), 2))
    t = np.arange(samples(.026))/SR
    for _ in range(1550):
        i = rng.integers(len(rain)-len(t))
        drop = np.sin(TAU*rng.uniform(980, 4800)*t)*np.exp(-t*rng.uniform(415, 1200))
        rain[i:i+len(t), rng.integers(2)] += drop*rng.random()**3
    cue(7.23, 2.03, lambda t:rain, -37, attack=.076, tail=.08)
    cue(7.992, .91, 'snap', -22, offset=.19, pan=.28, cut=(175, 3400), send=.24)
    cue(8.07, 1.84, 'roll', -21, rate=.75, offset=.163, cut=(45, 690), tail=.7)
    cue(8.57, .73, 'fan', -27, rate=1.68, reverse=True, attack=.67, tail=.073)


def dogfight():
    start = 9.25
    cue(start-.06, 2.11, 'core', -25, offset=7.3, rate=1.14, attack=.11, tail=.08)
    cue(start, 2, 'turbine', -29, rate=1.32, pan=-.29, tail=.11)
    rocket(start+26/60, 1)
    passby(start+80/60, -18, -1, .108)
    metal(start+1.45, -32, .27, .49, .45)
    cue(start+1.52, .62, noise, -30, cut=(48, 216), attack=.15, tail=.22)
    cue(start+2, 2.52, 'reheat', -26, offset=1.12, cut=(48, 2600), attack=.024, tail=.36)
    for j, offset in enumerate((2.05, 2.3, 2.55, 3.15, 3.55, 3.95)):
        for side in (-1, 1):
            at = start+offset+(side+1)*.011
            cue(at, .16, 'snap', -29-j*.22, rate=2.39+.11*j, offset=.19,
                cut=(380, 9200), pan=.65*side, attack=.001, tail=.12)
            cue(at+.024, .41, noise, -36, cut=(2560, 12400), pan=.87*side,
                attack=.018, tail=.38)
    passby(start+185/60, -13, 1, .058, rocket=True)
    passby(start+242/60, -20, -1, .115, distance=1.6)


def night_strike():
    start = 13.75
    cue(start-.07, 1.58, 'core', -27, offset=11.2, cut=(54, 910), attack=.16, tail=.28)
    cue(start, 2.94, noise, -38, cut=(260, 2650), attack=.22, tail=.6)
    metal(start+.5, -24, -.25, .62, .12)
    metal(start+.56, -29, .41, 1.19, .15)
    cue(start+.505, .29, noise, -27, cut=(390, 3750), attack=.007, tail=.26, pan=-.37)
    hit(start+.517, -25, 2.21, .33)
    cue(start+.54, 1.09, 'fan', -28, rate=lambda t:1.34-.69*t,
        offset=4.7, pan=lambda t:.31-.94*t, attack=.061, tail=.88)
    cue(start+82/60, 1.55, noise, -27, cut=(380, 3700), attack=1.27, tail=.061)
    cue(start+82/60, 1.59, 'core', -26, cut=(60, 575), attack=.74, tail=.16,
        rate=lambda t:.67+.44*t, pan=lambda t:.4-.51*t)
    cue(start+82/60, 1.55, 'turbine', -29, rate=lambda t:1.2+1.1*t,
        cut=(1150, 2930), pan=.27, attack=1.3, tail=.055)
    detonate(start+3.2, True)


def glacier():
    start = 18.75
    cue(start-.06, 3.43, 'exhaust', -22, offset=6, rate=lambda t:1+.12*np.sin(2.5*t),
        pan=lambda t:.63*np.sin(t*2.11-.7), attack=.095, tail=.19, send=.68)
    cue(start+.09, 3.25, 'fan', -27, offset=3, rate=1.14, attack=.51, tail=.18)
    passby(start+.7, -20, 1, .113)
    cue(start+1.26, 2.11, 'reheat', -23, rate=1.16, attack=.16, tail=.18,
        pan=lambda t:.61*np.cos(t*2.05), send=.69)
    cue(start+2.12, 1.19, noise, -27, cut=(90, 1340), attack=.71, tail=.45,
        pan=lambda t:1.5*t-.88)
    cue(start+3.29, 1.11, 'turbine', -24, offset=2.55, rate=1.43, pan=-.48, tail=.12)
    metal(start+3.33, -34, -.49, .49)
    rocket(start+4, -1)
    cue(start+4.3, 1.21, 'fan', -23, rate=lambda t:1.41+.83*t, attack=.1, tail=.12)
    cue(start+4.81, .72, noise, -24, cut=(220, 1550), attack=.62, tail=.096)
    detonate(start+5.5, False)


def end_card():
    passby(26.28, -15, 1, .123)
    cue(TITLE-.21, .21, noise, -25, cut=(130, 7500), attack=.182, tail=.024)
    cue(TITLE-.212, .212, 'blast', -19, offset=.12, rate=1.34, reverse=True,
        cut=(93, 3200), attack=.15, tail=.017)
    cue(TITLE-.01, 2.65, 'ignition', -18, rate=.72, tail=1.74, send=.35)
    metal(TITLE, -26, .04, .52, .74)
    cue(TITLE-.032, 1.86, 'snap', -15, rate=.66, offset=.22, send=.78, tail=1.1)
    hit(TITLE+.01, -12, .97, 2.16)
    cue(TITLE+.067, 2.83, 'roll', -21, rate=.54, offset=.205, tail=1.88)
    # Dispersive steel decay. Wide groups of modes leave a textured tail
    # instead of a single ringing pitch as the frame goes to black.
    def steel(t):
        x = np.zeros((len(t), 2))
        for _ in range(62):
            hz = np.exp(rng.uniform(np.log(128), np.log(2920)))
            phase = TAU*hz*(t+.005*np.exp(-14*t)) + rng.uniform(0, TAU)
            ring = np.sin(phase)*np.exp(-t*(.95+hz*.00045))
            x += ring[:, None]*np.sqrt([rng.random(), rng.random()])
        return x
    cue(TITLE+.01, 3.2, steel, -26, attack=.018, tail=.57, send=.58)
    cue(TITLE+.01, 3.05, noise, -27, cut=(75, 220), attack=.084,
        env=lambda t:np.exp(-1.25*t), tail=.81)


def ambience():
    # A short, diffuse stereo tail and asymmetric valley returns. Only the
    # send bus sees these reflections, so the canopy stays close and dry.
    dry = band(space, 118, 3700)
    t = np.arange(samples(1.74))/SR
    ir = noise(t)*smooth((t[:, None]-.07)/.1)*np.exp(-t[:, None]*3.1)
    ir *= .23/np.linalg.norm(ir, axis=0)
    for i, dt in enumerate([.062, .132, .211, .325, .489]):
        ir[samples(dt), i%2] += .25*.77**i
        ir[samples(dt+.019), 1-i%2] += .14*.7**i
    n = 1 << (N+len(t)).bit_length()
    for c in range(2):
        mix[:, c] += np.fft.irfft(np.fft.rfft(dry[:, c], n)*np.fft.rfft(ir[:, c], n), n)[:N]


def pcm(x):
    return x.astype('<f4').tobytes()


def ffmpeg(x, *args):
    return subprocess.run(['ffmpeg', '-y', '-hide_banner', '-nostats', '-f', 'f32le',
                           '-ar', str(SR), '-ac', '2', '-i', '-', *args], input=pcm(x),
                          stdout=subprocess.PIPE, stderr=subprocess.PIPE, check=True)


def meter(x):
    result = ffmpeg(x, '-af', 'ebur128=peak=true', '-f', 'null', '-').stderr.decode()
    summary = result.rsplit('Summary:', 1)[1]
    return tuple(float(re.search(label+r':\s+([-\d.]+)', summary)[1]) for label in ('I', 'LRA', 'Peak'))


def master(x, path, target):
    x = x * gain(target-meter(x)[0])
    # Linked, look-ahead peak control. Compensate latency so hits stay on
    # the edit frame, and keep reconstruction headroom for video encoding.
    result = ffmpeg(x, '-af', 'alimiter=level=0:limit=.794:attack=4:release=90:latency=1',
                    '-f', 'f32le', '-')
    out = np.frombuffer(result.stdout, '<f4').reshape(-1, 2)
    assert len(out) == N and np.isfinite(out).all()
    ffmpeg(out, '-c:a', 'pcm_s24le', str(path))
    print(f'{path}    %.1f LUFS, LRA %.1f LU, %.1f dBTP' % meter(out), flush=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--score', type=Path, nargs='?', const=True,
                        help='include a local score, defaulting to score.wav in the output directory')
    parser.add_argument('--source-dir', type=Path,
                        help='optional replacement WAV or MP3 files, named by layer (see README)')
    parser.add_argument('--score-db', type=float, default=0, help='relative score trim in dB')
    parser.add_argument('--out-dir', type=Path, default=OUT)
    args = parser.parse_args()
    if args.score is True:
        args.score = args.out_dir / 'score.wav'
    if args.score and not args.score.is_file():
        parser.error(f'Score file missing: {args.score}')
    if args.source_dir:
        if not args.source_dir.is_dir():
            parser.error(f'No such source directory: {args.source_dir}')
        for key in assets:
            for ext in ('.wav', '.mp3'):
                path = args.source_dir / (key + ext)
                if path.is_file():
                    assets[key] = path
                    break
    for path in assets.values():
        if not path.is_file():
            parser.error(f'Missing sound effect: {path}')
    args.out_dir.mkdir(exist_ok=True, parents=True)
    carrier_launch()
    mach_and_storm()
    dogfight()
    night_strike()
    glacier()
    end_card()
    ambience()
    fx = band(mix, 27, 17000)
    # Keep low-frequency impacts coherent on a phone's mono speaker.
    side = band(((fx[:, 0]-fx[:, 1])*.5)[:, None], 1, 112)
    fx -= side * np.array([.83, -.83])
    t = np.arange(N)/SR
    fade = (smooth(t/.035)*smooth((29.985-t)/.535))[:, None]
    master(fx*fade, args.out_dir/'sfx.wav', -16)
    bed = fx
    if args.score:
        music = np.zeros_like(fx)
        data = decode(args.score)[:N]
        music[:len(data)] = data
        music *= gain(meter(fx)[0]-meter(music)[0]-.65+args.score_db)
        for at, depth in [(1.3, 1.6), (2.6, 2), (5.6, 4), (9.683, 1.7), (12.333, 1.8),
                          (16.95, 3), (22.75, 1.8), (24.25, 2.7), (26.28, 2), (TITLE, 4)]:
            music *= gain(-depth*smooth((t-at+.115)/.115)*smooth((at+.59-t)/.59))[:, None]
        bed = fx+music
    master(bed*fade, args.out_dir/'mix.wav', -14.5)


if __name__ == '__main__':
    main()
