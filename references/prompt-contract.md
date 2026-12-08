# 38 镜圆弧构图提示词硬约束（Prompt Contract）

每一条生图提示词都必须遵守以下 5 条物理与视觉约束，才能保证 38 张完全不同的城市素材在 `0.20s–0.60s` 快切时严丝合缝、充满电影质感。

## 一、五条铁律

1. **统一圆弧匹配锁（Horizon Arc Geometry）**
   - 主体必须位于画面**下半部 44%–48%**，形成一条左右对称、平缓上凸的圆弧轮廓。
   - 弧顶精准压在水平正中 `x = 50%`、垂直高度 `y ≈ 52%–56%`，向左右边缘自然平缓下落至 `y ≈ 64%–68%`。
   - 用真实物理曲率实现圆弧（山脊、河湾、拱桥、穹顶、瓷碗沿、花瓣顶、灯笼顶、烟花弧光、高铁车头、体育场屋顶），绝不画假贴图或人工圆框。
2. **上半部极简留白（Clean Upper Negative Space）**
   - 上半部 `50%+` 必须保持干净无杂物的天空或素净暗/浅背景，供后期叠放居中中英双语标题。
   - **光学连续法则（关键避坑）**：外景天空必须与地平线光色**自然平滑渐变**，禁止强行要求“金色落日配纯黑/纯灰背景”——否则模型会在弧线上方画出虚假的半圆硬边遮罩。
3. **100% 真实纪实摄影质感**
   - 统一写明相机与镜头语境（如 `Hasselblad X2D`, `Leica SL2`, `Canon EOS R5`, `natural 35mm/medium-format film grain`, `authentic optical depth of field`）。
   - 禁止出现插画、3D 渲染、CGI 光泽、厚涂或过度饱和 HDR。
4. **严禁画面内出现任何文字**
   - 正负面提示词均明确禁止汉字、英文字母、牌匾、招牌、水印、Logo、书法字；所有中英文地名均由 Step 5 渲染脚本统一排版。
5. **三阶明暗交替与题材错峰（快切不粘连的关键）**
   - 按上半部背景亮度将 38 镜分为三阶：**亮白/晴空底 `B`（`#161616` 深墨字，建议 12–14 镜）**、**暮色/中灰外景 `M`（`#FFFFFF` 白字，建议 12–14 镜）**、**纯黑/深棚微距 `K`（`#FFFFFF` 白字，建议 10–12 镜）**。
   - **`S04–S38` 全部快切区间严禁相邻两镜落入同一亮度阶**（尤其严禁连续暗黑棚拍或连续 3–4 个同色浅底美食碗），否则在 `0.24s–0.32s` 极速切镜时切点会糊成一团、感觉卡点发散。
   - **同类题材错峰打散**：美食、戏曲/非遗、古建屋檐不要扎堆连播，按「广角风景 ↔ 亮底建筑/美食 ↔ 深棚器物/非遗」交错穿插；**第 37 镜优先用亮底广角 (`B`)**，在 `15.96s` 猛切入第 38 镜深蓝夜景大标 (`K`)，制造强烈收尾落差。
   - 全部出图后用 `audit_assets.mjs` 复核快切相邻帧对比度，目标 `S04–S38` **最小切点 MAD ≥ 45、低对比（<40）告警数为 0**（若发现粘连，直接在 `storyboard.json` 微调 `S04–S37` 镜序即可，无需重画）。

---

## 二、38 镜城市选材五幕配比模板（替换任意城市通用）

| 幕次 | 镜号 | 建议选材（将括号内替换为目标城市） | 弧线载体灵感 |
| :--- | :--- | :--- | :--- |
| **1. 慢启山河** | S01–S03 | 黎明名山、母亲河晨光、地貌脊线 | 山脊弧、河湾水面弧、丘陵/海岸线弧 |
| **2. 三连破题** | S04–S06 | 最具代表性的上古/历史符号 × 3（文物/水利/瓷器） | 器物微距边缘、石拱桥、瓷器碗沿 |
| **3. 稳拍古迹与风物** | S07–S14 | 古寺古塔、名花名茶、非遗工艺、代表建筑 | 屋檐飞拱、花冠弧、茶杯沿、器物弧顶 |
| **4. 提速人文与烟火** | S15–S24 | 田园山海、戏曲服饰、传统建筑、地方美食（穿插排布，不连播同类） | 麦浪丘、戏曲凤冠顶、木桥拱、汤碗沿 |
| **5. 极速现代与海丝/地标** | S25–S37 | 特色美食 + 民俗灯火 + 高铁站/大桥/体育场/自然奇观（按 `B/M/K` 交替，S37 优先亮底广角 `B`） | 汤碗沿、灯火烟花弧、高铁拱顶、钢桥拱 |
| **6. 骤停定版** | S38 | 城市最具辨识度地标全景夜景（水面倒影最佳） | 滨水岸线弧 + 地标建筑偏右或居中偏低，上部留足 `55%` 干净夜空放城市中英大标 |

---

## 三、四类高频场景可直接复用的英文骨架

### 1. 山河/外景地平线
> `Real documentary aerial photograph of [LANDMARK] in [CITY], China at [TIME_OF_DAY], shot on Hasselblad medium format with 24mm wide lens. The [SUBJECT] occupies the lower 45% of the frame, naturally forming a smooth, gentle, symmetrical convex horizon arc spanning edge-to-edge and cresting at center y=54%. Natural warm horizon light blends smoothly and optically upward into a clean, uncluttered [SKY_COLOR] sky across the upper 52% negative space. Authentic photographic film grain, realistic atmospheric haze, 16:9 widescreen, no text, no letters, no Chinese characters, no watermark, no logos, no CGI.`

### 2. 文物/非遗/瓷器微距
> `Real museum editorial macro photograph of an authentic [ARTIFACT] from [CITY], shot on Sony A7R V with 90mm macro lens. Close-up of the rounded upper rim/dome arching smoothly across the lower 45% of the frame as a symmetrical convex arc cresting at center y=54%, showcasing crisp natural patina and authentic handcrafted texture. The upper 52% is a completely clean, seamless matte [DARK_OR_LIGHT_STUDIO_TONE] backdrop with pure negative space. Natural directional studio lighting, subtle film grain, 16:9 widescreen, no text, no carved readable glyphs, no watermark, no CGI.`

### 3. 城市特色美食碗沿微距
> `Real culinary editorial macro photograph of authentic [LOCAL_DISH] of [CITY] served steaming hot, shot on Canon EOS R5 with 100mm macro lens. Low-angle close-up of the curved ceramic bowl/steamer rim arching smoothly across the lower 46% of the frame as a symmetrical convex horizon cresting at center y=54%, showing rich authentic ingredients and delicate rising steam. The upper 50% is a completely clean, smoothly out-of-focus [CLEAN_BACKDROP_COLOR] backdrop with pure negative space. Natural directional light, 16:9 widescreen, no text, no signage, no watermark.`

### 4. S38 压轴城市夜景全景
> `Real iconic architectural night photograph of [HERO_LANDMARK_AND_WATERFRONT] in [CITY], China, shot on Hasselblad X2D with 18mm ultra-wide lens on tripod. Elevated wide-angle view across calm mirror-like water: the curving illuminated waterfront and skyline reflections occupy the lower 44% of the frame in a serene symmetrical convex arc cresting near y=55%, with [HERO_TOWER] framed cleanly so its spire never crowds the upper-center title zone. The entire upper 55% is an ultra-clean, expansive deep midnight-navy night sky blending softly near the horizon—pure uncluttered negative space for centered title overlay. Authentic long-exposure photography, fine film grain, 16:9 widescreen, no text, no logos, no watermark.`

### 通用负面提示词（Negative Prompt）
```text
text, Chinese characters, English letters, typography, watermark, logo, signature, signage, plaque text, subtitles, garbled text, illustration, 3D render, CGI, cartoon, anime, painting, cluttered sky, power lines, crooked horizon, hard sky mask edge, split screen, frame border
```
