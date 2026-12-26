# 案例：《拆个毛》（game_chousi → game_chousi_dy）

> 仅作具体例子，用来对照通用原则；参数、坐标、素材名、文案均不可照搬到其他游戏。

## 1. 工程与参数

- 原作 `game_chousi`：Phaser 3.90 + DOM/Canvas 2D 混合界面，运行时 WebAudio 合成音效；19 关 `data/levels.json`（index 13 为 `3-1 甩过按钮`）；竖屏 9:16，设计 720×1280；招牌、毛线、线团为动态绘制元素。
- 转换后 `game_chousi_dy`：
  - `vendor/phaser.esm.min.js`（裁剪版，ESM，`Phaser.CANVAS`）
  - `src/main.js`（流程/输入/action/dy 接入）、`src/scene.js`（视口与合成）、`src/uiCanvas.js`（Canvas UI + hits + 离屏层）、`src/audio.js`（预制 MP3）、`src/save.js`（云存档）
  - `assets/audio/*.mp3` 8 个 44.1 kHz 烘焙音效；`ui/`、`assets/` 贴图与图片；`data/levels.json`
  - `index.html`：`#game > #display`，`touch-action:none`，`background:#000`，`<meta name="openplay-orientation" content="portrait">`
- CLI 1.3.1 结果：`check` 0 error / 26 warning（多为 Phaser 库能力探测），`container.status=passed`、`ready_7001=true`；ZIP 约 6.1 MB，位于 `.douyin-interact-bridge-cli/douyin-interact-content.zip`。

## 2. 适配与输入实现参数

- `scene.js`：`W=720, H=1280`；`view = { dpr, scale, cw, ch, dx, dy }`；`layout()` 按 `#display.getBoundingClientRect()` 宽高 × dpr（clamp 1..2），`scale=min(cw/720,ch/1280)`；`postrender` 黑底 → `setTransform(scale,0,0,scale,dx,dy)` → `drawImage(game.canvas,0,0)` → `ui.draw(out, now)`。
- `main.js` `at(e)`：`cover = innerWidth>0 && r.width>=innerWidth-2 && r.height>=innerHeight-2`；cover 时 `left=top=0`，否则用 `r.left/r.top`；`px=(clientX-left)*display.width/r.width`，`py=(clientY-top)*display.height/r.height`；返回 `[(px-view.dx)/view.scale, (py-view.dy)/view.scale]`。
- 手势：`SLOP=40`；单指 `pid`；`pointerdown` 命中 `ui.hit` 记录 `uiDrag = { act, x, y, down, scroll }`；进度页只有 `y ∈ [150, 1196]` 才起手滚动；移动超 SLOP 取消按钮候选。

## 3. 具体界面案例

### 3.1 暂停面板「回主界面」「先留着」按钮变灰方块
- 原实现：在红色圆角 `btn_wide.png` 上叠 `rgba(120,145,165,.34)` 灰矩形，矩形四角露出圆角外；尺寸错用 380×99。
- 修法：按原作 CSS `filter: hue-rotate(188deg) saturate(.75) brightness(1.05)` 离线预染 `ui/btn_wide_plain.png`（600×186 RGBA，保留圆角透明）；`btnWide(..., { plain: true })` 用该图、字色 `#f7fcff`、描边 `#003a31`；恢复原作 320×99，x=200 居中。
- 通用点对应 `pitfalls.md` C2。

### 3.2 面板与按钮布局（stackPanel）
- `stackPanel`：`gap=28, padT=62, padB=54`，`py=round((1280-ph)/2)`；块高：标题 76、星星 150、目标 `goals.length*54`、抽线文案 62、宽钮 118、圆钮 104。
- 结算 `drawResult`：标题块 → 可选星星/目标 → 抽线长度 → `btnWide(ctx,170,y,380,118,r.next,'next',{size:50})` → 圆钮 `btnRound(ctx,208,y,104,'ic_restart','again')` 与 `btnRound(ctx,408,y,104,'ic_home','title')`。
- 暂停 `drawPause`：宽钮 380×118；`p.inGame` 时追加 320×99 plain「回主界面」。
- 标题页：开始宽钮 `btnWide(ctx,112,748,440,136,'开始拆','start',{size:58})`；左上 `btnRound(ctx,14,14,104,'ic_progress','map')`（并额外 `hits.push({x:14,y:14,w:300,h:104,act:'map'})`）。

### 3.3 标题页动态毛线（程序化绘制）
- 元素：`title_rope.png`（34×141 纹理条）；原 `src/rope.js` 的 Verlet 绳索（44 节、三层描边、沿绳贴纹理）从「毛」字末笔垂入线团；招牌摆动绕顶边中点（新增 `picPivot`），线团旋转 `roll/107`。
- 曾是静态贴图误画成顶部两根竖条导致还原失败。

### 3.4 贴图加载键为空
- 原 bug：`load('panel', null)` / `load('btn_wide', null)` 之类调用导致面板、宽按钮、圆钮底图全丢，只剩文字。修法：`load('panel', panelUrl)`、`load('btn_wide', wideUrl)`。

## 4. 进度页（拆线进度）与转场

- `MAPV = { top: 150, bottom: 1196, pad: 7, innerTop: 157, innerH: 1032 }`；`ROW = 204, TOP = 110`；条目屏幕 y = `innerTop + TOP + i*ROW - scroll`；`scroll ∈ [0, max(0, 内容高 - innerH)]`；手势起手区 `150..1196`。
- `mapLayer()`：720×1032 的离屏层，`k=1.9`（实际 1368×1961），`g.setTransform(w/W, 0, 0, h/innerH, 0, -innerTop*h/innerH)` 内部坐标对齐到视口内容顶，贴回主画布 `(0, top+pad)`。
- 转场 `drawWipe`：幕布高 `Hs = H*1.12`，`stageLayer` 720×1280 @1.5；滑入 260 ms `cubic-bezier(.4,0,.7,1)`、滑出 340 ms `cubic-bezier(.3,0,.2,1)`；`ui.s.wipeT` 记录起点，`ease(p)` 解三次贝塞尔；加载小球滚入同走 `stageLayer`。

## 5. 真机「下一关」命中偏下案例

- 现象：真机结算页「下一关」点本体不触发、要偏按钮下方才中；Feed 与详情入口都有；模拟器自检全过。
- 截图证据（302×552）：游戏内容只在中段 y≈70..627、x≈14..327，上方约 60 px 黑区为宿主状态栏/安全区；红色「下一关」位于截图 y≈382..452、x≈100..245，与设计坐标比例吻合 → 渲染正常、输入换算错位。
- 根因：真机原生 `getBoundingClientRect()` 带系统栏/窗口原点偏移（left/top>0），触摸 `clientX/Y` 原点在视口，`at(e)` 多扣一次 `r.left/r.top`，设计坐标整体偏小（命中区上移）。
- 修法即 `main.js` 的 `cover` 分支（见 §2）；验证：`check` 0 error → `pack` → ZIP 双 DPR 自检 `actions_chousi.json`（DPR1/2）、`actions_home.json`、`actions_map2.json` 全 passed；真机需 `upload` 新包后复测。
- 模拟器实测（dpr2）：`r=(0,0,390,844)`、inner 390×844，`canvas_point (0.5,0.65)` → 设计 (360, 873)。

## 6. 自检 actions 文件实例

- `actions_chousi.json`（5 步：Feed 暂停 `(0.0861,0.0889)` → Feed 接着拆 `(0.5,0.6034)` → 详情拖线团 `(0.7667,0.5776)` drag dx=-40,dy=180 → 详情暂停 → 详情返回 Feed 接着拆）。
- `actions_home.json`（2 步：Feed 暂停 `(0.0861,0.0889)` → 面板「回主界面」`(0.5,0.7195)`）。
- `actions_map2.json`（详情暂停 `(0.0861,0.129)` → 回主界面 `(0.5,0.69)` → 标题页进度 `(0.228, …)` → 等转场 → 列表上滑；含等待/滚动步骤）。
- `actions_res.json` 已作废：它是为调试版强制显示结算面板写的，还原后正常版本不适用。

## 7. 其他记录

- `check` / `pack` 会使 git 里 `.douyin-interact-bridge-cli/build/dy-build-meta.json`、`dy-web-game.js` 与 `douyin-interact-content.zip` 显示 M，属产物同步。
- 真机预览任务示例：`list` 查得旧任务 `7723419334416321280`（《拆个毛》v0.0.2，`published: true`），已投稿无法换包，发布修复版需 `upload --new`。
