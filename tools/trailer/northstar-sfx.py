"""Print the effects-only stem for the 60-second Northstar edit at 60 fps.

Requires NumPy and FFmpeg. Run with --out-dir to select a delivery directory.
All jet, exhaust and pressure recordings come from the game's dist/sfx.
"""
import argparse
from pathlib import Path
import numpy as np
import audio as bus
from audio import SR, TAU, band, cue, hit, master, metal, noise
from audio import passby, rng, samples, smooth


def approach():
    # Two scales of spray against the hull. Long, differently phased bands
    # keep the air mobile before the first close shot.
    cue(0, 5.96, 'core', -33, rate=.71, offset=5.3, cut=(32, 147),
        attack=1.31, tail=.84, pan=lambda t:.3*np.sin(.67*t))
    cue(.08, 5.76, noise, -41, cut=(165, 1740), attack=1.17, tail=.65,
        env=lambda t:.7+.25*np.cos(2.4*t-.28)+.05*np.cos(5*t))
    for at, length, pan, intensity in [(.44, 2.26, -.76, -40), (1.23, 3.25, .62, -38),
                                      (3.58, 2.14, -.47, -39)]:
        cue(at, length, noise, intensity, cut=(480, 6900), pan=pan,
            attack=length*.33, tail=length*.67, send=.14)
    cue(.46, 5.11, 'turbine', -33, offset=2.1, cut=(165, 1800),
        rate=lambda t:.44+.26*smooth(t/5), pan=lambda t:.51-.083*t,
        attack=3.46, tail=.19, send=.28)
    cue(3.21, 2.41, 'exhaust', -30, offset=1.6, cut=(86, 730),
        rate=.62, attack=2.21, tail=.13)
    # Dolly in. Throttle opens and the fan spools up under its own inertia.
    cue(5.31, 3.28, 'turbine', -24, rate=lambda t:.59+.83*smooth((t-.36)/2.03),
        env=lambda t:.51+.49*smooth((t-.35)/1.97), attack=.36, tail=.34, pan=-.31)
    cue(5.48, 3.51, 'core', -23, rate=lambda t:.71+.42*smooth((t-.43)/1.84),
        env=lambda t:.48+.52*smooth(t/1.91), attack=.14, tail=.62, cut=(41, 780))
    metal(5.69, -35, -.4, .6, .14)
    metal(5.78, -38, .19, .86, .12)
    cue(6.4, 1.29, 'fan', -32, offset=2.2, cut=(1010, 6400),
        rate=lambda t:.84+.51*t, pan=-.21, attack=1.08, tail=.13, send=.34)
    cue(7.22, .51, 'ignition', -28, reverse=True, rate=1.4, tail=.025)
    # Shuttle, wheel rumble, shortening intervals between deck seams.
    metal(7.75, -24, .08, .55, .42)
    hit(7.767, -21, 1.42, .59)
    cue(7.78, 1.19, noise, -30, cut=(770, 7700), attack=.033, tail=.92, send=.27)
    cue(7.82, 2.23, 'reheat', -24, cut=(68, 3300), rate=.91, attack=.35, tail=.88)
    for i in range(14):
        metal(7.94+.152*i-.0054*i*i, -36-i*.65, .29*(-1)**i, .41+.024*i, .089)
    cue(8.43, 3.14, 'exhaust', -22, rate=lambda t:.87+.27*np.sin(1.2*t),
        offset=7.36, attack=.17, tail=.47, pan=lambda t:.27-.23*t, send=.24)
    cue(8.46, 3.03, 'reheat', -25, rate=lambda t:1.07+.28*smooth(t/1.58),
        cut=(142, 5160), offset=1, attack=.45, tail=.33, pan=.34)
    passby(10.32, -23, 1, .203, distance=1.43)
    # Latch into the hot nozzle. Leave headroom for the valve-opening transient.
    cue(11.46, .42, 'fan', -28, offset=3.9, rate=1.68, attack=.088, tail=.15)
    metal(11.823, -29, -.17, .64)
    cue(11.842, 2.21, 'ignition', -17, rate=.93, attack=.008, tail=.74, send=.36)
    hit(11.868, -18, 1.07, .91)
    cue(11.873, 1.99, 'reheat', -21, rate=lambda t:.92+.18*t,
        offset=.24, attack=.071, tail=.29)
    cue(11.93, 1.87, 'exhaust', -22, offset=6.98, rate=1.28, attack=.24, tail=.21)
    cue(12.85, .87, noise, -28, cut=(240, 3810), attack=.71,
        tail=.135, pan=lambda t:1.88*t-.74)


def shock(at, cabin):
    # The crossing has two fronts. The canopy filters the second crossing,
    # adding a short metallic response and keeping it mostly on center.
    cue(at-2.07, 1.97, 'fan', -29 if cabin else -28,
        rate=lambda t:.77+.38*t, pan=-.09 if cabin else .21,
        cut=(265, 1700 if cabin else 3300), attack=.3, tail=.28)
    cue(at-1.78, 1.64, 'core', -27, rate=.73, offset=5.2, cut=(38, 260),
        attack=1.17, tail=.24)
    cue(at-1.18, 1.04, noise, -29, cut=(230, 2030 if cabin else 5340),
        attack=.91, tail=.17, pan=lambda t:-.35+.72*t)
    cue(at-.003, 3.19, 'boom', -15.4 if cabin else -13.5,
        cut=(27, 2200 if cabin else 14100), rate=1.085 if cabin else 1.,
        attack=.002, tail=1.57, send=.31 if cabin else .59)
    hit(at+.009, -17.2 if cabin else -15.5, 1.13 if cabin else .94, 1.21)
    cue(at+.082, .93, 'snap', -22 if cabin else -19.5, rate=1.36, offset=.176,
        cut=(100, 2980 if cabin else 10800), attack=.002, pan=-.17, send=.48)
    cue(at+.018, 1.22, 'fan', -26, rate=lambda t:.63+1.51*np.exp(-4.8*t),
        pan=lambda t:(.21 if cabin else .78)*(1-2*smooth(t/.51)),
        attack=.047, tail=.98, cut=(391, 2600 if cabin else 9120), send=.29)
    cue(at+.079, 1.69, 'core', -23, rate=lambda t:1.21-.41*t,
        cut=(48, 780 if cabin else 1830), pan=.09, attack=.115, tail=1.31)
    if cabin:
        for j in range(6):
            metal(at+.012+j**1.18*.021, -33-j*1.2,
                  (-1)**j*.39, rng.uniform(.36, .7), .16)


def storm():
    cue(17.46, 2.63, 'exhaust', -27, cut=(42, 574), rate=1.16, attack=.073, tail=.19)
    cue(17.48, 2.56, noise, -35, cut=(1440, 6300), attack=.086, tail=.125)
    drops = np.zeros((samples(2.48), 2))
    t = np.arange(samples(.026))/SR
    for _ in range(1640):
        i = rng.integers(len(drops)-len(t))
        drop = np.sin(TAU*rng.uniform(980, 4100)*t)*np.exp(-t*rng.uniform(390, 1200))
        drops[i:i+len(t), rng.integers(2)] += drop*rng.random()**3
    cue(17.5, 2.48, lambda t:drops, -38, attack=.072, tail=.09)
    cue(18.37, .93, 'snap', -24, offset=.19, pan=.28, cut=(179, 3450), send=.24)
    cue(18.43, 2.12, 'roll', -21, rate=.79, offset=.163, cut=(45, 690), tail=.88)
    cue(19.22, .72, 'fan', -29, rate=1.74, reverse=True, attack=.65, tail=.071)
    passby(20.49, -18, 1, .092)


def insert(scene, shift=0, earliest=0):
    # Shift absolute time stamps as cues reach the common mixer, including
    # indirect layers such as an impact's debris or passing turbine.
    def place(at, *args, **options):
        if at >= earliest:
            cue(shift+at, *args, **options)
    bus.cue = place
    try:
        scene()
    finally:
        bus.cue = cue


def combat():
    # Existing multi-camera battles keep their frame-accurate cue spacing.
    insert(bus.dogfight, 21-9.25)
    insert(bus.glacier, 25.5-18.75)
    insert(bus.night_strike, 41.5-13.75)

    # Give the valley its own long, alternating rock returns.
    for j, lag in enumerate((.174, .316, .572)):
        cue(29.53+lag, .79, 'reheat', -32-j*3.7, rate=1.13-j*.17,
            pan=(-1)**j*.79, attack=.056, tail=.65, cut=(142, 2900-j*590))
    cue(30.18, .74, 'fan', -26, cut=(580, 6100), offset=2.71,
        rate=lambda t:1.3+1.27*t, pan=lambda t:-.81+1.95*t,
        attack=.63, tail=.091, send=.24)
    # Narrow the tails of the glacier explosion into the high-altitude cut.
    for stem in (bus.mix, bus.space):
        x = stem[samples(31.79):samples(33.77)]
        x *= (1-.88*smooth(np.arange(len(x))/samples(.47)))[:, None]


def scan(at, pitch, length=.076, level=-36):
    # Filtered electronic chirps. Each pulse has a short onset and no
    # sustained note, as in a hardware confirmation tone.
    def pulse(t):
        phase = TAU * pitch * (t+.0027*(1-np.exp(-140*t)))
        return (np.sin(phase)+.21*np.sin(2.09*phase))*np.exp(-2.5*t/length)
    cue(at, length, pulse, level, attack=.004, tail=.024, send=.08)


def targeting():
    cue(31.96, 2.61, 'core', -30, rate=.85, cut=(38, 510), offset=6.44,
        attack=.41, tail=.22, pan=lambda t:-.41+.21*t)
    cue(32.05, 2.45, 'turbine', -34, cut=(320, 2130), rate=.92, pan=.29,
        attack=.62, tail=.22)
    cue(34.46, 7.18, 'core', -35, cut=(37, 334), rate=.56, attack=.2, tail=.35)
    cue(34.49, 6.94, noise, -48, cut=(880, 3140), attack=.25, tail=.24)
    metal(34.51, -34, .09, 1.44, .085)
    scan(34.556, 1340)
    for at, length, side in [(34.65, .98, -.28), (35.94, .55, .21), (36.68, 1.11, -.2)]:
        cue(at, length, 'fan', -36, rate=lambda t:.8+.36*np.sin(t*np.pi/length),
            offset=2.61, pan=side, cut=(890, 1560), attack=.117, tail=.14)
        metal(at+length-.023, -43, side, 1.19, .081)
    for j in range(5):
        scan(37.7+j*.47, 900, .052, -38)
    scan(40.05, 1220, .097, -31)
    scan(40.168, 1220, .091, -32.5)
    metal(40.5, -31, -.21, .49, .31)
    hit(40.512, -25, 1.58, .4)
    cue(40.53, .49, 'reheat', -35, rate=.93, cut=(151, 1830),
        pan=.35, attack=.018, tail=.39)
    scan(40.56, 827, .153, -34)


def finish():
    cue(46.45, 1.67, 'exhaust', -30, rate=1.04, offset=2.05, cut=(80, 690),
        attack=.13, tail=.36)
    shock(48.45, True)
    cue(49.5, 1.63, 'core', -27, rate=1.08, offset=7.51, cut=(66, 2670),
        attack=.33, tail=.43)
    passby(50.9, -15.5, 1, .139)
    cue(51.16, .94, 'exhaust', -25, cut=(45, 1050), rate=lambda t:.91-.4*t,
        offset=8.42, attack=.067, tail=.89, send=.41, pan=.49)
    # A wall of air thinning to a brushed metal edge, pulled across the
    # screen. The lockup hits once. Let the low end decay under the logo.
    cue(52.15, 2.97, noise, -37, cut=(920, 4920), pan=lambda t:-.87+.62*t,
        attack=1.7, tail=1.19, send=.68)
    cue(52.42, 2.91, 'roll', -25, reverse=True, offset=.31, rate=.65,
        cut=(32, 190), attack=1.45, tail=.17)
    cue(53.22, 1.95, 'fan', -33, cut=(940, 4800), offset=3.8,
        rate=lambda t:.54+.46*t, attack=1.49, tail=.39, send=.43)
    cue(54.96, .46, 'blast', -23, offset=.132, reverse=True,
        rate=1.22, attack=.36, tail=.025, cut=(122, 4710))
    bus.TITLE = 55.5
    insert(bus.end_card, earliest=55)
    cue(55.552, 4.32, 'roll', -20, offset=.36, cut=(26, 179),
        attack=.38, tail=2.93, rate=.81, send=.34)
    cue(55.58, 4.19, noise, -32, cut=(1180, 5620), attack=.31,
        env=lambda t:np.exp(-1.05*t), tail=1.64, send=.73)


def render(folder):
    bus.LENGTH = 60
    bus.N = samples(bus.LENGTH)
    bus.mix = np.zeros((bus.N, 2))
    bus.space = np.zeros_like(bus.mix)
    approach()
    shock(16, False)
    storm()
    combat()
    targeting()
    finish()
    bus.ambience()
    fx = band(bus.mix, 26, 17100)
    # The sub is mono-compatible. Keep the high bands and moving
    # reflections in stereo, including the extreme edges of flybys.
    side = band(((fx[:, 0]-fx[:, 1])*.5)[:, None], 1, 113)
    fx -= side * np.array([.91, -.91])
    t = np.arange(bus.N)/SR
    fx *= (smooth(t/.15)*smooth((59.85-t)/.74))[:, None]
    folder.mkdir(parents=True, exist_ok=True)
    master(fx, folder/'northstar-sfx.wav', -19)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--out-dir', type=Path, default=bus.OUT/'Northstar')
    render(parser.parse_args().out_dir)
