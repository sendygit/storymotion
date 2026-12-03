// © 2026 Ade Sendy Firmansyah. See LICENSE.
import { Output, Mp4OutputFormat, BufferTarget, CanvasSource, AudioBufferSource, QUALITY_HIGH, canEncodeAudio, canEncodeVideo } from "mediabunny";
import { W, H, FPS } from "./render.js";

// "mediabunny" is resolved by the import map in engine/index.html.
// Renders every frame offline (never drops frames) and muxes H.264 + AAC/Opus into MP4, entirely in the browser.
export async function exportMp4(proj, renderer, audioBuf, { onProgress, onFrame } = {}) {
  if (!(await canEncodeVideo("avc", { width: W, height: H })))
    throw new Error("Browser ini tidak bisa membuat video H.264. Pakai Chrome atau Edge terbaru di laptop atau Android.");
  const audioCodec = (await canEncodeAudio("aac")) ? "aac" : "opus";
  const canvas = Object.assign(document.createElement("canvas"), { width: W, height: H });
  const c = canvas.getContext("2d");

  const output = new Output({ format: new Mp4OutputFormat({ fastStart: "in-memory" }), target: new BufferTarget() });
  const video = new CanvasSource(canvas, { codec: "avc", quality: QUALITY_HIGH, keyFrameInterval: 2 });
  const audio = new AudioBufferSource({ codec: audioCodec, bitrate: 128000 });
  output.addVideoTrack(video, { frameRate: FPS });
  output.addAudioTrack(audio);
  await output.start();

  const n = Math.round(proj.duration * FPS);
  for (let i = 0; i < n; i++) {
    renderer.frame(c, i / FPS);
    await video.add(i / FPS, 1 / FPS);
    if (i % 3 === 0) onFrame?.(canvas, i);
    if (i % 15 === 0) {
      onProgress?.(i / n);
      await new Promise((r) => setTimeout(r));
    }
  }
  await audio.add(audioBuf);
  video.close();
  audio.close();
  await output.finalize();
  onProgress?.(1);
  return new Blob([output.target.buffer], { type: "video/mp4" });
}
