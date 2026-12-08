# 小胖城市快剪 · City Arc Montage

用 **20 秒和 38 个镜头**，把一座城市的山河、美食、非遗和夜景剪进同一条短片。从空白分镜开始，Skill 会带你定切点、写逐镜提示词、检查素材，最后用 FFmpeg 合成横屏视频。

**[↓ 直接下载原版 Skill ZIP](https://github.com/buzhimingyanyuan/xiaopangcity/releases/download/original-skill-with-notice/city-arc-montage.zip)**　·　[查看完整工作流](SKILL.md)　·　[使用与分享说明](NOTICE.md)

## 河南样片

![河南城市快剪样片节选，太行晨光开场，地方风物快切，郑州夜景收尾](docs/media/henan-montage.gif)

同一条弧线从山脊接到桥拱、器物和碗沿。画面切得快，轮廓的位置基本接得上。最后约 4 秒留给郑州夜景和「河南」片名。动图节选自 20 秒 AI 写实样片。

| 太行晨光 | 胡辣汤特写 | 郑州夜景 |
| :---: | :---: | :---: |
| ![太行山晨景，天光贴着山脊](docs/media/henan-dawn.jpg) | ![胡辣汤的汤面与碗沿](docs/media/henan-soup.jpg) | ![夜景水面、城市地标和河南片名](docs/media/henan-night.jpg) |

## 这个 Skill 会帮你做什么

- **定节奏。** 有参考片时，拆出每一刀落在哪一帧。也可以直接用内置的 20 秒切点表。
- **把 38 镜串起来。** 按城市主题写分镜和生图提示词，用圆弧轮廓接画面。先用三张小样确认构图和质感，再补齐素材。
- **合成并验片。** 35 个镜头可用静图微推，开头两镜和尾镜可换成图生视频。脚本负责叠字幕、混入配乐和检查成片。标准输出为 **1920×1080、25 fps、20 秒**。

## 下载后怎么开始

1. [下载并解压原版 ZIP](https://github.com/buzhimingyanyuan/xiaopangcity/releases/download/original-skill-with-notice/city-arc-montage.zip)，在 Codex 或 Gemini 里打开解压后的目录，让助手读取 `SKILL.md`。
2. 告诉助手你要做的城市、必须出现的景点和美食，以及你想用的配乐或参考片。例如「帮我做一条洛阳的 20 秒短片，要有龙门石窟、牡丹和水席，夜景收尾。」
3. 先确认分镜和小样，再用你选择的生图工具准备素材。执行本地合成脚本时，需要电脑上有 Node.js、FFmpeg、ffprobe 和中英文字体。 [查看脚本用法](SKILL.md#step-5--一键原生-25fps-零抖动合成与全项验收)

## 使用与分享

发布者为 **小胖不胖**。欢迎免费下载、安装和使用。分享时请转发[官方发布页](https://github.com/buzhimingyanyuan/xiaopangcity/releases/tag/original-skill-with-notice)。请保留署名和来源。未经相应权利人许可，请勿转载、重新打包分发或出售本 Skill。 [查看完整说明](NOTICE.md)
