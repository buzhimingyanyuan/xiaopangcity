---
name: city-arc-montage
description: >-
  制作「20秒38镜圆弧匹配剪辑」城市/家乡宣传短片的端到端工作流（Opus 5.5 风格）。
  当用户想复刻 20 秒 38 镜快切城市大片、制作自己家乡/任意城市的圆弧构图短片、或要求按「拆切点 → 38 镜三阶明暗圆弧提示词 → 3 张小样质检 → 35 静 + 3 动跳变扫描 → 一键 25fps 原生零抖动微推镜合成」流水线出片时调用。
---

# City Arc Montage（20 秒 38 镜家乡/城市大片流水线）

将任意目标城市、省份或主题，按 **5 步流水线** 制作成 `1920×1080`、原生 `25 fps`、`20.00s`、统一「下半屏圆弧地平线 + 上半屏纯净留白中英双语衬线字排」的电影级快切短片。默认使用 **35 张静态实拍图（自动叠加锚定 `y=54%` 的 `perspective` 浮点亚像素微推镜，严禁 `zoompan`） + 3 段 `1.0x` 原速动态视频（S01、S02、S38）** 方案，以约 10% 的视频算力成本获得丝滑、无抽帧卡顿、每一拍都利落炸裂的电影质感。

> 本 Skill 目录下的脚本与参考文件均以 `<SKILL_DIR>` 表示（即本 `SKILL.md` 所在目录）。所有项目产出写入用户工作区下的独立项目目录（如 `projects/<city>-20s/`），绝不污染其他项目。

---

## Step 1 · 锁定节奏骨骼与音频

根据用户是否提供参考视频走对应分支：

- **Branch A（用户上传/指定参考视频）**：运行 `<SKILL_DIR>/scripts/extract_cuts.mjs <ref.mp4> <project>/ref`，自动提取无损 `audio.wav` + `audio.m4a`，做逐帧差分切点检测生成 `cuts.json`，并输出缩略图核对表 `contact_sheet.png`。用 `read_file` 核对 `contact_sheet.png` 确认无漏检/误检。
- **Branch B（未提供参考视频，直接复刻标准 20 秒 38 镜模板）**：直接复制 `<SKILL_DIR>/references/opus55_38cuts.json` 到 `<project>/ref/cuts.json`，并向用户确认配乐来源（使用现成音频，或按新音乐重算切点）。

**Completion criterion**：`<project>/ref/cuts.json` 与音频文件就绪，向用户简明呈现 5 段式加速节奏表（慢启 `1.04–1.24s` → 三连破题 `0.24–0.44s` → 稳拍 `0.52–0.60s` → 加速冲刺 `0.48s→0.20s` → 尾镜骤停 `4.04s`）。

---

## Step 2 · 策划 38 镜城市分镜与统一圆弧提示词

若用户未指定以下两项，先用简短选项确认：
1. **目标城市/省份及必含地标/美食**（如压轴第 38 镜城市地标夜景）；
2. **字幕风格**：默认 **Plan A（每镜顶部居中中英双语地标名 + 尾镜城市大标）**；备选 **Plan B（前 14 镜无字、中段 3 句递进标语 + 尾镜城市大标）**。

读取 [`references/prompt-contract.md`](references/prompt-contract.md) 严格编写 38 镜分镜数据，分块写入并组装校验生成 `<project>/script/storyboard.json` 和 `<project>/script/storyboard.md`。每条记录必须包含：
`shot`（1–38）、`file`（`shot_01.png`–`shot_37.png`, `shot_38_night.png`）、`start`、`end`、`displayCn`、`displayEn`、`backdrop`（`dark` / `light`）、`textColor`（`#FFFFFF` / `#161616`）、`prompt`。

**快切防粘连铁律（必查）**：
- 在 `S04–S38` 全部快切区间，按上半部天空/背景亮度分三阶排布：**亮白/晴空底 (`B`)**、**暮色/中灰外景 (`M`)**、**纯黑/深棚微距 (`K`)**；
- **严禁相邻两镜落入同一亮度阶**（如连续暗黑底或连续 4 个浅米色美食碗），**严禁同类题材连排**（美食、戏曲、屋檐均需打散穿插）；
- **第 37 镜优先放亮底广角 (`B`)**，在 `15.96s` 猛切入第 38 镜深蓝夜景大标 (`K`)，让尾镜定版自带强视觉落差。

**Completion criterion**：`storyboard.json` 恰好 38 条且起止时间与 `cuts.json` 严丝合缝，全部 38 条提示词通过程序校验（真实摄影、下半屏圆弧、上半屏留白、零文字禁乱码、天空光学连续渐变、三阶明暗无连撞）。

---

## Step 3 · 3 张小样质检 → 纠偏 → 分批批量出图

**严禁未经试画直接盲跑 38 张。**

1. **先画 S01–S03 小样**：调用用户指定的生图工具（若使用本地 Codex CLI，遵守 `codex-bridge` 的模型确认步骤）。**强制要求生图端只保存原始无拉伸原图**到 `<project>/assets/shots_raw/`，禁止生图端做非等比纵向拉伸。
2. **无损等比裁切与对齐线质检**：将 `3:2` 或宽屏原图无拉伸裁切至 `1920×1080` 存入 `<project>/assets/shots/`，运行 `<SKILL_DIR>/scripts/audit_assets.mjs <project>` 生成带 `y = 54%` 青色对齐参考线的验收图，用 `read_file` 人工审看三项：
   - 真实照片质感（无插画/3D 塑料感）；
   - 弧顶高度贴合 `y ≈ 50%–54%` 且天空渐变自然（无硬边色块遮罩）；
   - 上半屏纯净、零假汉字/乱码/水印。
3. **纠偏后分批补齐 + 切点对比度复核**：修好小样瑕疵后，按每批 `5–6` 张批量生成剩余 35 镜；全部出完后运行 `audit_assets.mjs <project>`，同时检查脚本输出的 `Storyboard fast-cut contrast (S04-S38)`：若出现 `low(<40)` 低对比切点，**直接微调 `storyboard.json` 中快切镜序（无需重画图）**，直到 `low(<40) = 0` 且 `minMAD >= 45`。

**Completion criterion**：`<project>/assets/shots/` 集齐全部 38 张 `1920×1080` PNG，全部通过 `audit_assets.mjs` 验收大图目检且快切对比度零告警。

---

## Step 4 · 35 静 + 3 动轻量动态化与跳变帧扫描（可选但强烈推荐）

中间 35 个 `0.20s–0.60s` 的快切镜头保持静态图（Step 5 会自动叠加平滑微推镜），只需引导用户将 **3 个关键镜头**（`shot_01.png` 开场、`shot_02.png` 第二镜、`shot_38_night.png` 4.04 秒压轴夜景）通过图生视频工具（如 Meta Muse / 即梦 / 可灵 / Runway）转为动态视频，存入 `<project>/assets/video/`（命名 `shot_01_muse.mp4`、`shot_02_muse.mp4`、`shot_38_muse.mp4`）。

视频放好后运行 `<SKILL_DIR>/scripts/audit_assets.mjs <project>`，做两项必检：
1. **看逐帧跳变扫描结果**：脚本会自动扫描每段视频前 `6.5s` 的逐帧 MAD，揪出 AI 视频开头常见的单帧跳变（如 Meta Muse 常见的 `f=8 @ 0.33s` 跳帧）并给出安全起跳时间 `rec_ss`；
2. **用 `read_file` 看 `assets/qc/audit_videos_filmstrip.png`**：核对运镜后半段是否出现地平线抬升漂移或压轴地标移出画面，锁定最稳的起止窗口。

将锁定结果写入 `<project>/script/motion_config.json`，**默认坚持 `speed: 1.0` 原速**（严禁随意 `2x–3x` 强倍速，避免运镜过急、切到静态镜产生急刹撕裂感）：
```json
{
  "1": { "file": "assets/video/shot_01_muse.mp4", "ss": 0.42, "speed": 1.0 },
  "2": { "file": "assets/video/shot_02_muse.mp4", "ss": 0.0, "speed": 1.0 },
  "38": { "file": "assets/video/shot_38_muse.mp4", "ss": 1.6, "speed": 1.0 }
}
```
*(若不做动态视频，跳过 `motion_config.json`，Step 5 自动全静态微推进渲染。)*

**Completion criterion**：38 张图与全部可选动态视频均通过 `audit_assets.mjs` 跳变扫描与关键帧展开条目检，零跳变、1.0x 原速安全取段窗口已锁定。

---

## Step 5 · 一键原生 25fps 零抖动合成与全项验收

1. **执行合成**：
   ```bash
   node "<SKILL_DIR>/scripts/render_montage.mjs" --project "<project>"
   ```
   *(可选参数：`--out <path.mp4>`、`--fps 25|50`、`--no-motion`、`--no-zoom`)*

   脚本默认内置 5 项电影级流畅与画质保障：
   - **原生 `25 fps` + 1:1 PAL 帧映射**：输出精确 `500` 帧（`20.000s`，与参考原片切点 1:1 对齐）；对 `24fps` 动态视频在 `speed=1.0` 下采用 `setpts=N/(25*TB)` 严格 1:1 映射，**彻底杜绝 `24fps→50fps` 导致的重复帧抖动**；
   - **真正浮点亚像素微推镜（严禁 `zoompan`！）**：中间 35 张静态图使用 FFmpeg **`perspective=...:sense=source:interpolation=cubic:eval=frame` + `smoothstep` 缓动**（锁死 `y=54%` 弧顶 `ay=583`、温和推进 `0.7%–1.5%`），彻底杜绝 `zoompan` 整数像素截断引发的 12.5Hz 高频锯齿抖动，同时消除动态切静态时的“死定格急刹感”；
   - **自动天空柔和压暗保对比度**：白字镜头若字幕区 10% 分位对比度低于 `4.6`，自动叠加无痕全宽渐变 ND 压暗（平滑过渡至 `y=540` 弧顶消失），绝不出现难看的文字底框或白字发淡；
   - **居中中英衬线字排**：自动剥离动态视频原声、在微推镜之后叠放居中标题（`NotoSerifSC` / `STSONG` + `Georgia` 26px），按 `backdrop` 自动黑白反色，**严禁任何顶部常驻 HUD 横条**；尾镜 S38 柔光淡入城市主标；
   - **低尖峰高画质编码 + 强制切点关键帧**：采用 `H.264 High@L4.0`、`crf 17`、`-maxrate 8M -bufsize 16M`、`-force_key_frames` 锁定 38 个切点 IDR 关键帧、`BT.709`、`-movflags +faststart`，成片码率控在约 `6–8.5 Mbps`，任意手机/电脑播放器解码零丢帧；混入精确 `20.000s` 立体声原声（末尾 `0.08s` 平滑淡出），并自动导出 `output/verify_keyframes.png`。

2. **交付前必检（含自动防抖检验）**：
   - 运行 `<SKILL_DIR>/scripts/verify_render.mjs "<project>" "<output.mp4>"`，确认输出：
     - `PTS max drift: 0.000 ms`、`Missing IDR cuts: NONE`、`Exact cut peaks: 37/37`；
     - `Motion clips frozen frames: 0`、**`Static shots with sawtooth jitter: 0`**（严防任何帧间锯齿抖动）；
   - 用 `read_file` 目检 `output/verify_keyframes.png`，确认亮暗背景字幕清晰、尾镜大标与地标建筑零遮挡、无黑帧/花屏后交付。

### 换原创 BGM 避坑规则
若用户不沿用参考原声、改为新生成配乐：切忌直接把新歌垫到旧的 38 个不规则切点上。必须二选一：
- **以曲定镜**：先定强颗粒感新曲，提取其真实重拍时间戳更新 `cuts.json` 后重渲；
- **两层混音**：保留原 38 镜神级加速切点，底层用氛围音乐铺底，表层按 `cuts.json` 精确毫秒点叠放清脆单颗器乐卡点声（如拨弦/梆子/板鼓 + 15.96s 编钟重击）。
