// 起爆前の演出(予兆・吸引・タイマー)
import { state, getGroundRadius } from '../config.js';
import { createRng, easeOutCubic, easeInQuad } from '../math.js';
import { geoCache } from '../scene/stage.js';
import { addElement, createBotwShellMaterial, createCelCloudMaterial, createGroundRingMaterial } from './elements.js';

// 予兆チャージ (0.85s)
export function buildTelegraphPhase(origin, R, preDur, pal) {
  const rG = getGroundRadius(R, origin.y);
  if (rG > 0.05) {
    addElement(
      0, preDur,
      geoCache.groundDisc,
      createGroundRingMaterial(pal.groundFill, pal.groundEdge, 0.14),
      (mesh, lt, p) => {
        mesh.position.set(origin.x, 0.023, origin.z);
        mesh.rotation.set(-Math.PI / 2, 0, 0);
        mesh.scale.set(rG, rG, 1);
        mesh.material.uniforms.uRadius.value = rG;
        mesh.material.uniforms.uLineWidth.value = state.groundLineWidth;
        mesh.material.uniforms.uSweep.value = easeOutCubic(p);
        mesh.material.uniforms.uFade.value = 0.55 + 0.45 * Math.sin(lt * 18.0) * 0.5 + p * 0.25;
      },
      'ground',
      1
    );
  }
  addElement(
    0, preDur,
    state.shapeType === 'cube' ? geoCache.box : geoCache.coreSphere,
    createCelCloudMaterial(pal.coreInner, pal.shellCore, pal.coreOuter, 0.35),
    (mesh, lt, p) => {
      mesh.position.copy(origin);
      const beat = 1.0 + Math.sin(p * Math.PI * 8) * (0.14 + p * 0.16);
      mesh.scale.setScalar(0.32 * beat * (1 + p * 0.4));
      mesh.rotation.y = lt * 2.8;
      mesh.material.uniforms.uFade.value = 1.0;
    },
    'magic',
    4
  );
}

// 収束インプロージョン吸引 (0.45s)
export function buildImplosionPhase(origin, R, preDur, pal) {
  const rng = createRng(5521);
  addElement(
    0, preDur,
    geoCache.shellSphere,
    createBotwShellMaterial(pal),
    (mesh, lt, p) => {
      mesh.material.uniforms.uLineWidth.value = state.layers.ground ? state.groundLineWidth : 0;
      mesh.position.copy(origin);
      mesh.scale.setScalar(THREE.MathUtils.lerp(R * 0.85, 0.18, easeInQuad(p)));
      mesh.material.uniforms.uDissolve.value = (1.0 - p) * 0.55;
      mesh.material.uniforms.uFlash.value = p * 0.6;
    },
    'shell',
    8
  );
  for (let i = 0; i < 14; i++) {
    const dir = new THREE.Vector3(rng() - 0.5, rng() - 0.3, rng() - 0.5).normalize();
    const startDist = R * (0.72 + rng() * 0.35);
    const sz = 0.11 + rng() * 0.06;
    addElement(
      0, preDur,
      geoCache.box,
      createCelCloudMaterial(pal.coreInner, pal.shellCore, pal.rim, 0.35),
      (mesh, lt, p) => {
        const dist = THREE.MathUtils.lerp(startDist, 0.1, easeInQuad(p));
        mesh.position.copy(origin).addScaledVector(dir, dist);
        mesh.scale.setScalar(sz * (1 - p * 0.4));
        mesh.rotation.set(lt * 4, lt * 5, lt * 3);
        mesh.material.uniforms.uFade.value = Math.min(1, p * 3.0);
      },
      'magic',
      4
    );
  }
}

// タイマーカウント (/ │)
export function buildTimerPhase(origin, R, preDur, pal) {
  const segCount = 16;
  const ringRad = Math.min(1.5, R * 0.56);
  const rG = getGroundRadius(R, origin.y);
  if (rG > 0.05) {
    addElement(
      0, preDur,
      geoCache.groundDisc,
      createGroundRingMaterial(pal.groundFill, pal.groundEdge, 0.12),
      (mesh, lt, p) => {
        mesh.position.set(origin.x, 0.023, origin.z);
        mesh.rotation.set(-Math.PI / 2, 0, 0);
        mesh.scale.set(rG, rG, 1);
        mesh.material.uniforms.uRadius.value = rG;
        mesh.material.uniforms.uLineWidth.value = state.groundLineWidth;
        mesh.material.uniforms.uSweep.value = p;
        mesh.material.uniforms.uFade.value = 0.65 + 0.25 * Math.sin(lt * 12);
      },
      'ground',
      1
    );
  }
  addElement(
    0, preDur,
    geoCache.octa,
    createCelCloudMaterial(pal.coreInner, pal.shellCore, pal.coreOuter, 0.4),
    (mesh, lt) => {
      mesh.position.copy(origin);
      mesh.scale.setScalar(0.28 * (1 + Math.abs(Math.sin(lt * Math.PI * 3.5)) * 0.22));
      mesh.rotation.y = lt * 2.2;
      mesh.material.uniforms.uFade.value = 1.0;
    },
    'magic',
    4
  );
  for (let i = 0; i < segCount; i++) {
    const ang = Math.PI * 0.5 - (i / segCount) * Math.PI * 2;
    const pos = new THREE.Vector3(origin.x + Math.cos(ang) * ringRad, origin.y + Math.sin(ang) * ringRad, origin.z);
    const vanishAt = ((i + 1) / segCount) * preDur;
    addElement(
      0, vanishAt + 0.16,
      geoCache.box,
      createCelCloudMaterial(pal.rim, pal.shellCore, pal.coreOuter, 0.3),
      (mesh, lt) => {
        mesh.position.copy(pos);
        mesh.rotation.set(0, 0, ang);
        if (lt <= vanishAt) {
          mesh.scale.set(0.1, 0.26, 0.1);
          mesh.material.uniforms.uFade.value = 1.0;
        } else {
          const fp = (lt - vanishAt) / 0.16;
          mesh.scale.set(0.1 * (1 + fp * 0.3), 0.26 * (1 + fp * 0.3), 0.1);
          mesh.material.uniforms.uFade.value = Math.max(0, 1 - fp);
        }
      },
      'magic',
      4
    );
  }
}
