// Write the identical flight path to the working directory for fjord.cpp.
// Run node pass.mjs in tools/ before rebuilding the terrain.
import {points} from '../dist/pass.js';
import {writeFileSync} from 'node:fs';
writeFileSync(new URL('./pass.csv',import.meta.url),points.map(p=>p.map(v=>v.toFixed(2)).join(',')).join('\n')+'\n');
