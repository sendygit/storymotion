// © 2026 Ade Sendy Firmansyah. See LICENSE.
// Shared helpers: paths, .env, project loading/validation, Chrome discovery.
import fs from "node:fs";
import path from "node:path";
import { execSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { THEMES } from "../engine/render.js";
import { MUSIC } from "../engine/audio.js";
import { validateProject, KINDS, ART_KINDS, TTS, DEFAULTS, checkSvg, isInlineSvg } from "../engine/validate.js";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export { THEMES, MUSIC, KINDS, ART_KINDS, TTS, DEFAULTS, checkSvg, isInlineSvg };

export function loadEnv(...dirs) {
  for (const d of [...dirs, process.cwd(), ROOT]) {
    try { process.loadEnvFile(path.join(d, ".env")); } catch {}
  }
}

export function loadProject(file) {
  const abs = path.resolve(file);
  const dir = path.dirname(abs);
  const proj = JSON.parse(fs.readFileSync(abs, "utf8"));
  proj.settings = { ...DEFAULTS, ...(proj.settings ?? {}) };
  return { proj, dir, file: abs };
}

// Shared rules (engine/validate.js) with file access, plus checks that only make sense on this machine.
export function validate({ proj, dir }) {
  const read = (rel) => { const f = path.resolve(dir, rel); return fs.existsSync(f) ? fs.readFileSync(f, "utf8") : null; };
  const r = validateProject(proj, {
    art(s) {
      const f = path.resolve(dir, s.art);
      if (!fs.existsSync(f)) return { error: `file art tidak ada: ${s.art}` };
      return f.toLowerCase().endsWith(".svg") ? { svg: fs.readFileSync(f, "utf8") } : {};
    },
    product: read,
  });
  const st = proj.settings;
  const at = r.errors.findIndex((e) => !e.startsWith("settings."));
  const local = [];
  if (st.tts === "file" && !(st.voiceFile && fs.existsSync(path.resolve(dir, st.voiceFile)))) local.push("settings.tts=file tapi settings.voiceFile tidak ditemukan");
  r.errors.splice(at < 0 ? r.errors.length : at, 0, ...local);
  return r;
}

export function findChrome() {
  const env = process.env.CHROME_PATH;
  if (env && fs.existsSync(env)) return env;
  const mac = ["Google Chrome", "Google Chrome Canary", "Microsoft Edge", "Chromium"].map((a) => `/Applications/${a}.app/Contents/MacOS/${a}`);
  const win = ["PROGRAMFILES", "PROGRAMFILES(X86)", "LOCALAPPDATA"].flatMap((v) => process.env[v] ? [
    path.join(process.env[v], "Google/Chrome/Application/chrome.exe"),
    path.join(process.env[v], "Microsoft/Edge/Application/msedge.exe"),
  ] : []);
  for (const p of [...mac, ...win]) if (fs.existsSync(p)) return p;
  for (const bin of ["google-chrome", "google-chrome-stable", "chromium", "chromium-browser", "microsoft-edge"]) {
    try { return execSync(`command -v ${bin}`, { stdio: ["ignore", "pipe", "ignore"] }).toString().trim(); } catch {}
  }
  throw new Error("Chrome/Edge tidak ditemukan. Pasang Google Chrome, atau set CHROME_PATH ke file executable-nya.");
}

export const slug = (s) => String(s).toLowerCase().normalize("NFKD").replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "").slice(0, 50) || "video";
