<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue';
import {
  createEmptyMapDocument,
  MAP_CONTAINER_PALETTE,
  MAP_DOOR_PALETTE,
  MAP_PROP_PALETTE,
  MAP_SPAWN_PALETTE,
  MAP_TILE_PALETTE,
  MAP_WALL_MATERIAL_PALETTE,
  type DoorWidth,
  type EditorToolLayer,
  type MapDocMode,
  type MapDocument,
  type SpawnKind,
  type WallMaterial,
} from '@/data/mapCatalog';
import type { ContainerKind } from '@/data/types';
import {
  bresenhamLine,
  detectDoorSide,
  drawSeamlessWallGrid,
  floodFillGround,
  getBrushCells,
  getOrthoWallLine,
  getRectCells,
  rasterizeLegacyWallsToGrid,
  type GridPoint,
} from '@/game/map/autoTile';
import { NavGrid } from '@/game/map/mapGenerator';
import {
  deleteSavedMap,
  exportToTiledJson,
  importMapJson,
  loadSavedMaps,
  saveMapToStorage,
} from '@/game/map/tiledAdapter';

type GroundSubMode = 'brush' | 'rect' | 'fill';
type WallSubMode = 'line' | 'box' | 'room';

const emit = defineEmits<{
  (e: 'close'): void;
  (e: 'playtest', doc: MapDocument): void;
}>();

const MAX_HISTORY = 40;

function ensureWallGrid(d: MapDocument): number[] {
  const expected = d.cols * d.rows;
  if (!d.wallGrid || d.wallGrid.length !== expected) {
    d.wallGrid = rasterizeLegacyWallsToGrid(d.walls ?? [], d.cols, d.rows, d.tileSize || 64);
  }
  return d.wallGrid;
}

const initialDoc = createEmptyMapDocument('prefab', '新据点蓝图');
ensureWallGrid(initialDoc);

const doc = ref<MapDocument>(initialDoc);
const savedList = ref<MapDocument[]>(loadSavedMaps());
const showLoadModal = ref(false);
const fileInput = ref<HTMLInputElement | null>(null);
const toastMsg = ref('');
let toastTimer: number | null = null;

// Undo / Redo stacks
const undoStack = ref<string[]>([]);
const redoStack = ref<string[]>([]);

function pushHistory(): void {
  undoStack.value.push(JSON.stringify(doc.value));
  if (undoStack.value.length > MAX_HISTORY) undoStack.value.shift();
  redoStack.value = [];
}

function undo(): void {
  if (undoStack.value.length === 0) return;
  redoStack.value.push(JSON.stringify(doc.value));
  doc.value = JSON.parse(undoStack.value.pop()!);
  ensureWallGrid(doc.value);
  editCols.value = doc.value.cols;
  editRows.value = doc.value.rows;
  bfsReport.value.ran = false;
  draw();
  notify('已撤销');
}

function redo(): void {
  if (redoStack.value.length === 0) return;
  undoStack.value.push(JSON.stringify(doc.value));
  doc.value = JSON.parse(redoStack.value.pop()!);
  ensureWallGrid(doc.value);
  editCols.value = doc.value.cols;
  editRows.value = doc.value.rows;
  bfsReport.value.ran = false;
  draw();
  notify('已重做');
}

// Tool state
const activeTool = ref<EditorToolLayer>('walls');
const groundSubMode = ref<GroundSubMode>('brush');
const brushSize = ref<1 | 3 | 5>(1);
const wallSubMode = ref<WallSubMode>('room');
const roomAutoDoor = ref(true);

const selectedTile = ref('tile_warehouse_floor');
const selectedWallType = ref<WallMaterial>(1);
const selectedDoorKind = ref<'wood' | 'iron'>('wood');
const selectedDoorWidth = ref<DoorWidth>(2);
const selectedPropKey = ref(MAP_PROP_PALETTE[0].key);
const selectedContainer = ref<ContainerKind>('military_crate');
const selectedSpawn = ref<SpawnKind>('scavenger');

// Overlays
const showGrid = ref(true);
const showHitboxes = ref(true);
const showDoorClear = ref(true);
const showBfsOverlay = ref(false);
const snapGrid = ref(true);

// Canvas & viewport state
const canvasRef = ref<HTMLCanvasElement | null>(null);
const canvasWrapRef = ref<HTMLDivElement | null>(null);
const zoom = ref(0.75);
const panX = ref(36);
const panY = ref(36);
const isPanning = ref(false);
const isDrawing = ref(false);
const isRightErasing = ref(false);
const spaceHeld = ref(false);
const shiftHeld = ref(false);
let panStartX = 0;
let panStartY = 0;
let panOriginX = 0;
let panOriginY = 0;

let lastBrushCell: GridPoint | null = null;
let dragStartCell: GridPoint | null = null;
let dragCurrentCell: GridPoint | null = null;
const hoverWorld = ref<{ x: number; y: number } | null>(null);
const hoverCell = ref<GridPoint | null>(null);
const pointerScreen = ref<{ x: number; y: number }>({ x: 0, y: 0 });

// Resize inputs
const editCols = ref(doc.value.cols);
const editRows = ref(doc.value.rows);

// BFS report
const bfsReport = ref<{
  ran: boolean;
  unreachableContainers: number;
  unreachableExtracts: number;
  visited: Uint8Array | null;
  grid: NavGrid | null;
}>({
  ran: false,
  unreachableContainers: 0,
  unreachableExtracts: 0,
  visited: null,
  grid: null,
});

// Image cache for canvas rendering
const imgCache = new Map<string, HTMLImageElement>();
function getImage(src: string): HTMLImageElement | null {
  const existing = imgCache.get(src);
  if (existing) return existing.complete && existing.naturalWidth > 0 ? existing : null;
  const img = new Image();
  img.src = src;
  img.onload = () => draw();
  imgCache.set(src, img);
  return null;
}

const tileSrcMap = new Map(MAP_TILE_PALETTE.map((t) => [t.key, t.src]));
const propDefMap = new Map(MAP_PROP_PALETTE.map((p) => [p.key, p]));
const containerSrcMap = new Map(MAP_CONTAINER_PALETTE.map((c) => [c.kind, c.src]));
const spawnColorMap = new Map(MAP_SPAWN_PALETTE.map((s) => [s.kind, s.color]));
const spawnLabelMap = new Map(MAP_SPAWN_PALETTE.map((s) => [s.kind, s.label]));

const worldW = computed(() => doc.value.cols * doc.value.tileSize);
const worldH = computed(() => doc.value.rows * doc.value.tileSize);
const wallCount = computed(() => ensureWallGrid(doc.value).reduce((s, v) => s + (v > 0 ? 1 : 0), 0));

const dragSizeBadge = computed(() => {
  if (!isDrawing.value || !dragStartCell || !dragCurrentCell) return '';
  const w = Math.abs(dragCurrentCell.gx - dragStartCell.gx) + 1;
  const h = Math.abs(dragCurrentCell.gy - dragStartCell.gy) + 1;
  if (activeTool.value === 'ground' && groundSubMode.value === 'rect') {
    return `${w} × ${h} 格`;
  }
  if (activeTool.value === 'walls') {
    if (wallSubMode.value === 'line' && !shiftHeld.value) {
      return `${Math.max(w, h)} 格墙`;
    }
    return `${w} × ${h} 格`;
  }
  return '';
});

function notify(msg: string): void {
  toastMsg.value = msg;
  if (toastTimer) window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => (toastMsg.value = ''), 2400);
}

function uid(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

function switchMode(mode: MapDocMode): void {
  doc.value = createEmptyMapDocument(mode);
  ensureWallGrid(doc.value);
  undoStack.value = [];
  redoStack.value = [];
  editCols.value = doc.value.cols;
  editRows.value = doc.value.rows;
  zoom.value = mode === 'prefab' ? 0.78 : 0.45;
  panX.value = 32;
  panY.value = 32;
  bfsReport.value = { ran: false, unreachableContainers: 0, unreachableExtracts: 0, visited: null, grid: null };
  showBfsOverlay.value = false;
  draw();
}

function applyResize(): void {
  pushHistory();
  const newCols = Math.max(8, Math.min(120, Math.round(editCols.value)));
  const newRows = Math.max(8, Math.min(90, Math.round(editRows.value)));
  const fill = doc.value.mode === 'prefab' ? 'tile_concrete_cracked' : 'tile_wasteland_dirt';
  const oldWalls = ensureWallGrid(doc.value);
  const nextGround = new Array<string>(newCols * newRows).fill(fill);
  const nextWalls = new Array<number>(newCols * newRows).fill(0);
  for (let y = 0; y < Math.min(doc.value.rows, newRows); y++) {
    for (let x = 0; x < Math.min(doc.value.cols, newCols); x++) {
      nextGround[y * newCols + x] = doc.value.ground[y * doc.value.cols + x] || fill;
      nextWalls[y * newCols + x] = oldWalls[y * doc.value.cols + x] || 0;
    }
  }
  doc.value.cols = newCols;
  doc.value.rows = newRows;
  doc.value.ground = nextGround;
  doc.value.wallGrid = nextWalls;
  editCols.value = newCols;
  editRows.value = newRows;
  draw();
  notify(`画布已调整为 ${newCols}×${newRows}`);
}

function buildNavGrid(): NavGrid {
  const nav = new NavGrid(worldW.value, worldH.value, 32);
  const wg = ensureWallGrid(doc.value);
  const ts = doc.value.tileSize;
  for (let gy = 0; gy < doc.value.rows; gy++) {
    for (let gx = 0; gx < doc.value.cols; gx++) {
      if (wg[gy * doc.value.cols + gx] > 0) {
        nav.markBlockedRect(gx * ts, gy * ts, (gx + 1) * ts, (gy + 1) * ts);
      }
    }
  }
  for (const p of doc.value.props) {
    if (!p.isGround && !p.isLowCover && p.hitboxW > 0 && p.hitboxH > 0) {
      nav.markBlockedRect(p.x - p.hitboxW / 2, p.y - p.hitboxH / 2, p.x + p.hitboxW / 2, p.y + p.hitboxH / 2);
    }
  }
  for (const d of doc.value.doors) {
    nav.markDoorClearance(d.x, d.y, d.side, 96, 96);
  }
  return nav;
}

function runBfsCheck(): void {
  const nav = buildNavGrid();
  const playerSp = doc.value.spawns.find((s) => s.kind === 'player_spawn');
  const startX = playerSp ? playerSp.x : 64;
  const startY = playerSp ? playerSp.y : 64;
  const visited = nav.bfsReachableFrom(startX, startY);
  const badContainers = nav.findUnreachableTargets(startX, startY, doc.value.containers, visited);
  const badExtracts = nav.findUnreachableTargets(startX, startY, doc.value.extracts, visited);
  bfsReport.value = {
    ran: true,
    unreachableContainers: badContainers.length,
    unreachableExtracts: badExtracts.length,
    visited,
    grid: nav,
  };
  showBfsOverlay.value = true;
  draw();
  if (badContainers.length === 0 && badExtracts.length === 0) {
    notify('BFS 校验通过：所有物资箱与撤离点均可到达！');
  } else {
    notify(`发现 ${badContainers.length} 个不可达物资箱、${badExtracts.length} 个不可达撤离点`);
  }
}

function screenToWorld(clientX: number, clientY: number): { x: number; y: number } {
  const canvas = canvasRef.value;
  if (!canvas) return { x: 0, y: 0 };
  const rect = canvas.getBoundingClientRect();
  return {
    x: (clientX - rect.left - panX.value) / zoom.value,
    y: (clientY - rect.top - panY.value) / zoom.value,
  };
}

function worldToCell(wx: number, wy: number): GridPoint {
  const ts = doc.value.tileSize;
  return {
    gx: Math.max(0, Math.min(doc.value.cols - 1, Math.floor(wx / ts))),
    gy: Math.max(0, Math.min(doc.value.rows - 1, Math.floor(wy / ts))),
  };
}

function snapCoord(wx: number, wy: number): { x: number; y: number } {
  if (!snapGrid.value) return { x: Math.round(wx), y: Math.round(wy) };
  const half = doc.value.tileSize / 2;
  return {
    x: Math.floor(wx / half) * half + half / 2,
    y: Math.floor(wy / half) * half + half / 2,
  };
}

function paintBrushStroke(from: GridPoint, to: GridPoint): void {
  const line = bresenhamLine(from.gx, from.gy, to.gx, to.gy);
  for (const pt of line) {
    const cells = getBrushCells(pt.gx, pt.gy, brushSize.value, doc.value.cols, doc.value.rows);
    for (const c of cells) {
      doc.value.ground[c.gy * doc.value.cols + c.gx] = selectedTile.value;
    }
  }
}

function eraseAt(wx: number, wy: number): void {
  const hitR = 30;
  const rmClosest = <T extends { x: number; y: number }>(arr: T[]): boolean => {
    const idx = arr.findIndex((o) => Math.hypot(o.x - wx, o.y - wy) < hitR);
    if (idx >= 0) {
      arr.splice(idx, 1);
      return true;
    }
    return false;
  };
  if (
    rmClosest(doc.value.spawns) ||
    rmClosest(doc.value.containers) ||
    rmClosest(doc.value.doors) ||
    rmClosest(doc.value.props) ||
    rmClosest(doc.value.extracts)
  ) {
    bfsReport.value.ran = false;
    draw();
    return;
  }

  const c = worldToCell(wx, wy);
  const wg = ensureWallGrid(doc.value);
  const idx = c.gy * doc.value.cols + c.gx;
  if (wg[idx] > 0) {
    wg[idx] = 0;
  } else {
    doc.value.ground[idx] =
      doc.value.mode === 'prefab' ? 'tile_concrete_cracked' : 'tile_wasteland_dirt';
  }
  bfsReport.value.ran = false;
  draw();
}

function placeDoorAtCell(gx: number, gy: number): void {
  const wg = ensureWallGrid(doc.value);
  const cols = doc.value.cols;
  const rows = doc.value.rows;
  const ts = doc.value.tileSize;
  const side = detectDoorSide(wg, cols, rows, gx, gy);
  const width = selectedDoorWidth.value;

  // Carve 1-tile or 2-tile doorway out of wallGrid
  wg[gy * cols + gx] = 0;
  let doorX = (gx + 0.5) * ts;
  let doorY = (gy + 0.5) * ts;
  if (width === 2) {
    if (side === 'left' || side === 'right') {
      if (gy + 1 < rows) {
        wg[(gy + 1) * cols + gx] = 0;
        doorY = (gy + 1) * ts;
      }
    } else {
      if (gx + 1 < cols) {
        wg[gy * cols + (gx + 1)] = 0;
        doorX = (gx + 1) * ts;
      }
    }
  }

  // Replace any existing overlapping door at this spot instead of stacking duplicates
  doc.value.doors = doc.value.doors.filter(
    (existing) => Math.hypot(existing.x - doorX, existing.y - doorY) > 28
  );
  doc.value.doors.push({
    id: uid('d'),
    x: doorX,
    y: doorY,
    side,
    doorKind: selectedDoorKind.value,
    doorWidth: width,
  });
  notify(`已在墙体开洞并放置 ${width} 格${selectedDoorKind.value === 'iron' ? '铁门' : '木门'}`);
}

function placeSingleAt(wx: number, wy: number): void {
  const ts = doc.value.tileSize;
  if (wx < 0 || wy < 0 || wx >= worldW.value || wy >= worldH.value) return;

  if (activeTool.value === 'doors') {
    pushHistory();
    const cell = worldToCell(wx, wy);
    placeDoorAtCell(cell.gx, cell.gy);
  } else if (activeTool.value === 'props') {
    const p = snapCoord(wx, wy);
    const def = propDefMap.get(selectedPropKey.value);
    if (!def) return;
    if (!def.isGround && !def.isLowCover && def.hitboxW > 0 && def.hitboxH > 0) {
      const nav = buildNavGrid();
      if (!nav.isDoorClear(p.x, p.y, def.hitboxW, def.hitboxH, 8)) {
        notify('该位置位于门前禁放区内，无法放置障碍物');
        return;
      }
    }
    pushHistory();
    doc.value.props.push({
      id: uid('p'),
      key: def.key,
      x: p.x,
      y: p.y,
      hitboxW: def.hitboxW,
      hitboxH: def.hitboxH,
      isLowCover: def.isLowCover,
      isGround: def.isGround,
    });
  } else if (activeTool.value === 'containers') {
    pushHistory();
    const p = snapCoord(wx, wy);
    const def = MAP_CONTAINER_PALETTE.find((c) => c.kind === selectedContainer.value);
    doc.value.containers.push({
      id: uid('c'),
      kind: selectedContainer.value,
      name: def?.label ?? '物资箱',
      x: p.x,
      y: p.y,
    });
  } else if (activeTool.value === 'spawns') {
    pushHistory();
    const p = snapCoord(wx, wy);
    if (selectedSpawn.value === 'player_spawn') {
      doc.value.spawns = doc.value.spawns.filter((s) => s.kind !== 'player_spawn');
    }
    doc.value.spawns.push({ id: uid('sp'), kind: selectedSpawn.value, x: p.x, y: p.y });
  } else if (activeTool.value === 'extracts') {
    pushHistory();
    const p = snapCoord(wx, wy);
    doc.value.extracts.push({
      id: uid('ex'),
      label: `撤离点 ${doc.value.extracts.length + 1}`,
      x: p.x,
      y: p.y,
      radius: 110,
    });
  } else if (activeTool.value === 'ground' && groundSubMode.value === 'fill') {
    const cell = worldToCell(wx, wy);
    if (doc.value.ground[cell.gy * doc.value.cols + cell.gx] !== selectedTile.value) {
      pushHistory();
      const changed = floodFillGround(
        doc.value.ground,
        doc.value.cols,
        doc.value.rows,
        cell.gx,
        cell.gy,
        selectedTile.value
      );
      notify(`已填充 ${changed} 格地表`);
    }
  } else if (activeTool.value === 'erase') {
    pushHistory();
    eraseAt(wx, wy);
    return;
  }

  // Keep tileSize referenced for clarity
  void ts;
  bfsReport.value.ran = false;
  draw();
}

function commitDragShape(): void {
  if (!dragStartCell || !dragCurrentCell) return;
  const cols = doc.value.cols;
  const wg = ensureWallGrid(doc.value);
  const ts = doc.value.tileSize;

  if (activeTool.value === 'ground' && groundSubMode.value === 'rect') {
    pushHistory();
    const cells = getRectCells(
      dragStartCell.gx,
      dragStartCell.gy,
      dragCurrentCell.gx,
      dragCurrentCell.gy,
      false
    );
    for (const c of cells) {
      doc.value.ground[c.gy * cols + c.gx] = selectedTile.value;
    }
  } else if (activeTool.value === 'walls') {
    pushHistory();
    const wt = selectedWallType.value;
    if (wallSubMode.value === 'line') {
      const cells = getOrthoWallLine(
        dragStartCell.gx,
        dragStartCell.gy,
        dragCurrentCell.gx,
        dragCurrentCell.gy,
        shiftHeld.value
      );
      for (const c of cells) wg[c.gy * cols + c.gx] = wt;
    } else if (wallSubMode.value === 'box') {
      const cells = getRectCells(
        dragStartCell.gx,
        dragStartCell.gy,
        dragCurrentCell.gx,
        dragCurrentCell.gy,
        true
      );
      for (const c of cells) wg[c.gy * cols + c.gx] = wt;
    } else if (wallSubMode.value === 'room') {
      const minX = Math.min(dragStartCell.gx, dragCurrentCell.gx);
      const maxX = Math.max(dragStartCell.gx, dragCurrentCell.gx);
      const minY = Math.min(dragStartCell.gy, dragCurrentCell.gy);
      const maxY = Math.max(dragStartCell.gy, dragCurrentCell.gy);
      const allCells = getRectCells(minX, minY, maxX, maxY, false);
      for (const c of allCells) {
        doc.value.ground[c.gy * cols + c.gx] = selectedTile.value;
      }
      const wallCells = getRectCells(minX, minY, maxX, maxY, true);
      for (const c of wallCells) wg[c.gy * cols + c.gx] = wt;
      if (roomAutoDoor.value && maxX - minX >= 3 && maxY - minY >= 3) {
        const midX = Math.floor((minX + maxX) / 2);
        wg[maxY * cols + midX] = 0;
        wg[maxY * cols + (midX + 1)] = 0;
        doc.value.doors.push({
          id: uid('d'),
          x: (midX + 1) * ts,
          y: (maxY + 0.5) * ts,
          side: 'bottom',
          doorKind: selectedDoorKind.value,
          doorWidth: 2,
        });
      }
      notify(`已生成房间 (${maxX - minX + 1}×${maxY - minY + 1})`);
    }
  }
  bfsReport.value.ran = false;
}

function onPointerDown(e: MouseEvent): void {
  if (e.button === 1 || (e.button === 0 && spaceHeld.value)) {
    isPanning.value = true;
    panStartX = e.clientX;
    panStartY = e.clientY;
    panOriginX = panX.value;
    panOriginY = panY.value;
    return;
  }
  const wp = screenToWorld(e.clientX, e.clientY);
  if (e.button === 2) {
    pushHistory();
    isRightErasing.value = true;
    eraseAt(wp.x, wp.y);
    return;
  }
  if (e.button !== 0) return;
  if (wp.x < 0 || wp.y < 0 || wp.x >= worldW.value || wp.y >= worldH.value) return;

  const cell = worldToCell(wp.x, wp.y);

  // Brush drag (continuous Bresenham interpolation)
  if (activeTool.value === 'ground' && groundSubMode.value === 'brush') {
    pushHistory();
    isDrawing.value = true;
    lastBrushCell = cell;
    paintBrushStroke(cell, cell);
    draw();
    return;
  }

  // Drag shapes (rect floor, wall line, wall box, room tool)
  if (
    (activeTool.value === 'ground' && groundSubMode.value === 'rect') ||
    activeTool.value === 'walls'
  ) {
    isDrawing.value = true;
    dragStartCell = cell;
    dragCurrentCell = cell;
    draw();
    return;
  }

  // Eraser drag
  if (activeTool.value === 'erase') {
    pushHistory();
    isDrawing.value = true;
    eraseAt(wp.x, wp.y);
    return;
  }

  placeSingleAt(wp.x, wp.y);
}

function onPointerMove(e: MouseEvent): void {
  const wrap = canvasWrapRef.value;
  if (wrap) {
    const r = wrap.getBoundingClientRect();
    pointerScreen.value = { x: e.clientX - r.left, y: e.clientY - r.top };
  }
  if (isPanning.value) {
    panX.value = panOriginX + (e.clientX - panStartX);
    panY.value = panOriginY + (e.clientY - panStartY);
    draw();
    return;
  }
  const wp = screenToWorld(e.clientX, e.clientY);
  hoverWorld.value = wp;
  const cell =
    wp.x >= 0 && wp.y >= 0 && wp.x < worldW.value && wp.y < worldH.value
      ? worldToCell(wp.x, wp.y)
      : null;
  hoverCell.value = cell;

  if (isRightErasing.value) {
    eraseAt(wp.x, wp.y);
    return;
  }
  if (isDrawing.value) {
    if (activeTool.value === 'ground' && groundSubMode.value === 'brush' && cell && lastBrushCell) {
      paintBrushStroke(lastBrushCell, cell);
      lastBrushCell = cell;
    } else if (activeTool.value === 'erase') {
      eraseAt(wp.x, wp.y);
    } else if (cell) {
      dragCurrentCell = cell;
    }
  }
  draw();
}

function onPointerUp(): void {
  if (isDrawing.value && dragStartCell && dragCurrentCell) {
    commitDragShape();
  }
  isPanning.value = false;
  isDrawing.value = false;
  isRightErasing.value = false;
  lastBrushCell = null;
  dragStartCell = null;
  dragCurrentCell = null;
  draw();
}

function onWindowBlur(): void {
  spaceHeld.value = false;
  shiftHeld.value = false;
  isPanning.value = false;
  isRightErasing.value = false;
  if (isDrawing.value) {
    isDrawing.value = false;
    lastBrushCell = null;
    dragStartCell = null;
    dragCurrentCell = null;
    draw();
  }
}

function onWheel(e: WheelEvent): void {
  e.preventDefault();
  const factor = e.deltaY < 0 ? 1.12 : 0.89;
  const next = Math.max(0.2, Math.min(2.2, zoom.value * factor));
  const canvas = canvasRef.value;
  if (canvas) {
    const rect = canvas.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;
    panX.value = mx - ((mx - panX.value) / zoom.value) * next;
    panY.value = my - ((my - panY.value) / zoom.value) * next;
  }
  zoom.value = next;
  draw();
}

function clearCurrentLayer(): void {
  pushHistory();
  if (activeTool.value === 'ground') {
    const fill = doc.value.mode === 'prefab' ? 'tile_concrete_cracked' : 'tile_wasteland_dirt';
    doc.value.ground.fill(fill);
  } else if (activeTool.value === 'walls') {
    doc.value.wallGrid = new Array<number>(doc.value.cols * doc.value.rows).fill(0);
    doc.value.walls = [];
  } else if (activeTool.value === 'doors') doc.value.doors = [];
  else if (activeTool.value === 'props') doc.value.props = [];
  else if (activeTool.value === 'containers') doc.value.containers = [];
  else if (activeTool.value === 'spawns') doc.value.spawns = [];
  else if (activeTool.value === 'extracts') doc.value.extracts = [];
  bfsReport.value.ran = false;
  draw();
  notify('已清空当前图层');
}

function saveToBrowser(): void {
  savedList.value = saveMapToStorage(doc.value);
  notify(`已保存到浏览器：${doc.value.name}`);
}

function loadDoc(target: MapDocument): void {
  const copy = JSON.parse(JSON.stringify(target)) as MapDocument;
  ensureWallGrid(copy);
  doc.value = copy;
  undoStack.value = [];
  redoStack.value = [];
  editCols.value = doc.value.cols;
  editRows.value = doc.value.rows;
  showLoadModal.value = false;
  bfsReport.value = { ran: false, unreachableContainers: 0, unreachableExtracts: 0, visited: null, grid: null };
  showBfsOverlay.value = false;
  draw();
  notify(`已加载：${doc.value.name}`);
}

function removeSaved(id: string): void {
  savedList.value = deleteSavedMap(id);
}

function downloadJson(filename: string, data: unknown): void {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function exportTiled(): void {
  const tiled = exportToTiledJson(doc.value);
  downloadJson(`${doc.value.id}.tmj.json`, tiled);
  notify('已导出 Tiled JSON (.tmj.json)');
}

function exportNative(): void {
  downloadJson(`${doc.value.id}.blueprint.json`, doc.value);
  notify('已导出蓝图/地图 JSON');
}

function triggerImport(): void {
  fileInput.value?.click();
}

function handleFileImport(e: Event): void {
  const file = (e.target as HTMLInputElement).files?.[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const parsed = JSON.parse(String(reader.result));
      const imported = importMapJson(parsed);
      loadDoc(imported);
    } catch (err) {
      notify(`导入失败：${err instanceof Error ? err.message : '格式错误'}`);
    }
  };
  reader.readAsText(file);
  (e.target as HTMLInputElement).value = '';
}

function handlePlaytest(): void {
  saveMapToStorage(doc.value);
  emit('playtest', JSON.parse(JSON.stringify(doc.value)));
}

function draw(): void {
  const canvas = canvasRef.value;
  const wrap = canvasWrapRef.value;
  if (!canvas || !wrap) return;
  if (canvas.width !== wrap.clientWidth || canvas.height !== wrap.clientHeight) {
    canvas.width = wrap.clientWidth;
    canvas.height = wrap.clientHeight;
  }
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.imageSmoothingEnabled = false;
  ctx.fillStyle = '#0a0d11';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.save();
  ctx.translate(panX.value, panY.value);
  ctx.scale(zoom.value, zoom.value);

  const ts = doc.value.tileSize;
  const wg = ensureWallGrid(doc.value);

  // 1. Ground tiles
  for (let r = 0; r < doc.value.rows; r++) {
    for (let c = 0; c < doc.value.cols; c++) {
      const key = doc.value.ground[r * doc.value.cols + c];
      const src = tileSrcMap.get(key);
      const img = src ? getImage(src) : null;
      if (img) {
        ctx.drawImage(img, c * ts, r * ts, ts, ts);
      } else {
        ctx.fillStyle = '#23272c';
        ctx.fillRect(c * ts, r * ts, ts, ts);
      }
    }
  }

  // 2. Grid lines
  if (showGrid.value) {
    ctx.strokeStyle = 'rgba(255,255,255,0.07)';
    ctx.lineWidth = 1 / zoom.value;
    ctx.beginPath();
    for (let c = 0; c <= doc.value.cols; c++) {
      ctx.moveTo(c * ts, 0);
      ctx.lineTo(c * ts, worldH.value);
    }
    for (let r = 0; r <= doc.value.rows; r++) {
      ctx.moveTo(0, r * ts);
      ctx.lineTo(worldW.value, r * ts);
    }
    ctx.stroke();
  }

  // 3. Door clearance overlay
  if (showDoorClear.value) {
    ctx.fillStyle = 'rgba(46, 204, 113, 0.2)';
    ctx.strokeStyle = '#2ecc71';
    ctx.lineWidth = 1.5;
    for (const d of doc.value.doors) {
      const isLR = d.side === 'left' || d.side === 'right';
      const span = (d.doorWidth === 1 ? 1 : 2) * 64 + 32;
      const w = isLR ? 192 : span;
      const h = isLR ? span : 192;
      ctx.fillRect(d.x - w / 2, d.y - h / 2, w, h);
      ctx.strokeRect(d.x - w / 2, d.y - h / 2, w, h);
    }
  }

  // 4. BFS unreachable overlay
  if (showBfsOverlay.value && bfsReport.value.visited && bfsReport.value.grid) {
    const nav = bfsReport.value.grid;
    ctx.fillStyle = 'rgba(239, 68, 68, 0.36)';
    for (let gy = 0; gy < nav.rows; gy++) {
      for (let gx = 0; gx < nav.cols; gx++) {
        const idx = gy * nav.cols + gx;
        if (!bfsReport.value.visited[idx] && nav.getCell(gx, gy) !== 1) {
          ctx.fillRect(gx * nav.cellSize, gy * nav.cellSize, nav.cellSize, nav.cellSize);
        }
      }
    }
  }

  // 5. Extraction zones
  for (const ex of doc.value.extracts) {
    ctx.fillStyle = 'rgba(46, 204, 113, 0.2)';
    ctx.strokeStyle = '#2ecc71';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(ex.x, ex.y, ex.radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#5ef29d';
    ctx.font = 'bold 13px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`撤离: ${ex.label}`, ex.x, ex.y + 4);
  }

  // 6. Props
  for (const p of doc.value.props) {
    const def = propDefMap.get(p.key);
    const img = def ? getImage(def.src) : null;
    if (img) {
      ctx.drawImage(img, p.x - img.naturalWidth / 2, p.y - img.naturalHeight / 2);
    } else {
      ctx.fillStyle = '#4f5d6b';
      ctx.fillRect(p.x - 20, p.y - 16, 40, 32);
    }
    if (showHitboxes.value && !p.isGround && p.hitboxW > 0 && p.hitboxH > 0) {
      ctx.strokeStyle = p.isLowCover ? '#f59e0b' : '#ef4444';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(p.x - p.hitboxW / 2, p.y - p.hitboxH / 2, p.hitboxW, p.hitboxH);
    }
  }

  // 7. Seamless auto-tiled walls!
  drawSeamlessWallGrid(ctx, wg, doc.value.cols, doc.value.rows, ts, 1);

  // 8. Doors (Wood & Iron, 1-tile single & 2-tile double visual preview)
  for (const d of doc.value.doors) {
    const isIron = d.doorKind === 'iron';
    const isV = d.side === 'left' || d.side === 'right';
    const tiles = d.doorWidth === 1 ? 1 : 2;
    const len = tiles * 64;
    const dw = isV ? 28 : len;
    const dh = isV ? len : 28;
    const x = d.x - dw / 2;
    const y = d.y - dh / 2;

    // Frame + door body
    ctx.fillStyle = isIron ? '#262f38' : '#3f2614';
    ctx.fillRect(x, y, dw, dh);
    ctx.fillStyle = isIron ? '#52606e' : '#7c502d';
    ctx.fillRect(x + 2, y + 2, dw - 4, dh - 4);
    // Double-leaf center seam
    if (tiles === 2) {
      ctx.fillStyle = '#181c20';
      if (isV) ctx.fillRect(x + 2, d.y - 1, dw - 4, 2);
      else ctx.fillRect(d.x - 1, y + 2, 2, dh - 4);
    }
    // Hazard stripe on iron doors
    if (isIron) {
      ctx.fillStyle = '#d99b26';
      if (isV) {
        for (let sy = y + 6; sy < y + dh - 8; sy += 12) ctx.fillRect(x + dw - 5, sy, 3, 5);
      } else {
        for (let sx = x + 6; sx < x + dw - 8; sx += 12) ctx.fillRect(sx, y + dh - 5, 5, 3);
      }
    }
    ctx.fillStyle = isIron ? '#e2e8f0' : '#f3c64f';
    ctx.font = 'bold 10px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`${tiles}格${isIron ? '铁' : '木'}`, d.x, d.y + 4);
  }

  // 9. Loot containers
  for (const c of doc.value.containers) {
    const src = containerSrcMap.get(c.kind);
    const img = src ? getImage(src) : null;
    if (img) {
      ctx.drawImage(img, c.x - img.naturalWidth / 2, c.y - img.naturalHeight / 2);
    } else {
      ctx.fillStyle = '#f3c64f';
      ctx.fillRect(c.x - 16, c.y - 16, 32, 32);
    }
    ctx.strokeStyle = '#f3c64f';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(c.x - 20, c.y - 20, 40, 40);
  }

  // 10. Spawns
  for (const s of doc.value.spawns) {
    const color = spawnColorMap.get(s.kind) ?? '#fff';
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(s.x, s.y, 13, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#0b0e12';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 10px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText((spawnLabelMap.get(s.kind) ?? s.kind).slice(0, 2), s.x, s.y - 16);
  }

  // 11. Live Drag Ghost Preview (AoE-style!)
  if (isDrawing.value && dragStartCell && dragCurrentCell) {
    if (activeTool.value === 'ground' && groundSubMode.value === 'rect') {
      const cells = getRectCells(dragStartCell.gx, dragStartCell.gy, dragCurrentCell.gx, dragCurrentCell.gy, false);
      ctx.fillStyle = 'rgba(56, 189, 248, 0.3)';
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 2;
      for (const c of cells) ctx.fillRect(c.gx * ts, c.gy * ts, ts, ts);
      const minX = Math.min(dragStartCell.gx, dragCurrentCell.gx) * ts;
      const minY = Math.min(dragStartCell.gy, dragCurrentCell.gy) * ts;
      const w = (Math.abs(dragCurrentCell.gx - dragStartCell.gx) + 1) * ts;
      const h = (Math.abs(dragCurrentCell.gy - dragStartCell.gy) + 1) * ts;
      ctx.strokeRect(minX, minY, w, h);
    } else if (activeTool.value === 'walls') {
      const previewGrid = [...wg];
      const wt = selectedWallType.value;
      if (wallSubMode.value === 'room') {
        const minX = Math.min(dragStartCell.gx, dragCurrentCell.gx);
        const maxX = Math.max(dragStartCell.gx, dragCurrentCell.gx);
        const minY = Math.min(dragStartCell.gy, dragCurrentCell.gy);
        const maxY = Math.max(dragStartCell.gy, dragCurrentCell.gy);
        ctx.fillStyle = 'rgba(56, 189, 248, 0.22)';
        ctx.fillRect(minX * ts, minY * ts, (maxX - minX + 1) * ts, (maxY - minY + 1) * ts);
        const wallCells = getRectCells(minX, minY, maxX, maxY, true);
        for (const c of wallCells) previewGrid[c.gy * doc.value.cols + c.gx] = wt;
        if (roomAutoDoor.value && maxX - minX >= 3 && maxY - minY >= 3) {
          const midX = Math.floor((minX + maxX) / 2);
          previewGrid[maxY * doc.value.cols + midX] = 0;
          previewGrid[maxY * doc.value.cols + (midX + 1)] = 0;
        }
      } else if (wallSubMode.value === 'box') {
        for (const c of getRectCells(dragStartCell.gx, dragStartCell.gy, dragCurrentCell.gx, dragCurrentCell.gy, true)) {
          previewGrid[c.gy * doc.value.cols + c.gx] = wt;
        }
      } else {
        for (const c of getOrthoWallLine(dragStartCell.gx, dragStartCell.gy, dragCurrentCell.gx, dragCurrentCell.gy, shiftHeld.value)) {
          previewGrid[c.gy * doc.value.cols + c.gx] = wt;
        }
      }
      drawSeamlessWallGrid(ctx, previewGrid, doc.value.cols, doc.value.rows, ts, 0.65);
    }
  }

  // 12. Hover cursor preview
  if (!isDrawing.value && hoverCell.value) {
    if (activeTool.value === 'ground' && groundSubMode.value === 'brush') {
      const cells = getBrushCells(hoverCell.value.gx, hoverCell.value.gy, brushSize.value, doc.value.cols, doc.value.rows);
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 2;
      for (const c of cells) ctx.strokeRect(c.gx * ts, c.gy * ts, ts, ts);
    } else if (activeTool.value === 'ground' || activeTool.value === 'walls' || activeTool.value === 'doors' || activeTool.value === 'erase') {
      ctx.strokeStyle = activeTool.value === 'erase' ? '#ef4444' : activeTool.value === 'doors' ? '#10b981' : '#38bdf8';
      ctx.lineWidth = 2;
      ctx.strokeRect(hoverCell.value.gx * ts, hoverCell.value.gy * ts, ts, ts);
    } else if (hoverWorld.value) {
      const p = snapCoord(hoverWorld.value.x, hoverWorld.value.y);
      ctx.strokeStyle = '#5ef29d';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 12, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  // Border
  ctx.strokeStyle = '#3b4858';
  ctx.lineWidth = 3;
  ctx.strokeRect(0, 0, worldW.value, worldH.value);
  ctx.restore();
}

function isTypingInInput(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || target.isContentEditable;
}

function onKeyDown(e: KeyboardEvent): void {
  if (isTypingInInput(e.target)) return;
  if (e.code === 'Space') {
    e.preventDefault();
    spaceHeld.value = true;
  }
  if (e.key === 'Shift') {
    shiftHeld.value = true;
    if (isDrawing.value) draw();
  }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
    e.preventDefault();
    if (e.shiftKey) redo();
    else undo();
  } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
    e.preventDefault();
    redo();
  } else if (e.key === '[') {
    brushSize.value = brushSize.value === 5 ? 3 : 1;
  } else if (e.key === ']') {
    brushSize.value = brushSize.value === 1 ? 3 : 5;
  }
}
function onKeyUp(e: KeyboardEvent): void {
  if (e.code === 'Space') spaceHeld.value = false;
  if (e.key === 'Shift') {
    shiftHeld.value = false;
    if (isDrawing.value) draw();
  }
}
function onResize(): void {
  draw();
}

watch([showGrid, showHitboxes, showDoorClear, showBfsOverlay, brushSize], draw);

onMounted(() => {
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('mouseup', onPointerUp);
  window.addEventListener('blur', onWindowBlur);
  window.addEventListener('resize', onResize);
  draw();
});

onUnmounted(() => {
  window.removeEventListener('keydown', onKeyDown);
  window.removeEventListener('keyup', onKeyUp);
  window.removeEventListener('mouseup', onPointerUp);
  window.removeEventListener('blur', onWindowBlur);
  window.removeEventListener('resize', onResize);
  if (toastTimer) window.clearTimeout(toastTimer);
});
</script>

<template>
  <div class="editor-root">
    <!-- Top Toolbar -->
    <header class="ed-toolbar">
      <div class="tb-left">
        <button class="tb-btn ghost" @click="emit('close')">← 返回</button>
        <div class="mode-switch">
          <button :class="{ active: doc.mode === 'prefab' }" @click="switchMode('prefab')">
            据点蓝图
          </button>
          <button :class="{ active: doc.mode === 'map' }" @click="switchMode('map')">
            整张地图
          </button>
        </div>
        <input v-model="doc.name" class="name-input" placeholder="地图/蓝图名称" />
        <button class="tb-btn" :disabled="undoStack.length === 0" title="Ctrl+Z" @click="undo">
          ↶ 撤销
        </button>
        <button class="tb-btn" :disabled="redoStack.length === 0" title="Ctrl+Y" @click="redo">
          ↷ 重做
        </button>
      </div>

      <div class="tb-right">
        <button class="tb-btn" @click="saveToBrowser">保存</button>
        <button class="tb-btn" @click="savedList = loadSavedMaps(); showLoadModal = true">
          读取 ({{ savedList.length }})
        </button>
        <button class="tb-btn" @click="triggerImport">导入 JSON/Tiled</button>
        <button class="tb-btn accent-blue" @click="exportTiled">导出 Tiled</button>
        <button class="tb-btn" @click="exportNative">导出蓝图</button>
        <button v-if="doc.mode === 'map'" class="tb-btn accent-green" @click="handlePlaytest">
          ▶ 试玩
        </button>
        <input ref="fileInput" type="file" accept=".json,.tmj" hidden @change="handleFileImport" />
      </div>
    </header>

    <div class="ed-body">
      <!-- Left Palette -->
      <aside class="ed-palette">
        <div class="tool-tabs">
          <button :class="{ active: activeTool === 'ground' }" @click="activeTool = 'ground'">地表</button>
          <button :class="{ active: activeTool === 'walls' }" @click="activeTool = 'walls'">墙体</button>
          <button :class="{ active: activeTool === 'doors' }" @click="activeTool = 'doors'">门</button>
          <button :class="{ active: activeTool === 'props' }" @click="activeTool = 'props'">道具</button>
          <button :class="{ active: activeTool === 'containers' }" @click="activeTool = 'containers'">物资</button>
          <button :class="{ active: activeTool === 'spawns' }" @click="activeTool = 'spawns'">刷怪</button>
          <button :class="{ active: activeTool === 'extracts' }" @click="activeTool = 'extracts'">撤离</button>
          <button :class="{ active: activeTool === 'erase' }" @click="activeTool = 'erase'">橡皮</button>
        </div>

        <!-- Contextual AoE sub-mode bar -->
        <div v-if="activeTool === 'ground'" class="submode-bar">
          <div class="submode-row">
            <button :class="{ active: groundSubMode === 'brush' }" @click="groundSubMode = 'brush'">笔刷</button>
            <button :class="{ active: groundSubMode === 'rect' }" @click="groundSubMode = 'rect'">拉矩形</button>
            <button :class="{ active: groundSubMode === 'fill' }" @click="groundSubMode = 'fill'">油漆桶</button>
          </div>
          <div v-if="groundSubMode === 'brush'" class="submode-row">
            <span class="sub-lbl">笔刷</span>
            <button :class="{ active: brushSize === 1 }" @click="brushSize = 1">1×1</button>
            <button :class="{ active: brushSize === 3 }" @click="brushSize = 3">3×3</button>
            <button :class="{ active: brushSize === 5 }" @click="brushSize = 5">5×5</button>
          </div>
        </div>

        <div v-else-if="activeTool === 'walls'" class="submode-bar">
          <div class="submode-row">
            <button :class="{ active: wallSubMode === 'line' }" @click="wallSubMode = 'line'">拉墙</button>
            <button :class="{ active: wallSubMode === 'box' }" @click="wallSubMode = 'box'">框墙</button>
            <button :class="{ active: wallSubMode === 'room' }" @click="wallSubMode = 'room'">一键房间</button>
          </div>
          <div class="submode-row">
            <button
              v-for="wm in MAP_WALL_MATERIAL_PALETTE"
              :key="wm.value"
              class="mat-chip"
              :class="{ active: selectedWallType === wm.value }"
              :title="wm.desc"
              @click="selectedWallType = wm.value"
            >
              <span class="mat-dot" :style="{ background: wm.color }"></span>
              {{ wm.label }}
            </button>
          </div>
          <label v-if="wallSubMode === 'room'" class="chk-mini">
            <input v-model="roomAutoDoor" type="checkbox" /> 建房自动在南墙开 2 格门
          </label>
          <div v-else-if="wallSubMode === 'line'" class="sub-hint">按住 Shift 可拉 L 形折线墙</div>
        </div>

        <div class="palette-scroll">
          <div v-if="activeTool === 'ground' || (activeTool === 'walls' && wallSubMode === 'room')" class="pal-grid">
            <button
              v-for="t in MAP_TILE_PALETTE"
              :key="t.key"
              class="pal-item"
              :class="{ selected: selectedTile === t.key }"
              @click="selectedTile = t.key"
            >
              <img :src="t.src" class="pixel-art pal-img" />
              <span>{{ t.label }}</span>
            </button>
          </div>

          <div v-else-if="activeTool === 'walls'" class="pal-hint">
            墙体已升级为**自动无缝拼接（Auto-Tiling）**！<br />
            直接在画布按住左键拖拽即可拉出连贯砖墙，拐角会自动无缝连接。
          </div>

          <div v-else-if="activeTool === 'doors'" class="pal-grid">
            <button
              v-for="door in MAP_DOOR_PALETTE"
              :key="door.id"
              class="pal-item"
              :class="{ selected: selectedDoorKind === door.kind && selectedDoorWidth === door.width }"
              @click="selectedDoorKind = door.kind; selectedDoorWidth = door.width"
            >
              <div class="door-thumb" :class="[door.kind, `w-${door.width}`]">
                <span class="leaf"></span>
                <span v-if="door.width === 2" class="leaf"></span>
              </div>
              <span>{{ door.label }}</span>
            </button>
          </div>

          <div v-else-if="activeTool === 'props'" class="pal-grid">
            <button
              v-for="p in MAP_PROP_PALETTE"
              :key="p.key"
              class="pal-item"
              :class="{ selected: selectedPropKey === p.key }"
              @click="selectedPropKey = p.key"
            >
              <img :src="p.src" class="pixel-art pal-img" />
              <span>{{ p.label }}</span>
            </button>
          </div>

          <div v-else-if="activeTool === 'containers'" class="pal-grid">
            <button
              v-for="c in MAP_CONTAINER_PALETTE"
              :key="c.kind"
              class="pal-item"
              :class="{ selected: selectedContainer === c.kind }"
              @click="selectedContainer = c.kind"
            >
              <img :src="c.src" class="pixel-art pal-img" />
              <span>{{ c.label }}</span>
            </button>
          </div>

          <div v-else-if="activeTool === 'spawns'" class="pal-list">
            <button
              v-for="s in MAP_SPAWN_PALETTE"
              :key="s.kind"
              class="pal-row"
              :class="{ selected: selectedSpawn === s.kind }"
              @click="selectedSpawn = s.kind"
            >
              <span class="swatch round" :style="{ background: s.color }"></span>
              <span>{{ s.label }}</span>
            </button>
          </div>

          <div v-else-if="activeTool === 'extracts'" class="pal-hint">
            点击画布放置绿色撤离点（半径 110px）。固定关卡建议至少放置 2 个撤离点。
          </div>

          <div v-else class="pal-hint">
            点击或拖动擦除画布上的物体、墙体或恢复默认地表。在任意工具下**右键点击**也可快速擦除。
          </div>
        </div>
      </aside>

      <!-- Center Canvas -->
      <div
        ref="canvasWrapRef"
        class="ed-canvas-wrap"
        :class="{ 'pan-ready': spaceHeld && !isPanning, panning: isPanning }"
        @contextmenu.prevent
        @mousedown="onPointerDown"
        @mousemove="onPointerMove"
        @mouseleave="hoverWorld = null; hoverCell = null; draw()"
        @wheel="onWheel"
      >
        <canvas ref="canvasRef"></canvas>
        <div
          v-if="dragSizeBadge"
          class="size-badge"
          :style="{ left: `${pointerScreen.x + 14}px`, top: `${pointerScreen.y + 14}px` }"
        >
          {{ dragSizeBadge }}
        </div>
        <div class="canvas-hud">
          <span>缩放 {{ Math.round(zoom * 100) }}%</span>
          <span>Space+拖拽 / 中键 平移 · 滚轮缩放 · Ctrl+Z 撤销 · [ / ] 笔刷大小 · 右键擦除</span>
        </div>
        <div v-if="toastMsg" class="toast">{{ toastMsg }}</div>
      </div>

      <!-- Right Inspector -->
      <aside class="ed-inspector">
        <div class="ins-card">
          <h3>画布尺寸</h3>
          <div class="dim-row">
            <label>列 <input v-model.number="editCols" type="number" min="8" max="120" /></label>
            <label>行 <input v-model.number="editRows" type="number" min="8" max="90" /></label>
          </div>
          <div class="ins-sub">实际像素：{{ worldW }} × {{ worldH }} px</div>
          <button class="ins-btn" @click="applyResize">应用尺寸</button>
        </div>

        <div class="ins-card">
          <h3>视图与校验</h3>
          <label class="chk"><input v-model="showGrid" type="checkbox" /> 显示网格线</label>
          <label class="chk"><input v-model="snapGrid" type="checkbox" /> 吸附半格对齐</label>
          <label class="chk"><input v-model="showHitboxes" type="checkbox" /> 显示碰撞箱</label>
          <label class="chk"><input v-model="showDoorClear" type="checkbox" /> 显示门禁放区</label>
          <label class="chk"><input v-model="showBfsOverlay" type="checkbox" /> 显示 BFS 不可达</label>
          <button class="ins-btn accent-green" @click="runBfsCheck">一键 BFS 连通性校验</button>
          <div v-if="bfsReport.ran" class="bfs-status" :class="bfsReport.unreachableContainers + bfsReport.unreachableExtracts === 0 ? 'ok' : 'bad'">
            <template v-if="bfsReport.unreachableContainers + bfsReport.unreachableExtracts === 0">
              ✅ 全部可达
            </template>
            <template v-else>
              ⚠️ 物资不可达: {{ bfsReport.unreachableContainers }} · 撤离不可达: {{ bfsReport.unreachableExtracts }}
            </template>
          </div>
        </div>

        <div class="ins-card">
          <h3>对象统计</h3>
          <div class="stat-grid">
            <span>墙格: {{ wallCount }}</span>
            <span>门: {{ doc.doors.length }}</span>
            <span>道具: {{ doc.props.length }}</span>
            <span>物资箱: {{ doc.containers.length }}</span>
            <span>刷怪点: {{ doc.spawns.length }}</span>
            <span>撤离点: {{ doc.extracts.length }}</span>
          </div>
          <button class="ins-btn danger" @click="clearCurrentLayer">清空当前图层</button>
        </div>
      </aside>
    </div>

    <!-- Load Saved Modal -->
    <div v-if="showLoadModal" class="load-backdrop" @click.self="showLoadModal = false">
      <div class="load-card">
        <div class="load-head">
          <h3>已保存的蓝图 / 地图</h3>
          <button class="tb-btn" @click="showLoadModal = false">关闭</button>
        </div>
        <div v-if="savedList.length === 0" class="empty-saved">暂无本地保存的地图</div>
        <div v-else class="saved-list">
          <div v-for="m in savedList" :key="m.id" class="saved-row">
            <div>
              <div class="s-name">{{ m.name }}</div>
              <div class="s-meta">{{ m.mode === 'prefab' ? '据点蓝图' : '固定关卡' }} · {{ m.cols }}×{{ m.rows }}</div>
            </div>
            <div class="s-actions">
              <button class="tb-btn accent-blue" @click="loadDoc(m)">加载</button>
              <button class="tb-btn danger-sm" @click="removeSaved(m.id)">删除</button>
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.editor-root {
  width: 100vw;
  height: 100vh;
  background: #0d1117;
  color: #e4e8ec;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  font-family: 'Segoe UI', system-ui, sans-serif;
}
.ed-toolbar {
  height: 48px;
  background: #141a22;
  border-bottom: 1px solid #28323e;
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 0 12px;
  gap: 10px;
}
.tb-left, .tb-right { display: flex; align-items: center; gap: 6px; }
.mode-switch {
  display: flex;
  background: #0d1218;
  border: 1px solid #2a3441;
  border-radius: 5px;
  overflow: hidden;
}
.mode-switch button {
  border: none;
  background: transparent;
  color: #9ba7b4;
  padding: 5px 10px;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
}
.mode-switch button.active { background: #2563eb; color: #fff; }
.name-input {
  width: 150px;
  background: #0d1218;
  border: 1px solid #2f3a48;
  border-radius: 5px;
  padding: 5px 8px;
  color: #e4e8ec;
  font-size: 12px;
}
.tb-btn {
  background: #222b36;
  color: #dce2e8;
  border: 1px solid #33404f;
  border-radius: 5px;
  padding: 5px 9px;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
  white-space: nowrap;
}
.tb-btn:disabled { opacity: 0.4; cursor: not-allowed; }
.tb-btn:hover:not(:disabled) { background: #2d3847; }
.tb-btn.ghost { background: transparent; border-color: #2f3a48; }
.tb-btn.accent-blue { background: #1d4ed8; border-color: #2563eb; color: #fff; }
.tb-btn.accent-green { background: #16a34a; border-color: #22c55e; color: #fff; }
.tb-btn.danger-sm { background: #7f1d1d; border-color: #991b1b; color: #fecaca; }
.ed-body {
  flex: 1;
  display: grid;
  grid-template-columns: 248px 1fr 224px;
  min-height: 0;
}
.ed-palette {
  background: #12171e;
  border-right: 1px solid #26303c;
  display: flex;
  flex-direction: column;
  min-height: 0;
}
.tool-tabs {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 3px;
  padding: 8px;
  border-bottom: 1px solid #222b35;
}
.tool-tabs button {
  background: #192029;
  color: #9aa7b5;
  border: 1px solid #2a3441;
  border-radius: 4px;
  padding: 5px 2px;
  font-size: 11px;
  cursor: pointer;
}
.tool-tabs button.active {
  background: #2ecc71;
  color: #07130c;
  border-color: #2ecc71;
  font-weight: 700;
}
.submode-bar {
  padding: 6px 8px;
  border-bottom: 1px solid #222b35;
  background: #10151c;
  display: flex;
  flex-direction: column;
  gap: 5px;
}
.submode-row {
  display: flex;
  align-items: center;
  gap: 4px;
}
.sub-lbl { font-size: 10px; color: #7d8998; margin-right: 2px; }
.submode-row button {
  flex: 1;
  background: #1a212b;
  color: #aeb8c4;
  border: 1px solid #2c3644;
  border-radius: 4px;
  padding: 4px 4px;
  font-size: 11px;
  cursor: pointer;
}
.submode-row button.active {
  background: #2563eb;
  border-color: #3b82f6;
  color: #fff;
  font-weight: 700;
}
.chk-mini { display: flex; align-items: center; gap: 5px; font-size: 11px; color: #c8d2de; cursor: pointer; }
.mat-chip {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
}
.mat-dot {
  width: 8px;
  height: 8px;
  border-radius: 2px;
  flex-shrink: 0;
}
.sub-hint { font-size: 10px; color: #7e8b99; }
.palette-scroll { flex: 1; overflow-y: auto; padding: 8px; }
.pal-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; }
.pal-item {
  background: #171d25;
  border: 1px solid #2a3441;
  border-radius: 5px;
  padding: 6px 4px;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  color: #c8d2de;
  font-size: 10px;
  cursor: pointer;
}
.pal-item.selected { border-color: #2ecc71; background: #142a1f; color: #5ef29d; }
.pal-img { width: 40px; height: 40px; object-fit: contain; }
.door-thumb {
  width: 68px;
  height: 22px;
  display: flex;
  align-items: stretch;
  justify-content: center;
  gap: 2px;
  margin: 9px 0;
}
.door-thumb.w-1 .leaf {
  width: 34px;
}
.door-thumb.w-2 .leaf {
  flex: 1;
}
.door-thumb.wood .leaf {
  background: linear-gradient(180deg, #a67145 0%, #7c502d 45%, #5b371d 100%);
  border: 2px solid #3f2614;
  box-shadow: inset 0 0 0 1px rgba(216, 168, 62, 0.35);
}
.door-thumb.iron .leaf {
  background: linear-gradient(180deg, #7c8d9e 0%, #52606e 50%, #36414d 100%);
  border: 2px solid #262f38;
  box-shadow: inset 0 -3px 0 #d99b26;
}
.pal-list { display: flex; flex-direction: column; gap: 5px; }
.pal-row {
  display: flex;
  align-items: center;
  gap: 8px;
  background: #171d25;
  border: 1px solid #2a3441;
  border-radius: 5px;
  padding: 8px;
  color: #dce2e8;
  font-size: 12px;
  cursor: pointer;
}
.pal-row.selected { border-color: #2ecc71; background: #142a1f; color: #5ef29d; }
.swatch { width: 16px; height: 16px; border-radius: 3px; flex-shrink: 0; }
.swatch.round { border-radius: 50%; }
.pal-hint { font-size: 11px; color: #8c98a6; line-height: 1.55; padding: 4px; }
.ed-canvas-wrap { position: relative; overflow: hidden; background: #0a0d11; cursor: crosshair; }
.ed-canvas-wrap.pan-ready { cursor: grab; }
.ed-canvas-wrap.panning { cursor: grabbing; }
.ed-canvas-wrap canvas { display: block; width: 100%; height: 100%; }
.size-badge {
  position: absolute;
  background: rgba(10, 14, 20, 0.92);
  border: 1px solid #38bdf8;
  color: #7dd3fc;
  padding: 2px 7px;
  border-radius: 4px;
  font-size: 11px;
  font-weight: 700;
  pointer-events: none;
}
.canvas-hud {
  position: absolute;
  left: 10px;
  bottom: 10px;
  display: flex;
  gap: 12px;
  background: rgba(12, 16, 22, 0.84);
  border: 1px solid #28323f;
  border-radius: 5px;
  padding: 4px 10px;
  font-size: 11px;
  color: #9ba7b5;
  pointer-events: none;
}
.toast {
  position: absolute;
  top: 12px;
  left: 50%;
  transform: translateX(-50%);
  background: rgba(16, 24, 32, 0.94);
  border: 1px solid #2ecc71;
  color: #5ef29d;
  padding: 6px 14px;
  border-radius: 6px;
  font-size: 12px;
  font-weight: 600;
  pointer-events: none;
}
.ed-inspector {
  background: #12171e;
  border-left: 1px solid #26303c;
  padding: 10px;
  display: flex;
  flex-direction: column;
  gap: 10px;
  overflow-y: auto;
}
.ins-card {
  background: #171d25;
  border: 1px solid #293340;
  border-radius: 6px;
  padding: 10px;
  display: flex;
  flex-direction: column;
  gap: 7px;
}
.ins-card h3 { margin: 0; font-size: 12px; color: #c8d2de; }
.dim-row { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; }
.dim-row label { display: flex; flex-direction: column; gap: 3px; font-size: 11px; color: #8c98a6; }
.dim-row input {
  background: #0e1319;
  border: 1px solid #2e3845;
  border-radius: 4px;
  padding: 4px 6px;
  color: #e4e8ec;
  font-size: 12px;
}
.ins-sub { font-size: 10px; color: #7e8b99; }
.chk { display: flex; align-items: center; gap: 6px; font-size: 12px; color: #c8d2de; cursor: pointer; }
.ins-btn {
  background: #24303e;
  color: #e4e8ec;
  border: 1px solid #364556;
  border-radius: 5px;
  padding: 6px 8px;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
}
.ins-btn.accent-green { background: #15803d; border-color: #22c55e; color: #fff; }
.ins-btn.danger { background: #5c1a1a; border-color: #7f1d1d; color: #fecaca; }
.bfs-status { font-size: 11px; font-weight: 700; padding: 5px 8px; border-radius: 4px; text-align: center; }
.bfs-status.ok { background: #102a1b; color: #5ef29d; }
.bfs-status.bad { background: #2e1517; color: #fca5a5; }
.stat-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 4px; font-size: 11px; color: #9aa7b5; }
.load-backdrop {
  position: fixed;
  inset: 0;
  background: rgba(6, 8, 12, 0.78);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 60;
}
.load-card {
  width: min(460px, 92vw);
  background: #151b23;
  border: 1px solid #344150;
  border-radius: 8px;
  padding: 14px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.load-head { display: flex; justify-content: space-between; align-items: center; }
.load-head h3 { margin: 0; font-size: 14px; }
.empty-saved { font-size: 12px; color: #7e8b99; text-align: center; padding: 18px 0; }
.saved-list { display: flex; flex-direction: column; gap: 6px; max-height: 320px; overflow-y: auto; }
.saved-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  background: #10151c;
  border: 1px solid #293340;
  border-radius: 5px;
  padding: 8px 10px;
}
.s-name { font-size: 13px; font-weight: 700; }
.s-meta { font-size: 11px; color: #8c98a6; }
.s-actions { display: flex; gap: 6px; }
</style>
