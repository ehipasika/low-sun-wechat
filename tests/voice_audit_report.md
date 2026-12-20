# Voice Audit Report (after_v2)

- Rounds simulated: **30** (997.1s virtual gameplay)
- Total voice plays: **109** | Unique IDs: **94/200** | Repeat plays: **15** | Max single-ID count: **3**
- Driving unique: **64/100** (79 plays) | Replay unique: **30/100** (30 plays)
- Replay completion: completed **30**, interrupted/cut **0**
- Reset lines: **18** plays, **9/10** unique IDs
- Pedestrian/Stall spurious slow-mo count: **0**
- Zero-trigger scenes (0/14): NONE (14/14 covered!)

## Before vs After Comparison

| Metric | Before | After | Delta |
| --- | ---: | ---: | ---: |
| Total plays | 86 | 109 | +23 |
| Unique IDs (/200) | 52 | 94 | +42 |
| Driving unique (/100) | 21 | 64 | +43 |
| Replay unique (/100) | 31 | 30 | -1 |
| Repeat plays | 34 | 15 | -19 |
| Max repeat of any single ID | 14 | 3 | -11 |
| Interrupted replays | 34 | 0 | -34 |
| Reset unique IDs (/10) | 5 | 9 | +4 |
| Zero-trigger scenes | 3 | 0 | -3 |

## Scene Coverage

| Category | Scene | Plays | Unique / Manifest |
| --- | --- | ---: | ---: |
| driving | 猛踩油门/超速 | 19 | 15 / 15 |
| driving | 乱打方向盘/蛇形 | 12 | 12 / 15 |
| driving | 唔睇镜/乱切线 | 8 | 8 / 15 |
| driving | 挂挡/离合/手刹 | 6 | 6 / 15 |
| driving | 沿江路/避让路人 | 6 | 6 / 15 |
| driving | 豪车/违章/交警 | 7 | 7 / 15 |
| driving | 教练崩溃/人身攻击 | 21 | 10 / 10 |
| replay | 冲破石栏跌落珠江 | 5 | 5 / 15 |
| replay | 撞飞路人/单车/道具 | 2 | 2 / 15 |
| replay | 铲入大排档/商铺 | 2 | 2 / 15 |
| replay | 撞毁沿江路地标 | 3 | 3 / 15 |
| replay | 撞烂90年代特色车 | 9 | 9 / 15 |
| replay | 翻滚/解体/爆炸 | 3 | 3 / 15 |
| replay | 车内特写/灵魂出窍 | 6 | 6 / 10 |

## Emotion Coverage

- 暴怒: 30
- 恶毒: 18
- 黑色幽默: 16
- 地狱S级: 16
- 地狱A级: 14
- 无奈: 10
- 绝望: 5

## Trigger Breakdown

- `reset_round`: 18
- `overspeed`: 17
- `replay:crash:撞烂90年代特色车`: 9
- `replay:crash:车内特写/灵魂出窍`: 6
- `steer_river`: 6
- `sidewalk`: 6
- `steer_weave_or_yaw`: 6
- `replay:water:冲破石栏跌落珠江`: 5
- `lane_change`: 4
- `tailgate_traffic`: 4
- `brake_or_stall`: 4
- `junction_speeding`: 3
- `replay:crash:撞毁沿江路地标`: 3
- `center_line`: 3
- `replay:crash:翻滚/解体/爆炸`: 3
- `bp_overload`: 3
- `replay:crash:撞飞路人/单车/道具`: 2
- `cruise_overspeed`: 2
- `replay:crash:铲入大排档/商铺`: 2
- `crawl_or_gear`: 1
- `wrong_way`: 1
- `backfire`: 1

## Top Repeated IDs

- `DRV-092` ×3 (教练崩溃/人身攻击 · 暴怒)
- `DRV-008` ×2 (猛踩油门/超速 · 黑色幽默)
- `DRV-009` ×2 (猛踩油门/超速 · 暴怒)
- `DRV-010` ×2 (猛踩油门/超速 · 恶毒)
- `DRV-015` ×2 (猛踩油门/超速 · 恶毒)
- `DRV-091` ×2 (教练崩溃/人身攻击 · 绝望)
- `DRV-093` ×2 (教练崩溃/人身攻击 · 无奈)
- `DRV-094` ×2 (教练崩溃/人身攻击 · 恶毒)
- `DRV-095` ×2 (教练崩溃/人身攻击 · 黑色幽默)
- `DRV-096` ×2 (教练崩溃/人身攻击 · 暴怒)
- `DRV-097` ×2 (教练崩溃/人身攻击 · 恶毒)
- `DRV-098` ×2 (教练崩溃/人身攻击 · 无奈)
