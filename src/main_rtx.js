import { QUESTIONS } from './data/questions.js';
import { SoundEngine } from './audio/SoundEngine.js';
import { CampaignManager } from './game/CampaignManager.js';
import { CinematicGameCanvas } from './engine/CinematicGameCanvas.js';
import { HudController } from './ui/HudController.js';

function boot() {
  const canvas = document.getElementById('game-canvas');
  const textCanvas = document.getElementById('text-overlay-canvas');
  const root = document.getElementById('ui-root');
  if (!canvas || !root) return;

  const sound = new SoundEngine();
  const manager = new CampaignManager(QUESTIONS);
  let hud = null;

  const canvasEngine = new CinematicGameCanvas(canvas, {
    textCanvas,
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
    onMissileHit: (missileId) => {
      if (!hud) return null;
      const res = manager.applyArenaMissileEffect(missileId);
      canvasEngine.syncPlayerStats({ hp: manager.activeRun.hp, overdrive: manager.activeRun.overdrive });
      if (res.duaRescued) sound.playVictory();
      else if (res.basmaga?.blocked) sound.playRelicPick();
      else sound.playShieldHit();
      if (!res.duaRescued && manager.activeRun.hp <= 0) {
        hud.triggerDefeatScreen();
        return res;
      }
      hud.refreshHudBar();
      return res;
    },
    onCourseworkTick: (rawDt) => {
      if (!manager.activeRun) return;
      manager.activeRun.overdrive = Math.max(0, manager.activeRun.overdrive - rawDt * 4);
      canvasEngine.syncPlayerStats({ overdrive: manager.activeRun.overdrive });
    },
  });

  hud = new HudController({ root, manager, canvasEngine, sound, showIntro: true });
  canvasEngine.start();

  // Read-only state hook for automated QA verification.
  window.__NEURAL_VANGUARD__ = {
    getState: () => ({
      version: '2.0-RTX-12FX',
      view: hud.view,
      phase: hud.phase,
      xp: manager.save.xp,
      questionCount: manager.questions.length,
      currentId: manager.getCurrentEncounter()?.question?.id ?? null,
      graphics: canvasEngine.getGraphicsStats(),
    }),
  };
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', boot);
} else {
  boot();
}
