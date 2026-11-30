// 描画の土台と、共有する形状
import { rayMeshData, groundRayMeshData, sparkMeshData, TIP_SCALE } from '../vfx/flash.js';

export let renderer, scene, camera;
export let sunLight, hemiLight;

export let vfxRoot;

export const LIGHT_DIR = new THREE.Vector3(0.45, 0.84, 0.34).normalize();
export const geoCache = {};

export function makeFlatGeo(geo) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  g.computeVertexNormals();
  return g;
}

function createFlashGeo(data) {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(data.positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(data.normals, 3));
  const tips = data.colors.filter((_, i) => i % 3 === 0).map(v => v * TIP_SCALE);
  geo.setAttribute('tip', new THREE.Float32BufferAttribute(tips, 1));
  return geo;
}

export function initSharedGeometries() {
  geoCache.shellSphere = new THREE.SphereGeometry(1, 36, 24);
  geoCache.coreSphere  = new THREE.SphereGeometry(1, 32, 22);
  geoCache.rays        = createFlashGeo(rayMeshData());
  geoCache.sparks      = createFlashGeo(sparkMeshData());
  geoCache.groundRays  = createFlashGeo(groundRayMeshData());
  geoCache.cloudSphere = new THREE.SphereGeometry(1, 16, 12); // 滑らか丸いセル雲用（角張らない）
  geoCache.groundDisc  = new THREE.PlaneGeometry(2, 2);
  geoCache.box         = makeFlatGeo(new THREE.BoxGeometry(1, 1, 1));
  geoCache.icosa0      = makeFlatGeo(new THREE.IcosahedronGeometry(1, 0));
  geoCache.icosa2      = makeFlatGeo(new THREE.IcosahedronGeometry(1, 2));
  geoCache.octa        = makeFlatGeo(new THREE.OctahedronGeometry(1, 0));
  geoCache.cone        = makeFlatGeo(new THREE.ConeGeometry(0.45, 1.0, 6));
  geoCache.cyl6        = makeFlatGeo(new THREE.CylinderGeometry(0.5, 0.5, 1.0, 6));
  // 魔法VFX専用の細リング（爆発には一切使わない）
  geoCache.magicRing   = new THREE.TorusGeometry(1.0, 0.026, 8, 44);
}

export function createLabelTexture(text, bgColor, textColor, borderColor) {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 96;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, 256, 96);
  const r = 24;
  ctx.beginPath();
  ctx.moveTo(r + 8, 12);
  ctx.lineTo(248 - r, 12);
  ctx.quadraticCurveTo(248, 12, 248, 12 + r);
  ctx.lineTo(248, 84 - r);
  ctx.quadraticCurveTo(248, 84, 248 - r, 84);
  ctx.lineTo(r + 8, 84);
  ctx.quadraticCurveTo(8, 84, 8, 84 - r);
  ctx.lineTo(8, 12 + r);
  ctx.quadraticCurveTo(8, 12, r + 8, 12);
  ctx.closePath();
  ctx.fillStyle = bgColor;
  ctx.fill();
  if (borderColor) {
    ctx.lineWidth = 5;
    ctx.strokeStyle = borderColor;
    ctx.stroke();
  }
  ctx.font = '800 40px Inter, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = textColor;
  ctx.fillText(text, 128, 50);
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

export function createCircleGeo(radius, segs) {
  const pts = [];
  for (let i = 0; i < segs; i++) {
    const a = (i / segs) * Math.PI * 2;
    pts.push(new THREE.Vector3(Math.cos(a) * radius, 0, Math.sin(a) * radius));
  }
  return new THREE.BufferGeometry().setFromPoints(pts);
}

// レンダラー・カメラ・照明を作る
export function createStage(container) {
  renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  container.appendChild(renderer.domElement);

  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(46, 1, 0.05, 180);

  hemiLight = new THREE.HemisphereLight(0xf0f9ff, 0x4b5e4d, 0.76);
  scene.add(hemiLight);

  sunLight = new THREE.DirectionalLight(0xffffff, 1.06);
  sunLight.position.copy(LIGHT_DIR).multiplyScalar(18);
  scene.add(sunLight);

  vfxRoot = new THREE.Group();
  scene.add(vfxRoot);

  // 表示欄の大きさに合わせる
  new ResizeObserver(() => {
    const w = Math.max(1, container.clientWidth);
    const h = Math.max(1, container.clientHeight);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h, false);
  }).observe(container);
}
