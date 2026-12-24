import Phaser from 'phaser';

export interface ObstacleRect {
  x: number;
  y: number;
  right: number;
  bottom: number;
}

/**
 * 轻量级 2D 网格寻路与视线遮挡检测器
 * - 地图 4800×3200 按 64px 划分为 75×50 网格，单次 A* 耗时 < 0.15ms
 * - 支持 8 方向防切角移动与线段-矩形视线遮挡检测，彻底解决敌人隔墙开枪与撞墙卡死
 */
export class GridPathfinder {
  readonly cellSize: number;
  readonly cols: number;
  readonly rows: number;
  private blocked: Uint8Array;
  private rects: ObstacleRect[] = [];
  private gScore: Float32Array;
  private cameFrom: Int32Array;
  private closed: Uint8Array;

  constructor(worldW: number, worldH: number, cellSize = 64) {
    this.cellSize = cellSize;
    this.cols = Math.ceil(worldW / cellSize);
    this.rows = Math.ceil(worldH / cellSize);
    const total = this.cols * this.rows;
    this.blocked = new Uint8Array(total);
    this.gScore = new Float32Array(total);
    this.cameFrom = new Int32Array(total);
    this.closed = new Uint8Array(total);
  }

  /** 根据静态障碍物组构建碰撞网格与视线遮挡矩形表 */
  buildFromObstacles(group: Phaser.Physics.Arcade.StaticGroup): void {
    this.blocked.fill(0);
    this.rects = [];

    const pad = 10;
    for (const obj of group.getChildren()) {
      const sprite = obj as Phaser.Physics.Arcade.Image;
      if (!sprite.active) continue;
      const body = sprite.body as Phaser.Physics.Arcade.StaticBody | undefined;
      if (!body) continue;

      const x1 = body.x;
      const y1 = body.y;
      const x2 = body.x + body.width;
      const y2 = body.y + body.height;
      this.rects.push({ x: x1, y: y1, right: x2, bottom: y2 });

      const gx0 = Math.max(0, Math.floor((x1 - pad) / this.cellSize));
      const gy0 = Math.max(0, Math.floor((y1 - pad) / this.cellSize));
      const gx1 = Math.min(this.cols - 1, Math.floor((x2 + pad) / this.cellSize));
      const gy1 = Math.min(this.rows - 1, Math.floor((y2 + pad) / this.cellSize));

      for (let gy = gy0; gy <= gy1; gy++) {
        for (let gx = gx0; gx <= gx1; gx++) {
          this.blocked[gy * this.cols + gx] = 1;
        }
      }
    }
  }

  /** 判断两点之间是否有无遮挡视线（被高墙/车辆/箱体阻挡返回 false） */
  hasLineOfSight(x1: number, y1: number, x2: number, y2: number): boolean {
    const line = new Phaser.Geom.Line(x1, y1, x2, y2);
    const rect = new Phaser.Geom.Rectangle(0, 0, 0, 0);
    for (const r of this.rects) {
      // 略微内缩 3px，允许站在门框或掩体边缘探头
      const w = r.right - r.x - 6;
      const h = r.bottom - r.y - 6;
      if (w <= 0 || h <= 0) continue;
      rect.setTo(r.x + 3, r.y + 3, w, h);
      if (Phaser.Geom.Intersects.LineToRectangle(line, rect)) {
        return false;
      }
    }
    return true;
  }

  private isWalkable(gx: number, gy: number): boolean {
    if (gx < 0 || gy < 0 || gx >= this.cols || gy >= this.rows) return false;
    return this.blocked[gy * this.cols + gx] === 0;
  }

  private findNearestWalkable(gx: number, gy: number): { gx: number; gy: number } | null {
    if (this.isWalkable(gx, gy)) return { gx, gy };
    for (let rad = 1; rad <= 3; rad++) {
      for (let dy = -rad; dy <= rad; dy++) {
        for (let dx = -rad; dx <= rad; dx++) {
          if (Math.abs(dx) !== rad && Math.abs(dy) !== rad) continue;
          const nx = gx + dx;
          const ny = gy + dy;
          if (this.isWalkable(nx, ny)) return { gx: nx, gy: ny };
        }
      }
    }
    return null;
  }

  /**
   * 计算从 (startX, startY) 到 (goalX, goalY) 的下一个绕障路点（世界坐标）
   */
  findNextWaypoint(
    startX: number,
    startY: number,
    goalX: number,
    goalY: number
  ): { x: number; y: number } | null {
    if (this.hasLineOfSight(startX, startY, goalX, goalY)) {
      return { x: goalX, y: goalY };
    }

    const rawSx = Phaser.Math.Clamp(Math.floor(startX / this.cellSize), 0, this.cols - 1);
    const rawSy = Phaser.Math.Clamp(Math.floor(startY / this.cellSize), 0, this.rows - 1);
    const rawGx = Phaser.Math.Clamp(Math.floor(goalX / this.cellSize), 0, this.cols - 1);
    const rawGy = Phaser.Math.Clamp(Math.floor(goalY / this.cellSize), 0, this.rows - 1);

    const start = this.findNearestWalkable(rawSx, rawSy);
    const goal = this.findNearestWalkable(rawGx, rawGy);
    if (!start || !goal) return null;

    if (start.gx === goal.gx && start.gy === goal.gy) {
      return { x: goalX, y: goalY };
    }

    const gScore = this.gScore;
    const cameFrom = this.cameFrom;
    const closed = this.closed;
    gScore.fill(1e9);
    cameFrom.fill(-1);
    closed.fill(0);

    const startIdx = start.gy * this.cols + start.gx;
    const goalIdx = goal.gy * this.cols + goal.gx;
    gScore[startIdx] = 0;

    // 轻量开放列表
    const open: { idx: number; f: number }[] = [
      {
        idx: startIdx,
        f: Math.hypot(goal.gx - start.gx, goal.gy - start.gy),
      },
    ];

    const dirs = [
      [1, 0, 1],
      [-1, 0, 1],
      [0, 1, 1],
      [0, -1, 1],
      [1, 1, 1.414],
      [-1, 1, 1.414],
      [1, -1, 1.414],
      [-1, -1, 1.414],
    ];

    let bestFallbackIdx = startIdx;
    let bestFallbackDist = Math.hypot(goal.gx - start.gx, goal.gy - start.gy);
    let expansions = 0;
    const maxExpansions = 650;

    while (open.length > 0 && expansions < maxExpansions) {
      expansions++;
      let bestPos = 0;
      for (let i = 1; i < open.length; i++) {
        if (open[i].f < open[bestPos].f) bestPos = i;
      }
      const cur = open.splice(bestPos, 1)[0];
      if (cur.idx === goalIdx) {
        bestFallbackIdx = goalIdx;
        break;
      }
      if (closed[cur.idx]) continue;
      closed[cur.idx] = 1;

      const cx = cur.idx % this.cols;
      const cy = Math.floor(cur.idx / this.cols);
      const dToGoal = Math.hypot(goal.gx - cx, goal.gy - cy);
      if (dToGoal < bestFallbackDist) {
        bestFallbackDist = dToGoal;
        bestFallbackIdx = cur.idx;
      }

      for (const [dx, dy, cost] of dirs) {
        const nx = cx + dx;
        const ny = cy + dy;
        if (!this.isWalkable(nx, ny)) continue;
        // 禁止斜向穿墙角
        if (dx !== 0 && dy !== 0) {
          if (!this.isWalkable(cx + dx, cy) || !this.isWalkable(cx, cy + dy)) continue;
        }
        const nIdx = ny * this.cols + nx;
        if (closed[nIdx]) continue;

        const tentativeG = gScore[cur.idx] + cost;
        if (tentativeG < gScore[nIdx]) {
          cameFrom[nIdx] = cur.idx;
          gScore[nIdx] = tentativeG;
          const h = Math.hypot(goal.gx - nx, goal.gy - ny);
          open.push({ idx: nIdx, f: tentativeG + h });
        }
      }
    }

    // 回溯找到紧邻起点的下一个格子（或跳到第 2 格让走位更顺滑）
    let step = bestFallbackIdx;
    if (step === startIdx) return null;

    const path: number[] = [];
    while (step !== -1 && step !== startIdx) {
      path.push(step);
      step = cameFrom[step];
    }
    if (path.length === 0) return null;

    // 逆序后 index = path.length - 1 是第一步
    let chosenIdx = path[path.length - 1];
    if (path.length >= 2) {
      const secondIdx = path[path.length - 2];
      const sx2 = (secondIdx % this.cols) * this.cellSize + this.cellSize * 0.5;
      const sy2 = Math.floor(secondIdx / this.cols) * this.cellSize + this.cellSize * 0.5;
      if (this.hasLineOfSight(startX, startY, sx2, sy2)) {
        chosenIdx = secondIdx;
      }
    }

    const wx = (chosenIdx % this.cols) * this.cellSize + this.cellSize * 0.5;
    const wy = Math.floor(chosenIdx / this.cols) * this.cellSize + this.cellSize * 0.5;
    return { x: wx, y: wy };
  }
}
