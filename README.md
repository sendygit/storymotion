# storymotion Lite

Turns an idea into a short vertical story video (9:16, 1080×1920, MP4) for Reels, TikTok or Shorts.

You describe the video. Your AI agent writes a short scene script, draws the art as SVG, and the video is rendered from code in headless Chrome. The video includes motion, word-by-word subtitles, background music and sound effects. Each scene is one line plus one visual: an illustration that builds in layer by layer, a checklist, or a quote.

This is the free edition. Videos end with a 1-second "Dibuat dengan storymotion" card.

## Lite vs Pro

| | Lite (free) | Pro |
|---|---|---|
| Scenes per video | up to 5 | up to 12 |
| Scene types | illustration, checklist, quote | + talking cartoon character, product shot with price tag, counting number |
| Themes | Komik, Ceria | + Kertas, Alam, Malam, Tekno |
| Music | Ceria | + Lo-fi, Semangat, Dramatis |
| Narration | your own recording | + automatic voice-over (Gemini TTS, ElevenLabs, free Edge TTS) |
| Browser app (works with any AI, no install) | | ✓ |
| End card | "Dibuat dengan storymotion" | none |

storymotion Pro is coming soon.

## Requirements

- [Claude Code](https://claude.com/claude-code), or another agent that runs code locally
- Node.js 22 or newer
- Google Chrome or Microsoft Edge (or set `CHROME_PATH` to a Chromium-based browser)

## Install (Claude Code)

For all your projects:

```bash
git clone https://github.com/sendygit/storymotion.git ~/.claude/skills/motion-story
cd ~/.claude/skills/motion-story && npm install
```

For one project only, clone into that project's `.claude/skills/motion-story` instead.

Then start a new Claude Code session so it picks up the skill.

## Use

```
/motion-story a 15-second ad for my rechargeable AAA battery, fun comic style
```

Asking for "a short video about …" or "bikin video iklan …" also triggers it. Claude shows you the script before drawing, then renders and checks the result. Each video is saved in your current folder as `<video-name>/out/video.mp4`, along with `cover.jpg` (thumbnail) and `sheet.jpg` (one frame per scene).

## Try the example

```bash
cd ~/.claude/skills/motion-story
node scripts/render.mjs examples/iklan-baterai-lite/project.json
```

This renders a 5-scene ad to `examples/iklan-baterai-lite/out/`.

## Render without an agent

Write a `project.json` yourself (see the example and the format in [SKILL.md](SKILL.md)), then run:

```bash
node scripts/render.mjs path/to/project.json --check   # validate only
node scripts/render.mjs path/to/project.json           # render
```

## Limitations

- Output is vertical 1080×1920 only.
- The checker's messages are in Indonesian.

## License

Free to use, including for commercial videos. Redistributing or reselling the software is not allowed. See [LICENSE](LICENSE).

© 2026 Ade Sendy Firmansyah
