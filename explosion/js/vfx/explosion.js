// 爆発: 外殻・中心の閃光・地面の輪・破片
import { state, getGroundRadius } from '../config.js';
import { createRng, evalExpandScaleFactor, evalBounceY } from '../math.js';
import { geoCache } from '../scene/stage.js';
import { RAY_VERT } from '../shaders.js';
import { rayMotion, sparkMotion, glowAmount } from './flash.js';
import {
  getDitherScale,
  addElement,
  createBotwShellMaterial,
  createCelCloudMaterial,
  createGroundRingMaterial
} from './elements.js';

export function buildCleanBotwExplosion(origin, R, t0, pal, opts) {
  opts = opts || {};
  const rng = createRng(state.seedCounter + Math.round(origin.x * 13 + origin.z * 29));

  const expandDur = state.expandDuration;
  const holdDur = state.holdDuration;
  const dissolveDur = state.dissolveDuration;
  const shellTotal = expandDur + holdDur + dissolveDur;
  const rGround = getGroundRadius(R, origin.y);

  // [Layer: shell] 1) 外殻ブラストドーム（完全不透明＋ネイティブ1px 4x4 Bayerディザで実半径 R を明示）
  // 奥の面も描いて、中身に奥行きを出す
  const shellMaterial = createBotwShellMaterial(pal);
  shellMaterial.side = THREE.DoubleSide;
  addElement(
    t0, t0 + shellTotal,
    geoCache.shellSphere,
    shellMaterial,
    (mesh, lt) => {
      mesh.position.copy(origin);
      mesh.material.uniforms.uCenterDither.value = state.centerDither;
      mesh.material.uniforms.uDitherScale.value = getDitherScale();
      // 'core' の表示を切ると中央の光も消す
      mesh.material.uniforms.uGlow.value = state.layers.core
        ? state.centerGlow * glowAmount(lt, expandDur, holdDur)
        : 0;
      if (lt < expandDur) {
        const p = lt / Math.max(0.001, expandDur);
        mesh.scale.setScalar(R * evalExpandScaleFactor(p));
        mesh.material.uniforms.uDissolve.value = 0.0;
        mesh.material.uniforms.uFlash.value = Math.pow(1.0 - p, 1.6);
      } else if (lt < expandDur + holdDur) {
        const hp = (lt - expandDur) / Math.max(0.001, holdDur);
        const pulse = 1.0 + Math.sin(hp * Math.PI * 2.0) * 0.01;
        mesh.scale.setScalar(R * pulse);
        mesh.material.uniforms.uDissolve.value = 0.0;
        mesh.material.uniforms.uFlash.value = 0.05 * (1.0 - hp);
      } else {
        const dp = Math.min(1, (lt - expandDur - holdDur) / Math.max(0.001, dissolveDur));
        mesh.scale.setScalar(R * (1.0 + dp * 0.02));
        mesh.material.uniforms.uDissolve.value = dp;
        mesh.material.uniforms.uFlash.value = 0.0;
      }
    },
    'shell',
    8
  );

  // [Layer: core] 2) 起爆の閃光: 長い光の筋と、飛び散る火花(flash.js)
  const bursts = [
    [geoCache.rays, lt => rayMotion(lt, expandDur), true],
    [geoCache.sparks, lt => sparkMotion(lt, expandDur, holdDur), false]
  ];
  for (const [geo, motionAt, inFront] of bursts) {
    const material = createCelCloudMaterial(pal.rim, pal.rim, '#000000', 0);
    if (inFront) material.vertexShader = RAY_VERT;
    addElement(
      t0, t0 + shellTotal,
      geo,
      material,
      (mesh, lt) => {
        const motion = motionAt(lt);
        mesh.visible = motion.visible;
        mesh.position.set(origin.x, origin.y - R * (motion.drop || 0), origin.z);
        mesh.scale.setScalar(R * motion.reach);
        mesh.material.uniforms.uDitherScale.value = getDitherScale();
        mesh.material.uniforms.uFade.value = motion.fade;
      },
      'core',
      5
    );
  }

  // [Layer: ground] 3) 極細でシャープな平面地面交差リング (r_ground = sqrt(R^2 - H^2), 4x4 Bayer消散)
  if (rGround > 0.04) {
    addElement(
      t0, t0 + shellTotal,
      geoCache.groundDisc,
      createGroundRingMaterial(pal.groundFill, pal.groundEdge, 0.0),
      (mesh, lt) => {
        mesh.position.set(origin.x, 0.025, origin.z);
        mesh.rotation.set(-Math.PI / 2, 0, 0);
        mesh.material.uniforms.uTime.value = lt;
        mesh.material.uniforms.uSweep.value = 1.0;
        mesh.material.uniforms.uLineWidth.value = state.groundLineWidth;
        mesh.material.uniforms.uDitherScale.value = getDitherScale();
        if (lt < expandDur) {
          const curR = Math.max(0.08, rGround * evalExpandScaleFactor(lt / Math.max(0.001, expandDur)));
          mesh.scale.set(curR, curR, 1);
          mesh.material.uniforms.uRadius.value = curR;
          mesh.material.uniforms.uFade.value = 1.0;
        } else if (lt < expandDur + holdDur) {
          mesh.scale.set(rGround, rGround, 1);
          mesh.material.uniforms.uRadius.value = rGround;
          mesh.material.uniforms.uFade.value = 1.0;
        } else {
          const dp = Math.min(1, (lt - expandDur - holdDur) / Math.max(0.001, dissolveDur));
          mesh.scale.set(rGround, rGround, 1);
          mesh.material.uniforms.uRadius.value = rGround;
          mesh.material.uniforms.uFade.value = Math.pow(1.0 - dp, 1.15);
        }
      },
      'ground',
      2
    );
  }

  // 3) ローポリ破片ポップ（エフェクト5専用：白＆テーマカラーのmyWorldキューブが跳ねる）
  if (opts.hasDebris) {
    const debrisCount = 20;
    for (let i = 0; i < debrisCount; i++) {
      const ang = (i / debrisCount) * Math.PI * 2 + (rng() - 0.5) * 0.35;
      const elev = 0.45 + rng() * 0.85;
      const dir = new THREE.Vector3(Math.cos(ang), elev, Math.sin(ang)).normalize();
      const spd = R * (0.62 + rng() * 0.58);
      const vx = dir.x * spd, vy = dir.y * spd * 1.1, vz = dir.z * spd;
      const sz = (0.14 + rng() * 0.11) * Math.min(1.3, R / 3.8);
      const spin = new THREE.Vector3((rng() - 0.5) * 8, (rng() - 0.5) * 8, (rng() - 0.5) * 8);
      const life = Math.max(0.9, shellTotal * (0.76 + rng() * 0.24));
      const litC = i % 2 === 0 ? pal.debrisA : pal.debrisB;
      const shdC = i % 2 === 0 ? '#cbd5e1' : pal.shellCore;

      addElement(
        t0, t0 + life,
        geoCache.box,
        createCelCloudMaterial(litC, shdC, pal.coreOuter, 0.12),
        (mesh, lt, p) => {
          const drag = 0.7;
          const hf = (1 - Math.exp(-drag * lt)) / drag;
          const py = evalBounceY(origin.y + 0.15, vy, -12.0, 0.5, sz * 0.5, lt);
          mesh.position.set(origin.x + vx * hf, py, origin.z + vz * hf);
          mesh.scale.setScalar(sz);
          mesh.rotation.set(spin.x * lt, spin.y * lt, spin.z * lt);
          mesh.material.uniforms.uDitherScale.value = getDitherScale();
          mesh.material.uniforms.uFade.value = p < 0.55 ? 1.0 : Math.max(0, 1.0 - (p - 0.55) / 0.45);
        },
        'magic',
        3
      );
    }
  }
}
