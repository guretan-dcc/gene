// 着弾したときの反射
import { state, PALETTES } from '../config.js';
import { scene, sphereCore } from '../scene.js';
import { spawnParticle } from './particles.js';
import { X_AXIS, activeFlashes, UP_AXIS, createVfxMaterial } from './shared.js';

export function spawnImpactEffect(point, normal, incomingDir) {
  const pal = PALETTES[state.palette];
  const useDither = state.render === 'dither';

  // 鏡面反射方向: R = I - 2 * dot(I, N) * N
  const dotIN = incomingDir.dot(normal);
  const reflectDir = incomingDir.clone().addScaledVector(normal, -2 * dotIN).normalize();

  // 反射軸の直交基底
  const refAxis = Math.abs(reflectDir.y) > 0.9 ? X_AXIS : UP_AXIS;
  const reflU = new THREE.Vector3().crossVectors(refAxis, reflectDir).normalize();
  const reflV = new THREE.Vector3().crossVectors(reflectDir, reflU).normalize();

  // 法線の直交基底
  const normRef = Math.abs(normal.y) > 0.9 ? X_AXIS : UP_AXIS;
  const tanU = new THREE.Vector3().crossVectors(normRef, normal).normalize();
  const tanV = new THREE.Vector3().crossVectors(normal, tanU).normalize();

  // 1. 接触点の一瞬フラッシュ（地面に模様を残さずスッと消える）
  const coreMat = createVfxMaterial(pal.core, state.density, useDither, false);
  const coreMesh = new THREE.Mesh(sphereCore, coreMat);
  coreMesh.position.copy(point).addScaledVector(normal, 0.025);
  scene.add(coreMesh);
  activeFlashes.push({
    mesh: coreMesh,
    age: 0,
    maxAge: 0.12,
    startScale: state.headRadius * 1.85,
    endScale: 0.002
  });

  const isWallMode = state.targetType === 'wall';
  const isAirMode = state.targetType === 'air';
  const speedRatio = state.speed / 22;
  const isBounceMode = state.impactMode === 'bounce';
  const dragVal = state.decel;

  // 2. 大きめ反射ストリーク（3本だけ。出た直後は速く、スーッと減速して丸く縮みながら消える）
  const streakCount = 3;
  for (let i = 0; i < streakCount; i++) {
    const az = (i / streakCount) * Math.PI * 2 + Math.random() * 0.9;
    const coneSpread = 0.10 + Math.random() * 0.30;
    const dir = reflectDir.clone()
      .addScaledVector(reflU, Math.cos(az) * coneSpread)
      .addScaledVector(reflV, Math.sin(az) * coneSpread)
      .normalize();

    if (!isAirMode && dir.dot(normal) < 0.22) {
      dir.addScaledVector(normal, 0.32 - dir.dot(normal)).normalize();
    }

    // 減速が強いぶん初速をしっかり与えて「シュッ…スーッ…」と止める
    const spd = (5.2 + Math.random() * 3.4) * (0.85 + speedRatio * 0.20);
    const startPos = point.clone().addScaledVector(normal, 0.04);

    spawnParticle(startPos, dir.multiplyScalar(spd), 0.42 + Math.random() * 0.18, {
      colorHex: i === 0 ? pal.core : pal.sub,
      useDither,
      isDot: false,
      lengthScale: 1.05 + Math.random() * 0.45,
      thicknessScale: 1.25 + Math.random() * 0.45,
      gravity: isBounceMode ? (isAirMode ? 0.5 : 5.8) : 0.45,
      drag: isBounceMode ? dragVal * 0.55 : dragVal,
      bounce: isBounceMode ? 0.65 : 0.0,
      bouncesLeft: isBounceMode ? 2 : 0,
      collideWall: isWallMode
    });
  }

  // 3. ばらまく減速キューブ（3〜5個。飛び出して減速しながら消える）
  const dotCount = state.impactMode === 'trigger' ? 4 : 5;
  for (let i = 0; i < dotCount; i++) {
    const az = (i / dotCount) * Math.PI * 2 + Math.random() * 1.1;
    const coneSpread = 0.24 + Math.random() * 0.55;
    const dir = reflectDir.clone()
      .addScaledVector(reflU, Math.cos(az) * coneSpread)
      .addScaledVector(reflV, Math.sin(az) * coneSpread)
      .normalize();

    if (!isAirMode && dir.dot(normal) < 0.25) {
      dir.addScaledVector(normal, 0.35 - dir.dot(normal)).normalize();
    }

    const spd = (4.4 + Math.random() * 3.2) * (0.85 + speedRatio * 0.18);
    const startPos = point.clone().addScaledVector(normal, 0.045);

    spawnParticle(startPos, dir.multiplyScalar(spd), 0.52 + Math.random() * 0.24, {
      colorHex: i % 2 === 0 ? pal.core : pal.dust,
      useDither,
      isDot: true,
      thicknessScale: 1.25 + Math.random() * 0.65,
      gravity: isBounceMode ? (isAirMode ? 0.8 : 7.2) : 0.65,
      drag: isBounceMode ? dragVal * 0.50 : dragVal * 0.92,
      bounce: isBounceMode ? 0.72 : 0.0,
      bouncesLeft: isBounceMode ? 2 : 0,
      collideWall: isWallMode
    });
  }

  // 4. 「減速+余韻」モード時のみ：着弾点から白キューブを2個ゆっくり浮き上がらせて減速消散
  if (state.impactMode === 'trigger') {
    for (let i = 0; i < 2; i++) {
      const ang = i * Math.PI + Math.random() * 0.8;
      const offsetR = 0.05 + Math.random() * 0.06;
      const startPos = point.clone()
        .addScaledVector(normal, 0.05)
        .addScaledVector(tanU, Math.cos(ang) * offsetR)
        .addScaledVector(tanV, Math.sin(ang) * offsetR);
      const vel = normal.clone().multiplyScalar(1.8 + Math.random() * 0.8)
        .addScaledVector(tanU, Math.cos(ang) * 0.45)
        .addScaledVector(tanV, Math.sin(ang) * 0.45);

      spawnParticle(startPos, vel, 0.62 + Math.random() * 0.20, {
        colorHex: pal.sub,
        useDither,
        isDot: true,
        thicknessScale: 1.45 + Math.random() * 0.40,
        gravity: -0.25,
        drag: dragVal * 0.85,
        bounce: 0,
        bouncesLeft: 0,
        collideWall: false
      });
    }
  }
}
