# 自检、排查与真机验证手册（通用）

## 1. 自检 actions JSON

`preview --actions <file>` 用一组步骤驱动模拟器，每步声明场景、操作位置与期望的画面变化。通用格式：

```json
{
  "steps": [
    {
      "id": "feed-pause",
      "name": "Feed 点暂停按钮，弹出暂停面板",
      "scene": "feed",
      "canvas_point": { "x": 0.0861, "y": 0.0486 },
      "gesture": { "type": "tap" },
      "expect": { "region_change": { "x": 0.08, "y": 0.1, "width": 0.84, "height": 0.55, "min_fraction": 0.15 } }
    },
    {
      "id": "detail-drag",
      "name": "详情页按住交互区向某方向拖动",
      "scene": "detail",
      "canvas_point": { "x": 0.75, "y": 0.58 },
      "gesture": { "type": "drag", "duration_ms": 900, "dx": -40, "dy": 180 },
      "expect": { "region_change": { "x": 0.08, "y": 0.12, "width": 0.84, "height": 0.7, "min_fraction": 0.12 } }
    }
  ]
}
```

字段说明：

- `id` / `name`：必填，用于结果标识（`id` 便于 grep/jq 定位）。
- `scene`：`feed`（Feed 卡片入口）或 `detail`（详情入口）等平台场景标识；同一次 preview 的后续步骤保持同一会话继续操作。
- `canvas_point`：归一化到上屏画布的坐标，`x = 设计x / 设计宽`、`y = 设计y / 设计高`（如 720×1280 → `/720`、`/1280`），**不是** `display` 像素，也不是 CSS 像素。
- `gesture.type`：`tap` 或 `drag`；`dx/dy` 为设计坐标像素位移，`duration_ms` 拖动时长；需要按住拖动玩法时用 `drag`。
- `expect.region_change`：操作后指定矩形内画面变化像素比例 ≥ `min_fraction` 即通过；`x/y/width/height` 同样按画布归一化。用于验证交互后界面确实变化。

写用例要点：

- 从 `uiCanvas.js` 里按钮绘制坐标取中心点，再除以设计宽高得到 `canvas_point`。注意同一按钮在不同页面可能 y 不同（顶部栏偏移），按该页面实际坐标算。
- 阈值按点击后实际变化的区域与幅度设置，典型 `0.12~0.2`；过严会偶发抖动。
- 覆盖主路径：Feed 暂停/恢复、Feed 回主界面、详情页玩法拖动、详情暂停/回主界面、转场等待、滚动列表上滑、结算/重来等（进入结算需先用合法操作完成当前关）。
- 不要使用基于临时调试改码（强制显示某面板）的坐标，还原后必然失效（`pitfalls.md` E2）。
- 案例项目的现成 actions 文件与用途见 `case-game_chousi.md`。

跑自检：

```bash
CLI="/c/Users/Administrator/AppData/Local/Programs/douyin-interact-bridge-cli/douyin-interact-bridge-cli.exe"
DIR="G:/Github/NRGameBox/game_<name>_dy"
ZIP="$DIR/.douyin-interact-bridge-cli/douyin-interact-content.zip"
W="C:/Users/Administrator/AppData/Local/Temp/dywork"
"$CLI" preview "$ZIP" --json --no-open --port 0 --selftest-browser auto \
  --actions "$W/actions_xxx.json" --dpr 2 --evidence "$W/ev_xxx2" > "$W/st_xxx2.json"
node -e 'const j=JSON.parse(require("fs").readFileSync(process.argv[1],"utf8"));console.log("ok:",j.ok,"actions:",j.selftest.actions,"startup:",j.selftest.startup,"round_trip:",j.selftest.round_trip);for(const s of (j.selftest.steps||[]))console.log(" -",s.id,s.status,JSON.stringify(s.observed))' "$W/st_xxx2.json"
```

- 同时对 `--dpr 1` 和 `--dpr 2` 各跑一遍，确保两种像素比下命中一致。
- `--selftest-browser auto` 用本机浏览器无头跑；`--evidence <dir>` 输出截图（`dpr-<n>-action-XX-*.png`）与 `selftest-report.json`。
- 结果字段：`j.ok`、`j.selftest.actions`（passed/failed）、`j.selftest.steps[i].status`、`j.selftest.steps[i].observed.region_change_fraction`、`j.warnings`。
- 也可以 `preview <工程目录>` 直接预览源码产物，但交付前必须对 `pack` 出的 ZIP 再跑一次。
- 一键脚本 `scripts/dy_verify.sh <工程目录> [actions.json ...]` 会串起 check + pack + DPR1/2 自检。

## 2. 真机问题排查方法

### 2.1 从截图量像素定位

1. 读截图尺寸（`python -c "from PIL import Image; im=Image.open('...'); print(im.size)"`，或 node 读 PNG IHDR）。
2. 定位游戏内容区边界：逐行/逐列统计非黑像素，得到内容区 `[x0,x1] × [y0,y1]` 及上下方黑区/宿主安全区高度。
3. 找目标元素在截图中的像素范围，换算为相对内容区的比例，与设计坐标比例（`设计x/设计宽`、`设计y/设计高`）比较：
   - 元素位置比例 ≈ 设计比例，但点击命中偏移 → 输入换算问题（`pitfalls.md` D1）；
   - 元素本身位置/比例/形状不对 → 渲染适配问题（`pipeline.md` §3）。
4. 需要放大查看时可用 node + `zlib` 写小脚本解码 PNG 并裁剪（或直接 `ViewImage` 看原图）；也可按行/列采样非黑像素统计边界。

### 2.2 只读检查 CLI 内嵌适配层以确认宿主行为

遇到“真机行为与模拟器不一致”，可以只读方式查看 CLI EXE 内嵌的 H5/PC 适配层代码（node 读取二进制，按关键字符串定位后切片写成临时文本再读）：

- 关键函数名：`readNativeCanvasRect`、`__dyContentRect`、`readHostWindowSize`、`reconcileInitialViewport`、`prepCanvas`、`mapTouch`、`touchCoord`、`installTouch2`、`bindPlatformHostTouch`、`normalizeTouchItem`、`dispatchTouchEvent`、`pointAt`、`listenScreen`。
- 已确认的一般结论（CLI 1.3.1）：
  - 移动端 `prepCanvas` 的 `getBoundingClientRect` 依次取 `__dyContentRect()` → `readNativeCanvasRect()`（原生矩形，可能带非零 left/top）→ `fullRect()`。
  - 宿主触摸 `clientX/Y` 以游戏视口左上角为原点；`touchend` 后合成 `pointer*` 事件再分发；`click` 合成条件为起止位移 ≤ 24px。
  - 模拟器 `rect` 恒为 `(0,0,w,h)`；PC 适配层 `pointAt` 以视口为原点。
- 仅用于理解行为、定位根因，不要在业务代码里依赖未公开内部接口。

### 2.3 模拟器与真机的已知差异

- 模拟器无状态栏偏移，复现不了 D1 类命中偏移；也覆盖不了所有屏幕比例（只覆盖固定长屏视口），宽屏黑边靠公式保证、必要时真机多设备验证。
- 真机预览二维码绑定平台上已上传的版本；重打包后必须重新 `upload` / 重新生成预览，否则测的是旧包。

## 3. 调试叠层的临时做法（用完必删）

- 可在 `postrender` 末尾临时画调试文字（rect 尺寸、innerWidth/Height、dpr、换算结果）快速看模拟器实际几何。
- 调试代码只允许临时加；测完立即删除，并 `git diff` / `grep` 确认无残留（如 `grep -rn "__dbg" src` 为空）。
- 不要用临时改码（强制弹某面板等）生成的交互用例验证正常版本，否则 actions 文件作废。
- 临时对比用的本地浏览器验证页同样用完删除，不入库。

## 4. 常用命令速查

```bash
CLI="/c/Users/Administrator/AppData/Local/Programs/douyin-interact-bridge-cli/douyin-interact-bridge-cli.exe"

# 校验 + 编译；打包
"$CLI" check <dir> --json
"$CLI" pack  <dir> --json

# 真机预览信息 / 状态 / 我的作品
"$CLI" real-device-preview --help
"$CLI" status <dir> --json
"$CLI" status --task <task_id> --json
"$CLI" list --json

# 上传（新作品用 --new；已投稿作品不能换包）
"$CLI" upload <dir> --title "名称" --new --json
"$CLI" upload <dir> --json                       # 续传到已有草稿

# 发布：返回链接，由用户在网页确认投稿
"$CLI" publish <dir> --no-open --json

# 授权
"$CLI" auth status
```

退出码：0 成功；2 参数不对；3 本机环境问题；4 未登录/过期；5 校验/编译不通过或未到可投稿状态；6 平台失败；7 等待用户操作（授权、扫码、投稿）。
