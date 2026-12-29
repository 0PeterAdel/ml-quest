#!/usr/bin/env node
/**
 * Zero-dependency bundler for NEURAL VANGUARD v2 (12-Layer Cinematic RTX Edition).
 * Writes to dist/Neural-Vanguard-ML-RTX.html WITHOUT touching v1 dist/Neural-Vanguard-ML.html.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

const orderedModules = [
  'src/data/questions.js',
  'src/audio/SoundEngine.js',
  'src/game/UniArsenal.js',
  'src/game/CampaignManager.js',
  'src/engine/ProceduralTextures.js',
  'src/engine/InverseKinematics.js',
  'src/engine/WebGLPostProcess.js',
  'src/engine/CinematicGameCanvas.js',
  'src/ui/HudController.js',
  'src/main_rtx.js',
];

function stripImportsExports(code) {
  return code
    .replace(/^\s*import\s+[\s\S]*?from\s+['"][^'"]+['"];\s*$/gm, '')
    .replace(/^\s*export\s+(?=(const|let|var|function|class)\b)/gm, '');
}

const css = fs.readFileSync(path.join(rootDir, 'src/styles/game.css'), 'utf8');
const bundledJs = orderedModules
  .map((rel) => {
    const src = fs.readFileSync(path.join(rootDir, rel), 'utf8');
    return `// === ${rel} ===\n${stripImportsExports(src)}`;
  })
  .join('\n\n');

const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
  <meta name="theme-color" content="#070b18" />
  <title>NEURAL VANGUARD — ML Dungeon (RTX 12-Layer Edition)</title>
  <style>
${css}
  </style>
</head>
<body>
  <canvas id="game-canvas" aria-label="Neural Vanguard RTX 12-Layer interactive battle arena"></canvas>
  <canvas id="text-overlay-canvas" aria-hidden="true"></canvas>
  <div id="ui-root"></div>
  <script>
(() => {
'use strict';
${bundledJs}
})();
  </script>
</body>
</html>
`;

const outPath = path.join(rootDir, 'dist/Neural-Vanguard-ML-RTX.html');
fs.mkdirSync(path.dirname(outPath), { recursive: true });
fs.writeFileSync(outPath, html, 'utf8');
console.log(`Built ${outPath} (${(Buffer.byteLength(html, 'utf8') / 1024).toFixed(1)} KB)`);
