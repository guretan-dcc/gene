// 時間で変化するメッシュの登録と、素材
import { state } from '../config.js';
import { vfxRoot, LIGHT_DIR } from '../scene/stage.js';
import {
  BOTW_SHELL_VERT,
  BOTW_SHELL_FRAG,
  CORE_FRAG,
  CEL_CLOUD_VERT,
  CEL_CLOUD_FRAG,
  GROUND_RING_VERT,
  GROUND_RING_FRAG
} from '../shaders.js';

export const timelineElements = [];

export function getDitherScale() {
  // MagicObjectFade.shader 準拠のネイティブ実ピクセル単位（初期値 1.0px）
  return Math.max(1.0, state.ditherPixelSize || 1.0);
}

export function clearTimelineElements() {
  for (let i = 0; i < timelineElements.length; i++) {
    const el = timelineElements[i];
    if (el.mesh.parent) el.mesh.parent.remove(el.mesh);
    if (el.mesh.material) el.mesh.material.dispose();
  }
  timelineElements.length = 0;
}

export function addElement(startTime, endTime, geo, mat, evaluateFn, layerKey, renderOrder) {
  const mesh = new THREE.Mesh(geo, mat);
  mesh.visible = false;
  mesh.renderOrder = renderOrder || 0;
  vfxRoot.add(mesh);
  timelineElements.push({
    mesh,
    startTime,
    endTime,
    evaluate: evaluateFn,
    layerKey: layerKey || 'magic'
  });
  return mesh;
}

export function createBotwShellMaterial(pal) {
  return new THREE.ShaderMaterial({
    vertexShader: BOTW_SHELL_VERT,
    fragmentShader: BOTW_SHELL_FRAG,
    uniforms: {
      uRimColor: { value: new THREE.Color(pal.rim) },
      uCoreColor: { value: new THREE.Color(pal.shellCore) },
      uDissolve: { value: 0.0 },
      uFlash: { value: 0.0 },
      uCenterDither: { value: state.centerDither },
      uDitherScale: { value: getDitherScale() },
      uLightDir: { value: LIGHT_DIR }
    },
    side: THREE.FrontSide,
    transparent: false,
    depthWrite: true
  });
}

export function createCoreMaterial(pal) {
  return new THREE.ShaderMaterial({
    vertexShader: BOTW_SHELL_VERT,
    fragmentShader: CORE_FRAG,
    uniforms: {
      uInnerColor: { value: new THREE.Color(pal.coreInner) },
      uOuterColor: { value: new THREE.Color(pal.coreOuter) },
      uOpacity: { value: 1.0 },
      uCoreDither: { value: state.coreDither },
      uDitherScale: { value: getDitherScale() }
    },
    side: THREE.FrontSide,
    transparent: false,
    depthWrite: true
  });
}

export function createCelCloudMaterial(litHex, shadeHex, emissiveHex, emissiveStrength) {
  return new THREE.ShaderMaterial({
    vertexShader: CEL_CLOUD_VERT,
    fragmentShader: CEL_CLOUD_FRAG,
    uniforms: {
      uLitColor: { value: new THREE.Color(litHex) },
      uShadeColor: { value: new THREE.Color(shadeHex) },
      uEmissive: { value: new THREE.Color(emissiveHex || '#000000').multiplyScalar(emissiveStrength || 0.0) },
      uFade: { value: 1.0 },
      uDitherScale: { value: getDitherScale() },
      uHeightReveal: { value: -1.0 },
      uLightDir: { value: LIGHT_DIR }
    },
    side: THREE.DoubleSide,
    transparent: false,
    depthWrite: true
  });
}

export function createGroundRingMaterial(fillHex, edgeHex, fillAlpha) {
  return new THREE.ShaderMaterial({
    vertexShader: GROUND_RING_VERT,
    fragmentShader: GROUND_RING_FRAG,
    uniforms: {
      uEdgeColor: { value: new THREE.Color(edgeHex) },
      uFillColor: { value: new THREE.Color(fillHex) },
      uFade: { value: 1.0 },
      uFillAlpha: { value: fillAlpha || 0.0 },
      uSweep: { value: 1.0 },
      uTime: { value: 0.0 },
      uDitherScale: { value: getDitherScale() },
      uRadius: { value: state.radius },
      uLineWidth: { value: state.groundLineWidth }
    },
    side: THREE.DoubleSide,
    transparent: false,
    depthWrite: true
  });
}
