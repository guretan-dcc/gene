// 本の形。開いた本(Body + 見開きごとの紙面)と閉じた本(Closed)を作る
import { state } from '../../state.js';
import { getBookDims } from '../../book/dimensions.js';
import { segmentU, stackPoint, stackProfile, faceCenter, faceBendWeight, bendSeamFace } from '../../book/stack.js';
import { getTabSpreads, getTabPlacement, TAB_SIZE, TAB_COLORS } from '../../book/edge.js';
import { UvMesh } from './mesh.js';

// 紙面と束の側面の長さ方向の分割数(弧のある根元の側ほど細かい。紙面と束の上の縁がずれないよう、同じ分割にする)
const SEGMENTS = 24;
const PAGE_LIFT = 0.004;

const flat = (atlas, name) => () => atlas.uv(name);
// 単色の箱
const solidBox = (mesh, atlas, min, max, color) => mesh.box(min, max, {
  top: flat(atlas, `${color}:top`), bottom: flat(atlas, `${color}:end`),
  left: flat(atlas, `${color}:end`), right: flat(atlas, `${color}:end`),
  front: flat(atlas, `${color}:side`), back: flat(atlas, `${color}:side`)
});

// 綴じ目: 左右の紙面は根元が少し重なる(紙面を持ち上げているため)。回した後の左右の根元の位置と、
// 重なる(または触れる)ときの、真ん中の同じ位置(meet。そうでなければ null)を求める。
// 開いた本の束の端の面と見開きの紙面は、根元をこの同じ位置の頂点につなぐ
function seamMeet(dims, profile) {
  const { coverThick: ct, gutter: g } = dims;
  const turned = dir => {
    const p = stackPoint(profile, dir, 0, 1);
    const angle = dir * dims.restFold;
    const dy = p.y + PAGE_LIFT;
    return {
      x: dir * g + p.x * Math.cos(angle) - dy * Math.sin(angle),
      y: ct + p.x * Math.sin(angle) + dy * Math.cos(angle)
    };
  };
  const rootL = turned(-1);
  const rootR = turned(1);
  const meet = rootL.x >= rootR.x - 1e-6
    ? { x: (rootL.x + rootR.x) / 2, y: (rootL.y + rootR.y) / 2 }
    : null;
  return { rootL, rootR, meet };
}

// y: 表紙の下面を 0 にするための持ち上げ量
function openBody(atlas, dims) {
  const mesh = new UvMesh();
  const { w, h, coverThick: ct, pageH, halfT, gutter: g } = dims;
  // 束は真ん中あたりの厚み(左右が同じ)。座標は本の中心が原点で、y は表紙の下面が 0
  const profile = stackProfile(dims, 1, halfT);
  const { meet } = seamMeet(dims, profile);
  // 端の面の、根元の上の頂点(綴じ目で左右を同じ位置にそろえる)
  const rootTops = [];
  // 側面の縞の高さ。縞の間隔は紙1枚の厚み(薄くて縞が絵に収まらないときは、一番厚い束に縞が 16 本入る間隔)。
  // 絵の縞は 16 本なので、v = 高さ / (縞の間隔 × 16)
  const stripeH = Math.max(dims.pageThick, dims.maxT / 16);
  const edge = (u, y) => atlas.uv('edge', u, Math.min(1, y / (stripeH * 16)));

  for (const dir of [-1, 1]) {
    // 開き切っても表紙は少し持ち上がっている。表紙と束は、表紙の内側の縁(上面の高さ)を軸に回す
    mesh.turnAbout(dir * g, ct, dir * dims.restFold);
    const cx = dir * (w / 2 + g);
    const art = dir < 0 ? 'front' : 'back';
    const x0 = dir < 0 ? -w - g : g;
    const side = flat(atlas, 'cover:side');
    mesh.box([x0, 0, -h / 2], [x0 + w, ct, h / 2], {
      top: flat(atlas, 'cover:top'),
      bottom: p => atlas.uv(art, (cx + w / 2 - p[0]) / w, (h / 2 - p[2]) / h),
      [dir < 0 ? 'left' : 'right']: flat(atlas, 'cover:end'),
      front: side,
      back: side
    });

    // 束の中の点。v は 0 が一番下、1 が一番上。上の面は紙面と同じ高さにする(隙間から表紙が見えないように)
    const at = (u, v) => {
      const p = stackPoint(profile, dir, u, v);
      return [dir * g + p.x, ct + p.y + (v === 1 ? PAGE_LIFT : 0)];
    };
    // 端の面の点の格子(下・真ん中・上の3段)。画面の束と同じように、綴じ目の面の下の方を背の上に折る(stack.js の bendSeamFace)
    const levels = [0, 0.5, 1];
    const gridU = [];
    const gridV = [];
    const grid = [];
    levels.forEach(v => {
      for (let i = 0; i <= SEGMENTS; i++) {
        const u = segmentU(i, SEGMENTS);
        gridU.push(u);
        gridV.push(v);
        grid.push(...at(u, v), 0);
      }
    });
    const center = faceCenter(dims, 1, halfT);
    bendSeamFace(grid, 0, gridU, gridV, [dir * (g + center.x), ct + center.y], faceBendWeight(dims, 1));
    // 縞は折る前の高さで付ける(紙の段と一緒に曲がる)
    const corner = (i, row, z) => {
      const k = (row * (SEGMENTS + 1) + i) * 3;
      const u = segmentU(i, SEGMENTS);
      return { point: [grid[k], grid[k + 1], z], uv: edge(u, (at(u, 1)[1] - ct) * levels[row]) };
    };
    for (const z of [-pageH / 2, pageH / 2]) {
      for (let row = 0; row < levels.length - 1; row++) {
        for (let i = 0; i < SEGMENTS; i++) {
          const corners = [corner(i, row, z), corner(i + 1, row, z), corner(i + 1, row + 1, z), corner(i, row + 1, z)];
          if (i === 0 && row === levels.length - 2) rootTops.push(mesh.vertexCount + 3);
          mesh.quad(corners.map(c => c.point), [0, 0, Math.sign(z)], corners.map(c => c.uv));
        }
      }
    }
    // 小口(紙の端がそろう斜めの面)
    const [bx, by] = at(1, 0);
    const [tx, ty] = at(1, 1);
    mesh.quad(
      [[bx, by, -pageH / 2], [bx, by, pageH / 2], [tx, ty, pageH / 2], [tx, ty, -pageH / 2]],
      [dir * (ty - by), dir * (bx - tx), 0],
      [edge(0, 0), edge(1, 0), edge(1, ty - ct), edge(0, ty - ct)]
    );
  }
  mesh.turnAbout(0, 0, 0);
  if (meet) {
    // 左右の端の面の、根元の上の頂点を、真ん中の同じ位置(紙面の根元と同じ位置)にそろえる。
    // その下は、左右とも背の上の同じ点まで下りるので、左右の束は真ん中の線で出会う
    rootTops.forEach(v => {
      mesh.positions[v * 3] = meet.x;
      mesh.positions[v * 3 + 1] = meet.y;
    });
  }
  // 背表紙: 左右の表紙の間をつなぐ(回さない)
  mesh.box([-g, 0, -h / 2], [g, ct, h / 2], {
    top: flat(atlas, 'cover:top'),
    bottom: p => atlas.uv('spine', (p[0] + g) / (2 * g), (h / 2 - p[2]) / h),
    front: flat(atlas, 'cover:side'), back: flat(atlas, 'cover:side')
  });
  return mesh;
}

// 見開き1つ分の紙面と見出しタブ
function openSpread(atlas, dims, index) {
  const mesh = new UvMesh();
  const { coverThick: ct, pageH, halfT, gutter: g } = dims;
  const profile = stackProfile(dims, 1, halfT);

  // 綴じ目: 左右の紙面は根元が少し重なる(紙面を持ち上げているため)。そこを、左右で同じ位置の頂点にしてつなぐ。
  // 回した後の根元の位置(seamMeet)を求めておき、四角形を作ったあとで、その頂点を真ん中の同じ位置に置き直す
  const { meet } = seamMeet(dims, profile);
  const rootVertices = [];

  for (const dir of [-1, 1]) {
    mesh.turnAbout(dir * g, ct, dir * dims.restFold);
    const cell = `page${index * 2 + (dir < 0 ? 0 : 1)}`;
    // 紙面の点(一番上の紙)。外側を正とした距離 ox と、表紙の下面からの高さ y
    const top = u => {
      const p = stackPoint(profile, dir, u, 1);
      return { ox: dir * p.x, x: dir * g + p.x, y: ct + p.y + PAGE_LIFT };
    };
    for (let i = 0; i < SEGMENTS; i++) {
      const u0 = segmentU(i, SEGMENTS);
      const u1 = segmentU(i + 1, SEGMENTS);
      const a = top(u0);
      const b = top(u1);
      // 絵の左右: 左ページは外側が左端、右ページはとじ目が左端
      const ua = dir < 0 ? 1 - u0 : u0;
      const ub = dir < 0 ? 1 - u1 : u1;
      if (i === 0) rootVertices.push(mesh.vertexCount, mesh.vertexCount + 3);
      mesh.quad(
        [[a.x, a.y, -pageH / 2], [b.x, b.y, -pageH / 2], [b.x, b.y, pageH / 2], [a.x, a.y, pageH / 2]],
        [-dir * (b.y - a.y), b.ox - a.ox, 0],
        [atlas.uv(cell, ua, 1), atlas.uv(cell, ub, 1), atlas.uv(cell, ub, 0), atlas.uv(cell, ua, 0)]
      );
    }
  }
  mesh.turnAbout(0, 0, 0);
  if (meet) {
    rootVertices.forEach(v => {
      mesh.positions[v * 3] = meet.x;
      mesh.positions[v * 3 + 1] = meet.y;
    });
  }

  if (state.tabs) {
    const tabSpreads = getTabSpreads(state.spreads);
    // 束は左右とも真ん中の厚み(halfT)。見開き index のときの、左右の束の枚数で付ける
    const stack = { leftT: halfT, rightT: halfT, leftCount: index, rightCount: index, sideCount: index };
    tabSpreads.forEach((_, i) => {
      const at = getTabPlacement(dims, 1, i, tabSpreads, state.spreads.length, stack);
      const half = [TAB_SIZE.w / 2, TAB_SIZE.h / 2, TAB_SIZE.d / 2];
      const center = [(at.left ? -g : g) + at.x, ct + at.y, at.z];
      // タブも、付いている側の束と同じ向きに回す
      mesh.turnAbout((at.left ? -g : g), ct, (at.left ? -1 : 1) * dims.restFold);
      solidBox(mesh, atlas, center.map((v, k) => v - half[k]), center.map((v, k) => v + half[k]),
        `tab${i % TAB_COLORS.length}`);
    });
    mesh.turnAbout(0, 0, 0);
  }
  return mesh;
}

// 表紙を上にして寝かせた本。中心が原点にくるようにずらす
function closedBook(atlas, dims) {
  const mesh = new UvMesh();
  const { w, h, t, coverThick: ct, closedPageW: pageW, pageH } = dims;
  const left = -w / 2;
  const right = w / 2;
  const coverFaces = side => ({
    left: flat(atlas, 'cover:end'), right: flat(atlas, 'cover:end'),
    front: flat(atlas, side), back: flat(atlas, side)
  });
  mesh.box([left, 0, -h / 2], [right, ct, h / 2], {
    ...coverFaces('cover:side'),
    top: flat(atlas, 'cover:side'),
    bottom: p => atlas.uv('back', (right - p[0]) / w, (h / 2 - p[2]) / h)
  });
  mesh.box([left, ct + t, -h / 2], [right, ct * 2 + t, h / 2], {
    ...coverFaces('cover:side'),
    top: p => atlas.uv('front', (p[0] - left) / w, (h / 2 - p[2]) / h),
    bottom: flat(atlas, 'cover:end')
  });
  const edgeAlong = axis => p => atlas.uv('edge',
    axis === 0 ? (p[0] - left) / pageW : (p[2] + pageH / 2) / pageH, (p[1] - ct) / t);
  mesh.box([left, ct, -pageH / 2], [left + pageW, ct + t, pageH / 2], {
    front: edgeAlong(0), back: edgeAlong(0), right: edgeAlong(2)
  });
  // 背表紙
  const spineSide = flat(atlas, 'cover:side');
  mesh.box([left - ct, 0, -h / 2], [left, ct * 2 + t, h / 2], {
    left: p => atlas.uv('spine', p[1] / (ct * 2 + t), (h / 2 - p[2]) / h),
    top: flat(atlas, 'cover:top'), bottom: flat(atlas, 'cover:end'),
    front: spineSide, back: spineSide
  });
  return mesh;
}

function collideHeight(dims) {
  // 持ち上がった表紙の外側の縁の高さ(内側の縁を軸に回した分)
  const lift = dims.w * Math.sin(dims.restFold);
  return dims.coverThick + Math.max(dims.halfT, lift) + 0.2;
}

export function buildBookMeshes(atlas) {
  const dims = getBookDims();
  const spreads = state.spreads.map((_, i) => ({
    name: `Spread_${String(i + 1).padStart(2, '0')}`,
    mesh: openSpread(atlas, dims, i)
  }));
  return {
    parts: [
      { name: 'Body', mesh: openBody(atlas, dims), active: true },
      ...spreads.map((s, i) => ({ ...s, active: i === 0 })),
      { name: 'Closed', mesh: closedBook(atlas, dims), active: false }
    ],
    // 開いた本を覆う当たり判定。表紙が持ち上がっている分だけ高くする
    collider: {
      size: [(dims.w + dims.gutter) * 2, collideHeight(dims), dims.h],
      center: [0, collideHeight(dims) / 2, 0]
    }
  };
}
