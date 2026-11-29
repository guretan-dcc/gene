// カメラの操作(縦長の画面では自動で引く)
import { state } from '../config.js';
import { groundRayPlane } from './environment.js';
import { camera } from './stage.js';
import { rebuildAndPlay } from '../timeline.js';
import { showToast } from '../ui.js';

const camCtrl = {
  yaw: 0.48,
  pitch: 0.36,
  distance: 11.4,
  target: new THREE.Vector3(0, 1.25, 0),
  desiredYaw: 0.48,
  desiredPitch: 0.36,
  desiredDistance: 11.4,
  desiredTarget: new THREE.Vector3(0, 1.25, 0),
  dragging: false,
  button: 0,
  lastX: 0,
  lastY: 0,
  pinchDist: 0
};

function getPortraitZoomMultiplier() {
  const aspect = (camera && camera.aspect) ? camera.aspect : 1.0;
  if (aspect < 1.0) {
    return THREE.MathUtils.clamp(1.18 / aspect, 1.0, 2.25);
  }
  return 1.0;
}

export function applyCameraPreset(preset) {
  state.camPreset = preset;
  const cx = state.detonationXZ.x;
  const cz = state.detonationXZ.y;
  if (preset === 'orbit') {
    camCtrl.desiredYaw = 0.48;
    camCtrl.desiredPitch = 0.36;
    camCtrl.desiredDistance = 11.4;
    camCtrl.desiredTarget.set(cx, 1.25, cz);
  } else if (preset === 'topdown') {
    camCtrl.desiredYaw = 0.0;
    camCtrl.desiredPitch = 1.49;
    camCtrl.desiredDistance = 14.5;
    camCtrl.desiredTarget.set(cx, 0.0, cz);
  } else if (preset === 'side') {
    camCtrl.desiredYaw = 0.0;
    camCtrl.desiredPitch = 0.08;
    camCtrl.desiredDistance = 10.8;
    camCtrl.desiredTarget.set(cx, Math.max(1.3, state.height * 0.8), cz);
  } else if (preset === 'vr_fpv') {
    camCtrl.desiredYaw = 0.0;
    camCtrl.desiredPitch = -0.04;
    camCtrl.desiredDistance = 0.01;
    camCtrl.desiredTarget.set(0, 1.6, 6.8);
  }
}

export function updateCamera(dt, t, preDelay, isExplosion) {
  const k = Math.min(1, dt * 8.5);
  camCtrl.yaw += (camCtrl.desiredYaw - camCtrl.yaw) * k;
  camCtrl.pitch += (camCtrl.desiredPitch - camCtrl.pitch) * k;
  camCtrl.distance += (camCtrl.desiredDistance - camCtrl.distance) * k;
  camCtrl.target.lerp(camCtrl.desiredTarget, k);

  const pos = new THREE.Vector3();
  const look = new THREE.Vector3();

  if (state.camPreset === 'vr_fpv') {
    pos.copy(camCtrl.target);
    const dir = new THREE.Vector3(
      Math.sin(camCtrl.yaw) * Math.cos(camCtrl.pitch),
      Math.sin(camCtrl.pitch),
      -Math.cos(camCtrl.yaw) * Math.cos(camCtrl.pitch)
    );
    look.copy(pos).addScaledVector(dir, 5.0);
  } else {
    const effDist = camCtrl.distance * getPortraitZoomMultiplier();
    const cosP = Math.cos(camCtrl.pitch);
    pos.set(
      camCtrl.target.x + Math.sin(camCtrl.yaw) * cosP * effDist,
      camCtrl.target.y + Math.sin(camCtrl.pitch) * effDist,
      camCtrl.target.z + Math.cos(camCtrl.yaw) * cosP * effDist
    );
    look.copy(camCtrl.target);
  }

  const lt = t - (preDelay || 0);
  if (!state.paused && !state.scrubbing && isExplosion && lt >= 0 && lt < 0.34) {
    const env = Math.pow(1 - lt / 0.34, 2.0) * 0.14;
    pos.x += Math.sin(lt * 54) * env;
    pos.y += Math.cos(lt * 67) * env;
  }

  camera.position.copy(pos);
  camera.lookAt(look);
}

const raycaster = new THREE.Raycaster();
const pointerNDC = new THREE.Vector2();

export function setupCameraControls(dom) {
  dom.addEventListener('contextmenu', e => e.preventDefault());

  dom.addEventListener('mousedown', e => {
    if (e.button === 0 && e.shiftKey) {
      const rect = dom.getBoundingClientRect();
      pointerNDC.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointerNDC.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointerNDC, camera);
      const hits = raycaster.intersectObject(groundRayPlane);
      if (hits.length > 0) {
        const pt = hits[0].point;
        state.detonationXZ.set(
          THREE.MathUtils.clamp(pt.x, -6.5, 6.5),
          THREE.MathUtils.clamp(pt.z, -6.5, 6.5)
        );
        rebuildAndPlay(true);
        showToast(`(${state.detonationXZ.x.toFixed(1)}m, ${state.detonationXZ.y.toFixed(1)}m) で起爆`);
        return;
      }
    }
    camCtrl.dragging = true;
    camCtrl.button = e.button;
    camCtrl.lastX = e.clientX;
    camCtrl.lastY = e.clientY;
  });

  window.addEventListener('mousemove', e => {
    if (!camCtrl.dragging) return;
    const dx = e.clientX - camCtrl.lastX;
    const dy = e.clientY - camCtrl.lastY;
    camCtrl.lastX = e.clientX;
    camCtrl.lastY = e.clientY;
    if (camCtrl.button === 0) {
      if (state.camPreset === 'vr_fpv') {
        camCtrl.desiredYaw -= dx * 0.004;
        camCtrl.desiredPitch = THREE.MathUtils.clamp(camCtrl.desiredPitch - dy * 0.004, -0.45, 0.55);
      } else {
        camCtrl.desiredYaw -= dx * 0.007;
        camCtrl.desiredPitch = THREE.MathUtils.clamp(camCtrl.desiredPitch + dy * 0.0065, -0.15, 1.52);
      }
    } else if (camCtrl.button === 2 && state.camPreset !== 'vr_fpv') {
      const pan = camCtrl.desiredDistance * 0.0014;
      const right = new THREE.Vector3(Math.cos(camCtrl.yaw), 0, -Math.sin(camCtrl.yaw));
      camCtrl.desiredTarget.addScaledVector(right, -dx * pan);
      camCtrl.desiredTarget.y = THREE.MathUtils.clamp(camCtrl.desiredTarget.y + dy * pan, -1, 6);
    }
  });

  window.addEventListener('mouseup', () => { camCtrl.dragging = false; });

  dom.addEventListener('wheel', e => {
    e.preventDefault();
    if (state.camPreset === 'vr_fpv') return;
    camCtrl.desiredDistance = THREE.MathUtils.clamp(camCtrl.desiredDistance * (1 + e.deltaY * 0.001), 2.5, 26.0);
  }, { passive: false });

  dom.addEventListener('touchstart', e => {
    if (e.touches.length === 1) {
      camCtrl.dragging = true;
      camCtrl.button = 0;
      camCtrl.lastX = e.touches[0].clientX;
      camCtrl.lastY = e.touches[0].clientY;
    } else if (e.touches.length === 2) {
      camCtrl.dragging = false;
      camCtrl.pinchDist = Math.hypot(
        e.touches[0].clientX - e.touches[1].clientX,
        e.touches[0].clientY - e.touches[1].clientY
      );
    }
  }, { passive: true });

  dom.addEventListener('touchmove', e => {
    if (e.touches.length === 1 && camCtrl.dragging) {
      const dx = e.touches[0].clientX - camCtrl.lastX;
      const dy = e.touches[0].clientY - camCtrl.lastY;
      camCtrl.lastX = e.touches[0].clientX;
      camCtrl.lastY = e.touches[0].clientY;
      camCtrl.desiredYaw -= dx * 0.008;
      camCtrl.desiredPitch = THREE.MathUtils.clamp(camCtrl.desiredPitch + dy * 0.007, -0.15, 1.52);
    } else if (e.touches.length === 2 && state.camPreset !== 'vr_fpv') {
      const dist = Math.hypot(
        e.touches[0].clientX - e.touches[1].clientX,
        e.touches[0].clientY - e.touches[1].clientY
      );
      if (camCtrl.pinchDist > 0) {
        camCtrl.desiredDistance = THREE.MathUtils.clamp(camCtrl.desiredDistance * (camCtrl.pinchDist / dist), 2.5, 26.0);
      }
      camCtrl.pinchDist = dist;
    }
  }, { passive: true });

  dom.addEventListener('touchend', () => {
    camCtrl.dragging = false;
    camCtrl.pinchDist = 0;
  });
}
