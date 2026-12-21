// OBJ / GLB 書き出し
import { state } from '../state.js';
import { createPageTexture } from '../textures/pages.js';
import { applyTurningShapeKeys, updateBookPose } from '../animation/pose.js';
import { seamOptions } from '../book/seam.js';
import { getBookDims, getStackThicknesses } from '../book/dimensions.js';
import { stackKeyWeights } from '../book/stack.js';
import { showToast } from '../ui/toast.js';
import { downloadDataUrl, downloadText } from './download.js';
import { rig } from '../rig.js';

export function exportOBJ() {
  // 画面の束は、上端を紙面のすぐ下まで持ち上げている(book/seam.js)。OBJ には、これまでどおりの高さで書く
  seamOptions.stackTopRaise = 0;
  updateBookPose();
  try {
    writeOBJ();
  } finally {
    seamOptions.stackTopRaise = seamOptions.defaultStackTopRaise;
    updateBookPose();
  }
}

function writeOBJ() {
  rig.bookRoot.updateMatrixWorld(true);
  let output = '# Grimoire Forge Low-Poly Book (.OBJ)\n';
  let vertexOffset = 1;
  let uvOffset = 1;
  let meshIndex = 0;

  const v = new THREE.Vector3();
  const mv = new THREE.Vector3();

  rig.bookRoot.traverse(child => {
    if (!child.isMesh || !child.visible) return;
    let p = child.parent;
    while (p) {
      if (!p.visible) return;
      p = p.parent;
    }

    const geo = child.geometry;
    if (!geo || !geo.attributes || !geo.attributes.position) return;
    const pos = geo.attributes.position;

    // 左右の紙面・めくる紙を1つにした画面用のメッシュと、左右の束を1つにした画面用のメッシュは、これまでどおり別々のオブジェクト名
    // (LeftPageUI / RightPageUI / TurningPage…、LeftPageStack / RightPageStack)で書く。材質ごとの group で名前を分けて、
    // 名前が変わるところでオブジェクトを分ける。名前のない group(画面だけに置く仕切り)と、三角形が 0 の group(出ていないめくる紙)は書かない
    const groupNames = geo.userData && geo.userData.groupNames;
    const index = geo.index;
    const parts = groupNames
      ? geo.groups
        .filter(group => group.count > 0 && groupNames[group.materialIndex])
        .map(group => ({ start: group.start, count: group.count, name: groupNames[group.materialIndex] }))
      : [{ start: 0, count: index ? index.count : pos.count, name: null }];
    if (!parts.length) return;

    // 書く三角形が使う頂点だけを、元の順に書く(使わない頂点が、浮いた点として残らない)
    const used = new Uint8Array(pos.count);
    parts.forEach(part => {
      for (let i = part.start; i < part.start + part.count; i++) used[index ? index.getX(i) : i] = 1;
    });
    const remap = new Int32Array(pos.count).fill(-1);
    let usedCount = 0;
    for (let i = 0; i < pos.count; i++) if (used[i]) remap[i] = usedCount++;

    let objectName = parts[0].name || child.name || 'mesh_' + meshIndex++;
    output += `o ${objectName}\n`;
    const uv = geo.attributes.uv;
    const morphPos = geo.morphAttributes && geo.morphAttributes.position;
    const influences = child.morphTargetInfluences;

    for (let i = 0; i < pos.count; i++) {
      if (!used[i]) continue;
      v.fromBufferAttribute(pos, i);
      if (morphPos && influences) {
        const bx = v.x, by = v.y, bz = v.z;
        for (let m = 0; m < morphPos.length; m++) {
          const w = influences[m];
          if (w && Math.abs(w) > 1e-5) {
            mv.fromBufferAttribute(morphPos[m], i);
            v.x += (mv.x - bx) * w;
            v.y += (mv.y - by) * w;
            v.z += (mv.z - bz) * w;
          }
        }
      }
      v.applyMatrix4(child.matrixWorld);
      output += `v ${v.x.toFixed(5)} ${v.y.toFixed(5)} ${v.z.toFixed(5)}\n`;
    }

    const hasUV = Boolean(uv);
    if (hasUV) {
      for (let i = 0; i < uv.count; i++) {
        if (used[i]) output += `vt ${uv.getX(i).toFixed(5)} ${uv.getY(i).toFixed(5)}\n`;
      }
    }

    parts.forEach(part => {
      if (part.name && part.name !== objectName) {
        objectName = part.name;
        output += `o ${objectName}\n`;
      }
      for (let i = part.start; i < part.start + part.count; i += 3) {
        const a = remap[index ? index.getX(i) : i];
        const b = remap[index ? index.getX(i + 1) : i + 1];
        const c = remap[index ? index.getX(i + 2) : i + 2];
        if (hasUV) {
          output += `f ${a + vertexOffset}/${a + uvOffset} ${b + vertexOffset}/${b + uvOffset} ${c + vertexOffset}/${c + uvOffset}\n`;
        } else {
          output += `f ${a + vertexOffset} ${b + vertexOffset} ${c + vertexOffset}\n`;
        }
      }
    });

    vertexOffset += usedCount;
    if (hasUV) uvOffset += usedCount;
  });

  downloadText(output, 'grimoire-lowpoly.obj', 'text/plain');
  showToast('静止3Dモデル (.OBJ) を書き出しました');
}

// 紙の束は、閉じた薄い形 + シェイプキー(Closed_Thick / Open_Thin / Open_Thick)として書き出す。戻す関数を返す
function useStackKeysForExport() {
  const dims = getBookDims();
  const { ratio } = getStackThicknesses(dims);
  const open = Math.max(0, Math.min(1, state.openCurrent));
  const targets = [
    [rig.leftBlockMesh, ratio], [rig.leftPageMesh, ratio],
    [rig.rightBlockMesh, 1 - ratio], [rig.rightPageMesh, 1 - ratio]
  ];
  const saved = targets.map(([mesh]) => Float32Array.from(mesh.geometry.attributes.position.array));
  targets.forEach(([mesh, r]) => {
    const pos = mesh.geometry.attributes.position;
    pos.array.set(mesh.geometry.userData.stack.basis);
    pos.needsUpdate = true;
    mesh.geometry.computeVertexNormals();
    stackKeyWeights(open, r).forEach((weight, i) => { mesh.morphTargetInfluences[i] = weight; });
  });
  return () => targets.forEach(([mesh], i) => {
    const pos = mesh.geometry.attributes.position;
    pos.array.set(saved[i]);
    pos.needsUpdate = true;
    mesh.geometry.computeVertexNormals();
    mesh.morphTargetInfluences.fill(0);
  });
}

export function exportGLB() {
  if (typeof THREE.GLTFExporter === 'undefined') {
    showToast('GLBエクスポーターを読み込めませんでした');
    return;
  }

  // Ensure TurningPage has textures & neutral weights so Blender/Unity imports all Shape Keys intact
  const prevTurnVisible = rig.turningPageGroup.visible;
  if (!prevTurnVisible) {
    const cur = state.spreads[state.currentSpread];
    const nextIdx = Math.min(state.spreads.length - 1, state.currentSpread + 1);
    const nxt = state.spreads[nextIdx];
    if (!rig.turningFrontMat.map) {
      rig.turningFrontMat.map = createPageTexture(cur.right, false, state.currentSpread * 2 + 2);
      rig.turningFrontMat.needsUpdate = true;
    }
    if (!rig.turningBackMat.map) {
      rig.turningBackMat.map = createPageTexture(nxt.left, true, nextIdx * 2 + 1);
      rig.turningBackMat.needsUpdate = true;
    }
    rig.turningPageGroup.visible = true;
    applyTurningShapeKeys(0);
  }

  // 表示していない側の見出しタブ(めくる紙といっしょに動かす3つめを含む)は含めない
  const hiddenTabs = rig.tabMeshes.flatMap(pair => [pair.left, pair.right, pair.turn])
    .filter(Boolean)
    .filter(tab => !tab.visible)
    .map(tab => ({ tab, parent: tab.parent }));
  hiddenTabs.forEach(({ tab, parent }) => parent.remove(tab));

  // 画面用に綴じ目を一体にしたメッシュ(左右を1つにした紙面と束)は含めない。
  // 紙面と束は、画面に出していない左右別々のもの(LeftPageUI / RightPageUI、LeftPageStack / RightPageStack。シェイプキー付き)をそのまま書き出す
  const viewerOnly = [rig.pageSurfaceMesh, rig.pageStackMesh]
    .filter(mesh => mesh && mesh.parent)
    .map(mesh => ({ mesh, parent: mesh.parent }));
  viewerOnly.forEach(({ mesh, parent }) => parent.remove(mesh));

  const restoreStacks = useStackKeysForExport();
  const exporter = new THREE.GLTFExporter();
  exporter.parse(
    rig.bookRoot,
    result => {
      restoreStacks();
      rig.turningPageGroup.visible = prevTurnVisible;
      hiddenTabs.forEach(({ tab, parent }) => parent.add(tab));
      viewerOnly.forEach(({ mesh, parent }) => parent.add(mesh));
      if (result instanceof ArrayBuffer) {
        const blob = new Blob([result], { type: 'model/gltf-binary' });
        const url = URL.createObjectURL(blob);
        downloadDataUrl(url, 'grimoire-shapekeys.glb');
        setTimeout(() => URL.revokeObjectURL(url), 1500);
        showToast('シェイプキー付き .GLB を書き出しました');
      } else {
        downloadText(JSON.stringify(result, null, 2), 'grimoire-shapekeys.gltf', 'application/json');
        showToast('.GLTF を書き出しました');
      }
    },
    { binary: true, onlyVisible: false }
  );
}
