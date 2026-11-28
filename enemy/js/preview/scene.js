// プレビュー用のシーン・視点操作・モデルと演出の表示
const view = { yaw: 0.6, pitch: 0.18, distance: 4.2, targetY: 0.95, targetZ: 0 };
let renderer, scene, camera, model = null;
let material = null;
let effectGroup = null;
let solids = null;
const joints = new Map(); // 部品名 → Object3D

export function initScene(canvas) {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  scene = new THREE.Scene();
  scene.background = new THREE.Color('#0a0d14');
  camera = new THREE.PerspectiveCamera(40, 1, 0.1, 100);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x404858, 0.75));
  const sun = new THREE.DirectionalLight(0xffffff, 0.6);
  sun.position.set(3, 6, 4);
  scene.add(sun);
  scene.add(new THREE.GridHelper(12, 24, 0x334155, 0x1e293b)); // 1マス 0.5m
  material = new THREE.MeshLambertMaterial({ vertexColors: true });
  solids = {
    cube: new THREE.BoxGeometry(1, 1, 1),
    sphere: new THREE.IcosahedronGeometry(0.62, 1),
    ring: new THREE.RingGeometry(0.82, 1, 28)
  };
  effectGroup = new THREE.Group();
  scene.add(effectGroup);
  bindControls(canvas);
  window.addEventListener('resize', resize);
  resize();
}

function resize() {
  const { clientWidth: w, clientHeight: h } = renderer.domElement.parentElement;
  if (!w || !h) return;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}

function toGeometry(mesh) {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(mesh.positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(mesh.normals, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(mesh.colors, 3));
  geo.setIndex(mesh.indices);
  return geo;
}

export function showModel(parts) {
  if (model) {
    scene.remove(model);
    for (const object of joints.values()) object.children.filter(c => c.isMesh).forEach(c => c.geometry.dispose());
  }
  joints.clear();
  model = new THREE.Group();
  for (const part of parts) {
    const joint = new THREE.Group();
    joint.position.set(...part.position);
    joint.userData.rest = [...part.position];
    joint.add(new THREE.Mesh(toGeometry(part.mesh), material));
    (joints.get(part.parent) || model).add(joint);
    joints.set(part.name, joint);
  }
  scene.add(model);
}

// sample: sampleClip の戻り値
export function setPose(sample) {
  for (const [name, joint] of joints) {
    joint.quaternion.set(...(sample.rotations.get(name) || [0, 0, 0, 1]));
    const offset = name === 'Hips' ? sample.hips : [0, 0, 0];
    joint.position.set(...joint.userData.rest.map((v, i) => v + offset[i]));
  }
}

const effectMaterial = (options) => new THREE.MeshBasicMaterial({
  transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, ...options
});

function ribbonMesh({ rows, color }) {
  const base = new THREE.Color(color);
  const positions = [];
  const colors = [];
  const indices = [];
  rows.forEach(([root, tip, alpha], i) => {
    positions.push(...root, ...tip);
    // 加算合成なので、暗くするほど透ける
    for (const k of [alpha * 0.25, alpha * 0.9]) colors.push(base.r * k, base.g * k, base.b * k);
    if (i) indices.push(i * 2 - 2, i * 2 - 1, i * 2 + 1, i * 2 - 2, i * 2 + 1, i * 2);
  });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  const mesh = new THREE.Mesh(geo, effectMaterial({ vertexColors: true }));
  mesh.userData.ownGeometry = true;
  return mesh;
}

function effectMesh(effect) {
  if (effect.kind === 'ribbon') return ribbonMesh(effect);
  const geometry = effect.kind === 'ring' ? solids.ring : solids[effect.kind === 'line' ? 'cube' : effect.shape];
  const mesh = new THREE.Mesh(geometry, effectMaterial({ color: effect.color, opacity: effect.alpha }));
  if (effect.kind === 'ring') {
    mesh.position.set(...effect.position);
    mesh.scale.set(effect.radius, effect.radius, 1);
    // 地面の衝撃波は寝かせ、空中の弾けは正面に向ける
    if (effect.position[1] < 0.1) mesh.rotation.x = -Math.PI / 2;
  } else if (effect.kind === 'line') {
    const from = new THREE.Vector3(...effect.from);
    const to = new THREE.Vector3(...effect.to);
    mesh.position.copy(from).add(to).multiplyScalar(0.5);
    mesh.scale.set(effect.width, effect.width, from.distanceTo(to));
    mesh.lookAt(to);
  } else {
    mesh.position.set(...effect.position);
    mesh.scale.setScalar(effect.size);
    mesh.rotation.set(effect.spin * 0.7, effect.spin, 0);
  }
  return mesh;
}

export function showEffects(effects) {
  for (const mesh of [...effectGroup.children]) {
    effectGroup.remove(mesh);
    if (mesh.userData.ownGeometry) mesh.geometry.dispose();
    mesh.material.dispose();
  }
  for (const effect of effects) effectGroup.add(effectMesh(effect));
}

// attacking: 魔法や踏み込みが収まるように、前方も見える構図にする
export function resetCamera(height, attacking = false) {
  Object.assign(view, attacking
    ? { yaw: 1.15, pitch: 0.22, distance: height * 3.6, targetY: height * 0.6, targetZ: height * 0.7 }
    : { yaw: 0.6, pitch: 0.18, distance: height * 2.4, targetY: height * 0.52, targetZ: 0 });
}

export function render() {
  const flat = Math.cos(view.pitch) * view.distance;
  camera.position.set(Math.sin(view.yaw) * flat, view.targetY + Math.sin(view.pitch) * view.distance, view.targetZ + Math.cos(view.yaw) * flat);
  camera.lookAt(0, view.targetY, view.targetZ);
  renderer.render(scene, camera);
}

// ドラッグで回転、ホイール・2本指でズーム
function bindControls(canvas) {
  const pointers = new Map();
  const zoom = factor => { view.distance = Math.min(20, Math.max(1.2, view.distance * factor)); };
  const spread = () => {
    const [a, b] = [...pointers.values()];
    return Math.hypot(a.x - b.x, a.y - b.y);
  };
  canvas.addEventListener('pointerdown', e => {
    canvas.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  });
  canvas.addEventListener('pointermove', e => {
    const last = pointers.get(e.pointerId);
    if (!last) return;
    const before = pointers.size === 2 ? spread() : 0;
    const dx = e.clientX - last.x;
    const dy = e.clientY - last.y;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 1) {
      view.yaw -= dx * 0.008;
      view.pitch = Math.min(1.3, Math.max(-0.3, view.pitch + dy * 0.006));
    } else if (before > 0) {
      zoom(before / Math.max(1, spread()));
    }
  });
  const release = e => pointers.delete(e.pointerId);
  canvas.addEventListener('pointerup', release);
  canvas.addEventListener('pointercancel', release);
  canvas.addEventListener('wheel', e => {
    e.preventDefault();
    zoom(Math.exp(e.deltaY * 0.001));
  }, { passive: false });
}
