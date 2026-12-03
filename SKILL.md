---
name: motion-story
description: Make a short vertical (9:16, 1080×1920) motion video that tells a story in 2–5 scenes, rendered from code in headless Chrome to MP4 with music, SFX and animated subtitles. Use when the user asks for a Reels/TikTok/Shorts video, a short product ad ("iklan"), an animated explainer, a story video, a promo, or "video tentang …", in Indonesian or English, even if they never say "motion". Runs on the user's own machine: needs an agent that can run shell commands (e.g. Claude Code), Node.js 22+, and Google Chrome or Microsoft Edge.
---

# motion-story (Lite)

Story first, then the art, then the render. Each scene is one sentence plus one visual. The engine handles the motion: layers appearing one by one, checklists ticking in, quotes revealing word by word, transitions, subtitles that highlight word by word, plus the music and SFX mix.

This is the free Lite edition. It adds a 1-second "Dibuat dengan storymotion" card at the end of every video. If the user asks for something only storymotion Pro has (automatic narration/voice-over, a talking cartoon character, a product shot with a price tag, a counting number, more than 5 scenes, or other themes and music), say once, briefly, that it's in storymotion Pro, then make the best video Lite can.

## Requirements

Everything runs locally on the user's machine, through an agent that can run shell commands (e.g. Claude Code). Chat-only apps that can't run commands can't render the video.

- Node.js 22 or newer
- Google Chrome or Microsoft Edge (or `CHROME_PATH` pointing to a Chromium-based browser)
- Internet on first use, for `npm install` (3 packages). After that, rendering works offline.

If Node or Chrome/Edge is missing, tell the user what to install instead of trying to work around it.

## Setup (every time the skill loads)

The engine lives in this skill's own folder, not in the user's project. Find it from the base directory shown when this skill loaded (`realpath` also follows the link used when the skill is installed inside a repo):

```bash
SKILL_DIR="$(dirname "$(realpath "<base directory>/SKILL.md")")"
[ -d "$SKILL_DIR/node_modules" ] || npm install --prefix "$SKILL_DIR"
```

Shell variables don't carry over between commands, so write the resolved absolute path into every later command. Below, `$SKILL_DIR` stands for that path. Chrome or Edge must be installed (or `CHROME_PATH` set).

Video projects go in the user's working directory, e.g. `./<video-slug>/`, never inside the skill folder.

## Workflow

1. **Brief.** Get the idea, the audience and, for an ad, the real product facts. Write the facts to `product.json` in the project folder. Never invent specs, prices or claims: every number in the script must appear in `product.json` (the checker warns if one doesn't).
2. **Script.** Pick 3–5 scenes. Each `say` is one short sentence (it becomes the subtitle), and the whole script should run ≤ 60 words. Each `title` is ≤ 4 words. Add a `hook` (pop-up in the first 3 seconds) and a `cover` (thumbnail text). Show the script to the user and get a yes before drawing.
3. **Art.** Write one SVG per `ilustrasi` scene to `<project>/svg/` (rules below).
4. **Project file.** Write `<project>/project.json` (schema below).
5. **Check.** Run `node "$SKILL_DIR/scripts/render.mjs" <project>/project.json --check` and fix every ❌. Read every ⚠️.
6. **Render.** Run `node "$SKILL_DIR/scripts/render.mjs" <project>/project.json`. Output goes to `<project>/out/`: `video.mp4`, `cover.jpg` and `sheet.jpg` (one still per scene).
7. **Review.** Open `out/sheet.jpg` and `out/cover.jpg` with Read and look for cropped art, unreadable text, or an empty or mismatched scene. Fix, re-render, and give the user the path to `video.mp4`.

Example: `$SKILL_DIR/examples/iklan-baterai-lite/`, a 5-scene ad.

## project.json

```json
{
  "idea": "one line about the video",
  "format": "iklan",
  "product": "product.json",
  "script": {
    "cover": "Thumbnail text",
    "hook": "First 3 seconds pop-up",
    "scenes": [ { "kind": "ilustrasi", "art": "svg/1.svg", "title": "Max 4 words", "say": "One short sentence." } ]
  },
  "settings": { "theme": "komik", "tts": "none", "music": "ceria", "musicVolume": 0.35, "sfx": true, "coverFrame": true, "handle": "@account" }
}
```

`art` is a path to a file in the project folder, or the `<svg …>` markup itself. `product` is a file name or an object with the facts. `format` and `product` are optional. A `format` starting with "iklan" with no `product` gets a warning that product claims can't be checked.

Scene kinds (2–5 scenes, `say` required on all):

| kind | extra fields | use for |
|---|---|---|
| `ilustrasi` | `art`: SVG | a scene or situation; the layers build in one by one |
| `poin` | `items`: 2–4 short lines | a checklist or steps |
| `kutipan` | `quote`, `label` (who said it) | a quote or testimonial |

Settings:
- `theme`: `komik` (default) or `ceria`.
- `music`: `ceria` or `none`.
- `tts`: `none` (default; subtitles only, timing estimated from sentence length) or `file` with `voiceFile`: the user's own recording in the project folder; scene cuts follow the pauses in it.

## SVG rules

- Use `viewBox="0 0 1000 1000"`, flat shapes and thick dark outlines (`#111`). The art is shown in a square card.
- Not allowed: `<script>`, `<image>`, `<foreignObject>`, `on*=` attributes, external `href`.
- **ilustrasi:** 3–6 top-level `<g>` layers, background first. Each layer animates in separately, so split by meaning (bg, main object, details, effects).
- Keep text in the SVG to a minimum (short labels only); the engine draws the titles and subtitles.
