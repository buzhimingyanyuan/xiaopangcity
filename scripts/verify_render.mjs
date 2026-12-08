#!/usr/bin/env node
/**
 * Step 5 post-render QC: Verify exact frame sync, IDR cut alignment, zero frozen frames,
 * and zero sawtooth sub-pixel jitter on the final rendered montage MP4.
 *
 * Usage:
 *   node verify_render.mjs <project_dir> <video.mp4>
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const [projectDir, videoPath] = process.argv.slice(2);
if (!projectDir || !videoPath) {
  console.error('Usage: node verify_render.mjs <project_dir> <video.mp4>');
  process.exit(1);
}

function ff(bin, args) {
  const res = spawnSync(bin, args, { windowsHide: true, maxBuffer: 128 * 1024 * 1024 });
  if (res.status !== 0) throw new Error(`${bin} failed:\n${res.stderr?.toString()}`);
  return res.stdout;
}

const cutsFile = ['ref/cuts.json', 'ref/shots_detected.json', 'assets/ref/opus55_exact_cuts.json']
  .map((rel) => path.join(projectDir, rel))
  .find((p) => fs.existsSync(p));
if (!cutsFile) throw new Error('cuts.json not found in project');
const cutsRaw = JSON.parse(fs.readFileSync(cutsFile, 'utf8'));
const cuts = Array.isArray(cutsRaw) ? cutsRaw : cutsRaw.shots;

const motionCfgPath = path.join(projectDir, 'script', 'motion_config.json');
const motionShots = fs.existsSync(motionCfgPath)
  ? new Set(Object.keys(JSON.parse(fs.readFileSync(motionCfgPath, 'utf8'))).map(Number))
  : new Set();

// 1. Stream & PTS/IDR audit
const probe = JSON.parse(ff('ffprobe', [
  '-v', 'error', '-select_streams', 'v:0', '-show_streams', '-show_frames',
  '-show_entries', 'stream=width,height,r_frame_rate,profile,level,nb_frames:frame=pts_time,key_frame',
  '-of', 'json', videoPath,
]).toString());

const vs = probe.streams[0];
const [fn, fd] = vs.r_frame_rate.split('/').map(Number);
const fps = fd ? fn / fd : Number(vs.r_frame_rate);
const frames = probe.frames;

let maxPtsErrMs = 0;
for (let i = 0; i < frames.length; i++) {
  const e = Math.abs(Number(frames[i].pts_time) - i / fps) * 1000;
  if (e > maxPtsErrMs) maxPtsErrMs = e;
}

const starts = [];
let acc = 0;
const missingIDR = [];
for (const c of cuts) {
  starts.push(acc);
  if (frames[acc]?.key_frame !== 1) missingIDR.push(`S${c.shot}@f${acc}`);
  const fCount = fps === 25 && c.frames25 ? c.frames25 : Math.round((c.end - c.start) * fps);
  acc += fCount;
}

// 2. Frame-to-frame luminance MAD & sawtooth oscillation audit
const W = 480;
const H = 270;
const raw = ff('ffmpeg', ['-v', 'error', '-i', videoPath, '-vf', `scale=${W}:${H}`, '-f', 'rawvideo', '-pix_fmt', 'gray', '-']);
const fSize = W * H;
const n = Math.floor(raw.length / fSize);
const mads = [];
for (let f = 1; f < n; f++) {
  let s = 0;
  const o1 = (f - 1) * fSize;
  const o2 = f * fSize;
  for (let i = 0; i < fSize; i++) s += Math.abs(raw[o2 + i] - raw[o1 + i]);
  mads.push(s / fSize);
}

let cutPeaks = 0;
const fastMads = [];
for (let k = 1; k < starts.length; k++) {
  const f = starts[k];
  const m = mads[f - 1] ?? 0;
  const prev = mads[f - 2] ?? 0;
  const next = mads[f] ?? 0;
  if (m > prev * 1.5 && m > next * 1.5 && m > 12) cutPeaks++;
  if (k >= 4) fastMads.push(m);
}

let motionFrozen = 0;
const jitteryStatic = [];
for (let k = 0; k < starts.length; k++) {
  const f0 = starts[k];
  const f1 = k + 1 < starts.length ? starts[k + 1] : n;
  const intra = mads.slice(f0, f1 - 1);
  if (intra.length < 3) continue;
  const shotNum = k + 1;
  if (motionShots.has(shotNum)) {
    motionFrozen += intra.filter((x) => x < 0.05).length;
  } else {
    // Detect high-frequency sawtooth alternating jumps (the classic `zoompan` bug)
    let altScore = 0;
    for (let i = 1; i < intra.length - 1; i++) {
      const d1 = intra[i] - intra[i - 1];
      const d2 = intra[i + 1] - intra[i];
      if (d1 * d2 < 0) {
        const swing = Math.min(Math.abs(d1), Math.abs(d2)) / Math.max(0.05, Math.min(intra[i], intra[i - 1], intra[i + 1]));
        if (swing > 0.35) altScore++;
      }
    }
    if (altScore >= 2) {
      jitteryStatic.push({ shot: shotNum, altSwings: altScore, sample: intra.slice(0, 8).map((x) => +x.toFixed(2)) });
    }
  }
}

console.log(`=== RENDER VERIFICATION: ${path.basename(videoPath)} ===`);
console.log(`Stream: ${vs.width}x${vs.height} @ ${fps}fps, ${frames.length}/${acc} frames, ${vs.profile}@L${vs.level}`);
console.log(`PTS max drift: ${maxPtsErrMs.toFixed(3)} ms | Missing IDR cuts: ${missingIDR.length ? missingIDR.join(',') : 'NONE'}`);
console.log(`Exact cut peaks: ${cutPeaks}/${starts.length - 1} | Fast cuts (S04-S38): avgMAD=${(fastMads.reduce((a, b) => a + b, 0) / fastMads.length).toFixed(1)}, minMAD=${Math.min(...fastMads).toFixed(1)}`);
console.log(`Motion clips frozen frames: ${motionFrozen} | Static shots with sawtooth jitter: ${jitteryStatic.length}`);
if (jitteryStatic.length) {
  jitteryStatic.slice(0, 5).forEach((j) => console.log(`  WARN jitter S${j.shot}: swings=${j.altSwings}, mads=[${j.sample.join(', ')}]`));
  process.exitCode = 1;
}
