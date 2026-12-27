"""Mix the First Light cue and in-game effects. Supply a directory containing
First Light.wav and northstar-sfx.wav, plus an output directory for the mix.
The original recording is never modified. Requires FFmpeg and NumPy.
"""
import argparse
from pathlib import Path
import subprocess as sp
import numpy as np

parser=argparse.ArgumentParser(description=__doc__)
parser.add_argument('source',type=Path)
parser.add_argument('output',type=Path)
args=parser.parse_args()
rate=48000
duration=60
size=duration*rate
clock=np.arange(size)/rate
def load(name):
    result=sp.check_output(['ffmpeg','-v','error','-i',str(args.source/name),
        '-f','f32le','-ar',str(rate),'-ac','2','-'])
    arr=np.frombuffer(result,dtype='<f4').reshape((-1,2))
    if len(arr)!=size:raise ValueError('Unexpected duration for '+name)
    return arr.copy()
def curve(points):
    # Smooth gain automation in dB, no sample discontinuities.
    x,y=zip(*points)
    interpolated=np.interp(clock,x,range(len(x)))
    n=interpolated.astype(int)
    u=interpolated-n
    return np.interp(n+u*u*(3-2*u),range(len(y)),y)
def gain(level):
    return np.power(10,level/20).astype(np.float32)[:,None]
def print_mix(samples,path):
    # Oversampling before limiting provides headroom for AAC reconstruction.
    filters=('aresample=96000,alimiter=limit=0.825:attack=4:release=130:level=false:'
        'latency=true,aresample=48000,apad=whole_len=2880000,atrim=end_sample=2880000')
    sp.run(['ffmpeg','-v','error','-y','-f','f32le','-ar','48000','-ac','2','-i','-',
            '-af',filters,'-c:a','pcm_s24le',str(path)],input=samples.astype('<f4').tobytes(),check=True)

music=load('First Light.wav')
effects=load('northstar-sfx.wav')
# Bring the piano and targeting ostinato forward. Release the gain before
# the horn, percussion downbeat, and final swell, preserving their dynamics.
body=curve([(0,18),(4.9,18),(6,4.5),(7,4.5),(8.4,10),(11.1,12),
    (13.5,7),(15.5,3),(15.96,0),(19,0),(20,1),(25.7,1),(28,0),
    (30.4,0),(32,16),(35.4,17),(38,15),(40.6,15),(41.8,7),
    (43.8,3),(45.9,0),(49,1),(50.3,2),(51.4,0),(53.1,1),(54.5,0),(59.1,0),(59.97,-65)])
score=music*gain(body+1.7)
print_mix(score,args.output/'First Light - Northstar.wav')
# Time the two pressure fronts, weapon transients and logo accent precisely.
level=curve([(0,-1),(4.9,-1),(6,0),(7,0),(8.6,3.3),(10.8,4.5),(12.6,4.5),
    (14.7,0),(16,0),(21,-1),(25,0),(28,-.4),(30,0),(32,0),(34.3,1.2),
    (40,1.2),(43,0),(46,.2),(50,0),(52,0),(54.7,-.4),(56.2,-.4),(59.6,0)])
for at,db,release in [(7.75,3,.46),(11.84,4.7,.46),(16,5.8,.81),(20.49,3.1,.34),
    (21.43,3.4,.48),(24.08,3,.37),(29.5,4,.51),(31,2,.63),(40.05,2,.33),
    (40.5,2,.46),(42,2,.4),(44.7,3.4,.81),(48.45,5.6,.71),(50.9,3.2,.52),(55.5,3,.45)]:
    level-=curve([(at-.12,0),(at-.015,db),(at+.095,db),(at+release,0)])
fxlevel=curve([(0,-2),(5,-2),(6.35,-2.5),(8,-2.3),(10,-2.3),(11.81,-.6),(12.35,-1.9),(13.1,-2.1),
    (15,1),(16,1),(17.8,1.1),(20,1.3),(21.35,0),(21.6,-1.45),(22.3,-.3),(26,-1.7),(28.8,-1.35),(29.55,0),(31,1.2),
    (32.3,-1.4),(34.4,-1.2),(38.3,.4),(41.3,0),(44,1.2),(49,1.2),
    (50.7,0),(52,.2),(55.36,.1),(56,-.6),(59.45,-.6),(59.95,-65)])
mix=score*gain(level)+effects*gain(fxlevel)
print_mix(mix*1.14,args.output/'mix.wav')
