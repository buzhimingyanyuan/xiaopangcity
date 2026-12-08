#!/usr/bin/env node
/**
 * Step 3 & 4 helper: Audit all 38 shot images + optional motion videos and render QC sheets
 * with a cyan y=54% horizon alignment line on every shot tile.
 * Usage: node audit_assets.mjs <project_dir> [--total 38]
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
const baseDir = args[0];
const totalIdx = args.indexOf('--total');
const totalShots = totalIdx >= 0 ? Number(args[totalIdx + 1]) : 38;

if (!baseDir) {
  console.error('Usage: node audit_assets.mjs <project_dir> [--total 38]');
  process.exit(1);
}

const shotsDir = path.join(baseDir, 'assets', 'shots');
const videoDir = path.join(baseDir, 'assets', 'video');
const qcDir = path.join(baseDir, 'assets', 'qc');
fs.mkdirSync(qcDir, { recursive: true });

function ffprobe(filePath) {
  const res = spawnSync(
    'ffprobe',
    ['-v', 'error', '-show_entries', 'stream=codec_type,codec_name,width,height,r_frame_rate,duration:format=duration,size', '-of', 'json', filePath],
    { windowsHide: true }
  );
  if (res.status !== 0) return null;
  return JSON.parse(res.stdout.toString());
}

function parseFps(rateStr) {
  if (!rateStr) return 24;
  if (rateStr.includes('/')) {
    const [n, d] = rateStr.split('/').map(Number);
    return d ? n / d : 24;
  }
  return Number(rateStr) || 24;
}

// Scan first 6.5s of a motion video for sudden frame-to-frame jump spikes (e.g. Muse early glitch)
function scanVideoMotion(filePath, fpsNum) {
  const W = 160;
  const H = 90;
  const res = spawnSync(
    'ffmpeg',
    ['-v', 'error', '-t', '6.5', '-i', filePath, '-vf', `scale=${W}:${H}`, '-f', 'rawvideo', '-pix_fmt', 'gray', '-'],
    { windowsHide: true, maxBuffer: 32 * 1024 * 1024 }
  );
  if (res.status !== 0) return { medianMAD: null, spikes: [], recommended_ss: 0.0 };
  const buf = res.stdout;
  const fSize = W * H;
  const nFrames = Math.floor(buf.length / fSize);
  const mads = [];
  for (let f = 1; f < nFrames; f++) {
    let s = 0;
    const o1 = (f - 1) * fSize;
    const o2 = f * fSize;
    for (let i = 0; i < fSize; i++) s += Math.abs(buf[o2 + i] - buf[o1 + i]);
    mads.push(+(s / fSize).toFixed(2));
  }
  if (!mads.length) return { medianMAD: 0, spikes: [], recommended_ss: 0.0 };
  const sorted = [...mads].sort((a, b) => a - b);
  const median = sorted[Math.floor(sorted.length / 2)];
  const thresh = Math.max(4.5, +(median * 2.6).toFixed(2));
  const spikes = [];
  mads.forEach((m, idx) => {
    if (m > thresh) {
      const fIdx = idx + 1;
      spikes.push({ frame: fIdx, sec: +(fIdx / fpsNum).toFixed(2), mad: m });
    }
  });
  // If an early spike occurs in the first 1.5s, recommend starting right after it (+2 frames margin)
  const earlySpikes = spikes.filter((sp) => sp.sec <= 1.5);
  const recSs = earlySpikes.length
    ? +((earlySpikes[earlySpikes.length - 1].frame + 2) / fpsNum).toFixed(2)
    : 0.0;
  return { medianMAD: median, spikeThreshold: thresh, spikes, recommended_ss: recSs };
}

// Audit storyboard adjacent cut contrast on fast cuts (S04-S38) if storyboard.json exists
function auditStoryboardContrast(projectDir, shotsFolder) {
  const sbPath = path.join(projectDir, 'script', 'storyboard.json');
  if (!fs.existsSync(sbPath)) return null;
  const raw = JSON.parse(fs.readFileSync(sbPath, 'utf8'));
  const items = Array.isArray(raw) ? raw : raw.shots || [];
  if (items.length < 4) return null;
  const W = 96;
  const H = 54;
  const thumbs = items.map((it) => {
    const fp = path.join(shotsFolder, it.file || `shot_${String(it.shot).padStart(2, '0')}.png`);
    if (!fs.existsSync(fp)) return null;
    const res = spawnSync('ffmpeg', ['-v', 'error', '-i', fp, '-vf', `scale=${W}:${H}`, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { windowsHide: true });
    return res.status === 0 ? res.stdout : null;
  });
  const lowCuts = [];
  const fastMads = [];
  for (let i = 3; i < items.length - 1; i++) {
    const a = thumbs[i];
    const b = thumbs[i + 1];
    if (!a || !b || a.length !== b.length) continue;
    let s = 0;
    for (let k = 0; k < a.length; k++) s += Math.abs(a[k] - b[k]);
    const m = +(s / a.length).toFixed(1);
    fastMads.push(m);
    if (m < 40) {
      lowCuts.push({ cut: `S${i + 1}->S${i + 2}`, from: items[i].displayCn, to: items[i + 1].displayCn, mad: m });
    }
  }
  if (!fastMads.length) return null;
  return {
    fastCutAvgMAD: +(fastMads.reduce((a, b) => a + b, 0) / fastMads.length).toFixed(1),
    fastCutMinMAD: Math.min(...fastMads),
    lowContrastCuts: lowCuts,
  };
}

// 1. Audit shot images
const imgFiles = fs.existsSync(shotsDir) ? fs.readdirSync(shotsDir) : [];
const matched = [];
const missing = [];
const dimCounts = {};

for (let i = 1; i <= totalShots; i++) {
  const nn = String(i).padStart(2, '0');
  const candidates = [`shot_${nn}.png`, `shot_${nn}_night.png`, `shot_${nn}.jpg`, `S${nn}.png`];
  const found =
    candidates.find((c) => imgFiles.includes(c)) ||
    imgFiles.find((f) => new RegExp(`^(shot_|S)${nn}[^0-9].*\\.(png|jpg|jpeg)$`, 'i').test(f));

  if (!found) {
    missing.push(i);
    continue;
  }
  const full = path.join(shotsDir, found);
  const info = ffprobe(full);
  const st = (info?.streams || []).find((s) => s.codec_type === 'video') || {};
  const dim = `${st.width || 0}x${st.height || 0}`;
  dimCounts[dim] = (dimCounts[dim] || 0) + 1;
  matched.push({
    shot: i,
    file: found,
    full,
    width: st.width,
    height: st.height,
    sizeKB: Math.round(Number(info?.format?.size || 0) / 1024),
  });
}

// 2. Build tiled QC sheets with y=54% cyan guide line
function buildGrid(items, cols, outFile) {
  if (items.length === 0) return;
  const rows = Math.ceil(items.length / cols);
  const w = 384;
  const h = 216;
  const lineY = Math.round(h * 0.54);
  const inputs = [];
  const filters = [];

  items.forEach((it, idx) => {
    inputs.push('-i', it.full);
    filters.push(
      `[${idx}:v]scale=${w}:${h}:force_original_aspect_ratio=decrease,pad=${w}:${h}:(ow-iw)/2:(oh-ih)/2:black,` +
        `drawbox=x=0:y=${lineY}:w=${w}:h=2:color=cyan@0.55:t=fill[v${idx}]`
    );
  });

  // Pad trailing empty cells with dark slate if last row is incomplete
  const totalCells = cols * rows;
  for (let idx = items.length; idx < totalCells; idx++) {
    filters.push(`color=c=#111111:s=${w}x${h}:d=1[v${idx}]`);
  }

  const rowTags = [];
  for (let r = 0; r < rows; r++) {
    const slice = [];
    for (let c = 0; c < cols; c++) slice.push(`[v${r * cols + c}]`);
    filters.push(`${slice.join('')}hstack=inputs=${cols}[r${r}]`);
    rowTags.push(`[r${r}]`);
  }
  const finalFilter =
    rows > 1 ? `${filters.join(';')};${rowTags.join('')}vstack=inputs=${rows}[out]` : `${filters.join(';')};[r0]copy[out]`;

  const res = spawnSync(
    'ffmpeg',
    ['-y', '-v', 'error', ...inputs, '-filter_complex', finalFilter, '-map', '[out]', '-frames:v', '1', outFile],
    { windowsHide: true }
  );
  if (res.status !== 0) {
    throw new Error(`Grid build failed for ${outFile}: ${res.stderr?.toString()}`);
  }
}

buildGrid(matched.filter((m) => m.shot <= 20), 5, path.join(qcDir, 'audit_shots_01_20.png'));
buildGrid(matched.filter((m) => m.shot > 20), 5, path.join(qcDir, 'audit_shots_21_38.png'));

// 3. Audit optional motion videos & build 5-frame filmstrip per video
const vidFiles = fs.existsSync(videoDir)
  ? fs.readdirSync(videoDir).filter((f) => /\.(mp4|mov|mkv)$/i.test(f)).sort()
  : [];
const videos = [];
const stripInputs = [];
const stripFilters = [];

vidFiles.forEach((vf, vIdx) => {
  const full = path.join(videoDir, vf);
  const info = ffprobe(full);
  const vst = (info?.streams || []).find((s) => s.codec_type === 'video') || {};
  const ast = (info?.streams || []).find((s) => s.codec_type === 'audio');
  const dur = Number(info?.format?.duration || vst.duration || 0);
  const fpsNum = parseFps(vst.r_frame_rate);
  const motionScan = scanVideoMotion(full, fpsNum);
  videos.push({
    file: vf,
    width: vst.width,
    height: vst.height,
    fps: vst.r_frame_rate,
    durationSec: +dur.toFixed(2),
    hasAudio: Boolean(ast),
    sizeMB: +(Number(info?.format?.size || 0) / (1024 * 1024)).toFixed(2),
    ...motionScan,
  });

  // Extract 5 evenly-spaced frames (10%, 30%, 50%, 70%, 90%)
  const sampleFracs = [0.05, 0.25, 0.45, 0.65, 0.85];
  const rowCellTags = [];
  sampleFracs.forEach((frac, fIdx) => {
    const t = Math.max(0, +(dur * frac).toFixed(2));
    const inputIdx = stripInputs.length / 4; // 4 args per input: -ss t -i full
    stripInputs.push('-ss', String(t), '-i', full);
    const tag = `f${vIdx}_${fIdx}`;
    stripFilters.push(`[${inputIdx}:v]scale=320:180,drawbox=x=0:y=97:w=320:h=2:color=cyan@0.55:t=fill[${tag}]`);
    rowCellTags.push(`[${tag}]`);
  });
  stripFilters.push(`${rowCellTags.join('')}hstack=inputs=5[vr${vIdx}]`);
});

if (videos.length > 0) {
  const vTags = videos.map((_, i) => `[vr${i}]`).join('');
  const vChain = videos.length > 1 ? `${stripFilters.join(';')};${vTags}vstack=inputs=${videos.length}[vout]` : `${stripFilters.join(';')};[vr0]copy[vout]`;
  const res = spawnSync(
    'ffmpeg',
    ['-y', '-v', 'error', ...stripInputs, '-filter_complex', vChain, '-map', '[vout]', '-frames:v', '1', path.join(qcDir, 'audit_videos_filmstrip.png')],
    { windowsHide: true }
  );
  if (res.status !== 0) {
    console.warn('Filmstrip build warning:', res.stderr?.toString());
  }
}

const contrastAudit = auditStoryboardContrast(baseDir, shotsDir);

const report = {
  project: path.resolve(baseDir),
  shots_matched: matched.length,
  shots_expected: totalShots,
  missing_shots: missing,
  dimension_distribution: dimCounts,
  storyboard_contrast: contrastAudit,
  videos,
};
fs.writeFileSync(path.join(qcDir, 'asset_audit_report.json'), JSON.stringify(report, null, 2), 'utf8');

console.log(`Images matched: ${matched.length} / ${totalShots} (missing: ${missing.length ? missing.join(', ') : 'NONE'})`);
console.log('Dimensions:', dimCounts);
if (contrastAudit) {
  console.log(`Storyboard fast-cut contrast (S04-S38): avgMAD=${contrastAudit.fastCutAvgMAD}, minMAD=${contrastAudit.fastCutMinMAD}, low(<40)=${contrastAudit.lowContrastCuts.length}`);
  contrastAudit.lowContrastCuts.forEach((c) => console.log(`  WARN low contrast: ${c.cut} (${c.from} -> ${c.to}) MAD=${c.mad}`));
}
console.log(`Videos found: ${videos.length}`);
videos.forEach((v) => {
  const spikeInfo = v.spikes?.length ? `spikes=${v.spikes.map((s) => `f${s.frame}@${s.sec}s(MAD=${s.mad})`).join(',')}` : 'spikes=NONE';
  console.log(`  ${v.file}: ${v.width}x${v.height} @ ${v.fps} fps, ${v.durationSec}s, audio=${v.hasAudio}, ${v.sizeMB} MB | medianMAD=${v.medianMAD}, ${spikeInfo}, rec_ss=${v.recommended_ss}s`);
});
console.log('QC outputs saved to:', qcDir);
