// © 2026 Ade Sendy Firmansyah. See LICENSE.
// Usage: node scripts/render.mjs <project.json> [--check]
// Validates the project, then renders it in headless Chrome: <project dir>/out/{video.mp4, cover.jpg, sheet.jpg}.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import http from "node:http";
import { spawn } from "node:child_process";
import { ROOT, loadEnv, loadProject, validate, findChrome, ART_KINDS, isInlineSvg } from "./lib.mjs";
import { PRO } from "../engine/edition.js";

const args = process.argv.slice(2);
const file = args.find((a) => !a.startsWith("--"));
if (!file) {
  console.error("Pakai: node scripts/render.mjs <project.json> [--check]");
  process.exit(1);
}

const ctx = loadProject(file);
loadEnv(ctx.dir);
const { proj, dir } = ctx;
const st = proj.settings;
const v = validate(ctx);
v.warns.forEach((w) => console.log("⚠️  " + w));
v.errors.forEach((e) => console.log("❌ " + e));
console.log(`naskah ${v.words ?? 0} kata ≈ ${(v.est ?? 0).toFixed(0)} detik`);
if (v.errors.length) process.exit(1);
if (args.includes("--check")) process.exit(0);

const outDir = path.join(dir, "out");
fs.mkdirSync(outDir, { recursive: true });

// Voice: a recording the user supplied (one file, cuts found from pauses), or TTS per scene (exact cuts).
let voiceUrl = null, voiceUrls = null, voiceInfo = "tanpa narasi";
if (st.tts === "file") (voiceUrl = "/p/" + st.voiceFile), (voiceInfo = `rekaman ${st.voiceFile}`);

const payload = {
  ...proj,
  voiceUrl,
  voiceUrls,
  assets: Object.fromEntries(proj.script.scenes.map((s, i) => [i, ART_KINDS.includes(s.kind) && s.art && !isInlineSvg(s.art) ? "/p/" + s.art : null]).filter(([, u]) => u)),
};

const TYPES = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp", ".woff2": "font/woff2", ".woff": "font/woff", ".mp3": "audio/mpeg", ".wav": "audio/wav", ".m4a": "audio/mp4", ".aac": "audio/aac", ".ogg": "audio/ogg", ".opus": "audio/ogg", ".flac": "audio/flac" };
const inside = (base, rel) => {
  const f = path.resolve(base, "." + path.sep + decodeURIComponent(rel));
  return f.startsWith(base + path.sep) ? f : null;
};
const BOOT = `<script type="module">
const send = (p, b) => fetch(p, { method: "POST", body: b });
const log = console.log;
console.log = (...a) => { log(...a); send("/log", a.join(" ")); };
addEventListener("error", (e) => send("/log", "ERROR " + e.message));
while (!window.engineReady) await new Promise((r) => setTimeout(r, 50));
try {
  const result = await renderProject(await (await fetch("/project.json")).json());
  await send("/done", JSON.stringify({ ok: true, result }));
} catch (e) {
  await send("/done", JSON.stringify({ ok: false, error: String(e?.stack ?? e) }));
}
</script>`;

let chrome, finish;
const done = new Promise((r) => (finish = r));
const body = (req) => new Promise((r) => { const b = []; req.on("data", (d) => b.push(d)); req.on("end", () => r(Buffer.concat(b))); });

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://x").pathname;
  if (req.method === "POST") {
    const data = await body(req);
    if (url === "/log") console.log("   " + data.toString());
    else if (url === "/done") finish(JSON.parse(data.toString()));
    else if (url.startsWith("/out/")) {
      const f = inside(outDir, url.slice(5));
      if (!f) return res.writeHead(400).end();
      fs.writeFileSync(f, data);
    }
    return res.writeHead(200).end();
  }
  if (url === "/project.json") return res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(payload));
  if (url === "/engine/run.html") {
    const html = fs.readFileSync(path.join(ROOT, "engine/index.html"), "utf8").replace("</body>", BOOT + "</body>");
    return res.writeHead(200, { "content-type": "text/html" }).end(html);
  }
  const f = url.startsWith("/p/") ? inside(dir, url.slice(3)) : (url.startsWith("/engine/") || url.startsWith("/node_modules/")) ? inside(ROOT, url.slice(1)) : null;
  if (!f || !fs.existsSync(f) || !fs.statSync(f).isFile()) return res.writeHead(404).end();
  res.writeHead(200, { "content-type": TYPES[path.extname(f).toLowerCase()] ?? "application/octet-stream" });
  fs.createReadStream(f).pipe(res);
});

server.listen(0, "127.0.0.1", () => {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "motion-story-"));
  chrome = spawn(findChrome(), [
    "--headless=new", "--no-first-run", "--no-default-browser-check", "--mute-audio",
    "--autoplay-policy=no-user-gesture-required", `--user-data-dir=${profile}`,
    `http://127.0.0.1:${server.address().port}/engine/run.html`,
  ], { stdio: "ignore" });
  chrome.on("exit", (code) => finish({ ok: false, error: `Chrome berhenti (kode ${code}) sebelum render selesai` }));
});

const timeout = setTimeout(() => finish({ ok: false, error: "timeout 10 menit" }), 600_000);
const r = await done;
clearTimeout(timeout);
chrome?.removeAllListeners("exit");
chrome?.kill();
server.close();
if (!r.ok) {
  console.error("❌ " + r.error);
  process.exit(1);
}
console.log(`✅ ${r.result.seconds.toFixed(1)} detik, suara: ${voiceInfo}`);
r.result.scenes.forEach((s) => console.log(`   ${s.n}. ${s.kind.padEnd(9)} ${s.start}s  (${s.dur}s)`));
console.log(`→ ${path.relative(process.cwd(), outDir) || "."}/video.mp4, cover.jpg, sheet.jpg`);
if (!voiceUrl && !voiceUrls) console.log(PRO
  ? '💡 Video tanpa suara. Pakai tts "auto" untuk narasi otomatis, atau tts "file" dengan rekaman sendiri.'
  : '💡 Video tanpa suara. Pakai tts "file" dengan rekaman sendiri. Narasi otomatis ada di storymotion Pro.');
