// 爆発以外の魔法エフェクト
import { state } from '../config.js';
import { createRng, easeOutQuart, easeOutCubic, easeOutBack } from '../math.js';
import { geoCache } from '../scene/stage.js';
import { addElement, createCelCloudMaterial } from './elements.js';

function addMagicRing(startT, dur, center, euler, rFrom, rTo, litHex, shadeHex) {
  addElement(
    startT, startT + dur,
    geoCache.magicRing,
    createCelCloudMaterial(litHex, shadeHex, litHex, 0.32),
    (mesh, lt, p) => {
      mesh.position.copy(center);
      mesh.rotation.copy(euler);
      mesh.rotation.z += lt * 0.4;
      const cur = THREE.MathUtils.lerp(rFrom, rTo, easeOutQuart(p));
      mesh.scale.setScalar(cur);
      mesh.material.uniforms.uFade.value = p < 0.35 ? 1.0 : Math.pow(1 - (p - 0.35) / 0.65, 1.15);
    },
    'magic',
    6
  );
}

export function buildMagicEffect(effectId, center, pal) {
  const rng = createRng(7013);
  const objGeo = state.shapeType === 'cube' ? geoCache.box : geoCache.icosa2;
  const objBaseSz = state.shapeType === 'cube' ? 1.25 : 0.78;

  if (effectId === 'magic_cast_tap') {
    const rad = 0.95;
    const pts = [];
    if (state.shapeType === 'sphere') {
      for (let i = 0; i <= 20; i++) {
        const a = (i / 20) * Math.PI * 2 + Math.PI / 2;
        pts.push(new THREE.Vector3(center.x + Math.cos(a) * rad, center.y + Math.sin(a) * rad, center.z));
      }
    } else {
      const r = rad * 0.84;
      const c = [
        new THREE.Vector3(center.x - r, center.y + r, center.z),
        new THREE.Vector3(center.x + r, center.y + r, center.z),
        new THREE.Vector3(center.x + r, center.y - r, center.z),
        new THREE.Vector3(center.x - r, center.y - r, center.z),
        new THREE.Vector3(center.x - r, center.y + r, center.z)
      ];
      for (let e = 0; e < 4; e++) {
        for (let j = 0; j < 4; j++) pts.push(new THREE.Vector3().lerpVectors(c[e], c[e + 1], j / 4));
      }
      pts.push(c[4].clone());
    }
    const drawDur = 0.72, tapAt = 0.96;
    for (let i = 1; i < pts.length; i++) {
      const segT = (i / (pts.length - 1)) * drawDur;
      const p0 = pts[i - 1], p1 = pts[i];
      const diff = new THREE.Vector3().subVectors(p1, p0);
      const mid = new THREE.Vector3().addVectors(p0, p1).multiplyScalar(0.5);
      const quat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), diff.clone().normalize());
      addElement(
        segT, tapAt + 1.0,
        geoCache.cyl6,
        createCelCloudMaterial(pal.rim, pal.shellCore, pal.shellCore, 0.35),
        (mesh, lt) => {
          mesh.position.copy(mid);
          mesh.quaternion.copy(quat);
          mesh.scale.set(0.07, diff.length() + 0.035, 0.07);
          const after = (segT + lt) - tapAt;
          mesh.material.uniforms.uFade.value = after <= 0 ? 1.0 : Math.max(0, 1 - after / 1.0);
        },
        'magic',
        5
      );
    }
    addMagicRing(tapAt, 1.35, center, new THREE.Euler(0, 0, 0), 0.3, 2.7, pal.rim, pal.shellCore);
    addMagicRing(tapAt + 0.14, 1.2, center, new THREE.Euler(0, 0, 0), 0.22, 2.0, '#ffffff', pal.rim);
  } else if (effectId === 'magic_spawn') {
    addElement(
      0, 2.35,
      objGeo,
      createCelCloudMaterial('#ffffff', '#cbd5e1', pal.shellCore, 0.08),
      (mesh, lt, p) => {
        mesh.position.copy(center);
        mesh.rotation.y = lt * 0.55;
        const rev = Math.min(1, lt / 0.95);
        mesh.scale.setScalar(objBaseSz * THREE.MathUtils.lerp(0.84, 1.0, easeOutBack(rev)));
        mesh.material.uniforms.uHeightReveal.value = THREE.MathUtils.lerp(-1.1, 1.35, easeOutCubic(rev));
        mesh.material.uniforms.uFade.value = p > 0.85 ? 1 - (p - 0.85) / 0.15 : 1.0;
      },
      'magic',
      4
    );
    addElement(
      0, 1.05,
      geoCache.magicRing,
      createCelCloudMaterial(pal.rim, pal.shellCore, pal.shellCore, 0.45),
      (mesh, lt, p) => {
        mesh.position.set(center.x, center.y + THREE.MathUtils.lerp(-0.75, 0.82, easeOutCubic(p)), center.z);
        mesh.rotation.set(Math.PI / 2, 0, lt);
        mesh.scale.setScalar(1.08);
        mesh.material.uniforms.uFade.value = p < 0.7 ? 1.0 : (1 - (p - 0.7) / 0.3);
      },
      'magic',
      6
    );
    addMagicRing(0.08, 1.3, new THREE.Vector3(center.x, 0.06, center.z), new THREE.Euler(Math.PI / 2, 0, 0), 0.3, 2.4, pal.rim, pal.shellCore);
  } else if (effectId === 'magic_despawn') {
    addElement(
      0, 2.2,
      objGeo,
      createCelCloudMaterial('#ffffff', '#cbd5e1', pal.shellCore, 0.05),
      (mesh, lt) => {
        mesh.position.copy(center);
        mesh.rotation.y = lt * 0.5;
        mesh.scale.setScalar(objBaseSz);
        mesh.material.uniforms.uFade.value = lt < 0.45 ? 1.0 : Math.max(0, 1.0 - (lt - 0.45) / 1.25);
      },
      'magic',
      4
    );
    for (let i = 0; i < 18; i++) {
      const st = 0.38 + (i / 18) * 0.95;
      const off = new THREE.Vector3((rng() - 0.5) * 1.1, (rng() - 0.5) * 0.9, (rng() - 0.5) * 1.1);
      const msz = 0.08 + rng() * 0.06;
      const rise = 1.1 + rng() * 0.65;
      addElement(
        st, st + 0.9,
        geoCache.box,
        createCelCloudMaterial('#ffffff', pal.rim, pal.shellCore, 0.25),
        (mesh, lt, p) => {
          mesh.position.set(center.x + off.x, center.y + off.y + rise * lt, center.z + off.z);
          mesh.rotation.set(lt * 2.5, lt * 3, lt * 2);
          mesh.scale.setScalar(msz * (1 - p * 0.45));
          mesh.material.uniforms.uFade.value = Math.max(0, 1 - p);
        },
        'magic',
        5
      );
    }
  } else if (effectId === 'magic_scale') {
    addElement(
      0, 2.9,
      objGeo,
      createCelCloudMaterial('#ffffff', '#cbd5e1', pal.shellCore, 0.08),
      (mesh, lt, p) => {
        mesh.position.copy(center);
        mesh.rotation.y = lt * 0.6;
        let mult = 1.0;
        if (lt < 0.3) mult = 1.0;
        else if (lt < 1.05) mult = THREE.MathUtils.lerp(1.0, 1.9, easeOutBack((lt - 0.3) / 0.75));
        else if (lt < 1.55) mult = 1.9;
        else if (lt < 2.35) mult = THREE.MathUtils.lerp(1.9, 0.55, easeOutBack((lt - 1.55) / 0.8));
        else mult = 0.55;
        mesh.scale.setScalar(objBaseSz * 0.78 * mult);
        mesh.material.uniforms.uFade.value = p > 0.88 ? 1 - (p - 0.88) / 0.12 : 1.0;
      },
      'magic',
      4
    );
    const corners = [[1,1,1],[-1,1,1],[1,-1,1],[-1,-1,1],[1,1,-1],[-1,1,-1],[1,-1,-1],[-1,-1,-1]];
    const spawnBrackets = (st, exp) => {
      const dFrom = exp ? 0.65 : 1.9, dTo = exp ? 1.9 : 0.48;
      corners.forEach(([x, y, z]) => {
        const dir = new THREE.Vector3(x, y, z).normalize();
        addElement(
          st, st + 0.8,
          geoCache.box,
          createCelCloudMaterial(pal.rim, pal.shellCore, pal.shellCore, 0.3),
          (mesh, lt, p) => {
            mesh.position.copy(center).addScaledVector(dir, THREE.MathUtils.lerp(dFrom, dTo, easeOutQuart(p)));
            mesh.scale.setScalar(0.18 * (1 - p * 0.3));
            mesh.material.uniforms.uFade.value = 1 - Math.pow(p, 1.3);
          },
          'magic',
          5
        );
      });
      addMagicRing(st, 0.85, center, new THREE.Euler(Math.PI / 2, 0, 0), exp ? 0.5 : 2.2, exp ? 2.3 : 0.45, pal.rim, pal.shellCore);
    };
    spawnBrackets(0.3, true);
    spawnBrackets(1.55, false);
  } else if (effectId === 'magic_nograv') {
    addElement(
      0, 2.95,
      objGeo,
      createCelCloudMaterial('#ffffff', '#cbd5e1', pal.shellCore, 0.1),
      (mesh, lt, p) => {
        mesh.position.set(center.x, center.y + Math.sin(lt * 2.8) * 0.25 + 0.35 * easeOutCubic(Math.min(1, lt / 0.6)), center.z);
        mesh.rotation.set(lt * 0.35, lt * 0.7, 0);
        mesh.scale.setScalar(objBaseSz * 0.9);
        mesh.material.uniforms.uFade.value = p > 0.86 ? 1 - (p - 0.86) / 0.14 : 1.0;
      },
      'magic',
      4
    );
    for (let r = 0; r < 2; r++) {
      addElement(
        0, 2.95,
        geoCache.magicRing,
        createCelCloudMaterial(pal.rim, pal.shellCore, pal.shellCore, 0.35),
        (mesh, lt, p) => {
          mesh.position.set(center.x, center.y + Math.sin(lt * 2.8) * 0.25 + 0.35, center.z);
          mesh.rotation.set(Math.PI / 2 + (r === 0 ? 0.42 : -0.42), lt * (r === 0 ? 1.2 : -1.4), lt * 0.4);
          mesh.scale.setScalar((r === 0 ? 1.4 : 1.78) * easeOutBack(Math.min(1, lt / 0.45)));
          mesh.material.uniforms.uFade.value = p > 0.82 ? 1 - (p - 0.82) / 0.18 : 0.92;
        },
        'magic',
        5
      );
    }
    for (let i = 0; i < 14; i++) {
      const st = (i / 14) * 1.7;
      const ang = rng() * Math.PI * 2;
      const rad = 0.45 + rng() * 1.1;
      const spd = 1.05 + rng() * 0.6;
      addElement(
        st, st + 1.2,
        geoCache.box,
        createCelCloudMaterial('#ffffff', pal.rim, pal.shellCore, 0.3),
        (mesh, lt, p) => {
          mesh.position.set(center.x + Math.cos(ang) * rad, 0.15 + spd * lt, center.z + Math.sin(ang) * rad);
          mesh.rotation.set(lt * 2, lt * 3, 0);
          mesh.scale.setScalar(0.085);
          mesh.material.uniforms.uFade.value = p < 0.2 ? p / 0.2 : 1 - (p - 0.2) / 0.8;
        },
        'magic',
        5
      );
    }
  } else if (effectId === 'magic_freeze') {
    const snapAt = 0.35;
    addElement(
      0, 2.4,
      objGeo,
      createCelCloudMaterial('#ffffff', '#cbd5e1', pal.shellCore, 0.1),
      (mesh, lt, p) => {
        if (lt < snapAt) {
          mesh.position.set(center.x, center.y + Math.sin(lt * 14) * 0.08, center.z);
          mesh.rotation.y = lt * 1.2;
        } else {
          const ft = lt - snapAt;
          const vib = ft < 0.1 ? (0.1 - ft) * 0.16 * Math.sin(ft * 90) : 0;
          mesh.position.set(center.x + vib, center.y, center.z);
          mesh.rotation.y = snapAt * 1.2;
        }
        mesh.scale.setScalar(objBaseSz * 0.92);
        mesh.material.uniforms.uFade.value = p > 0.85 ? 1 - (p - 0.85) / 0.15 : 1.0;
      },
      'magic',
      4
    );
    const dirs = [
      new THREE.Vector3(1, 1, 0), new THREE.Vector3(-1, 1, 0),
      new THREE.Vector3(1, -1, 0), new THREE.Vector3(-1, -1, 0)
    ];
    dirs.forEach(d => {
      const dn = d.clone().normalize();
      const quat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dn);
      addElement(
        0, 2.35,
        geoCache.box,
        createCelCloudMaterial(pal.rim, pal.shellCore, pal.shellCore, 0.35),
        (mesh, lt, p) => {
          const dist = THREE.MathUtils.lerp(1.95, 0.84, easeOutQuart(Math.min(1, lt / snapAt)));
          mesh.position.copy(center).addScaledVector(dn, dist);
          mesh.quaternion.copy(quat);
          mesh.scale.set(0.11, 0.68, 0.11);
          mesh.material.uniforms.uFade.value = p > 0.8 ? 1 - (p - 0.8) / 0.2 : 1.0;
        },
        'magic',
        5
      );
    });
    addMagicRing(snapAt, 0.9, center, new THREE.Euler(0, 0, 0), 0.5, 2.2, pal.rim, pal.shellCore);
  }
}
