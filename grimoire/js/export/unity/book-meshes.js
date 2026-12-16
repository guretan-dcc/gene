// 本の形。開いた本(Body + 見開きごとの紙面)と閉じた本(Closed)を作る
import { state } from '../../state.js';
import { getBookDims } from '../../book/dimensions.js';
import { seamRoots, stackPoint, stackProfile } from '../../book/stack.js';
import { getTabSpreads, getTabPlacement, TAB_SIZE, TAB_COLORS } from '../../book/edge.js';
import { UvMesh } from './mesh.js';

const SEGMENTS = 10;
// 束の側面は、底面の綴じ目側の小さな弧が滑らかになるよう細かく分ける
const BODY_SEGMENTS = SEGMENTS * 4;
const PAGE_LIFT = 0.004;

const flat = (atlas, name) => () => atlas.uv(name);
// 単色の箱
const solidBox = (mesh, atlas, min, max, color) => mesh.box(min, max, {
  top: flat(atlas, `${color}:top`), bottom: flat(atlas, `${color}:end`),
  left: flat(atlas, `${color}:end`), right: flat(atlas, `${color}:end`),
  front: flat(atlas, `${color}:side`), back: flat(atlas, `${color}:side`)
});

// 空洞は、背表紙の上面・左の束の根元の面・右の束の根元の面でできた、断面が三角の穴(天地の端は開いている)。
// 断面 A(軸) → B(左の根元) → C(右の根元) → D(軸) を天地の長さ(pageH)に押し出した形で、
// 上の面は束の根元の面とぴったり重なり、天地の端は板でふさぐ。下の面は背表紙の上面と重なるので作らない。
// 開いた本は左右の束が同じ厚み(halfT)なので、根元はちょうど中央で出会う(book/seam.js の画面用の下敷きと同じ形)
function fillSeam(mesh, atlas, dims) {
  const { coverThick: ct, pageH, halfT, gutter: g } = dims;
  const { left, right, y } = seamRoots(dims, 1, halfT, halfT);
  const xr = Math.max(left, right);
  const z = pageH / 2;
  const A = [-g, ct];
  const B = [left, ct + y];
  const C = [xr, ct + y];
  const D = [g, ct];
  const at = (p, depth) => [p[0], p[1], depth];
  const roof = atlas.uv('paper:top');
  const cap = atlas.uv('paper:side');
  const unit = (x, y2) => [x / (Math.hypot(x, y2) || 1), y2 / (Math.hypot(x, y2) || 1), 0];
  mesh.quad([at(A, -z), at(B, -z), at(B, z), at(A, z)], unit(-y, left + g), roof);
  mesh.quad([at(C, -z), at(D, -z), at(D, z), at(C, z)], unit(y, g - xr), roof);
  if (xr - left > 1e-6) mesh.quad([at(B, -z), at(C, -z), at(C, z), at(B, z)], [0, 1, 0], roof);
  mesh.quad([at(A, z), at(D, z), at(C, z), at(B, z)], [0, 0, 1], cap);
  mesh.quad([at(A, -z), at(B, -z), at(C, -z), at(D, -z)], [0, 0, -1], cap);
}

// y: 表紙の下面を 0 にするための持ち上げ量
function openBody(atlas, dims) {
  const mesh = new UvMesh();
  const { w, h, coverThick: ct, pageH, halfT, gutter: g } = dims;
  // 束は真ん中あたりの厚み(左右が同じ)。座標は本の中心が原点で、y は表紙の下面が 0
  const profile = stackProfile(dims, 1, halfT);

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
    // 側面の縞の高さ。縞の間隔は紙1枚の厚み(薄くて縞が絵に収まらないときは、一番厚い束に縞が 16 本入る間隔)。
    // 絵の縞は 16 本なので、v = 高さ / (縞の間隔 × 16)
    const stripeH = Math.max(dims.pageThick, dims.maxT / 16);
    const edge = (u, y) => atlas.uv('edge', u, Math.min(1, y / (stripeH * 16)));
    for (const z of [-pageH / 2, pageH / 2]) {
      for (let i = 0; i < BODY_SEGMENTS; i++) {
        const u0 = i / BODY_SEGMENTS;
        const u1 = (i + 1) / BODY_SEGMENTS;
        const [b0x, b0y] = at(u0, 0);
        const [b1x, b1y] = at(u1, 0);
        const [t0x, t0y] = at(u0, 1);
        const [t1x, t1y] = at(u1, 1);
        mesh.quad(
          [[b0x, b0y, z], [b1x, b1y, z], [t1x, t1y, z], [t0x, t0y, z]],
          [0, 0, Math.sign(z)],
          [edge(u0, 0), edge(u1, 0), edge(u1, t1y - ct), edge(u0, t0y - ct)]
        );
      }
    }
    // 小口(表紙に垂直な面)
    const [bx, by] = at(1, 0);
    const [tx, ty] = at(1, 1);
    mesh.quad(
      [[bx, by, -pageH / 2], [bx, by, pageH / 2], [tx, ty, pageH / 2], [tx, ty, -pageH / 2]],
      [dir * (ty - by), dir * (bx - tx), 0],
      [edge(0, 0), edge(1, 0), edge(1, ty - ct), edge(0, ty - ct)]
    );
  }
  // 左右の束の根元がつくる空洞を、紙の色でふさぐ(合わせ目の下や天地の端から、表紙の赤が見えないように)
  mesh.turnAbout(0, 0, 0);
  fillSeam(mesh, atlas, dims);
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
  // 回した後の根元の位置を求めておき、四角形を作ったあとで、その頂点を真ん中の同じ位置に置き直す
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
  const meet = rootL.x >= rootR.x - 1e-9
    ? { x: (rootL.x + rootR.x) / 2, y: (rootL.y + rootR.y) / 2 }
    : null;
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
      const a = top(i / SEGMENTS);
      const b = top((i + 1) / SEGMENTS);
      // 絵の左右: 左ページは外側が左端、右ページはとじ目が左端
      const ua = dir < 0 ? 1 - i / SEGMENTS : i / SEGMENTS;
      const ub = dir < 0 ? 1 - (i + 1) / SEGMENTS : (i + 1) / SEGMENTS;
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
