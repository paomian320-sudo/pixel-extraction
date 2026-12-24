export type NavCellState = 0 | 1 | 2; // 0 = open, 1 = blocked, 2 = door_clear
export type DoorSide = 'left' | 'right' | 'top' | 'bottom';

export interface MapRect {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export interface Point2D {
  x: number;
  y: number;
}

/**
 * Low-resolution walkability grid used during map generation to:
 * 1. Protect doorway clearance zones from accidental obstacle placement.
 * 2. Run BFS flood-fill connectivity checks from player spawn to all targets.
 */
export class NavGrid {
  public readonly cols: number;
  public readonly rows: number;
  public readonly cellSize: number;
  private readonly cells: Uint8Array;

  constructor(worldW: number, worldH: number, cellSize = 32) {
    this.cellSize = cellSize;
    this.cols = Math.ceil(worldW / cellSize);
    this.rows = Math.ceil(worldH / cellSize);
    this.cells = new Uint8Array(this.cols * this.rows);
  }

  private idx(gx: number, gy: number): number {
    return gy * this.cols + gx;
  }

  private inBounds(gx: number, gy: number): boolean {
    return gx >= 0 && gy >= 0 && gx < this.cols && gy < this.rows;
  }

  public worldToGrid(x: number, y: number): { gx: number; gy: number } {
    return {
      gx: Math.max(0, Math.min(this.cols - 1, Math.floor(x / this.cellSize))),
      gy: Math.max(0, Math.min(this.rows - 1, Math.floor(y / this.cellSize))),
    };
  }

  public gridToWorld(gx: number, gy: number): Point2D {
    return {
      x: (gx + 0.5) * this.cellSize,
      y: (gy + 0.5) * this.cellSize,
    };
  }

  public getCell(gx: number, gy: number): NavCellState {
    if (!this.inBounds(gx, gy)) return 1;
    return this.cells[this.idx(gx, gy)] as NavCellState;
  }

  /** Mark solid wall/obstacle footprint (does not overwrite protected door_clear cells). */
  public markBlockedRect(x1: number, y1: number, x2: number, y2: number): void {
    const start = this.worldToGrid(x1, y1);
    const end = this.worldToGrid(x2, y2);
    for (let gy = start.gy; gy <= end.gy; gy++) {
      for (let gx = start.gx; gx <= end.gx; gx++) {
        const i = this.idx(gx, gy);
        if (this.cells[i] !== 2) {
          this.cells[i] = 1;
        }
      }
    }
  }

  /** Mark a doorway corridor (both inside and outside) as protected open space. */
  public markDoorClearance(
    doorX: number,
    doorY: number,
    side: DoorSide,
    widthPx = 96,
    depthPx = 96
  ): void {
    const halfW = widthPx / 2;
    let x1 = doorX - halfW;
    let y1 = doorY - depthPx;
    let x2 = doorX + halfW;
    let y2 = doorY + depthPx;
    if (side === 'left' || side === 'right') {
      x1 = doorX - depthPx;
      x2 = doorX + depthPx;
      y1 = doorY - halfW;
      y2 = doorY + halfW;
    }
    const start = this.worldToGrid(x1, y1);
    const end = this.worldToGrid(x2, y2);
    for (let gy = start.gy; gy <= end.gy; gy++) {
      for (let gx = start.gx; gx <= end.gx; gx++) {
        this.cells[this.idx(gx, gy)] = 2;
      }
    }
  }

  /** Check that placing an obstacle centered at (cx, cy) will not overlap any door clearance zone. */
  public isDoorClear(cx: number, cy: number, w: number, h: number, pad = 12): boolean {
    const start = this.worldToGrid(cx - w / 2 - pad, cy - h / 2 - pad);
    const end = this.worldToGrid(cx + w / 2 + pad, cy + h / 2 + pad);
    for (let gy = start.gy; gy <= end.gy; gy++) {
      for (let gx = start.gx; gx <= end.gx; gx++) {
        if (this.cells[this.idx(gx, gy)] === 2) return false;
      }
    }
    return true;
  }

  /** Run BFS flood fill from (startX, startY) across all non-blocked cells. */
  public bfsReachableFrom(startX: number, startY: number): Uint8Array {
    const visited = new Uint8Array(this.cols * this.rows);
    const start = this.worldToGrid(startX, startY);
    const startIdx = this.idx(start.gx, start.gy);
    const queue = new Int32Array(this.cols * this.rows);
    let head = 0;
    let tail = 0;

    visited[startIdx] = 1;
    queue[tail++] = startIdx;

    const dirs = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ];

    while (head < tail) {
      const cur = queue[head++];
      const gx = cur % this.cols;
      const gy = (cur - gx) / this.cols;
      for (let d = 0; d < 4; d++) {
        const nx = gx + dirs[d][0];
        const ny = gy + dirs[d][1];
        if (!this.inBounds(nx, ny)) continue;
        const ni = this.idx(nx, ny);
        if (visited[ni] || this.cells[ni] === 1) continue;
        visited[ni] = 1;
        queue[tail++] = ni;
      }
    }
    return visited;
  }

  /** Return indices of target positions that cannot be reached from (startX, startY). */
  public findUnreachableTargets(
    startX: number,
    startY: number,
    targets: Point2D[],
    visited?: Uint8Array
  ): number[] {
    const map = visited ?? this.bfsReachableFrom(startX, startY);
    const unreachable: number[] = [];
    for (let i = 0; i < targets.length; i++) {
      const g = this.worldToGrid(targets[i].x, targets[i].y);
      if (!map[this.idx(g.gx, g.gy)]) {
        // Also allow directly adjacent reachable cell (e.g. crate center on wall edge)
        let adjOk = false;
        for (let dy = -1; dy <= 1 && !adjOk; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            const nx = g.gx + dx;
            const ny = g.gy + dy;
            if (this.inBounds(nx, ny) && map[this.idx(nx, ny)]) {
              adjOk = true;
              break;
            }
          }
        }
        if (!adjOk) unreachable.push(i);
      }
    }
    return unreachable;
  }

  /** Find the nearest reachable open cell around (tx, ty) to safely relocate a stuck target. */
  public findNearestReachable(
    tx: number,
    ty: number,
    visited: Uint8Array,
    maxRadiusCells = 16
  ): Point2D | null {
    const center = this.worldToGrid(tx, ty);
    for (let r = 1; r <= maxRadiusCells; r++) {
      for (let dy = -r; dy <= r; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.abs(dx) !== r && Math.abs(dy) !== r) continue;
          const nx = center.gx + dx;
          const ny = center.gy + dy;
          if (!this.inBounds(nx, ny)) continue;
          const ni = this.idx(nx, ny);
          if (visited[ni] && this.cells[ni] !== 1) {
            return this.gridToWorld(nx, ny);
          }
        }
      }
    }
    return null;
  }
}

/**
 * Bridson's Poisson Disk Sampling algorithm.
 * Guarantees a natural, evenly-spaced distribution with minimum distance `minDist`.
 */
export function poissonDiskSample(
  minX: number,
  minY: number,
  maxX: number,
  maxY: number,
  minDist: number,
  maxCount: number,
  isAllowed?: (x: number, y: number) => boolean,
  maxAttemptsPerPoint = 24
): Point2D[] {
  const width = maxX - minX;
  const height = maxY - minY;
  if (width <= 0 || height <= 0 || minDist <= 0 || maxCount <= 0) return [];

  const cellSize = minDist / Math.SQRT2;
  const gridW = Math.ceil(width / cellSize);
  const gridH = Math.ceil(height / cellSize);
  const grid = new Int32Array(gridW * gridH).fill(-1);

  const points: Point2D[] = [];
  const active: number[] = [];

  const isValid = (x: number, y: number): boolean => {
    if (x < minX || y < minY || x > maxX || y > maxY) return false;
    const gx = Math.floor((x - minX) / cellSize);
    const gy = Math.floor((y - minY) / cellSize);
    const minSq = minDist * minDist;
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        const nx = gx + dx;
        const ny = gy + dy;
        if (nx < 0 || ny < 0 || nx >= gridW || ny >= gridH) continue;
        const pIdx = grid[ny * gridW + nx];
        if (pIdx === -1) continue;
        const p = points[pIdx];
        const distSq = (x - p.x) * (x - p.x) + (y - p.y) * (y - p.y);
        if (distSq < minSq) return false;
      }
    }
    return isAllowed ? isAllowed(x, y) : true;
  };

  const addPoint = (x: number, y: number): void => {
    const idx = points.length;
    points.push({ x, y });
    active.push(idx);
    const gx = Math.floor((x - minX) / cellSize);
    const gy = Math.floor((y - minY) / cellSize);
    grid[gy * gridW + gx] = idx;
  };

  // Seed initial point
  for (let tries = 0; tries < 40; tries++) {
    const sx = minX + Math.random() * width;
    const sy = minY + Math.random() * height;
    if (isValid(sx, sy)) {
      addPoint(sx, sy);
      break;
    }
  }

  while (active.length > 0 && points.length < maxCount) {
    const activePick = Math.floor(Math.random() * active.length);
    const origin = points[active[activePick]];
    let placed = false;

    for (let a = 0; a < maxAttemptsPerPoint; a++) {
      const angle = Math.random() * Math.PI * 2;
      const radius = minDist + Math.random() * minDist;
      const cx = origin.x + Math.cos(angle) * radius;
      const cy = origin.y + Math.sin(angle) * radius;
      if (isValid(cx, cy)) {
        addPoint(cx, cy);
        placed = true;
        break;
      }
    }

    if (!placed) {
      active.splice(activePick, 1);
    }
  }

  return points;
}

/**
 * Binary Space Partitioning (BSP) helper to subdivide a rectangle into
 * non-overlapping child regions separated by a corridor gap.
 */
export function subdivideWithBsp(
  rect: MapRect,
  minSize: number,
  maxDepth: number,
  gap = 128,
  depth = 0
): MapRect[] {
  const w = rect.x2 - rect.x1;
  const h = rect.y2 - rect.y1;
  const canSplitH = h >= minSize * 2 + gap;
  const canSplitV = w >= minSize * 2 + gap;

  if (depth >= maxDepth || (!canSplitH && !canSplitV)) {
    return [rect];
  }

  const splitVertical =
    canSplitV && canSplitH ? (w > h * 1.15 ? true : h > w * 1.15 ? false : Math.random() < 0.5) : canSplitV;

  if (splitVertical) {
    const minCut = rect.x1 + minSize;
    const maxCut = rect.x2 - minSize - gap;
    const cut = minCut + Math.random() * (maxCut - minCut);
    return [
      ...subdivideWithBsp({ x1: rect.x1, y1: rect.y1, x2: cut, y2: rect.y2 }, minSize, maxDepth, gap, depth + 1),
      ...subdivideWithBsp({ x1: cut + gap, y1: rect.y1, x2: rect.x2, y2: rect.y2 }, minSize, maxDepth, gap, depth + 1),
    ];
  }

  const minCut = rect.y1 + minSize;
  const maxCut = rect.y2 - minSize - gap;
  const cut = minCut + Math.random() * (maxCut - minCut);
  return [
    ...subdivideWithBsp({ x1: rect.x1, y1: rect.y1, x2: rect.x2, y2: cut }, minSize, maxDepth, gap, depth + 1),
    ...subdivideWithBsp({ x1: rect.x1, y1: cut + gap, x2: rect.x2, y2: rect.y2 }, minSize, maxDepth, gap, depth + 1),
  ];
}
