import {voxels} from './cloud-noise.js';
const bytes=voxels();
self.postMessage(bytes,[bytes.buffer]);
