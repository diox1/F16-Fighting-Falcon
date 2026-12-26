// Flight controls use gravity in the visible screen's frame. No compass permission,
// heading drift or dependence on which end of a landscape phone has the camera.
const RAD = Math.PI / 180;
const denied = 'Motion access denied. Allow motion in your browser settings to use tilt.';
const unsupported = 'Motion sensors are unavailable here. Use the touch controls.';
const noData = 'No motion readings. Open the game directly on your phone or use touch controls.';

function response(angle, limit) {
  const t = Math.max(0, Math.min(1, (Math.abs(angle) - 1.4) / (limit - 1.4)));
  return t === 0 ? 0 : Math.sign(angle) * t * t * (3 - 2 * t);
}

export function createTilt() {
  const phone = globalThis.window;
  const display = phone?.screen?.orientation;
  const screenAngle = () => ((display?.angle ?? phone.orientation ?? 0) % 360 + 360) % 360;
  const now = () => (phone?.performance ?? globalThis.performance).now();
  let active = false, message = '', pending = null, timeout, fallback;
  let angle, settledAt, center, current, motionSign, usingMotion, previous;
  let pitch = 0, roll = 0;

  function recenter() {
    center = current;
    pitch = roll = 0;
    previous = now();
  }
  function rotated() {
    if (angle === screenAngle()) return;
    angle = screenAngle();
    current = null;
    // Suppress the last part of the physical turn while the browser rotates.
    settledAt = now() + 280;
    recenter();
  }
  function finish(ok) {
    phone.clearTimeout(timeout);
    phone.clearTimeout(fallback);
    fallback = null;
    pending?.resolve(ok);
    pending = null;
  }
  function disable(reason = '') {
    active = false;
    message = typeof reason === 'string' ? reason : '';
    current = center = null;
    pitch = roll = 0;
    if (!phone) return;
    finish(false);
    phone.removeEventListener('deviceorientation', orientation);
    phone.removeEventListener('devicemotion', motion);
    display?.removeEventListener?.('change', rotated);
    phone.removeEventListener('orientationchange', rotated);
  }

  function sample(x, y, z, inertial) {
    rotated();
    const s = Math.sin(angle * RAD), c = Math.cos(angle * RAD);
    const right = c * x - s * y, top = s * x + c * y;
    // Some accelerometers report gravity instead of acceleration against gravity.
    // Pick the convention once while the player holds the screen facing them.
    if (inertial && !motionSign) motionSign = (Math.abs(top) > Math.abs(z) ? top : z) < 0 ? -1 : 1;
    const sign = inertial ? motionSign : 1;
    current = {
      pitch: Math.atan2(sign * top, sign * z) / RAD,
      roll: Math.atan2(-sign * right, Math.hypot(top, z)) / RAD
    };
    if (!center || now() < settledAt) recenter();
    if (!active) {
      usingMotion = inertial;
      active = true;
      finish(true);
      // Never interleave a fused orientation stream with a raw accelerometer.
      if (inertial) phone.removeEventListener('deviceorientation', orientation);
      else phone.removeEventListener('devicemotion', motion);
    }
  }
  function orientation({beta, gamma}) {
    if (!Number.isFinite(beta) || !Number.isFinite(gamma)) return;
    // Earth-up projected into device coordinates, the third row of Z-X'-Y''.
    const b = beta * RAD, g = gamma * RAD;
    sample(-Math.cos(b) * Math.sin(g), Math.sin(b), Math.cos(b) * Math.cos(g), false);
  }
  function motion({accelerationIncludingGravity}) {
    const {x,y,z} = accelerationIncludingGravity || {};
    if (![x,y,z].every(Number.isFinite)) return;
    const magnitude = Math.hypot(x,y,z);
    if (magnitude < 5 || magnitude > 16) return;
    if (!active && phone.DeviceOrientationEvent) {
      // Allow the fused sensor a moment to start before using raw acceleration.
      fallback ??= phone.setTimeout(() => sample(x,y,z,true), 180);
    } else sample(x,y,z,true);
  }
  async function enable() {
    if (active) return true;
    if (pending) return pending.promise;
    if (!phone || (!phone.DeviceOrientationEvent && !phone.DeviceMotionEvent)) {
      message = unsupported;
      return false;
    }
    if (phone.isSecureContext === false) {
      message = 'Open the secure HTTPS site to enable tilt.';
      return false;
    }
    message = '';
    const request = {};
    request.promise = new Promise(resolve => {request.resolve = resolve;});
    pending = request;
    const attach = result => {
      if (pending !== request) return;
      if (result !== 'granted') { disable(denied); return; }
      motionSign = 0;
      angle = screenAngle();
      settledAt = 0;
      phone.addEventListener('deviceorientation', orientation);
      phone.addEventListener('devicemotion', motion);
      display?.addEventListener?.('change', rotated);
      phone.addEventListener('orientationchange', rotated);
      timeout = phone.setTimeout(() => disable(noData), 3200);
    };
    const fail = () => { if (pending === request) disable(denied); };
    // Both relative APIs use the accelerometer and gyro permission. Ask once
    // synchronously within the enabling tap, before any asynchronous work.
    try {
      const provider = phone.DeviceOrientationEvent?.requestPermission
        ? phone.DeviceOrientationEvent : phone.DeviceMotionEvent;
      if (provider?.requestPermission) Promise.resolve(provider.requestPermission()).then(attach).catch(fail);
      else attach('granted');
    } catch { fail(); }
    return request.promise;
  }
  function read() {
    if (!active) return {pitch:0, roll:0};
    rotated();
    if (!center) return {pitch:0, roll:0};
    const t = now();
    const blend = 1 - Math.exp(-Math.max(0,t-previous) / (usingMotion ? 88 : 44));
    previous = t;
    const rise = (current.pitch - center.pitch + 540) % 360 - 180;
    pitch += (response(rise, 17) - pitch) * blend;
    roll += (response(current.roll - center.roll, 24) - roll) * blend;
    if (Math.abs(pitch) < .0001) pitch = 0;
    if (Math.abs(roll) < .0001) roll = 0;
    return {pitch,roll};
  }
  return {enable, disable, recenter, read, get active(){ return active; }, get message(){ return message; }};
}
