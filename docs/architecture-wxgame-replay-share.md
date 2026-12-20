# 「文明驾驶.车祸启示录」微信小游戏化与精华慢动作重播分享系统 — 技术架构文档 (v1.0)

> 基于当前 `LowSun_CarAccidentSim`（纯 WebGL2 + 原生 ES Modules + WebAudio + Vercel/Upstash）代码库实测盘点与微信小游戏平台规范编制。

---

## 0. 已确认架构决策（Confirmed Decisions）

| 决策项 | 已拍板方案 | 关键影响与技术收益 |
|---|---|---|
| **目标屏幕方向** | **竖屏锁定（`deviceOrientation: "portrait"`, 9:16）** | 1. 直接复用 [main.js](file:///e:/Game%20Project/LowSun_CarAccidentSim/src/main.js#L529) 与 [crash.js](file:///e:/Game%20Project/LowSun_CarAccidentSim/src/crash.js#L209-L211) 已内置的 `aspect < 1.2` 竖屏 FOV 补偿逻辑；<br>2. 离屏 2D UI 采用 **750px 逻辑基准宽**，显式避让微信右上角胶囊按钮（`wx.getMenuButtonBoundingClientRect()`）与底部安全区；<br>3. 录制的 9:16 竖屏慢镜视频与「1994 事故鉴定海报」无需裁剪旋转，天然契合微信朋友圈与视频号全屏浏览体验，单手握持倾角转向也更符合手机端直觉。 |
| **云端后端与托管** | **微信云开发（CloudBase）** | 1. **免独立服务器域名 ICP 备案**，直接绕开原 [api/scores.js](file:///e:/Game%20Project/LowSun_CarAccidentSim/api/scores.js) 部署在 Vercel 无法加入微信合法域名的阻塞；<br>2. 一站式提供云函数（全球榜 / 分享片单 / 太阳码）、云数据库（`scores` / `replays` 14 天 TTL）、云存储 CDN（托管 23.71 MB 电台音乐与长尾粤语语音）及天然 `openid` 鉴权；<br>3. 无缝联动微信开放数据域实现“微信好友赔偿榜”。 |
| **代码组织策略** | **双端共码 + 平台抽象层（PAL）+ 离屏 2D UI 合成** | 保留现有零框架 3D/物理引擎优势，Web 端继续可运行、可调试，同时通过 `esbuild` 一键产出 `dist/wxgame/`。 |

---

## 1. 文档目标与核心工程预算（硬红线）

本文档定义如何将 `LowSun_CarAccidentSim` 演进为**竖屏微信小游戏**，并深度整合**精华慢动作重播自动存储与微信朋友圈分享系统**。

| 指标维度 | 目标预算值 | 约束来源 / 说明 |
|---|---|---|
| 小游戏主包体积 | **≤ 2.5 MB**（平台硬上限 4 MB） | 预留 1.5 MB 安全余量；主包仅含核心 JS + 基础音效 + UI 纹素 |
| 代码包总体积（含分包） | **≤ 12 MB**（平台硬上限 30 MB） | 23.71 MB 电台与 175+ 条长尾语音全部走 CloudBase 云存储 CDN |
| 冷启动首帧耗时 | **≤ 2.5 s**（中端机 4G/Wi-Fi） | 启动即出 3D 海岸公路实时背景，分包异步预载 |
| 运行时内存占用 | **≤ 320 MB**（iOS 闪退预警 ~450 MB） | 接入 `wx.onMemoryWarning` 自动降档纹理、清空未播视频缓存 |
| 慢镜录制性能 | **≥ 30 FPS**，10s 视频约 **2.0–3.5 MB** | 微信小游戏走 `wx.getGameRecorder()` 硬件编码直出 MP4 |
| 本地片库容量上限 | 最多 **12 条** / **≤ 80 MB** | 沙盒 `USER_DATA_PATH` 上限 200 MB，留足语音与音频缓存空间 |
| 分享可用率 | **100% 终端兜底** | 原生 MP4 相册/好友视频 → 朋友圈卡片 → 1994 鉴定海报（太阳码）三级降级 |

---

## 2. 总体系统架构（双端共码 + 录屏分享一体化）

设计核心：**不拆分两套互相漂移的业务代码**。现有纯逻辑层（道路、刚体碰撞、8 机位相机导演、场景破坏、粤语教练状态机、赔偿计分数据模型）几乎零 DOM 依赖；所有端侧差异收口于 `PAL`，所有原 `index.html` DOM 界面重构为 **750px 逻辑宽离屏 2D Canvas 纹理**，在 WebGL2 终帧输出后叠加。

> **架构级协同红利**：由于字幕、赔偿额、录制角标、1.2s 电影定格尾板均由 `ui_blit.js` 合成进主屏 WebGL 帧缓冲，微信原生 `wx.getGameRecorder()` 录出的视频**天然烧录完整节目包装**，无需消耗额外 CPU/GPU 做二次视频转码合成。

```mermaid
flowchart TD
    subgraph CORE["核心游戏引擎层 (Web / 微信小游戏 100% 共码)"]
        W["world.js 道路与车流"]
        CR["crash.js + crash_phys.js 碰撞与慢镜控制"]
        CC["crash_cam.js 8机位电影导演"]
        CS["casse.js 场景破坏"]
        CO["coach.js 粤语毒舌教练状态机"]
        SC["score.js 赔偿计分与本地排行"]
        GL["glx.js + sh_*.js + carmesh.js + pietons3d.js"]
    end

    subgraph REPLAY["精华慢镜重播与分享子系统"]
        RD["replay_director.js 慢镜触发与高光评分"]
        RV["replay_vault.js 自动片库与LRU配额治理"]
        PS["poster_gen.js 1994竖屏事故鉴定海报"]
        SH["share_hub.js 微信朋友圈四维分享调度"]
    end

    subgraph UI["无 DOM 竖屏 UI 与电影包装层 (750px 基准)"]
        UIC["ui_canvas.js 离屏2D画布 + 胶囊安全区 + 触控热区"]
        UIB["ui_blit.js WebGL2 终帧预乘Alpha叠加"]
    end

    subgraph PAL["平台抽象层 (Platform Abstraction Layer)"]
        PALW["pal_web.js (DOM / IndexedDB / MediaRecorder)"]
        PALX["pal_wx.js (wx.fs / WebAudio / GameRecorder / CloudBase)"]
    end

    subgraph CLOUD["微信云开发 CloudBase (免独立域名备案)"]
        CF["云函数: submitScore / getLeaderboard / createShareReplay / getUnlimitedQR"]
        DB["云数据库: scores / replays (14天TTL)"]
        CDN["云存储CDN: 23.7MB电台 / 长尾语音 / 分享视频"]
        ODC["开放数据域: 微信好友赔偿排行榜"]
    end

    CORE --> UI
    CORE --> REPLAY
    REPLAY --> UI
    UI --> PAL
    REPLAY --> PAL
    CORE --> PAL
    PALX --> CLOUD
```

### 2.1 目标仓库目录结构

```text
LowSun_CarAccidentSim/
├── src/
│   ├── core/                     # 零 DOM 纯逻辑与 WebGL2 核心
│   │   ├── glx.js
│   │   ├── world.js
│   │   ├── meshes.js
│   │   ├── carmesh.js
│   │   ├── pietons3d.js
│   │   ├── crash.js
│   │   ├── crash_phys.js
│   │   ├── crash_cam.js
│   │   ├── casse.js
│   │   ├── coach.js
│   │   ├── score.js
│   │   ├── audio.js
│   │   └── sh_common.js / sh_car.js / sh_carmesh.js / sh_world.js / sh_objects.js / sh_casse.js / sh_fx.js / sh_post.js
│   ├── platform/
│   │   ├── pal.js                # 平台单例入口（构建时 alias 注入）
│   │   ├── pal_web.js            # Web 浏览器适配
│   │   └── pal_wx.js             # 微信小游戏适配
│   ├── ui/
│   │   ├── ui_canvas.js          # 竖屏 750px 离屏 2D 渲染引擎 + 触控热区树
│   │   ├── ui_blit.js            # WebGL2 终帧 UI 纹理叠加 Pass
│   │   ├── view_menu.js          # 主菜单 (01关卡 / 02模式 / 03天梯 / 04事故档案)
│   │   ├── view_hud.js           # 驾驶HUD / 教练字幕 / REC角标 / 1.2s尾板
│   │   └── view_replay.js        # 慢镜回放弹窗 + 朋友圈分享面板
│   ├── replay/
│   │   ├── replay_director.js    # 慢镜状态机 / 抢跑开录 / 高光评分
│   │   ├── replay_vault.js       # 本地 12条/80MB 片库与 LRU 淘汰
│   │   ├── poster_gen.js         # 1994 事故鉴定报告竖版长图生成器
│   │   └── share_hub.js          # 四维分享调度与回流参数解析
│   └── main.js                   # 主循环与管线入口
├── wxgame/                       # 微信小游戏工程模板与云端代码
│   ├── game.json                 # portrait 锁定、分包表、开放数据域
│   ├── project.config.json       # 微信开发者工具配置
│   ├── openDataContext/          # 微信好友排行榜独立上下文
│   └── cloudfunctions/           # submitScore / getLeaderboard / createShareReplay / getUnlimitedQR
├── build/
│   ├── build-wxgame.mjs          # esbuild 打包 + 资产裁剪/分包 + 体积门禁
│   └── compress-assets.mjs       # MP3 重编码 + coupe.glb 网格量化
└── dist/wxgame/                  # 微信开发者工具直接导入的构建产物
```

---

## 3. 平台抽象层（PAL）接口契约

所有宿主 API 严格收口在 `src/platform/pal.js`，严禁核心与 UI 模块直接引用 `window`、`document`、`fetch`、`localStorage` 或 `wx.*`：

| 能力域 | PAL 统一接口 | Web 实现 (`pal_web.js`) | 微信小游戏实现 (`pal_wx.js`) |
|---|---|---|---|
| **主画布** | `createMainCanvas()` | `document.getElementById('c')` | 全局首个 `wx.createCanvas()` |
| **离屏画布** | `createOffscreenCanvas(w, h)` | `document.createElement('canvas')` | 第 2+ 个 `wx.createCanvas()`（自动离屏） |
| **安全区信息** | `getSafeArea()` | `env(safe-area-inset-*)` 计算 | `wx.getWindowInfo()` + `wx.getMenuButtonBoundingClientRect()`（计算胶囊按钮底缘与右缘避让区） |
| **图片加载** | `loadImage(url)` | `new Image()` | `wx.createImage()`（支持分包路径与 `USER_DATA_PATH`） |
| **二进制/JSON** | `loadArrayBuffer(path)` / `loadJSON(path)` | `fetch(path)` | 分包本地走 `fs.readFile`；CDN 资源走 `wx.cloud.downloadFile` + 本地缓存 |
| **实时音频** | `createAudioContext()` | `new AudioContext()` | `wx.createWebAudioContext()` |
| **流式电台** | `createStreamPlayer()` | `new Audio()` | `wx.createInnerAudioContext()`（替代不可用的 `createMediaElementSource`） |
| **输入事件** | `onTouch(cb)` / `onTilt(cb)` / `onKey(cb)` | PointerEvents + `DeviceOrientationEvent` + Keyboard | `wx.onTouchStart/Move/End` + `wx.startAccelerometer({ interval: 'game' })` |
| **轻存储** | `kvGet(k)` / `kvSet(k, v)` | `localStorage` | `wx.getStorageSync` / `wx.setStorageSync` |
| **二进制片库** | `vaultWrite/Read/Delete/Stat` | IndexedDB (`lowsun_replays_v1`) | `wx.getFileSystemManager()` 读写 `${wx.env.USER_DATA_PATH}/replays/` |
| **录屏器** | `getRecorder()` | `captureStream` + `MediaRecorder` | 原生 `wx.getGameRecorder()` |
| **社交分享** | `shareTimeline / shareFriend / saveVideo / savePoster` | Web Share API / 长按图片 | `wx.onShareTimeline` / `wx.shareAppMessage` / `wx.createGameRecorderShareButton` / `wx.saveVideoToPhotosAlbum` / `wx.saveImageToPhotosAlbum` |
| **云端接口** | `cloudCall(name, data)` | `fetch('/api/...')` | `wx.cloud.callFunction({ name, data })` |

---

## 4. 竖屏渲染管线、音频与无 DOM UI 改造

### 4.1 竖屏视口、WebGL2 兼容与分层降级

1. **竖屏 FOV 与构图适配（9:16）**：
   - `wxgame/game.json` 锁定 `"deviceOrientation": "portrait"`。
   - 直接沿用 [main.js](file:///e:/Game%20Project/LowSun_CarAccidentSim/src/main.js#L526-L534) 与 [crash.js](file:///e:/Game%20Project/LowSun_CarAccidentSim/src/crash.js#L205-L212) 针对 `aspect < 1.2` 的竖屏视场补偿；同时将 `menu.js` 右偏展示机位（`applyShowcaseCamera`）微调为**中下方主车仰拍构图**，上方留白给标题与胶囊避让区，下方留白给竖屏菜单刀片按钮。
2. **WebGL2 与 FBO 安全回退**：
   - 全套着色器使用 `#version 300 es`（[sh_common.js](file:///e:/Game%20Project/LowSun_CarAccidentSim/src/sh_common.js#L4)）、`texelFetch` / `RGB16UI`（[pietons3d.js](file:///e:/Game%20Project/LowSun_CarAccidentSim/src/pietons3d.js#L239-L379)）以及 `DEPTH_COMPONENT24` 深度纹理（[glx.js](file:///e:/Game%20Project/LowSun_CarAccidentSim/src/glx.js#L112)）。
   - `game.json` 开启 iOS 高性能模式，确保双端 WebGL2 上下文稳定创建。
   - **景深 FBO 探测回退**：初始化 `makeTarget(gl, w, h, hdrFmt(), 'tex')` 后检测 `T.scene.ok`；若部分安卓 GPU 驱动不支持“浮点缓冲 + 24 位深度纹理”组合，自动降级为 `makeTarget(gl, w, h, ldrFmt, true)`（普通 Renderbuffer 深度）并关闭 `COMPOSITE_FS` 的 `uDof` 散景模糊。
3. **机能分档（基于 `wx.getDeviceBenchmarkInfo()`）**：
   - **高档机（benchmarkLevel ≥ 30）**：`dpr ≤ 2`、`NSDF = 24`、`ENV.size = 128`、景深开启。
   - **中档机（15–29）**：`dpr ≤ 1.5`、`scaleIdx = 2 (0.72)`、`NSDF = 18`、`ENV.size = 64`、景深关闭。
   - **低档机（< 15）**：`dpr = 1`、`scaleIdx = 3 (0.60)`、`NSDF = 12`、`ENV.on = false`、强制 `LDR = true`。

### 4.2 竖屏离屏 2D Canvas UI 引擎（`ui_canvas.js` + `ui_blit.js`）

- **竖屏布局规范（750px 逻辑宽）**：
  - **顶部安全区（`y: 0 ~ capsuleBottom + 12px`）**：避开微信右上角 `···` 胶囊；顶部居中显示缩小版「车祸赔偿款」与连撞倍率，左侧放「主菜单 / 碰撞切换」圆形图标。
  - **中下部字幕区（`y: height - safeBottom - 160px`）**：绘制老广教练粤语字幕条及 `地狱S级 / 地狱A级` 发光徽章，不遮挡路面中心碰撞区。
  - **底部驾驶提示与 Toast 区**：非阻塞展示慢镜自动归档提示与电台曲名。
- **脏标记单纹理上传**：
  - 仅在赔偿数字跳变（10Hz 节流）、字幕变化、录制红点闪烁（2Hz）、菜单翻页时重绘离屏 2D 画布并标记 `uiDirty = true`。
  - 在 [main.js](file:///e:/Game%20Project/LowSun_CarAccidentSim/src/main.js#L917-L920) 的 `FINAL_FS` 输出之后，由 `ui_blit.js` 以预乘 Alpha（`gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)`）绘制 1 个全屏三角形完成叠加。
- **触控热区树与手势穿透**：
  - 绘制按钮时同步写入当帧矩形热区表；`pal.onTouch` 命中热区即截断（并返回按钮 ID），未命中则透传给驾驶控制（单指按住加速 + 左右滑或重力倾角转向；双指按住刹车）。

### 4.3 音频双通道改造（[audio.js](file:///e:/Game%20Project/LowSun_CarAccidentSim/src/audio.js)）

- **通道 A（`wx.createWebAudioContext()`）**：引擎循环、碰撞/玻璃/爆炸音效、慢镜出入音效与老广教练粤语语音，保留现有 `mondeLP / voixIn / comp` 混音拓扑（`audio.js:137` 已对 `createStereoPanner` 做存在性保护，可直接复用）。
- **通道 B（`wx.createInnerAudioContext()`）**：移除不兼容的 `new Audio() + createMediaElementSource`，改为通过 CloudBase 云存储下载并本地缓存电台 MP3（或直链流式播）。慢镜期间同步调节 `innerAudio.playbackRate`（`0.55–1.0`），老广教练发声时将电台 `volume` 衰减至 `0.25` 实现语音闪避。
- **录屏声音捕获**：微信小游戏调用 `wx.getGameRecorder().start({ hookBgm: true })` 会由客户端底层自动混入 `WebAudio` 与 `InnerAudio` 音轨；Web 端继续通过 `comp.connect(ctx.createMediaStreamDestination())` 混音。

---

## 5. 精华慢动作重播与自动存储系统

### 5.1 慢镜录制状态机

```mermaid
stateDiagram-v2
    [*] --> IDLE
    IDLE --> ARMED : "进入车祸模式 且 !menu.isOpen"
    ARMED --> IDLE : "返回主菜单 或 切至绝对安全模式"
    ARMED --> RECORDING : "crash.guette()前瞻 或 slow_enter / cam.on=true"
    RECORDING --> RECORDING : "连环撞击延续 或 coach.isReplayVoiceHolding()==true"
    RECORDING --> OUTRO : "fadePhase>0 或 (cam.on退出且ts>0.85) 或 时长>=13.8s"
    OUTRO --> SCORING : "1.2s 竖屏电影定格尾板渲染结束 (总长<=15s)"
    SCORING --> VAULT_SAVE : "时长>=2.2s 且 highlightScore>=45 (或PB)"
    SCORING --> DISCARD : "时长<2.2s 或 轻微蹭车未达阈值"
    VAULT_SAVE --> ARMED : "异步写入片库 + 弹出左下角非阻塞Toast"
    DISCARD --> ARMED : "清理临时录像文件"
```

### 5.2 现有代码锚点精确集成

| 触发时机 | 现有代码锚点 | 录制系统动作 |
|---|---|---|
| **屏蔽背景演示** | [menu.js](file:///e:/Game%20Project/LowSun_CarAccidentSim/src/menu.js#L187) `menu.isOpen` | 为 `true` 时锁定 `IDLE`，绝不录制主菜单 3D 事故演示 |
| **撞击前瞻抢跑** | [crash.js](file:///e:/Game%20Project/LowSun_CarAccidentSim/src/crash.js#L2123) `guette()` + [crash.js](file:///e:/Game%20Project/LowSun_CarAccidentSim/src/crash.js#L189) `slow_enter` | 撞击前约 0.3–0.4s 抢跑开录，完整留住初次撞击火花与飞车轨迹 |
| **高光事件采样** | [score.js](file:///e:/Game%20Project/LowSun_CarAccidentSim/src/score.js#L39) `impact()`、[crash.js](file:///e:/Game%20Project/LowSun_CarAccidentSim/src/crash.js#L194) `triggerWaterSlow()` | 累计本镜连撞车辆数、翻滚周数、峰值时速、爆炸/落水标志 |
| **教练评级与延展** | [coach.js](file:///e:/Game%20Project/LowSun_CarAccidentSim/src/coach.js#L386-L399) `isReplayVoiceHolding()` | 慢镜自动等粤语点评播完再进 `OUTRO`，并记录 `地狱S级 / 地狱A级` 徽章与台词原文 |
| **关键帧自动抓拍** | 撞击峰值 `sev > maxSev` / 爆炸 / 翻滚最高点 | `canvas.toTempFilePathSync`（单镜限最多 3 帧）截取高清竖屏封面与鉴定海报素材 |
| **1.2s 电影定格尾板** | `OUTRO` 状态（`view_hud.js`） | 末帧暗角定格 + 叠印赔偿总额、撞毁/翻滚数据、老广教练金句、小游戏品牌水印 |
| **防重置截胡快照** | [score.js](file:///e:/Game%20Project/LowSun_CarAccidentSim/src/score.js#L124) `finDePartie()` | 在 `this.total = 0` 清零前通知 `replayDirector.onRoundFinalize(snapshot)` 锁定本局归档状态 |

### 5.3 自动高光评分与去噪阈值

每次慢镜结束按如下公式计算 `highlightScore`，避免轻微擦碰污染片库：

$$\text{highlightScore} = W_{\text{coach}} + 15 \cdot N_{\text{cars}} + 20 \cdot N_{\text{flips}} + 35 \cdot I_{\text{special}} + 10 \cdot \log_{10}(\max(1, \text{Score}_{\text{series}}))$$

- $W_{\text{coach}}$：`地狱S级` = 50，`地狱A级` = 25，其余 = 0；
- $N_{\text{cars}}$：连撞车辆数；$N_{\text{flips}}$：车身翻滚周数；$I_{\text{special}}$：触发爆炸 / 破栏飞江 / 破墙（0 或 1）。
- **准入条件**：`durationMs >= 2200`（规避微信 `GameRecorder` 少于 2 秒的 `22643` 错误码）**且**（`highlightScore >= 45` **或** 刷新个人最高赔偿纪录 PB）。

### 5.4 自动片库治理（`ReplayVault`）与三级硬件降级

- **元数据索引**（存于 `wx.setStorageSync('lowsun.replays.v1')`，媒体文件存于 `${USER_DATA_PATH}/replays/`）：
  - 字段：`id, createdAt, stageId, stageName, durationMs, mediaType ('mp4'|'frames_only'), videoPath, coverPath, keyFramePaths[], sizeBytes, score, carsWrecked, flips, maxSpeedKmh, coachTier, coachQuote, highlightScore, pinned, isPersonalBest, cloudShareId`。
- **LRU + 价值保护淘汰**：
  - 严格限制 **≤ 12 条** 且总大小 **≤ 80 MB**。
  - 超限时跳过 `pinned`（收藏锁定）与 `isPersonalBest`（纪录锁定），优先清理 `highlightScore` 最低且最早的旧片段并同步 `fs.unlink` 释放沙盒空间。
- **三级硬件兼容降级**：
  1. **Tier 1（主流设备）**：`wx.getGameRecorder()` 录制 720×1280 @ 30fps MP4。
  2. **Tier 2（低端机 / 内存告警）**：自动降档至 540×960 @ 24fps 录制。
  3. **Tier 3（不支持 `GameRecorder` 的机型）**：无感切换为 `frames_only` 模式，在撞击、翻滚、爆炸三节点抓拍 3 张高清竖屏 JPG 入库，依然可完整生成「1994 三格连环画事故鉴定海报」发朋友圈。

---

## 6. 微信朋友圈与社交裂变分享系统

### 6.1 四维分享矩阵（竖屏生态全覆盖）

| 分享形态 | 微信原生接口 | 核心体验与优势 | 裂变回流入口 |
|---|---|---|---|
| **① 朋友圈原生短视频** | `wx.saveVideoToPhotosAlbum({ filePath })` | 一键将带粤语原声、字幕与 1.2s 尾板的 9:16 MP4 存相册，玩家直接发朋友圈视频 / 视频号 | 视频结尾 1.2s 品牌水印 + 赔偿账单引导搜索或扫码 |
| **② 1994 事故鉴定海报（主力裂变）** | `poster_gen.js`（750×1334 竖屏长图）+ `wxacode.getUnlimited` 太阳码 → `wx.saveImageToPhotosAlbum` | 100% 机型兼容（含不支持录屏的老机型）；设计为**「1994 广州交警事故认定书 / 保险拒赔通知单」**，含高清撞击帧、红章、赔偿单、教练金句 | 好友在朋友圈长按识别右下角**小游戏太阳码**，直达对应关卡挑战该局赔偿纪录 |
| **③ 微信游戏圈 / 好友视频** | `wx.createGameRecorderShareButton(...)` | 不出微信直接分享录好的精彩慢镜给好友或微信游戏圈（支持 `share.title` 与 `bgm`） | 好友点击视频卡片直接冷启动进游戏 |
| **④ 朋友圈单页卡片 & 好友挑战卡片** | `wx.showShareMenu({ menus: ['shareAppMessage', 'shareTimeline'] })` + `wx.onShareTimeline` / `wx.onShareAppMessage` | 安卓端可直接点右上角“分享到朋友圈”弹出带封面图单页卡片；好友卡片带挑衅文案与战绩封面 | 携带 `query: "stage=haizhu&shareId=xxx"`，点击直入同路段开局 |

> **防踩坑硬约束**：
> - `wx.getGameRecorder()` 相关分享/裁剪及 `saveVideoToPhotosAlbum` 授权必须严格绑定在 **`wx.onTouchEnd` 真实用户手势回调** 内触发，避免 `fail require user interaction`。
> - **严禁诱导分享**：不设“分享朋友圈才能解锁车辆/复活/加倍赔偿”，全部靠名场面炫耀欲驱动自然传播。

### 6.2 分享与好友裂变回流时序

```mermaid
sequenceDiagram
    participant P as "玩家A (竖屏小游戏)"
    participant RD as "ReplayDirector + Vault"
    participant CB as "微信云开发 CloudBase"
    participant WX as "微信朋友圈 / 好友"
    participant F as "好友B (新玩家)"

    P->>RD: "海珠桥连环撞击触发慢镜 (含老广教练S级吐槽)"
    RD->>RD: "抢跑录屏 -> 1.2s定格尾板 -> 评分入库"
    RD-->>P: "左下角Toast提示 + 结算面板展示回看/分享按钮"
    P->>RD: "在触摸结束回调中点击「生成朋友圈鉴定海报」或「保存视频」"
    alt "路径A: 存原生9:16视频发朋友圈"
        RD->>WX: "wx.saveVideoToPhotosAlbum(本地MP4)"
        WX-->>P: "提示已保存相册 -> 跳转微信发朋友圈"
    else "路径B: 1994事故鉴定海报 + 太阳码"
        RD->>CB: "callFunction createShareReplay + getUnlimitedQR(scene='r=shareId')"
        CB-->>RD: "返回 shareId 与太阳码 Buffer"
        RD->>RD: "PosterGen 合成750x1334长图(撞击帧+红章+账单+金句+太阳码)"
        RD->>WX: "wx.saveImageToPhotosAlbum(海报临时路径)"
    end
    P->>WX: "发布到微信朋友圈"
    F->>WX: "刷到朋友圈 -> 长按识别太阳码或点开卡片"
    WX->>F: "冷启动小游戏 (wx.getLaunchOptionsSync 解析 stage 与 shareId)"
    F->>CB: "拉取玩家A战绩与挑衅浮层"
    CB-->>F: "弹出「好友在海珠桥创下-¥482,000，点击应战」-> 一键直入海珠桥关卡"
```

### 6.3 微信云开发（CloudBase）后端架构

替代现有 Vercel [api/scores.js](file:///e:/Game%20Project/LowSun_CarAccidentSim/api/scores.js)：

1. **云数据库集合**：
   - `scores`：`{ _id, _openid, nick, score, cars, stageId, updatedAt }`（按 `score` 降序建索引，服务全球 Top 100；同步写入 `wx.setUserCloudStorage` 供开放数据域渲染微信好友榜）。
   - `replays`：`{ _id, shareId, _openid, stageId, score, carsWrecked, flips, coachTier, coachQuote, coverFileID, expireAt }`（配置云函数定时触发器每日清理 `expireAt < now` 的过期分享单与关联存储）。
2. **云函数清单**：
   - `submitScore`：服务端复核上限（沿用现有 `s > 0 && s <= 60000000`、`c <= 999`、同 `_openid` 60 秒频控）并写入 `scores`。
   - `getLeaderboard`：读取全球前 100 名与玩家当前排名。
   - `createShareReplay`：玩家按需点击海报/链接分享时创建分享快照并生成短 `shareId`，附带 14 天过期时间戳。
   - `getUnlimitedQR`：调用 `openapi.wxacode.getUnlimited` 生成携带 `scene: "r=<shareId>"` 的小游戏太阳码并缓存于云存储，避免重复配额消耗。
3. **云存储 CDN**：托管重编码后的 10 首电台 MP3（约 11 MB）及 176 条长尾粤语语音（约 4.2 MB），客户端命中后缓存在 `USER_DATA_PATH` 实现二次秒播。

---

## 7. 资产瘦身、分包策略与构建门禁

基于对仓库各目录体积的实测扫描（当前总计 ~99.4 MB），执行以下裁剪与分包：

### 7.1 资产处置清单

| 资产来源 | 当前体积 | 处置策略 | 目标归属与体积 |
|---|---:|---|---:|
| `Coach_Sound/lora_weights.safetensors`、备份目录、`test_5/`、`speed_preview/`、`sons/voix/`、`backup_zh_baseline/`、`tests/` | ~53.7 MB | **构建时彻底排除**（非运行时资产） | **0 MB** |
| [src/](file:///e:/Game%20Project/LowSun_CarAccidentSim/src/main.js)（22 个模块 + 新增 UI/Replay/PAL） | 0.85 MB | `esbuild` 单文件打包压缩 + Tree-shaking | **~0.40 MB（主包）** |
| `sons/` 根目录引擎与撞击核心音效 | 1.48 MB | 转单声道 24kHz 48kbps MP3 | **~0.85 MB（主包）** |
| UI 印章/图标预置纹理 + 开放数据域 | — | 精简图集打包 | **~0.25 MB（主包）** |
| `car/coupe.glb` | 4.02 MB | 网格量化/精度压缩至 ≤ 1.5 MB | **~1.50 MB（分包 `pkg_car`）** |
| `persos/`（3D 假人/物件网格与贴图） | 3.95 MB | 贴图分辨率降至 256/512px | **~2.20 MB（分包 `pkg_props`）** |
| `Coach_Sound/voice_lines/`（201 条粤语语音） | 11.46 MB | 重编码 24kHz 48kbps 单声道（总量压至 ~4.8 MB） | **高频 25 条 ~0.65 MB（分包 `pkg_voice`）** + 其余 176 条放 **CloudBase CDN** |
| `sons/radio/`（10 首电台曲目） | 23.71 MB | 压至 64kbps MP3（~11 MB） | **0 MB（全量 CloudBase CDN 流式）** |

**汇总**：**主包约 1.5–2.0 MB**（远低于 4 MB 红线），**代码包总计约 6.5 MB**（远低于 30 MB 红线）。

### 7.2 `wxgame/game.json` 核心配置规划

```json
{
  "deviceOrientation": "portrait",
  "showStatusBar": false,
  "networkTimeout": {
    "request": 10000,
    "downloadFile": 15000
  },
  "openDataContext": "openDataContext",
  "subpackages": [
    { "name": "pkg_car",   "root": "subpackages/car/" },
    { "name": "pkg_props", "root": "subpackages/props/" },
    { "name": "pkg_voice", "root": "subpackages/voice_core/" }
  ]
}
```

- **构建门禁（`build/build-wxgame.mjs`）**：构建完毕自动校验 `dist/wxgame/` 主包与总包大小，若主包 > `3.5 MB` 或总包 > `25 MB` 则强制失败退出。

---

## 8. 游戏内入口与交互流（竖屏黑黄警戒线美学）

1. **慢镜结束非阻塞 Toast**：左下角滑入（3.5s 自动收起），展示 `🎬 已存档「地狱S级」慢镜 · 点击发朋友圈`；不抢占触控转向。
2. **结算面板增强（对应原 `#fin`）**：当本局存在已归档慢镜时，结算卡底部新增双按钮：**「▶ 回看最惨慢镜」** 与 **「发朋友圈鉴定」**，且交互时暂停自动关闭计时。
3. **主菜单新增 `04 事故档案 (REPLAY VAULT)`**：沿用 [menu.js](file:///e:/Game%20Project/LowSun_CarAccidentSim/src/menu.js#L248-L283) 的斜切刀片按钮视觉，展开竖屏档案抽屉：
   - 顶部显示片库空间条（如 `已存 5/12 条 · 14.2 / 80 MB`）；
   - 双列竖屏缩略图卡片，标注 `S/A` 徽章、赔偿额、收藏星标；
   - 点开进入全屏竖屏回放播放器，底部常驻 **「保存 MP4 发朋友圈」「生成 1994 鉴定海报」「发给好友」「收藏 / 删除」**。

---

## 9. 国内小游戏上架合规、版权与变现预留

> 本节为微信小游戏上线**一票否决前置项**，须与开发并行处理：

1. **题材与内容审核整改（`COMPLIANCE_WX_MODE = true`）**：
   - **替换撞人表现**：小游戏端将 [pietons3d.js](file:///e:/Game%20Project/LowSun_CarAccidentSim/src/pietons3d.js) 的路边行人替换为**黄黑碰撞测试假人 / 防撞水马 / 交通锥筒**，避免因“开车撞人/暴力画面”遭人工审核拒审。
   - **安全警示主基调**：强化「文明驾驶 · 交通安全警示实验」定位，文案采用“模拟碰撞定损”“安全实验评估”，确保无真实车牌号与鼓励危险驾驶暗示。
   - **201 条粤语语音全量实听复审**：审核员会实听音频原声（不能仅依赖 [coach.js](file:///e:/Game%20Project/LowSun_CarAccidentSim/src/coach.js#L214) 的字幕 `euphemize` 脱敏），需逐条筛查并替换任何含粤语粗口或敏感表达的语音文件。
2. **非 MIT 原始资产版权清查**：
   - [README.md](file:///e:/Game%20Project/LowSun_CarAccidentSim/README.md#L67) 明确指出 `coupe.glb`、`sons/` 音效与电台音乐不受 MIT 协议覆盖。商业分发、软著申报或开通广告流量主前，必须取得原作者商用授权或替换为自有/CC0/可商用授权素材。
3. **上线资质与流量主预留**：
   - **个人主体（纯广告流量主变现，免版号，禁内购）**：需准备 **软件著作权 / 电子版权认证**（名称须与小游戏全称一致）+ **小程序 ICP 备案**（约 7–20 工作日）+ **《自审自查报告》** + **适龄提示（12+）** + 接入微信防沉迷。
   - **商业化预留（合规非诱导）**：在 `ReplayVault` 导出超清无水印鉴定海报 / 扩展片库容量或碰撞试验重试处预留 `wx.createRewardedVideoAd` 激励视频接口，在结算底部预留 `BannerAd` 接口。

---

## 10. 分阶段实施路线图（M1–M5）

| 里程碑 | 核心交付物 | 验收标准 |
|---|---|---|
| **M1 骨架搭建与资产瘦身** | `pal.js / pal_web.js / pal_wx.js`、`build-wxgame.mjs`、`compress-assets.mjs`、分包裁剪、CloudBase 环境初始化 | Web 版运行零回归；`dist/wxgame/` 主包 ≤ 2.5 MB，在微信开发者工具成功跑出首帧 3D 画面 |
| **M2 竖屏 3D 与真机调优** | 竖屏视角锁定、WebGL2 景深/HDR 自动回退、三档性能分级、音频双通道（WebAudio + InnerAudio）、重力/双指触控 | iOS/Android 真机竖屏稳定 ≥ 30fps，内存峰值 ≤ 320 MB，电台慢镜变速正常 |
| **M3 无 DOM 竖屏 UI 系统** | `ui_canvas.js` + `ui_blit.js` + 主菜单（含 `04 事故档案`）/HUD/字幕/结算单/合规假人切换 | 彻底剥离 DOM，完整走通选关 → 驾驶 → 撞击慢镜 → 字幕 → 结算 → CloudBase 榜单 |
| **M4 慢镜自动存储与朋友圈分享** | `replay_director.js`、`replay_vault.js`、`poster_gen.js`、`share_hub.js`、4 个云函数 + 太阳码生成 | 真机实测：自动抢跑录屏、1.2s 尾板清晰、12 条 LRU 入库、一键存 MP4、生成太阳码鉴定海报并扫码直达同关卡 |
| **M5 合规审查与提审发布** | 粤语原声与资产版权替换、开放数据域好友榜、防沉迷与适龄提示、真机压测 | 通过体验版全量测试与微信官方审核上线 |
