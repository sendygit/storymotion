// © 2026 Ade Sendy Firmansyah. See LICENSE.
// Voice decoding, scene/word timing, procedural music, and the final mix.
export const SR = 48000;
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));

// Decoded narration (any channel count) → mono buffer with leading/trailing silence trimmed.
export function trimBuffer(src) {
  const rate = src.sampleRate, n = src.length, f = new Float32Array(n);
  for (let ch = 0; ch < src.numberOfChannels; ch++) {
    const d = src.getChannelData(ch);
    for (let i = 0; i < n; i++) f[i] += d[i] / src.numberOfChannels;
  }
  const thr = 0.01;
  let a = 0, b = n - 1;
  while (a < n && Math.abs(f[a]) < thr) a++;
  while (b > a && Math.abs(f[b]) < thr) b--;
  a = Math.max(0, a - rate * 0.05) | 0;
  b = Math.min(n, b + rate * 0.15) | 0;
  const buf = new AudioBuffer({ length: Math.max(1, b - a), numberOfChannels: 1, sampleRate: rate });
  buf.copyToChannel(f.subarray(a, b), 0);
  return buf;
}

// No narration: a silent track as long as a narrator would need (~2.3 words/s plus scene pauses).
// timing() then falls back to splitting scenes by text length, so subtitles still run karaoke-style.
export function silence(lines) {
  const words = lines.join(" ").split(/\s+/).filter(Boolean).length;
  const secs = words / 2.3 + 0.35 * lines.length;
  return new AudioBuffer({ length: Math.ceil(secs * SR), numberOfChannels: 1, sampleRate: SR });
}

function rmsFrames(buf, hop) {
  const d = buf.getChannelData(0), size = Math.round(buf.sampleRate * hop);
  const out = new Float32Array(Math.ceil(d.length / size));
  for (let i = 0; i < out.length; i++) {
    let s = 0, e = Math.min(d.length, (i + 1) * size);
    for (let j = i * size; j < e; j++) s += d[j] * d[j];
    out[i] = Math.sqrt(s / Math.max(1, e - i * size));
  }
  return out;
}
const pct = (arr, p) => [...arr].sort((a, b) => a - b)[Math.floor((arr.length - 1) * p)] ?? 0;

// Scene boundaries = the pauses in the narration closest to where each line "should" end.
export function timing(buf, lines) {
  const hop = 0.01, rms = rmsFrames(buf, hop), total = buf.duration;
  const thr = Math.max(0.006, 0.12 * pct(rms, 0.9));
  const gaps = [];
  for (let i = 0; i < rms.length; ) {
    if (rms[i] >= thr) { i++; continue; }
    let j = i;
    while (j < rms.length && rms[j] < thr) j++;
    const start = i * hop, end = j * hop;
    if (end - start >= 0.12 && start > 0.2 && end < total - 0.2) gaps.push({ start, end, mid: (start + end) / 2, len: end - start });
    i = j;
  }
  const weight = (s) => s.replace(/[^\p{L}\p{N}]/gu, "").length + 6 * (s.match(/[.,!?;:]/g)?.length ?? 0) + 4;
  const w = lines.map(weight), sum = w.reduce((a, b) => a + b, 0);
  const n = lines.length, avg = total / n;
  const bounds = [];
  let acc = 0, prev = 0;
  for (let k = 1; k < n; k++) {
    acc += w[k - 1];
    const expect = (total * acc) / sum, win = Math.max(1.2, 0.4 * avg);
    let best = null, bestCost = Infinity;
    for (const g of gaps) {
      if (g.mid <= prev + 0.3 || Math.abs(g.mid - expect) > win) continue;
      const cost = Math.abs(g.mid - expect) - 1.5 * g.len;
      if (cost < bestCost) (bestCost = cost), (best = g);
    }
    const b = best ?? { start: Math.max(prev + 0.3, expect), end: Math.max(prev + 0.3, expect), mid: Math.max(prev + 0.3, expect) };
    bounds.push(b);
    prev = b.mid;
  }
  const starts = [0, ...bounds.map((b) => b.mid)];
  const words = lines.flatMap((line, k) => spread(line, k, k === 0 ? 0 : bounds[k - 1].end, k === n - 1 ? total : bounds[k].start));
  return { starts, words, voiceEnd: total };
}

// Karaoke timing inside one spoken line: words share [a, z] by length.
function spread(line, scene, a, z) {
  const ws = line.split(/\s+/).filter(Boolean), tot = ws.reduce((s, x) => s + x.length + 1, 0);
  let t = a;
  return ws.map((x) => {
    const d = ((z - a) * (x.length + 1)) / tot;
    return { text: x, start: t, end: (t += d), scene };
  });
}

// One trimmed buffer per scene → one narration track with a fixed pause between scenes.
// Scene cuts sit in the middle of each pause, so timing is exact instead of guessed.
export function joinScenes(bufs, lines, gap = 0.35) {
  const rate = bufs[0].sampleRate, g = Math.round(gap * rate);
  let n = 0;
  const at = bufs.map((b) => { const a = n; n += b.length + g; return a; });
  const voice = new AudioBuffer({ length: n - g, numberOfChannels: 1, sampleRate: rate });
  bufs.forEach((b, k) => voice.copyToChannel(b.getChannelData(0), 0, at[k]));
  const words = lines.flatMap((line, k) => spread(line, k, at[k] / rate, (at[k] + bufs[k].length) / rate));
  return { voice, tm: { starts: at.map((a, k) => (k ? (a - g / 2) / rate : 0)), words, voiceEnd: voice.duration } };
}

export function envelope(buf, fps = 30) {
  const r = rmsFrames(buf, 1 / fps), ref = pct(r, 0.95) || 1;
  return r.map((v) => clamp(v / ref));
}

// ---------- procedural music (royalty-free, generated on the fly) ----------
const hz = (m) => 440 * 2 ** ((m - 69) / 12);
export const MUSIC = {
  none: { label: "Tanpa musik" },
  ceria: { label: "Ceria (pop pluck)", bpm: 112, chords: [[60, 64, 67], [67, 71, 74], [57, 60, 64], [65, 69, 72]], arp: true, kick: 1, hat: true },
};

function noise(ctx, secs) {
  const b = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * secs), ctx.sampleRate), d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return b;
}

function env(ctx, dest, t, attack, hold, release, peak) {
  const g = ctx.createGain();
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(peak, t + attack);
  g.gain.setValueAtTime(peak, t + attack + hold);
  g.gain.exponentialRampToValueAtTime(0.0001, t + attack + hold + release);
  g.connect(dest);
  return g;
}

function tone(ctx, dest, type, f, t, a, h, r, peak) {
  const o = ctx.createOscillator();
  o.type = type;
  o.frequency.value = f;
  o.connect(env(ctx, dest, t, a, h, r, peak));
  o.start(t);
  o.stop(t + a + h + r + 0.05);
}

function music(ctx, dest, id, duration) {
  const m = MUSIC[id];
  if (!m?.bpm) return;
  const beat = 60 / m.bpm, bar = beat * 4, nz = noise(ctx, 1);
  const lp = ctx.createBiquadFilter();
  lp.type = "lowpass";
  lp.frequency.value = 2400;
  lp.connect(dest);
  for (let b = 0, t0 = 0; t0 < duration; b++, t0 = b * bar) {
    const ch = m.chords[b % m.chords.length];
    if (m.pad) for (const n of ch) for (const det of [-6, 6]) {
      const o = ctx.createOscillator();
      o.type = "sawtooth";
      o.frequency.value = hz(n);
      o.detune.value = det;
      o.connect(env(ctx, lp, t0, 0.4, bar - 0.6, 0.6, 0.012));
      o.start(t0);
      o.stop(t0 + bar + 0.3);
    }
    tone(ctx, dest, "sine", hz(ch[0] - 24), t0, 0.01, beat * 1.5, 0.3, 0.22);
    tone(ctx, dest, "sine", hz(ch[0] - 24), t0 + beat * 2, 0.01, beat * 1.5, 0.3, 0.2);
    if (m.arp) for (let i = 0; i < 8; i++) tone(ctx, lp, "triangle", hz(ch[i % ch.length] + 12 + (i >= 4 ? 12 : 0) * (i % 2)), t0 + i * beat / 2, 0.005, 0.02, 0.22, 0.07);
    if (m.boom) {
      const o = ctx.createOscillator();
      o.frequency.setValueAtTime(70, t0);
      o.frequency.exponentialRampToValueAtTime(30, t0 + 1.5);
      o.connect(env(ctx, dest, t0, 0.01, 0.1, 1.6, 0.35));
      o.start(t0);
      o.stop(t0 + 1.8);
    }
    for (let q = 0; q < 4; q++) {
      const t = t0 + q * beat;
      if (m.kick && q % m.kick === 0) {
        const o = ctx.createOscillator();
        o.frequency.setValueAtTime(140, t);
        o.frequency.exponentialRampToValueAtTime(42, t + 0.14);
        o.connect(env(ctx, dest, t, 0.002, 0.03, 0.22, 0.5));
        o.start(t);
        o.stop(t + 0.3);
      }
      const hit = (at, ftype, freq, peak, len) => {
        const s = ctx.createBufferSource(), f = ctx.createBiquadFilter();
        s.buffer = nz;
        f.type = ftype;
        f.frequency.value = freq;
        s.connect(f).connect(env(ctx, dest, at, 0.001, 0.01, len, peak));
        s.start(at, Math.random() * 0.5);
        s.stop(at + len + 0.05);
      };
      if (m.snare && q % 2 === 1) hit(t, "bandpass", 1800, 0.18, 0.16);
      if (m.hat) hit(t + beat / 2, "highpass", 7500, 0.05, 0.04);
    }
  }
}

function whoosh(ctx, dest, t) {
  const s = ctx.createBufferSource(), f = ctx.createBiquadFilter();
  s.buffer = noise(ctx, 0.6);
  f.type = "bandpass";
  f.Q.value = 1.2;
  f.frequency.setValueAtTime(300, t);
  f.frequency.exponentialRampToValueAtTime(3500, t + 0.35);
  s.connect(f).connect(env(ctx, dest, t, 0.18, 0.02, 0.3, 0.32));
  s.start(t);
  s.stop(t + 0.6);
}

function pop(ctx, dest, t) {
  const o = ctx.createOscillator();
  o.type = "sine";
  o.frequency.setValueAtTime(360, t);
  o.frequency.exponentialRampToValueAtTime(680, t + 0.07);
  o.connect(env(ctx, dest, t, 0.004, 0.01, 0.07, 0.16));
  o.start(t);
  o.stop(t + 0.1);
}

export async function mix({ voice, duration, musicId, musicVolume = 0.5, starts, durations, scenes, sfx = true, offset = 0 }) {
  const ctx = new OfflineAudioContext(2, Math.ceil(duration * SR), SR);
  const limiter = ctx.createDynamicsCompressor();
  limiter.threshold.value = -3;
  limiter.knee.value = 0;
  limiter.ratio.value = 20;
  limiter.attack.value = 0.002;
  limiter.release.value = 0.1;
  limiter.connect(ctx.destination);

  const v = ctx.createBufferSource();
  v.buffer = voice;
  v.connect(limiter);
  v.start(offset);

  const bus = ctx.createGain();
  bus.gain.setValueAtTime(0, 0);
  bus.gain.linearRampToValueAtTime(musicVolume * 0.7, offset + 0.6);
  bus.gain.setValueAtTime(musicVolume * 0.7, Math.max(offset + 0.7, duration - 1.5));
  bus.gain.linearRampToValueAtTime(0, duration);
  bus.connect(limiter);
  music(ctx, bus, musicId, duration);

  if (sfx) {
    for (const s of starts.slice(1)) whoosh(ctx, limiter, Math.max(0, offset + s - 0.18));
    if (scenes && durations) {
      scenes.forEach((sc, k) => {
        if (sc.kind === "poin" && sc.items?.length) {
          const items = sc.items.filter(Boolean).slice(0, 4);
          const dur = durations[k] ?? 2;
          const step = Math.min(0.8, Math.max(0.3, (dur - 0.8) / items.length));
          items.forEach((_, j) => pop(ctx, limiter, offset + starts[k] + 0.2 + j * step));
        } else if (sc.kind === "angka" || sc.kind === "produk") {
          pop(ctx, limiter, offset + starts[k] + 0.05);
        }
      });
    }
  }
  return ctx.startRendering();
}
