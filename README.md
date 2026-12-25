# NRGameBox

## 《拆个毛》美术压缩和构建

在仓库根目录运行以下命令。首次使用需要安装 Node.js、Python 3.10+ 和依赖。

```powershell
npm ci --prefix game_chousi
python -m pip install Pillow==12.2.0
```

更新美术后，先保留原始素材包。下面第一条命令只预览大小变化，第二条会替换原图、同步游戏和关卡编辑器的引用，并重建 `game_chousi/dist`。

```powershell
npm --prefix game_chousi run compress:art -- --dry-run
npm --prefix game_chousi run compress:art
```

也可以从仓库根目录直接运行 `python tools/compress_chousi.py`。只构建时使用 `npm --prefix game_chousi run build`。

- `public/assets/images` 和 `src/ui` 的 PNG 转为无损 WebP，逐像素校验 RGBA。保留 `src/ui/cur_*.png` 鼠标指针。
- `public/assets/images/backgrounds` 的 JPG 使用质量 94 的有损 WebP，保留原分辨率。
- 已有 WebP 不会重复编码。原图与同名 WebP 并存、校验失败或转换后体积未减小时，工具会在替换前停止。确认原图是最新版本后，可移走对应的旧 WebP 再运行。

