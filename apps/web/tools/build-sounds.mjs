// Builds the game's sounds from public-domain and CC0 recordings plus synthesis (see public/sounds/CREDITS.md).
// Usage: node tools/build-sounds.mjs <folder with the downloaded recordings> [only these sounds ...]
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Mp3Encoder } from '@breezystack/lamejs';
import { OggVorbisDecoder } from '@wasm-audio-decoders/ogg-vorbis';
import { FLACDecoder } from '@wasm-audio-decoders/flac';

const [, , source, ...only] = process.argv;
const wanted = (name) => only.length === 0 || only.includes(name);
if (!source) throw new Error('Pass the folder that holds the recordings.');
const out = path.join(path.dirname(fileURLToPath(import.meta.url)), '../public/sounds');
await mkdir(out, { recursive: true });

const RATE = 44100;
const LOOP_RATE = 22050;
const { PI, abs, exp, floor, max, min, sin } = Math;

// ---------------------------------------------------------------- signals (mono Float32Array at RATE)
async function read(file) {
  const flac = file.endsWith('.flac');
  const decoder = flac ? new FLACDecoder() : new OggVorbisDecoder();
  await decoder.ready;
  const { channelData, sampleRate } = await decoder.decodeFile(new Uint8Array(await readFile(path.join(source, file))));
  decoder.free();
  const mono = channelData[0].map((v, i) => channelData.reduce((s, c) => s + c[i], 0) / channelData.length);
  return resample(mono, sampleRate, RATE);
}
const rpg = (n) => read(`rpg/x/OGG/${n}.ogg`);
const names = { sfx1: 'sfx1/x', sfx2: 'sfx2/x' };
async function sfx(pack, n) {
  const { readdir } = await import('node:fs/promises');
  const files = await readdir(path.join(source, names[pack]), { recursive: true });
  const hit = files.find((f) => path.basename(f) === `${pack === 'sfx2' ? 'sfx100v2_' : ''}${n}.ogg`);
  return read(path.join(names[pack], hit));
}
function resample(x, from, to) {
  if (from === to) return Float32Array.from(x);
  const y = new Float32Array(floor((x.length * to) / from));
  for (let i = 0; i < y.length; i++) { const p = (i * from) / to; const k = floor(p); y[i] = x[k] + ((x[k + 1] ?? 0) - x[k]) * (p - k); }
  return y;
}
/** Slower and deeper for k < 1. */
const pitch = (x, k) => resample(x, k * RATE, RATE);
const make = (seconds, f) => Float32Array.from({ length: floor(seconds * RATE) }, (_, i) => f(i / RATE, i));
const cut = (x, a, b = x.length / RATE) => x.slice(floor(a * RATE), floor(b * RATE));
const gain = (x, k) => x.map((v) => v * k);
const add = (...parts) => {
  const y = new Float32Array(max(...parts.map(([x, at = 0]) => floor(at * RATE) + x.length)));
  for (const [x, at = 0, k = 1] of parts) { const o = floor(at * RATE); for (let i = 0; i < x.length; i++) y[o + i] += x[i] * k; }
  return y;
};
const shape = (x, a, r) => x.map((v, i) => v * min(1, i / (a * RATE + 1)) * min(1, (x.length - i) / (r * RATE + 1)));
let seed = 7;
const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 1073741823.5 - 1; };
const noise = (s) => make(s, rnd);
/** State-variable filter; `f` may be a function of time. */
function filter(x, type, f, q = 0.8) {
  let [low, band] = [0, 0];
  return x.map((v, i) => {
    const hz = typeof f === 'function' ? f(i / RATE) : f;
    const k = min(1.2, 2 * sin((PI * min(hz, RATE / 7)) / RATE));
    let high = 0;
    for (let n = 0; n < 2; n++) { low += (k / 1.4) * band; high = v - low - band / q; band += (k / 1.4) * high; }
    return type === 'low' ? low : type === 'high' ? high : band;
  });
}
/** Small room or long carriage reverb: feedback combs into allpasses. */
function reverb(x, { seconds = 1.2, wet = 0.35, damp = 0.4 } = {}) {
  const input = add([x], [new Float32Array(1), x.length / RATE + seconds]);
  const sum = new Float32Array(input.length);
  for (const d of [0.0297, 0.0371, 0.0411, 0.0437, 0.0533, 0.0617]) {
    const n = floor(d * RATE); const buffer = new Float32Array(n); const g = 10 ** ((-3 * d) / seconds); let last = 0;
    for (let i = 0; i < input.length; i++) { const v = buffer[i % n]; last = v * (1 - damp) + last * damp; buffer[i % n] = input[i] + last * g; sum[i] += v / 6; }
  }
  for (const d of [0.005, 0.0017]) {
    const n = floor(d * RATE); const buffer = new Float32Array(n);
    for (let i = 0; i < sum.length; i++) { const b = buffer[i % n]; const v = -sum[i] * 0.7 + b; buffer[i % n] = sum[i] + v * 0.7; sum[i] = v; }
  }
  return input.map((v, i) => v * (1 - wet * 0.4) + sum[i] * wet * 2.2);
}
const partials = (hz, list, seconds, decay) => make(seconds, (t) => list.reduce((s, [r, a, d = 1]) => s + a * sin(2 * PI * hz * r * t) * exp((-t * d) / decay), 0) * min(1, t * 400));
function trim(x, floorDb = -52) {
  const level = 10 ** (floorDb / 20) * max(...chunkPeaks(x));
  let [a, b] = [0, x.length - 1];
  while (a < b && abs(x[a]) < level) a++;
  while (b > a && abs(x[b]) < level) b--;
  return x.slice(max(0, a - 60), min(x.length, b + 600));
}
const chunkPeaks = (x) => { const p = []; for (let i = 0; i < x.length; i += 4096) p.push(x.subarray(i, i + 4096).reduce((m, v) => max(m, abs(v)), 0)); return p; };
const normal = (x, peak = 0.85) => { const m = max(...chunkPeaks(x)) || 1; return x.map((v) => (v / m) * peak); };
const rms = (x) => Math.sqrt(x.reduce((s, v) => s + v * v, 0) / x.length);
/** Crossfades the end into the beginning so the loop has no seam. */
function loop(x, fade = 1.5) {
  const n = floor(fade * RATE); const y = x.slice(0, x.length - n);
  for (let i = 0; i < n; i++) { const t = i / n; y[i] = x[i] * Math.sqrt(t) + x[x.length - n + i] * Math.sqrt(1 - t); }
  return y;
}
const soft = (x, k) => x.map((v) => Math.tanh(v * k));
/** Louder without a higher peak. */
const dense = (x) => soft(normal(x), 2.4);
const reverse = (x) => Float32Array.from(x).reverse();
/** A throat: harmonics of a wandering pitch, strongest where the mouth resonates. */
function throat(seconds, pitchAt, formants, harmonics = 16) {
  let phase = 0;
  return make(seconds, (t) => {
    const f = pitchAt(t); phase += f / RATE;
    let s = 0;
    for (let h = 1; h <= harmonics && f * h < 15000; h++) {
      let weight = 0.04;
      for (const [hz, wide, k] of formants) weight += k * exp(-(((f * h - hz) / wide) ** 2));
      s += weight * sin(2 * PI * phase * h + h * h);
    }
    return s;
  });
}
/** Fast beating between 30 and 150 times a second is what makes a scream sound like danger. */
const rough = (x, hz, depth) => x.map((v, i) => v * (1 - depth + depth * sin((2 * PI * hz * i) / RATE)));
/** Full strength from the first instant, then a tail. */
const burst = (x, hold, fall) => x.map((v, i) => v * min(1, i / 60) * exp(-max(0, i / RATE - hold) * fall));

// ---------------------------------------------------------------- files
const int16 = (x) => Int16Array.from(x, (v) => max(-1, min(1, v)) * 32767);
const report = [];
const note = (name, x, bytes) => report.push(`${name.padEnd(15)} ${(x.length / RATE).toFixed(2)}s  peak ${max(...chunkPeaks(x)).toFixed(2)}  rms ${rms(x).toFixed(3)}  ${Math.round(bytes / 1024)} KB`);
async function shot(name, x, peak = 0.85, kbps = 96) {
  if (!wanted(name)) return;
  const y = shape(normal(trim(x), peak), 0.001, 0.03);
  const encoder = new Mp3Encoder(1, RATE, kbps);
  const pcm = int16(y); const chunks = [];
  for (let i = 0; i < pcm.length; i += 1152) chunks.push(encoder.encodeBuffer(pcm.subarray(i, i + 1152)));
  chunks.push(encoder.flush());
  const data = Buffer.concat(chunks.map((c) => Buffer.from(c)));
  await writeFile(path.join(out, `${name}.mp3`), data);
  note(name, y, data.length);
}
/** Loops stay uncompressed: MP3 pads its ends, which would click on every turn. */
async function cycle(name, x, level) {
  if (!wanted(name)) return;
  const y = resample(loop(filter(x, 'low', 9000)), RATE, LOOP_RATE);
  const k = min(level / rms(y), 0.95 / max(...chunkPeaks(y)));
  const pcm = int16(y.map((v) => v * k));
  const head = Buffer.alloc(44);
  head.write('RIFF', 0); head.writeUInt32LE(36 + pcm.byteLength, 4); head.write('WAVEfmt ', 8); head.writeUInt32LE(16, 16); head.writeUInt16LE(1, 20); head.writeUInt16LE(1, 22);
  head.writeUInt32LE(LOOP_RATE, 24); head.writeUInt32LE(LOOP_RATE * 2, 28); head.writeUInt16LE(2, 32); head.writeUInt16LE(16, 34); head.write('data', 36); head.writeUInt32LE(pcm.byteLength, 40);
  await writeFile(path.join(out, `${name}.wav`), Buffer.concat([head, Buffer.from(pcm.buffer)]));
  report.push(`${name.padEnd(15)} loop ${(y.length / LOOP_RATE).toFixed(1)}s  rms ${(rms(y) * k).toFixed(3)}  seam ${(abs(y[0] - y[y.length - 1]) / rms(y.map((v, i) => v - (y[i - 1] ?? v)))).toFixed(1)}x of a normal step  ${Math.round(pcm.byteLength / 1024)} KB`);
}

const jobs = [
  async () => {
    const ride = await read('Complete_train_ride_4_minutes.ogg');
    // The steadiest 16 seconds: full speed, no brakes and no announcements.
    let best = [0, Infinity];
    for (let t = 30; t < 190; t += 4) {
      const levels = Array.from({ length: 16 }, (_, k) => rms(ride.subarray((t + k) * RATE, (t + k + 1) * RATE)));
      const mean = levels.reduce((a, b) => a + b) / 16;
      const spread = Math.sqrt(levels.reduce((s, v) => s + (v - mean) ** 2, 0) / 16) / mean - mean * 0.8;
      if (spread < best[1]) best = [t, spread];
    }
    const steady = cut(ride, best[0], best[0] + 15.5);
    await cycle('train', filter(steady, 'high', 35), 0.12);
    await cycle('tunnel', add([filter(steady, 'low', 420), 0, 1.4], [filter(noise(15.5), 'band', (t) => 260 + 90 * sin((2 * PI * t) / 5), 1.4), 0, 0.05]), 0.16);
    await shot('brake', reverb(add([make(4.5, (t) => (sin(2 * PI * (2350 - 190 * t) * t + 3 * sin(2 * PI * 31 * t)) * 0.4 + sin(2 * PI * (3120 - 260 * t) * t) * 0.25) * min(1, t * 2) * exp(-max(0, t - 2.6)))], [filter(noise(4.5), 'band', (t) => 1900 - 300 * t, 3), 0, 0.5], [cut(steady, 0, 4.5), 0, 0.8])), 0.85);
  },
  async () => cycle('drone', add(
    [make(15.5, (t) => 0.5 * sin(2 * PI * 41.2 * t) + 0.35 * sin(2 * PI * 43.65 * t + sin(t * 0.4)) + 0.18 * sin(2 * PI * 61.9 * t + 2 * sin(t * 0.21)))],
    [filter(noise(15.5), 'band', (t) => 190 + 80 * sin((2 * PI * t) / 7), 5), 0, 0.5],
  ), 0.13),
  async () => cycle('whispers', reverb(add(...await Promise.all(Array.from({ length: 34 }, async (_, i) => {
    // Breath noise shaped by drifting formants: syllables without words.
    const s = 0.16 + (i % 5) * 0.06;
    const v = filter(filter(noise(s), 'band', 900 + ((i * 577) % 1900), 5), 'high', 500);
    return [shape(v, 0.05, 0.09), (i * 0.43 + ((i * 37) % 10) / 40) % 13, 0.6 + (i % 3) * 0.3];
  }))), { seconds: 1.8, wet: 0.6 }).slice(0, 13 * RATE), 0.07),
  async () => {
    const steps = await Promise.all([1, 3, 5, 8].map((n) => rpg(`footstep0${n}`)));
    for (const [i, s] of steps.entries()) await shot(`step${i + 1}`, reverb(filter(s, 'low', 3200), { seconds: 0.35, wet: 0.2 }), 0.7, 80);
    const boot = await sfx('sfx2', 'metal_hit_01');
    for (const i of [0, 1]) await shot(`boot${i + 1}`, reverb(add([pitch(steps[i * 2], 0.62), 0, 1.6], [filter(pitch(boot, 0.8 - i * 0.07), 'low', 900), 0.012, 0.3], [make(0.16, (t) => sin(2 * PI * (92 - 220 * t) * t) * exp(-t * 26)), 0, 0.7]), { seconds: 1.1, wet: 0.4 }), 0.85);
  },
  async () => {
    const door = await read('Sliding_door_of_veranda_opening.ogg');
    const tram = await read('Tram_doors_open_and_close_hiss_and_beeping.ogg');
    const latch = await rpg('metalLatch');
    const p = chunkPeaks(door); const at = max(0, (p.indexOf(max(...p)) * 4096) / RATE - 0.5);
    const slide = shape(cut(door, at, min(door.length / RATE, at + 1.2)), 0.05, 0.25);
    const slam = await sfx('sfx1', 'slam_02');
    await shot('door_open', reverb(add([normal(latch), 0, 0.5], [normal(slide), 0.06, 0.8], [filter(normal(cut(tram, 0, 1.4)), 'high', 900), 0.02, 0.12]), { seconds: 0.6, wet: 0.2 }));
    await shot('door_close', reverb(add([normal(pitch(slide, 0.94)), 0, 0.7], [normal(filter(slam, 'low', 1800)), 0.82, 0.8]), { seconds: 0.7, wet: 0.25 }));
    await shot('slam', reverb(add([normal(pitch(slam, 0.7))], [normal(await sfx('sfx1', 'metal_06')), 0.01, 0.5]), { seconds: 1.8, wet: 0.45 }), 0.95);
    await shot('door_locked', reverb(add([normal(await rpg('metalClick')), 0, 0.8], [normal(latch), 0.13, 0.6], [normal(await rpg('metalClick')), 0.3, 0.6]), { seconds: 0.4, wet: 0.2 }), 0.7);
  },
  async () => { await shot('unlock', reverb(add([normal(await sfx('sfx1', 'key_open_01'))], [normal(await rpg('metalLatch')), 0.4, 0.7]), { seconds: 0.4, wet: 0.2 })); await shot('pickup', add([normal(await rpg('handleSmallLeather')), 0, 0.8], [normal(await rpg('metalClick')), 0.05, 0.2]), 0.6, 80); await shot('paper', await rpg('bookFlip2'), 0.6, 80); },
  async () => { await shot('drawer', reverb(add([normal(await sfx('sfx1', 'wooded_box_open'))], [normal(await rpg('creak1')), 0.05, 0.2]), { seconds: 0.3, wet: 0.15 }), 0.7, 80); await shot('switch', await sfx('sfx1', 'switch_01'), 0.6, 80); await shot('cloth', await rpg('cloth2'), 0.6, 80); await shot('creak', reverb(pitch(await rpg('creak2'), 0.7), { seconds: 1.2, wet: 0.4 }), 0.7); },
  async () => { await shot('glass', reverb(await sfx('sfx1', 'glass_03'), { seconds: 1, wet: 0.35 }), 0.8); await shot('power_up', reverb(add([normal(await sfx('sfx1', 'switch_02')), 0, 0.9], [make(2.4, (t) => (sin(2 * PI * 50 * t) + 0.6 * sin(2 * PI * 100 * t) + 0.4 * sin(2 * PI * (120 + 90 * min(1, t)) * t)) * min(1, t * 2) * min(1, (2.4 - t) * 1.4) * 0.4), 0.1]), { seconds: 0.8, wet: 0.3 })); await shot('buzz', make(0.7, (t) => soft(Float32Array.of(sin(2 * PI * 100 * t) * 3 + rnd() * 0.4), 1)[0] * (sin(t * 90) > -0.2 ? 1 : 0.1) * exp(-t * 3)), 0.5, 80); },
  async () => { const wood = await sfx('sfx2', 'wood_hit_01'); const k = normal(filter(pitch(wood, 0.8), 'low', 1400)); await shot('knock', reverb(add([k], [k, 0.34, 0.9], [k, 0.68, 1]), { seconds: 1, wet: 0.4 })); await shot('bang', reverb(add([normal(pitch(await sfx('sfx1', 'metal_08'), 0.55))], [make(0.5, (t) => sin(2 * PI * (70 - 60 * t) * t) * exp(-t * 9)), 0, 0.9]), { seconds: 2, wet: 0.5 }), 0.95); },
  async () => {
    const bell = [[1, 1, 1], [2.76, 0.6, 1.6], [5.4, 0.35, 2.6], [8.9, 0.2, 4], [0.5, 0.25, 0.7]];
    await shot('bell', reverb(partials(415, bell, 3.2, 1.1), { seconds: 2, wet: 0.35 }), 0.7);
    // Music-box teeth for the lullaby: A3 C4 D4 E4.
    for (const [i, hz] of [440, 523.25, 587.33, 659.25].entries()) await shot(`note${i + 1}`, reverb(partials(hz, [[1, 1, 1], [2.0, 0.32, 1.6], [3.01, 0.2, 2.2], [6.2, 0.12, 5]], 1.8, 0.55), { seconds: 1.2, wet: 0.3 }), 0.7, 80);
    await shot('pa_chime', reverb(add(...[659.25, 523.25, 587.33, 392].map((hz, i) => [partials(hz, [[1, 1], [2, 0.25, 1.5], [3, 0.08, 2]], 1.6, 0.6), i * 0.42])), { seconds: 1.1, wet: 0.3 }), 0.5);
    const ring = make(0.95, (t) => (sin(2 * PI * 1020 * t) * 0.6 + sin(2 * PI * 1310 * t) * 0.5 + sin(2 * PI * 2450 * t) * 0.3) * (0.45 + 0.55 * Math.sign(sin(2 * PI * 17 * t))) * min(1, (0.95 - t) * 12));
    await shot('phone', reverb(add([ring], [ring, 1.25]), { seconds: 0.7, wet: 0.3 }), 0.55);
  },
  async () => { await shot('sting', reverb(add([make(2.6, (t) => [233, 247, 349, 370, 523, 554, 831].reduce((s, h, i) => s + sin(2 * PI * h * (1 + 0.012 * sin(2 * PI * (5 + i) * t)) * t + i), 0) * 0.14 * min(1, t * 60) * exp(-t * 1.5))], [normal(pitch(await sfx('sfx1', 'gong_01'), 0.6)), 0, 0.7], [filter(noise(1.2), 'high', 3000).map((v, i) => v * exp(-i / RATE * 5)), 0, 0.2]), { seconds: 2.4, wet: 0.5 }), 0.95); await shot('swell', reverb(make(4, (t) => [58, 61.5, 87, 116].reduce((s, h, i) => s + sin(2 * PI * h * t + 2 * sin(t * (1 + i * 0.3))), 0) * 0.25 * min(1, (t / 3) ** 2) * min(1, (4 - t) * 1.5)), { seconds: 1.5, wet: 0.4 }), 0.8); },
  async () => {
    const breath = await read('breath/breath.flac');
    await shot('breath', reverb(cut(breath, 0, min(3.5, breath.length / RATE)), { seconds: 0.8, wet: 0.25 }), 0.75);
    await shot('scream', reverb(add([soft(add([make(1.7, (t) => { const f = 620 + 520 * min(1, t * 5) - 260 * t + 60 * sin(2 * PI * 23 * t); let s = 0; for (let h = 1; h < 9; h++) s += sin(2 * PI * f * h * t) / h; return s * min(1, t * 30) * min(1, (1.7 - t) * 2); })], [filter(noise(1.7), 'band', 2400, 2), 0, 1.2]), 1.6)], [pitch(normal(breath), 1.6), 0, 0.5]), { seconds: 1.6, wet: 0.45 }), 0.9);
    // Everything at once and from nothing: torn voices, tearing air, and a blow to the chest.
    const voice = (base, wobble) => make(1.25, (t) => { const f = base * (1 + 0.5 * exp(-t * 9)) - 240 * t + 90 * sin(2 * PI * wobble * t) + 40 * rnd(); let s = 0; for (let h = 1; h < 11; h++) s += sin(2 * PI * f * h * t + h) / h ** 0.8; return s * min(1, t * 250) * min(1, (1.25 - t) * 2.6); });
    await shot('shriek', reverb(dense(add([soft(add([voice(880, 31), 0, 0.5], [voice(1167, 43), 0.012, 0.4], [voice(1490, 27), 0.02, 0.3], [filter(noise(1.25), 'band', (t) => 3400 - 1200 * t, 1.4), 0, 1.3]), 2.2), 0, 0.75], [make(0.7, (t) => sin(2 * PI * (88 - 70 * t) * t) * exp(-t * 6)), 0, 1.1], [filter(noise(0.1), 'high', 1800), 0, 0.8])), { seconds: 1.1, wet: 0.25 }), 0.98);
    const thump = (hz, k) => make(0.22, (t) => sin(2 * PI * (hz - 70 * t) * t) * exp(-t * 22) * k);
    await shot('heartbeat', add([thump(62, 1)], [thump(52, 0.75), 0.2]), 0.9, 80);
    await shot('sob', reverb(add(...[0, 0.55, 0.95, 1.7].map((at, i) => [shape(make(0.34, (t) => { const f = 470 - 190 * t + 14 * sin(2 * PI * 7 * t) - i * 14; return (sin(2 * PI * f * t) + 0.4 * sin(4 * PI * f * t) + 0.25 * rnd()) * 0.5; }), 0.06, 0.18), at])), { seconds: 1.6, wet: 0.55 }), 0.5);
  },
  async () => {
    // What a surprise is made of. Every voice starts at full strength: the ear gets no warning.
    const breath = normal(await read('breath/breath.flac'));
    const metal = normal(await sfx('sfx1', 'metal_08'));
    const crack = burst(filter(noise(0.12), 'high', 1500), 0.01, 40);
    const jitter = (size) => { let v = 0; return () => (v = v * 0.995 + rnd() * size); };
    const [a, b, c] = [jitter(9), jitter(9), jitter(1.6)];
    const woman = add(
      [rough(throat(1.5, (t) => 760 + 620 * min(1, t * 9) - 330 * t + a(), [[1350, 380, 1], [2900, 520, 0.9], [4300, 700, 0.5]]), 71, 0.45)],
      [rough(throat(1.5, (t) => 1010 + 540 * min(1, t * 7) - 420 * t + b(), [[1600, 420, 1], [3300, 600, 0.8]]), 93, 0.45), 0.018, 0.7],
      [filter(noise(1.5), 'band', (t) => 4200 - 1300 * t, 1.2), 0, 0.5],
    );
    await shot('shriek2', reverb(dense(add([burst(soft(normal(woman), 3.4), 0.6, 3.2)], [crack, 0, 0.9])), { seconds: 1, wet: 0.22 }), 0.98);
    const roar = add(
      [rough(throat(1.6, (t) => 74 + 46 * min(1, t * 6) - 34 * t + c(), [[560, 260, 1], [1250, 380, 0.9], [2700, 650, 0.7]], 60), 33, 0.55)],
      [pitch(breath, 0.62).slice(0, floor(1.6 * RATE)), 0, 1.6],
      [filter(noise(1.6), 'band', 1700, 1.1), 0, 0.35],
    );
    await shot('shriek3', reverb(dense(add([burst(soft(normal(roar), 5), 0.75, 3)], [make(0.8, (t) => sin(2 * PI * (76 - 40 * t) * t) * exp(-t * 4)), 0, 0.7], [crack, 0, 1])), { seconds: 1.3, wet: 0.25 }), 0.98);
    // Metal, or somebody small.
    const slide = (from, to, beat) => { let phase = 0; return rough(make(1.15, (t) => { phase += (from + (to - from) * min(1, t * 1.3) ** 0.5 + 60 * sin(2 * PI * 19 * t)) / RATE; return sin(2 * PI * phase) + 0.5 * sin(4 * PI * phase); }), beat, 0.5); };
    const tear = add([slide(2350, 3300, 47)], [slide(2510, 3010, 110), 0, 0.9], [slide(3720, 2650, 64), 0, 0.7], [throat(1.15, (t) => 1480 + 300 * min(1, t * 12) - 500 * t, [[1700, 500, 1], [3600, 700, 0.8]]), 0, 1.2], [filter(noise(1.15), 'high', 3500), 0, 0.5]);
    await shot('shriek4', reverb(dense(add([burst(soft(normal(tear), 3), 0.45, 4)], [crack, 0, 1])), { seconds: 0.9, wet: 0.22 }), 0.98);
    // The blow underneath every voice: felt in the chest, or on a phone heard as a crack.
    const brass = make(1.1, (t) => [92, 97.5, 138, 146, 195, 207, 277, 311].reduce((s, h, i) => s + Math.tanh(3 * sin(2 * PI * h * t * (1 - 0.03 * t) + i)), 0) / 8);
    await shot('stab', reverb(add([burst(brass, 0.16, 5), 0, 0.8], [make(0.9, (t) => sin(2 * PI * (112 * t - 48 * t * t)) * exp(-t * 4.2)), 0, 1.25], [burst(pitch(metal, 0.5), 0.1, 5), 0, 0.6], [crack, 0, 1.1]).map((v) => Math.tanh(v * 1.9)), { seconds: 1.5, wet: 0.3 }), 0.98);
    // A throat that no longer closes: slow clicks, unevenly spaced.
    const clicks = []; let at = 0;
    for (let i = 0; at < 2.1; i++) { const lift = 1 + 0.12 * sin(i * 0.7); clicks.push([make(0.09, (t) => [[430, 1, 60], [1040, 0.7, 75], [2350, 0.35, 110]].reduce((s, [hz, k, d]) => s + k * sin(2 * PI * hz * lift * t) * exp(-t * d), 0)), at, 0.6 + 0.4 * abs(rnd())]); at += 0.034 + 0.03 * abs(rnd()) + (i % 11 === 10 ? 0.11 : 0); }
    await shot('croak', reverb(add([soft(add(...clicks), 1.6)], [pitch(breath, 0.75).slice(0, floor(2.1 * RATE)), 0, 0.18]), { seconds: 0.5, wet: 0.2 }), 0.8);
    // Air drawn in, and stopped.
    await shot('inhale', add([filter(noise(0.95), 'band', (t) => 500 + 3200 * (t / 0.95) ** 2, 1.6).map((v, i, x) => v * (i / x.length) ** 2.4)], [reverse(reverb(crack, { seconds: 0.9, wet: 0.9 })).slice(-floor(0.95 * RATE)), 0, 0.8]), 0.7);
    await shot('ringing', make(3, (t) => (sin(2 * PI * 3720 * t) + 0.4 * sin(2 * PI * 3745 * t)) * min(1, t * 6) * exp(-t * 1.1)), 0.22, 64);
    // Bare feet, running, closer with every step.
    const feet = await Promise.all([1, 3, 5].map(async (n) => normal(filter(pitch(await rpg(`footstep0${n}`), 0.85), 'low', 2600))));
    const run = []; at = 0;
    for (let i = 0; i < 11; i++) { run.push([feet[i % 3], at, 0.16 + 0.84 * (i / 10) ** 1.7], [make(0.12, (t) => sin(2 * PI * (85 - 160 * t) * t) * exp(-t * 30)), at, 0.6 * (i / 10) ** 1.5]); at += 0.135 - i * 0.005; }
    await shot('run', reverb(add(...run), { seconds: 0.6, wet: 0.22 }), 0.95);
  },
  async () => { const click = await sfx('sfx1', 'switch_02'); await shot('ui_move', filter(click, 'high', 1200), 0.25, 64); await shot('ui_confirm', reverb(add([normal(await rpg('metalClick')), 0, 0.6], [partials(330, [[1, 0.4], [2, 0.1]], 0.4, 0.12)]), { seconds: 0.5, wet: 0.3 }), 0.4, 80); await shot('punch', reverb(add([normal(await rpg('metalClick'))], [normal(await sfx('sfx1', 'tools_02')), 0.02, 0.6]), { seconds: 0.5, wet: 0.25 }), 0.75); await shot('horn', reverb(make(2.6, (t) => [311, 370, 466].reduce((s, h) => s + Math.tanh(2 * sin(2 * PI * h * t)), 0) * 0.3 * min(1, t * 8) * min(1, (2.6 - t) * 2)), { seconds: 2.4, wet: 0.5 }), 0.8); },
];
await Promise.all(jobs.map((job) => job()));
console.log(report.sort().join('\n'));
