# Tiled 地图与角色接入规范

> [!IMPORTANT]
> **单一事实源原则**：本文档是 Tiled 地图编辑、游戏加载器（[tiledLoader.ts](file:///d:/workProject/pixel-extraction/src/game/map/tiledLoader.ts)）、安全屋（[HideoutScene.ts](file:///d:/workProject/pixel-extraction/src/game/scenes/HideoutScene.ts)）与战局场景（[RaidScene.ts](file:///d:/workProject/pixel-extraction/src/game/scenes/RaidScene.ts)）之间的唯一协议。
> **任何新增的图层名、对象类型（`type`）或自定义属性（`properties`），必须统一在本文档登记并在文末「字段变更记录」追加条目后再接入代码。**

---

## 1. 目录与路径规范

- **地图目录**：`public/assets/map/tiled/<map-id>/<map-id>.tmj`
- **地图格式**：统一导出 Tiled JSON 格式（`.tmj` / `.tsj`），网格固定 **`32×32`**（`tilewidth = 32, tileheight = 32`）。
- **素材根目录**（供 `.tsj` 引用，**必须使用相对路径**）：
  - 室外单图：`../../modern_exteriors/<theme>/...`
  - 室外整表：`../../tilesets/<sheet>.png`
  - 室内单图：`../../modern_interiors/<theme>/...`
  - 办公室单图：`../../modern_office/...`
  - 室内/办公室整表：`../../tilesets_interiors/<sheet>.png`
- **严禁出现本地绝对路径**（如 `D:\...`、`BaiduNetdiskDownload`、`Downloads/`、`Users/`），否则部署到阿里云服务器后会出现地图空白。

---

## 2. 标准图层与属性协议表

> 状态说明：`✅ 已接入` = 当前代码已生效；`🟡 预留规划` = 字段已约定、后续按需开发。

### 2.1 图层约定

| 图层名（大小写不敏感） | Tiled 图层类型 | 状态 | 用途与游戏行为 |
| --- | --- | --- | --- |
| `ground`、`decal`、`林下地表`、`木平台`、`帐内结构` | 图块层 / 对象层 | ✅ 已接入 | 静态背景层，合并烘焙为单张底层贴图（`depth < 0`），性能最佳 |
| `exact_details`、`buildings_obj`、`外围树林`、`帐内陈设`、`营地设施` | 对象层 | ✅ 已接入 | 独立 Y 排序层；每个图块对象按底边 `bottomY` 实时排序。战局中玩家绕到北边且重叠时自动平滑半透明（`alpha → 0.38`） |
| `roof`、`roofs`、`帐篷顶盖` | 对象层 | ✅ 已接入 | 可掀开屋顶层；玩家进入室内区域后平滑淡出至 `alpha = 0`，走出后恢复 `1.0` |
| `帐内透视区域` | 对象层（默认隐藏） | ✅ 已接入 | 配合 `帐篷顶盖` 使用，矩形范围定义触发掀顶的室内空间 |
| `collision`、`colliders`、`solid` | 对象层（默认隐藏） | ✅ 已接入 | 物理空气墙矩形。**只包住脚底底座，不包屋顶**；`HideoutScene` 与 `RaidScene` 均自动创建静态碰撞体 |
| `portals`、`portal`、`doors`、`exits` | 对象层 | ✅ 已接入 | 跨图传送门矩形。推荐只填简短 `name`（如 `east_exit`），跨图连线在游戏内地图编辑器 **`🚪 传送门`** 弹窗下拉配置（存于 `MapDocument.portalLinks`，不修改原 `.tmj`） |
| `功能点位` | 对象层（默认隐藏） | ✅ 已接入 | 安全屋交互点坐标（详见 2.3） |
| `战局点位` | 点对象层（默认隐藏） | ✅ 已接入 | 独立战局按对象名称读取出生点 `player`、撤离点 `exit` 和各类物资容器的位置 |
| `foreground`、`overhead`、`canopy` | 图块层 / 对象层 | ✅ 已接入 | 永远绘制在角色之上的前景遮挡层（如树梢、拱门横梁） |
| `destructibles` | 对象层 | 🟡 预留规划 | 可破坏场景物（红油桶、木箱、玻璃、路障）；加载时跳过烘焙，生成带 `hp` 的独立物理精灵 |
| `farm_plots` | 对象层（默认隐藏） | 🟡 预留规划 | 种田槽位空矩形；农作物数据按时间戳保存在存档/后端，动态渲染生长阶段 |

### 2.2 对象类型（`type`）与自定义属性（`properties`）

| 所属场景 | 字段位置 | 字段名 / 类型 | 状态 | 说明 |
| --- | --- | --- | --- | --- |
| 空气墙 (`collision`) | `properties` | `blockBullets: bool` | ✅ 已接入 | 默认 `true`（挡人且挡子弹）；铁丝网设为 `false`（挡人不挡子弹） |
| Y 排序对象 | `properties` | `sortOffset: number` | ✅ 已接入 | 微调对象 `depth = bottomY + sortOffset` 排序偏移 |
| 场景物件 | `properties` | `lootable: bool` | ✅ 已接入 | 固定障碍物设为 `false`，避免玩家拾取外观后留下碰撞 |
| 屋顶对象 | `properties` | `roof: bool` | ✅ 已接入 | 在任意对象层将单个对象标记为可掀开屋顶（等同于放在 `roofs` 层） |
| 掀顶触发区 | `type` | `roofTrigger` | ✅ 已接入 | 标在 `帐内透视区域` 矩形上，标识室内透视触发范围 |
| 掀顶触发区 | `properties` | `roofLayer: string` | ✅ 已接入 | 关联要掀开的屋顶图层名（如 `"帐篷顶盖"`） |
| 传送门 (`portals`) | `properties` | `targetMap: string` | ✅ 已接入（兜底） | 目标 `.tmj` 路径；优先使用编辑器 `portalLinks` 配置 |
| 传送门 (`portals`) | `properties` | `targetSpawn: string` | ✅ 已接入（兜底） | 目标图内的落点门名称（同义别名 `targetPortal`） |
| 传送门 (`portals`) | `properties` | `trigger: string` | ✅ 已接入（兜底） | `"interact"`（按 `E` 进门，默认）或 `"touch"`（踩到自动切图） |
| 安全屋点位 | `targetObject: object` | ✅ 已接入 | 可选，引用同图设施的图块对象。描边和名称跟随该物件，交互距离按点位计算，该物件不参与地面直拾 |
| 安全屋陈设 | `seat: bool` | ✅ 已接入 | 为长凳生成朝下座位，坐标为图块底边中点上方 15 像素；拾取成功后座位随之移除 |
| 安全屋点位 | `properties` | `stationId: string` | ✅ 已接入 | 见 2.3 功能点位 ID 枚举 |
| 可破坏物 (`destructibles`) | `properties` | `hp: int` | 🟡 预留规划 | 物体生命值，归零后移除碰撞并播放碎裂/爆炸 |
| 可破坏物 (`destructibles`) | `properties` | `explode: bool` | 🟡 预留规划 | 是否爆炸并伤害周围单位（如红油桶） |
| 可破坏物 (`destructibles`) | `properties` | `drop: string` | 🟡 预留规划 | 破坏后掉落表/物品 ID |
| 农田槽位 (`farm_plots`) | `properties` | `plotId: string` | 🟡 预留规划 | 唯一地块 ID，对应存档中的种植状态与时间戳 |

### 2.3 安全屋 `功能点位` 现有 `stationId` 枚举

| `stationId` | 中文名 | 用途 |
| --- | --- | --- |
| `stash` | 特勤仓库 | 打开仓库与整备界面 |
| `recruit` | 干员档案 | 干员招募与切换 |
| `wardrobe` | 营地换装柜 | 打开角色换装界面 |
| `squad` | 组队电台 | 好友联机与小队 |
| `safebox` | 安全箱 | 安全箱扩容 |
| `upgrade` | 改枪工作台 | （已从安全屋移除，见变更记录） |
| `trader` | 黑市商人 | 黑市军火交易（游戏内自动生成 `npc_trader.png` 站立 NPC） |
| `trophy` | 收藏展柜 | 战利品收藏室 |
| `deploy` | 战区出发 | 打开模式/地图部署弹窗 |

---

双晶潮桥复用 `战局点位` 点对象。`player`、`rival` 是西、东玩家出生点，`westWave`、`eastWave` 是兵线起点，`westCore`、`eastCore` 是两端水晶受击位置。水面矩形沿可见岸线放置，并设置 `blockBullets = false`。

## 3. LimeZu 角色与 NPC 精灵表规范

- **统一规格**：`768×192` PNG（24 列 × 3 行，单帧 **`32×64`**），存放于 `public/assets/characters/limezu/`。
- **命名约定**：纹理 key 必须以 **`limezu_`** 开头，[CharacterRig.ts](file:///d:/workProject/pixel-extraction/src/game/entities/CharacterRig.ts) 与 [HideoutScene.ts](file:///d:/workProject/pixel-extraction/src/game/scenes/HideoutScene.ts) 会自动启用四方向动画并隐藏旧版叠穿护甲/头盔。
- **帧号速查**：
  - 静止站立（第 0 行）：`0` 右、`1` 上、`2` 左、`3` 下
  - 待机呼吸（第 1 行）：`24..29` 右、`30..35` 上、`36..41` 左、`42..47` 下
  - 行走循环（第 2 行）：`48..53` 右、`54..59` 上、`60..65` 左、`66..71` 下
- **UI 纸娃娃立绘**：`96×96` 透明单帧正面 PNG（如 `stand_scout_1.png`），供标题页、仓库、背包和小队面板使用。

---

## 4. 新增/修改地图自检清单

1. **检查路径**：`.tsj` / `.tmj` 中不包含 `BaiduNetdiskDownload`、`Downloads/`、`D:\` 等本地路径。
2. **检查碰撞**：`collision` 矩形只包住建筑/车辆/树木底座，不包屋顶；铁丝网设为 `blockBullets = false`。
3. **检查层级**：需要前后遮挡或掀顶的物件放入对象层，静态地面留在 `ground` / `decal`。
4. **注册入口**：如果是独立可玩小图，添加到 [tiledLoader.ts](file:///d:/workProject/pixel-extraction/src/game/map/tiledLoader.ts) 的 `STANDALONE_TILED_MAPS`。
5. **浏览器实测**：进图确认画面锐利（整数倍率缩放）、碰撞阻挡正常、掀顶/传送正常、控制台 `0` 报错。

---

## 5. 字段变更记录

> 每次新增/修改/废弃图层名、`type` 或 `properties` 字段时，在此追加一行记录。

| 日期 | 变更类型 | 字段 / 图层 | 说明 |
| --- | --- | --- | --- |
| 2027-01-02 | 补录 | `战局点位`、`lootable` | 林间空地复用现有战局点位和固定障碍物拾取规则 |
| 2026-12-31 | 初始化 | 全量现有协议 + 预留 `destructibles` / `farm_plots` | 建立统一规范文档，覆盖现有安全屋、战局、`collision`、`roofs`、`portals`、`功能点位` 与 LimeZu 角色规范 |
| 2026-12-31 | 移除 | `stationId = "upgrade"` | 从安全屋 `HideoutScene` 与 `HideoutHubHud` 中移除改枪工作台/武器升级模块 |
| 2026-12-31 | 新增 | `wind` (bool) / `windStrength` (number) | 物件可选自定义属性：控制是否随天气风速摇摆（默认自动匹配 `外围树林`/`植被`/`foliage` 图层或树/花/草名称）与摆幅倍率（默认 `1`） |
| 2026-12-31 | 新增 | `lights` 对象层（`color` / `radius` / `intensity` / `flicker` / `indoor`） | 可选灯光点位层：Tiled 仅标位置与参数，Phaser 在黄昏/夜晚/雷暴自动挖洞照亮并叠加暖色光晕（`indoor=true` 仅在揭顶后亮起） |
| 2026-12-31 | 新增 | `stationId = "wardrobe"` | 安全屋大帐篷储物柜前新增「换装柜」交互点，使用原生 LimeZu `32×64` 分层实时合成角色外观 |
| 2026-12-31 | 新增 | `lootable` (bool) / `itemName` (string) / `value` (number) / `rarity` (string) | 地图物件直拾收藏品属性：走近亮 `1px` 白色外描边，按 `E` 后物件从地图消失并直接进入 `1×1` 口袋/仓库（复用同一张 LimeZu PNG 作为背包图标） |

| 本次更新 | 新增 | `targetObject` / `seat` | 换装柜、出发车直接引用地图物件，长凳座位随物件生命周期更新 |
