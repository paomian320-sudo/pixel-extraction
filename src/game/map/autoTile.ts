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

function wallHash(x: number, y: number, seed: number): number {
  let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1442695041);
  h = (h ^ (h >>> 13)) | 0;
  h = Math.imul(h, 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/**
 * Seamless 3/4 oblique wall renderer supporting 3 weathered wasteland materials:
 *   1 = stone (weathered brick/concrete masonry, indestructible)
 *   2 = wood (aged timber plank wall, destructible)
 *   3 = iron (corrugated rusted heavy steel bulkhead, indestructible)
 */
export function drawSeamlessWallGrid(
  ctx: CanvasRenderingContext2D,
  wallGrid: number[],
  cols: number,
  rows: number,
  tileSize: number,
  alpha = 1
): void {
  const capH = Math.round(tileSize * 0.40);
  const faceH = tileSize - capH;
  ctx.save();
  ctx.globalAlpha = alpha;

  // Pass 0: 南向墙脚柔阴影（让整面墙扎实“落”在地面上）
  for (let gy = 0; gy < rows; gy++) {
    for (let gx = 0; gx < cols; gx++) {
      if ((wallGrid[gy * cols + gx] ?? 0) <= 0) continue;
      const mask = getWallMask(wallGrid, cols, rows, gx, gy);
      const x = gx * tileSize;
      const y = gy * tileSize;
      if ((mask & 4) === 0 && gy + 1 < rows) {
        const shGrad = ctx.createLinearGradient(0, y + tileSize, 0, y + tileSize + 14);
        shGrad.addColorStop(0, 'rgba(10, 8, 6, 0.46)');
        shGrad.addColorStop(0.55, 'rgba(10, 8, 6, 0.18)');
        shGrad.addColorStop(1, 'rgba(10, 8, 6, 0)');
        ctx.fillStyle = shGrad;
        ctx.fillRect(x - ((mask & 8) === 0 ? 2 : 0), y + tileSize, tileSize + ((mask & 8) === 0 ? 2 : 0) + ((mask & 2) === 0 ? 4 : 0), 14);
      }
      if ((mask & 2) === 0 && gx + 1 < cols) {
        ctx.fillStyle = 'rgba(10, 8, 6, 0.22)';
        ctx.fillRect(x + tileSize, y + 6, 6, tileSize - 6);
      }
    }
  }

  // Pass 1: 精细做旧材质绘制（每格带确定性微噪点、砖色变化、锈迹与墙根积土）
  for (let gy = 0; gy < rows; gy++) {
    for (let gx = 0; gx < cols; gx++) {
      const cellType = wallGrid[gy * cols + gx] ?? 0;
      if (cellType <= 0) continue;
      const mask = getWallMask(wallGrid, cols, rows, gx, gy);
      const x = gx * tileSize;
      const y = gy * tileSize;
      const hasSouth = (mask & 4) !== 0;

      const capColor = cellType === 2 ? '#8c6139' : cellType === 3 ? '#526272' : '#73685e';
      const rimColor = cellType === 2 ? '#b88856' : cellType === 3 ? '#8aa0b4' : '#94887c';
      const faceBase = cellType === 2 ? '#664123' : cellType === 3 ? '#36414c' : '#50453e';
      const seamColor = cellType === 2 ? 'rgba(38, 22, 10, 0.85)' : cellType === 3 ? 'rgba(18, 24, 30, 0.88)' : 'rgba(30, 24, 20, 0.82)';
      const ridgeColor = cellType === 2 ? '#341e0e' : cellType === 3 ? '#1a2028' : '#241e19';

      if (hasSouth) {
        // 顶面连续铺开 + 轻微做旧颗粒
        ctx.fillStyle = capColor;
        ctx.fillRect(x, y, tileSize, tileSize);
        for (let i = 0; i < 14; i++) {
          const sx = x + Math.floor(wallHash(gx + i, gy, 11) * (tileSize - 4));
          const sy = y + Math.floor(wallHash(gx, gy + i, 23) * (tileSize - 4));
          ctx.fillStyle = wallHash(sx, sy, 31) > 0.5 ? 'rgba(255,245,225,0.06)' : 'rgba(0,0,0,0.09)';
          ctx.fillRect(sx, sy, 4, 3);
        }
        if (cellType === 2) {
          ctx.fillStyle = seamColor;
          ctx.fillRect(x + Math.round(tileSize * 0.33), y, 2, tileSize);
          ctx.fillRect(x + Math.round(tileSize * 0.66), y, 2, tileSize);
        } else if (cellType === 3) {
          // 钢板接缝与铆钉
          ctx.fillStyle = 'rgba(20, 26, 32, 0.45)';
          ctx.fillRect(x, y + tileSize - 2, tileSize, 2);
          ctx.fillRect(x + tileSize - 2, y, 2, tileSize);
          ctx.fillStyle = rimColor;
          ctx.fillRect(x + 5, y + 5, 2, 2);
          ctx.fillRect(x + tileSize - 8, y + 5, 2, 2);
        } else {
          // 顶盖混凝土伸缩缝
          if (wallHash(gx, gy, 41) > 0.62) {
            ctx.fillStyle = 'rgba(36, 30, 26, 0.32)';
            ctx.fillRect(x + Math.floor(tileSize * 0.5), y, 2, tileSize);
          }
        }
      } else {
        // 墙顶盖
        ctx.fillStyle = capColor;
        ctx.fillRect(x, y, tileSize, capH);
        // 顶部受光倒角
        ctx.fillStyle = rimColor;
        ctx.fillRect(x, y + 1, tileSize, 3);
        // 顶盖轻微斑驳
        for (let i = 0; i < 8; i++) {
          const sx = x + Math.floor(wallHash(gx + i, gy, 53) * (tileSize - 6));
          const sy = y + 4 + Math.floor(wallHash(gx, gy + i, 59) * (capH - 8));
          ctx.fillStyle = wallHash(sx, sy, 61) > 0.5 ? 'rgba(255,245,230,0.08)' : 'rgba(18,14,10,0.12)';
          ctx.fillRect(sx, sy, 5, 3);
        }

        // 南向立面底色
        ctx.fillStyle = faceBase;
        ctx.fillRect(x, y + capH, tileSize, faceH);

        if (cellType === 2) {
          // 做旧木板：每块木板独立深浅色 + 竖向木纹 + 铁钉
          const plankW = 16;
          for (let pxOff = 0; pxOff < tileSize; pxOff += plankW) {
            const shade = (wallHash(gx * 4 + pxOff, gy, 71) - 0.5) * 18;
            const r = Math.max(0, Math.min(255, Math.round(108 + shade)));
            const g = Math.max(0, Math.min(255, Math.round(69 + shade * 0.72)));
            const b = Math.max(0, Math.min(255, Math.round(37 + shade * 0.5)));
            ctx.fillStyle = `rgb(${r},${g},${b})`;
            ctx.fillRect(x + pxOff, y + capH, plankW - 1, faceH);
            ctx.fillStyle = 'rgba(255,220,175,0.07)';
            ctx.fillRect(x + pxOff + 2, y + capH + 2, 2, faceH - 4);
            ctx.fillStyle = seamColor;
            ctx.fillRect(x + pxOff + plankW - 1, y + capH, 2, faceH);
          }
          // 横向加固木梁与铁钉
          const beamY = y + capH + Math.round(faceH * 0.44);
          ctx.fillStyle = '#4e3018';
          ctx.fillRect(x, beamY, tileSize, 6);
          ctx.fillStyle = 'rgba(220,175,120,0.14)';
          ctx.fillRect(x, beamY, tileSize, 1);
          ctx.fillStyle = '#241a12';
          for (let nx = 7; nx < tileSize; nx += 16) {
            ctx.fillRect(x + nx, beamY + 2, 2, 2);
          }
        } else if (cellType === 3) {
          // 工业波纹钢板墙：竖向棱筋 + 锈蚀流痕 + 底部磨损警示条
          for (let rx = 4; rx < tileSize - 2; rx += 8) {
            ctx.fillStyle = 'rgba(255,255,255,0.06)';
            ctx.fillRect(x + rx, y + capH + 2, 2, faceH - 9);
            ctx.fillStyle = 'rgba(0,0,0,0.22)';
            ctx.fillRect(x + rx + 2, y + capH + 2, 2, faceH - 9);
          }
          // 钢板内框与铆钉
          ctx.strokeStyle = seamColor;
          ctx.lineWidth = 1;
          ctx.strokeRect(x + 4.5, y + capH + 3.5, tileSize - 9, faceH - 11);
          ctx.fillStyle = rimColor;
          ctx.fillRect(x + 7, y + capH + 6, 2, 2);
          ctx.fillRect(x + tileSize - 9, y + capH + 6, 2, 2);
          // 随机锈迹垂痕
          if (wallHash(gx, gy, 83) > 0.35) {
            const rustX = x + 10 + Math.floor(wallHash(gx, gy, 89) * (tileSize - 22));
            const rustH = 8 + Math.floor(wallHash(gx, gy, 97) * (faceH - 16));
            ctx.fillStyle = 'rgba(132, 68, 34, 0.34)';
            ctx.fillRect(rustX, y + capH + 4, 4, rustH);
          }
          // 底部磨损黄黑防撞带
          ctx.fillStyle = '#22262b';
          ctx.fillRect(x, y + tileSize - 7, tileSize, 7);
          ctx.fillStyle = 'rgba(218, 162, 42, 0.72)';
          for (let sx = 3; sx < tileSize - 4; sx += 12) {
            ctx.fillRect(x + sx, y + tileSize - 6, 6, 4);
          }
        } else {
          // 废土风化砖墙：错缝砌砖 + 每块砖独立色差 + 墙面水渍/裂纹
          const courses = 3;
          const ch = Math.floor(faceH / courses);
          for (let row = 0; row < courses; row++) {
            const by = y + capH + row * ch;
            const bh = row === courses - 1 ? y + tileSize - by : ch;
            const offset = row % 2 === 1 ? -10 : 0;
            for (let bxOff = offset; bxOff < tileSize; bxOff += 20) {
              const rx = Math.max(x, x + bxOff);
              const rw = Math.min(x + tileSize, x + bxOff + 20) - rx;
              if (rw <= 1) continue;
              const bv = (wallHash(gx * 7 + bxOff, gy * 5 + row, 101) - 0.5) * 20;
              const isWarmBrick = wallHash(gx + row, gy + bxOff, 107) > 0.58;
              const r = Math.max(0, Math.min(255, Math.round((isWarmBrick ? 104 : 84) + bv)));
              const g = Math.max(0, Math.min(255, Math.round((isWarmBrick ? 74 : 72) + bv * 0.85)));
              const b = Math.max(0, Math.min(255, Math.round((isWarmBrick ? 62 : 65) + bv * 0.75)));
              ctx.fillStyle = `rgb(${r},${g},${b})`;
              ctx.fillRect(rx, by, rw, bh);
              // 砖块上沿微高光
              ctx.fillStyle = 'rgba(255,240,220,0.08)';
              ctx.fillRect(rx, by, rw, 1);
              // 竖灰缝
              ctx.fillStyle = seamColor;
              if (x + bxOff > x) ctx.fillRect(rx, by, 2, bh);
            }
            // 横灰缝
            ctx.fillStyle = seamColor;
            ctx.fillRect(x, by, tileSize, 2);
          }
          // 轻微雨水流痕
          if (wallHash(gx, gy, 113) > 0.55) {
            const wx = x + 8 + Math.floor(wallHash(gx, gy, 127) * (tileSize - 16));
            ctx.fillStyle = 'rgba(20, 16, 12, 0.24)';
            ctx.fillRect(wx, y + capH + 2, 3, Math.floor(faceH * 0.65));
          }
        }

        // 顶盖下沿锐利暗脊（强烈区分顶面与立面）
        ctx.fillStyle = ridgeColor;
        ctx.fillRect(x, y + capH - 1, tileSize, 2);
        ctx.fillStyle = 'rgba(0,0,0,0.28)';
        ctx.fillRect(x, y + capH + 1, tileSize, 3);

        // 墙根积土暗渐变（自然衔接地板！）
        const grimeGrad = ctx.createLinearGradient(0, y + tileSize - 12, 0, y + tileSize);
        grimeGrad.addColorStop(0, 'rgba(26, 20, 14, 0)');
        grimeGrad.addColorStop(1, 'rgba(22, 17, 12, 0.42)');
        ctx.fillStyle = grimeGrad;
        ctx.fillRect(x, y + tileSize - 12, tileSize, 12);
      }
    }
  }

  // Pass 2: 外轮廓描边（保持墙体拼接处无缝）
  ctx.fillStyle = '#17130f';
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
