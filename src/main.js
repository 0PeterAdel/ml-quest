import { QUESTIONS } from './data/questions.js';
import { SoundEngine } from './audio/SoundEngine.js';
import { CampaignManager } from './game/CampaignManager.js';
import { GameCanvas } from './engine/GameCanvas.js';
import { HudController } from './ui/HudController.js';

function boot() {
  const canvas = document.getElementById('game-canvas');
  const root = document.getElementById('ui-root');
  if (!canvas || !root) return;

  const sound = new SoundEngine();
  const manager = new CampaignManager(QUESTIONS);
  let hud = null;

  const canvasEngine = new GameCanvas(canvas, {
    onDash: () => sound.playDash(),
    onEngage: () => {
      if (hud) hud.engageStrike();
    },
    onShardPickup: () => {
      if (hud) hud.onShardPickup();
    },
    onGrazeHit: () => {
      if (hud) hud.onGrazeHit();
    },
  });

  hud = new HudController({ root, manager, canvasEngine, sound });
  canvasEngine.start();

  // Expose minimal read-only state hook for automated QA verification.
  window.__NEURAL_VANGUARD__ = {
    getState: () => ({
      view: hud.view,
      phase: hud.phase,
      xp: manager.save.xp,
      questionCount: manager.questions.length,
      currentId: manager.getCurrentEncounter()?.question?.id ?? null,
    }),
  };
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', boot);
} else {
  boot();
}
