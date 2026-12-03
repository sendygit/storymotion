// Project → everything needed to preview or export it. Shared by the CLI page (main.js) and the browser app (web/).
// © 2026 Ade Sendy Firmansyah. See LICENSE.
import { W, H, FONT, DISPLAY_FONT, COVER_T, END_T, makeRenderer, loadArt, loadImage } from "./render.js";
import { timing, joinScenes, envelope, mix, trimBuffer, silence } from "./audio.js";
import { isInlineSvg } from "./validate.js";

async function decode(src) {
  const bytes = src instanceof ArrayBuffer ? src : await (await fetch(src)).arrayBuffer();
  return trimBuffer(await new OfflineAudioContext(1, 1, 48000).decodeAudioData(bytes));
}

// Per-scene clips → exact cuts. One recording → cuts found from its pauses. Nothing → silent, timed by text length.
async function narration(proj, lines) {
  if (proj.voiceUrls) return joinScenes(await Promise.all(proj.voiceUrls.map(decode)), lines);
  const voice = proj.voiceUrl ? await decode(proj.voiceUrl) : silence(lines);
  return { voice, tm: timing(voice, lines) };
}

// Scene art: inline <svg> markup, or a URL (proj.assets[i]) the host resolved from a file path.
async function art(s, url) {
  const src = isInlineSvg(s.art) ? s.art : url;
  if (!src) return null;
  return loadArt(isInlineSvg(src) ? src : await (await fetch(src)).text());
}

// proj: { script:{cover,hook,scenes[]}, settings, voiceUrl? | voiceUrls[]?, assets?:{[sceneIndex]: url} }
export async function prepare(proj) {
  const { script, settings: st } = proj;
  await Promise.all([document.fonts.load(`800 80px ${FONT}`), document.fonts.load(`700 40px ${FONT}`), document.fonts.load(`900 80px ${DISPLAY_FONT}`)]);
  const scenes = script.scenes;
  const lines = scenes.map((s) => s.say.trim());
  const { voice, tm } = await narration(proj, lines);
  const arts = await Promise.all(scenes.map((s, i) => art(s, proj.assets?.[i])));

  const offset = st.coverFrame ? COVER_T : 0;
  const body = tm.voiceEnd + 0.9, duration = offset + body + END_T;
  const durations = tm.starts.map((s, i) => (tm.starts[i + 1] ?? body) - s);
  const handle = (st.handle ?? "").trim().replace(/^@*/, "");
  const p = {
    scenes, idea: proj.idea ?? "", cover: script.cover, hook: script.hook, coverFrame: st.coverFrame,
    theme: st.theme, handle: handle ? "@" + handle : "", starts: tm.starts, words: tm.words, duration, durations,
    env: envelope(voice), art: arts,
  };
  const renderer = makeRenderer(p);
  const audio = await mix({ voice, duration, musicId: st.music, musicVolume: st.musicVolume, starts: tm.starts, durations, scenes, sfx: st.sfx, offset });
  const summary = scenes.map((s, i) => ({ n: i + 1, kind: s.kind, start: +(offset + tm.starts[i]).toFixed(2), dur: +durations[i].toFixed(2) }));
  return { p, renderer, audio, offset, starts: tm.starts, durations, duration, summary };
}

const toJpeg = (cv, q = 0.85) => new Promise((res) => cv.toBlob(res, "image/jpeg", q));

// Cover (first frame) and a contact sheet: one still per scene at 72% of its length, for visual review.
export async function stills({ renderer, offset, starts, durations }) {
  const full = Object.assign(document.createElement("canvas"), { width: W, height: H });
  const fc = full.getContext("2d");
  renderer.frame(fc, 0);
  const cover = await toJpeg(full);
  const n = starts.length, cols = Math.min(5, n), rows = Math.ceil(n / cols), tw = 324, th = Math.round((tw * H) / W);
  const sheet = Object.assign(document.createElement("canvas"), { width: cols * tw, height: rows * th });
  const sc = sheet.getContext("2d");
  sc.fillStyle = "#000";
  sc.fillRect(0, 0, sheet.width, sheet.height);
  for (let i = 0; i < n; i++) {
    renderer.frame(fc, offset + starts[i] + durations[i] * 0.72);
    fc.setTransform(1, 0, 0, 1, 0, 0);
    const x = (i % cols) * tw, y = Math.floor(i / cols) * th;
    sc.drawImage(full, x, y, tw, th);
    sc.fillStyle = "rgba(0,0,0,0.7)";
    sc.fillRect(x, y, 44, 34);
    sc.fillStyle = "#fff";
    sc.font = "700 22px sans-serif";
    sc.fillText(String(i + 1), x + 12, y + 25);
  }
  return { cover, sheet: await toJpeg(sheet) };
}
