/**
 * 60 FPS HTML5 Canvas Action-Roguelite Arena Engine for NEURAL VANGUARD.
 * Renders the Neural Citadel, Vanguard avatar, 6 procedural enemy archetypes,
 * projectiles, Synapse Shards, bullet-time targeting tether, and combat VFX.
 */

const PALETTE = {
  bgTop: '#070b18',
  bgBottom: '#0d152c',
  grid: 'rgba(66, 128, 224, 0.14)',
  gridBright: 'rgba(56, 232, 255, 0.24)',
  cyan: '#38e8ff',
  cyanSoft: 'rgba(56, 232, 255, 0.24)',
  gold: '#ffd166',
  violet: '#c47dff',
  crimson: '#ff5277',
  emerald: '#4ff0b0',
  white: '#f4f8ff',
};

export class GameCanvas {
  constructor(canvas, callbacks = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.cb = callbacks;

    this.width = 1280;
    this.height = 720;
    this.dpr = 1;
    this.reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    // Modes: 'title' | 'overworld' | 'action' | 'strike'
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

    this.stars = [];
    this.particles = [];
    this.afterimages = [];
    this.beams = [];
    this.rings = [];
    this.floaters = [];
    this.projectiles = [];
    this.shards = [];

    this.player = {
      x: 360,
      y: 360,
      vx: 0,
      vy: 0,
      angle: 0,
      radius: 22,
      hp: 3,
      combo: 0,
      dashTimer: 0,
      dashCooldown: 0,
      invuln: 0,
      hitFlash: 0,
      overdrive: 0,
    };

    this.enemy = {
      x: 860,
      y: 320,
      baseY: 320,
      radius: 44,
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

    this._resizeHandler = () => this.resize();
    this._keyDownHandler = (e) => this._onKeyDown(e);
    this._keyUpHandler = (e) => this._onKeyUp(e);
    this._pointerDownHandler = (e) => this._onPointerDown(e);
    this._pointerMoveHandler = (e) => this._onPointerMove(e);
    this._pointerUpHandler = () => {
      this.pointerActive = false;
      this.pointerTarget = null;
    };

    this._initStars();
    this.resize();
    this._bindEvents();
  }

  _initStars() {
    this.stars = [];
    for (let i = 0; i < 65; i += 1) {
      this.stars.push({
        x: Math.random(),
        y: Math.random(),
        size: 0.9 + Math.random() * 2.1,
        speed: 0.008 + Math.random() * 0.018,
        alpha: 0.18 + Math.random() * 0.55,
      });
    }
  }

  _bindEvents() {
    window.addEventListener('resize', this._resizeHandler);
    window.addEventListener('keydown', this._keyDownHandler);
    window.addEventListener('keyup', this._keyUpHandler);
    this.canvas.addEventListener('pointerdown', this._pointerDownHandler);
    window.addEventListener('pointermove', this._pointerMoveHandler);
    window.addEventListener('pointerup', this._pointerUpHandler);
    window.addEventListener('pointercancel', this._pointerUpHandler);
  }

  destroy() {
    if (this.rafId) cancelAnimationFrame(this.rafId);
    window.removeEventListener('resize', this._resizeHandler);
    window.removeEventListener('keydown', this._keyDownHandler);
    window.removeEventListener('keyup', this._keyUpHandler);
    this.canvas.removeEventListener('pointerdown', this._pointerDownHandler);
    window.removeEventListener('pointermove', this._pointerMoveHandler);
    window.removeEventListener('pointerup', this._pointerUpHandler);
    window.removeEventListener('pointercancel', this._pointerUpHandler);
  }

  resize() {
    const rect = this.canvas.getBoundingClientRect();
    this.width = Math.max(320, rect.width || window.innerWidth);
    this.height = Math.max(320, rect.height || window.innerHeight);
    this.dpr = Math.min(2, window.devicePixelRatio || 1);
    this.canvas.width = Math.floor(this.width * this.dpr);
    this.canvas.height = Math.floor(this.height * this.dpr);
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this._anchorPositions();
  }

  _anchorPositions() {
    const arenaH = this.mode === 'strike' ? this.height * 0.36 : this.height * 0.56;
    if (this.mode === 'title' || this.mode === 'overworld') {
      this.player.x = this.width * 0.1;
      this.player.y = this.height * 0.5;
      this.enemy.x = this.width * 0.9;
      this.enemy.y = this.height * 0.44;
      this.enemy.baseY = this.enemy.y;
    } else if (this.mode === 'strike') {
      this.player.x = Math.min(this.width * 0.26, 260);
      this.player.y = Math.max(120, arenaH * 0.62);
      this.enemy.x = Math.max(this.width * 0.74, this.width - 260);
      this.enemy.y = Math.max(120, arenaH * 0.56);
      this.enemy.baseY = this.enemy.y;
    } else {
      this.player.x = Math.min(this.width - 60, Math.max(60, this.player.x));
      this.player.y = Math.min(this.height - 130, Math.max(96, this.player.y));
      this.enemy.x = Math.min(this.width - 80, Math.max(80, this.enemy.x));
      this.enemy.baseY = Math.min(this.height * 0.46, Math.max(145, this.height * 0.36));
    }
  }

  start() {
    this.lastTime = performance.now();
    const loop = (now) => {
      const rawDt = Math.min(0.05, Math.max(0.001, (now - this.lastTime) / 1000));
      this.lastTime = now;
      this.update(rawDt);
      this.render();
      this.rafId = requestAnimationFrame(loop);
    };
    this.rafId = requestAnimationFrame(loop);
  }

  setMode(mode) {
    this.mode = mode;
    if (mode === 'strike') {
      this.timeScale = 0.16;
      this.projectiles = [];
    } else if (mode === 'action') {
      this.timeScale = 1;
      this.player.x = this.width * 0.24;
      this.player.y = this.height * 0.58;
      this.enemy.x = this.width * 0.74;
      this.enemy.y = this.height * 0.36;
      this.enemy.baseY = this.enemy.y;
    } else {
      this.timeScale = 1;
      this.projectiles = [];
      this.shards = [];
      this.floaters = [];
      this.beams = [];
      this.particles = [];
      this.rings = [];
      this.afterimages = [];
    }
    this._anchorPositions();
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
    this.enemy.radius = isBoss ? 58 : isHighYield ? 48 : 40;
    this.enemy.hpPct = 1;
    this.enemy.targetHpPct = 1;
    this.enemy.spawnAnim = 0;
    this.enemy.fireTimer = 1.25;
    this.enemy.shardTimer = 1.0;
    this.enemy.hitFlash = 0;
    this.enemy.alive = true;
    this.projectiles = [];
    this.shards = [];

    if (this.mode === 'strike') {
      this.enemy.x = Math.max(this.width * 0.74, this.width - 260);
      this.enemy.y = Math.max(120, this.height * 0.22);
    } else {
      this.enemy.x = this.width * 0.72;
      this.enemy.y = Math.max(150, this.height * 0.36);
      this.enemy.baseY = this.enemy.y;
    }

    // Seed 2 starter shards in action mode so players immediately see rewards
    if (this.mode === 'action') {
      this._spawnShard();
      this._spawnShard();
    }
    this._emitRing(this.enemy.x, this.enemy.y, 12, this.enemy.radius * 2.4, this.enemy.color, 0.45);
  }

  triggerDash() {
    if (this.mode !== 'action') return;
    if (this.player.dashCooldown > 0) return;
    let dx = 0;
    let dy = 0;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) dy -= 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) dy += 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) dx -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) dx += 1;
    if (dx === 0 && dy === 0) {
      dx = Math.cos(this.player.angle);
      dy = Math.sin(this.player.angle);
    }
    const len = Math.hypot(dx, dy) || 1;
    this.player.vx = (dx / len) * 760;
    this.player.vy = (dy / len) * 760;
    this.player.dashTimer = 0.16;
    this.player.dashCooldown = 0.65;
    this.player.invuln = 0.28;
    this._emitRing(this.player.x, this.player.y, 10, 56, PALETTE.cyan, 0.28);
    if (this.cb.onDash) this.cb.onDash();
  }

  triggerPlayerAttack({ combo = 1, isCrit = false, xp = 16, damage = 100, killed = true }) {
    this.timeScale = 1;
    this.hitStop = this.reducedMotion ? 0 : 0.045;
    this.shake = this.reducedMotion ? 0 : Math.min(18, 8 + combo * 1.4 + (isCrit ? 5 : 0));
    this.flashCyan = this.reducedMotion ? 0 : 0.26;
    this.enemy.hitFlash = 1;
    this.enemy.targetHpPct = killed ? 0 : Math.max(0.15, this.enemy.targetHpPct - 0.5);

    const beamColor = combo >= 5 ? PALETTE.gold : combo >= 3 ? PALETTE.emerald : PALETTE.cyan;
    const beamWidth = isCrit ? 18 : Math.min(16, 7 + combo * 1.5);
    this.beams.push({
      x1: this.player.x,
      y1: this.player.y,
      x2: this.enemy.x,
      y2: this.enemy.y,
      color: beamColor,
      width: beamWidth,
      life: 0.42,
      maxLife: 0.42,
      lightning: combo >= 3,
    });

    this._emitBurst(this.enemy.x, this.enemy.y, beamColor, killed ? 48 : 26, killed ? 360 : 220);
    this._emitBurst(this.enemy.x, this.enemy.y, PALETTE.white, killed ? 18 : 10, 260);
    this._emitRing(this.enemy.x, this.enemy.y, 16, this.enemy.radius * 3.4, beamColor, 0.52);

    this.floaters.push({
      x: this.enemy.x,
      y: this.enemy.y - this.enemy.radius - 8,
      text: `${isCrit ? 'CRIT ' : ''}-${damage}`,
      color: isCrit ? PALETTE.gold : PALETTE.white,
      life: 1.05,
      vy: -58,
      scale: isCrit ? 1.25 : 1,
    });
    this.floaters.push({
      x: this.player.x + 10,
      y: this.player.y - 36,
      text: `+${xp} XP`,
      color: PALETTE.emerald,
      life: 1.0,
      vy: -44,
      scale: 0.95,
    });

    if (killed) {
      this.enemy.alive = false;
    }
  }

  triggerEnemyCounter({ echoInjected = false } = {}) {
    this.timeScale = 1;
    this.hitStop = this.reducedMotion ? 0 : 0.055;
    this.shake = this.reducedMotion ? 0 : 14;
    this.flashRed = this.reducedMotion ? 0 : 0.36;
    this.player.hitFlash = 1;
    this.player.invuln = 0.7;

    this.beams.push({
      x1: this.enemy.x,
      y1: this.enemy.y,
      x2: this.player.x,
      y2: this.player.y,
      color: PALETTE.crimson,
      width: 14,
      life: 0.44,
      maxLife: 0.44,
      lightning: true,
    });

    this._emitBurst(this.player.x, this.player.y, PALETTE.crimson, 34, 260);
    this._emitRing(this.player.x, this.player.y, 12, 92, PALETTE.crimson, 0.45);
    this.floaters.push({
      x: this.player.x,
      y: this.player.y - 34,
      text: '-1 SHIELD',
      color: PALETTE.crimson,
      life: 1.05,
      vy: -52,
      scale: 1.1,
    });

    if (echoInjected) {
      this._emitRing(this.enemy.x, this.enemy.y, 14, 130, PALETTE.violet, 0.75);
      this.floaters.push({
        x: this.enemy.x,
        y: this.enemy.y - this.enemy.radius - 20,
        text: 'ECHO SPAWNED',
        color: PALETTE.violet,
        life: 1.25,
        vy: -36,
        scale: 1.0,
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
    const rect = this.canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    // Clicking the enemy triggers Synapse Strike immediately.
    if (Math.hypot(x - this.enemy.x, y - this.enemy.y) <= this.enemy.radius + 32) {
      if (this.cb.onEngage) this.cb.onEngage();
      return;
    }
    this.pointerActive = true;
    this.pointerTarget = { x, y };
  }

  _onPointerMove(e) {
    if (!this.pointerActive || this.mode !== 'action') return;
    const rect = this.canvas.getBoundingClientRect();
    this.pointerTarget = { x: e.clientX - rect.left, y: e.clientY - rect.top };
  }

  _spawnShard() {
    if (this.shards.length >= 6) return;
    const marginX = 90;
    const minY = 120;
    const maxY = Math.max(minY + 120, this.height - 170);
    this.shards.push({
      x: marginX + Math.random() * Math.max(100, this.width - marginX * 2),
      y: minY + Math.random() * (maxY - minY),
      phase: Math.random() * Math.PI * 2,
      life: 14,
    });
  }

  _spawnEnemyProjectile() {
    const angleToPlayer = Math.atan2(this.player.y - this.enemy.y, this.player.x - this.enemy.x);
    const speedBase = (this.enemy.isBoss ? 230 : 190) * this.projectileSlowFactor;
    const pattern = this.enemy.isBoss ? 3 : this.enemy.archetype === 'hydra' ? 2 : 1;
    for (let i = 0; i < pattern; i += 1) {
      const spread = pattern === 1 ? 0 : (i - (pattern - 1) / 2) * 0.28;
      this.projectiles.push({
        x: this.enemy.x,
        y: this.enemy.y,
        vx: Math.cos(angleToPlayer + spread) * speedBase,
        vy: Math.sin(angleToPlayer + spread) * speedBase,
        radius: this.enemy.isBoss ? 9 : 7,
        color: this.enemy.isEcho ? PALETTE.violet : PALETTE.crimson,
        life: 6,
      });
    }
  }

  _emitBurst(x, y, color, count, speed) {
    const actualCount = this.reducedMotion ? Math.min(10, count) : count;
    for (let i = 0; i < actualCount; i += 1) {
      const a = Math.random() * Math.PI * 2;
      const spd = speed * (0.25 + Math.random() * 0.85);
      this.particles.push({
        x,
        y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        size: 2 + Math.random() * 4.5,
        color,
        life: 0.35 + Math.random() * 0.55,
        maxLife: 0.9,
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

    // Parallax starfield
    for (const st of this.stars) {
      st.x -= st.speed * dt;
      if (st.x < 0) st.x += 1;
    }

    if (this.mode === 'title' || this.mode === 'overworld') {
      this.player.y = this.height * 0.52 + Math.sin(this.time * 1.4) * 18;
      this.enemy.y = this.height * 0.44 + Math.cos(this.time * 1.1) * 22;
      this.player.angle = Math.atan2(this.enemy.y - this.player.y, this.enemy.x - this.player.x);
    } else if (this.mode === 'action') {
      this._updateActionMode(dt, rawDt);
    } else if (this.mode === 'strike') {
      this.player.angle = Math.atan2(this.enemy.y - this.player.y, this.enemy.x - this.player.x);
      this.enemy.y = this.enemy.baseY + Math.sin(this.time * 2.1) * 8;
    }

    // Update particles & VFX at raw time for crisp feedback
    this.particles = this.particles.filter((p) => {
      p.life -= rawDt;
      p.x += p.vx * rawDt;
      p.y += p.vy * rawDt;
      p.vx *= 0.94;
      p.vy *= 0.94;
      return p.life > 0;
    });

    this.afterimages = this.afterimages.filter((a) => {
      a.life -= rawDt * 3.5;
      return a.life > 0;
    });

    this.beams = this.beams.filter((b) => {
      b.life -= rawDt;
      return b.life > 0;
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

    if (p.dashTimer > 0) {
      p.dashTimer -= rawDt;
      this.afterimages.push({ x: p.x, y: p.y, angle: p.angle, life: 0.75 });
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
        if (dist > 14) {
          mx = dx / dist;
          my = dy / dist;
        }
      }

      const len = Math.hypot(mx, my);
      const speed = 330;
      if (len > 0) {
        p.vx += ((mx / len) * speed - p.vx) * Math.min(1, rawDt * 12);
        p.vy += ((my / len) * speed - p.vy) * Math.min(1, rawDt * 12);
      } else {
        p.vx *= Math.pow(0.05, rawDt);
        p.vy *= Math.pow(0.05, rawDt);
      }
    }

    p.x += p.vx * rawDt;
    p.y += p.vy * rawDt;

    const minX = 48;
    const maxX = this.width - 48;
    const minY = 92;
    const maxY = this.height - 118;
    p.x = Math.min(maxX, Math.max(minX, p.x));
    p.y = Math.min(maxY, Math.max(minY, p.y));

    // Enemy orbits gracefully
    if (this.enemy.alive) {
      this.enemy.x = this.width * 0.64 + Math.sin(this.time * 0.85) * Math.min(180, this.width * 0.14);
      this.enemy.y = this.enemy.baseY + Math.cos(this.time * 1.3) * 32;
      p.angle = Math.atan2(this.enemy.y - p.y, this.enemy.x - p.x);

      this.enemy.fireTimer -= dt;
      if (this.enemy.fireTimer <= 0) {
        this._spawnEnemyProjectile();
        this.enemy.fireTimer = this.enemy.isBoss ? 1.55 : 2.15;
      }

      this.enemy.shardTimer -= dt;
      if (this.enemy.shardTimer <= 0) {
        this._spawnShard();
        this.enemy.shardTimer = 2.6;
      }

      // Close-range contact engages Synapse Strike cleanly.
      const distEnemy = Math.hypot(p.x - this.enemy.x, p.y - this.enemy.y);
      if (distEnemy < this.enemy.radius + p.radius + 16) {
        if (this.cb.onEngage) this.cb.onEngage();
      }
    }

    // Update projectiles (dodging grants thrilling active agency; hits push back + flash without frustratingly killing study flow)
    this.projectiles = this.projectiles.filter((proj) => {
      proj.life -= dt;
      proj.x += proj.vx * dt;
      proj.y += proj.vy * dt;
      if (proj.x < -30 || proj.x > this.width + 30 || proj.y < -30 || proj.y > this.height + 30) {
        return false;
      }
      if (p.invuln <= 0 && Math.hypot(proj.x - p.x, proj.y - p.y) < proj.radius + p.radius - 4) {
        p.invuln = 0.75;
        p.hitFlash = 0.8;
        this.flashRed = 0.2;
        this.shake = this.reducedMotion ? 0 : 7;
        this._emitBurst(p.x, p.y, PALETTE.crimson, 14, 180);
        this.floaters.push({
          x: p.x,
          y: p.y - 30,
          text: 'DODGE!',
          color: PALETTE.crimson,
          life: 0.7,
          vy: -42,
          scale: 0.9,
        });
        if (this.cb.onGrazeHit) this.cb.onGrazeHit();
        return false;
      }
      return proj.life > 0;
    });

    // Update collectible Synapse Shards with magnetic pull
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
      if (d < p.radius + 18) {
        this._emitBurst(sh.x, sh.y, PALETTE.gold, 12, 160);
        this.floaters.push({
          x: sh.x,
          y: sh.y - 16,
          text: '+SHARD',
          color: PALETTE.gold,
          life: 0.75,
          vy: -46,
          scale: 0.9,
        });
        if (this.cb.onShardPickup) this.cb.onShardPickup();
        return false;
      }
      return sh.life > 0;
    });
  }

  render() {
    const ctx = this.ctx;
    ctx.save();
    ctx.translate(this.shakeX, this.shakeY);

    // 1. Background gradient
    const bg = ctx.createLinearGradient(0, 0, 0, this.height);
    bg.addColorStop(0, PALETTE.bgTop);
    bg.addColorStop(1, PALETTE.bgBottom);
    ctx.fillStyle = bg;
    ctx.fillRect(-20, -20, this.width + 40, this.height + 40);

    // 2. Ambient nebula glows
    this._drawGlow(this.width * 0.22, this.height * 0.35, 340, 'rgba(56, 232, 255, 0.08)');
    this._drawGlow(this.width * 0.78, this.height * 0.32, 360, 'rgba(196, 125, 255, 0.09)');

    // 3. Stars
    for (const st of this.stars) {
      ctx.fillStyle = `rgba(210, 230, 255, ${st.alpha})`;
      ctx.beginPath();
      ctx.arc(st.x * this.width, st.y * this.height, st.size, 0, Math.PI * 2);
      ctx.fill();
    }

    // 4. Tactical Citadel floor grid
    this._drawGrid();

    // 5. Strike-phase bullet-time targeting tether
    if (this.mode === 'strike' && this.enemy.alive) {
      this._drawTargetingTether();
    }

    // 6. Shards
    for (const sh of this.shards) {
      this._drawShard(sh);
    }

    // 7. Afterimages
    for (const a of this.afterimages) {
      ctx.save();
      ctx.globalAlpha = a.life * 0.35;
      ctx.translate(a.x, a.y);
      ctx.rotate(a.angle);
      ctx.fillStyle = PALETTE.cyan;
      ctx.beginPath();
      ctx.moveTo(22, 0);
      ctx.lineTo(-14, -14);
      ctx.lineTo(-8, 0);
      ctx.lineTo(-14, 14);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    // 8. Entities
    if (this.enemy.alive || this.enemy.hitFlash > 0.05) {
      this._drawEnemy();
    }
    this._drawPlayer();

    // 9. Projectiles
    for (const proj of this.projectiles) {
      ctx.save();
      this._drawGlow(proj.x, proj.y, proj.radius * 3.4, 'rgba(255, 82, 119, 0.25)');
      ctx.fillStyle = proj.color;
      ctx.beginPath();
      ctx.arc(proj.x, proj.y, proj.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = PALETTE.white;
      ctx.beginPath();
      ctx.arc(proj.x, proj.y, proj.radius * 0.42, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // 10. Shockwave rings
    for (const r of this.rings) {
      const alpha = Math.max(0, r.life / r.maxLife);
      ctx.save();
      ctx.strokeStyle = r.color;
      ctx.globalAlpha = alpha * 0.85;
      ctx.lineWidth = 2.5 + alpha * 3;
      ctx.beginPath();
      ctx.arc(r.x, r.y, r.r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // 11. Beams
    for (const b of this.beams) {
      this._drawBeam(b);
    }

    // 12. Particles
    for (const p of this.particles) {
      const alpha = Math.max(0, p.life / p.maxLife);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * (0.4 + alpha * 0.6), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // 13. Floating numbers
    for (const f of this.floaters) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, f.life * 1.4);
      ctx.font = `800 ${Math.round(17 * f.scale)}px system-ui, -apple-system, sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillStyle = '#071020';
      ctx.fillText(f.text, f.x + 1.5, f.y + 1.5);
      ctx.fillStyle = f.color;
      ctx.fillText(f.text, f.x, f.y);
      ctx.restore();
    }

    // 14. Screen vignette flashes
    if (this.flashRed > 0) {
      ctx.fillStyle = `rgba(255, 62, 102, ${this.flashRed})`;
      ctx.fillRect(0, 0, this.width, this.height);
    }
    if (this.flashCyan > 0) {
      ctx.fillStyle = `rgba(56, 232, 255, ${this.flashCyan * 0.45})`;
      ctx.fillRect(0, 0, this.width, this.height);
    }
    if (this.mode === 'strike') {
      ctx.fillStyle = 'rgba(6, 12, 26, 0.28)';
      ctx.fillRect(0, 0, this.width, this.height);
    }

    ctx.restore();
  }

  _drawGlow(x, y, radius, color) {
    const g = this.ctx.createRadialGradient(x, y, 0, x, y, radius);
    g.addColorStop(0, color);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    this.ctx.fillStyle = g;
    this.ctx.beginPath();
    this.ctx.arc(x, y, radius, 0, Math.PI * 2);
    this.ctx.fill();
  }

  _drawGrid() {
    const ctx = this.ctx;
    const step = 64;
    const offset = (this.time * 16) % step;
    ctx.strokeStyle = PALETTE.grid;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = -offset; x < this.width + step; x += step) {
      ctx.moveTo(x, 0);
      ctx.lineTo(x, this.height);
    }
    for (let y = 0; y < this.height; y += step) {
      ctx.moveTo(0, y);
      ctx.lineTo(this.width, y);
    }
    ctx.stroke();

    // Arena energy border during combat
    if (this.mode === 'action') {
      ctx.strokeStyle = PALETTE.gridBright;
      ctx.lineWidth = 2;
      ctx.strokeRect(24, 76, this.width - 48, Math.max(120, this.height - 170));
    }
  }

  _drawTargetingTether() {
    const ctx = this.ctx;
    ctx.save();
    ctx.strokeStyle = this.enemy.isEcho ? PALETTE.violet : PALETTE.cyan;
    ctx.lineWidth = 2.5;
    ctx.setLineDash([12, 10]);
    ctx.lineDashOffset = -this.time * 70;
    ctx.globalAlpha = 0.72;
    ctx.beginPath();
    ctx.moveTo(this.player.x, this.player.y);
    ctx.lineTo(this.enemy.x, this.enemy.y);
    ctx.stroke();
    ctx.restore();
  }

  _drawShard(sh) {
    const ctx = this.ctx;
    const bob = Math.sin(this.time * 4 + sh.phase) * 5;
    const y = sh.y + bob;
    ctx.save();
    this._drawGlow(sh.x, y, 28, 'rgba(255, 209, 102, 0.34)');
    ctx.translate(sh.x, y);
    ctx.rotate(this.time * 2.2 + sh.phase);
    ctx.fillStyle = PALETTE.gold;
    ctx.beginPath();
    ctx.moveTo(0, -11);
    ctx.lineTo(9, 0);
    ctx.lineTo(0, 11);
    ctx.lineTo(-9, 0);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = PALETTE.white;
    ctx.beginPath();
    ctx.arc(0, 0, 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  _drawPlayer() {
    const ctx = this.ctx;
    const p = this.player;
    ctx.save();

    // Overdrive halo at combo >= 3
    if (p.combo >= 3) {
      this._drawGlow(p.x, p.y, 58, 'rgba(255, 209, 102, 0.25)');
      ctx.strokeStyle = PALETTE.gold;
      ctx.lineWidth = 2;
      ctx.globalAlpha = 0.7;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 38 + Math.sin(this.time * 6) * 3, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }

    // Dash cooldown ring
    if (p.dashCooldown > 0) {
      const pct = 1 - p.dashCooldown / 0.65;
      ctx.strokeStyle = 'rgba(56, 232, 255, 0.45)';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 32, -Math.PI / 2, -Math.PI / 2 + pct * Math.PI * 2);
      ctx.stroke();
    }

    // Orbiting shield hexes reflecting actual HP count
    for (let i = 0; i < p.hp; i += 1) {
      const a = this.time * 1.9 + (i * Math.PI * 2) / Math.max(1, p.hp);
      const sx = p.x + Math.cos(a) * 34;
      const sy = p.y + Math.sin(a) * 34;
      ctx.fillStyle = PALETTE.cyan;
      ctx.beginPath();
      ctx.arc(sx, sy, 4.5, 0, Math.PI * 2);
      ctx.fill();
    }

    this._drawGlow(p.x, p.y, 44, 'rgba(56, 232, 255, 0.24)');

    ctx.translate(p.x, p.y);
    ctx.rotate(p.angle);

    // Thruster flame
    const flicker = 8 + Math.sin(this.time * 28) * 4;
    ctx.fillStyle = 'rgba(56, 232, 255, 0.85)';
    ctx.beginPath();
    ctx.moveTo(-12, -6);
    ctx.lineTo(-14 - flicker, 0);
    ctx.lineTo(-12, 6);
    ctx.closePath();
    ctx.fill();

    // Vanguard hull
    ctx.fillStyle = p.hitFlash > 0.2 ? PALETTE.crimson : '#142b4d';
    ctx.strokeStyle = p.hitFlash > 0.2 ? PALETTE.white : PALETTE.cyan;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(24, 0);
    ctx.lineTo(-14, -17);
    ctx.lineTo(-7, 0);
    ctx.lineTo(-14, 17);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Core canopy
    ctx.fillStyle = PALETTE.white;
    ctx.beginPath();
    ctx.arc(4, 0, 4.8, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  _drawEnemy() {
    const ctx = this.ctx;
    const e = this.enemy;
    const scale = e.spawnAnim;
    const r = e.radius * scale;
    const baseColor = e.hitFlash > 0.2 ? PALETTE.white : e.color;

    ctx.save();
    if (e.isEcho) {
      ctx.globalAlpha = 0.72 + Math.sin(this.time * 18) * 0.16;
    }

    this._drawGlow(e.x, e.y, r * 2.1, e.isEcho ? 'rgba(196, 125, 255, 0.28)' : `${e.color}36`);

    // High-yield crown halo
    if (e.isHighYield && !e.isEcho) {
      ctx.save();
      ctx.translate(e.x, e.y - r - 18);
      ctx.strokeStyle = PALETTE.gold;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-14, 6);
      ctx.lineTo(-10, -4);
      ctx.lineTo(0, 2);
      ctx.lineTo(10, -4);
      ctx.lineTo(14, 6);
      ctx.closePath();
      ctx.stroke();
      ctx.restore();
    }

    // Outer rotating ring
    ctx.save();
    ctx.translate(e.x, e.y);
    ctx.rotate(this.time * (e.isBoss ? 0.7 : 1.1));
    ctx.strokeStyle = baseColor;
    ctx.lineWidth = e.isBoss ? 3.5 : 2.5;
    ctx.globalAlpha *= 0.85;

    const sides =
      e.archetype === 'sentinel' ? 4 :
      e.archetype === 'colossus' ? 6 :
      e.archetype === 'weaver' ? 5 :
      e.archetype === 'hydra' ? 8 :
      e.archetype === 'oracle' ? 3 : 6;

    this._drawPolygon(0, 0, r, sides, '#121830', baseColor);

    // Archetype secondary geometry
    if (e.archetype === 'colossus' || e.archetype === 'leviathan') {
      ctx.rotate(-this.time * 1.9);
      this._drawPolygon(0, 0, r * 0.66, e.isBoss ? 8 : 4, 'rgba(255,255,255,0.06)', PALETTE.gold);
    } else if (e.archetype === 'hydra') {
      for (let i = 0; i < 4; i += 1) {
        const a = (i * Math.PI) / 2;
        ctx.fillStyle = baseColor;
        ctx.beginPath();
        ctx.arc(Math.cos(a) * r * 0.9, Math.sin(a) * r * 0.9, 8, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (e.archetype === 'weaver') {
      ctx.beginPath();
      ctx.strokeStyle = PALETTE.white;
      ctx.lineWidth = 2;
      for (let x = -r * 0.55; x <= r * 0.55; x += 4) {
        const y = Math.tanh(x / (r * 0.25)) * r * 0.35;
        if (x === -r * 0.55) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }

    // Glowing eye/core
    ctx.fillStyle = e.hitFlash > 0.2 ? PALETTE.gold : PALETTE.white;
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.24, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // World-space label & HP bar during combat
    if (this.mode === 'action' || this.mode === 'strike') {
      const barW = Math.max(92, r * 2.1);
      const barX = e.x - barW / 2;
      const barY = e.y + r + 14;
      ctx.fillStyle = 'rgba(7, 12, 26, 0.85)';
      ctx.fillRect(barX, barY, barW, 8);
      ctx.fillStyle = e.isEcho ? PALETTE.violet : e.isBoss ? PALETTE.gold : e.color;
      ctx.fillRect(barX + 1, barY + 1, Math.max(0, (barW - 2) * e.hpPct), 6);

      if (this.mode === 'action') {
        ctx.font = '700 11px system-ui, -apple-system, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillStyle = 'rgba(240, 246, 255, 0.88)';
        ctx.fillText(e.isEcho ? '👻 ECHO PHANTOM' : e.isBoss ? '👑 SECTOR BOSS' : 'CLICK OR [E] TO STRIKE', e.x, barY + 22);
      }
    }

    ctx.restore();
  }

  _drawPolygon(cx, cy, radius, sides, fill, stroke) {
    const ctx = this.ctx;
    ctx.beginPath();
    for (let i = 0; i < sides; i += 1) {
      const a = (i * Math.PI * 2) / sides - Math.PI / 2;
      const x = cx + Math.cos(a) * radius;
      const y = cy + Math.sin(a) * radius;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.strokeStyle = stroke;
    ctx.stroke();
  }

  _drawBeam(b) {
    const ctx = this.ctx;
    const t = Math.max(0, b.life / b.maxLife);
    ctx.save();
    ctx.globalAlpha = t;
    ctx.strokeStyle = b.color;
    ctx.lineCap = 'round';
    ctx.lineWidth = b.width * t;

    ctx.beginPath();
    ctx.moveTo(b.x1, b.y1);
    if (b.lightning) {
      const segs = 7;
      for (let i = 1; i < segs; i += 1) {
        const frac = i / segs;
        const jx = (Math.random() - 0.5) * 26 * t;
        const jy = (Math.random() - 0.5) * 26 * t;
        ctx.lineTo(b.x1 + (b.x2 - b.x1) * frac + jx, b.y1 + (b.y2 - b.y1) * frac + jy);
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
