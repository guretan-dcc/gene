// 判定の線と、空中起爆の補助表示
import { state, getEffectMeta, getEffectiveRadius, getGroundRadius } from '../config.js';
import { scene, createLabelTexture, createCircleGeo } from './stage.js';

let hitboxGroup, hitboxSphereWire, hitboxGroundLoop, aerialGuideGroup, aerialLine, aerialGroundRay, aerialLabelSprite;

export function buildHitboxAndAerialGuides() {
  hitboxGroup = new THREE.Group();
  const wireMat = new THREE.LineBasicMaterial({ color: 0x34d399, transparent: true, opacity: 0.58 });
  hitboxSphereWire = new THREE.Group();
  const rEq = new THREE.LineLoop(createCircleGeo(1, 72), wireMat);
  const rMx = new THREE.LineLoop(createCircleGeo(1, 72), wireMat);
  rMx.rotation.x = Math.PI / 2;
  const rMz = new THREE.LineLoop(createCircleGeo(1, 72), wireMat);
  rMz.rotation.z = Math.PI / 2;
  hitboxSphereWire.add(rEq, rMx, rMz);
  hitboxGroup.add(hitboxSphereWire);

  hitboxGroundLoop = new THREE.LineLoop(
    createCircleGeo(1, 72),
    new THREE.LineBasicMaterial({ color: 0x10b981, transparent: true, opacity: 0.9 })
  );
  hitboxGroundLoop.position.y = 0.036;
  hitboxGroup.add(hitboxGroundLoop);
  scene.add(hitboxGroup);

  aerialGuideGroup = new THREE.Group();
  aerialLine = new THREE.Line(
    new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 1, 0)]),
    new THREE.LineBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.9 })
  );
  aerialGroundRay = new THREE.Line(
    new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0.04, 0), new THREE.Vector3(1, 0.04, 0)]),
    new THREE.LineBasicMaterial({ color: 0xfbbf24, transparent: true, opacity: 0.9 })
  );
  aerialLabelSprite = new THREE.Sprite(new THREE.SpriteMaterial({ transparent: true, depthTest: false }));
  aerialLabelSprite.scale.set(1.5, 0.54, 1);
  aerialGuideGroup.add(aerialLine, aerialGroundRay, aerialLabelSprite);
  scene.add(aerialGuideGroup);
}

export function syncHitboxAndGuides() {
  const isExp = getEffectMeta().isExplosion;
  const R = getEffectiveRadius();
  const h = state.height;
  const rG = getGroundRadius(R, h);

  hitboxGroup.visible = isExp && state.layers.hitbox;
  if (isExp) {
    hitboxSphereWire.position.set(state.detonationXZ.x, h, state.detonationXZ.y);
    hitboxSphereWire.scale.setScalar(R);
    if (rG > 0.02) {
      hitboxGroundLoop.visible = true;
      hitboxGroundLoop.position.set(state.detonationXZ.x, 0.036, state.detonationXZ.y);
      hitboxGroundLoop.scale.setScalar(rG);
    } else {
      hitboxGroundLoop.visible = false;
    }
  }

  const showAerial = isExp && state.layers.hitbox && h >= 0.9;
  aerialGuideGroup.visible = showAerial;
  if (showAerial) {
    aerialGuideGroup.position.set(state.detonationXZ.x, 0, state.detonationXZ.y);
    aerialLine.scale.set(1, h, 1);
    aerialGroundRay.visible = rG > 0.05;
    aerialGroundRay.scale.set(Math.max(0.01, rG), 1, 1);
    const txt = rG > 0.01 ? `H=${h.toFixed(1)}m / r=${rG.toFixed(2)}m` : `H=${h.toFixed(1)}m (非接地)`;
    if (aerialLabelSprite.material.map) aerialLabelSprite.material.map.dispose();
    aerialLabelSprite.material.map = createLabelTexture(txt, 'rgba(15, 23, 42, 0.88)', '#fef08a', '#38bdf8');
    aerialLabelSprite.material.needsUpdate = true;
    aerialLabelSprite.position.set(0.95, h * 0.52, 0);
  }

  document.getElementById('hud-radius').textContent = R.toFixed(2) + 'm';
  document.getElementById('hud-ground-r').textContent = rG > 0.01 ? rG.toFixed(2) + 'm' : '非接地';
  document.getElementById('hud-height').textContent = h.toFixed(2) + 'm';
}
