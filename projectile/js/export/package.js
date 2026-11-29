// .unitypackage 書き出し: Assets/MyWorld_MagicLaunchVFX/ にシェーダー・エディタースクリプト・UdonSharp を入れる
import { stableGuid } from '../../../shared/guid.js';
import { makeUnityPackage } from '../../../shared/unitypackage.js';
import { buildShader } from './shader.js';
import { buildGenerator } from './generator.js';
import { buildPlayer } from './udon.js';

const DIR = 'Assets/MyWorld_MagicLaunchVFX';
const IMPORTERS = {
  shader: 'ShaderImporter:\n  externalObjects: {}\n  defaultTextures: []\n  nonModifiableTextures: []\n',
  cs: 'MonoImporter:\n  externalObjects: {}\n  serializedVersion: 2\n  defaultReferences: []\n  executionOrder: 0\n  icon: {instanceID: 0}\n'
};

function asset(file, text) {
  const pathname = `${DIR}/${file}`;
  const guid = stableGuid(pathname);
  const importer = IMPORTERS[file.split('.').pop()];
  const meta = `fileFormatVersion: 2\nguid: ${guid}\n${importer}  userData: \n  assetBundleName: \n  assetBundleVariant: \n`;
  return { guid, pathname, meta, text };
}

export const createAssets = () => [
  asset('MyWorld_MagicLaunchDither.shader', buildShader()),
  asset('Editor/MagicLaunchVfxPrefabGenerator.cs', buildGenerator()),
  asset('MagicLaunchVfxPlayer.cs', buildPlayer())
];

export async function downloadPackage() {
  const name = 'MyWorld_MagicLaunchDecelVFX.unitypackage';
  const url = URL.createObjectURL(new Blob([await makeUnityPackage(createAssets())], { type: 'application/gzip' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
  return name;
}
