#!/usr/bin/env node
/**
 * Step 1 helper: Extract reference audio & detect exact frame-level hard cuts.
 * Usage: node extract_cuts.mjs <ref_video.mp4> <out_dir> [--threshold 1.0]
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
const videoPath = args[0];
const outDir = args[1];
const threshIdx = args.indexOf('--threshold');
const hDiffThresh = threshIdx >= 0 ? Number(args[threshIdx + 1]) : 1.0;

if (!videoPath || !outDir) {
  console.error('Usage: node extract_cuts.mjs <ref_video.mp4> <out_dir> [--threshold 1.0]');
  process.exit(1);
}

fs.mkdirSync(outDir, { recursive: true });

function run(bin, binArgs, opts = {}) {
  const res = spawnSync(bin, binArgs, { windowsHide: true, maxBuffer: 200 * 1024 * 1024, ...opts });
  if (res.status !== 0) {
    throw new Error(`${bin} failed (${res.status}): ${res.stderr?.toString() || ''}`);
  }
  return res.stdout;
}

// 1. Probe video metadata
const probe = JSON.parse(
  run('ffprobe', ['-v', 'error', '-show_format', '-show_streams', '-of', 'json', videoPath]).toString()
);
const vStream = probe.streams.find((s) => s.codec_type === 'video');
const [fpsNum, fpsDen] = (vStream.r_frame_rate || '25/1').split('/').map(Number);
const fps = fpsNum / (fpsDen || 1);

// 2. Extract lossless WAV & M4A audio
const wavOut = path.join(outDir, 'audio.wav');
const m4aOut = path.join(outDir, 'audio.m4a');
run('ffmpeg', ['-y', '-v', 'error', '-i', videoPath, '-vn', '-acodec', 'pcm_s16le', '-ar', '48000', '-ac', '2', wavOut]);
run('ffmpeg', ['-y', '-v', 'error', '-i', videoPath, '-vn', '-c:a', 'copy', m4aOut]);

// 3. Decode downscaled RGB24 frames and compute histogram diff per frame
const W = 160;
const H = 90;
const frameSize = W * H * 3;
const buf = run('ffmpeg', [
  '-v', 'error', '-i', videoPath,
  '-vf', `scale=${W}:${H}`,
  '-f', 'rawvideo', '-pix_fmt', 'rgb24', 'pipe:1',
]);
const numFrames = Math.floor(buf.length / frameSize);

function frameHist(offset) {
  const hist = new Float64Array(48);
  const n = W * H;
  for (let i = 0; i < frameSize; i += 3) {
    hist[buf[offset + i] >> 4]++;
    hist[16 + (buf[offset + i + 1] >> 4)]++;
    hist[32 + (buf[offset + i + 2] >> 4)]++;
  }
  for (let k = 0; k < 48; k++) hist[k] /= n;
  return hist;
}

const cutFrames = [0];
let prevHist = frameHist(0);
for (let f = 1; f < numFrames; f++) {
  const curHist = frameHist(f * frameSize);
  let hDiff = 0;
  for (let k = 0; k < 48; k++) hDiff += Math.abs(curHist[k] - prevHist[k]);
  prevHist = curHist;
  if (hDiff > hDiffThresh) cutFrames.push(f);
}

const shots = cutFrames.map((startFrame, idx) => {
  const endFrame = idx + 1 < cutFrames.length ? cutFrames[idx + 1] : numFrames;
  const frames = endFrame - startFrame;
  return {
    shot: idx + 1,
    startFrame,
    endFrame,
    frames,
    start: +(startFrame / fps).toFixed(3),
    end: +(endFrame / fps).toFixed(3),
    dur: +(frames / fps).toFixed(3),
    midFrame: Math.min(endFrame - 1, startFrame + Math.floor(frames / 2)),
  };
});

const outJson = {
  source: path.resolve(videoPath),
  fps,
  total_frames: numFrames,
  total_duration_sec: +(numFrames / fps).toFixed(3),
  threshold: hDiffThresh,
  shots,
};
fs.writeFileSync(path.join(outDir, 'cuts.json'), JSON.stringify(outJson, null, 2), 'utf8');

// 4. Build visual contact sheet of detected shots
const cols = 6;
const rows = Math.ceil(shots.length / cols);
const selectExpr = shots.map((s) => `eq(n\\,${s.midFrame})`).join('+');
const sheetOut = path.join(outDir, 'contact_sheet.png');
run('ffmpeg', [
  '-y', '-v', 'error', '-i', videoPath,
  '-vf', `select='${selectExpr}',scale=320:180,tile=${cols}x${rows}`,
  '-frames:v', '1', '-fps_mode', 'vfr', sheetOut,
]);

console.log(`Extracted ${shots.length} shots (${numFrames} frames @ ${fps} fps = ${(numFrames / fps).toFixed(2)}s)`);
console.log(`Audio WAV: ${wavOut}`);
console.log(`Cuts JSON: ${path.join(outDir, 'cuts.json')}`);
console.log(`Contact Sheet: ${sheetOut}`);
