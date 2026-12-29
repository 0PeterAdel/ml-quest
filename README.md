# NEURAL VANGUARD — ML Quest

Interactive **4K WebGL2** action-roguelite study game covering **113 Machine Learning exam questions** with Arabic intuition, English step derivations, Revenge Echo spaced repetition, procedural Web Audio SFX, and a 12-layer real-time graphics pipeline.

**Play Live:** https://0peteradel.github.io/ml-quest/  
**Created by:** Mr. Peter ([GitHub @0PeterAdel](https://github.com/0PeterAdel))

## Features

- **113 Machine Learning Questions** across **12 Sectors** (Focus Core + Past Exam Citadel), plus Survival Raid, Memory Forge, Formula Lab, Exam Gauntlet, and Neural Codex.
- **Revenge Echo Retention:** Missed or revealed questions return automatically 2–3 encounters later for redemption.
- **Egyptian Academic Arsenal:** 9 dodgeable challenge missiles (`أعمال السنة`, `الامتحان 10 الصبح`, `كويز مفاجئ`, `تسليم الشيت`, `ميدتيرم مفاجئ`, `الـ F (شيل المادة)`, `سؤال خارج التوقعات`, `سؤال لفة`, `مصاريف السمر كورس`).
- **Tactical Study Aids:**
  - `⚡ حادي بادي [R]` — eliminates two wrong choices.
  - `🎲 البصمجة · تلميح [H]` — reveals an Arabic intuition hint.
  - `❄ تأجيل الامتحان [F]` — unlimited 4.5s chrono-freeze (works in Arena and Question Deck).
  - `🤲 دعاء الوالدين` — automatic rescue shield on lethal hits & manual restore.
  - `🏳 Reveal (0 XP)` — peaceful surrender to reveal & study the answer.
- **12-Layer Real-Time Graphics:** Procedural Noise, Analytical IK, PBR Materials, HDRI Space & 4K Ray-Traced Planet Earth, Animated 3D Ocean with Screen Space Reflections (SSR), Water Decals, Soft Shadows, Gravity Particles, Volumetric Rays, GPU Bloom, DOF, Gentle Dash Motion Blur, Cinema Color LUT + ACES Tone Mapping (`[G]` Before/After toggle), and a zero-shake crisp text overlay canvas.

## Controls

| Action | Key |
| --- | --- |
| Move | `WASD` / Arrow Keys / Drag |
| Dash (shakes off `أعمال السنة`) | `Space` / `Shift` |
| Engage Question (`Synapse Strike`) | `E` / Click Enemy |
| Select Answer | `1`–`4` |
| Confirm / Next | `Enter` |
| `حادي بادي` (50/50) | `R` |
| `البصمجة · تلميح` (Hint) | `H` |
| `تأجيل الامتحان` (Freeze, unlimited) | `F` |
| Save / Bookmark Question | `S` |
| Color Grade Before / After | `G` |

## Local Build & Tests

```bash
npm test
npm run test:rtx
npm run build:rtx
```

The standalone offline HTML bundle builds to `dist/Neural-Vanguard-ML-RTX.html`.
