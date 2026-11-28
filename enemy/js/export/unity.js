// .unitypackage 書き出し:
//   Assets/MyAssets/GameObjects/Enemies/<名前>/<名前>.prefab / <名前>.controller
//   Assets/MyAssets/GameObjects/Enemies/<名前>/Meshes/<名前>_<部品>.asset
//   Assets/MyAssets/GameObjects/Enemies/<名前>/Animations/<名前>_<Idle|Walk|Attack>.anim
// GUID は名前から決まるので、同じ名前で出し直して取り込むと参照を保ったまま中身が更新される。
import { createMeshAsset, MESH_FILE_ID } from '../../../shared/unity-yaml.js';
import { stableGuid } from '../../../shared/guid.js';
import { makeUnityPackage } from '../../../shared/unitypackage.js';
import { mirrorX, measureParts, buildEnemy } from '../model/character.js';
import { createLoopClip, createMoveClip } from '../motion/clip.js';
import { createAnimationClip, createAnimatorController, CLIP_FILE_ID, CONTROLLER_FILE_ID } from './animation.js';
import { createEnemyPrefab } from './prefab.js';

// プロジェクトの共有マテリアル LowPolyVertexColor.mat
const MATERIAL_GUID = '4b6c0ee4556d04f4ba685ab776a31dad';
const ENEMIES_DIR = 'Assets/MyAssets/GameObjects/Enemies';

export const safeName = name => String(name || '').replace(/[\\/:*?"<>|]/g, '_').trim() || 'Enemy';

// createMeshAsset が読む形(BufferGeometry と同じ読み出し方)にする
function toGeometry(mesh) {
  const attribute = array => ({
    count: array.length / 3,
    getX: i => array[i * 3],
    getY: i => array[i * 3 + 1],
    getZ: i => array[i * 3 + 2]
  });
  return {
    attributes: { position: attribute(mesh.positions), normal: attribute(mesh.normals), color: attribute(mesh.colors) },
    index: { count: mesh.indices.length, getX: i => mesh.indices[i] },
    dispose() {}
  };
}

function boundsOf(positions) {
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  positions.forEach((v, i) => {
    min[i % 3] = Math.min(min[i % 3], v);
    max[i % 3] = Math.max(max[i % 3], v);
  });
  return { center: min.map((v, k) => (v + max[k]) / 2), size: min.map((v, k) => max[k] - v) };
}

// .asset / .anim / .controller の .meta
const nativeMeta = (guid, fileId) =>
  `fileFormatVersion: 2\nguid: ${guid}\nNativeFormatImporter:\n  externalObjects: {}\n  mainObjectFileID: ${fileId}\n  userData: \n  assetBundleName: \n  assetBundleVariant: \n`;

export function buildAssets(settings) {
  const name = safeName(settings.name);
  const dir = `${ENEMIES_DIR}/${name}`;
  const { parts, body } = buildEnemy(settings);
  const byName = new Map(parts.map(p => [p.name, p]));
  const isGear = p => p.name.startsWith('Weapon') || p.name === 'Shield';
  const { max } = measureParts(parts.filter(p => !isGear(p)));
  const torso = boundsOf(byName.get('Torso').mesh.positions);
  const capsule = { radius: torso.size[0] * 0.55, height: max[1] };
  const assets = [];
  const addAsset = (key, pathname, fileId, text) => {
    const guid = stableGuid(`enemy|${name}|${key}`);
    assets.push({ guid, pathname: `${dir}/${pathname}`, text, meta: nativeMeta(guid, fileId) });
    return guid;
  };

  // アニメーション(座標を反転する前に作る)
  const paths = new Map();
  for (const p of parts) paths.set(p.name, p.parent ? `${paths.get(p.parent)}/${p.name}` : p.name);
  const clips = {
    Idle: createLoopClip(settings.weapon, 'idle'),
    Walk: createLoopClip(settings.weapon, 'walk'),
    Attack: createMoveClip(settings.weapon, settings.combo.split(','))
  };
  const clipGuids = Object.fromEntries(Object.entries(clips).map(([state, clip]) => [state, addAsset(
    `anim|${state}`, `Animations/${name}_${state}.anim`, CLIP_FILE_ID,
    createAnimationClip(`${name}_${state}`, clip, { body, parts: byName, paths })
  )]));
  const controllerGuid = addAsset('controller', `${name}.controller`, CONTROLLER_FILE_ID, createAnimatorController(name, clipGuids));

  const prefabParts = parts.map(part => {
    // プレビューは右手系なので、Unity(左手系)で左右が入れ替わらないように x を反転する
    mirrorX(part.mesh);
    const key = part.name;
    const meshGuid = addAsset(`mesh|${key}`, `Meshes/${name}_${key}.asset`, MESH_FILE_ID,
      createMeshAsset(`${name}_${key}`, [toGeometry(part.mesh)]));
    return {
      name: key,
      parent: part.parent,
      position: [-part.position[0], part.position[1], part.position[2]],
      meshGuid,
      trigger: key.startsWith('Weapon') ? boundsOf(part.mesh.positions) : null
    };
  });

  const prefabGuid = stableGuid(`enemy|${name}|prefab`);
  assets.push({
    guid: prefabGuid,
    pathname: `${dir}/${name}.prefab`,
    text: createEnemyPrefab(name, prefabParts, MATERIAL_GUID, capsule, controllerGuid),
    meta: `fileFormatVersion: 2\nguid: ${prefabGuid}\nPrefabImporter:\n  externalObjects: {}\n  userData: \n  assetBundleName: \n  assetBundleVariant: \n`
  });
  return assets;
}

export async function createEnemyPackage(settings) {
  return new Blob([await makeUnityPackage(buildAssets(settings))], { type: 'application/gzip' });
}
