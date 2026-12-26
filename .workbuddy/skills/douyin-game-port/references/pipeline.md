# 转换流水线与关键代码模式

本文件给出「网页游戏（Phaser 等引擎 + DOM/Canvas 界面）→ 抖音小站互动内容包」的通用工程模式。参考实现案例的具体参数见 `case-game_chousi.md`；换新游戏时按下文原则推导，不要照搬案例数值。

## 1. 目标工程结构

```
game_<name>_dy/
├── index.html                 只留上屏 <canvas> 与模块入口
├── src/
│   ├── main.js               流程 / 输入状态机 / action 分发 / SDK 接入
│   ├── scene.js              渲染引擎实例 + 视口适配 + postrender 合成
│   ├── uiCanvas.js           Canvas 2D 重绘原 DOM 界面 + hits 命中区 + 离屏裁切层
│   ├── audio.js              预制音频播放（unlock / sfx / bgm）
│   ├── save.js               SDK 云存档读写
│   └── ...                   原作玩法模块尽量原样保留（便于对照回归）
├── assets/  ui/  data/       静态资源与数据
├── vendor/                   本地引擎文件（按需裁剪）
└── .douyin-interact-bridge-cli/  CLI 产物（build/、douyin-interact-content.zip）
```

`index.html` 关键样式（画布铺满视口、禁止页面滚动与手势选择）：

```html
<style>
html,body{margin:0;height:100%;overflow:hidden;background:#000;touch-action:none;user-select:none;-webkit-user-select:none}
#game{position:fixed;inset:0;background:#000}
#game canvas{display:block;width:100%;height:100%}
</style>
```

## 2. 引擎与资源迁移

- 引擎改本地 ESM `import`，渲染模式固定 `CANVAS`（或等价 2D 模式），移除自动缩放配置；不要把设计分辨率写死在 canvas 标签属性上。
- 转译器不支持的保留字（如 ESM 对象字面量键 `enum`）改为带引号键或字符串访问。
- 音频：平台要求预制播放。若原作运行时合成，离线烘焙为 44.1 kHz MP3，新播放器只做预加载 + 播放，首次用户手势里 `play()` 解锁；引擎/库内未使用的 WebAudio 空间音频、麦克风、振动等代码裁剪掉，消 `common.runtime-audio`。
- 静态资源从 `public/` 等构建目录移到包根（`assets/`、`ui/`）；平台不支持 `webp` 等格式时转 PNG/MP3。
- 去掉打包器环境判断（如 `import.meta.env.DEV`），业务代码只用相对路径。

## 3. 视口适配（contain + 居中黑边）

设计坐标固定为原作 9:16 分辨率（示例 `W=720, H=1280`，可由原作设计尺寸替换）。上屏 canvas 铺满视口，按 `scale = min(cw / W, ch / H)` 等比缩放居中合成：

```js
export const W = 720, H = 1280            // 9:16 设计尺寸（按原作替换）
export const view = { dpr: 1, scale: 1, cw: W, ch: H, dx: 0, dy: 0 }

const clamp = (v, a, b) => Math.min(b, Math.max(a, v))

function layout() {
  const dpr = clamp(window.devicePixelRatio || 1, 1, 2)   // dpr 封顶 2 控内存
  const display = document.getElementById('display')
  const rect = display?.getBoundingClientRect?.()
  const w = Math.max(1, rect?.width || window.innerWidth || W)
  const h = Math.max(1, rect?.height || window.innerHeight || H)
  const cw = Math.max(1, Math.round(w * dpr)), ch = Math.max(1, Math.round(h * dpr))
  const scale = Math.max(0.01, Math.min(cw / W, ch / H))            // contain
  const dx = Math.max(0, Math.round((cw - W * scale) / 2))          // 水平居中黑边
  const dy = Math.max(0, Math.round((ch - H * scale) / 2))          // 垂直居中黑边
  return { dpr, cw, ch, scale, dx, dy }
}

export function applyCanvasSize() {
  const L = layout()
  const display = document.getElementById('display')
  display.width = L.cw; display.height = L.ch
  Object.assign(view, L)
  return L
}
```

要点：

- 上屏画布像素 = 视口 CSS 尺寸 × dpr，**不能写死设计分辨率**（否则各种屏幕下被拉伸变形）。
- 引擎在固定 `W×H` 的离屏画布渲染（从 DOM 移除其 canvas，仅内存使用）；`postrender` 每帧合成：
  `applyCanvasSize()` → 主 canvas 黑底 `fillRect(0, 0, view.cw, view.ch)` → `setTransform(scale, 0, 0, scale, dx, dy)` → `drawImage(engine.canvas, 0, 0)` → 画 Canvas UI（UI 用设计坐标）。
- 结果：长屏（如 9:18）`scale = cw/W`，左右抵达屏幕边缘、上下黑边；宽屏（如 9:10）`scale = ch/H`，上下抵达屏幕边缘、左右黑边；任何视口尺寸变化同帧生效。
- 背景图只铺设计区（`contain` 对齐），黑边保持纯黑；不要让背景或装饰层铺到黑边区/宿主安全区。

## 4. 输入换算与手势

触摸/指针只读 `clientX/clientY`，先映射到上屏画布像素，再还原为设计坐标（与 `scene.js` 变换严格互逆）：

```js
const at = e => {
  const display = document.getElementById('display'), r = display.getBoundingClientRect()
  const vw = window.innerWidth || 0, vh = window.innerHeight || 0
  // 画布铺满视口时，认为 clientX/Y 原点即视口左上角，不再扣 r.left/r.top
  const cover = vw > 0 && vh > 0 && r.width >= vw - 2 && r.height >= vh - 2
  const left = cover ? 0 : r.left, top = cover ? 0 : r.top
  const px = r.width > 0 ? (e.clientX - left) * display.width / r.width : 0
  const py = r.height > 0 ? (e.clientY - top) * display.height / r.height : 0
  return [(px - view.dx) / view.scale, (py - view.dy) / view.scale]
}
```

- 归一化分母用 `r.width/r.height`（不要用 `innerHeight`，宿主外壳里两者可能不一致）。真机 `getBoundingClientRect()` 原点偏移的成因与修法见 `pitfalls.md` D1。
- 手势状态机（单指 `pid` 锁；window 捕获阶段监听并 `preventDefault`）：
  - `pointerdown`：`audio.unlock()`；已有手指则返回；`ui.hit(x, y)` 命中记候选 `{ act, x, y, down, scroll }`；滚动列表仅当 `y` 在列表视口内才起手。
  - `pointermove`：滚动区按 `scroll = clamp(startScroll - (y - down), 0, maxScroll)` 跟手；否则位移超过阈值（如 `SLOP=40`）判为拖动，取消按钮候选并交玩法处理。
  - `pointerup`：位移 `< SLOP` 且是按钮候选才执行 `action(act)`；`pointercancel` / `lostpointercapture` 清理状态。
- 同时接入键盘（如 `Escape` 暂停）、`blur`、`contextmenu`、`pagehide`、SDK 生命周期回调（切后台暂停与存档）。

## 5. Canvas UI 与命中区

- `CanvasUI` 维护状态对象 `s` 与 `hits`；每次 `draw(ctx, now)` 开头 `this.hits = []`，绘制交互元素时同步 `hits.push({ x, y, w, h, act })`；`hit(x, y)` 反向遍历（后画的在上层优先）。
- 交互元素统一封装，保证绘制矩形与命中矩形同源：

```js
btn(ctx, x, y, w, h, label, act, style = {}) {
  this.pic(ctx, style.img, x, y, w, h)               // 绘制底图（九宫格/拉伸）
  this.text(ctx, label, x + w / 2, y + h / 2, style) // 文字/描边/阴影按原作 CSS
  this.hits.push({ x, y, w, h, act })                // 与绘制同矩形
}
```

- 面板类 UI 用内容块纵向堆叠（`stackPanel(ctx, blocks)`：每块自带高度与绘制回调，统一 gap/padding，整体垂直居中），避免写死绝对坐标导致换关卡/换文案就重叠。
- 九宫格面板用 `drawImage` 九片拉伸，不使用 `ctx.clip`。
- 尺寸、颜色、字重、描边、圆角照原作 DOM/CSS 量取；可在本地浏览器里用原版与 Canvas 版并排渲染对比（临时页面用完删除）。
- 素材加载必须显式键名（`load('panel', panelUrl)`），禁止传 `null` / `undefined` 键导致贴图丢失。

## 6. 离屏裁切层（替代 `ctx.clip`）

平台禁用 `ctx.clip`。所有需要“只显示在某个矩形内”的内容（滚动列表、曲线图、转场幕布、加载动画）都画进普通离屏 canvas，再 `drawImage` 贴回：

```js
// 通用：把逻辑尺寸 w×h 的内容按倍率 k 画进离屏层，再整幅贴回主画布 (tileX, tileY, w, h)
function layer(w, h, k, paint) {
  // 复用离屏 canvas：设 width=round(w*k)、height=round(h*k)
  // g.setTransform(k, 0, 0, k, 0, 0) → paint(g) → 主 ctx.drawImage(buf, tileX, tileY, w, h)
}
```

- **全屏舞台层**：尺寸 = 设计区 `W×H`（k≈1.5），用于需要超出设计区又被裁掉的遮罩、加载动画。
- **局部视口层**：尺寸 = 原作对应 DOM 容器的内容盒（从原 CSS 的 border-box、padding、border 推导 `innerTop`、`innerH`）。列表内容坐标按 `y = innerTop + listTop + i * rowH - scroll` 计算；`maxScroll = max(0, totalContentH - innerH)`；手势起手范围与 DOM 容器在屏幕上的 y 范围一致。
- **转场/遮罩**：需要滑出屏幕时幕布尺寸可略大于设计区（如 `1.12H`），但必须画进舞台层裁掉溢出，并按原作 CSS 补齐 easing 与时长（不要瞬间切换）。
- 具体参考数值（列表几何、面板块高、幕布尺寸与时长）只保留在 `case-game_chousi.md`，新游戏按原 CSS 重新量。

## 7. SDK 接入

- 首屏就绪：入口尽早 `const feedReady = dy.deferFeedReady()`，首屏可交互/资源就绪时完成（按 SDK 文档方式调用）；CLI 会检查 `package.feed-ready-missing`、`container.ready_7001`、`feed_frames`。
- 云存档：先 `await dy.loadArchive()` 读，写入节流 `dy.saveArchive(json)`，失败保留内存态；不用 `localStorage`（触发 `h5.storage` 类 warning/失败）。
- 生命周期：`dy.onLifecycleChange(s => ...)` 切后台暂停音频与计时、回前台恢复。
- 固定竖屏：`<meta name="openplay-orientation" content="portrait">` + CLI 产物里的 `deviceOrientation`。

## 8. CLI 流程与产物

```bash
CLI="/c/Users/Administrator/AppData/Local/Programs/douyin-interact-bridge-cli/douyin-interact-bridge-cli.exe"
"$CLI" check  G:/Github/NRGameBox/game_<name>_dy --json     # 校验 + 编译 build/
"$CLI" pack   G:/Github/NRGameBox/game_<name>_dy --json     # 出 ZIP：.douyin-interact-bridge-cli/douyin-interact-content.zip
"$CLI" preview <ZIP 或工程目录> --json --no-open --port 0 --selftest-browser auto \
       --actions <actions.json> --dpr 2 --evidence <目录>   # 模拟器自检
```

- `check` 0 error 后再 `pack`；源码每次改动都要重新 `check` 再 `preview`（否则报源码新于产物）。
- `pack` 重点看 `container.status=passed`、`container.booted`、`container.ready_7001`、`feed_frames`、`warnings`。
- 自检写法、真机排查与逆向技巧见 `selftest.md`。
