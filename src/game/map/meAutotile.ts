/**
 * Exact pixel-verified autotile resolver for Modern Exteriors 32x32 terrain sets:
 * - Grass_1/3/4 (22 tiles): 22 = pure grass center, 1..8 = outer corners/edges, 9..12 = inner corners
 * - Grass_2 (21 tiles): 21 = pure grass center (Grass_2_22 does NOT exist!)
 * - Deep_Water_1 (22 tiles): 9 = pure deep water center, 1..8 = outer corners/edges, 10..13 = inner corners
 * - Sidewalk_1..6: 9 = pure solid light sidewalk slab (no jagged inverted corners)
 */

interface AutotileMap {
  prefix: string;
  center: number;
  edgeT: number;
  edgeR: number;
  edgeB: number;
  edgeL: number;
  outerTL: number;
  outerTR: number;
  outerBR: number;
  outerBL: number;
  innerTL: number;
  innerTR: number;
  innerBR: number;
  innerBL: number;
}

const GRASS_MAP = (n: number): AutotileMap => ({
  prefix: `me__terrains__ME_Singles_Terrains_and_Fences_32x32_Grass_${n}_`,
  center: n === 2 ? 21 : 22,
  outerTL: 1,
  edgeT: 2,
  outerTR: 3,
  edgeR: 4,
  outerBR: 5,
  edgeB: 6,
  outerBL: 7,
  edgeL: 8,
  innerBR: 9,
  innerBL: 10,
  innerTL: 11,
  innerTR: 12,
});

// Verified directly from PNG corner pixels (DW_1..DW_13):
const DEEP_WATER_MAP: AutotileMap = {
  prefix: 'me__terrains__ME_Singles_Terrains_and_Fences_32x32_Deep_Water_1_',
  center: 9,
  outerTL: 1, // SE/S/E = W
  edgeT: 2,   // W/E/S = W
  outerTR: 3, // SW/W/S = W
  edgeR: 4,   // E = .
  outerBR: 5, // NW/N/W = W
  edgeB: 6,   // S = .
  outerBL: 7, // NE/N/E = W
  edgeL: 8,   // W = .
  innerBR: 10, // SE = .
  innerBL: 11, // SW = .
  innerTL: 12, // NW = .
  innerTR: 13, // NE = .
};

// Sidewalk 1..6: LimeZu's curb tiles are designed as "light curb bordering dark asphalt",
// so when filling a sidewalk region we keep pure solid light brick (9) everywhere for clean edges.
const SIDEWALK_MAP = (n: number): AutotileMap => ({
  prefix: `me__city_terrains__ME_Singles_City_Terrains_32x32_Sidewalk_${n}_`,
  center: 9,
  outerTL: 9,
  edgeT: 9,
  outerTR: 9,
  edgeR: 9,
  outerBR: 9,
  edgeB: 9,
  outerBL: 9,
  edgeL: 9,
  innerTL: 9,
  innerTR: 9,
  innerBR: 9,
  innerBL: 9,
});

const GRASS_RE = /^me__terrains__ME_Singles_Terrains_and_Fences_32x32_Grass_([1-4])_(\d+)$/;
const WATER_RE = /^me__terrains__ME_Singles_Terrains_and_Fences_32x32_Deep_Water_1_(\d+)$/;
const SIDEWALK_RE = /^me__city_terrains__ME_Singles_City_Terrains_32x32_Sidewalk_([1-6])_(\d+)$/;

export function getMeAutotileFamily(rawKey: string | undefined): { familyId: string; map: AutotileMap } | null {
  if (!rawKey) return null;
  const baseKey = rawKey.includes('@') ? rawKey.slice(0, rawKey.indexOf('@')) : rawKey;
  let m = GRASS_RE.exec(baseKey);
  if (m) {
    const n = Number(m[1]);
    const idx = Number(m[2]);
    // Grass_1_21 is the 100% solid DIRT tile, NOT grass! Never autotile it into green grass.
    if (n === 1 && idx === 21) return null;
    return { familyId: `grass_${n}`, map: GRASS_MAP(n) };
  }
  m = WATER_RE.exec(baseKey);
  if (m) {
    return { familyId: 'deep_water_1', map: DEEP_WATER_MAP };
  }
  m = SIDEWALK_RE.exec(baseKey);
  if (m) {
    const n = Number(m[1]);
    return { familyId: `sidewalk_${n}`, map: SIDEWALK_MAP(n) };
  }
  return null;
}

export function resolveMeAutotileKey(
  rawKey: string,
  gx: number,
  gy: number,
  getKeyAt: (nx: number, ny: number) => string | undefined
): string {
  const fam = getMeAutotileFamily(rawKey);
  if (!fam) return rawKey;
  const same = (nx: number, ny: number): boolean => {
    const nf = getMeAutotileFamily(getKeyAt(nx, ny));
    return nf?.familyId === fam.familyId;
  };
  const n = same(gx, gy - 1);
  const s = same(gx, gy + 1);
  const w = same(gx - 1, gy);
  const e = same(gx + 1, gy);
  const m = fam.map;

  if (!n && !w) return `${m.prefix}${m.outerTL}`;
  if (!n && !e) return `${m.prefix}${m.outerTR}`;
  if (!s && !e) return `${m.prefix}${m.outerBR}`;
  if (!s && !w) return `${m.prefix}${m.outerBL}`;

  if (!n) return `${m.prefix}${m.edgeT}`;
  if (!s) return `${m.prefix}${m.edgeB}`;
  if (!w) return `${m.prefix}${m.edgeL}`;
  if (!e) return `${m.prefix}${m.edgeR}`;

  const nw = same(gx - 1, gy - 1);
  const ne = same(gx + 1, gy - 1);
  const sw = same(gx - 1, gy + 1);
  const se = same(gx + 1, gy + 1);
  if (!nw) return `${m.prefix}${m.innerTL}`;
  if (!ne) return `${m.prefix}${m.innerTR}`;
  if (!sw) return `${m.prefix}${m.innerBL}`;
  if (!se) return `${m.prefix}${m.innerBR}`;

  return `${m.prefix}${m.center}`;
}

export function applyMeAutotileRegion(
  ground: string[],
  cols: number,
  rows: number,
  minX: number,
  minY: number,
  maxX: number,
  maxY: number
): void {
  const x0 = Math.max(0, minX - 1);
  const y0 = Math.max(0, minY - 1);
  const x1 = Math.min(cols - 1, maxX + 1);
  const y1 = Math.min(rows - 1, maxY + 1);
  const snap = [...ground];
  const getAt = (nx: number, ny: number) =>
    nx >= 0 && ny >= 0 && nx < cols && ny < rows ? snap[ny * cols + nx] : undefined;
  for (let gy = y0; gy <= y1; gy++) {
    for (let gx = x0; gx <= x1; gx++) {
      const idx = gy * cols + gx;
      const key = snap[idx];
      if (!key) continue;
      if (getMeAutotileFamily(key)) {
        ground[idx] = resolveMeAutotileKey(key, gx, gy, getAt);
      }
    }
  }
}
