// 피부와 소품은 월드 좌표인 XY 격자다. 시뮬레이션·레이캐스트의 정점은
// 건드리지 않고 시야에 걸친 타일만 인덱스 버퍼 앞에 모아 메시당 한 번 그린다.
import * as THREE from 'three';

function buildTiles(geo, base, side) {
  const row = geo.parameters.widthSegments + 1, cols = Math.ceil(row / side);
  const src = geo.index.array, length = geo.drawRange.count;
  const tileOf = a => Math.floor(a / row / side) * cols + Math.floor(a % row / side);
  const cells = [];
  for (let i = 0; i < length; i += 3) {
    const cell = cells[tileOf(src[i])] ??= { length: 0, box: new THREE.Box3(), visible: true };
    cell.length += 3;
  }
  const tiles = cells.filter(Boolean);
  const packed = new src.constructor(length);
  let offset = 0;
  for (const tile of tiles) {
    tile.indices = packed.subarray(offset, offset + tile.length);
    offset += tile.length;
    tile.length = 0;
  }
  const p = new THREE.Vector3();
  for (let i = 0; i < length; i += 3) {
    const tile = cells[tileOf(src[i])];
    for (let j = 0; j < 3; j++) {
      const a = src[i + j];
      tile.indices[tile.length++] = a;
      p.fromBufferAttribute(geo.attributes.position, a);
      if (base) p.z = base[a];
      tile.box.expandByPoint(p);
    }
  }
  // 피부에만 융기·눌림 여유를 둔다. 소품의 잘린 단은 실제 정점 범위를 쓴다.
  if (base) for (const { box } of tiles) {
    box.min.z -= 1.25;
    box.max.z += 1.25;
  }
  return { geo, tiles, first: true };
}

export class SkinTiles {
  constructor(surface, meshes) {
    this.frustum = new THREE.Frustum();
    this.matrix = new THREE.Matrix4();
    this.parts = meshes.map(({ geometry }) => geometry === surface.geometry
      ? buildTiles(geometry, surface.base0, 24) : buildTiles(geometry, null, 16));
    this.full = true;
  }

  update(camera, full) {
    if (full && this.full) return;
    if (!full) {
      this.matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      this.frustum.setFromProjectionMatrix(this.matrix);
    }
    this.full = full;
    for (const part of this.parts) {
      const { geo, tiles } = part;
      let changed = false;
      for (const tile of tiles) {
        const show = full || this.frustum.intersectsBox(tile.box);
        if (show !== tile.visible) { tile.visible = show; changed = true; }
      }
      if (!changed) continue;
      let count = 0;
      for (const tile of tiles) {
        if (!tile.visible) continue;
        geo.index.array.set(tile.indices, count);
        count += tile.length;
      }
      geo.setDrawRange(0, count);
      // 화질 전환 직후엔 뒤쪽의 그림자 인덱스도 전송해야 한다.
      if (!count) continue;
      if (part.first || geo.index.updateRanges.length) geo.index.clearUpdateRanges();
      else geo.index.addUpdateRange(0, count);
      part.first = false;
      geo.index.needsUpdate = true;
    }
  }
}
