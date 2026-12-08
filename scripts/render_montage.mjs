#!/usr/bin/env node
/**
 * Step 5 helper: Universal 25fps (native PAL 1:1) 1920x1080 city arc montage compositor.
 * - Zero duplicate-frame judder on 24fps AI motion clips via 1:1 PAL cadence (setpts=N/(25*TB))
 * - Zero-jitter sub-pixel bicubic micro-zoom via FFmpeg `perspective` (NEVER `zoompan`!)
 *   anchored strictly at y=54% (ay=583) with smoothstep easing
 * - Automatic subtle graduated-ND sky darkening when white-text contrast < 4.6
 * - Clean High@L4.0 bitrate cap (~6-8 Mbps) + forced IDR keyframes on all 38 cuts
 * - Centered bilingual serif typography (no top HUD bar) + 12-frame QC verification sheet
 *
 * Usage:
 *   node render_montage.mjs --project <project_dir> [--out <output.mp4>] [--fps 25] [--no-motion] [--no-zoom]
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const argv = process.argv.slice(2);
const getArg = (flag) => {
  const i = argv.indexOf(flag);
  return i >= 0 ? argv[i + 1] : '';
};

const baseDir = getArg('--project') || process.cwd();
const noMotion = argv.includes('--no-motion');
const noZoom = argv.includes('--no-zoom');
const FPS = Number(getArg('--fps') || 25);
const outFile = getArg('--out') || path.join(baseDir, 'output', 'final_20s.mp4');

const shotsDir = path.join(baseDir, 'assets', 'shots');
const videoDir = path.join(baseDir, 'assets', 'video');
const outDir = path.dirname(outFile);
const qcOut = path.join(outDir, 'verify_keyframes.png');
const tmpDir = path.join(outDir, '.render_tmp_' + Date.now());

fs.mkdirSync(outDir, { recursive: true });
fs.mkdirSync(tmpDir, { recursive: true });

function runFF(bin, args, asBuffer = false) {
  const res = spawnSync(bin, args, { windowsHide: true, maxBuffer: 128 * 1024 * 1024 });
  if (res.status !== 0) {
    throw new Error(`${bin} failed (${res.status}):\n${res.stderr?.toString()}`);
  }
  return asBuffer ? res.stdout : res.stdout.toString();
}

function firstExisting(candidates) {
  for (const c of candidates) {
    if (c && fs.existsSync(c)) return c;
  }
  return null;
}

function probeVideoFps(filePath) {
  const raw = runFF('ffprobe', [
    '-v', 'error', '-select_streams', 'v:0',
    '-show_entries', 'stream=r_frame_rate', '-of', 'default=noprint_wrappers=1:nokey=1',
    filePath,
  ]).trim();
  if (raw.includes('/')) {
    const [n, d] = raw.split('/').map(Number);
    return d ? n / d : 24;
  }
  return Number(raw) || 24;
}

// Compute minimal upper-sky exposure gain (0.66..1.00) so white title contrast reaches >= 4.6
function calcSkyGain(mediaPath, ss = null) {
  const W = 192;
  const H = 108;
  const args = ss !== null
    ? ['-v', 'error', '-ss', String(ss), '-i', mediaPath, '-frames:v', '1', '-vf', `scale=${W}:${H}`, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-']
    : ['-v', 'error', '-i', mediaPath, '-frames:v', '1', '-vf', `scale=${W}:${H}`, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'];
  const buf = runFF('ffmpeg', args, true);
  if (buf.length < W * H * 3) return 1.0;

  const lin = (v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  };
  const samples = [];
  for (let y = 20; y <= 34; y++) {
    for (let x = 56; x <= 136; x++) {
      const k = (y * W + x) * 3;
      samples.push([buf[k], buf[k + 1], buf[k + 2]]);
    }
  }
  const crAtGain = (gain) => {
    const vals = samples.map(([r, g, b]) => {
      const lBg = 0.2126 * lin(r * gain) + 0.7152 * lin(g * gain) + 0.0722 * lin(b * gain);
      return (1.0 + 0.05) / (lBg + 0.05);
    });
    vals.sort((a, b) => a - b);
    return vals[Math.floor(vals.length * 0.1)]; // 10th percentile contrast
  };
  let gain = 1.0;
  while (crAtGain(gain) < 4.6 && gain > 0.66) {
    gain = +(gain - 0.02).toFixed(2);
  }
  return gain;
}

// Smooth full-width graduated ND filter ending seamlessly at y=540 (zero text-box halo)
function skyGradeFilter(gain) {
  if (gain >= 0.99) return '';
  const k = `(${gain}+${(1 - gain).toFixed(3)}*clip((Y-360)/180,0,1))`;
  return `,geq=r='r(X,Y)*${k}':g='g(X,Y)*${k}':b='b(X,Y)*${k}'`;
}

// True floating-point sub-pixel bicubic micro-zoom via `perspective` (zero integer-truncation jitter!)
function perspectiveMicroZoom(clipFrames, zoomSpan, ax = 960, ay = 583) {
  const denom = Math.max(1, clipFrames - 1);
  const p = `((in-1)/${denom})`;
  const ease = `(${p}*${p}*(3-2*${p}))`;
  const zoom = `(1+${zoomSpan}*${ease})`;
  const coord = (edge, anchor) => `(${anchor}+(${edge}-${anchor})/${zoom})`;
  const l = coord(0, ax);
  const r = coord('W', ax);
  const t = coord(0, ay);
  const b = coord('H', ay);
  return `perspective=x0=${l}:x1=${r}:x2=${l}:x3=${r}:y0=${t}:y1=${t}:y2=${b}:y3=${b}:sense=source:interpolation=cubic:eval=frame`;
}

// 1. Resolve storyboard, cuts, audio, fonts, and optional motion config
const sbPath = firstExisting([
  path.join(baseDir, 'script', 'storyboard_plan_a.json'),
  path.join(baseDir, 'script', 'storyboard.json'),
]);
if (!sbPath) throw new Error(`No storyboard JSON found in ${path.join(baseDir, 'script')}`);
const rawSb = JSON.parse(fs.readFileSync(sbPath, 'utf8'));
const sbItems = Array.isArray(rawSb) ? rawSb : rawSb.shots;

const cutsPath = firstExisting([
  path.join(baseDir, 'ref', 'cuts.json'),
  path.join(baseDir, 'ref', 'shots_detected.json'),
  path.join(baseDir, 'assets', 'ref', 'opus55_exact_cuts.json'),
]);
const cutsRaw = cutsPath ? JSON.parse(fs.readFileSync(cutsPath, 'utf8')) : null;
const cutsList = cutsRaw ? (Array.isArray(cutsRaw) ? cutsRaw : cutsRaw.shots) : null;

const audioPath = firstExisting([
  path.join(baseDir, 'ref', 'audio.wav'),
  path.join(baseDir, 'ref', 'opus55_ref_audio.wav'),
  path.join(baseDir, 'assets', 'audio', 'opus55_original.wav'),
  path.join(baseDir, 'ref', 'audio.m4a'),
]);
if (!audioPath) throw new Error('Reference audio (.wav / .m4a) not found in ref/ or assets/audio/');

const winFonts = path.join(process.env.SystemRoot || 'C:/Windows', 'Fonts');
const cnFont = firstExisting([
  path.join(winFonts, 'NotoSerifSC-VF.ttf'),
  path.join(winFonts, 'STSONG.TTF'),
  path.join(winFonts, 'simsun.ttc'),
  '/System/Library/Fonts/Songti.ttc',
  '/usr/share/fonts/opentype/noto/NotoSerifCJK-Regular.ttc',
]);
const enFont = firstExisting([
  path.join(winFonts, 'georgia.ttf'),
  path.join(winFonts, 'times.ttf'),
  '/System/Library/Fonts/Supplemental/Georgia.ttf',
  '/usr/share/fonts/truetype/dejavu/DejaVuSerif.ttf',
]);
if (!cnFont || !enFont) throw new Error(`Missing serif fonts (cn=${cnFont}, en=${enFont})`);

const escapeFont = (p) => p.replace(/\\/g, '/').replace(/:/g, '\\:');
const escapeText = (s) => String(s || '').replace(/\\/g, '\\\\').replace(/:/g, '\\:').replace(/'/g, "\\'");

const motionConfigPath = path.join(baseDir, 'script', 'motion_config.json');
let motionMap = {};
if (!noMotion) {
  if (fs.existsSync(motionConfigPath)) {
    motionMap = JSON.parse(fs.readFileSync(motionConfigPath, 'utf8'));
  } else if (fs.existsSync(videoDir)) {
    for (const [k, def] of [
      ['1', { file: 'assets/video/shot_01_muse.mp4', ss: 0.4, speed: 1.0 }],
      ['2', { file: 'assets/video/shot_02_muse.mp4', ss: 0.0, speed: 1.0 }],
      ['38', { file: 'assets/video/shot_38_muse.mp4', ss: 1.5, speed: 1.0 }],
    ]) {
      if (fs.existsSync(path.join(baseDir, def.file))) motionMap[k] = def;
    }
  }
}

const imgFiles = fs.readdirSync(shotsDir);

function resolveShotImage(item, idx) {
  const num = item.shot || idx + 1;
  const nn = String(num).padStart(2, '0');
  const found = firstExisting([
    item.file ? path.join(shotsDir, item.file) : null,
    path.join(shotsDir, `shot_${nn}.png`),
    path.join(shotsDir, `shot_${nn}_night.png`),
    path.join(shotsDir, `shot_${nn}.jpg`),
  ]);
  if (found) return found;
  const fuzzy = imgFiles.find((f) => new RegExp(`^(shot_|S)${nn}[^0-9].*\\.(png|jpg|jpeg)$`, 'i').test(f));
  if (fuzzy) return path.join(shotsDir, fuzzy);
  throw new Error(`Missing shot image for shot ${num}`);
}

const rgbToYuv = 'scale=out_color_matrix=bt709:out_range=tv:flags=bicubic+accurate_rnd+full_chroma_int,format=yuv420p,setsar=1';

try {
  const clipPaths = [];
  const cutStartsSec = [];
  let totalFrames = 0;

  for (let i = 0; i < sbItems.length; i++) {
    const item = sbItems[i];
    const shotNum = item.shot || i + 1;
    const cut = cutsList?.[i] || item;
    const startSec = cut.start ?? cut.startSec ?? item.start;
    const endSec = cut.end ?? cut.endSec ?? item.end;
    const clipFrames = FPS === 25 && cut.frames25 ? cut.frames25 : Math.round((endSec - startSec) * FPS);
    const durSec = +(clipFrames / FPS).toFixed(4);
    cutStartsSec.push((totalFrames / FPS).toFixed(3));
    totalFrames += clipFrames;

    const cn = item.displayCn || item.title_zh || '';
    const en = (item.displayEn || item.title_en || '').toUpperCase();
    const isLight = item.backdrop === 'light' || item.textColor === '#161616';
    const isFinale = shotNum === sbItems.length;

    const mainColor = isLight ? '#171513' : '#FFFFFF';
    const subColor = isLight ? '#171513@0.76' : '#FFFFFF@0.88';
    const shadow = isLight ? '' : ':shadowcolor=black@0.42:shadowx=0:shadowy=3';

    let drawFilter = '';
    if (isFinale && cn) {
      const spacedCn = cn.length <= 3 ? cn.split('').join('  ') : cn;
      const spacedEn = en.length <= 10 ? en.split('').join(' ') : en;
      const alphaExpr = 'if(lt(t,0.36),t/0.36,1)';
      drawFilter =
        `,drawtext=fontfile='${escapeFont(cnFont)}':text='${escapeText(spacedCn)}':fontcolor=${mainColor}:fontsize=116:borderw=0.8:bordercolor=${mainColor}:x=(w-text_w)/2:y=205:alpha='${alphaExpr}'${shadow}` +
        (spacedEn
          ? `,drawtext=fontfile='${escapeFont(enFont)}':text='${escapeText(spacedEn)}':fontcolor=${subColor}:fontsize=34:x=(w-text_w)/2:y=350:alpha='${alphaExpr}'${shadow}`
          : '');
    } else if (cn) {
      drawFilter =
        `,drawtext=fontfile='${escapeFont(cnFont)}':text='${escapeText(cn)}':fontcolor=${mainColor}:fontsize=68:borderw=0.6:bordercolor=${mainColor}:x=(w-text_w)/2:y=216${shadow}` +
        (en
          ? `,drawtext=fontfile='${escapeFont(enFont)}':text='${escapeText(en)}':fontcolor=${subColor}:fontsize=26:x=(w-text_w)/2:y=304${shadow}`
          : '');
    }

    const clipOut = path.join(tmpDir, `clip_${String(shotNum).padStart(2, '0')}.mp4`);
    const motion = motionMap[String(shotNum)];

    if (motion) {
      const mPath = path.isAbsolute(motion.file) ? motion.file : path.join(baseDir, motion.file);
      const speed = Number(motion.speed ?? 1.0);
      const ss = Number(motion.ss ?? 0.0);
      const srcFps = probeVideoFps(mPath);
      const usePal1to1 = Math.abs(speed - 1.0) < 0.01 && FPS === 25 && srcFps >= 23.5 && srcFps <= 25.5;
      const paceFilter = usePal1to1
        ? `setpts=N/(${FPS}*TB)`
        : `setpts=(PTS-STARTPTS)/${speed},fps=${FPS},setpts=N/(${FPS}*TB)`;

      const skyGain = !isLight ? (motion.skyGain ?? calcSkyGain(mPath, ss)) : 1.0;
      if (skyGain < 0.99) console.log(`  S${String(shotNum).padStart(2, '0')} (${cn}): auto skyGain=${skyGain.toFixed(2)}`);
      const vf =
        `${paceFilter},scale=1920:1080:flags=lanczos,unsharp=3:3:0.30,format=gbrp${skyGradeFilter(skyGain)}` +
        `${drawFilter},${rgbToYuv}`;

      runFF('ffmpeg', [
        '-y', '-v', 'error', '-ss', String(ss), '-i', mPath,
        '-an', '-vf', vf, '-r', String(FPS), '-fps_mode', 'cfr', '-frames:v', String(clipFrames),
        '-c:v', 'libx264', '-crf', '12', '-bf', '0', '-g', '1', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p',
        '-color_range', 'tv', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709',
        clipOut,
      ]);
    } else {
      const imgPath = resolveShotImage(item, i);
      const skyGain = !isLight ? calcSkyGain(imgPath) : 1.0;
      if (skyGain < 0.99) console.log(`  S${String(shotNum).padStart(2, '0')} (${cn}): auto skyGain=${skyGain.toFixed(2)}`);

      if (noZoom || clipFrames <= 1) {
        const vf = `scale=1920:1080:flags=lanczos,format=gbrp${skyGradeFilter(skyGain)}${drawFilter},${rgbToYuv}`;
        runFF('ffmpeg', [
          '-y', '-v', 'error', '-loop', '1', '-framerate', String(FPS), '-i', imgPath,
          '-an', '-vf', vf, '-r', String(FPS), '-fps_mode', 'cfr', '-frames:v', String(clipFrames),
          '-c:v', 'libx264', '-crf', '12', '-bf', '0', '-g', '1', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p',
          '-color_range', 'tv', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709',
          clipOut,
        ]);
      } else {
        // Grade single plate first (fast), loop to exact frame count, then sub-pixel cubic `perspective` zoom
        const zoomSpan = +Math.min(0.015, Math.max(0.007, durSec * 0.018)).toFixed(4);
        const move = perspectiveMicroZoom(clipFrames, zoomSpan, 960, 583);
        const vf =
          `scale=1920:1080:flags=lanczos,format=gbrp${skyGradeFilter(skyGain)},` +
          `loop=loop=${clipFrames - 1}:size=1:start=0,setpts=N/(${FPS}*TB),` +
          `${move}${drawFilter},${rgbToYuv}`;
        runFF('ffmpeg', [
          '-y', '-v', 'error', '-i', imgPath,
          '-an', '-vf', vf, '-r', String(FPS), '-fps_mode', 'cfr', '-frames:v', String(clipFrames),
          '-c:v', 'libx264', '-crf', '12', '-bf', '0', '-g', '1', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p',
          '-color_range', 'tv', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709',
          clipOut,
        ]);
      }
    }
    clipPaths.push(clipOut);
  }

  const totalSec = +(totalFrames / FPS).toFixed(3);
  const concatList = path.join(tmpDir, 'concat.txt');
  fs.writeFileSync(concatList, clipPaths.map((p) => `file '${p.replace(/\\/g, '/')}'`).join('\n'), 'utf8');

  console.log(`Rendered ${clipPaths.length} clips (${totalFrames} frames @ ${FPS}fps = ${totalSec}s, perspectiveMicroZoom=${!noZoom}). Muxing audio...`);
  const fadeStart = Math.max(0, +(totalSec - 0.08).toFixed(3));
  runFF('ffmpeg', [
    '-y', '-v', 'error',
    '-f', 'concat', '-safe', '0', '-i', concatList,
    '-i', audioPath,
    '-map', '0:v:0', '-map', '1:a:0',
    '-r', String(FPS), '-fps_mode', 'cfr',
    '-c:v', 'libx264', '-profile:v', 'high', '-level', '4.0',
    '-crf', '17', '-maxrate', '8M', '-bufsize', '16M', '-g', String(FPS * 2),
    '-force_key_frames', cutStartsSec.join(','),
    '-preset', 'slow', '-pix_fmt', 'yuv420p',
    '-color_range', 'tv', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709',
    '-af', `aresample=48000,apad=whole_dur=${totalSec},atrim=0:${totalSec},asetpts=PTS-STARTPTS,afade=t=out:st=${fadeStart}:d=0.08`,
    '-c:a', 'aac', '-b:a', '256k', '-ar', '48000', '-ac', '2',
    '-movflags', '+faststart', '-t', String(totalSec),
    outFile,
  ]);

  // Build 12-frame QC verification contact sheet
  const sampleTimes = [0.5, 1.7, 3.5, 4.5, 6.7, 8.4, 10.8, 12.6, 13.15, 14.05, 16.8, Math.max(17.5, totalSec - 0.3)];
  const qcInputs = [];
  const qcFilters = [];
  sampleTimes.forEach((t, idx) => {
    qcInputs.push('-ss', String(Math.min(t, totalSec - 0.05)), '-i', outFile);
    qcFilters.push(`[${idx}:v]scale=480:270[q${idx}]`);
  });
  qcFilters.push('[q0][q1][q2][q3]hstack=inputs=4[qr0]');
  qcFilters.push('[q4][q5][q6][q7]hstack=inputs=4[qr1]');
  qcFilters.push('[q8][q9][q10][q11]hstack=inputs=4[qr2]');
  qcFilters.push('[qr0][qr1][qr2]vstack=inputs=3[qout]');
  runFF('ffmpeg', [
    '-y', '-v', 'error', ...qcInputs,
    '-filter_complex', qcFilters.join(';'),
    '-map', '[qout]', '-frames:v', '1', qcOut,
  ]);

  const probeJson = runFF('ffprobe', [
    '-v', 'error',
    '-show_entries', 'format=duration,size,bit_rate:stream=codec_type,codec_name,profile,level,width,height,r_frame_rate,nb_frames,sample_rate,channels,duration',
    '-of', 'json', outFile,
  ]);
  console.log('FINAL PROBE:', probeJson);
  console.log('DONE! Video:', outFile);
  console.log('QC Sheet:', qcOut);
} finally {
  fs.rmSync(tmpDir, { recursive: true, force: true });
}
