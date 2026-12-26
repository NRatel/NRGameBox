# 通用踩坑库（现象 → 根因 → 修法 → 验证）

按类别归纳的通用问题与处理方式。具体案例里的数值、素材名与坐标见 `case-game_chousi.md`，不要照搬。

---

## A. 打包 / 平台策略

### A1. `common.runtime-audio`：包内出现 WebAudio 合成/空间音频 API（阻断）
- **现象**：`pack` 退出码 5，报 `common.runtime-audio`，引擎/库自带的音频节点创建函数也算。
- **根因**：平台运行环境不支持 WebAudio 实时合成，音频只能走预制资源播放；静态扫描会命中未调用代码。
- **修法**：① 运行时合成的音效离线烘焙为 44.1 kHz MP3，播放器改成纯预制播放（`new Audio(url)`，首次 `pointerdown` 里 `play()` 解锁）；② 裁剪引擎/库内未使用的 WebAudio 空间音频、视频 polyfill、麦克风、振动、`window.hasOwnProperty`、混合模式特性检测等代码。
- **验证**：`pack` 退出码 0，错误消失。

### A2. `canvas2d.unsupported-member`：用了 `ctx.clip` / `isPointInPath` / `isPointInStroke`
- **现象**：`check` 报 `canvas2d.unsupported-member`，`pack` 失败。
- **根因**：平台 Canvas 2D 策略禁用这些成员（混合模式/高级能力同样受限）。
- **修法**：裁切全部改为画进普通离屏 canvas 再 `drawImage` 贴回（pipeline §6）；渐隐/叠色只用 `globalAlpha`；不要用 `multiply` 等高级混合模式。
- **验证**：`check` 0 error。

### A3. `canvas2d.unsupported-advanced-blend-mode`
- **现象**：报错提示 bundle 里含 `multiply` 等混合模式。
- **修法**：去掉源码/库中的混合模式用法或特性检测字符串；业务层改用普通叠色 + `globalAlpha`。

### A4. 编译报 `Expected identifier but found "enum"`（引擎 ESM 版常见）
- **根因**：平台转译器把对象字面量的 `enum` 键当保留字。
- **修法**：改为 `{ "enum": ... }` / `obj["enum"]`；若引擎提供 UMD/ESM 多版本，注意 UMD 依赖全局 `window`，ESM 更可控。

### A5. `package.feed-ready-missing`：缺首屏就绪信号
- **修法**：入口最早处 `dy.deferFeedReady()`，首屏可交互/资源就绪后完成；确认 `pack` 结果 `container.ready_7001=true`、`feed_frames` 有值。

### A6. 打包成功但真机不可玩：大量 `h5.dom-content` / `h5.dom-text` / `h5.dom-size` / `storage` warning
- **根因**：平台虚拟 DOM 不执行真实浏览器布局，原 DOM 界面、布局依赖、`localStorage` 都不可用。
- **修法**：DOM 界面全迁 Canvas 2D；存档改 SDK 云存档；去掉依赖布局的动态判断。
- **验证**：业务 DOM/存储 warning 清零（引擎库能力探测 warning 属正常，需向用户逐条说明）。

### A7. `pack` / `preview` 报“源码新于已编译产物”
- **根因**：改了 `src/` 未重新 `check`（编译发生在 `check`）。
- **修法**：固定顺序 `check` → `pack` / `preview`；`build/` 下文件被改写是重建所致，随 CLI 同步即可。

### A8. `preview` 同时传 `--scene` 与 `--actions` 报错
- **修法**：带 `--actions` 时去掉 `--scene`；场景在 actions 步骤的 `"scene"` 字段里声明。

---

## B. 显示与视口适配

### B1. 画面被拉伸 / 压扁 / 圆变椭圆
- **根因**：上屏 canvas 写死设计尺寸并被 CSS 拉伸；或引擎自动缩放模式在虚拟 DOM 下不生效。
- **修法**：上屏画布像素 = 视口 CSS 尺寸 × dpr（clamp 1..2），引擎用固定设计分辨率离屏渲染，`postrender` 里按 `scale=min(cw/W,ch/H)` + 居中偏移手动合成；背景黑底铺满。详见 pipeline §3。
- **验证**：圆形元素为正圆；长屏左右贴边上下黑边，宽屏上下贴边左右黑边。平台尺寸上报可能不是 9:16，以设计 9:16 为基准做 contain。

### B2. 长屏/宽屏黑边方向或比例反了
- **修法**：`scale = min(cw/W, ch/H)`；黑边永远出现在“多出来的那一边”（长屏在上下，宽屏在左右），不要用 `max` 或颠倒宽高。

### B3. 滚动列表/进度类页面内容溢出到标题栏、底栏
- **根因**：把列表内容坐标直接当屏幕坐标（漏加列表视口顶部偏移），且未裁切。
- **修法**：按原作 DOM 化容器的 border-box / padding / border 推导视口几何（`viewTop/viewBottom/innerTop/innerH`）；条目屏幕 y 加视口偏移；内容画进该视口尺寸的离屏层再贴回；滚动手势只允许在列表视口内起手；`maxScroll` 按内容总高 − `innerH` 计算。案例数值见 `case-game_chousi.md`。

### B4. 遮罩/转场/加载动画溢出黑边或盖住宿主顶栏/底栏
- **根因**：为滑出效果刻意放大尺寸的遮罩/动画直接画在设计坐标系里，9:16 之外就是黑边和宿主安全区；也常缺过渡动画。
- **修法**：遮罩/动画画进 `W×H` 舞台离屏层裁掉溢出再贴回；按原作 CSS 补缓动函数与时长（不要瞬间显隐）。

### B5. UI 元素还原后遮挡、重叠、间距不对
- **修法**：面板统一用内容块纵向堆叠动态布局，不写死绝对坐标；对照原作渲染结果与截图逐项校对。

---

## C. 界面还原

### C1. 面板/按钮贴图丢失，只剩文字
- **根因**：素材加载传了 `null`/错误键名，或加载键与绘制时读取键不一致。
- **修法**：逐一核对 `load(key, url)` 与读取键；启动阶段打印缺失素材，或本地渲染同一组件排查。

### C2. CSS filter / 叠层变体的按钮与描边还原错误（如露出方块、尺寸错）
- **根因**：直接用半透明矩形/色块叠在带圆角/透明边的素材上，四角会露出底；尺寸/圆角未按原作 CSS。
- **修法**：凡是原作靠 `filter`、`opacity`、混合色变的按钮态，离线预染为独立 PNG 素材（保留透明圆角），绘制时换图并同步调整文字色/描边色；宽高、圆角严格按原作 CSS 换算到设计坐标。
- **验证**：与原作截图并排比对圆角、描边、文字对比度。

### C3. 程序化动态元素还原不对（绳索、粒子、物理摆动、动态连接线等）
- **根因**：只放了静态贴图或简化近似，未移植原作运行时绘制的物理/动画逻辑；或原点、旋转轴、层级与原文不一致。
- **修法**：对照原作源码移植该绘制/物理模块（如 Verlet、弹簧、粒子），并逐项核对：锚点/旋转轴（中心 vs 顶边中点）、层级前后、驱动量（滚动/时间/速度）。
- **验证**：连续截取动画多帧或比对原版动态效果。案例见 `case-game_chousi.md`。

### C4. 面板尺寸、按钮间距与原作比例失调
- **修法**：按原作 DOM/CSS 量取块高、间距、内边距，用统一的堆叠布局常量管理；只把本游戏数值留在案例文件，不要搬进通用规范。

---

## D. 输入与真机

### D1. 真机按钮命中整体偏移（点本体不中、要偏某方向才触发）
- **现象**：模拟器自检全通过；真机上点按钮无反应、必须偏向一侧才触发；所有界面共用同一换算时全局都存在（部分按钮因留白大不易察觉）。
- **根因**：真机适配层把上屏 canvas 的 `getBoundingClientRect()` 替换为原生矩形（带系统栏/窗口原点偏移，`left/top>0`，宽高≈视口），而宿主触摸/指针事件的 `clientX/Y` 以游戏视口左上角为原点。换算时先扣 `r.left/r.top` 又用 `r.width/r.height` 归一化，等于把原点偏移多减一次，设计坐标整体偏移，命中区相对画面错位（渲染正常）。
- **修法**：画布 `fixed; inset:0` 铺满视口时（`r.width >= innerWidth-2 && r.height >= innerHeight-2`），原点取视口左上角、不减 `r.left/r.top`；画布确实小于视口（嵌在容器里）才扣。归一化分母仍用 `r.width/r.height`（`innerHeight` 可能与画布高度不一致）。
- **排查证据**：量真机截图——若内容画面位置比例与设计坐标吻合、只有命中偏移，则是输入换算问题；若画面本身错位/变形则是渲染适配问题。
- **验证局限**：模拟器 rect 恒为 `(0,0,w,h)`，无法复现，必须真机复测且重新 `upload` 新包。
- **通用教训**：坐标换算与渲染必须共用同一套“显示几何”；画布铺满视口时不要用带系统栏偏移的原生 rect 原点。

### D2. 触摸坐标读取 `event.canvasX/Y` 的坑
- **根因**：真机、模拟器、PC 适配层对 `canvasX/Y` 的语义不一致（按 screenCanvas.width 还是视口缩放不同）。
- **修法**：一律只用 `clientX/clientY` + `getBoundingClientRect()` 归一化，不读 `canvasX/Y`。

### D3. 命中区与绘制范围不一致 / 面板关闭后残留热区
- **修法**：交互元素通过统一封装同时绘制并 `hits.push`；`hit()` 后入先出；每次 `draw()` 开头清空 `hits`。

### D4. 拖动列表时误触按钮 / 拖动按钮未触发
- **修法**：手势状态机用位移阈值（如 `SLOP=40`）区分点击与拖动；`pointercancel`/`lostpointercapture` 清理；单指 `pid` 锁；滚动列表限制起手区域。

---

## E. 自检与流程

### E1. 自检 `region_change` 失败或抖动
- **根因**：阈值 `min_fraction` 过严，或 `canvas_point` 未落在交互元素上。
- **修法**：`canvas_point = (设计坐标 / 设计宽高)`；按点击后实际变化区域设 `x/y/width/height` 与合理阈值（经验 0.12~0.2）；看 `--evidence` 目录的失败截图和 `observed.region_change_fraction`。

### E2. 旧用例在正常版本上一直失败
- **根因**：用例基于临时调试改码（如强制显示某面板）编写，还原代码后坐标/前置状态已不成立。
- **修法**：作废并删除该类用例；用正常流程（进入关卡/拖拽/等待转场）重新设计步骤。
- **教训**：调试改码必须记还原点并立即还原；临时调试叠层用完删除（`grep` 确认无残留）。

### E3. 模拟器自检全绿 ≠ 真机没问题
- 模拟器只覆盖长屏视口（约 9:17.6 / 9:19.5），宽屏黑边靠同一公式保证；真机 rect/安全区/触摸语义差异（D1）只能真机测。
- 重新打包后必须重新 `upload`（已投稿作品不可换包）并生成新的真机预览，旧二维码仍指向旧包。

### E4. `git status` 里 build 产物被改
- 每次 `check`/`pack` 会重写 `.douyin-interact-bridge-cli/build/` 下编译产物与元数据，属正常；确认源码改动只在 `game_<name>_dy/src`，原 `game_<name>` 目录 0 diff。

### E5. 环境：安装脚本 `irm ... | iex` 被安全策略拦截
- 提示用户在本机手动执行安装，不要绕过策略；直接使用已装好的 CLI 可执行文件路径。

---

## F. 上传与发布

- `upload` 参数：`[dir] --platform mobile|pc|both --title 1~30字 --cover PNG/JPG≤10MB --first-screen PNG/JPG --task id | --new --timeout 600 --json`。
- `publish` 参数：`[dir] --task id --no-open --wait --version 值 --json`；`--no-open` 返回发布页链接后退出（退出码 7），由用户在网页确认投稿；`--wait` 供终端人工等待。
- 发布前查 `status`：未上传过的目录会提示先 `upload` 或给 `--task <id>`（`list` 可查已有作品）。
- **已 `published:true` 的作品不能再换包**；要发布修复版只能 `upload --new` 建新作品，或上传到未发布的草稿任务。
