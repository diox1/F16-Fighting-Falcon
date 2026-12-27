// Shared by the local pilot, glide forecast and multiplayer life timer.
// Keep this module independent of the renderer and world data.
// Elapsed seconds since ejection, shared by the seat, shot and sound.
export const ignitionSeconds=.155,burnoutSeconds=.72,seatSeconds=.78;
export const deploySeconds=2.18,cutHoldSeconds=1.25;
export const cutDelay=5,beaconDelay=3,lossDelay=12;
export const trimSink=5.5,brakedSink=3;
// The opening sequence always consumes the same time, whether it starts
// at seat separation on a low exit or much later during a high jump.
export const inflationSeconds=deploySeconds-seatSeconds;
export const lowExitHeight=205;
const fallHeight=210,fallStep=480,fallLimit=5.5;
export const fallScale=agl=>Math.max(1,Math.min(fallLimit,1+(agl-fallHeight)/fallStep));

// Fastest allowed vertical path for the network monitor. The envelope
// includes a head-down dive and a deployed wing crossing a cliff edge.
export function fastestFallTime(height){
  const h=Math.max(0,height),top=fallHeight+fallStep*(fallLimit-1);
  return (Math.min(h,fallHeight)+fallStep*Math.log(fallScale(h))+
    Math.max(0,h-top)/fallLimit)/100;
}
// Keep the last 6.5 seconds of final approach at trim. Progress
// faster through empty sky, easing back to a normal glide near terrain.
const finalHeight=36,scaleHeight=56,maxScale=42;

export function descentScale(agl){
  return Math.max(1,Math.min(maxScale,1+(agl-finalHeight)/scaleHeight));
}

// Integral of 1 / (sink * descentScale(h)) over the remaining height.
// Above the final approach, compress vertical travel only. The pilot
// retains the same steering response and horizontal speed at all heights.
export function descentTime(agl,sink=trimSink){
  const h=Math.max(0,agl);
  const top=finalHeight+scaleHeight*(maxScale-1);
  return (Math.min(h,finalHeight)+scaleHeight*Math.log(descentScale(h))+
    Math.max(0,h-top)/maxScale)/Math.max(1,sink);
}

export function maxDescentSeconds(height){
  // Allow for seat rise, opening, the gentle transition into the faster
  // descent, terrain changes and network lag. Use sea level as a possible
  // landing even if ejection occurred above a steep ridge.
  return Math.ceil(descentTime(height+40,brakedSink)*1.12+20);
}
