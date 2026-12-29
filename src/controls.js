import * as THREE from 'three';

const { clamp, damp, lerp, smoothstep } = THREE.MathUtils;
const standingEye = 1.58, swimmingEye = .2;
const swimDepth = standingEye - swimmingEye;
const walkKeys = new Set([
  'KeyW', 'KeyA', 'KeyS', 'KeyD', 'ShiftLeft', 'ShiftRight', 'KeyC',
  'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown',
]);

export function controls(ctx) {
  const { camera, renderer, height, waterLevel, waterHeight } = ctx;
  const canvas = renderer.domElement;
  const doc = canvas.ownerDocument;
  const win = doc.defaultView;
  const keys = new Set();
  const angles = new THREE.Euler(0, 0, 0, 'YXZ');
  const velocity = new THREE.Vector2();
  const step = new THREE.Vector2();
  const stick = new THREE.Vector2();
  let moveTouch, lookTouch;
  const position = camera.position;
  let listeners, drag, dragged, entryFov, targetFov, transition;

  function reset() {
    keys.clear();
    velocity.set(0, 0);
    stick.set(0, 0);
    moveTouch = lookTouch = null;
    drag = null;
  }

  function look(yaw, pitch) {
    const sensitivity = camera.fov / entryFov;
    angles.y += yaw * sensitivity;
    angles.x = clamp(angles.x + pitch * sensitivity, -1.54, 1.54);
    camera.quaternion.setFromEuler(angles);
  }

  function mousemove(event) {
    if (doc.pointerLockElement === canvas) {
      look(-event.movementX * 0.002, -event.movementY * 0.002);
    } else if (drag && event.buttons & 1) {
      const dx = event.clientX - drag.x;
      const dy = event.clientY - drag.y;
      if (!dragged && dx * dx + dy * dy < 9) return;
      dragged = true;
      drag.set(event.clientX, event.clientY);
      look(-dx * 0.0035, -dy * 0.0035);
    }
  }

  function touchStart(event) {
    event.preventDefault();
    const bounds = canvas.getBoundingClientRect();
    for (const touch of event.changedTouches) {
      // Keep each finger's role even when it crosses the middle of the screen.
      if (touch.clientX < bounds.left + bounds.width / 2) {
        moveTouch ??= touch;
      } else {
        lookTouch ??= touch;
      }
    }
  }

  function touchMove(event) {
    for (const touch of event.changedTouches) {
      if (touch.identifier === moveTouch?.identifier) {
        stick.set(touch.clientX - moveTouch.clientX, moveTouch.clientY - touch.clientY);
        stick.divideScalar(64).clampLength(0, 1);
      } else if (touch.identifier === lookTouch?.identifier) {
        look((lookTouch.clientX - touch.clientX) * 0.005, (lookTouch.clientY - touch.clientY) * 0.005);
        lookTouch = touch;
      }
    }
  }

  function touchEnd(event) {
    for (const touch of event.changedTouches) {
      if (touch.identifier === moveTouch?.identifier) {
        stick.set(0, 0);
        moveTouch = null;
      }
      if (touch.identifier === lookTouch?.identifier) lookTouch = null;
    }
  }

  async function lock(event) {
    if (event.pointerType === 'touch' || event.sourceCapabilities?.firesTouchEvents) return;
    if (dragged || doc.pointerLockElement || !canvas.requestPointerLock) return;
    try {
      await canvas.requestPointerLock();
      if (!listeners && doc.pointerLockElement === canvas) doc.exitPointerLock();
    } catch {
      // Dragging stays available when the browser denies pointer lock.
    }
  }

  function enable(initialKey) {
    if (listeners) return;
    if (walkKeys.has(initialKey)) keys.add(initialKey);
    angles.setFromQuaternion(camera.quaternion, 'YXZ');
    angles.z = 0;
    entryFov = targetFov = 55;
    transition = 0;
    listeners = new AbortController();
    const options = { signal: listeners.signal };
    win.addEventListener('keydown', event => {
      if (!walkKeys.has(event.code) || event.ctrlKey || event.metaKey || event.altKey) return;
      event.preventDefault();
      keys.add(event.code);
    }, options);
    win.addEventListener('keyup', event => keys.delete(event.code), options);
    win.addEventListener('blur', reset, options);
    doc.addEventListener('pointerlockchange', reset, options);
    canvas.addEventListener('touchstart', touchStart, { ...options, passive: false });
    canvas.addEventListener('touchmove', touchMove, options);
    canvas.addEventListener('touchend', touchEnd, options);
    canvas.addEventListener('touchcancel', touchEnd, options);
    canvas.addEventListener('mousedown', event => {
      if (event.button !== 0) return;
      dragged = false;
      drag = new THREE.Vector2(event.clientX, event.clientY);
    }, options);
    win.addEventListener('mousemove', mousemove, options);
    win.addEventListener('mouseup', () => { drag = null; }, options);
    canvas.addEventListener('click', lock, options);
    canvas.addEventListener('wheel', event => {
      if (event.ctrlKey || event.metaKey) return;
      event.preventDefault();
      const pixels = event.deltaY * (event.deltaMode ? 30 : 1);
      targetFov = clamp(targetFov * Math.exp(pixels * 0.0015), entryFov * 0.35, entryFov);
    }, { ...options, passive: false });
  }

  function disable() {
    if (!listeners) return;
    listeners.abort();
    listeners = null;
    reset();
    if (doc.pointerLockElement === canvas) doc.exitPointerLock();
    camera.fov = entryFov;
    camera.updateProjectionMatrix();
  }

  function constrain(point) {
    point.x = clamp(point.x, -24, 24);
    point.y = clamp(point.y, -40, 16);
  }

  function move(dt) {
    step.set(position.x, position.z).addScaledVector(velocity, dt);
    constrain(step);
    // Project short steps onto rock edges so the remaining motion slides along them.
    for (let pass = 0; pass < 4; pass++) {
      let clear = true;
      for (const { x, z, r } of ctx.colliders ?? []) {
        const dx = step.x - x;
        const dz = step.y - z;
        const radius = r + 0.24;
        const d2 = dx * dx + dz * dz;
        if (d2 >= radius * radius) continue;
        const scale = (radius + 0.0001) / Math.sqrt(d2 || 1);
        step.set(x + (d2 ? dx : 1) * scale, z + dz * scale);
        constrain(step);
        clear = false;
      }
      if (clear) {
        position.x = step.x;
        position.z = step.y;
        return;
      }
    }
    // Keep the last clear position if wedged between overlapping obstacles.
  }

  function update(dt, time) {
    if (!listeners || !(dt > 0)) return 0;
    dt = Math.min(dt, 0.08);
    const yaw = keys.has('ArrowLeft') - keys.has('ArrowRight');
    const pitch = keys.has('ArrowUp') - keys.has('ArrowDown');
    if (yaw || pitch) look(yaw * dt * 1.65, pitch * dt * 1.25);

    const forward = keys.has('KeyW') - keys.has('KeyS') + stick.y;
    const right = keys.has('KeyD') - keys.has('KeyA') + stick.x;
    const crouch = keys.has('KeyC');
    const run = keys.has('ShiftLeft') || keys.has('ShiftRight');
    const depth = waterLevel - height(position.x, position.z);
    const immersion = smoothstep(depth, 0, swimDepth);
    const pace = lerp(crouch ? 1.15 : run ? 4.4 : 2.25, run ? 1.65 : 1.08, immersion);
    const speed = pace / Math.max(1, Math.hypot(forward, right));
    const response = lerp(13, 5, immersion);
    const sin = Math.sin(angles.y);
    const cos = Math.cos(angles.y);
    velocity.x = damp(velocity.x, speed * (right * cos - forward * sin), response, dt);
    velocity.y = damp(velocity.y, speed * (-forward * cos - right * sin), response, dt);
    move(dt);

    const floor = height(position.x, position.z);
    // Follow the lake bed until buoyancy takes over, even when crouching.
    const standing = floor + (crouch ? 0.86 : standingEye);
    const eye = floor < waterLevel
      ? Math.max(standing, waterHeight(position.x, position.z, time) + swimmingEye)
      : standing;
    // Let a low or telephoto shot ease back to eye level while retaining input.
    transition = Math.min(1, transition + dt / .66);
    const ease = .09 + .91 * smoothstep(transition, 0, 1);
    position.y = damp(position.y, eye, 12 * ease, dt);
    if (camera.fov !== targetFov) {
      camera.fov = damp(camera.fov, targetFov, 15 * ease, dt);
      if (Math.abs(camera.fov - targetFov) < 0.001) camera.fov = targetFov;
      camera.updateProjectionMatrix();
    }
    return smoothstep(waterLevel - floor, 1, swimDepth);
  }

  return { enable, disable, update };
}
