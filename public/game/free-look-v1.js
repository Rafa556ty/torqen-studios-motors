// Free camera input shared by the highway scene and the dealership lobby.
// Touch: drag a finger on the 3D view. Mouse: hold the right button and drag.
// `yaw` and `pitch` are accumulated angles in radians; positive yaw turns left,
// positive pitch looks up. Consumers decide what the angles rotate.
const MOUSE_SENS = 0.0042;
const TOUCH_SENS = 0.0056;
const RECENTER_AFTER = 2.6;

export class FreeLook {
  yaw = 0;
  pitch = 0;
  dragging = false;
  enabled = true;
  idle = 0;
  yawLimit = Math.PI;
  pitchMin = -1.1;
  pitchMax = 1.1;
  pointerId = null;
  lastX = 0;
  lastY = 0;

  constructor(surface, canvas) {
    this.surface = surface;
    this.canvas = canvas;
    surface.addEventListener(`pointerdown`, this.onDown);
    window.addEventListener(`pointermove`, this.onMove, { passive: true });
    window.addEventListener(`pointerup`, this.onUp);
    window.addEventListener(`pointercancel`, this.onUp);
    surface.addEventListener(`contextmenu`, this.onMenu);
  }

  // A touch starts a drag only on the 3D view itself (or on an element that
  // opts in with data-look-zone), so on-screen buttons keep working.
  onDown = (event) => {
    if (!this.enabled || this.pointerId !== null) return;
    const mouse = event.pointerType === `mouse`;
    if (mouse ? event.button !== 2 : !(event.target === this.canvas || event.target?.closest?.(`[data-look-zone]`))) return;
    this.pointerId = event.pointerId;
    this.lastX = event.clientX;
    this.lastY = event.clientY;
    this.dragging = true;
    this.touch = !mouse;
    if (mouse) event.preventDefault();
  };

  onMove = (event) => {
    if (event.pointerId !== this.pointerId) return;
    let dx = event.clientX - this.lastX, dy = event.clientY - this.lastY;
    this.lastX = event.clientX;
    this.lastY = event.clientY;
    // A phone held upright shows the game turned on its side inside the page.
    if (this.surface.closest(`[data-phone-rotated]`)) [dx, dy] = [dy, -dx];
    const k = this.touch ? TOUCH_SENS : MOUSE_SENS;
    this.yaw = Math.max(-this.yawLimit, Math.min(this.yawLimit, this.yaw - dx * k));
    if (this.yawLimit >= Math.PI) this.yaw = Math.atan2(Math.sin(this.yaw), Math.cos(this.yaw));
    this.pitch = Math.max(this.pitchMin, Math.min(this.pitchMax, this.pitch - dy * k));
    this.idle = 0;
  };

  onUp = (event) => {
    if (event.pointerId !== this.pointerId) return;
    this.pointerId = null;
    this.dragging = false;
    this.idle = 0;
  };

  onMenu = (event) => {
    if (this.enabled) event.preventDefault();
  };

  // With `recenter`, the view eases back behind the car a moment after release.
  update(dt, recenter) {
    if (this.dragging || !recenter || (!this.yaw && !this.pitch)) return;
    this.idle += dt;
    if (this.idle < RECENTER_AFTER) return;
    const k = Math.exp(-3.2 * dt);
    this.yaw *= k;
    this.pitch *= k;
    if (Math.abs(this.yaw) < 0.002 && Math.abs(this.pitch) < 0.002) this.yaw = this.pitch = 0;
  }

  reset() {
    this.yaw = this.pitch = 0;
    this.idle = 0;
  }

  dispose() {
    this.surface.removeEventListener(`pointerdown`, this.onDown);
    window.removeEventListener(`pointermove`, this.onMove);
    window.removeEventListener(`pointerup`, this.onUp);
    window.removeEventListener(`pointercancel`, this.onUp);
    this.surface.removeEventListener(`contextmenu`, this.onMenu);
  }
}
