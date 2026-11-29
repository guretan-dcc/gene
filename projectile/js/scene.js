// 3D画面(床・壁・空中の目印・カメラ)
import { state } from './config.js';

export let scene, camera, renderer;
let wallMesh, airMarker;

export let sphereCore, sphereOuter, trailTube, ringUnit, cubeStreak, cubeDot;

const camState = {
  yaw: -0.62,
  pitch: 0.30,
  distance: 6.4,
  target: new THREE.Vector3(0.4, 0.9, 0)
};

const tmpLookAt = new THREE.Vector3();

function updateCamera() {
  if (!camera) return;
  const cosPitch = Math.cos(camState.pitch);
  const x = camState.target.x + camState.distance * cosPitch * Math.sin(camState.yaw);
  const y = camState.target.y + camState.distance * Math.sin(camState.pitch);
  const z = camState.target.z + camState.distance * cosPitch * Math.cos(camState.yaw);
  camera.position.set(x, y, z);
  tmpLookAt.copy(camState.target);
  camera.lookAt(tmpLookAt);
}

// ターゲット種別（床・壁・空中）に合わせてシーン上の補助オブジェクトを切り替える
export function updateSceneProps() {
  if (wallMesh) {
    wallMesh.visible = state.targetType === 'wall';
  }
  if (airMarker) {
    airMarker.visible = state.targetType === 'air';
  }
}

export function createScene(container) {
  scene = new THREE.Scene();
  scene.background = new THREE.Color(0x121418);
  camera = new THREE.PerspectiveCamera(45, 1, 0.1, 100);
  updateCamera();

  renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  container.appendChild(renderer.domElement);

  // 控えめな環境(床・グリッド・壁・空中の目印)
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(18, 18), new THREE.MeshBasicMaterial({ color: 0x171b22 }));
  floor.rotation.x = -Math.PI * 0.5;
  scene.add(floor);

  const grid = new THREE.GridHelper(16, 16, 0x2b333f, 0x1f252e);
  grid.position.y = 0.002;
  scene.add(grid);

  wallMesh = new THREE.Mesh(new THREE.PlaneGeometry(6, 4), new THREE.MeshBasicMaterial({ color: 0x1e2530, side: THREE.DoubleSide }));
  wallMesh.position.set(2.22, 2.0, 0);
  wallMesh.rotation.y = -Math.PI * 0.5;
  scene.add(wallMesh);

  airMarker = new THREE.Mesh(new THREE.RingGeometry(0.14, 0.16, 24), new THREE.MeshBasicMaterial({ color: 0x3a4658, side: THREE.DoubleSide }));
  airMarker.position.set(1.6, 1.35, 0);
  airMarker.rotation.y = Math.PI * 0.5;
  scene.add(airMarker);

  // 共有する形状(すべて正立方体と球)
  sphereCore = new THREE.SphereGeometry(1, 18, 14);
  sphereOuter = new THREE.SphereGeometry(1, 16, 12);
  trailTube = new THREE.CylinderGeometry(0.65, 0.08, 1, 10, 1, true);
  ringUnit = new THREE.RingGeometry(0.90, 1.0, 32);
  cubeStreak = new THREE.BoxGeometry(0.082, 0.082, 0.082);
  cubeDot = new THREE.BoxGeometry(0.072, 0.072, 0.072);

  updateSceneProps();
  bindCamera(renderer.domElement);

  new ResizeObserver(() => {
    const w = Math.max(1, container.clientWidth);
    const h = Math.max(1, container.clientHeight);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h, false);
  }).observe(container);
}

// ドラッグで回転、ホイールと2本指でズーム
function bindCamera(canvas) {
  const pointers = new Map();
  const zoom = distance => {
    camState.distance = Math.max(2.6, Math.min(12, distance));
    updateCamera();
  };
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
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 1) {
      camState.yaw -= (e.clientX - last.x) * 0.007;
      camState.pitch = Math.max(0.05, Math.min(1.25, camState.pitch + (e.clientY - last.y) * 0.007));
      updateCamera();
    } else if (before > 0) {
      zoom(camState.distance * before / Math.max(1, spread()));
    }
  });
  for (const type of ['pointerup', 'pointercancel']) canvas.addEventListener(type, e => pointers.delete(e.pointerId));
  canvas.addEventListener('wheel', e => {
    e.preventDefault();
    zoom(camState.distance + e.deltaY * 0.004);
  }, { passive: false });
}
