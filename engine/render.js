// © 2026 Ade Sendy Firmansyah. See LICENSE.
// Canvas 2D renderer. Every frame is a pure function of time t, so preview and export match exactly.
import { PRO } from "./edition.js";

export const W = 1080, H = 1920, FPS = 30;
export const COVER_T = 2 / FPS; // ~0.067s (2 frame di awal khusus cover/thumbnail)
export const END_T = PRO ? 0 : 1; // Lite: 1-second "made with storymotion" card at the end
export const FONT = '"Plus Jakarta Sans", system-ui, sans-serif';
export const DISPLAY_FONT = '"Montserrat", "Plus Jakarta Sans", system-ui, sans-serif';
const VIS = { x: 80, y: 420, w: 920, h: 900, r: 44 };
const TR = 0.36; // transition seconds
const HOOK_T = 2.6;

export const THEMES = {
  komik: {
    label: "Pop Komik (Reels)",
    brutal: true,
    bg: "#FA6252",
    sceneBgs: ["#FA6252", "#4CE38A", "#F7F3E9", "#6392FF", "#4CE38A", "#B388FF"],
    card: "#FFFFFF",
    fg: "#111111",
    accent: "#FF3B30",
    subActive: "#FF3B30",
    palette: ["#FF5A4E", "#3CD070", "#4A80FF", "#FFD84D", "#B388FF", "#111111"],
  },
  ceria: {
    label: "Ceria",
    brutal: true,
    bg: "#FFF3D6",
    card: "#FFFFFF",
    fg: "#1D1A14",
    accent: "#FF5A36",
    subActive: "#FF5A36",
    palette: ["#FF5A36", "#FFB81C", "#2EC4B6", "#3A86FF", "#FF8FAB", "#1D1A14"],
  },
};

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const easeOut = (x) => 1 - (1 - x) ** 3;
const backOut = (x) => 1 + 2.70158 * (x - 1) ** 3 + 1.70158 * (x - 1) ** 2;
const easeInOut = (x) => (x < 0.5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2);
const font = (px, w = 800, family = FONT) => `${w} ${px}px ${family}`;

function rrect(c, x, y, w, h, r) {
  c.beginPath();
  c.roundRect ? c.roundRect(x, y, w, h, r) : c.rect(x, y, w, h);
}

function wrap(c, text, maxW) {
  const lines = [];
  let cur = "";
  for (const w of String(text).split(/\s+/).filter(Boolean)) {
    const t = cur ? cur + " " + w : w;
    if (c.measureText(t).width > maxW && cur) lines.push(cur), (cur = w);
    else cur = t;
  }
  if (cur) lines.push(cur);
  return lines;
}

function fit(c, text, maxW, size, maxLines, min = 32, weight = 800, family = FONT) {
  for (let s = size; s >= min; s -= 4) {
    c.font = font(s, weight, family);
    const lines = wrap(c, text, maxW);
    if (lines.length <= maxLines) return { size: s, lines };
  }
  c.font = font(min, weight, family);
  return { size: min, lines: wrap(c, text, maxW).slice(0, maxLines) };
}

// ---------- cached halftone overlay for pop-art comic backgrounds ----------
let halftoneCache = null;
function getHalftone() {
  if (halftoneCache) return halftoneCache;
  const cv = document.createElement("canvas");
  cv.width = W;
  cv.height = H;
  const c = cv.getContext("2d");
  c.fillStyle = "rgba(0,0,0,0.12)";
  const step = 30;
  for (let y = 0; y < H; y += step) {
    for (let x = 0; x < W; x += step) {
      // Top-right corner & bottom-left corner fade
      const d1 = Math.hypot(W - x, y) / 950;
      const d2 = Math.hypot(x, H - y) / 950;
      const strength = Math.max(clamp(1 - d1), clamp(1 - d2));
      if (strength <= 0.05) continue;
      c.beginPath();
      c.arc(x + ((y / step) % 2 ? step / 2 : 0), y, 1.5 + strength * 7.5, 0, Math.PI * 2);
      c.fill();
    }
  }
  return (halftoneCache = cv);
}

// ---------- SVG → animated layers ----------
async function rasterize(svgText) {
  const url = URL.createObjectURL(new Blob([svgText], { type: "image/svg+xml" }));
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const cv = document.createElement("canvas");
    cv.width = cv.height = 1000;
    cv.getContext("2d").drawImage(img, 0, 0, 1000, 1000);
    return cv;
  } finally {
    URL.revokeObjectURL(url);
  }
}

function bbox(cv) {
  const s = 125, t = document.createElement("canvas");
  t.width = t.height = s;
  const c = t.getContext("2d", { willReadFrequently: true });
  c.drawImage(cv, 0, 0, s, s);
  const d = c.getImageData(0, 0, s, s).data;
  let l = s, r = -1, top = s, b = -1;
  for (let y = 0; y < s; y++) {
    for (let x = 0; x < s; x++) {
      if (d[(y * s + x) * 4 + 3] > 20) {
        if (x < l) l = x;
        if (x > r) r = x;
        if (y < top) top = y;
        if (y > b) b = y;
      }
    }
  }
  const k = 1000 / s;
  return r < 0 ? { l: 400, r: 600, t: 400, b: 600 } : { l: l * k, r: (r + 1) * k, t: top * k, b: (b + 1) * k };
}

export async function loadImage(url) {
  const img = new Image();
  img.src = url;
  await img.decode();
  return img;
}

export async function loadArt(svg) {
  const doc = new DOMParser().parseFromString(svg, "image/svg+xml");
  const root = doc.documentElement;
  if (root.nodeName !== "svg" || doc.querySelector("parsererror")) throw new Error("SVG rusak");
  const vb = root.getAttribute("viewBox") || "0 0 1000 1000";
  const ser = new XMLSerializer();
  const defs = [...root.children].filter((e) => e.nodeName === "defs").map((e) => ser.serializeToString(e)).join("");
  const groups = [];
  let loose = "";
  for (const el of root.children) {
    if (el.nodeName === "defs") continue;
    if (el.nodeName === "g") {
      if (loose) groups.push({ id: "", xml: loose }), (loose = "");
      groups.push({ id: el.getAttribute("id") || "", xml: ser.serializeToString(el) });
    } else loose += ser.serializeToString(el);
  }
  if (loose) groups.push({ id: "", xml: loose });
  while (groups.length > 7) {
    const last = groups.pop();
    groups[groups.length - 1].xml += last.xml;
  }
  const head = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb}" width="1000" height="1000" preserveAspectRatio="xMidYMid slice">${defs}`;
  const layers = [];
  for (const g of groups) {
    const cv = await rasterize(`${head}${g.xml}</svg>`);
    layers.push({ id: g.id.toLowerCase(), cv, box: bbox(cv) });
  }
  if (!layers.length) throw new Error("SVG kosong");
  return layers;
}

// ---------- scene visuals ----------
function drawIllustration(c, layers, t, dur) {
  const kb = 1.02 + 0.06 * easeOut(clamp(t / Math.max(1, dur)));
  const drift = Math.sin(t * 0.5) * 12;
  layers.forEach((L, i) => {
    const at = i === 0 ? -1 : 0.1 + i * 0.2, p = clamp((t - at) / 0.45);
    if (p <= 0) return;
    const e = easeOut(p), depth = layers.length > 1 ? i / (layers.length - 1) : 0;
    const cx = (L.box.l + L.box.r) / 2, cy = (L.box.t + L.box.b) / 2;
    c.save();
    c.globalAlpha = Math.min(1, p * 1.8);
    c.translate(500 + drift * (0.35 + depth), 540);
    c.scale(kb + depth * 0.02, kb + depth * 0.02);
    c.translate(-500, -540);
    if (i > 0) {
      const s = 0.9 + 0.1 * backOut(p);
      c.translate(cx, cy + (1 - e) * 34);
      c.scale(s, s);
      c.translate(-cx, -cy);
    }
    c.drawImage(L.cv, 0, 0);
    c.restore();
  });
}


function drawPoints(c, s, t, dur, th) {
  const items = (s.items ?? []).filter(Boolean).slice(0, 4);
  if (!items.length) return drawQuote(c, { ...s, quote: s.title }, t, dur, th);
  const rowH = 156, gap = 28, total = items.length * rowH + (items.length - 1) * gap;
  const y0 = VIS.y + (VIS.h - total) / 2;
  const step = Math.min(0.8, Math.max(0.3, (dur - 0.8) / items.length));
  items.forEach((it, i) => {
    const p = clamp((t - 0.2 - i * step) / 0.38);
    if (p <= 0) return;
    const e = backOut(p), y = y0 + i * (rowH + gap);
    const x = VIS.x + 50, w = VIS.w - 100;
    c.save();
    c.globalAlpha = Math.min(1, p * 2.2);
    c.translate((1 - e) * -45, 0);
    if (th.brutal) {
      // Hard black drop shadow + outlined white checklist row like menabung.mp4
      c.fillStyle = "#111111";
      rrect(c, x + 8, y + 10, w, rowH, 26);
      c.fill();
      rrect(c, x, y, w, rowH, 26);
      c.fillStyle = "#FFFFFF";
      c.fill();
      c.lineWidth = 6;
      c.strokeStyle = "#111111";
      c.stroke();

      // Black rounded checkbox with crisp white checkmark
      const bx = x + 32, by = y + (rowH - 68) / 2;
      rrect(c, bx, by, 68, 68, 16);
      c.fillStyle = "#111111";
      c.fill();
      c.strokeStyle = "#FFFFFF";
      c.lineWidth = 9;
      c.lineCap = "round";
      c.lineJoin = "round";
      c.beginPath();
      c.moveTo(bx + 18, by + 35);
      c.lineTo(bx + 30, by + 48);
      c.lineTo(bx + 52, by + 22);
      c.stroke();

      const f = fit(c, it, w - 150, 44, 2, 30, 800, FONT);
      c.fillStyle = "#111111";
      c.textAlign = "left";
      c.textBaseline = "middle";
      f.lines.forEach((l, j) => c.fillText(l, bx + 92, y + rowH / 2 + (j - (f.lines.length - 1) / 2) * f.size * 1.18));
    } else {
      rrect(c, x, y, w, rowH, 34);
      c.fillStyle = th.bg;
      c.fill();
      c.fillStyle = th.accent;
      c.beginPath();
      c.arc(x + 76, y + rowH / 2, 44, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = th.bg;
      c.font = font(48, 800, DISPLAY_FONT);
      c.textAlign = "center";
      c.textBaseline = "middle";
      c.fillText(String(i + 1), x + 76, y + rowH / 2 + 2);
      const f = fit(c, it, w - 165, 48, 2, 32, 800, FONT);
      c.fillStyle = th.fg;
      c.textAlign = "left";
      f.lines.forEach((l, j) => c.fillText(l, x + 146, y + rowH / 2 + (j - (f.lines.length - 1) / 2) * f.size * 1.15));
    }
    c.restore();
  });
}

function drawQuote(c, s, t, dur, th) {
  const cx = VIS.x + VIS.w / 2;
  const text = (s.quote || s.title || "").toUpperCase();
  const f = fit(c, text, VIS.w - 150, 68, 5, 38, 900, DISPLAY_FONT);
  const words = f.lines.map((l) => l.split(" "));
  const count = words.flat().length;
  const shown = 1 + count * clamp(t / Math.max(0.7, dur * 0.55));
  const lh = f.size * 1.24;
  const totalH = f.lines.length * lh;
  const y0 = VIS.y + VIS.h * 0.5 - totalH / 2 + 30;

  c.save();
  c.fillStyle = th.brutal ? "rgba(17,17,17,0.18)" : th.accent;
  c.font = font(220, 900, DISPLAY_FONT);
  c.textAlign = "center";
  c.textBaseline = "middle";
  c.globalAlpha = clamp(t / 0.3);
  c.fillText("“", cx, y0 - 110);
  c.restore();

  c.font = font(f.size, 900, DISPLAY_FONT);
  c.textBaseline = "middle";
  let n = 0;
  words.forEach((ws, li) => {
    const lineStr = ws.join(" ");
    const lineW = c.measureText(lineStr).width;
    let x = cx - lineW / 2;
    const ly = y0 + li * lh;
    if (th.brutal && li === words.length - 1 && shown >= n + ws.length) {
      c.fillStyle = "#111111";
      c.fillRect(x, ly + f.size * 0.55, lineW, 8);
    }
    for (const w of ws) {
      c.globalAlpha = clamp(shown - n++, 0.14, 1);
      c.fillStyle = th.fg;
      c.textAlign = "left";
      c.fillText(w, x, ly);
      x += c.measureText(w + " ").width;
    }
  });
  c.globalAlpha = 1;

  if (s.label) {
    c.font = font(38, 700, FONT);
    c.textAlign = "center";
    c.fillStyle = th.brutal ? "#111111" : th.accent;
    c.fillText("— " + s.label, cx, y0 + f.lines.length * lh + 48);
  }
}

// Lite only: a 1-second closing card. Pops in, then holds.
function drawEndCard(c, th, t) {
  c.fillStyle = th.brutal ? "#FFD84D" : th.bg;
  c.fillRect(0, 0, W, H);
  if (th.brutal) c.drawImage(getHalftone(), 0, 0);
  const p = backOut(clamp(t / 0.3));
  c.save();
  c.globalAlpha = clamp(t / 0.15);
  c.translate(W / 2, H / 2);
  c.scale(0.8 + 0.2 * p, 0.8 + 0.2 * p);
  c.textAlign = "center";
  c.textBaseline = "middle";
  c.fillStyle = th.fg;
  c.font = font(44, 700, FONT);
  c.fillText("Dibuat dengan", 0, -110);
  c.font = font(120, 900, DISPLAY_FONT);
  c.fillStyle = th.brutal ? "#111111" : th.accent;
  c.fillText("storymotion", 0, 0);
  c.font = font(36, 700, FONT);
  c.fillStyle = th.fg;
  c.fillText("github.com/sendygit/storymotion", 0, 110);
  c.restore();
}

// ---------- one full scene (background + handle + title + card) ----------
function drawScene(c, proj, i, t, talk) {
  const s = proj.scenes[i], th = THEMES[proj.theme] ?? THEMES.komik, dur = proj.durations[i];
  const sceneBg = th.sceneBgs ? th.sceneBgs[i % th.sceneBgs.length] : th.bg;

  c.fillStyle = sceneBg;
  c.fillRect(0, 0, W, H);
  if (th.brutal) {
    c.drawImage(getHalftone(), 0, 0);
  } else {
    const g = c.createRadialGradient(W / 2, 800, 50, W / 2, 800, 1150);
    g.addColorStop(0, th.glow);
    g.addColorStop(1, sceneBg);
    c.fillStyle = g;
    c.fillRect(0, 0, W, H);
  }

  // Top-left pill watermark for @handle (like @melekuang in menabung.mp4)
  if (proj.handle) {
    c.save();
    c.font = font(34, 800, FONT);
    const hw = c.measureText(proj.handle).width + 44;
    if (th.brutal) {
      c.fillStyle = "#111111";
      rrect(c, 58 + 4, 62 + 4, hw, 58, 29);
      c.fill();
      rrect(c, 58, 62, hw, 58, 29);
      c.fillStyle = "#FFFFFF";
      c.fill();
      c.lineWidth = 4;
      c.strokeStyle = "#111111";
      c.stroke();
      c.fillStyle = "#111111";
    } else {
      rrect(c, 58, 62, hw, 58, 29);
      c.fillStyle = "rgba(255,255,255,0.12)";
      c.fill();
      c.fillStyle = th.fg;
    }
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.fillText(proj.handle, 58 + hw / 2, 92);
    c.restore();
  }

  // Title above the card
  const titleText = th.brutal ? (s.title || "").toUpperCase() : (s.title || "");
  const a = easeOut(clamp(t / 0.4));
  c.save();
  c.globalAlpha = a;
  c.translate(0, (1 - a) * 26);
  c.textAlign = "center";
  c.textBaseline = "middle";
  const tf = fit(c, titleText, 920, 68, 2, 44, 900, DISPLAY_FONT);
  const tLh = tf.size * 1.14, tY = 300 - ((tf.lines.length - 1) * tLh) / 2;
  if (!th.brutal) {
    c.fillStyle = th.accent;
    rrect(c, W / 2 - 60, tY - tf.size * 0.5 - 44, 120, 10, 5);
    c.fill();
  }
  c.fillStyle = th.fg;
  tf.lines.forEach((l, k) => c.fillText(l, W / 2, tY + k * tLh));
  c.restore();

  // Visual card (or open layout for checklist/quote in brutal theme if desired — card keeps illustrations super crisp!)
  const enter = easeOut(clamp(t / 0.45));
  const fullBleed = th.brutal && (s.kind === "poin" || s.kind === "kutipan");
  c.save();
  c.globalAlpha = enter;
  c.translate(0, (1 - enter) * 44);
  if (!fullBleed) {
    if (th.brutal) {
      c.fillStyle = "#111111";
      rrect(c, VIS.x + 12, VIS.y + 16, VIS.w, VIS.h, VIS.r);
      c.fill();
    } else {
      c.shadowColor = "rgba(0,0,0,0.28)";
      c.shadowBlur = 40;
      c.shadowOffsetY = 16;
    }
    rrect(c, VIS.x, VIS.y, VIS.w, VIS.h, VIS.r);
    c.fillStyle = th.card;
    c.fill();
    c.shadowColor = "transparent";
    if (th.brutal) {
      c.lineWidth = 6;
      c.strokeStyle = "#111111";
      c.stroke();
    }
    c.clip();
  }

  const art = proj.art[i];
  const inCard = () => (c.translate(VIS.x, VIS.y), c.scale(VIS.w / 1000, VIS.h / 1000));
  if (s.kind === "ilustrasi" && art?.length) inCard(), drawIllustration(c, art, t, dur);
  else if (s.kind === "poin") drawPoints(c, s, t, dur, th);
  else if (s.kind === "kutipan") drawQuote(c, s, t, dur, th);
  else drawQuote(c, { ...s, quote: s.say }, t, dur, th);
  c.restore();

  // Floating Hook popup card on scene 0 for the first 2.6 seconds (like "Gaji cuma numpang lewat?" in menabung.mp4)
  if (i === 0 && proj.hook && t < HOOK_T) {
    const inP = backOut(clamp(t / 0.35));
    const outP = t > HOOK_T - 0.25 ? clamp((HOOK_T - t) / 0.25) : 1;
    const hf = fit(c, proj.hook, 780, 66, 2, 42, 800, FONT);
    const lh = hf.size * 1.24, bw = 860, bh = hf.lines.length * lh + 70;
    c.save();
    c.globalAlpha = outP;
    c.translate(W / 2, 275);
    c.scale(0.85 + 0.15 * inP, 0.85 + 0.15 * inP);
    if (th.brutal) {
      c.fillStyle = "#111111";
      rrect(c, -bw / 2 + 10, -bh / 2 + 12, bw, bh, 34);
      c.fill();
      rrect(c, -bw / 2, -bh / 2, bw, bh, 34);
      c.fillStyle = "#FFFFFF";
      c.fill();
      c.lineWidth = 6;
      c.strokeStyle = "#111111";
      c.stroke();
      c.fillStyle = "#111111";
    } else {
      rrect(c, -bw / 2, -bh / 2, bw, bh, 34);
      c.fillStyle = th.accent;
      c.fill();
      c.fillStyle = th.bg;
    }
    c.font = font(hf.size, 800, FONT);
    c.textAlign = "center";
    c.textBaseline = "middle";
    hf.lines.forEach((l, k) => c.fillText(l, 0, (k - (hf.lines.length - 1) / 2) * lh + 2));
    c.restore();
  }
}

// ---------- subtitles ----------
function chunks(words) {
  const out = [];
  let cur = [];
  for (const w of words) {
    if (cur.length && (cur.length >= 3 || cur[0].scene !== w.scene)) out.push(cur), (cur = []);
    cur.push(w);
    if (/[.!?,;:]$/.test(w.text) && cur.length >= 2) out.push(cur), (cur = []);
  }
  if (cur.length) out.push(cur);
  return out;
}

function drawSubs(c, groups, t, th) {
  const g = groups.find((g, i) => t >= g[0].start - 0.04 && t < (groups[i + 1]?.[0].start ?? g[g.length - 1].end + 0.6));
  if (!g) return;
  const words = g.map((w) => ({ ...w, label: th.brutal ? w.text.toUpperCase() : w.text }));
  c.font = font(74, 900, DISPLAY_FONT);
  c.textBaseline = "middle";
  const sp = c.measureText(" ").width * 1.45;
  const widths = words.map((w) => c.measureText(w.label).width);
  const total = widths.reduce((a, b) => a + b, 0) + sp * (words.length - 1);
  const scale = Math.min(1, 930 / total), y = 1495;

  c.save();
  c.translate(W / 2, y);
  c.scale(scale, scale);
  if (!th.brutal) {
    rrect(c, -total / 2 - 36, -64, total + 72, 128, 30);
    c.fillStyle = "rgba(0,0,0,0.62)";
    c.fill();
  }
  let x = -total / 2;
  words.forEach((w, i) => {
    const on = t >= w.start && t < w.end + 0.04;
    const pop = on ? 1 + 0.1 * (1 - clamp((t - w.start) / 0.14)) : 1;
    c.save();
    c.translate(x + widths[i] / 2, 0);
    c.scale(pop, pop);
    c.textAlign = "center";
    c.lineJoin = "round";
    if (th.brutal) {
      // Hard black offset drop + thick black comic outline
      c.fillStyle = "#111111";
      c.lineWidth = 18;
      c.strokeStyle = "#111111";
      c.strokeText(w.label, 0, 8);
      c.strokeText(w.label, 0, 0);
    } else {
      c.lineWidth = 10;
      c.strokeStyle = "#000000";
      c.strokeText(w.label, 0, 0);
    }
    c.fillStyle = on ? (th.subActive ?? th.accent) : "#FFFFFF";
    c.fillText(w.label, 0, 0);
    c.restore();
    x += widths[i] + sp;
  });
  c.restore();
}

function drawHazardBar(c, t, dur, sceneBg, th) {
  if (th.brutal) {
    const y = 1665, h = 34, w = 28, period = w * 2;
    const offset = (t * 90) % period;
    c.save();
    c.fillStyle = "#111111";
    c.fillRect(0, y, W, h);
    c.beginPath();
    c.rect(0, y, W, h);
    c.clip();
    c.fillStyle = sceneBg === "#F7F3E9" ? "#FA6252" : sceneBg;
    for (let x = -period - h; x < W + period; x += period) {
      c.beginPath();
      c.moveTo(x + offset, y + h);
      c.lineTo(x + offset + h, y);
      c.lineTo(x + offset + h + w, y);
      c.lineTo(x + offset + w, y + h);
      c.closePath();
      c.fill();
    }
    // Thin progress line on top of hazard bar
    c.fillStyle = "#111111";
    c.fillRect(0, y - 4, W, 4);
    c.fillRect(0, y + h, W, 4);
    c.restore();
  } else {
    c.fillStyle = th.accent;
    c.fillRect(0, 0, W * clamp(t / dur), 10);
  }
}

// ---------- dedicated cover / thumbnail frame (first 2 frames) ----------
function drawCover(c, proj) {
  const th = THEMES[proj.theme] ?? THEMES.komik;
  const coverBg = th.brutal ? "#FFD84D" : th.bg;

  c.fillStyle = coverBg;
  c.fillRect(0, 0, W, H);

  // Radial comic starburst rays from center
  c.save();
  c.translate(W / 2, 1020);
  c.fillStyle = th.brutal ? "rgba(255,255,255,0.28)" : th.accent + "18";
  const rays = 16;
  for (let k = 0; k < rays; k++) {
    const a0 = (k * Math.PI * 2) / rays;
    const a1 = a0 + Math.PI / rays;
    c.beginPath();
    c.moveTo(0, 0);
    c.lineTo(Math.cos(a0) * 1400, Math.sin(a0) * 1400);
    c.lineTo(Math.cos(a1) * 1400, Math.sin(a1) * 1400);
    c.closePath();
    c.fill();
  }
  c.restore();

  if (th.brutal) c.drawImage(getHalftone(), 0, 0);

  if (proj.handle) {
    c.save();
    c.font = font(34, 800, FONT);
    const hw = c.measureText(proj.handle).width + 44;
    if (th.brutal) {
      c.fillStyle = "#111111";
      rrect(c, 62, 66, hw, 58, 29);
      c.fill();
      rrect(c, 58, 62, hw, 58, 29);
      c.fillStyle = "#FFFFFF";
      c.fill();
      c.lineWidth = 4;
      c.strokeStyle = "#111111";
      c.stroke();
      c.fillStyle = "#111111";
    } else {
      rrect(c, 58, 62, hw, 58, 29);
      c.fillStyle = "rgba(255,255,255,0.14)";
      c.fill();
      c.fillStyle = th.fg;
    }
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.fillText(proj.handle, 58 + hw / 2, 92);
    c.restore();
  }

  // Curiosity sticker badge
  c.save();
  c.translate(W / 2, 345);
  c.rotate(-0.035);
  const badgeTxt = "WAJIB TAHU!";
  c.font = font(34, 900, DISPLAY_FONT);
  const bw = c.measureText(badgeTxt).width + 58;
  if (th.brutal) {
    c.fillStyle = "#111111";
    rrect(c, -bw / 2 + 6, -26 + 7, bw, 56, 16);
    c.fill();
  }
  rrect(c, -bw / 2, -26, bw, 56, 16);
  c.fillStyle = th.brutal ? "#FF3B30" : th.accent;
  c.fill();
  if (th.brutal) {
    c.lineWidth = 5;
    c.strokeStyle = "#111111";
    c.stroke();
  }
  c.fillStyle = th.brutal ? "#FFFFFF" : th.bg;
  c.textAlign = "center";
  c.textBaseline = "middle";
  c.fillText(badgeTxt, 0, 3);
  c.restore();

  // Giant curiosity headline inside a bold banner
  const headline = (proj.cover || proj.hook || proj.idea || proj.scenes[0]?.title || "").toUpperCase();
  const hf = fit(c, headline, 840, 84, 3, 52, 900, DISPLAY_FONT);
  const lh = hf.size * 1.15, boxH = hf.lines.length * lh + 64, boxY = 420;
  c.save();
  if (th.brutal) {
    c.fillStyle = "#111111";
    rrect(c, 70 + 12, boxY + 14, W - 140, boxH, 34);
    c.fill();
    rrect(c, 70, boxY, W - 140, boxH, 34);
    c.fillStyle = "#FFFFFF";
    c.fill();
    c.lineWidth = 6;
    c.strokeStyle = "#111111";
    c.stroke();
  } else {
    rrect(c, 70, boxY, W - 140, boxH, 34);
    c.fillStyle = th.card;
    c.fill();
  }
  c.font = font(hf.size, 900, DISPLAY_FONT);
  c.textAlign = "center";
  c.textBaseline = "middle";
  hf.lines.forEach((l, k) => {
    const ly = boxY + 32 + lh / 2 + k * lh;
    c.fillStyle = k === hf.lines.length - 1 && hf.lines.length > 1
      ? (th.brutal ? "#FF3B30" : th.accent)
      : th.fg;
    c.fillText(l, W / 2, ly);
  });
  c.restore();

  // Hero visual card tilted slightly for dynamic thumbnail energy
  const artIdx = proj.art.findIndex((a) => a?.length);
  const cardTop = Math.max(boxY + boxH + 46, 750);
  const cardS = 740, cardX = (W - cardS) / 2;
  c.save();
  c.translate(W / 2, cardTop + cardS / 2);
  c.rotate(-0.025);
  c.translate(-W / 2, -(cardTop + cardS / 2));
  if (th.brutal) {
    c.fillStyle = "#111111";
    rrect(c, cardX + 14, cardTop + 18, cardS, cardS, 44);
    c.fill();
  }
  rrect(c, cardX, cardTop, cardS, cardS, 44);
  c.fillStyle = th.card;
  c.fill();
  if (th.brutal) {
    c.lineWidth = 6;
    c.strokeStyle = "#111111";
    c.stroke();
  }
  c.clip();
  if (artIdx >= 0) {
    c.translate(cardX, cardTop);
    c.scale(cardS / 1000, cardS / 1000);
    for (const L of proj.art[artIdx]) c.drawImage(L.cv, 0, 0);
  } else {
    c.fillStyle = th.brutal ? "#FF3B30" : th.accent;
    c.font = font(340, 900, DISPLAY_FONT);
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.fillText("?", W / 2, cardTop + cardS / 2 + 16);
  }
  c.restore();

  drawHazardBar(c, 0, proj.duration, coverBg, th);
}

// ---------- compositor ----------
export function makeRenderer(proj) {
  const mk = () => Object.assign(document.createElement("canvas"), { width: W, height: H }).getContext("2d");
  const A = mk(), B = mk(), out = mk();
  const groups = chunks(proj.words);
  const th = THEMES[proj.theme] ?? THEMES.komik;
  const types = ["slide", "up", "zoom", "fade"];
  const offset = proj.coverFrame ? COVER_T : 0;

  function frame(c, rawT) {
    if (offset > 0 && rawT < offset) {
      c.setTransform(1, 0, 0, 1, 0, 0);
      drawCover(c, proj);
      return;
    }
    if (END_T && rawT >= proj.duration - END_T) {
      c.setTransform(1, 0, 0, 1, 0, 0);
      drawEndCard(c, th, rawT - (proj.duration - END_T));
      return;
    }
    const t = Math.max(0, rawT - offset);
    const st = proj.starts;
    let i = 0;
    while (i + 1 < st.length && st[i + 1] <= t) i++;
    const local = t - st[i], talk = proj.env[Math.min(proj.env.length - 1, Math.floor(t * FPS))] ?? 0;
    const sceneBg = th.sceneBgs ? th.sceneBgs[i % th.sceneBgs.length] : th.bg;

    drawScene(A, proj, i, local, talk);
    c.setTransform(1, 0, 0, 1, 0, 0);
    if (i > 0 && local < TR) {
      drawScene(B, proj, i - 1, t - st[i - 1], talk);
      const v = easeInOut(local / TR), type = types[(i - 1) % types.length];
      if (type === "slide") c.drawImage(B.canvas, -v * W, 0), c.drawImage(A.canvas, (1 - v) * W, 0);
      else if (type === "up") c.drawImage(B.canvas, 0, -v * H), c.drawImage(A.canvas, 0, (1 - v) * H);
      else if (type === "zoom") {
        c.drawImage(B.canvas, 0, 0);
        const s = 0.65 + 0.35 * v;
        c.globalAlpha = v;
        c.drawImage(A.canvas, (W - W * s) / 2, (H - H * s) / 2, W * s, H * s);
        c.globalAlpha = 1;
      } else {
        c.drawImage(B.canvas, 0, 0);
        c.globalAlpha = v;
        c.drawImage(A.canvas, 0, 0);
        c.globalAlpha = 1;
      }
    } else c.drawImage(A.canvas, 0, 0);

    drawSubs(c, groups, t, th);
    drawHazardBar(c, t, proj.duration - offset - END_T, sceneBg, th);
  }

  return {
    frame,
    still(t, w = 180) {
      frame(out, t);
      const cv = Object.assign(document.createElement("canvas"), { width: w, height: Math.round((w * H) / W) });
      cv.getContext("2d").drawImage(out.canvas, 0, 0, cv.width, cv.height);
      return cv.toDataURL("image/jpeg", 0.8);
    },
  };
}
