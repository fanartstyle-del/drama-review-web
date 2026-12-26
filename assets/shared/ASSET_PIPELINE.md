# 吸血鬼幸存者双引擎（Godot 4 + Bevy）共享资产与热扩展指南

## 1. 目录职责（Single Source of Truth）
- `shared/assets/original/`：保留原 CC0-1.0 图集 `atlas.png`（`320×352`、`32×32` 网格共 104 帧）、`atlas.json` 与 `LICENSE_CC0.txt`。
- `shared/assets/sheets/`：从网页端 v12.7 离线烘焙出的 **标准横向序列帧 SpriteSheet**：
  - `hero_<id>_sheet.png`：`360×40`（9 帧：`0-1` 待机、`2-5` 行走4帧、`6` 施法、`7` 冲刺、`8` 受击）
  - `fx_<key>_sheet.png`：7 套技能特效序列帧（`6` 帧横向图，含精英 Boss 破界光柱 `fx_elite_portal_sheet.png`）
- `shared/assets/custom/`：未来新增角色/怪物/武器/技能特效/BGM 与 SFX 的标准存放区：
  - `characters/`、`weapons/`、`enemies/`、`vfx/`、`audio/`
- `shared/assets/manifest.json`：统一资产清单，Godot 与 Bevy 启动时动态读取。若在 `spriteSheets` 或 `customOverrides` 中为某 `id` 登记了新 PNG 序列帧，两端优先加载自定义序列帧；未覆盖条目自动回退至 `original/atlas.png`。
- `shared/data/*.json`：6 英雄（含签名被动与冲刺说明）、10 武器+超武、10 被动、12 遗物、双向增益/特殊卡、3 地图、24 敌人+18 Boss+4 精英特质、圣殿强化与巴洛克 BGM 序列，双引擎共享同一套数值真相。

## 2. 如何一行命令新增资产并同时生效于 Godot 4 & Bevy
1. 将你的 PNG 横向序列帧（如 9 帧 `40×40` 英雄表 `arca_sheet.png`）放入 `shared/assets/custom/characters/`。
2. 运行：
   ```bash
   node scripts/add_asset.mjs character --id=arca --name="阿卡" --title="业火术士" --weapon=firewand --color="#f97316" --cape="#7c2d12" --sheet=shared/assets/custom/characters/arca_sheet.png --fw=40 --fh=40 --cols=9
   ```
3. 该脚本会自动更新 `shared/data/characters.json`、`shared/assets/manifest.json`，并自动调用 `scripts/sync_shared.sh` 同步到 `godot/shared/` 与 `bevy/assets/shared/`。重启/运行 Godot 或 Bevy 即可看到新资产上线！
