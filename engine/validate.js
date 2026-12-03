// © 2026 Ade Sendy Firmansyah. See LICENSE.
// Project checks shared by the CLI (scripts/lib.mjs) and the browser page (web/). No Node or DOM APIs here:
// anything that touches files comes in through `io`.
import { THEMES } from "./render.js";
import { MUSIC } from "./audio.js";
import { PRO } from "./edition.js";

export const KINDS = [
  "ilustrasi", "poin", "kutipan",
];
export const ART_KINDS = [
  "ilustrasi",
];
export const TTS = [
  "file", "none",
];
export const MAX_SCENES = PRO ? 12 : 5;
export const DEFAULTS = { theme: "komik", tts: PRO ? "auto" : "none", voice: "", voiceStyle: "", music: "ceria", musicVolume: 0.35, sfx: true, coverFrame: true, handle: "" };
const more = PRO ? "" : "; pilihan lain ada di storymotion Pro";

// `art` may be a file path (CLI) or the SVG markup itself (browser, or a single-file project).
export const isInlineSvg = (a) => typeof a === "string" && /^\s*(<\?xml[^>]*>\s*)?<svg[\s>]/.test(a);

// Top-level children of <svg>: [{tag, id}]. Small tag scanner, enough for well-formed SVG from an AI or a script.
function topLevel(svg) {
  const out = [];
  let depth = 0;
  for (const m of svg.replace(/<!--[\s\S]*?-->/g, "").matchAll(/<(\/?)([a-zA-Z][\w:-]*)([^>]*?)(\/?)>/g)) {
    const [, close, tag, attrs, self] = m;
    if (close) { depth--; continue; }
    if (depth === 1) out.push({ tag, id: /\sid\s*=\s*["']([^"']*)["']/.exec(attrs)?.[1] ?? "" });
    if (!self) depth++;
  }
  return out;
}

export function checkSvg(svg, kind) {
  const errors = [], warns = [];
  if (!isInlineSvg(svg)) errors.push("bukan file <svg>");
  if (!/viewBox=/.test(svg)) errors.push('tidak ada viewBox (pakai viewBox="0 0 1000 1000")');
  if (/<(script|foreignObject|image)\b/i.test(svg)) errors.push("berisi <script>/<foreignObject>/<image> (dilarang)");
  if (/\son\w+\s*=/i.test(svg)) errors.push("berisi atribut event on*= (dilarang)");
  if (/(?:xlink:)?href\s*=\s*["'](?!#)/i.test(svg)) errors.push("berisi link eksternal href (dilarang)");
  const groups = topLevel(svg).filter((k) => k.tag === "g");
  if (kind === "ilustrasi") {
    if (groups.length < 2) warns.push(`hanya ${groups.length} <g> tingkat atas; pakai 3–6 lapisan supaya animasinya muncul bertahap`);
    if (groups.length > 7) warns.push(`${groups.length} <g> tingkat atas; maksimal 7 (sisanya digabung)`);
  }
  return { errors, warns };
}

const digits = (s) => [...String(s).matchAll(/\d[\d.,]*\d|\d/g)].map((m) => m[0].replace(/[.,]/g, ""));

// io.art(scene) → { svg } | {} (exists, not SVG) | { error }   — only called when art is not inline SVG
// io.product(name) → text | null (missing)                     — only called when product is a file name
export function validateProject(proj, io) {
  const errors = [], warns = [];
  const st = { ...DEFAULTS, ...(proj.settings ?? {}) }, sc = proj.script?.scenes;
  if (!proj.script || !Array.isArray(sc)) return { errors: ["project.script.scenes tidak ada"], warns };
  if (!THEMES[st.theme]) errors.push(`settings.theme "${st.theme}" tidak dikenal (${Object.keys(THEMES).join(", ")}${more})`);
  if (!MUSIC[st.music]) errors.push(`settings.music "${st.music}" tidak dikenal (${Object.keys(MUSIC).join(", ")}${more})`);
  if (!TTS.includes(st.tts)) errors.push(`settings.tts "${st.tts}" tidak dikenal (${TTS.join(", ")}${more})`);
  if (!proj.script.hook) warns.push("script.hook kosong (popup 3 detik pertama)");
  if (!proj.script.cover && st.coverFrame) warns.push("script.cover kosong (teks thumbnail)");
  if (sc.length < 2 || sc.length > MAX_SCENES) errors.push(`jumlah adegan ${sc.length}; harus 2–${MAX_SCENES}${PRO ? "" : " (storymotion Pro sampai 12)"}`);

  sc.forEach((s, i) => {
    const at = `adegan ${i + 1} (${s.kind})`;
    if (!KINDS.includes(s.kind)) return errors.push(`adegan ${i + 1}: kind "${s.kind}" tidak dikenal (${KINDS.join(", ")}${more})`);
    if (!String(s.say ?? "").trim()) errors.push(`${at}: "say" kosong`);
    if (!String(s.title ?? "").trim()) warns.push(`${at}: "title" kosong`);
    else if (s.title.split(/\s+/).length > 5) warns.push(`${at}: title ${s.title.split(/\s+/).length} kata; idealnya ≤ 4`);
    if (s.kind === "poin" && !(Array.isArray(s.items) && s.items.length >= 2 && s.items.length <= 4)) errors.push(`${at}: "items" harus 2–4 baris`);
    if (s.kind === "kutipan" && !s.quote) errors.push(`${at}: wajib "quote"`);
    if (ART_KINDS.includes(s.kind)) {
      if (!s.art) return errors.push(`${at}: wajib "art" (${s.kind === "produk" ? "foto/SVG produk" : "SVG"}: path file atau isi <svg> langsung)`);
      const inline = isInlineSvg(s.art);
      const a = inline ? { svg: s.art } : io.art(s);
      if (a.error) return errors.push(`${at}: ${a.error}`);
      const where = inline ? at : `${at} ${s.art}`;
      if (a.svg != null) {
        const r = checkSvg(a.svg, s.kind);
        r.errors.forEach((e) => errors.push(`${where}: ${e}`));
        r.warns.forEach((e) => warns.push(`${where}: ${e}`));
      } else if (s.kind !== "produk") errors.push(`${at}: art harus SVG`);
    }
  });

  const words = sc.map((s) => s.say ?? "").join(" ").split(/\s+/).filter(Boolean).length;
  const est = words / 2.3;
  if (est > 80) warns.push(`naskah ${words} kata ≈ ${est.toFixed(0)} detik; terlalu panjang untuk video pendek`);

  // Ads: every number shown or spoken must come from the product facts (a file name or an inline object).
  const isAd = String(proj.format ?? "").startsWith("iklan");
  if (proj.product) {
    const name = typeof proj.product === "string" ? proj.product : "product";
    const text = typeof proj.product === "string" ? io.product(proj.product) : JSON.stringify(proj.product);
    if (text == null) errors.push(`product "${proj.product}" tidak ditemukan`);
    else {
      const known = new Set(digits(text));
      sc.forEach((s, i) => {
        const t = [s.say, s.number, s.label, s.quote, s.badge, s.price, s.price_before, ...(s.items ?? [])].filter(Boolean).join(" ");
        const unknown = [...new Set(digits(t))].filter((d) => !known.has(d));
        if (unknown.length) warns.push(`adegan ${i + 1}: angka ${unknown.join(", ")} tidak ada di ${name}; pastikan bukan klaim produk karangan`);
      });
    }
  } else if (isAd) warns.push(`format iklan tanpa "product": klaim/angka produk tidak bisa dicek`);

  return { errors, warns, words, est };
}
