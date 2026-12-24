import type { PlacedWall } from '@/data/mapCatalog';
import type { DoorSide } from './mapGenerator';

export interface GridPoint {
  gx: number;
  gy: number;
}

export interface MergedWallRect {
  gx: number;
  gy: number;
  gw: number;
  gh: number;
  x: number;
  y: number;
  w: number;
  h: number;
  wallType: number;
}

/**
 * 4-neighbor wall bitmask:
 *   N (top)    = 1
 *   E (right)  = 2
 *   S (bottom) = 4
 *   W (left)   = 8
 */
export function getWallMask(
  wallGrid: number[],
  cols: number,
  rows: number,
  gx: number,
  gy: number
): number {
  const has = (x: number, y: number) =>
    x >= 0 && y >= 0 && x < cols && y < rows && (wallGrid[y * cols + x] ?? 0) > 0;
  let mask = 0;
  if (has(gx, gy - 1)) mask |= 1;
  if (has(gx + 1, gy)) mask |= 2;
  if (has(gx, gy + 1)) mask |= 4;
  if (has(gx - 1, gy)) mask |= 8;
  return mask;
}

/** Bresenham integer line interpolation to eliminate skipped cells during fast drags. */
export function bresenhamLine(x0: number, y0: number, x1: number, y1: number): GridPoint[] {
  const pts: GridPoint[] = [];
  let cx = x0;
  let cy = y0;
  const dx = Math.abs(x1 - x0);
  const dy = Math.abs(y1 - y0);
  const sx = x0 < x1 ? 1 : -1;
  const sy = y0 < y1 ? 1 : -1;
  let err = dx - dy;

  for (let i = 0; i < 4096; i++) {
    pts.push({ gx: cx, gy: cy });
    if (cx === x1 && cy === y1) break;
    const e2 = 2 * err;
    if (e2 > -dy) {
      err -= dy;
      cx += sx;
    }
    if (e2 < dx) {
      err += dx;
      cy += sy;
    }
  }
  return pts;
}

/**
 * AoE-style orthogonal wall drag line.
 * When `lShape` is false, snaps to the dominant axis (horizontal or vertical).
 * When `lShape` is true (e.g. holding Shift), builds an L-shaped corner wall.
 */
export function getOrthoWallLine(
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  lShape = false
): GridPoint[] {
  const dx = Math.abs(x1 - x0);
  const dy = Math.abs(y1 - y0);
  if (!lShape) {
    if (dx >= dy) return bresenhamLine(x0, y0, x1, y0);
    return bresenhamLine(x0, y0, x0, y1);
  }
  const horiz = bresenhamLine(x0, y0, x1, y0);
  const vert = bresenhamLine(x1, y0, x1, y1);
  return [...horiz, ...vert.slice(1)];
}

/** Returns cells for a filled or hollow rectangle between two grid points. */
export function getRectCells(
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  hollow: boolean
): GridPoint[] {
  const minX = Math.min(x0, x1);
  const maxX = Math.max(x0, x1);
  const minY = Math.min(y0, y1);
  const maxY = Math.max(y0, y1);
  const out: GridPoint[] = [];
  for (let gy = minY; gy <= maxY; gy++) {
    for (let gx = minX; gx <= maxX; gx++) {
      if (!hollow || gx === minX || gx === maxX || gy === minY || gy === maxY) {
        out.push({ gx, gy });
      }
    }
  }
  return out;
}

/** Returns cells inside a square brush of odd size (1, 3, 5). */
export function getBrushCells(
  cx: number,
  cy: number,
  size: number,
  cols: number,
  rows: number
): GridPoint[] {
  const r = Math.floor(size / 2);
  const out: GridPoint[] = [];
  for (let dy = -r; dy <= r; dy++) {
    for (let dx = -r; dx <= r; dx++) {
      const gx = cx + dx;
      const gy = cy + dy;
      if (gx >= 0 && gy >= 0 && gx < cols && gy < rows) {
        out.push({ gx, gy });
      }
    }
  }
  return out;
}

/** BFS bucket flood fill for ground tiles. */
export function floodFillGround(
  ground: string[],
  cols: number,
  rows: number,
  startGx: number,
  startGy: number,
  nextKey: string
): number {
  if (startGx < 0 || startGy < 0 || startGx >= cols || startGy >= rows) return 0;
  const startIdx = startGy * cols + startGx;
  const targetKey = ground[startIdx];
  if (targetKey === nextKey) return 0;

  const visited = new Uint8Array(cols * rows);
  const queue: number[] = [startIdx];
  visited[startIdx] = 1;
  let changed = 0;

  while (queue.length > 0) {
    const cur = queue.shift()!;
    ground[cur] = nextKey;
    changed++;
    const gx = cur % cols;
    const gy = (cur - gx) / cols;
    const neighbors = [
      [gx + 1, gy],
      [gx - 1, gy],
      [gx, gy + 1],
      [gx, gy - 1],
    ];
    for (const [nx, ny] of neighbors) {
      if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue;
      const ni = ny * cols + nx;
      if (!visited[ni] && ground[ni] === targetKey) {
        visited[ni] = 1;
        queue.push(ni);
      }
    }
  }
  return changed;
}

/** Auto-detect doorway orientation based on neighboring wall cells. */
export function detectDoorSide(
  wallGrid: number[],
  cols: number,
  rows: number,
  gx: number,
  gy: number
): DoorSide {
  const has = (x: number, y: number) =>
    x >= 0 && y >= 0 && x < cols && y < rows && (wallGrid[y * cols + x] ?? 0) > 0;
  const left = has(gx - 1, gy) || has(gx - 2, gy);
  const right = has(gx + 1, gy) || has(gx + 2, gy);
  const up = has(gx, gy - 1) || has(gx, gy - 2);
  const down = has(gx, gy + 1) || has(gx, gy + 2);

  if ((up || down) && !(left && right)) {
    return 'left';
  }
  return 'bottom';
}

/** Convert legacy freeform `walls` objects into a clean grid array. */
export function rasterizeLegacyWallsToGrid(
  walls: PlacedWall[],
  cols: number,
  rows: number,
  tileSize: number
): number[] {
  const grid = new Array<number>(cols * rows).fill(0);
  for (const w of walls) {
    const gx = Math.max(0, Math.min(cols - 1, Math.floor(w.x / tileSize)));
    const gy = Math.max(0, Math.min(rows - 1, Math.floor(w.y / tileSize)));
    grid[gy * cols + gx] = 1;
  }
  return grid;
}

/**
 * Greedy rectangle merger for `wallGrid`.
 * Merges adjacent wall cells into minimal axis-aligned rectangles for
 * smooth collision physics with zero internal seams.
 */
export function mergeWallRects(
  wallGrid: number[],
  cols: number,
  rows: number,
  tileSize: number,
  filterType?: number
): MergedWallRect[] {
  const used = new Uint8Array(cols * rows);
  const rects: MergedWallRect[] = [];

  for (let gy = 0; gy < rows; gy++) {
    for (let gx = 0; gx < cols; gx++) {
      const idx = gy * cols + gx;
      const cellType = wallGrid[idx] ?? 0;
      if (used[idx] || cellType <= 0) continue;
      if (filterType !== undefined && cellType !== filterType) continue;

      // Expand horizontally across matching wall material
      let gw = 1;
      while (gx + gw < cols) {
        const ni = gy * cols + (gx + gw);
        if (used[ni] || (wallGrid[ni] ?? 0) !== cellType) break;
        gw++;
      }

      // Expand vertically while the entire row span matches the same wall material
      let gh = 1;
      while (gy + gh < rows) {
        let rowOk = true;
        for (let x = gx; x < gx + gw; x++) {
          const ni = (gy + gh) * cols + x;
          if (used[ni] || (wallGrid[ni] ?? 0) !== cellType) {
            rowOk = false;
            break;
          }
        }
        if (!rowOk) break;
        gh++;
      }

      for (let y = gy; y < gy + gh; y++) {
        for (let x = gx; x < gx + gw; x++) {
          used[y * cols + x] = 1;
        }
      }

      rects.push({
        gx,
        gy,
        gw,
        gh,
        x: gx * tileSize,
        y: gy * tileSize,
        w: gw * tileSize,
        h: gh * tileSize,
        wallType: cellType,
      });
    }
  }
  return rects;
}

/**
 * Seamless 3/4 oblique wall renderer supporting 3 materials:
 *   1 = stone (brick/concrete masonry, indestructible)
 *   2 = wood (timber plank wall, destructible)
 *   3 = iron (riveted heavy steel bulkhead, indestructible)
 */
export function drawSeamlessWallGrid(
  ctx: CanvasRenderingContext2D,
  wallGrid: number[],
  cols: number,
  rows: number,
  tileSize: number,
  alpha = 1
): void {
  const capH = Math.round(tileSize * 0.42);
  ctx.save();
  ctx.globalAlpha = alpha;

  // Pass 1: Material-specific continuous fill
  for (let gy = 0; gy < rows; gy++) {
    for (let gx = 0; gx < cols; gx++) {
      const cellType = wallGrid[gy * cols + gx] ?? 0;
      if (cellType <= 0) continue;
      const mask = getWallMask(wallGrid, cols, rows, gx, gy);
      const x = gx * tileSize;
      const y = gy * tileSize;
      const hasSouth = (mask & 4) !== 0;

      const capColor =
        cellType === 2 ? '#9a683b' : cellType === 3 ? '#5f7082' : '#6c625a';
      const rimColor =
        cellType === 2 ? '#b88352' : cellType === 3 ? '#8fa1b3' : '#7c7168';
      const faceColor =
        cellType === 2 ? '#734826' : cellType === 3 ? '#3f4b57' : '#4b413b';
      const seamColor =
        cellType === 2 ? 'rgba(54, 30, 14, 0.82)' : cellType === 3 ? 'rgba(26, 33, 40, 0.85)' : 'rgba(42, 34, 29, 0.78)';
      const ridgeColor =
        cellType === 2 ? '#3f2412' : cellType === 3 ? '#20272f' : '#231d19';

      if (hasSouth) {
        ctx.fillStyle = capColor;
        ctx.fillRect(x, y, tileSize, tileSize);
        if (cellType === 2) {
          // Subtle wood grain lines on top cap
          ctx.fillStyle = seamColor;
          ctx.fillRect(x + Math.round(tileSize * 0.33), y, 2, tileSize);
          ctx.fillRect(x + Math.round(tileSize * 0.66), y, 2, tileSize);
        } else if (cellType === 3) {
          // Steel plate rivets
          ctx.fillStyle = rimColor;
          ctx.fillRect(x + 6, y + 6, 3, 3);
          ctx.fillRect(x + tileSize - 9, y + 6, 3, 3);
        }
      } else {
        ctx.fillStyle = capColor;
        ctx.fillRect(x, y, tileSize, capH);
        ctx.fillStyle = rimColor;
        ctx.fillRect(x, y + 1, tileSize, 3);
        ctx.fillStyle = faceColor;
        ctx.fillRect(x, y + capH, tileSize, tileSize - capH);

        const faceH = tileSize - capH;
        if (cellType === 2) {
          // Vertical timber planks + cross beam
          ctx.fillStyle = seamColor;
          for (let px = 16; px < tileSize; px += 16) {
            ctx.fillRect(x + px, y + capH, 2, faceH);
          }
          ctx.fillStyle = '#5a361a';
          ctx.fillRect(x, y + capH + Math.round(faceH * 0.45), tileSize, 5);
        } else if (cellType === 3) {
          // Steel bulkhead panel + rivets + subtle hazard trim
          ctx.fillStyle = seamColor;
          ctx.fillRect(x + 6, y + capH + 5, tileSize - 12, faceH - 12);
          ctx.fillStyle = rimColor;
          ctx.fillRect(x + 9, y + capH + 8, 2, 2);
          ctx.fillRect(x + tileSize - 11, y + capH + 8, 2, 2);
          ctx.fillStyle = 'rgba(217, 155, 38, 0.78)';
          for (let sx = 6; sx < tileSize - 8; sx += 12) {
            ctx.fillRect(x + sx, y + tileSize - 6, 6, 3);
          }
        } else {
          // Stone brick mortar courses
          ctx.fillStyle = seamColor;
          const row1 = y + capH + Math.round(faceH * 0.35);
          const row2 = y + capH + Math.round(faceH * 0.7);
          ctx.fillRect(x, row1, tileSize, 2);
          ctx.fillRect(x, row2, tileSize, 2);
          ctx.fillRect(x + Math.round(tileSize * 0.25), y + capH, 2, row1 - (y + capH));
          ctx.fillRect(x + Math.round(tileSize * 0.75), y + capH, 2, row1 - (y + capH));
          ctx.fillRect(x + Math.round(tileSize * 0.5), row1, 2, row2 - row1);
          ctx.fillRect(x + Math.round(tileSize * 0.25), row2, 2, y + tileSize - row2);
          ctx.fillRect(x + Math.round(tileSize * 0.75), row2, 2, y + tileSize - row2);
        }

        ctx.fillStyle = ridgeColor;
        ctx.fillRect(x, y + capH - 1, tileSize, 2);
      }
    }
  }

  // Pass 2: Outer-edge-only dark outlines
  ctx.fillStyle = '#1b1612';
  const border = 2;
  for (let gy = 0; gy < rows; gy++) {
    for (let gx = 0; gx < cols; gx++) {
      if ((wallGrid[gy * cols + gx] ?? 0) <= 0) continue;
      const mask = getWallMask(wallGrid, cols, rows, gx, gy);
      const x = gx * tileSize;
      const y = gy * tileSize;
      if ((mask & 1) === 0) ctx.fillRect(x, y, tileSize, border);
      if ((mask & 2) === 0) ctx.fillRect(x + tileSize - border, y, border, tileSize);
      if ((mask & 4) === 0) ctx.fillRect(x, y + tileSize - border, tileSize, border);
      if ((mask & 8) === 0) ctx.fillRect(x, y, border, tileSize);
    }
  }

  ctx.restore();
}
