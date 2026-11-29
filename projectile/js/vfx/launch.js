// 射出と、飛んでいる弾・発射口の輪・閃光の更新
import { state, PALETTES } from '../config.js';
import { scene, sphereCore, sphereOuter, trailTube, ringUnit } from '../scene.js';
import { spawnImpactEffect } from './impact.js';
import { spawnParticle } from './particles.js';
import {
  activeProjectiles,
  activeRings,
  activeFlashes,
  tmpPerpA,
  tmpPerpB,
  UP_AXIS,
  createVfxMaterial,
  setMaterialAlpha,
  easeOutCubic,
  X_AXIS
} from './shared.js';

export function fireMagic() {
  const pal = PALETTES[state.palette];
  const useDither = state.render === 'dither';

  // 発射位置と着弾位置・法線をシーン別に設定
  let startPos, endPos, hitNormal;
  if (state.targetType === 'floor') {
    startPos = new THREE.Vector3(-2.6, 1.85, 0.0);
    endPos = new THREE.Vector3(1.5, 0.0, 0.0);
    hitNormal = new THREE.Vector3(0, 1, 0);
  } else if (state.targetType === 'wall') {
    startPos = new THREE.Vector3(-2.5, 1.45, 0.35);
    endPos = new THREE.Vector3(2.2, 1.25, -0.15);
    hitNormal = new THREE.Vector3(-1, 0, 0);
  } else {
    startPos = new THREE.Vector3(-2.6, 1.35, 0.0);
    endPos = new THREE.Vector3(1.6, 1.35, 0.0);
    hitNormal = new THREE.Vector3(-1, 0.25, 0).normalize();
  }

  const dir = endPos.clone().sub(startPos);
  const totalDist = dir.length();
  dir.normalize();

  // 1. 発射口の極小フラッシュ
  const mfMat = createVfxMaterial(pal.core, state.density, useDither, false);
  const mfMesh = new THREE.Mesh(sphereCore, mfMat);
  mfMesh.position.copy(startPos);
  scene.add(mfMesh);
  activeFlashes.push({
    mesh: mfMesh,
    age: 0,
    maxAge: 0.09,
    startScale: state.headRadius * 1.45,
    endScale: 0.002
  });

  // 2. 発射口の極細リング（標準・二層のみ）
  if (state.style !== 'minimal') {
    const qDir = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), dir);
    const ringDefs = state.style === 'layered'
      ? [
          { delay: 0.0,  maxAge: 0.22, rStart: 0.09, rEnd: 0.36, thick: 0.020, push: 0.36, color: pal.core, op: 0.88 },
          { delay: 0.04, maxAge: 0.26, rStart: 0.07, rEnd: 0.24, thick: 0.013, push: 0.64, color: pal.sub,  op: 0.65 }
        ]
      : [
          { delay: 0.0,  maxAge: 0.22, rStart: 0.09, rEnd: 0.33, thick: 0.018, push: 0.38, color: pal.core, op: 0.82 }
        ];

    ringDefs.forEach((rd) => {
      const mat = createVfxMaterial(rd.color, rd.op * state.density, useDither, true);
      const mesh = new THREE.Mesh(ringUnit, mat);
      mesh.position.copy(startPos);
      mesh.quaternion.copy(qDir);
      mesh.visible = false;
      scene.add(mesh);
      activeRings.push({
        mesh,
        origin: startPos.clone(),
        dir: dir.clone(),
        age: -rd.delay,
        maxAge: rd.maxAge,
        rStart: rd.rStart,
        rEnd: rd.rEnd,
        thick: rd.thick,
        push: rd.push,
        baseOp: rd.op * state.density
      });
    });
  }

  // 3. 丸い先端ヘッド（コア球 + 外側ソフト殻）
  const headGroup = new THREE.Group();
  headGroup.position.copy(startPos);

  const headCoreMat = createVfxMaterial(pal.core, 0.96, useDither, false);
  const headCore = new THREE.Mesh(sphereCore, headCoreMat);
  headCore.scale.setScalar(state.headRadius);
  headGroup.add(headCore);

  let headOuter = null;
  if (state.style !== 'minimal') {
    const headOuterMat = createVfxMaterial(pal.sub, 0.42 * state.density, useDither, false);
    headOuter = new THREE.Mesh(sphereOuter, headOuterMat);
    headOuter.scale.setScalar(state.headRadius * 1.48);
    headGroup.add(headOuter);
  }
  scene.add(headGroup);

  // 4. 先端から滑らかに繋がる細い射線トレーサー
  const trailMat = createVfxMaterial(pal.core, 0.86 * state.density, useDither, false);
  const trailMesh = new THREE.Mesh(trailTube, trailMat);
  const qTrail = new THREE.Quaternion().setFromUnitVectors(UP_AXIS, dir);
  trailMesh.quaternion.copy(qTrail);
  scene.add(trailMesh);

  activeProjectiles.push({
    startPos,
    endPos,
    hitNormal,
    dir,
    totalDist,
    speed: state.speed,
    headRadius: state.headRadius,
    headGroup,
    headCore,
    headOuter,
    trailMesh,
    pal,
    useDither,
    age: 0,
    impacted: false,
    impactTime: totalDist / state.speed,
    tailLag: Math.min(0.16, (totalDist / state.speed) * 0.72),
    streakAccum: 0
  });
}

export function updateProjectiles(dt) {
  for (let i = activeProjectiles.length - 1; i >= 0; i--) {
    const p = activeProjectiles[i];
    p.age += dt;

    const headDist = Math.min(p.totalDist, p.age * p.speed);
    const tailTime = Math.max(0, p.age - p.tailLag);
    const tailDist = Math.min(p.totalDist, tailTime * p.speed * 1.15);

    // 着弾判定
    if (!p.impacted && p.age >= p.impactTime) {
      p.impacted = true;
      p.headGroup.visible = false;
      spawnImpactEffect(p.endPos, p.hitNormal, p.dir);
    }

    // 飛翔中の丸先端と少数の減速丸粒
    const headPos = p.startPos.clone().addScaledVector(p.dir, headDist);
    if (!p.impacted) {
      p.headGroup.position.copy(headPos);

      // 飛翔中も小さな白キューブを少しばらまく
      const emitRate = state.style === 'minimal' ? 3 : (state.style === 'layered' ? 10 : 6);
      p.streakAccum += dt * emitRate;
      while (p.streakAccum >= 1) {
        p.streakAccum -= 1;
        const ref = Math.abs(p.dir.y) > 0.9 ? X_AXIS : UP_AXIS;
        tmpPerpA.crossVectors(ref, p.dir).normalize();
        tmpPerpB.crossVectors(p.dir, tmpPerpA).normalize();
        const ang = Math.random() * Math.PI * 2;
        const rad = p.headRadius * (0.4 + Math.random() * 1.1);

        const spPos = headPos.clone()
          .addScaledVector(p.dir, -0.05)
          .addScaledVector(tmpPerpA, Math.cos(ang) * rad)
          .addScaledVector(tmpPerpB, Math.sin(ang) * rad);
        const spVel = p.dir.clone().multiplyScalar(2.4 + Math.random() * 1.6)
          .addScaledVector(tmpPerpA, (Math.random() - 0.5) * 1.6)
          .addScaledVector(tmpPerpB, (Math.random() - 0.5) * 1.6);

        spawnParticle(spPos, spVel, 0.26 + Math.random() * 0.14, {
          colorHex: p.pal.dust,
          useDither: p.useDither,
          isDot: true,
          thicknessScale: 0.85 + Math.random() * 0.55,
          gravity: 0,
          drag: state.decel * 1.25,
          bounce: 0,
          bouncesLeft: 0
        });
      }
    }

    // 射線チューブの更新（先端から尾へ滑らかに追いついて消える）
    const segLen = Math.max(0, headDist - tailDist);
    if (segLen > 0.005) {
      p.trailMesh.visible = true;
      const midDist = (headDist + tailDist) * 0.5;
      p.trailMesh.position.copy(p.startPos).addScaledVector(p.dir, midDist);
      const fadeOut = p.impacted ? Math.max(0, 1 - (p.age - p.impactTime) / (p.tailLag * 0.95)) : 1;
      const radius = p.headRadius * 0.52 * (0.35 + 0.65 * fadeOut);
      p.trailMesh.scale.set(radius, segLen, radius);
      setMaterialAlpha(p.trailMesh.material, 0.82 * state.density * fadeOut);
    } else {
      p.trailMesh.visible = false;
    }

    // 完了破棄
    if (p.impacted && segLen <= 0.005) {
      scene.remove(p.headGroup);
      scene.remove(p.trailMesh);
      p.headCore.material.dispose();
      if (p.headOuter) p.headOuter.material.dispose();
      p.trailMesh.material.dispose();
      activeProjectiles.splice(i, 1);
    }
  }
}

export function updateRings(dt) {
  for (let i = activeRings.length - 1; i >= 0; i--) {
    const r = activeRings[i];
    r.age += dt;
    if (r.age < 0) continue;

    const t = r.age / r.maxAge;
    if (t >= 1) {
      scene.remove(r.mesh);
      r.mesh.material.dispose();
      activeRings.splice(i, 1);
      continue;
    }

    r.mesh.visible = true;
    const e = easeOutCubic(t);
    const rad = r.rStart + (r.rEnd - r.rStart) * e;
    const fade = Math.pow(1 - t, 1.4);
    r.mesh.position.copy(r.origin).addScaledVector(r.dir, r.push * e);
    r.mesh.scale.set(rad, rad, Math.max(0.02, fade));
    setMaterialAlpha(r.mesh.material, r.baseOp * fade);
  }
}

export function updateFlashes(dt) {
  for (let i = activeFlashes.length - 1; i >= 0; i--) {
    const f = activeFlashes[i];
    f.age += dt;
    const t = f.age / f.maxAge;
    if (t >= 1) {
      scene.remove(f.mesh);
      f.mesh.material.dispose();
      activeFlashes.splice(i, 1);
      continue;
    }
    const e = easeOutCubic(t);
    const sc = f.startScale + (f.endScale - f.startScale) * e;
    f.mesh.scale.setScalar(Math.max(0.001, sc));
    setMaterialAlpha(f.mesh.material, state.density * (1 - t));
  }
}
