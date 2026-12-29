/**
 * NEURAL VANGUARD v2 — 12-Layer Cinematic Graphics Engine.
 * Preserves 100% API & control parity with GameCanvas.js while rendering:
 *  1. Procedural Noise ground (fBM basalt/titanium + puddles, zero images)
 *  2. Analytical 2-Bone IK with foot-locking & contact footsteps
 *  3. Connected organic bodies + N-layer wind-blown Fur
 *  4. PBR Materials (roughness/metalness + Schlick Fresnel + live Env Map)
 *  5. HDRI Procedural Sky dome + horizon fog + sun light source
 *  6. Directional Soft Shadows (sharp near, soft far) + contact AO
 *  7. Ray-Traced Planar Mirror Reflections on wet ground (ripples + Fresnel)
 *  8. 3D Gravity Particles (water splashes, dust puffs, bouncing sparks)
 *  9. Volumetric Light Shafts (crepuscular rays between Citadel towers)
 * 10. Emissive Architecture (lit windows, neon ML signs, pylons) + Soft Bloom
 * 11. Velocity-Buffer Motion Blur (world stretches, Player stays razor sharp)
 * 12. Cinematic ACES Color Grade (blue shadows, warm highlights, vignette, grain, Before/After toggle)
 */

import { buildHdriSky, computePbrColor, generateProceduralSurface, rgbCss } from './ProceduralTextures.js';
import { ArticulatedRig, drawVanguardSpacecraft, drawEnemySpacecraft } from './InverseKinematics.js';
import { WebGLPostProcess } from './WebGLPostProcess.js';
import { pickWeightedMissile } from '../game/UniArsenal.js';

export const QUALITY_TIERS = {
  ULTRA: { name: 'ULTRA', dprCap: 2.0, reflectionScale: 0.45, furLayers: 8, shadowTaps: 4, bloomBlur: 12, grain: 0.011 },
  HIGH: { name: 'HIGH', dprCap: 1.5, reflectionScale: 0.35, furLayers: 5, shadowTaps: 3, bloomBlur: 9, grain: 0.009 },
  BALANCED: { name: 'BALANCED', dprCap: 1.25, reflectionScale: 0.25, furLayers: 3, shadowTaps: 2, bloomBlur: 6, grain: 0.007 },
};

const PALETTE = {
  cyan: '#38e8ff',
  gold: '#ffd166',
  violet: '#c47dff',
  crimson: '#ff5277',
  emerald: '#4ff0b0',
  white: '#f4f8ff',
};

const PLAYER_LEGS = [
  { group: 0, layer: -1, hipX: -16, hipY: 10, restX: -24, restY: 42, l1: 23, l2: 24, bendDir: -1, side: -1 },
  { group: 1, layer: -1, hipX: 10, hipY: 10, restX: 14, restY: 42, l1: 23, l2: 24, bendDir: -1, side: -1 },
  { group: 1, layer: 1, hipX: -11, hipY: 12, restX: -15, restY: 47, l1: 24, l2: 25, bendDir: -1, side: 1 },
  { group: 0, layer: 1, hipX: 15, hipY: 12, restX: 25, restY: 47, l1: 24, l2: 25, bendDir: -1, side: 1 },
];

const ENEMY_LEGS = [
  { group: 0, layer: -1, hipX: -22, hipY: 12, restX: -34, restY: 54, l1: 30, l2: 32, bendDir: -1, side: -1 },
  { group: 1, layer: -1, hipX: 14, hipY: 12, restX: 22, restY: 54, l1: 30, l2: 32, bendDir: -1, side: -1 },
  { group: 1, layer: 1, hipX: -15, hipY: 15, restX: -22, restY: 60, l1: 31, l2: 33, bendDir: -1, side: 1 },
  { group: 0, layer: 1, hipX: 22, hipY: 15, restX: 36, restY: 60, l1: 31, l2: 33, bendDir: -1, side: 1 },
];

const TOWERS = [
  { u: 0.05, w: 0.08, h: 0.29, label: '∇J(θ)', neon: '#38e8ff', seed: 11 },
  { u: 0.16, w: 0.06, h: 0.22, label: 'LR', neon: '#ff9d42', seed: 23 },
  { u: 0.29, w: 0.075, h: 0.31, label: 'σ(z)', neon: '#c47dff', seed: 37 },
  { u: 0.43, w: 0.055, h: 0.19, label: 'KNN', neon: '#4ff0b0', seed: 53 },
  { u: 0.61, w: 0.07, h: 0.28, label: 'P(y|x)', neon: '#ffd166', seed: 71 },
  { u: 0.74, w: 0.065, h: 0.23, label: 'F1', neon: '#ff6e9c', seed: 89 },
  { u: 0.87, w: 0.09, h: 0.33, label: 'K-M', neon: '#38e8ff', seed: 103 },
];

export class AdaptiveQualityGovernor {
  constructor(initialTier = 'ULTRA') {
    this.tierKey = QUALITY_TIERS[initialTier] ? initialTier : 'ULTRA';
    this.emaFps = 60;
    this.samples = 0;
    this.cooldown = 0;
  }

  recordFrame(rawDt) {
    const fps = rawDt > 0.0001 ? Math.min(120, 1 / rawDt) : 60;
    this.emaFps = this.emaFps * 0.92 + fps * 0.08;
    this.samples += 1;
    this.cooldown = Math.max(0, this.cooldown - rawDt);

    if (this.samples < 45 || this.cooldown > 0) return this.getTier();
    if (this.emaFps < 34 && this.tierKey === 'ULTRA') {
      this.tierKey = 'HIGH';
      this.cooldown = 3.5;
    } else if (this.emaFps < 26 && this.tierKey === 'HIGH') {
      this.tierKey = 'BALANCED';
      this.cooldown = 3.5;
    } else if (this.emaFps > 54 && this.tierKey === 'BALANCED') {
      this.tierKey = 'HIGH';
      this.cooldown = 5.0;
    } else if (this.emaFps > 57 && this.tierKey === 'HIGH') {
      this.tierKey = 'ULTRA';
      this.cooldown = 6.0;
    }
    return this.getTier();
  }

  getTier() {
    return QUALITY_TIERS[this.tierKey];
  }
}

export class CinematicGameCanvas {
  constructor(canvas, callbacks = {}) {
    this.displayCanvas = canvas;
    this.cb = callbacks;

    this.width = 1280;
    this.height = 720;
    this.horizonY = 230;
    this.dpr = 1;
    this.reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    this.sky = buildHdriSky(0.42);
    this.surface = generateProceduralSurface(256, this.sky);
    this.governor = new AdaptiveQualityGovernor('ULTRA');
    this.colorGradeEnabled = true;

    // Offscreen compositing buffers for real multi-pass rendering
    this.worldCanvas = document.createElement('canvas');
    this.worldCtx = this.worldCanvas.getContext('2d');
    this.playerCanvas = document.createElement('canvas');
    this.playerCtx = this.playerCanvas.getContext('2d');
    this.reflectCanvas = document.createElement('canvas');
    this.reflectCtx = this.reflectCanvas.getContext('2d');
    this.emissiveCanvas = document.createElement('canvas');
    this.emissiveCtx = this.emissiveCanvas.getContext('2d');
    // Dedicated unshaken, unblurred 4K text overlay canvas so zero words ever blur or shake!
    this.textCanvas = callbacks.textCanvas || null;
    this.textCtx = this.textCanvas ? this.textCanvas.getContext('2d') : null;
    this.groundPattern = null;
    this.puddlePattern = null;

    this.postProcess = new WebGLPostProcess(this.displayCanvas);

    // Core gameplay state (exact parity with GameCanvas.js)
    this.mode = 'title';
    this.rafId = null;
    this.lastTime = 0;
    this.time = 0;
    this.hitStop = 0;
    this.shake = 0;
    this.shakeX = 0;
    this.shakeY = 0;
    this.flashRed = 0;
    this.flashCyan = 0;
    this.timeScale = 1;
    this.projectileSlowFactor = 1;

    this.keys = new Set();
    this.pointerTarget = null;
    this.pointerActive = false;
    this.virtualMove = null;

    this.particles = []; // 3D gravity particles {x,y,z,vx,vy,vz,size,color,kind,life,maxLife}
    this.decals = []; // Ocean surface decals {x,y,r,maxR,color,kind,life,maxLife}
    this.beams = [];
    this.rings = [];
    this.floaters = [];
    this.projectiles = [];
    this.shards = [];

    // Status timers for Egyptian University missiles & special power-ups
    this.freezeTimer = 0; // تأجيل الامتحان chrono-smoke freeze
    this.basmagaArmed = false; // البصمجة lucky shield ring
    this.debuffs = {
      coursework: 0, // أعمال السنة sticky DoT
      morning10am: 0, // محاضرة 10 الصبح slow
      surpriseQuiz: 0, // كويز مفاجئ stun
    };
    this.rippleTimer = 0;

    this.player = {
      x: 220,
      y: 440,
      vx: 0,
      vy: 0,
      angle: 0,
      facing: 1,
      radius: 26,
      hp: 3,
      combo: 0,
      dashTimer: 0,
      dashCooldown: 0,
      invuln: 0,
      hitFlash: 0,
      poweredDown: 0,
      overdrive: 0,
    };

    this.enemy = {
      x: 980,
      y: 380,
      baseY: 380,
      vx: 0,
      vy: 0,
      facing: -1,
      radius: 46,
      hpPct: 1,
      targetHpPct: 1,
      archetype: 'sentinel',
      color: PALETTE.cyan,
      isBoss: false,
      isHighYield: false,
      isEcho: false,
      label: 'SIGNAL NODE',
      fireTimer: 1.5,
      shardTimer: 1.4,
      hitFlash: 0,
      spawnAnim: 1,
      alive: true,
    };

    this.playerRig = new ArticulatedRig({
      legDefs: PLAYER_LEGS,
      strideLen: 34,
      stepDuration: 0.14,
      liftHeight: 15,
      onFootstep: (fx, fy) => this._emitContactParticles(fx, fy, this._isWetAt(fx, fy) ? 'water' : 'dust', 7),
    });

    this.enemyRig = new ArticulatedRig({
      legDefs: ENEMY_LEGS,
      strideLen: 44,
      stepDuration: 0.19,
      liftHeight: 18,
      onFootstep: (fx, fy) => this._emitContactParticles(fx, fy, this._isWetAt(fx, fy) ? 'water' : 'dust', 9),
    });

    this._resizeHandler = () => this.resize();
    this._keyDownHandler = (e) => this._onKeyDown(e);
    this._keyUpHandler = (e) => this._onKeyUp(e);
    this._pointerDownHandler = (e) => this._onPointerDown(e);
    this._pointerMoveHandler = (e) => this._onPointerMove(e);
    this._pointerUpHandler = () => {
      this.pointerActive = false;
      this.pointerTarget = null;
    };

    this.resize();
    this._buildPatterns();
    this._bindEvents();
  }

  _buildPatterns() {
    if (this.surface.tileCanvas) {
      this.groundPattern = this.worldCtx.createPattern(this.surface.tileCanvas, 'repeat');
    }
    if (this.surface.puddleCanvas) {
      this.puddlePattern = this.reflectCtx.createPattern(this.surface.puddleCanvas, 'repeat');
    }
  }

  _isWetAt(x, y) {
    const s = this.surface.size;
    const tx = ((Math.floor(x) % s) + s) % s;
    const ty = ((Math.floor(y) % s) + s) % s;
    return this.surface.wetnessField[ty * s + tx] > 0.34;
  }

  _bindEvents() {
    window.addEventListener('resize', this._resizeHandler);
    window.addEventListener('keydown', this._keyDownHandler);
    window.addEventListener('keyup', this._keyUpHandler);
    this.displayCanvas.addEventListener('pointerdown', this._pointerDownHandler);
    window.addEventListener('pointermove', this._pointerMoveHandler);
    window.addEventListener('pointerup', this._pointerUpHandler);
    window.addEventListener('pointercancel', this._pointerUpHandler);
  }

  destroy() {
    if (this.rafId) cancelAnimationFrame(this.rafId);
    window.removeEventListener('resize', this._resizeHandler);
    window.removeEventListener('keydown', this._keyDownHandler);
    window.removeEventListener('keyup', this._keyUpHandler);
    this.displayCanvas.removeEventListener('pointerdown', this._pointerDownHandler);
    window.removeEventListener('pointermove', this._pointerMoveHandler);
    window.removeEventListener('pointerup', this._pointerUpHandler);
    window.removeEventListener('pointercancel', this._pointerUpHandler);
  }

  _getMobileScale() {
    if (this.height <= 500 && this.width >= 560) return 0.72;
    if (this.width < 480 || this.height < 460) return 0.78;
    if (this.width < 768) return 0.88;
    return 1.0;
  }

  _isLandscapeSplit() {
    return this.height <= 500 && this.width >= 560;
  }

  _getStrikeStage() {
    if (this._isLandscapeSplit()) {
      const right = Math.round(this.width * 0.44);
      const top = 44;
      const bottom = this.height - 10;
      const y = Math.round(top + (bottom - top) * 0.52);
      return {
        left: 0,
        right,
        top,
        bottom,
        playerX: Math.round(right * 0.26),
        enemyX: Math.round(right * 0.74),
        y,
      };
    }
    if (this.width <= 768) {
      const top = 46;
      const bottom = Math.round(this.height * 0.44);
      const y = Math.round(top + (bottom - top) * 0.56);
      return {
        left: 0,
        right: this.width,
        top,
        bottom,
        playerX: Math.round(this.width * 0.24),
        enemyX: Math.round(this.width * 0.76),
        y,
      };
    }
    const y = Math.max(this.horizonY + 54, this.height * 0.27 + 106);
    return {
      left: 0,
      right: this.width,
      top: 56,
      bottom: Math.round(this.height * 0.52),
      playerX: Math.min(this.width * 0.25, 290),
      enemyX: Math.max(this.width * 0.75, this.width - 290),
      y,
    };
  }

  getArenaStage() {
    return {
      mode: this.mode,
      width: this.width,
      height: this.height,
      horizonY: this.horizonY,
      stage: this._getStrikeStage(),
      player: { x: Math.round(this.player.x), y: Math.round(this.player.y) },
      enemy: { x: Math.round(this.enemy.x), y: Math.round(this.enemy.y), alive: this.enemy.alive },
    };
  }

  _getActionBounds() {
    const compact = this.width <= 768 || this.height <= 500;
    const sidePad = this.width < 480 ? 36 : 56;
    const topBound = compact
      ? Math.max(this.height <= 500 ? 74 : 96, this.horizonY + 18)
      : this.horizonY + 54;
    const bottomPad = compact ? 96 : 130;
    const bottomBound = Math.max(topBound + 72, this.height - bottomPad);
    return { sidePad, topBound, bottomBound };
  }

  resize() {
    const tier = this.governor.getTier();
    const rect = this.displayCanvas.getBoundingClientRect();
    this.width = Math.max(320, rect.width || window.innerWidth);
    this.height = Math.max(320, rect.height || window.innerHeight);
    this.horizonY = Math.round(this.height * (this.width <= 768 && this.height > 500 ? 0.29 : 0.44));
    this.dpr = Math.min(tier.dprCap, window.devicePixelRatio || 1);

    const bw = Math.floor(this.width * this.dpr);
    const bh = Math.floor(this.height * this.dpr);

    this.worldCanvas.width = bw;
    this.worldCanvas.height = bh;
    this.worldCtx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

    this.playerCanvas.width = bw;
    this.playerCanvas.height = bh;
    this.playerCtx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

    if (this.textCanvas && this.textCtx) {
      this.textCanvas.width = bw;
      this.textCanvas.height = bh;
      this.textCtx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    }

    const rw = Math.max(160, Math.floor(this.width * tier.reflectionScale));
    const rh = Math.max(120, Math.floor(this.height * tier.reflectionScale));
    this.reflectCanvas.width = rw;
    this.reflectCanvas.height = rh;
    this.emissiveCanvas.width = rw;
    this.emissiveCanvas.height = rh;

    this.postProcess.resize(bw, bh);
    this._anchorPositions();
  }

  _anchorPositions() {
    if (this.mode === 'intro') {
      this.player.x = -80;
      this.player.y = this.height * 0.56;
      this.player.facing = 1;
      this.enemy.x = this.width * 0.84;
      this.enemy.y = this.height * 0.48;
      this.enemy.baseY = this.enemy.y;
      this.enemy.facing = -1;
    } else if (this.mode === 'title' || this.mode === 'overworld') {
      this.player.x = this.width * 0.1;
      this.player.y = this.height * 0.6;
      this.player.facing = 1;
      this.enemy.x = this.width * 0.9;
      this.enemy.y = this.height * 0.54;
      this.enemy.baseY = this.enemy.y;
      this.enemy.facing = -1;
    } else if (this.mode === 'strike') {
      const stage = this._getStrikeStage();
      this.player.x = stage.playerX;
      this.player.y = stage.y + 4;
      this.player.facing = 1;
      this.enemy.x = stage.enemyX;
      this.enemy.y = stage.y;
      this.enemy.baseY = this.enemy.y;
      this.enemy.facing = -1;
    } else {
      const { sidePad, topBound, bottomBound } = this._getActionBounds();
      this.player.x = Math.min(this.width - sidePad, Math.max(sidePad, this.player.x));
      this.player.y = Math.min(bottomBound, Math.max(topBound, this.player.y));
      const enemyPad = this.width < 480 ? 54 : 96;
      this.enemy.x = Math.min(this.width - enemyPad, Math.max(enemyPad, this.enemy.x));
      this.enemy.baseY = Math.min(bottomBound - 40, Math.max(topBound + 24, this.height * 0.48));
    }
    this.playerRig.reset(this.player.x, this.player.y, this.player.facing);
    this.enemyRig.reset(this.enemy.x, this.enemy.y, this.enemy.facing);
  }

  toggleColorGrade() {
    this.colorGradeEnabled = !this.colorGradeEnabled;
    return this.colorGradeEnabled;
  }

  getGraphicsStats() {
    const tier = this.governor.getTier();
    return {
      tier: tier.name,
      fps: Math.round(this.governor.emaFps),
      colorGradeEnabled: this.colorGradeEnabled,
      webgl2: this.postProcess.isWebGL2,
      activeLayers: 12,
      furLayers: tier.furLayers,
      reflectionScale: tier.reflectionScale,
    };
  }

  start() {
    this.lastTime = performance.now();
    const loop = (now) => {
      const rawDt = Math.min(0.05, Math.max(0.001, (now - this.lastTime) / 1000));
      this.lastTime = now;
      const prevTier = this.governor.tierKey;
      this.governor.recordFrame(rawDt);
      if (this.governor.tierKey !== prevTier) {
        this.resize();
      }
      this.update(rawDt);
      this.render();
      this.rafId = requestAnimationFrame(loop);
    };
    this.rafId = requestAnimationFrame(loop);
  }

  setMode(mode) {
    this.mode = mode;
    if (mode !== 'strike') {
      this.player.poweredDown = 0;
    }
    if (mode === 'strike') {
      this.timeScale = 0.16;
      this.projectiles = [];
    } else if (mode === 'action') {
      const { topBound, bottomBound } = this._getActionBounds();
      this.timeScale = 1;
      this.player.x = this.width * 0.24;
      this.player.y = Math.min(bottomBound - 12, Math.max(topBound + 40, this.height * 0.62));
      this.enemy.x = this.width * 0.74;
      this.enemy.y = Math.min(bottomBound - 40, Math.max(topBound + 24, this.height * 0.48));
      this.enemy.baseY = this.enemy.y;
    } else {
      this.timeScale = 1;
      this.projectiles = [];
      this.shards = [];
      this.floaters = [];
      this.beams = [];
      this.particles = [];
      this.rings = [];
      this.decals = [];
      this.freezeTimer = 0;
      this.debuffs = { coursework: 0, morning10am: 0, surpriseQuiz: 0 };
    }
    this._anchorPositions();
  }

  setBasmagaArmed(armed) {
    this.basmagaArmed = Boolean(armed);
  }

  triggerBasmagaFX(blocked) {
    this.basmagaArmed = false;
    const col = blocked ? '#4ff0b0' : '#ff5c8a';
    this._emitRing(this.player.x, this.player.y, 16, 110, col, 0.55);
    this._emitContactParticles(this.player.x, this.player.y, 'spark', 28, col);
    this._addDecal(this.player.x, this.player.y + 38, 86, col, 'plasmaSlick', 2.4);
    this.floaters.push({
      x: this.player.x,
      y: this.player.y - 46,
      text: blocked ? '🎲 البصمجة صدّتها! +10 XP' : '🎲 البصمجة فرقعت!',
      color: col,
      life: 1.4,
      vy: -40,
      scale: 1.05,
    });
  }

  triggerPostponeFX(duration = 4.5) {
    this.freezeTimer = Math.max(this.freezeTimer, duration);
    this._emitRing(this.width * 0.5, this.height * 0.56, 30, Math.max(this.width, this.height) * 0.6, '#9be8ff', 0.85);
    this._addDecal(this.player.x, this.player.y + 32, 220, '#9be8ff', 'frostDecal', duration + 0.5);
    this._emitContactParticles(this.player.x, this.player.y, 'dust', 32, '#c8f2ff');
    this.floaters.push({
      x: this.width * 0.5,
      y: this.height * 0.48,
      text: '❄ تم تأجيل الامتحان! (الوقت متجمّد)',
      color: '#bfefff',
      life: 1.6,
      vy: -28,
      scale: 1.18,
    });
  }

  triggerParentsDuaFX() {
    this.projectiles = [];
    this.debuffs = { coursework: 0, morning10am: 0, surpriseQuiz: 0 };
    this._emitRing(this.player.x, this.player.y, 18, Math.max(this.width, this.height) * 0.55, '#ffd166', 0.95);
    this._addDecal(this.player.x, this.player.y + 34, 180, '#ffd166', 'duaRune', 3.8);
    this._emitContactParticles(this.player.x, this.player.y, 'spark', 46, '#ffd166');
    this.shake = this.reducedMotion ? 0 : 10;
    this.floaters.push({
      x: this.player.x,
      y: this.player.y - 54,
      text: '🤲 دعاء الوالدين أنقذك!!',
      color: '#ffe599',
      life: 1.9,
      vy: -34,
      scale: 1.25,
    });
  }

  getActiveStatus() {
    return {
      freezeTimer: this.freezeTimer,
      basmagaArmed: this.basmagaArmed,
      debuffs: { ...this.debuffs },
    };
  }

  _addDecal(x, y, maxR, color, kind, duration = 2.0) {
    if (this.decals.length >= 24) this.decals.shift();
    this.decals.push({ x, y, r: 10, maxR, color, kind, life: duration, maxLife: duration });
  }

  setProjectileSlow(slowed) {
    this.projectileSlowFactor = slowed ? 0.6 : 1;
  }

  syncPlayerStats({ hp, combo, overdrive }) {
    if (typeof hp === 'number') this.player.hp = hp;
    if (typeof combo === 'number') this.player.combo = combo;
    if (typeof overdrive === 'number') this.player.overdrive = overdrive;
  }

  spawnEnemy({ archetype, color, isBoss, isHighYield, isEcho, label }) {
    this.enemy.archetype = archetype || 'sentinel';
    this.enemy.color = isEcho ? PALETTE.violet : color || PALETTE.cyan;
    this.enemy.isBoss = Boolean(isBoss);
    this.enemy.isHighYield = Boolean(isHighYield);
    this.enemy.isEcho = Boolean(isEcho);
    this.enemy.label = label || 'HOSTILE NODE';
    this.enemy.radius = isBoss ? 58 : isHighYield ? 48 : 42;
    this.enemy.hpPct = 1;
    this.enemy.targetHpPct = 1;
    this.enemy.spawnAnim = 0;
    this.enemy.fireTimer = 1.25;
    this.enemy.shardTimer = 1.0;
    this.enemy.hitFlash = 0;
    this.enemy.alive = true;
    this.player.poweredDown = 0;
    this.projectiles = [];
    this.shards = [];

    if (this.mode === 'strike') {
      const stage = this._getStrikeStage();
      this.enemy.x = stage.enemyX;
      this.enemy.y = stage.y;
      this.enemy.baseY = this.enemy.y;
    } else {
      const { topBound, bottomBound } = this._getActionBounds();
      this.enemy.x = this.width * 0.74;
      this.enemy.y = Math.min(bottomBound - 40, Math.max(topBound + 24, this.height * 0.48));
      this.enemy.baseY = this.enemy.y;
    }
    this.enemyRig.reset(this.enemy.x, this.enemy.y, -1);

    if (this.mode === 'action') {
      this._spawnShard();
      this._spawnShard();
    }
    this._emitRing(this.enemy.x, this.enemy.y, 12, this.enemy.radius * 2.4, this.enemy.color, 0.45);
  }

  triggerDash() {
    if (this.mode !== 'action' || this.player.dashCooldown > 0) return;
    let dx = 0;
    let dy = 0;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) dy -= 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) dy += 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) dx -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) dx += 1;
    if (dx === 0 && dy === 0) {
      dx = this.player.facing;
      dy = 0;
    }
    const len = Math.hypot(dx, dy) || 1;
    this.player.vx = (dx / len) * 780;
    this.player.vy = (dy / len) * 780;
    this.player.facing = this.player.vx >= 0 ? 1 : -1;
    this.player.dashTimer = 0.18;
    this.player.dashCooldown = 0.65;
    this.player.invuln = 0.28;
    // Dashing shakes off sticky أعمال السنة parasite!
    if (this.debuffs.coursework > 0) {
      this.debuffs.coursework = 0;
      this.floaters.push({ x: this.player.x, y: this.player.y - 46, text: 'فكّيت أعمال السنة!', color: '#4ff0b0', life: 1.0, vy: -44, scale: 0.95 });
    }
    this._addDecal(this.player.x, this.player.y + 38, 72, '#9be8ff', 'waterRipple', 1.4);
    this._emitContactParticles(this.player.x, this.player.y + 38, 'water', 16);
    this._emitRing(this.player.x, this.player.y + 20, 12, 68, PALETTE.cyan, 0.3);
    if (this.cb.onDash) this.cb.onDash();
  }

  triggerPlayerAttack({ combo = 1, isCrit = false, xp = 16, damage = 100, killed = true }) {
    this.timeScale = 1;
    this.hitStop = this.reducedMotion ? 0 : 0.045;
    this.shake = this.reducedMotion ? 0 : Math.min(18, 8 + combo * 1.4 + (isCrit ? 5 : 0));
    this.flashCyan = this.reducedMotion ? 0 : 0.22;
    this.enemy.hitFlash = 1;
    this.enemy.targetHpPct = killed ? 0 : Math.max(0.15, this.enemy.targetHpPct - 0.5);

    const beamColor = combo >= 5 ? PALETTE.gold : combo >= 3 ? PALETTE.emerald : PALETTE.cyan;
    this.beams.push({
      x1: this.player.x + 28 * this.player.facing,
      y1: this.player.y - 12,
      x2: this.enemy.x,
      y2: this.enemy.y - 8,
      color: beamColor,
      width: isCrit ? 18 : Math.min(16, 7 + combo * 1.5),
      life: 0.44,
      maxLife: 0.44,
      lightning: combo >= 3,
    });

    this._emitContactParticles(this.enemy.x, this.enemy.y + 10, 'spark', killed ? 42 : 24, beamColor);
    this._emitRing(this.enemy.x, this.enemy.y, 16, this.enemy.radius * 3.4, beamColor, 0.52);

    this.floaters.push({
      x: this.enemy.x,
      y: this.enemy.y - this.enemy.radius - 12,
      text: `${isCrit ? 'CRIT ' : ''}-${damage}`,
      color: isCrit ? PALETTE.gold : PALETTE.white,
      life: 1.05,
      vy: -58,
      scale: isCrit ? 1.25 : 1,
    });
    this.floaters.push({
      x: this.player.x + 12,
      y: this.player.y - 46,
      text: `+${xp} XP`,
      color: PALETTE.emerald,
      life: 1.0,
      vy: -44,
      scale: 0.95,
    });
    if (killed) this.enemy.alive = false;
  }

  triggerEnemyCounter({ echoInjected = false } = {}) {
    this.timeScale = 1;
    this.hitStop = this.reducedMotion ? 0 : 0.055;
    this.shake = this.reducedMotion ? 0 : 14;
    this.flashRed = this.reducedMotion ? 0 : 0.3;
    this.player.hitFlash = 1;
    this.player.invuln = 0.7;

    this.beams.push({
      x1: this.enemy.x,
      y1: this.enemy.y - 8,
      x2: this.player.x,
      y2: this.player.y - 6,
      color: PALETTE.crimson,
      width: 14,
      life: 0.44,
      maxLife: 0.44,
      lightning: true,
    });
    this._emitContactParticles(this.player.x, this.player.y + 8, 'spark', 28, PALETTE.crimson);
    this._emitRing(this.player.x, this.player.y, 12, 92, PALETTE.crimson, 0.45);
    this.floaters.push({ x: this.player.x, y: this.player.y - 42, text: '-1 SHIELD', color: PALETTE.crimson, life: 1.05, vy: -52, scale: 1.1 });
    if (echoInjected) {
      this._emitRing(this.enemy.x, this.enemy.y, 14, 130, PALETTE.violet, 0.75);
      this.floaters.push({ x: this.enemy.x, y: this.enemy.y - this.enemy.radius - 26, text: 'ECHO SPAWNED', color: PALETTE.violet, life: 1.25, vy: -36, scale: 1 });
    }
  }

  /** Power down Vanguard peacefully without any enemy shot when the student reveals/surrenders a question. */
  triggerPlayerSurrender({ echoInjected = false } = {}) {
    this.timeScale = 1;
    this.player.poweredDown = 1;
    this.shake = 0;
    this._emitContactParticles(this.player.x, this.player.y + 6, 'dust', 22, '#9eb0c8');
    this._emitContactParticles(this.player.x, this.player.y + 4, 'spark', 12, '#c47dff');
    this._emitRing(this.player.x, this.player.y, 44, 12, '#9eb0c8', 0.55);
    this.floaters.push({
      x: this.player.x,
      y: this.player.y - 42,
      text: 'SURRENDERED · 0 XP',
      color: '#ffd166',
      life: 1.4,
      vy: -34,
      scale: 1.0,
    });
    if (echoInjected) {
      this.floaters.push({
        x: this.enemy.x,
        y: this.enemy.y - this.enemy.radius - 22,
        text: 'ECHO QUEUED',
        color: PALETTE.violet,
        life: 1.35,
        vy: -32,
        scale: 0.95,
      });
    }
  }

  setVirtualMove(dx, dy) {
    this.virtualMove = { dx, dy };
  }

  _onKeyDown(e) {
    if (e.target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName)) return;
    this.keys.add(e.code);
    if (this.mode === 'action') {
      if (e.code === 'Space' || e.code === 'ShiftLeft' || e.code === 'ShiftRight') {
        e.preventDefault();
        this.triggerDash();
      } else if (e.code === 'KeyE') {
        e.preventDefault();
        if (this.cb.onEngage) this.cb.onEngage();
      }
    }
  }

  _onKeyUp(e) {
    this.keys.delete(e.code);
  }

  _onPointerDown(e) {
    if (this.mode !== 'action') return;
    const rect = this.displayCanvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    if (Math.hypot(x - this.enemy.x, y - this.enemy.y) <= this.enemy.radius + 36) {
      if (this.cb.onEngage) this.cb.onEngage();
      return;
    }
    this.pointerActive = true;
    this.pointerTarget = { x, y };
  }

  _onPointerMove(e) {
    if (!this.pointerActive || this.mode !== 'action') return;
    const rect = this.displayCanvas.getBoundingClientRect();
    this.pointerTarget = { x: e.clientX - rect.left, y: e.clientY - rect.top };
  }

  _spawnShard() {
    if (this.shards.length >= 6) return;
    const { sidePad, topBound, bottomBound } = this._getActionBounds();
    const minX = Math.max(48, sidePad + 12);
    const maxX = Math.max(minX + 80, this.width - minX);
    const minY = topBound + 14;
    const maxY = Math.max(minY + 48, bottomBound - 18);
    this.shards.push({
      x: minX + Math.random() * (maxX - minX),
      y: minY + Math.random() * (maxY - minY),
      phase: Math.random() * Math.PI * 2,
      life: 14,
    });
  }

  _spawnEnemyProjectile() {
    const def = pickWeightedMissile(this.enemy.isBoss);
    const a = Math.atan2(this.player.y - this.enemy.y, this.player.x - this.enemy.x);
    const spd = def.speed * this.projectileSlowFactor;

    if (def.behavior === 'skydrop') {
      // الميدتيرم المفاجئ: telegraphed target ring on player's position
      const tx = Math.max(80, Math.min(this.width - 80, this.player.x + (Math.random() - 0.5) * 90));
      const ty = Math.max(this.horizonY + 70, Math.min(this.height - 140, this.player.y + (Math.random() - 0.5) * 60));
      this.projectiles.push({
        id: def.id,
        ar: def.ar,
        behavior: def.behavior,
        x: tx,
        y: ty,
        vx: 0,
        vy: 0,
        radius: def.radius,
        color: def.color,
        life: def.telegraphSec + 0.25,
        age: 0,
        telegraphSec: def.telegraphSec,
        impacted: false,
      });
      return;
    }

    this.projectiles.push({
      id: def.id,
      ar: def.ar,
      behavior: def.behavior,
      x: this.enemy.x,
      y: this.enemy.y - 6,
      vx: Math.cos(a) * spd,
      vy: Math.sin(a) * spd,
      radius: def.radius,
      color: def.color,
      life: def.behavior === 'homing' ? 5.2 : def.behavior === 'moody' ? 4.2 : 6.0,
      age: 0,
      phase: Math.random() * Math.PI * 2,
      flipped: false,
    });
  }

  /** Layer 8: 3D gravity-arcing particles (water droplets, dust puffs, bouncing sparks). */
  _emitContactParticles(x, y, kind = 'spark', count = 12, overrideColor = null) {
    const actual = this.reducedMotion ? Math.min(8, count) : count;
    for (let i = 0; i < actual; i += 1) {
      const a = Math.random() * Math.PI * 2;
      const spd = kind === 'spark' ? 90 + Math.random() * 240 : 40 + Math.random() * 110;
      const color = overrideColor || (kind === 'water' ? '#9be8ff' : kind === 'dust' ? '#b8a596' : PALETTE.gold);
      this.particles.push({
        x,
        y,
        z: 4 + Math.random() * 10,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd * 0.45,
        vz: kind === 'spark' ? 140 + Math.random() * 190 : 80 + Math.random() * 90,
        size: kind === 'dust' ? 3.5 + Math.random() * 5 : 2 + Math.random() * 4.2,
        color,
        kind,
        life: kind === 'spark' ? 0.55 + Math.random() * 0.45 : 0.38 + Math.random() * 0.35,
        maxLife: 1.0,
      });
    }
  }

  _emitRing(x, y, rStart, rEnd, color, duration) {
    this.rings.push({ x, y, r: rStart, rStart, rEnd, color, life: duration, maxLife: duration });
  }

  update(rawDt) {
    if (this.hitStop > 0) {
      this.hitStop = Math.max(0, this.hitStop - rawDt);
      return;
    }

    const dt = rawDt * (this.reducedMotion ? 0.55 : 1) * this.timeScale;
    this.time += rawDt;
    this.flashRed = Math.max(0, this.flashRed - rawDt * 1.4);
    this.flashCyan = Math.max(0, this.flashCyan - rawDt * 1.4);
    this.enemy.hitFlash = Math.max(0, this.enemy.hitFlash - rawDt * 3.8);
    this.player.hitFlash = Math.max(0, this.player.hitFlash - rawDt * 3.5);
    this.enemy.spawnAnim = Math.min(1, this.enemy.spawnAnim + rawDt * 3.2);
    this.enemy.hpPct += (this.enemy.targetHpPct - this.enemy.hpPct) * Math.min(1, rawDt * 9);

    if (this.shake > 0) {
      this.shake = Math.max(0, this.shake - rawDt * 38);
      this.shakeX = (Math.random() - 0.5) * this.shake;
      this.shakeY = (Math.random() - 0.5) * this.shake;
    } else {
      this.shakeX = 0;
      this.shakeY = 0;
    }

    if (this.mode === 'intro') {
      const targetX = this.width * 0.24;
      const dx = targetX - this.player.x;
      this.player.vx = dx * 3.8;
      this.player.vy = Math.cos(this.time * 3.0) * 18;
      this.player.x += this.player.vx * rawDt;
      this.player.y = this.height * 0.56 + Math.sin(this.time * 2.2) * 10;
      if (Math.abs(this.player.vx) > 90 && Math.random() < 0.65) {
        this._emitContactParticles(this.player.x - 28, this.player.y + 4, 'spark', 2, PALETTE.cyan);
      }
      this.enemy.y = this.height * 0.5 + Math.cos(this.time * 1.4) * 10;
      this.playerRig.update(rawDt, this.player.x, this.player.y, this.player.vx, 0, 1);
      this.enemyRig.update(rawDt, this.enemy.x, this.enemy.y, 0, 0, -1);
    } else if (this.mode === 'title' || this.mode === 'overworld') {
      this.player.y = this.height * 0.6 + Math.sin(this.time * 1.4) * 7;
      this.enemy.y = this.height * 0.54 + Math.cos(this.time * 1.1) * 8;
      this.player.vx = 0;
      this.player.vy = 0;
      this.playerRig.update(rawDt, this.player.x, this.player.y, 0, 0, 1);
      this.enemyRig.update(rawDt, this.enemy.x, this.enemy.y, 0, 0, -1);
    } else if (this.mode === 'action') {
      this._updateActionMode(dt, rawDt);
    } else if (this.mode === 'strike') {
      // Calm gentle hover during questions so visuals support focus without distraction
      const stage = this._getStrikeStage();
      this.enemy.y = this.enemy.baseY + Math.sin(this.time * 1.4) * 3.5;
      this.player.y += (stage.y + 4 - this.player.y) * Math.min(1, rawDt * 4);
      this.player.vx *= 0.88;
      this.player.vy *= 0.88;
      this.playerRig.update(rawDt, this.player.x, this.player.y, 0, 0, 1);
      this.enemyRig.update(rawDt, this.enemy.x, this.enemy.y, 0, 0, -1);
    }

    // Update 3D gravity particles with floor bounce
    const gravity = 560;
    this.particles = this.particles.filter((p) => {
      p.life -= rawDt;
      p.vz -= gravity * rawDt;
      p.x += p.vx * rawDt;
      p.y += p.vy * rawDt;
      p.z += p.vz * rawDt;
      if (p.z < 0) {
        p.z = 0;
        p.vz *= p.kind === 'spark' ? -0.45 : -0.18;
        p.vx *= 0.72;
        p.vy *= 0.72;
      }
      return p.life > 0;
    });

    this.beams = this.beams.filter((b) => { b.life -= rawDt; return b.life > 0; });
    this.decals = this.decals.filter((d) => {
      d.life -= rawDt;
      const t = 1 - Math.max(0, d.life / d.maxLife);
      d.r = d.kind === 'waterRipple' ? 14 + t * (d.maxR - 14) : d.maxR * (0.4 + Math.min(1, t * 3.5) * 0.6);
      return d.life > 0;
    });
    this.rings = this.rings.filter((r) => {
      r.life -= rawDt;
      const t = 1 - Math.max(0, r.life / r.maxLife);
      r.r = r.rStart + (r.rEnd - r.rStart) * (1 - Math.pow(1 - t, 3));
      return r.life > 0;
    });
    this.floaters = this.floaters.filter((f) => {
      f.life -= rawDt;
      f.y += f.vy * rawDt;
      f.vy *= 0.96;
      return f.life > 0;
    });
  }

  _updateActionMode(dt, rawDt) {
    const p = this.player;
    p.dashCooldown = Math.max(0, p.dashCooldown - rawDt);
    p.invuln = Math.max(0, p.invuln - rawDt);
    this.freezeTimer = Math.max(0, this.freezeTimer - rawDt);
    const frozen = this.freezeTimer > 0;

    // Tick debuffs
    this.debuffs.morning10am = Math.max(0, this.debuffs.morning10am - rawDt);
    this.debuffs.surpriseQuiz = Math.max(0, this.debuffs.surpriseQuiz - rawDt);
    if (this.debuffs.coursework > 0) {
      this.debuffs.coursework = Math.max(0, this.debuffs.coursework - rawDt);
      if (this.cb.onCourseworkTick) this.cb.onCourseworkTick(rawDt);
    }

    if (p.dashTimer > 0) {
      p.dashTimer -= rawDt;
    } else if (this.debuffs.surpriseQuiz > 0) {
      // كويز مفاجئ temporary stun
      p.vx *= 0.72;
      p.vy *= 0.72;
    } else {
      let mx = 0;
      let my = 0;
      if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) my -= 1;
      if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) my += 1;
      if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) mx -= 1;
      if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) mx += 1;

      if (this.virtualMove && (Math.abs(this.virtualMove.dx) > 0.08 || Math.abs(this.virtualMove.dy) > 0.08)) {
        mx = this.virtualMove.dx;
        my = this.virtualMove.dy;
      } else if (mx === 0 && my === 0 && this.pointerTarget) {
        const dx = this.pointerTarget.x - p.x;
        const dy = this.pointerTarget.y - p.y;
        const dist = Math.hypot(dx, dy);
        if (dist > 14) { mx = dx / dist; my = dy / dist; }
      }

      const len = Math.hypot(mx, my);
      const slowMul = this.debuffs.morning10am > 0 ? 0.45 : 1.0;
      const speed = 330 * slowMul;
      if (len > 0) {
        p.vx += ((mx / len) * speed - p.vx) * Math.min(1, rawDt * 12);
        p.vy += ((my / len) * speed - p.vy) * Math.min(1, rawDt * 12);
      } else {
        p.vx *= Math.pow(0.05, rawDt);
        p.vy *= Math.pow(0.05, rawDt);
      }
    }

    const { sidePad, topBound, bottomBound } = this._getActionBounds();
    p.x = Math.min(this.width - sidePad, Math.max(sidePad, p.x + p.vx * rawDt));
    p.y = Math.min(bottomBound, Math.max(topBound, p.y + p.vy * rawDt));
    if (Math.abs(p.vx) > 20) p.facing = p.vx >= 0 ? 1 : -1;

    // Gentle wake ripples behind flying spacecraft over the ocean
    this.rippleTimer -= rawDt;
    if (this.rippleTimer <= 0 && Math.hypot(p.vx, p.vy) > 120) {
      this._addDecal(p.x - p.facing * 20, p.y + 38, 46, 'rgba(155,232,255,0.6)', 'waterRipple', 0.9);
      this.rippleTimer = 0.28;
    }

    this.playerRig.update(rawDt, p.x, p.y, p.vx, p.vy, p.facing);

    if (this.enemy.alive) {
      if (!frozen) {
        const prevEx = this.enemy.x;
        const enemyPad = this.width < 480 ? 54 : 88;
        const rawEx = this.width * 0.68 + Math.sin(this.time * 0.72) * Math.min(170, this.width * 0.13);
        this.enemy.x = Math.min(this.width - enemyPad, Math.max(enemyPad, rawEx));
        this.enemy.y = Math.min(bottomBound - 24, Math.max(topBound + 12, this.enemy.baseY + Math.cos(this.time * 1.15) * (this.height < 460 ? 16 : 26)));
        this.enemy.vx = (this.enemy.x - prevEx) / rawDt;
        this.enemy.facing = this.enemy.x >= p.x ? -1 : 1;
        this.enemyRig.update(rawDt, this.enemy.x, this.enemy.y, this.enemy.vx, 0, this.enemy.facing);

        this.enemy.fireTimer -= dt;
        if (this.enemy.fireTimer <= 0) {
          this._spawnEnemyProjectile();
          this.enemy.fireTimer = this.enemy.isBoss ? 1.85 : 2.35;
        }
      }

      this.enemy.shardTimer -= dt;
      if (this.enemy.shardTimer <= 0) {
        this._spawnShard();
        this.enemy.shardTimer = 2.6;
      }

      if (Math.hypot(p.x - this.enemy.x, p.y - this.enemy.y) < this.enemy.radius + p.radius + 14) {
        if (this.cb.onEngage) this.cb.onEngage();
      }
    }

    this.projectiles = this.projectiles.filter((proj) => {
      if (frozen) return true; // Freeze missiles in mid-air during تأجيل الامتحان!
      proj.life -= dt;
      proj.age = (proj.age || 0) + dt;

      if (proj.behavior === 'skydrop') {
        if (!proj.impacted && proj.age >= proj.telegraphSec) {
          proj.impacted = true;
          this._emitRing(proj.x, proj.y, 12, proj.radius * 2.2, proj.color, 0.48);
          this._addDecal(proj.x, proj.y + 18, 95, proj.color, 'plasmaSlick', 2.6);
          this._emitContactParticles(proj.x, proj.y, 'water', 22, '#9be8ff');
          if (Math.hypot(proj.x - p.x, proj.y - p.y) < proj.radius + p.radius - 6 && p.invuln <= 0) {
            this._handleMissileHit(proj);
          }
          return false;
        }
        return proj.life > 0;
      }

      if (proj.behavior === 'homing') {
        const targetA = Math.atan2(p.y - proj.y, p.x - proj.x);
        const spd = Math.hypot(proj.vx, proj.vy) || 155;
        const curA = Math.atan2(proj.vy, proj.vx);
        let diff = targetA - curA;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        const nextA = curA + Math.max(-dt * 2.1, Math.min(dt * 2.1, diff));
        proj.vx = Math.cos(nextA) * spd;
        proj.vy = Math.sin(nextA) * spd;
      } else if (proj.behavior === 'zigzag') {
        const perp = Math.atan2(proj.vy, proj.vx) + Math.PI / 2;
        const wob = Math.sin(proj.age * 11 + (proj.phase || 0)) * 210;
        proj.x += Math.cos(perp) * wob * dt;
        proj.y += Math.sin(perp) * wob * dt;
      } else if (proj.behavior === 'moody' && !proj.flipped && proj.age > 1.35) {
        proj.flipped = true;
        proj.vx *= -1.15;
        proj.vy *= -1.15;
        this._emitRing(proj.x, proj.y, 10, 120, proj.color, 0.5);
        this.floaters.push({ x: proj.x, y: proj.y - 18, text: 'سؤال لفة!', color: proj.color, life: 0.9, vy: -32, scale: 0.9 });
      }

      proj.x += proj.vx * dt;
      proj.y += proj.vy * dt;
      if (proj.x < -50 || proj.x > this.width + 50 || proj.y < -50 || proj.y > this.height + 50) return false;

      if (p.invuln <= 0 && Math.hypot(proj.x - p.x, proj.y - p.y) < proj.radius + p.radius - 2) {
        this._handleMissileHit(proj);
        return false;
      }
      return proj.life > 0;
    });

    this.shards = this.shards.filter((sh) => {
      sh.life -= rawDt;
      const dx = p.x - sh.x;
      const dy = p.y - sh.y;
      const d = Math.hypot(dx, dy);
      if (d < 150 && d > 1) {
        const pull = (1 - d / 150) * 420;
        sh.x += (dx / d) * pull * rawDt;
        sh.y += (dy / d) * pull * rawDt;
      }
      if (d < p.radius + 20) {
        this._emitContactParticles(sh.x, sh.y, 'spark', 12, PALETTE.gold);
        this.floaters.push({ x: sh.x, y: sh.y - 18, text: '+SHARD', color: PALETTE.gold, life: 0.75, vy: -46, scale: 0.9 });
        if (this.cb.onShardPickup) this.cb.onShardPickup();
        return false;
      }
      return sh.life > 0;
    });
  }

  _handleMissileHit(proj) {
    const p = this.player;
    p.invuln = 0.85;
    p.hitFlash = 0.8;
    this.shake = this.reducedMotion ? 0 : 8;
    this._addDecal(proj.x, proj.y + 30, 68, proj.color, proj.id === 'morning10am' ? 'frostDecal' : 'plasmaSlick', 2.2);
    this._emitContactParticles(p.x, p.y, 'spark', 16, proj.color);

    const outcome = this.cb.onMissileHit ? this.cb.onMissileHit(proj.id) : null;
    if (outcome && outcome.basmaga && outcome.basmaga.triggered) {
      this.triggerBasmagaFX(outcome.basmaga.blocked);
      if (outcome.basmaga.blocked) return;
    }

    if (proj.id === 'coursework') {
      this.debuffs.coursework = 6.0;
      this.floaters.push({ x: p.x, y: p.y - 42, text: '📝 أعمال السنة! (اعمل Dash)', color: proj.color, life: 1.2, vy: -38, scale: 0.96 });
    } else if (proj.id === 'morning10am') {
      this.debuffs.morning10am = 4.5;
      this.floaters.push({ x: p.x, y: p.y - 42, text: '🕙 بطء 10 الصبح!', color: proj.color, life: 1.2, vy: -38, scale: 0.96 });
    } else if (proj.id === 'surpriseQuiz') {
      this.debuffs.surpriseQuiz = 1.25;
      this.floaters.push({ x: p.x, y: p.y - 42, text: '⚡ كويز مفاجئ!', color: proj.color, life: 1.2, vy: -38, scale: 0.96 });
    } else if (proj.id === 'summerFees') {
      this.floaters.push({ x: p.x, y: p.y - 44, text: '💸 مصاريف السمر كورس!', color: proj.color, life: 1.35, vy: -42, scale: 1.05 });
    } else if (proj.id === 'gradeF') {
      this.flashRed = 0.35;
      this.floaters.push({ x: p.x, y: p.y - 44, text: '💀 شلت المادة (F)!', color: proj.color, life: 1.4, vy: -42, scale: 1.15 });
    } else {
      this.flashRed = 0.2;
      this.floaters.push({ x: p.x, y: p.y - 38, text: proj.ar || 'HIT!', color: proj.color, life: 0.9, vy: -40, scale: 0.95 });
    }

    if (outcome && outcome.duaRescued) {
      this.triggerParentsDuaFX();
    }
  }

  render() {
    const tier = this.governor.getTier();
    const wCtx = this.worldCtx;
    const pCtx = this.playerCtx;

    wCtx.save();
    wCtx.clearRect(0, 0, this.width, this.height);
    wCtx.translate(this.shakeX, this.shakeY);

    // Note: Layers 1, 5, 7 (HDRI space, ringed planet, starfield, volumetric rays & obsidian wet deck reflections)
    // are rendered per-pixel at native 4K/8K resolution inside WebGLPostProcess.js!
    // Here we composite transparent-background dynamic entities cleanly on top:

    // Ocean surface decals (ripples, scorch slicks, frost mist, golden sanctuary rune)
    for (const d of this.decals) {
      const a = Math.max(0, d.life / d.maxLife);
      wCtx.save();
      wCtx.translate(d.x, d.y);
      wCtx.scale(1, 0.34);
      if (d.kind === 'waterRipple') {
        wCtx.strokeStyle = d.color;
        wCtx.globalAlpha = a * 0.6;
        wCtx.lineWidth = 2.4;
        wCtx.beginPath();
        wCtx.arc(0, 0, d.r, 0, Math.PI * 2);
        wCtx.stroke();
      } else if (d.kind === 'duaRune') {
        wCtx.strokeStyle = '#ffd166';
        wCtx.globalAlpha = a * 0.85;
        wCtx.lineWidth = 4;
        wCtx.beginPath();
        wCtx.arc(0, 0, d.r, 0, Math.PI * 2);
        wCtx.stroke();
        wCtx.lineWidth = 2;
        wCtx.beginPath();
        wCtx.arc(0, 0, d.r * 0.68, 0, Math.PI * 2);
        wCtx.stroke();
      } else {
        const dg = wCtx.createRadialGradient(0, 0, 2, 0, 0, d.r);
        dg.addColorStop(0, d.color);
        dg.addColorStop(1, 'rgba(0,0,0,0)');
        wCtx.globalAlpha = a * (d.kind === 'frostDecal' ? 0.38 : 0.45);
        wCtx.fillStyle = dg;
        wCtx.beginPath();
        wCtx.arc(0, 0, d.r, 0, Math.PI * 2);
        wCtx.fill();
      }
      wCtx.restore();
    }

    // Layer 6: Sun-projected directional soft shadows & contact AO beneath hovering craft
    this._drawSoftShadowsAndAO(wCtx, tier);

    // Layer 7 (Dynamic): Wet-deck mirror glow directly underneath active spacecraft & shards
    this._drawDynamicFloorBounce(wCtx);

    // Strike targeting tether
    if (this.mode === 'strike' && this.enemy.alive) {
      wCtx.save();
      wCtx.strokeStyle = this.enemy.isEcho ? PALETTE.violet : PALETTE.cyan;
      wCtx.lineWidth = 2.2;
      wCtx.setLineDash([12, 9]);
      wCtx.lineDashOffset = -this.time * 68;
      wCtx.beginPath();
      wCtx.moveTo(this.player.x, this.player.y);
      wCtx.lineTo(this.enemy.x, this.enemy.y);
      wCtx.stroke();
      wCtx.restore();
    }

    // Collectible Synapse Shards
    for (const sh of this.shards) this._drawShard(wCtx, sh);

    // Layer 2, 3, 4: Enemy spacecraft/missiles (PBR + HDRI sheen + layered plumes)
    if (this.enemy.alive || this.enemy.hitFlash > 0.05) {
      this._drawEnemy(wCtx, tier);
    }

    // 9 Egyptian University Missiles with distinct silhouettes, telegraphs & Arabic labels
    for (const proj of this.projectiles) {
      wCtx.save();
      if (proj.behavior === 'skydrop') {
        const pct = Math.min(1, (proj.age || 0) / Math.max(0.1, proj.telegraphSec || 1));
        wCtx.strokeStyle = proj.color;
        wCtx.lineWidth = 3;
        wCtx.globalAlpha = 0.45 + pct * 0.55;
        wCtx.beginPath();
        wCtx.ellipse(proj.x, proj.y, proj.radius, proj.radius * 0.58, 0, 0, Math.PI * 2);
        wCtx.stroke();
        wCtx.beginPath();
        wCtx.ellipse(proj.x, proj.y, proj.radius * pct, proj.radius * 0.58 * pct, 0, 0, Math.PI * 2);
        wCtx.fillStyle = `${proj.color}38`;
        wCtx.fill();
      } else {
        const ang = Math.atan2(proj.vy, proj.vx);
        wCtx.translate(proj.x, proj.y);
        wCtx.rotate(ang);
        wCtx.fillStyle = proj.color;
        wCtx.shadowColor = proj.color;
        wCtx.shadowBlur = 14;
        wCtx.beginPath();
        wCtx.moveTo(proj.radius + 6, 0);
        wCtx.lineTo(-proj.radius, -proj.radius * 0.65);
        wCtx.lineTo(-proj.radius * 0.6, 0);
        wCtx.lineTo(-proj.radius, proj.radius * 0.65);
        wCtx.closePath();
        wCtx.fill();
        wCtx.fillStyle = PALETTE.white;
        wCtx.beginPath();
        wCtx.arc(2, 0, proj.radius * 0.34, 0, Math.PI * 2);
        wCtx.fill();
        wCtx.rotate(-ang);
      }
      wCtx.restore();
    }
    for (const r of this.rings) {
      const a = Math.max(0, r.life / r.maxLife);
      wCtx.save();
      wCtx.strokeStyle = r.color;
      wCtx.globalAlpha = a * 0.85;
      wCtx.lineWidth = 2.5 + a * 3;
      wCtx.beginPath();
      wCtx.arc(r.x, r.y, r.r, 0, Math.PI * 2);
      wCtx.stroke();
      wCtx.restore();
    }
    for (const b of this.beams) this._drawBeam(wCtx, b);

    // Layer 8: 3D Gravity Contact Particles (water splashes, dust, bouncing sparks)
    this._drawParticles(wCtx);

    if (this.flashRed > 0) {
      wCtx.fillStyle = `rgba(255, 62, 102, ${this.flashRed})`;
      wCtx.fillRect(0, 0, this.width, this.height);
    }
    if (this.flashCyan > 0) {
      wCtx.fillStyle = `rgba(56, 232, 255, ${this.flashCyan * 0.42})`;
      wCtx.fillRect(0, 0, this.width, this.height);
    }
    wCtx.restore();

    // Render crisp unblurred, unshaken text labels on dedicated #text-overlay-canvas!
    this._renderCrispTextOverlay();

    // Render crisp unblurred Player Vanguard into separate layer (stays razor-sharp during Motion Blur!)
    pCtx.save();
    pCtx.clearRect(0, 0, this.width, this.height);
    pCtx.translate(this.shakeX, this.shakeY);
    this._drawPlayer(pCtx, tier);
    pCtx.restore();

    // Layer 11 & 12: Gentle Dash-Only Velocity Motion Blur + 4K GLSL Orbital World + ACES Color Grade
    const speed = Math.hypot(this.player.vx, this.player.vy);
    const dashBlend = (this.mode === 'action' || this.mode === 'intro') && speed > 360
      ? Math.min(1, (speed - 360) / 420)
      : 0;
    const vx = dashBlend > 0 ? Math.max(-0.0052, Math.min(0.0052, (this.player.vx / Math.max(1, speed)) * dashBlend * 0.0052)) : 0;
    const vy = dashBlend > 0 ? Math.max(-0.0032, Math.min(0.0032, (this.player.vy / Math.max(1, speed)) * dashBlend * 0.0032)) : 0;

    const camShiftX = (this.player.x / this.width - 0.5) * 0.6;
    const camShiftY = (this.player.y / this.height - 0.5) * 0.3;

    this.postProcess.render({
      worldCanvas: this.worldCanvas,
      playerCanvas: this.playerCanvas,
      vx,
      vy,
      gradeEnabled: this.colorGradeEnabled,
      time: this.time,
      grainStrength: tier.grain,
      reducedMotion: this.reducedMotion,
      horizon: this.horizonY / this.height,
      cameraShiftX: camShiftX,
      cameraShiftY: camShiftY,
      strikeDim: this.mode === 'strike' ? 1.0 : 0.0,
      freezeAmt: Math.min(1, this.freezeTimer / 1.0),
    });
  }

  /** Subtle dynamic colored light reflection bouncing off the wet obsidian deck below active craft & shards. */
  _drawDynamicFloorBounce(ctx) {
    const drawBounce = (x, y, rx, ry, color, alpha) => {
      const g = ctx.createRadialGradient(x, y, 2, x, y, rx);
      g.addColorStop(0, color);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    };

    if (this.player.poweredDown < 0.4) {
      drawBounce(this.player.x, this.player.y + 42, 68, 22, PALETTE.cyan, 0.24);
    }
    if (this.enemy.alive) {
      drawBounce(this.enemy.x, this.enemy.y + 46, this.enemy.isBoss ? 96 : 74, 26, this.enemy.color, 0.26);
    }
    for (const sh of this.shards) {
      drawBounce(sh.x, sh.y + 24, 34, 12, PALETTE.gold, 0.22);
    }
  }

  _drawHdriSky(ctx) {
    const g = ctx.createLinearGradient(0, 0, 0, this.horizonY + 26);
    g.addColorStop(0, rgbCss(this.sky.zenith));
    g.addColorStop(0.55, rgbCss(this.sky.midSky));
    g.addColorStop(1, rgbCss(this.sky.horizon));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, this.width, this.horizonY + 26);

    // Procedural HDRI sun disk + Mie atmospheric halo
    const sunX = this.width * 0.52;
    const sunY = this.horizonY - 56;
    const halo = ctx.createRadialGradient(sunX, sunY, 10, sunX, sunY, this.width * 0.36);
    halo.addColorStop(0, 'rgba(255, 238, 198, 0.96)');
    halo.addColorStop(0.11, 'rgba(255, 190, 122, 0.52)');
    halo.addColorStop(0.42, 'rgba(218, 122, 86, 0.16)');
    halo.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = halo;
    ctx.fillRect(0, 0, this.width, this.horizonY + 80);

    // Crisp sun core floating above horizon line
    ctx.fillStyle = 'rgba(255, 246, 222, 0.92)';
    ctx.beginPath();
    ctx.arc(sunX, sunY, 26, 0, Math.PI * 2);
    ctx.fill();

    // Atmospheric horizon fog band
    const fog = ctx.createLinearGradient(0, this.horizonY - 40, 0, this.horizonY + 75);
    fog.addColorStop(0, 'rgba(208, 128, 86, 0)');
    fog.addColorStop(0.5, this.sky.fogCss);
    fog.addColorStop(1, 'rgba(18, 28, 54, 0)');
    ctx.fillStyle = fog;
    ctx.fillRect(0, this.horizonY - 40, this.width, 115);
  }

  _drawProceduralFloor(ctx) {
    ctx.save();
    if (this.groundPattern) {
      ctx.fillStyle = this.groundPattern;
    } else {
      ctx.fillStyle = '#141d34';
    }
    ctx.fillRect(0, this.horizonY, this.width, this.height - this.horizonY);

    // Atmospheric distance fade into horizon fog so floor blends seamlessly with HDRI sky
    const depth = ctx.createLinearGradient(0, this.horizonY, 0, this.height);
    depth.addColorStop(0, 'rgba(164, 108, 92, 0.36)');
    depth.addColorStop(0.28, 'rgba(22, 34, 62, 0.22)');
    depth.addColorStop(1, 'rgba(8, 14, 28, 0.48)');
    ctx.fillStyle = depth;
    ctx.fillRect(0, this.horizonY, this.width, this.height - this.horizonY);

    // Subtle perspective grid seams
    ctx.strokeStyle = 'rgba(104, 178, 255, 0.12)';
    ctx.lineWidth = 1;
    const vanishX = this.width * 0.52;
    ctx.beginPath();
    for (let i = -8; i <= 8; i += 1) {
      ctx.moveTo(vanishX + i * 48, this.horizonY);
      ctx.lineTo(vanishX + i * 190, this.height);
    }
    ctx.stroke();
    ctx.restore();
  }

  _drawCitadelTowers(ctx, forEmissiveOnly) {
    for (const t of TOWERS) {
      const x = Math.round(t.u * this.width);
      const w = Math.max(40, Math.round(t.w * this.width));
      const h = Math.round(t.h * this.height);
      const topY = this.horizonY - h + 8;

      if (!forEmissiveOnly) {
        const bodyPbr = computePbrColor({
          albedo: [34, 46, 72],
          metalness: 0.72,
          roughness: 0.34,
          normal: { x: -0.45, y: -0.35, z: 0.8 },
          sky: this.sky,
        });
        ctx.fillStyle = rgbCss(bodyPbr);
        ctx.fillRect(x, topY, w, h);

        // Rim-lit metallic edge catching HDRI sun
        ctx.fillStyle = 'rgba(255, 206, 152, 0.32)';
        ctx.fillRect(x + w - 3, topY, 3, h);
      }

      // Layer 10: Self-lit windows & neon signs
      ctx.fillStyle = t.neon;
      const rows = Math.max(3, Math.floor(h / 26));
      for (let r = 1; r < rows; r += 1) {
        const wy = topY + r * 22;
        if (((r * 17 + t.seed) % 3) !== 0) {
          ctx.globalAlpha = forEmissiveOnly ? 0.9 : 0.72;
          ctx.fillRect(x + 8, wy, w - 16, 4);
        }
      }
      ctx.globalAlpha = 1;
      ctx.font = '800 11px system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = t.neon;
      ctx.fillText(t.label, x + w / 2, topY + 16);
    }
  }

  /** Layer 7: Ray-traced planar mirror reflection on wet ground with animated wave distortion & Fresnel. */
  _drawPlanarReflections(ctx, tier) {
    const rw = this.reflectCanvas.width;
    const rh = this.reflectCanvas.height;
    const rCtx = this.reflectCtx;
    const sx = rw / this.width;
    const sy = rh / this.height;

    rCtx.save();
    rCtx.clearRect(0, 0, rw, rh);
    rCtx.scale(sx, sy);

    // Inverted reflection of towers & neon glow onto wet floor plane
    rCtx.translate(0, this.horizonY * 2);
    rCtx.scale(1, -1);
    for (const t of TOWERS) {
      const x = t.u * this.width;
      const w = Math.max(40, t.w * this.width);
      const h = t.h * this.height;
      const topY = this.horizonY - h + 8;
      rCtx.fillStyle = t.neon;
      rCtx.globalAlpha = 0.24;
      rCtx.fillRect(x + 4, topY, w - 8, h);
    }
    // Reflected sun column
    rCtx.globalAlpha = 0.28;
    const sunG = rCtx.createLinearGradient(0, 0, 0, this.horizonY);
    sunG.addColorStop(0, 'rgba(255, 198, 128, 0)');
    sunG.addColorStop(1, 'rgba(255, 212, 152, 0.85)');
    rCtx.fillStyle = sunG;
    rCtx.fillRect(this.width * 0.44, 0, this.width * 0.16, this.horizonY);
    rCtx.restore();

    // Reflected silhouettes of Vanguard & Enemy directly beneath feet
    rCtx.save();
    rCtx.scale(sx, sy);
    rCtx.fillStyle = 'rgba(56, 232, 255, 0.28)';
    rCtx.beginPath();
    rCtx.ellipse(this.player.x, this.player.y + 72, 28, 16, 0, 0, Math.PI * 2);
    rCtx.fill();
    if (this.enemy.alive) {
      rCtx.fillStyle = this.enemy.isEcho ? 'rgba(196, 125, 255, 0.3)' : `${this.enemy.color}48`;
      rCtx.beginPath();
      rCtx.ellipse(this.enemy.x, this.enemy.y + 88, 42, 22, 0, 0, Math.PI * 2);
      rCtx.fill();
    }
    rCtx.restore();

    // Mask reflection by procedural rain puddle map (wet zones = mirror, dry basalt = matte)
    if (this.puddlePattern) {
      rCtx.save();
      rCtx.globalCompositeOperation = 'destination-in';
      rCtx.fillStyle = this.puddlePattern;
      rCtx.fillRect(0, 0, rw, rh);
      rCtx.restore();
    }

    // Blit wave-rippled scanlines modulated by Schlick Fresnel across wet floor
    ctx.save();
    const strips = tier.name === 'ULTRA' ? 22 : 14;
    const floorH = this.height - this.horizonY;
    for (let i = 0; i < strips; i += 1) {
      const t = i / strips;
      const sy0 = Math.floor((this.horizonY / this.height) * rh + t * (rh - (this.horizonY / this.height) * rh));
      const sh0 = Math.max(1, Math.ceil((rh - (this.horizonY / this.height) * rh) / strips));
      const dy0 = this.horizonY + t * floorH;
      const dh0 = floorH / strips + 1;
      const wave = this.reducedMotion ? 0 : Math.sin(this.time * 3.8 + i * 0.9) * (1.8 + t * 5.2);
      // Schlick Fresnel: grazing angles near horizon reflect strongest
      const fresnel = 0.22 + 0.56 * Math.pow(1 - t, 2.6);
      ctx.globalAlpha = fresnel;
      ctx.drawImage(this.reflectCanvas, 0, sy0, rw, sh0, wave, dy0, this.width, dh0);
    }
    ctx.restore();
  }

  /** Layer 6: Directional Soft Shadows (sharp near center, softer far) + Contact AO beneath hovering craft. */
  _drawSoftShadowsAndAO(ctx, tier) {
    const drawCraftShadow = (x, y, radius) => {
      for (let i = 0; i < tier.shadowTaps; i += 1) {
        const t = i / Math.max(1, tier.shadowTaps - 1);
        ctx.fillStyle = `rgba(4, 8, 18, ${0.32 - t * 0.09})`;
        ctx.beginPath();
        ctx.ellipse(
          x - t * 22,
          y + 38 + t * 8,
          radius * (1 + t * 0.42),
          radius * (0.24 + t * 0.1),
          0,
          0,
          Math.PI * 2
        );
        ctx.fill();
      }
      ctx.fillStyle = 'rgba(2, 5, 12, 0.42)';
      ctx.beginPath();
      ctx.ellipse(x, y + 36, radius * 0.56, radius * 0.16, 0, 0, Math.PI * 2);
      ctx.fill();
    };

    drawCraftShadow(this.player.x, this.player.y, 34);
    if (this.enemy.alive) drawCraftShadow(this.enemy.x, this.enemy.y, this.enemy.isBoss ? 52 : 40);
  }

  /** Layer 9: Restrained crepuscular volumetric sun shafts between Citadel towers. */
  _drawVolumetricRays(ctx) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const sunX = this.width * 0.52;
    const sunY = this.horizonY - 30;
    const shafts = [
      { tx: this.width * 0.12, w: 90, a: 0.055 },
      { tx: this.width * 0.38, w: 120, a: 0.065 },
      { tx: this.width * 0.68, w: 110, a: 0.055 },
      { tx: this.width * 0.9, w: 95, a: 0.045 },
    ];
    for (const s of shafts) {
      const grad = ctx.createLinearGradient(sunX, sunY, s.tx, this.height * 0.85);
      grad.addColorStop(0, `rgba(255, 212, 152, ${s.a * 1.4})`);
      grad.addColorStop(0.55, `rgba(255, 184, 122, ${s.a * 0.55})`);
      grad.addColorStop(1, 'rgba(255, 160, 100, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(sunX - 18, sunY);
      ctx.lineTo(sunX + 18, sunY);
      ctx.lineTo(s.tx + s.w, this.height);
      ctx.lineTo(s.tx - s.w, this.height);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  /** Layer 10: Low-res additive soft bloom extracted from emissive lights & neon signs. */
  _drawEmissiveBloom(ctx, tier) {
    const eCtx = this.emissiveCtx;
    const ew = this.emissiveCanvas.width;
    const eh = this.emissiveCanvas.height;
    eCtx.save();
    eCtx.clearRect(0, 0, ew, eh);
    eCtx.scale(ew / this.width, eh / this.height);
    this._drawCitadelTowers(eCtx, true);
    eCtx.restore();

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.filter = `blur(${tier.bloomBlur}px)`;
    ctx.globalAlpha = 0.42;
    ctx.drawImage(this.emissiveCanvas, 0, 0, this.width, this.height);
    ctx.filter = 'none';
    ctx.restore();
  }

  _drawShard(ctx, sh) {
    const bob = Math.sin(this.time * 4 + sh.phase) * 5;
    const y = sh.y + bob;
    ctx.save();
    ctx.fillStyle = PALETTE.gold;
    ctx.shadowColor = PALETTE.gold;
    ctx.shadowBlur = 16;
    ctx.translate(sh.x, y);
    ctx.rotate(this.time * 2.2 + sh.phase);
    ctx.beginPath();
    ctx.moveTo(0, -11);
    ctx.lineTo(9, 0);
    ctx.lineTo(0, 11);
    ctx.lineTo(-9, 0);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  _drawPlayer(ctx, tier) {
    const p = this.player;
    ctx.save();
    // Overdrive golden aura
    if (p.combo >= 3 && p.poweredDown < 0.2) {
      ctx.strokeStyle = PALETTE.gold;
      ctx.lineWidth = 2.2;
      ctx.globalAlpha = 0.72;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 48 + Math.sin(this.time * 5) * 3, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }

    // البصمجة spinning roulette shield ring when armed
    if (this.basmagaArmed) {
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(this.time * 3.6);
      ctx.strokeStyle = '#ffd166';
      ctx.lineWidth = 2.6;
      ctx.setLineDash([10, 8]);
      ctx.beginPath();
      ctx.arc(0, 0, 56, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = '#c47dff';
      ctx.rotate(-this.time * 6.2);
      ctx.beginPath();
      ctx.arc(0, 0, 62, 0, Math.PI * 1.3);
      ctx.stroke();
      ctx.restore();
    }

    const mobileScale = this._getMobileScale();
    drawVanguardSpacecraft(ctx, {
      x: p.x,
      y: p.y + (p.poweredDown > 0.2 ? p.poweredDown * 12 : 0),
      vx: p.vx,
      vy: p.vy,
      facing: p.facing,
      angle: p.poweredDown > 0.2 ? 0.35 * p.facing : 0,
      time: this.time,
      sky: this.sky,
      plumeLayers: tier.furLayers,
      accentColor: PALETTE.cyan,
      hitFlash: p.hitFlash,
      poweredDown: p.poweredDown,
      scale: mobileScale,
      legs: this.playerRig.legs,
    });

    // Orbiting shield pips matching actual HP
    for (let i = 0; i < p.hp; i += 1) {
      const a = this.time * 1.6 + (i * Math.PI * 2) / Math.max(1, p.hp);
      ctx.fillStyle = p.poweredDown > 0.3 ? '#889ab0' : PALETTE.cyan;
      ctx.shadowColor = p.poweredDown > 0.3 ? 'transparent' : PALETTE.cyan;
      ctx.shadowBlur = p.poweredDown > 0.3 ? 0 : 8;
      ctx.beginPath();
      ctx.arc(p.x + Math.cos(a) * 44 * mobileScale, p.y + Math.sin(a) * 22 * mobileScale, 4.0 * mobileScale, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  _drawEnemy(ctx, tier) {
    const e = this.enemy;
    const mobileScale = this._getMobileScale();
    drawEnemySpacecraft(ctx, {
      x: e.x,
      y: e.y,
      vx: e.vx,
      facing: e.facing,
      time: this.time,
      sky: this.sky,
      archetype: e.archetype,
      color: e.color,
      plumeLayers: tier.furLayers,
      isBoss: e.isBoss,
      isEcho: e.isEcho,
      isHighYield: e.isHighYield,
      hitFlash: e.hitFlash,
      scale: e.spawnAnim * mobileScale,
    });

    if (this.mode === 'action' || this.mode === 'strike') {
      const barW = Math.max(76, e.radius * 2.0 * mobileScale);
      const barX = Math.max(10, Math.min(this.width - barW - 10, e.x - barW / 2));
      const barY = e.y + 42 * mobileScale;
      ctx.fillStyle = 'rgba(7, 12, 26, 0.88)';
      ctx.fillRect(barX, barY, barW, 8);
      ctx.fillStyle = e.isEcho ? PALETTE.violet : e.isBoss ? PALETTE.gold : e.color;
      ctx.fillRect(barX + 1, barY + 1, Math.max(0, (barW - 2) * e.hpPct), 6);
    }
  }

  /**
   * Dedicated zero-shake, zero-blur, zero-DOF text pass drawn ABOVE WebGL2 so EVERY
   * Arabic & English label stays 100% razor sharp even during Dash or combat shake!
   */
  _renderCrispTextOverlay() {
    const tCtx = this.textCtx;
    if (!tCtx) return;
    const mobileScale = this._getMobileScale();
    const pad = 12;
    const isStrike = this.mode === 'strike';
    const stage = isStrike ? this._getStrikeStage() : { left: 0, right: this.width, top: 20, bottom: this.height - 16 };
    const drawClampedText = (txt, x, y, color, shadowOff = 1) => {
      const maxW = Math.max(80, stage.right - stage.left - pad * 2);
      const halfW = Math.min(maxW, tCtx.measureText(txt).width) * 0.5;
      const minX = stage.left + pad + halfW;
      const maxX = Math.max(minX, stage.right - pad - halfW);
      const minY = stage.top + 14;
      const maxY = Math.max(minY, stage.bottom - 10);
      const cx = Math.max(minX, Math.min(maxX, x));
      const cy = Math.max(minY, Math.min(maxY, y));
      tCtx.fillStyle = 'rgba(4, 10, 22, 0.94)';
      tCtx.fillText(txt, cx + shadowOff, cy + shadowOff, maxW);
      tCtx.fillStyle = color;
      tCtx.fillText(txt, cx, cy, maxW);
    };

    tCtx.save();
    tCtx.clearRect(0, 0, this.width, this.height);

    // 1. Enemy status label (only in action mode)
    if (this.mode === 'action' && this.enemy.alive) {
      const e = this.enemy;
      const isCompact = this.width <= 768 || this.height <= 500;
      const txt = e.isEcho
        ? '👻 ECHO PHANTOM'
        : e.isBoss
          ? '👑 SECTOR BOSS'
          : isCompact
            ? 'TAP TO STRIKE'
            : 'CLICK OR [E] TO STRIKE';
      tCtx.font = `700 ${isCompact ? 11.5 : 12}px system-ui, -apple-system, sans-serif`;
      tCtx.textAlign = 'center';
      drawClampedText(txt, e.x, e.y + 62 * mobileScale, '#f4f8ff', 1);
    }

    // 2. Crisp Arabic labels above every enemy missile
    if (this.mode === 'action') {
      tCtx.font = `700 ${this.width < 480 ? 11.5 : 12.5}px "Segoe UI", Tahoma, Arial, sans-serif`;
      tCtx.textAlign = 'center';
      for (const proj of this.projectiles) {
        if (!proj.ar) continue;
        const ly = proj.y - proj.radius - 10;
        drawClampedText(proj.ar, proj.x, ly, '#ffffff', 1);
      }
    }

    // 3. Rock-steady floating notifications (XP, CRIT, SURRENDERED, freeze banner)
    const fontScale = this.width < 480 ? 0.84 : 1.0;
    for (const f of this.floaters) {
      tCtx.save();
      tCtx.globalAlpha = Math.min(1, f.life * 1.45);
      tCtx.font = `800 ${Math.round(17 * f.scale * fontScale)}px "Segoe UI", Tahoma, system-ui, Arial, sans-serif`;
      tCtx.textAlign = 'center';
      drawClampedText(f.text, f.x, f.y, f.color, 1.5);
      tCtx.restore();
    }

    tCtx.restore();
  }

  _drawParticles(ctx) {
    for (const p of this.particles) {
      const alpha = Math.max(0, p.life / p.maxLife);
      const sy = p.y - p.z * 0.72;
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = p.color;
      if (p.kind === 'spark') {
        ctx.shadowColor = p.color;
        ctx.shadowBlur = 8;
      }
      ctx.beginPath();
      ctx.arc(p.x, sy, p.size * (0.45 + alpha * 0.55), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  _drawBeam(ctx, b) {
    const t = Math.max(0, b.life / b.maxLife);
    ctx.save();
    ctx.globalAlpha = t;
    ctx.strokeStyle = b.color;
    ctx.lineCap = 'round';
    ctx.lineWidth = b.width * t;
    ctx.shadowColor = b.color;
    ctx.shadowBlur = 18;
    ctx.beginPath();
    ctx.moveTo(b.x1, b.y1);
    if (b.lightning) {
      const segs = 7;
      for (let i = 1; i < segs; i += 1) {
        const frac = i / segs;
        ctx.lineTo(
          b.x1 + (b.x2 - b.x1) * frac + (Math.random() - 0.5) * 26 * t,
          b.y1 + (b.y2 - b.y1) * frac + (Math.random() - 0.5) * 26 * t
        );
      }
    }
    ctx.lineTo(b.x2, b.y2);
    ctx.stroke();
    ctx.strokeStyle = PALETTE.white;
    ctx.lineWidth = Math.max(1.5, b.width * t * 0.35);
    ctx.stroke();
    ctx.restore();
  }
}
