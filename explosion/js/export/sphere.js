// 外殻の球(半径1)のメッシュ。標準の Sphere は輪郭が角ばるので同梱する
const SEGMENTS = 48;
const RINGS = 32;

export function shellMeshData() {
  const data = { positions: [], normals: [], colors: [], indices: [] };
  for (let y = 0; y <= RINGS; y++) {
    const polar = (y / RINGS) * Math.PI;
    for (let x = 0; x <= SEGMENTS; x++) {
      const around = (x / SEGMENTS) * Math.PI * 2;
      const p = [Math.sin(polar) * Math.cos(around), Math.cos(polar), Math.sin(polar) * Math.sin(around)];
      data.positions.push(...p);
      data.normals.push(...p);
      data.colors.push(1, 1, 1);
    }
  }
  for (let y = 0; y < RINGS; y++) {
    for (let x = 0; x < SEGMENTS; x++) {
      const a = y * (SEGMENTS + 1) + x;
      const b = a + SEGMENTS + 1;
      data.indices.push(a, a + 1, b, a + 1, b + 1, b);
    }
  }
  return data;
}
