// 当たり判定を確かめる的(1.8m〜6.8m)
import { createRng, evalBounceY } from '../math.js';
import { scene, geoCache, createLabelTexture } from './stage.js';

const dummies = [];

export function buildDummies() {
  const hitTex = createLabelTexture('HIT!', 'rgba(239, 68, 68, 0.96)', '#ffffff', '#fef08a');
  const specs = [
    { dist: 1.8, angle: -0.58 },
    { dist: 2.8, angle:  0.46 },
    { dist: 3.6, angle: -1.42 },
    { dist: 4.4, angle:  1.28 },
    { dist: 5.5, angle: -2.35 },
    { dist: 6.8, angle:  2.48 }
  ];

  specs.forEach(s => {
    const hx = Math.sin(s.angle) * s.dist;
    const hz = -Math.cos(s.angle) * s.dist;

    const root = new THREE.Group();
    root.position.set(hx, 0, hz);

    const baseMat = new THREE.MeshLambertMaterial({ color: 0x334155 });
    const ped = new THREE.Mesh(geoCache.cyl6, baseMat);
    ped.position.y = 0.1;
    ped.scale.set(0.64, 0.2, 0.64);
    root.add(ped);

    const distTex = createLabelTexture(`${s.dist.toFixed(1)}m`, 'rgba(15, 23, 42, 0.82)', '#38bdf8', 'rgba(56, 189, 248, 0.5)');
    const floorLbl = new THREE.Mesh(
      new THREE.PlaneGeometry(0.84, 0.32),
      new THREE.MeshBasicMaterial({ map: distTex, transparent: true, depthWrite: false })
    );
    floorLbl.rotation.x = -Math.PI / 2;
    floorLbl.position.set(0, 0.02, 0.58);
    root.add(floorLbl);

    const body = new THREE.Group();
    body.position.set(0, 0.2, 0);
    root.add(body);

    const armorMat = new THREE.MeshLambertMaterial({ color: 0xe2e8f0 });
    const coreMat = new THREE.MeshLambertMaterial({ color: 0x38bdf8, emissive: 0x0284c7, emissiveIntensity: 0.35 });

    const torso = new THREE.Mesh(geoCache.octa, armorMat);
    torso.position.y = 0.66;
    torso.scale.set(0.42, 0.54, 0.28);
    body.add(torso);

    const core = new THREE.Mesh(geoCache.box, coreMat);
    core.position.set(0, 0.67, 0.21);
    core.rotation.z = Math.PI / 4;
    core.scale.set(0.18, 0.18, 0.11);
    body.add(core);

    const head = new THREE.Mesh(geoCache.icosa0, armorMat);
    head.position.y = 1.3;
    head.scale.set(0.24, 0.26, 0.24);
    body.add(head);

    const shL = new THREE.Mesh(geoCache.box, baseMat);
    shL.position.set(-0.46, 0.88, 0);
    shL.rotation.z = 0.28;
    shL.scale.set(0.18, 0.26, 0.2);
    body.add(shL);

    const shR = new THREE.Mesh(geoCache.box, baseMat);
    shR.position.set(0.46, 0.88, 0);
    shR.rotation.z = -0.28;
    shR.scale.set(0.18, 0.26, 0.2);
    body.add(shR);

    body.lookAt(0, 0.2, 0);

    const hitSprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: hitTex, transparent: true, depthTest: false }));
    hitSprite.position.set(0, 2.2, 0);
    hitSprite.scale.set(0.96, 0.38, 1);
    hitSprite.visible = false;
    root.add(hitSprite);

    scene.add(root);
    dummies.push({
      root,
      homeXZ: new THREE.Vector2(hx, hz),
      centerWorld: new THREE.Vector3(hx, 0.9, hz),
      body,
      armorMat,
      hitSprite,
      baseYaw: body.rotation.y,
      plannedHit: false,
      vx: 0, vy: 0, vz: 0,
      angVel: new THREE.Vector3()
    });
  });
}

export function computeDummyHitPlan(blastCenter, R, isExplosion) {
  let hits = 0;
  const rng = createRng(9917 + Math.round(blastCenter.x * 10) * 31 + Math.round(blastCenter.z * 10) * 17);
  dummies.forEach(d => {
    const dist3D = d.centerWorld.distanceTo(blastCenter);
    if (isExplosion && dist3D <= R) {
      hits++;
      d.plannedHit = true;
      const out = new THREE.Vector3(d.homeXZ.x - blastCenter.x, 0, d.homeXZ.y - blastCenter.z);
      if (out.lengthSq() < 0.001) out.set(rng() - 0.5, 0, rng() - 0.5);
      out.normalize();
      const closeness = 1.0 - (dist3D / Math.max(0.1, R)) * 0.45;
      const spd = 3.2 + closeness * 3.6;
      d.vx = out.x * spd;
      d.vz = out.z * spd;
      d.vy = 3.1 + closeness * 2.5;
      d.angVel.set((rng() - 0.5) * 7.0, (rng() - 0.5) * 5.5, (rng() - 0.5) * 7.0);
    } else {
      d.plannedHit = false;
    }
  });
  document.getElementById('hud-hit').textContent = `${hits}/${dummies.length}`;
}

export function evaluateDummiesAt(t, preDelay, clock) {
  const hitStart = (preDelay || 0) + 0.02;
  dummies.forEach((d, idx) => {
    if (!d.plannedHit || t < hitStart) {
      d.body.position.set(0, 0.2 + Math.sin(clock * 2.0 + idx) * 0.03, 0);
      d.body.rotation.set(0, d.baseYaw + Math.sin(clock * 0.9 + idx) * 0.04, 0);
      d.armorMat.color.setHex(0xe2e8f0);
      d.armorMat.emissive.setRGB(0, 0, 0);
      d.hitSprite.visible = false;
      return;
    }
    const dtHit = t - hitStart;
    const drag = 1.35;
    const hf = (1 - Math.exp(-drag * dtHit)) / drag;
    const px = d.vx * hf;
    const pz = d.vz * hf;
    const py = evalBounceY(0.2, d.vy, -11.5, 0.42, 0.26, dtHit);
    d.body.position.set(px, py, pz);
    const rf = Math.min(dtHit, 1.35) * Math.exp(-0.35 * Math.max(0, dtHit - 0.4));
    d.body.rotation.set(d.angVel.x * rf, d.baseYaw + d.angVel.y * rf, d.angVel.z * rf);

    const flash = dtHit < 0.16 ? 1.0 : Math.max(0, 1.0 - (dtHit - 0.16) / 0.65);
    d.armorMat.color.setRGB(1.0, 0.92 - flash * 0.52, 0.92 - flash * 0.52);
    d.armorMat.emissive.setRGB(flash * 0.95, flash * 0.25, flash * 0.18);

    d.hitSprite.visible = true;
    const pop = Math.min(1, dtHit / 0.12);
    const sc = 0.85 + Math.sin(pop * Math.PI) * 0.22;
    d.hitSprite.scale.set(0.96 * sc, 0.38 * sc, 1);
    d.hitSprite.position.set(px, py + 1.5, pz);
  });
}
