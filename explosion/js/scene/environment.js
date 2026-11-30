// 背景(浮島 / 暗室)と距離の目印
import { state } from '../config.js';
import { scene, sunLight, hemiLight, geoCache, makeFlatGeo, createLabelTexture, createCircleGeo } from './stage.js';

export let islandEnvGroup, darkEnvGroup, groundRayPlane;

export function buildEnvironments() {
  groundRayPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(36, 36),
    new THREE.MeshBasicMaterial({ visible: false })
  );
  groundRayPlane.rotation.x = -Math.PI / 2;
  scene.add(groundRayPlane);

  // --- 浮島・昼 (myWorld ローポリ頂点カラー風) ---
  islandEnvGroup = new THREE.Group();
  const grassMat = new THREE.MeshLambertMaterial({ color: 0x6cb964 });
  const rockMat = new THREE.MeshLambertMaterial({ color: 0x80776c });
  const rockAccentMat = new THREE.MeshLambertMaterial({ color: 0x948c80 });
  const leafMat = new THREE.MeshLambertMaterial({ color: 0x489c50 });
  const trunkMat = new THREE.MeshLambertMaterial({ color: 0x7b5539 });

  const topMesh = new THREE.Mesh(makeFlatGeo(new THREE.CylinderGeometry(11.6, 11.0, 0.64, 16)), grassMat);
  topMesh.position.y = -0.32;
  islandEnvGroup.add(topMesh);

  const underMesh = new THREE.Mesh(makeFlatGeo(new THREE.ConeGeometry(10.9, 8.2, 12)), rockMat);
  underMesh.rotation.x = Math.PI;
  underMesh.position.y = -4.74;
  islandEnvGroup.add(underMesh);

  // 外縁デコレーション（9.2m以上の外周のみ）
  const props = [
    [-9.3, -4.6, 1.15, true], [9.5, -4.2, 1.0, true],
    [-8.8, 6.4, 0.95, true], [8.9, 6.0, 1.05, false],
    [0.4, -10.1, 1.2, true]
  ];
  props.forEach(([x, z, s, tree], idx) => {
    const rock = new THREE.Mesh(geoCache.icosa0, rockAccentMat);
    rock.position.set(x, 0.3 * s, z);
    rock.scale.set(0.8 * s, 0.42 * s, 0.7 * s);
    rock.rotation.y = idx * 1.1;
    islandEnvGroup.add(rock);
    if (tree) {
      const tx = x * 0.94 + (idx % 2 === 0 ? -0.45 : 0.45);
      const tz = z * 0.94;
      const trunk = new THREE.Mesh(geoCache.cyl6, trunkMat);
      trunk.position.set(tx, 0.65 * s, tz);
      trunk.scale.set(0.26 * s, 1.3 * s, 0.26 * s);
      islandEnvGroup.add(trunk);
      const c1 = new THREE.Mesh(geoCache.cone, leafMat);
      c1.position.set(tx, 1.8 * s, tz);
      c1.scale.set(2.0 * s, 1.85 * s, 2.0 * s);
      islandEnvGroup.add(c1);
      const c2 = new THREE.Mesh(geoCache.cone, leafMat);
      c2.position.set(tx, 2.75 * s, tz);
      c2.scale.set(1.4 * s, 1.45 * s, 1.4 * s);
      islandEnvGroup.add(c2);
    }
  });

  // 遠景浮島
  [[-26, 4.5, -30, 3.6], [30, 7.0, -34, 4.4], [-3, 9.2, -44, 5.0]].forEach(([x, y, z, s]) => {
    const g = new THREE.Group();
    const ft = new THREE.Mesh(geoCache.cyl6, grassMat);
    ft.scale.set(s * 2.2, 0.55, s * 2.2);
    const fr = new THREE.Mesh(geoCache.cone, rockMat);
    fr.rotation.x = Math.PI;
    fr.position.y = -s * 1.2;
    fr.scale.set(s * 2.1, s * 1.9, s * 2.1);
    g.add(ft, fr);
    g.position.set(x, y, z);
    islandEnvGroup.add(g);
  });
  scene.add(islandEnvGroup);

  // --- ダークスタジオ ---
  darkEnvGroup = new THREE.Group();
  const darkFloor = new THREE.Mesh(
    makeFlatGeo(new THREE.CylinderGeometry(11.8, 11.8, 0.3, 32)),
    new THREE.MeshLambertMaterial({ color: 0x101829 })
  );
  darkFloor.position.y = -0.15;
  darkEnvGroup.add(darkFloor);
  darkEnvGroup.visible = false;
  scene.add(darkEnvGroup);

  // 距離同心円ガイド (2m / 4m / 6m / 8m)
  const guideGroup = new THREE.Group();
  for (let r = 2; r <= 8; r += 2) {
    const line = new THREE.LineLoop(
      createCircleGeo(r, 72),
      new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.3 })
    );
    line.position.y = 0.01;
    guideGroup.add(line);

    const tex = createLabelTexture(`${r}m`, 'rgba(15, 23, 42, 0.7)', '#f8fafc', 'rgba(148, 163, 184, 0.45)');
    const lbl = new THREE.Mesh(
      new THREE.PlaneGeometry(0.84, 0.32),
      new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false })
    );
    lbl.rotation.x = -Math.PI / 2;
    lbl.position.set(0, 0.015, r);
    guideGroup.add(lbl);
  }
  scene.add(guideGroup);
}

export function applyEnvironment(preset) {
  state.envPreset = preset;
  if (preset === 'island') {
    scene.background = new THREE.Color(0x9bd6f8);
    scene.fog = new THREE.FogExp2(0xaddff9, 0.014);
    islandEnvGroup.visible = true;
    darkEnvGroup.visible = false;
    sunLight.intensity = 1.06;
    hemiLight.intensity = 0.76;
  } else {
    scene.background = new THREE.Color(0x090e1a);
    scene.fog = new THREE.FogExp2(0x090e1a, 0.02);
    islandEnvGroup.visible = false;
    darkEnvGroup.visible = true;
    sunLight.intensity = 0.92;
    hemiLight.intensity = 0.44;
  }
}
