// Fjordlight is our own edition of the MIT game by sumohax0r. Everything
// that would leave the player's browser hangs on `online`, which stays off
// until the rooms run on our own server.
export const edition={
  name:'Fjordlight',version:'0.1',
  online:false,
  // The original recordings came without a source, so none ship. Names of our
  // own files go here: sfx/<name>.mp3 and music/<name>.mp3.
  recordings:[],music:{}
};
// Module URLs keep working when the page itself has no trailing slash.
export const art=name=>new URL('./'+name,import.meta.url).href;
