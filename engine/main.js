// © 2026 Ade Sendy Firmansyah. See LICENSE.
// Browser entry used by scripts/render.mjs: project → MP4 + cover + contact sheet, all posted back to /out/.
import { prepare, stills } from "./project.js";
import { exportMp4 } from "./export.js";

const post = (name, blob) => fetch(`/out/${name}`, { method: "POST", body: blob }).then((r) => { if (!r.ok) throw new Error(`upload ${name}: ${r.status}`); });

window.renderProject = async (proj) => {
  const prep = await prepare(proj);
  let last = -1;
  const mp4 = await exportMp4(prep.p, prep.renderer, prep.audio, {
    onProgress: (x) => { const k = Math.floor(x * 10); if (k !== last) (last = k), console.log(`render ${k * 10}%`); },
  });
  await post("video.mp4", mp4);
  const { cover, sheet } = await stills(prep);
  await post("cover.jpg", cover);
  await post("sheet.jpg", sheet);
  return { seconds: prep.duration, scenes: prep.summary };
};
window.engineReady = true;
