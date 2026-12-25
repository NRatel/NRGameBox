# NRGameBox

## 《拆个毛》美术压缩和构建

在仓库根目录运行以下命令。首次使用需要安装 Node.js、Python 3.10+ 和游戏依赖。

```powershell
npm ci --prefix game_chousi
python -m pip install Pillow==12.2.0 imagequant==1.1.6
```

更新美术后，可以先预览体积变化，再执行压缩。需要更新 `game_chousi/dist` 时，另行运行构建命令。

```powershell
npm --prefix game_chousi run compress:art -- --dry-run
npm --prefix game_chousi run compress:art
npm --prefix game_chousi run build
```

压缩也可以从仓库根目录直接运行 `python tools/compress_chousi.py`。

- PNG 默认使用 libimagequant 做颜色量化，保留 PNG 格式和原分辨率。仅在体积减少、透明度和黑白底合成结果均达到 44 dB PSNR 时采用量化结果，其余使用无损优化。已有索引色的 PNG 不重复量化，鼠标指针和动画 PNG 跳过。
- 如需 PNG 逐像素保真，请对原图运行 `npm --prefix game_chousi run compress:art -- --lossless-png`。
- JPG 优先用质量 93 重新编码，画质低于门槛时试用质量 95。仅在体积减少且 PSNR 达到 44 dB 时替换，保留原格式和分辨率。工具会跳过自己已处理的 JPG，更新素材时请使用原图。
- 素材包原有的 WebP 按原文件使用。

