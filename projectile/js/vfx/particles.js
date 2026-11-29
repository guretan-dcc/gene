// 減速して消えるキューブ
import { state } from '../config.js';
import { scene, cubeStreak, cubeDot } from '../scene.js';
import { activeParticles, createVfxMaterial, setMaterialAlpha } from './shared.js';

export function spawnParticle(pos, vel, maxAge, opts) {
  const geom = opts.isDot ? cubeDot : cubeStreak;
  const mat = createVfxMaterial(opts.colorHex, state.density, opts.useDither, false);
  const mesh = new THREE.Mesh(geom, mat);
  mesh.position.copy(pos);
  // ばらまくキューブごとに初期の傾きを持たせる
  mesh.rotation.set(
    Math.random() * Math.PI,
    Math.random() * Math.PI,
    Math.random() * Math.PI
  );
  scene.add(mesh);

  const initSpeed = Math.max(0.001, vel.length());
  activeParticles.push({
    mesh,
    vel: vel.clone(),
    spinVel: new THREE.Vector3(
      (Math.random() - 0.5) * 8.0,
      (Math.random() - 0.5) * 8.0,
      (Math.random() - 0.5) * 8.0
    ),
    initSpeed,
    age: 0,
    maxAge,
    isDot: !!opts.isDot,
    lengthScale: opts.lengthScale || 1.0,
    thicknessScale: opts.thicknessScale || 1.0,
    gravity: opts.gravity !== undefined ? opts.gravity : 0,
    drag: opts.drag !== undefined ? opts.drag : state.decel,
    bounce: opts.bounce || 0,
    bouncesLeft: opts.bouncesLeft || 0,
    collideWall: !!opts.collideWall,
    baseOpacity: opts.baseOpacity !== undefined ? opts.baseOpacity : state.density
  });
}

// 重力と強い減速で動かし、縮めながら消す
export function updateParticles(dt) {
  for (let i = activeParticles.length - 1; i >= 0; i--) {
    const pt = activeParticles[i];
    pt.age += dt;
    const t = pt.age / pt.maxAge;
    if (t >= 1) {
      scene.remove(pt.mesh);
      pt.mesh.material.dispose();
      activeParticles.splice(i, 1);
      continue;
    }

    // 重力 & 指数関数的な強い減速（飛び出した直後にスーッとブレーキがかかる）
    pt.vel.y -= pt.gravity * dt;
    const damp = Math.exp(-pt.drag * dt);
    pt.vel.multiplyScalar(damp);
    pt.mesh.position.addScaledVector(pt.vel, dt);

    // 弾みモード時の床・壁バウンド
    if (pt.bouncesLeft > 0) {
      if (pt.mesh.position.y < 0.03 && pt.vel.y < 0) {
        pt.mesh.position.y = 0.03;
        pt.vel.y = -pt.vel.y * pt.bounce;
        pt.vel.x *= 0.85;
        pt.vel.z *= 0.85;
        pt.bouncesLeft--;
      }
      if (pt.collideWall && pt.mesh.position.x > 2.18 && pt.vel.x > 0) {
        pt.mesh.position.x = 2.18;
        pt.vel.x = -pt.vel.x * pt.bounce;
        pt.bouncesLeft--;
      }
    }

    // 後半にかけて滑らかに縮みながらディザ抜けで消える
    const lifeRemain = 1 - t;
    const scaleFade = Math.pow(lifeRemain, 0.75);
    const alphaFade = Math.pow(lifeRemain, 1.35);

    // キューブの緩やかな回転
    pt.mesh.rotation.x += pt.spinVel.x * dt * (0.3 + 0.7 * lifeRemain);
    pt.mesh.rotation.y += pt.spinVel.y * dt * (0.3 + 0.7 * lifeRemain);
    pt.mesh.rotation.z += pt.spinVel.z * dt * (0.3 + 0.7 * lifeRemain);

    if (pt.isDot) {
      const s = pt.thicknessScale * scaleFade;
      pt.mesh.scale.setScalar(Math.max(0.001, s));
    } else {
      // 立方体の比率を崩さず、減速と消滅に合わせて正立方体のままサイズ変化させる
      const spd = pt.vel.length();
      const spdRatio = Math.min(1.2, spd / pt.initSpeed);
      const cubeSize = pt.thicknessScale * (0.45 + 0.65 * spdRatio) * scaleFade;
      pt.mesh.scale.setScalar(Math.max(0.001, cubeSize));
    }

    setMaterialAlpha(pt.mesh.material, pt.baseOpacity * alphaFade);
  }
}
