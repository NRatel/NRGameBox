---
name: douyin-game-port
description: This skill should be used when converting a game_xxx HTML/Phaser/Canvas project in the NRGameBox workspace into a Douyin Mini-Site (抖音小站 / 互动内容) package game_xxx_dy and validating it with douyin-interact-bridge-cli (check / pack / preview). It covers DOM-to-Canvas-2D migration, 9:16 contain letterbox screen fit, touch pointer hit-testing, audio baking, cloud save, self-test actions, ZIP packaging, and troubleshooting real-device display or tap-offset issues. Trigger phrases include 转成抖音小站格式, 抖音小站打包, game_xxx_dy, 抖音 CLI 适配, 屏幕适配黑边, 真机按钮点不中.
agent_created: true
---

# 抖音小站转换与打包（game_xxx → game_xxx_dy）

## 适用场景

- 用户要求把 `game_<name>` 转成抖音小站格式 / 打包成互动内容包，产物放到 `game_<name>_dy`。
- 已有 `game_<name>_dy` 需要修显示适配、触摸响应、打包报错、自检不过，或指导真机复测、上传发布。
- 需要跑 `check` / `pack` / `preview` 自检或解读 CLI 报错。

## 硬性约束

- 充分利用抖音 CLI（`douyin-interact-bridge-cli` 的 `check` / `pack` / `preview` / `upload` / `publish`）完成校验、打包、自检、发布；先读官方规范文档，不绕过 CLI 手改 `build/` 产物，不用本地浏览器或模拟器预览冒充验收。
- `game_<name>` 原目录只读不改；`game_<name>_dy` 目录可按需随意增删改。收尾必跑 `git status --short` 确认原目录与无意改动。
- **屏幕适配是硬验收项（严格处理）**：保持原作 9:16 比例不变，等比缩放 contain、不超出屏幕。长屏手机（如 9:18）等比缩放至左右抵达屏幕边缘、上下产生黑边；宽屏手机（如 9:10）等比缩放至上下抵达屏幕边缘、左右产生黑边。所有界面、弹窗、遮罩、滚动区、转场都不得溢出黑边或盖住宿主顶栏/底栏，也不得被宿主安全区裁切。
- 触摸统一按 `clientX/clientY` + 上屏画布显示矩形归一化，禁止读 `event.canvasX/Y`（真机、模拟器语义不同）。
- 平台策略禁用 `ctx.clip` / `isPointInPath` / `isPointInStroke`（CLI 报 `canvas2d.unsupported-member`），用普通离屏画布 + `drawImage` 裁切。
- 构建产物 `.douyin-interact-bridge-cli/build/` 只由 CLI 的 `check` / `pack` 生成，不手改；源码改后必须重新 `check`（编译）再 `preview`。
- CLI：`C:/Users/Administrator/AppData/Local/Programs/douyin-interact-bridge-cli/douyin-interact-bridge-cli.exe`（1.3.1）。官方规范文档在 `C:/Users/Administrator/.claude/skills/douyin-interact-bridge-skill/references/`，遇到政策/API 问题先查那里。

## 经验使用原则

- 本 Skill 只沉淀**可迁移的原则、检查项和定位方法**；涉及具体游戏素材、坐标、尺寸、数值的内容一律归入 `references/case-game_chousi.md`（案例：《拆个毛》）。
- 案例仅用于理解“原则在真实项目里长什么样”，不要照搬其中的素材名、坐标、面板尺寸、关卡数据或文案；新游戏按同一方法自行推导。

## 工作流

### 1. 盘点原作与建工程

- 读原作 `src/`、`public/`、`data/`、`index.html`、`package.json`：确认渲染引擎、资源格式、音频合成、存档方式、界面是否 DOM、有无程序化动态绘制。
- 在 `game_<name>_dy` 内改造；静态资源从 `public/` 移到包根（`assets/`、`ui/`），webp 等平台不支持格式转 PNG。

### 2. 技术栈迁移（细节与代码模式见 `references/pipeline.md`）

- 引擎改本地 ESM 引入，固定 Canvas 渲染模式，不依赖引擎自动缩放（虚拟 DOM 下不生效）。
- 音频按平台要求改为离线烘焙的预制 MP3，播放器只做预加载与播放；裁掉引擎/库内未使用的 WebAudio 代码，消 `common.runtime-audio`。
- 原 DOM 界面全部迁到 Canvas 2D（绘制与命中区同步生成），`index.html` 只留上屏 `<canvas>`。
- 接入首屏就绪信号、SDK 云存档（禁用 `localStorage`）、生命周期回调（切后台暂停/存档）、固定竖屏声明。

### 3. 屏幕适配与输入

- 上屏画布尺寸跟随视口 × dpr；设计画面在固定 9:16 离屏画布渲染，`postrender` 时按 contain 等比缩放居中合成到上屏，黑底铺满；UI 画在同一设计坐标系。
- 输入换算与渲染共用同一套显示几何；触摸只取 `clientX/Y`；真机 `getBoundingClientRect()` 可能有原点偏移，见 `references/pitfalls.md` D1。
- 手势状态机：按下记录候选 → 移动超过阈值取消并交给拖动 → 抬起位移小于阈值才触发按钮；滚动区域限制起手范围。
- 列表、遮罩、转场等需要裁切的画面一律画进普通离屏画布再贴回，不用平台禁用的裁切 API。

### 4. 校验与打包

用脚本一次跑完 check → pack → 多 DPR 自检：

```bash
bash scripts/dy_verify.sh G:/Github/NRGameBox/game_xxx [actions.json ...]
```

- 只改 UI 或逻辑时先 `check`（同步 build + 0 error），再 `pack` 出 ZIP，再对 ZIP 跑 `preview --actions` DPR 1 与 DPR 2。
- 模拟器自检通过只代表模拟器；真机相关问题（黑边、命中偏移、安全区）必须请用户真机复测。
- 向用户汇报：check 的 error/warning 数、ZIP 路径/字节数/sha256、每条自检步骤状态；warnings 要逐条说明。

### 5. 交付、真机与发布

- 改包后必须重新 `upload` 才能被真机预览 / 发布页拿到；**已投稿的作品不能再换包**，需 `--new` 新建或指定草稿 `--task`；旧真机预览二维码对应旧包。
- `publish [dir] [--task id] [--no-open] [--wait] [--version] [--json]`：`--no-open --json` 返回链接后退出（退出码 7），由用户在网页确认投稿；未上传过的目录必须先 `upload`。
- 真机反馈问题时，先用截图量像素定位（内容区边界、目标元素范围），再对照渲染公式与输入公式找来源，不要先猜。方法见 `references/selftest.md`。

## 高频坑速查（通用类别，详情见 `references/pitfalls.md`）

| # | 现象/类别 | 关键修法 |
|---|-----------|----------|
| 1 | `common.runtime-audio`：平台不支持运行时合成音频 | 音频离线烘焙为 44.1 kHz MP3 改预制播放；裁掉库内未使用的 WebAudio 空间音频代码 |
| 2 | 引擎/库编译报保留字错误（如 `enum`） | 库内对象键改带引号/字符串字面量 |
| 3 | 打包通过但真机不可玩（`h5.dom-*`、`storage` warning） | 原 DOM 界面全迁 Canvas 2D + 自建命中区；存档用 SDK 云存档 |
| 4 | 自动缩放模式下画面黑屏 | 引擎 `scale: NONE`，自己按 contain 公式合成 |
| 5 | 画面被拉伸/压扁 | 上屏画布像素 = 视口 CSS 尺寸 × dpr，不写死设计分辨率 |
| 6 | 列表/滚动区溢出到标题或底栏 | 按原作视口盒加偏移 + 离屏层裁切 + 手势限区起手 |
| 7 | 遮罩/转场溢出到黑边或宿主栏 | 画进设计尺寸离屏层再贴回；补原作缓动时长 |
| 8 | CSS filter/叠层变体的按钮还原失败（漏底、错尺寸） | 离线预染独立 PNG，按原作 CSS 尺寸/字色/描边还原，不在圆角图上叠色块 |
| 9 | 贴图丢失只剩文字 | 核对素材加载键非空，键名与读取一致 |
| 10 | 程序化动态元素（绳索/粒子/物理摆件等）对不上 | 移植原绘制/物理逻辑，核对原点、旋转轴、层级；不用静态贴图近似 |
| 11 | 长屏/宽屏黑边方向或比例错 | contain 以短边为基准，黑边留在长边两侧 |
| 12 | 真机按钮命中整体偏移（需偏某方向才中） | 触摸换算与渲染统一几何；画布铺满视口时不再扣原生 rect 的 left/top |
| 13 | `preview` 报源码新于产物 | 先 `check` 再 `preview` |
| 14 | `--scene` 与 `--actions` 同传报错 | 带 `--actions` 时去掉 `--scene` |
| 15 | 自检失败/抖动但画面正常 | 坐标按设计坐标换算、用例对应正常流程、阈值按实际变化幅度设 |

## 资源

- `references/pipeline.md`：转换工程结构、关键代码模式（适配层、输入、UI 命中、离屏裁切、SDK/CLI 流程），以参考实现为例但保持通用。
- `references/pitfalls.md`：通用踩坑库，按类别列出 现象 → 根因 → 修法 → 验证，附案例指引。
- `references/selftest.md`：自检 actions 写法、命令参数、结果解读、真机排查技巧（截图量像素、只读检查 CLI 适配层）。
- `references/case-game_chousi.md`：案例《拆个毛》的具体参数与踩坑实例（仅作例子，勿照搬）。
- `scripts/dy_verify.sh`：一键 check + pack + 指定 actions 的 DPR1/DPR2 自检并汇总。
