import {pieces} from './pieces.js';
// Fjordlight is our own edition of the MIT game by sumohax0r. Everything
// that would leave the player's browser hangs on `online`, which stays off
// until the rooms run on our own server.
export const edition={
  name:'Fjordlight',slug:'fjordlight',games:'/games',version:'0.1',
  online:false,
  // The original recordings came without a source, so none ship. The effects
  // are ours (sound.js); radio voices and music/<name>.mp3 are still to come.
  radio:false,music:{}
};
// Module URLs keep working when the page itself has no trailing slash.
export const art=name=>new URL('./'+(pieces[name]?.[0]||name),import.meta.url).href;
