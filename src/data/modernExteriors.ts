import type { PalettePropDef } from './mapCatalog';

export interface ModernExteriorsThemeMeta {
  id: string;
  short: string;
  label: string;
  count: number;
  files: string[];
}

export interface ModernExteriorsManifest {
  version: number;
  baseUrl: string;
  themes: ModernExteriorsThemeMeta[];
}

export const MODERN_EXTERIORS_BASE_URL = '/assets/map/modern_exteriors';
export const MODERN_EXTERIORS_PREFIX = 'me__';
export const MODERN_EXTERIORS_ANIM_PREFIX = 'me_anim__';

export interface ModernExteriorsAnimDef {
  key: string;
  label: string;
  url: string;
  frameW: number;
  frameH: number;
  frames: number;
  fps: number;
  hitboxW: number;
  hitboxH: number;
  isGround?: boolean;
  isLowCover?: boolean;
}

export const MODERN_EXTERIORS_ANIMATED_PROPS: ModernExteriorsAnimDef[] = [
  {
    key: `${MODERN_EXTERIORS_ANIM_PREFIX}campfire`,
    label: '营地篝火',
    url: `${MODERN_EXTERIORS_BASE_URL}/animated/sheets/Campfire_32x32.png`,
    frameW: 32,
    frameH: 64,
    frames: 6,
    fps: 8,
    hitboxW: 24,
    hitboxH: 18,
    isLowCover: true,
  },
  {
    key: `${MODERN_EXTERIORS_ANIM_PREFIX}campfire_big`,
    label: '篝火煮锅',
    url: `${MODERN_EXTERIORS_BASE_URL}/animated/sheets/Campfire_2_32x32.png`,
    frameW: 96,
    frameH: 64,
    frames: 6,
    fps: 8,
    hitboxW: 52,
    hitboxH: 26,
    isLowCover: true,
  },
  {
    key: `${MODERN_EXTERIORS_ANIM_PREFIX}military_door_1`,
    label: '军营门 1',
    url: `${MODERN_EXTERIORS_BASE_URL}/animated/sheets/23_MIlitary_Base_Dormitory_Door_1_32x32.png`,
    frameW: 64,
    frameH: 64,
    frames: 14,
    fps: 10,
    hitboxW: 48,
    hitboxH: 20,
  },
  {
    key: `${MODERN_EXTERIORS_ANIM_PREFIX}military_door_2`,
    label: '军营门 2',
    url: `${MODERN_EXTERIORS_BASE_URL}/animated/sheets/23_MIlitary_Base_Dormitory_Door_2_32x32.png`,
    frameW: 64,
    frameH: 64,
    frames: 14,
    fps: 10,
    hitboxW: 48,
    hitboxH: 20,
  },
  {
    key: `${MODERN_EXTERIORS_ANIM_PREFIX}post_apoc_door`,
    label: '废土房屋门',
    url: `${MODERN_EXTERIORS_BASE_URL}/animated/sheets/Additional_Houses_Door_Post_Apocalyptic_House_32x32.png`,
    frameW: 64,
    frameH: 96,
    frames: 14,
    fps: 10,
    hitboxW: 48,
    hitboxH: 24,
  },
  {
    key: `${MODERN_EXTERIORS_ANIM_PREFIX}camping_lantern`,
    label: '营地提灯',
    url: `${MODERN_EXTERIORS_BASE_URL}/animated/sheets/Camping_Lantern_32x32_1.png`,
    frameW: 64,
    frameH: 96,
    frames: 6,
    fps: 6,
    hitboxW: 16,
    hitboxH: 12,
    isGround: true,
  },
  {
    key: `${MODERN_EXTERIORS_ANIM_PREFIX}hydrant_spray`,
    label: '喷水消防栓',
    url: `${MODERN_EXTERIORS_BASE_URL}/animated/sheets/Firefighter_Fire_Hydrant_1_32x32.png`,
    frameW: 64,
    frameH: 128,
    frames: 9,
    fps: 10,
    hitboxW: 20,
    hitboxH: 16,
    isLowCover: true,
  },
  {
    key: `${MODERN_EXTERIORS_ANIM_PREFIX}windmill_blades`,
    label: '风车扇叶',
    url: `${MODERN_EXTERIORS_BASE_URL}/animated/sheets/Additional_Houses_Wind_Mill_Blades_32x32.png`,
    frameW: 128,
    frameH: 128,
    frames: 4,
    fps: 6,
    hitboxW: 0,
    hitboxH: 0,
    isGround: true,
  },
  {
    key: `${MODERN_EXTERIORS_ANIM_PREFIX}tank_bolt`,
    label: '坦克炮弹',
    url: `${MODERN_EXTERIORS_BASE_URL}/animated/vehicles/Tank_Bolt_Projectile_32x32.png`,
    frameW: 32,
    frameH: 32,
    frames: 4,
    fps: 10,
    hitboxW: 0,
    hitboxH: 0,
    isGround: true,
  },
];

const ANIM_DEF_MAP = new Map(MODERN_EXTERIORS_ANIMATED_PROPS.map((a) => [a.key, a]));

export function isModernExteriorsAnimKey(key: string): boolean {
  return key.startsWith(MODERN_EXTERIORS_ANIM_PREFIX);
}

export function getModernExteriorsAnimDef(key: string): ModernExteriorsAnimDef | undefined {
  return ANIM_DEF_MAP.get(key);
}

export interface ModernExteriorsGroundTileDef {
  key: string;
  label: string;
  src: string;
}

export const MODERN_EXTERIORS_THEMES: { id: string; short: string; label: string }[] = [
  { id: '23_MIlitary_Base_Singles_32x32', short: 'military', label: '军事基地' },
  { id: '2_City_Terrains_Singles_32x32', short: 'city_terrains', label: '城市道路' },
  { id: '3_City_Props_Singles_32x32', short: 'city_props', label: '城市物件' },
  { id: '10_Vehicles_Singles_32x32', short: 'vehicles', label: '载具车辆' },
  { id: '8_Worksite_Singles_32x32', short: 'worksite', label: '工地路障' },
  { id: '1_Terrains_and_Fences_Singles_32x32', short: 'terrains', label: '地形围栏' },
  { id: '4_Generic_Building_Singles_32x32', short: 'buildings', label: '通用建筑' },
  { id: '5_Floor_Modular_Building_Singles_32x32', short: 'modular_building', label: '多层楼房' },
  { id: '11_Camping_Singles_32x32', short: 'camping', label: '营地物资' },
  { id: '12_Hotel_and_Hospital_Singles_32x32', short: 'hospital', label: '医院酒店' },
  { id: '15_Police_Station_Singles_32x32', short: 'police', label: '警察局' },
  { id: '18_Fire_Station_Singles_32x32', short: 'fire_station', label: '消防站' },
  { id: '9_Shopping_Center_and_Markets_Singles_32x32', short: 'market', label: '商场超市' },
  { id: '16_Office_Singles_32x32', short: 'office', label: '写字楼' },
  { id: '13_School_Singles_32x32', short: 'school', label: '学校' },
  { id: '22_Post_Office_Singles_32x32', short: 'post_office', label: '邮局' },
  { id: '6_Garage_Sales_Singles_32x32', short: 'garage_sales', label: '车库杂货' },
  { id: '24_Additional_Houses_Singles_32x32', short: 'houses', label: '老城民居' },
  { id: '17_Garden_Singles_32x32', short: 'garden', label: '树木植被' },
  { id: '19_Graveyard_Singles_32x32', short: 'graveyard', label: '墓地枯树' },
  { id: '20_Subway_and_Train_Station_Singles_32x32', short: 'subway', label: '地铁车站' },
  { id: '7_Villas_Singles_32x32', short: 'villas', label: '别墅' },
  { id: '21_Beach_Singles_32x32', short: 'beach', label: '海滩' },
  { id: '14_Swimming_Pool_Singles_32x32', short: 'pool', label: '泳池' },
];

const SHORT_TO_DIR = new Map(MODERN_EXTERIORS_THEMES.map((t) => [t.short, t.id]));

export function isModernExteriorsKey(key: string): boolean {
  return key.startsWith(MODERN_EXTERIORS_PREFIX);
}

/**
 * Format: me__<short>__<filename without .png>
 */
export function makeModernExteriorsKey(themeShort: string, filename: string): string {
  const stem = filename.toLowerCase().endsWith('.png') ? filename.slice(0, -4) : filename;
  return `${MODERN_EXTERIORS_PREFIX}${themeShort}__${stem}`;
}

export function resolveModernExteriorsUrl(key: string): string | null {
  if (!isModernExteriorsKey(key)) return null;
  const rest = key.slice(MODERN_EXTERIORS_PREFIX.length);
  const sep = rest.indexOf('__');
  if (sep <= 0) return null;
  const short = rest.slice(0, sep);
  const stem = rest.slice(sep + 2);
  const dir = SHORT_TO_DIR.get(short);
  if (!dir || !stem) return null;
  return `${MODERN_EXTERIORS_BASE_URL}/${dir}/${stem}.png`;
}

function meTile(short: string, filename: string, label: string): ModernExteriorsGroundTileDef {
  const key = makeModernExteriorsKey(short, filename);
  return { key, label, src: resolveModernExteriorsUrl(key)! };
}

export const MODERN_EXTERIORS_GROUND_TILES: ModernExteriorsGroundTileDef[] = [
  // 纯灰无白线柏油路面（像素验证 std 最低且 bright=0）
  meTile('city_terrains', 'ME_Singles_City_Terrains_32x32_Asphalt_1_Variation_24.png', 'ME·柏油路 1'),
  meTile('city_terrains', 'ME_Singles_City_Terrains_32x32_Asphalt_1_Variation_26.png', 'ME·柏油路 2'),
  meTile('city_terrains', 'ME_Singles_City_Terrains_32x32_Asphalt_1_Variation_21.png', 'ME·柏油路 3'),
  meTile('city_terrains', 'ME_Singles_City_Terrains_32x32_Asphalt_1_Variation_25.png', 'ME·柏油路 4'),
  // 纯平人行道地砖
  meTile('city_terrains', 'ME_Singles_City_Terrains_32x32_Sidewalk_1_9.png', 'ME·人行道 1'),
  meTile('city_terrains', 'ME_Singles_City_Terrains_32x32_Sidewalk_2_9.png', 'ME·人行道 2'),
  meTile('city_terrains', 'ME_Singles_City_Terrains_32x32_Sidewalk_3_9.png', 'ME·人行道 3'),
  meTile('city_terrains', 'ME_Singles_City_Terrains_32x32_Sidewalk_4_9.png', 'ME·人行道 4'),
  meTile('city_terrains', 'ME_Singles_City_Terrains_32x32_Sidewalk_5_9.png', 'ME·人行道 5'),
  meTile('city_terrains', 'ME_Singles_City_Terrains_32x32_Sidewalk_6_9.png', 'ME·人行道 6'),
  // 纯平草地中心块（Grass_2 无 _22，真实中心块为 _21）
  meTile('terrains', 'ME_Singles_Terrains_and_Fences_32x32_Grass_1_22.png', 'ME·草地 1'),
  meTile('terrains', 'ME_Singles_Terrains_and_Fences_32x32_Grass_2_21.png', 'ME·草地 2'),
  meTile('terrains', 'ME_Singles_Terrains_and_Fences_32x32_Grass_3_22.png', 'ME·草地 3'),
  meTile('terrains', 'ME_Singles_Terrains_and_Fences_32x32_Grass_4_22.png', 'ME·草地 4'),
  // 纯深水 & 纯整块泥土
  meTile('terrains', 'ME_Singles_Terrains_and_Fences_32x32_Deep_Water_1_9.png', 'ME·深水'),
  meTile('terrains', 'ME_Singles_Terrains_and_Fences_32x32_Grass_1_21.png', 'ME·泥土'),
];

const PHRASE_ZH: [RegExp, string][] = [
  [/bus stop sign/gi, '公交站牌'],
  [/bus stop/gi, '公交站'],
  [/first\s*aid\s*kit/gi, '急救箱'],
  [/barbed wire/gi, '铁丝网'],
  [/trash can/gi, '垃圾桶'],
  [/traffic sign/gi, '交通牌'],
  [/traffic light(s)?/gi, '红绿灯'],
  [/military tent/gi, '军用帐篷'],
  [/deep water/gi, '深水'],
  [/see through/gi, '镂空'],
  [/pedestrian barrier/gi, '行人护栏'],
  [/gas station/gi, '加油站'],
  [/fire station/gi, '消防站'],
  [/police station/gi, '警察局'],
  [/post office/gi, '邮局'],
  [/shopping center/gi, '商场'],
  [/swimming pool/gi, '泳池'],
  [/train station/gi, '火车站'],
  [/garage sale(s)?/gi, '杂货摊'],
  [/additional houses/gi, '民居'],
  [/bottom corner/gi, '下角'],
  [/top corner/gi, '上角'],
  [/bottom middle/gi, '下中'],
  [/top middle/gi, '上中'],
  [/middle modular/gi, '中段'],
  [/front side/gi, '正面'],
  [/back side/gi, '背面'],
  [/left side/gi, '左侧'],
  [/right side/gi, '右侧'],
];

const TOKEN_ZH: Record<string, string> = {
  // 常见场景与建筑
  modular: '模块',
  building: '建筑',
  house: '房屋',
  houses: '房屋',
  villa: '别墅',
  villas: '别墅',
  condo: '公寓',
  dormitory: '宿舍',
  terraced: '联排',
  floor: '层',
  wall: '墙体',
  roof: '屋顶',
  door: '门',
  window: '窗',
  shutter: '卷帘门',
  balcony: '阳台',
  stairs: '楼梯',
  entrance: '入口',
  pillar: '柱',
  arch: '拱门',
  tunnel: '隧道',
  station: '车站',
  tower: '塔',
  kiosk: '报刊亭',
  shop: '商店',
  store: '店铺',
  market: '市场',
  mall: '商场',
  bakery: '面包店',
  butchery: '肉铺',
  gym: '健身房',
  police: '警局',
  school: '学校',
  hospital: '医院',
  hotel: '酒店',
  office: '办公楼',
  garage: '车库',
  storage: '仓库',
  greenhouse: '温室',
  pier: '码头',
  pool: '泳池',
  yard: '院子',
  haunted: '鬼屋',
  structure: '结构',
  base: '底座',
  panel: '面板',
  // 地形与道路
  terrain: '地形',
  terrains: '地形',
  sidewalk: '人行道',
  asphalt: '柏油路',
  grass: '草地',
  dirt: '泥土',
  ground: '地面',
  sand: '沙地',
  water: '水面',
  sea: '海面',
  deep: '深',
  rail: '铁轨',
  tile: '地砖',
  street: '街道',
  beach: '海滩',
  rock: '岩石',
  mountain: '山体',
  mountains: '山脉',
  edge: '边缘',
  corner: '转角',
  inner: '内侧',
  external: '外部',
  exterior: '外部',
  interior: '内部',
  variation: '变体',
  // 植物与自然
  tree: '树',
  trees: '树',
  bush: '灌木',
  flower: '花',
  flowers: '花丛',
  flowered: '带花',
  sprout: '嫩芽',
  dead: '枯',
  potted: '盆栽',
  vase: '花盆',
  pot: '盆',
  pumpkin: '南瓜',
  // 军事与工地
  military: '军用',
  barbed: '带刺',
  wire: '铁丝',
  sandbag: '沙袋',
  sandbags: '沙袋',
  tank: '坦克',
  gun: '炮管',
  helicopter: '直升机',
  tent: '帐篷',
  fence: '围栏',
  fenced: '带栏',
  barrier: '路障',
  cone: '路障锥',
  barrel: '铁桶',
  container: '集装箱',
  box: '箱子',
  crate: '木箱',
  pile: '堆',
  ladder: '梯子',
  shovel: '铁锹',
  bucket: '水桶',
  danger: '危险',
  control: '控制',
  unit: '单元',
  support: '支架',
  // 载具
  vehicle: '载具',
  car: '轿车',
  truck: '卡车',
  bus: '巴士',
  train: '列车',
  ambulance: '救护车',
  boat: '小船',
  ship: '轮船',
  cart: '推车',
  // 城市物件
  props: '道具',
  prop: '道具',
  sign: '标志牌',
  traffic: '交通',
  light: '灯',
  lights: '灯组',
  lamp: '路灯',
  pole: '杆',
  post: '柱',
  bench: '长椅',
  seat: '座椅',
  seats: '座椅',
  chair: '椅子',
  table: '桌子',
  trash: '垃圾',
  trashbin: '垃圾桶',
  dumpster: '大垃圾箱',
  can: '桶',
  hydrant: '消防栓',
  mailbox: '邮筒',
  statue: '雕像',
  fountain: '喷泉',
  graffiti: '涂鸦',
  umbrella: '遮阳伞',
  sunbed: '沙滩椅',
  bed: '床',
  stretcher: '担架',
  coffin: '棺材',
  grave: '墓地',
  tombstone: '墓碑',
  cross: '十字',
  picnic: '野餐',
  bottle: '瓶子',
  food: '食物',
  clothes: '衣物',
  price: '价签',
  toy: '玩具',
  music: '音响',
  floating: '浮圈',
  buoy: '浮标',
  shell: '贝壳',
  net: '网',
  pergola: '凉棚',
  watering: '洒水',
  gas: '油气',
  fire: '消防',
  air: '空调',
  bar: '吧台',
  basketball: '篮球',
  // 颜色与材质
  red: '红',
  blue: '蓝',
  green: '绿',
  yellow: '黄',
  orange: '橙',
  pink: '粉',
  black: '黑',
  white: '白',
  grey: '灰',
  gray: '灰',
  brown: '棕',
  cream: '米白',
  wood: '木',
  glass: '玻璃',
  ice: '冰',
  // 方向与尺寸
  left: '左',
  right: '右',
  up: '上',
  down: '下',
  top: '顶',
  bottom: '底',
  front: '正',
  back: '背',
  side: '侧',
  lateral: '侧面',
  frontal: '正面',
  middle: '中',
  horizontal: '横',
  vertical: '竖',
  diagonal: '斜',
  small: '小',
  little: '小',
  tiny: '微型',
  medium: '中',
  big: '大',
  double: '双',
  single: '单',
  two: '双',
  three: '三',
  four: '四',
  // 状态与修饰
  open: '开',
  closed: '关',
  empty: '空',
  full: '满',
  broken: '破损',
  injured: '伤员',
  new: '新',
  modern: '现代',
  mobile: '移动',
  hanging: '悬挂',
  number: '编号',
  arrow: '箭头',
  spot: '点位',
  wait: '等候',
  stop: '停止',
  writing: '文字',
  shadow: '阴影',
  layer: '层',
  binary: '双色',
  vers: '款',
  variant: '变体',
  example: '示例',
  additional: '扩展',
  with: '带',
  bait: '诱饵',
  stage: '阶段',
  // 补齐营地 / 军事 / 载具高频词（含驼峰拆分匹配）
  apples: '苹果',
  apple: '苹果',
  armchair: '扶手椅',
  backpack: '背包',
  ball: '球',
  bunk: '双层',
  locker: '储物柜',
  shelf: '货架',
  whiteboard: '白板',
  blank: '空白',
  paper: '文件',
  camper: '房车',
  dark: '深',
  kit: '箱',
  aid: '急救',
  first: '急',
  stump: '树桩',
  log: '木头',
  logs: '木头',
  firewood: '柴火',
  campfire: '篝火',
  lantern: '提灯',
  torch: '火把',
  sleeping: '睡袋',
  bag: '包',
  mat: '地垫',
  cup: '杯子',
  plate: '盘子',
  pan: '平底锅',
  cooking: '炊具',
  radio: '无线电',
  map: '地图',
  book: '书',
  rope: '绳索',
  axe: '斧头',
  hammer: '铁锤',
  knife: '小刀',
  saw: '锯子',
  wheel: '轮子',
  tire: '轮胎',
  stone: '石块',
  pebble: '鹅卵石',
  branch: '树枝',
  leaf: '树叶',
  berry: '浆果',
  mushroom: '蘑菇',
  cactus: '仙人掌',
  pine: '松树',
  palm: '棕榈树',
  oak: '橡树',
  reeds: '芦苇',
  weed: '杂草',
  desk: '书桌',
  stool: '圆凳',
  sofa: '沙发',
  couch: '沙发',
  clock: '挂钟',
  mirror: '镜子',
  fan: '风扇',
  bike: '自行车',
  bicycle: '自行车',
  motorcycle: '摩托',
  scooter: '滑板车',
  helmet: '头盔',
};

export function formatModernExteriorsLabel(filename: string): string {
  let text = filename
    .replace(/\.png$/i, '')
    .replace(/^ME_Singles_[A-Za-z_]+_32x32_/i, '')
    .replace(/^23_MIlitary_Base_32x32_/i, '')
    .replace(/^\d+_[A-Za-z_]+_32x32_/i, '')
    // 拆分驼峰（如 FirstAidKitDark → First Aid Kit Dark，BunkBed → Bunk Bed）
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/_/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  for (const [re, zh] of PHRASE_ZH) {
    text = text.replace(re, ` ${zh} `);
  }

  const out: string[] = [];
  for (const raw of text.split(/\s+/)) {
    if (!raw) continue;
    if (/^\d+$/.test(raw)) {
      out.push(raw);
      continue;
    }
    const lower = raw.toLowerCase();
    if (TOKEN_ZH[lower]) {
      out.push(TOKEN_ZH[lower]);
    } else if (/[\u4e00-\u9fa5]/.test(raw)) {
      out.push(raw);
    } else {
      out.push(raw);
    }
  }
  return out.join('').replace(/(\d+)/g, ' $1 ').replace(/\s+/g, ' ').trim();
}

let cachedManifest: ModernExteriorsManifest | null = null;
let manifestPromise: Promise<ModernExteriorsManifest | null> | null = null;

export function loadModernExteriorsManifest(): Promise<ModernExteriorsManifest | null> {
  if (cachedManifest) return Promise.resolve(cachedManifest);
  if (manifestPromise) return manifestPromise;
  manifestPromise = fetch(`${MODERN_EXTERIORS_BASE_URL}/manifest.json`)
    .then((res) => (res.ok ? (res.json() as Promise<ModernExteriorsManifest>) : null))
    .then((data) => {
      if (data && Array.isArray(data.themes)) {
        cachedManifest = data;
      }
      return cachedManifest;
    })
    .catch(() => null);
  return manifestPromise;
}

function curated(
  short: string,
  filename: string,
  label: string,
  group: PalettePropDef['group'],
  hitboxW: number,
  hitboxH: number,
  opts?: { isLowCover?: boolean; isGround?: boolean; badge?: string; badgeTone?: PalettePropDef['badgeTone'] }
): PalettePropDef {
  const key = makeModernExteriorsKey(short, filename);
  return {
    key,
    label,
    src: resolveModernExteriorsUrl(key)!,
    hitboxW,
    hitboxH,
    group,
    isLowCover: opts?.isLowCover,
    isGround: opts?.isGround,
    badge: opts?.badge ?? 'ME',
    badgeTone: opts?.badgeTone ?? (opts?.isGround ? 'decor' : opts?.isLowCover ? 'low' : 'cover'),
  };
}

export const MODERN_EXTERIORS_CURATED_PROPS: PalettePropDef[] = [
  curated('military', '23_MIlitary_Base_32x32_Barbed_Wire_1_Horizontal.png', '铁丝网(横)', 'low', 32, 16, { isLowCover: true, badge: '低掩' }),
  curated('military', '23_MIlitary_Base_32x32_Barbed_Wire_1_Vertical.png', '铁丝网(竖)', 'low', 16, 32, { isLowCover: true, badge: '低掩' }),
  curated('military', '23_MIlitary_Base_32x32_Military_Tent_Black.png', '军用帐篷', 'cover', 64, 48, { badge: '高掩' }),
  curated('military', '23_MIlitary_Base_32x32_Brown_Tank_Front_Side.png', '坦克(正)', 'vehicle', 72, 48, { badge: '载具' }),
  curated('military', '23_MIlitary_Base_32x32_Brown_Tank_Back_Side.png', '坦克(背)', 'vehicle', 72, 48, { badge: '载具' }),
  curated('vehicles', 'ME_Singles_Vehicles_32x32_Ambulance_Down_1.png', '救护车(正)', 'vehicle', 52, 44, { badge: '载具' }),
  curated('vehicles', 'ME_Singles_Vehicles_32x32_Ambulance_Left_1.png', '救护车(侧)', 'vehicle', 72, 34, { badge: '载具' }),
  curated('vehicles', 'ME_Singles_Vehicles_32x32_Car_Down_1.png', '轿车(正)', 'vehicle', 44, 40, { badge: '载具' }),
  curated('vehicles', 'ME_Singles_Vehicles_32x32_Car_Left_1.png', '轿车(侧)', 'vehicle', 64, 30, { badge: '载具' }),
  curated('vehicles', 'ME_Singles_Vehicles_32x32_Bus_Down_1.png', '巴士(正)', 'vehicle', 54, 60, { badge: '载具' }),
  curated('city_props', 'ME_Singles_City_Props_32x32_Dumpster_1.png', '大垃圾箱', 'cover', 48, 30, { badge: '高掩' }),
  curated('city_props', 'ME_Singles_City_Props_32x32_Bench_1.png', '公园长椅', 'low', 44, 18, { isLowCover: true, badge: '低掩' }),
  curated('city_props', 'ME_Singles_City_Props_32x32_Barrel_1.png', '铁皮桶', 'barrel', 26, 20, { badge: '桶' }),
  curated('city_props', 'ME_Singles_City_Props_32x32_Hydrant_1.png', '消防栓', 'low', 18, 16, { isLowCover: true, badge: '低掩' }),
  curated('worksite', 'ME_Singles_Worksite_32x32_Cone_1.png', '路障锥', 'decor', 0, 0, { isGround: true, badge: '装饰' }),
  curated('worksite', 'ME_Singles_Worksite_32x32_Sign_1.png', '施工路牌', 'low', 24, 16, { isLowCover: true, badge: '低掩' }),
];

/**
 * Lazy-load any Modern Exteriors texture keys referenced by a map/prefab into Phaser.
 * Calls `onReady` synchronously if all requested keys are already loaded.
 */
export function ensureModernExteriorTexturesLoaded(
  scene: Phaser.Scene,
  keys: Iterable<string>,
  onReady: () => void
): void {
  const missingStatic: { key: string; url: string }[] = [];
  const missingAnims: ModernExteriorsAnimDef[] = [];
  const seen = new Set<string>();
  for (const key of keys) {
    if (!key || seen.has(key)) continue;
    seen.add(key);
    if (isModernExteriorsAnimKey(key)) {
      const def = getModernExteriorsAnimDef(key);
      if (def && !scene.textures.exists(key)) missingAnims.push(def);
      continue;
    }
    if (!isModernExteriorsKey(key)) continue;
    if (scene.textures.exists(key)) continue;
    const url = resolveModernExteriorsUrl(key);
    if (url) missingStatic.push({ key, url });
  }
  if (missingStatic.length === 0 && missingAnims.length === 0) {
    // Ensure loop animations exist even if textures were already cached
    for (const key of seen) {
      const def = getModernExteriorsAnimDef(key);
      if (def && scene.textures.exists(key) && !scene.anims.exists(key)) {
        scene.anims.create({
          key,
          frames: scene.anims.generateFrameNumbers(key, { start: 0, end: def.frames - 1 }),
          frameRate: def.fps,
          repeat: -1,
        });
      }
    }
    onReady();
    return;
  }
  for (const item of missingStatic) {
    scene.load.image(item.key, item.url);
  }
  for (const anim of missingAnims) {
    scene.load.spritesheet(anim.key, anim.url, { frameWidth: anim.frameW, frameHeight: anim.frameH });
  }
  scene.load.once('complete', () => {
    for (const anim of missingAnims) {
      if (scene.textures.exists(anim.key) && !scene.anims.exists(anim.key)) {
        scene.anims.create({
          key: anim.key,
          frames: scene.anims.generateFrameNumbers(anim.key, { start: 0, end: anim.frames - 1 }),
          frameRate: anim.fps,
          repeat: -1,
        });
      }
    }
    onReady();
  });
  scene.load.start();
}
