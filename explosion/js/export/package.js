// .unitypackage 書き出し: Assets/MyAssets/VFX/Explosion/ にシェーダー・UdonSharp・手順を入れる
import { stableGuid } from '../../../shared/guid.js';
import { makeUnityPackage } from '../../../shared/unitypackage.js';
import { buildUnityShaderExport, buildFlashShaderExport } from './shader.js';
import { createMeshAsset, MESH_FILE_ID } from '../../../shared/unity-yaml.js';
import { rayMeshData, groundRayMeshData, sparkMeshData } from '../vfx/flash.js';
import { buildUdonSharpExport } from './udon.js';
import { buildGuideAndJsonExport } from './guide.js';

const DIR = 'Assets/MyAssets/VFX/Explosion';
const IMPORTERS = {
  shader: 'ShaderImporter:\n  externalObjects: {}\n  defaultTextures: []\n  nonModifiableTextures: []\n',
  cs: 'MonoImporter:\n  externalObjects: {}\n  serializedVersion: 2\n  defaultReferences: []\n  executionOrder: 0\n  icon: {instanceID: 0}\n',
  md: 'TextScriptImporter:\n  externalObjects: {}\n',
  asset: `NativeFormatImporter:\n  externalObjects: {}\n  mainObjectFileID: ${MESH_FILE_ID}\n`
};

function asset(file, text) {
  const pathname = `${DIR}/${file}`;
  const guid = stableGuid(pathname);
  const importer = IMPORTERS[file.split('.').pop()];
  const meta = `fileFormatVersion: 2\nguid: ${guid}\n${importer}  userData: \n  assetBundleName: \n  assetBundleVariant: \n`;
  return { guid, pathname, meta, text };
}

// createMeshAsset が読む形(BufferGeometry と同じ読み出し方)にする
function meshAsset(name, data) {
  const attribute = array => ({
    count: array.length / 3,
    getX: i => array[i * 3],
    getY: i => array[i * 3 + 1],
    getZ: i => array[i * 3 + 2]
  });
  return createMeshAsset(name, [{
    attributes: { position: attribute(data.positions), normal: attribute(data.normals), color: attribute(data.colors) },
    index: { count: data.indices.length, getX: i => data.indices[i] },
    dispose() {}
  }]);
}

export const createAssets = () => [
  asset('BotwReadableExplosionShell.shader', buildUnityShaderExport()),
  asset('ExplosionFlash.shader', buildFlashShaderExport()),
  asset('ExplosionRays.asset', meshAsset('ExplosionRays', rayMeshData())),
  asset('ExplosionGroundRays.asset', meshAsset('ExplosionGroundRays', groundRayMeshData())),
  asset('ExplosionSparks.asset', meshAsset('ExplosionSparks', sparkMeshData())),
  asset('ReadableExplosionVFX.cs', buildUdonSharpExport()),
  asset('Setup.md', buildGuideAndJsonExport())
];

export async function downloadPackage() {
  const name = 'MyWorld_ExplosionVFX.unitypackage';
  const url = URL.createObjectURL(new Blob([await makeUnityPackage(createAssets())], { type: 'application/gzip' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
  return name;
}
