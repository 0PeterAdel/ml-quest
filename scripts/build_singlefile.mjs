#!/usr/bin/env node
/**
 * Zero-dependency bundler that compiles the modular ES sources into a single
 * offline-capable HTML file at dist/Neural-Vanguard-ML.html.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

const orderedModules = [
  'src/data/questions.js',
  'src/audio/SoundEngine.js',
  'src/game/CampaignManager.js',
  'src/engine/GameCanvas.js',
  'src/ui/HudController.js',
  'src/main.js',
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
  <title>NEURAL VANGUARD — ML Dungeon</title>
  <style>
${css}
  </style>
</head>
<body>
  <canvas id="game-canvas" aria-label="Neural Vanguard interactive battle arena"></canvas>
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

const outPath = path.join(rootDir, 'dist/Neural-Vanguard-ML.html');
fs.mkdirSync(path.dirname(outPath), { recursive: true });
fs.writeFileSync(outPath, html, 'utf8');
console.log(`Built ${outPath} (${(Buffer.byteLength(html, 'utf8') / 1024).toFixed(1)} KB)`);
