# 《无限地牢》项目交接文档（HANDOVER）

> 更新时间：2026-12-31  
> 用途：在另一台电脑拉取仓库后，新开对话直接让 AI 阅读本文件（例如：「先读 `docs/HANDOVER.md` 了解当前进度」）即可无缝接手开发。

---

## 1. 项目概览

- **项目名称**：《无限地牢》（`pixel-extraction`）
- **核心玩法**：穿越任意故事/地图，搜刮 → 战斗 → 撤离；安全屋与副本统一使用 LimeZu 像素风格与 Tiled `.tmj` 地图。
- **技术栈**：Vite + TypeScript + Vue 3 (Pinia) + Phaser 3.87.0 + Node.js 22 (`node:sqlite` + `ws`)
- **本地启动**：
  ```bash
  npm run dev:all
  ```
  - 前端：`http://localhost:5178`
  - 后端：`http://localhost:3001`（SQLite 数据库 `server/game.db`）
- **仓库地址**：`paomian320-sudo/pixel-extraction`（推送 `main` 分支会触发 GitHub Actions 自动部署）

---

## 2. 按键与交互规范（重要约定）

| 按键 | 功能 | 说明 |
| :--- | :--- | :--- |
| `WASD` / 方向键 | 移动 | — |
| `E` | 交互 | 打开安全屋设施（特勤仓库、换装柜、异世界专精、安全箱、战区出发等）、**与黑市商人对话/接委托（RPG 对话框）**、提起/放下露营提灯、开关篝火、开关门、搜刮箱子 |
| `F` | 拾取 / 交易 | **靠近黑市商人时按 `F` 直接打开交易商店**；其他位置**仅在收起武器（空手）状态下生效**，拾取后**严格按 `随身口袋 → 战术背包 → 安全箱` 顺序收纳** |
| `X` | 拔/收枪 | **拔枪（战斗视角）→ 屏幕拉远**；**收枪（探索/搜刮视角）→ 屏幕拉近** |
| `L` | 战术手电 | 开关手电光锥 |
| `Tab` | 个人装备 | 安全屋内按 `Tab` 打开左侧 **`304px` 窄栏「个人装备 // GEAR」**；**只有与帐篷内「特勤仓库」按 `E` 互动才打开完整 `10×8` 仓库** |
| `F8` | 切换时段 | 早上 / 中午 / 黄昏 / 夜晚 |
| `F9` | 切换天气 | 晴 / 降雨 / 雷暴 / 浓雾 / 飘雪 |

> 任何新增的 Tiled 图层名、对象 `type` 或自定义 `properties`，均需同步记录到 [`docs/TILED_MAP_SPEC.md`](./TILED_MAP_SPEC.md)。
>
> **UI 铁律**：所有弹窗（Modal / Tab 切换面板）在切换标签、魂核/物品或动态内容时，**禁止突然变大变小**；外框需保持稳定尺寸，变化内容在内部滚动（已同步写入根目录 [`AGENTS.md`](../AGENTS.md)）。

---

## 3. 最近已完成的主要改动

### 3.1 近期已提交（`5f34e00` / `f96ed80` / `f4d4058`）
- 天气系统（纯视觉 + 室内弱化 + 雷雨音效）、WebGL 树冠风摆着色器（`WindSwayPipeline`）、基于真实灯具的动态光影系统（无玩家光环/无商人假灯）。
- 安全屋可交互黄铜提灯（`E` 提起/放下）、可交互 6 帧篝火（`E` 开关，雨天不可点燃）。
- 营地换装柜（36 张 LimeZu `768×192` 换装图层 + `WardrobeModal.vue`）、异世界人物专精（取消旧干员选择 UI，保留换装外观）。
- `10×8` 紧凑格子仓库。
- 53 件透明背景 LimeZu 收藏品（`docs/COLLECTIBLES_CATALOG.md` + `public/collectibles-showcase.html`）+ 内置「收藏品图鉴 (873)」选择器。
- PixelGuns 武器升级（移除弹弓、接入 15 把右向 `96×96` 透明底武器贴图，补充 `Glock / Deagle / Revolver / Vector / SPAS-12 / M79`，黑市商人同步更新）。
- 黑市商人 NPC 对话任务系统。

### 3.2 本次提交新增改动
1. **「场景本身就是物资」通用直拾系统**
   - `src/data/items.ts`：新增 `makeStablePropDefId(iconUrl)`（改用 PNG 文件名生成全局稳定 ID，避免跨图 `gid` 冲突）与 `ensureDynamicPropItemDef(...)`，并将动态物件定义持久化到 `localStorage`（`infinite_dungeon_dynamic_props_v1`），保证刷新、切图、撤离、丢弃后始终是同一件物品。
   - `src/game/map/tiledLoader.ts`：修复 `getTiledObjectImageUrl` 路径解析，更新共用 `resolveTiledPickup()` 使用稳定 ID；收紧 `NON_PICKUP_FILE_RE` 排除 `trash_pile / cardboard_trash / scrap_metal / danger_sign / junk / broken_ladder / debris / rubble`（废车场可直拾物件从 `114` 精简为 `61` 个）。
   - `src/config/runtimeConfig.ts`：保护 `collectible_` 与 `prop_` 前缀不被旧 `customConfig.json` 删除。
   - `src/game/scenes/HideoutScene.ts`：接入 `帐内陈设 / 营地设施` 物件直拾 + 拾取后动态移除重叠碰撞体（不留空气墙）。
   - `src/game/scenes/RaidScene.ts`：彻底不再用 `loot_bag` 物资袋替换 Tiled 原图物件；保留原始 `objCanvas` 贴图，空手靠近显示白框与 `[F]` 直拾；`spawnGroundItemSprite()` 缺纹理时懒加载原图 PNG，丢弃不再变成物资袋。
2. **个人装备弹窗与仓库彻底分离 + 拖出丢地面**
   - `src/components/HideoutHubHud.vue`：`Tab` 与右上角按钮改为 **`[TAB] 装备`**，打开 `gearOnly` 个人装备弹窗；隐藏打开时的左上重叠状态胶囊。
   - `src/components/HideoutScreen.vue`：
     - `个人装备 // GEAR` 收窄为 **`304px` 靠左停靠**，取消右侧模糊遮罩，高度自适应，去掉顶部 `[ESC] 返回安全屋` 与底部 `DEPLOY // 选择模式出发` 按钮。
     - 修复 `.slot-img` 缺少 `pointer-events: none; -webkit-user-drag: none;` 导致无法拖出装备槽的问题；`.ground-drop-zone` 覆盖面板右侧与底部全部空白地面。
   - `src/core/gameStore.ts`：`dropEquippedSlot` 与 `dropCarriedItem` 增加 `allowOutsideRaid` 支持，允许在安全屋内丢弃并自动保存。
3. **丢弃物贴地 & 防止误拔枪 & 拔收枪视角反转**
   - `src/game/scenes/HideoutScene.ts`：`addGroundPickup()` 自动扫描 PNG 底部透明留白 `bottomPad` 并下移贴图与描边，消除武器等贴图悬空问题；`hideout:paused` 与 `player:drop-item` 时重置残留左键状态并加短保护期 `pointerGuardUntil`，避免丢弃后误触发拔枪/开火。
   - `src/game/scenes/RaidScene.ts`：去掉地面掉落物的半空起始与 `Bounce.Out` 弹跳；反转拔/收枪缩放方向（**掏出武器 → `0.88×` 拉远**，**收枪 → `1.0×` 拉近**），新增 `syncTodOverlaySize()` 在缩放动画每帧同步暗色/环境光/暗角遮罩尺寸，消除四周漏边。
   - `src/game/scenes/HideoutScene.ts`：同步反转安全屋拔/收枪缩放（**掏出武器 → `1.0×` 拉远**，**收枪 → `1.15×` 拉近**）。
4. **旧素材与死引用清理（29 个文件，202.44 KB）**
   - 删除 `public/assets/weapons/demo_pack_preview/`、`weapon_slingshot.png`、旧版玩家贴图（`operator_base_sheet.png`、`operator_genzi_sheet.png`、`operator_default_avatar.png`、`operator_genzi_avatar.png`、`player.png`）以及一次性预览 HTML（保留 `public/collectibles-showcase.html`）。
   - `BootScene.ts`、`HideoutScene.ts`、`CharacterRig.ts` 兜底贴图统一切至 `limezu_scout_1`；`soundEngine.ts` 移除 `weapon_slingshot` 分支并补充 `weapon_vector`。
   - 保留仍在引用中的 `public/assets/map/tilesets*`、`containers/`、`gear/` 以及暂未替换的旧敌兵 `public/assets/sprites/`。

---

## 4. 已知既有问题（非本次引入）

- `npx vue-tsc --noEmit` 目前仅剩 2 处既有无关报错：
  1. `src/components/HideoutScreen.vue(72,7)`: `showcaseOpen` 声明未使用。
  2. `src/components/InventoryModal.vue(177,13)`: `Property 'moveGridItem' does not exist`。

---

## 5. 后续建议方向

- 实测核对拔枪状态下各把新 PixelGuns 武器与人物手部的贴合位置。
- 按需补充废车拆解场等地图内常见物件的中文译名映射。
- 规划是否将 `public/assets/sprites/` 中的旧废土敌兵动画替换为 LimeZu / 统一像素风格素材。
- 如需清理 `HideoutScreen.vue` 中的未使用 `showcaseOpen` 和 `InventoryModal.vue` 的 `moveGridItem` 调用，可顺手修复以实现 `vue-tsc --noEmit` 0 报错。
