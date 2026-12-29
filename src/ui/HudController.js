/**
 * HUD Controller — connects CampaignManager, GameCanvas, and SoundEngine to the DOM.
 */

import { RELICS, SECTORS } from '../game/CampaignManager.js';
import { PLAY_TENNIS_TABLE, TOPICS } from '../data/questions.js';

const esc = (v) =>
  String(v ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');

export class HudController {
  constructor({ root, manager, canvasEngine, sound, showIntro = false }) {
    this.root = root;
    this.manager = manager;
    this.engine = canvasEngine;
    this.sound = sound;

    const reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    this.view = showIntro && !reducedMotion ? 'intro' : 'title'; // 'intro' | 'title' | 'overworld' | 'battle' | 'debrief'
    this.phase = 'action'; // 'action' | 'strike'
    this.selectedOrig = [];
    this.lastOutcome = null;
    this.writtenRevealed = false;
    this.writtenDraft = '';
    this.ptDraft = { yes: '', no: '', pct: '', label: '' };
    this.ptError = '';
    this.strikeStartedAt = 0;
    this.debriefData = null;

    this.codexOpen = false;
    this.codexQuery = '';
    this.codexTopic = 'all';
    this.codexFilter = 'all';

    this._keyHandler = (e) => this._onKeyDown(e);
    window.addEventListener('keydown', this._keyHandler);

    this._fsHandler = () => this.render();
    document.addEventListener('fullscreenchange', this._fsHandler);
    document.addEventListener('webkitfullscreenchange', this._fsHandler);

    this._statsTimer = null;
    if (typeof this.engine.getGraphicsStats === 'function') {
      this._statsTimer = setInterval(() => this._updateGraphicsBadge(), 700);
    }

    this._introTimer = null;
    if (this.view === 'intro') {
      this.engine.setMode('intro');
      this._introTimer = setTimeout(() => this.finishIntro(), 2600);
    }

    this.render();
  }

  destroy() {
    window.removeEventListener('keydown', this._keyHandler);
    document.removeEventListener('fullscreenchange', this._fsHandler);
    document.removeEventListener('webkitfullscreenchange', this._fsHandler);
    if (this._statsTimer) clearInterval(this._statsTimer);
    if (this._introTimer) clearTimeout(this._introTimer);
  }

  finishIntro() {
    if (this._introTimer) {
      clearTimeout(this._introTimer);
      this._introTimer = null;
    }
    if (this.view !== 'intro') return;
    this.view = 'title';
    this.engine.setMode('title');
    this.render();
  }

  isFullscreen() {
    return Boolean(document.fullscreenElement || document.webkitFullscreenElement);
  }

  toggleFullscreen() {
    try {
      if (this.isFullscreen()) {
        if (document.exitFullscreen) document.exitFullscreen().catch(() => {});
        else if (document.webkitExitFullscreen) document.webkitExitFullscreen();
      } else {
        const el = document.documentElement;
        if (el.requestFullscreen) el.requestFullscreen().catch(() => {});
        else if (el.webkitRequestFullscreen) el.webkitRequestFullscreen();
      }
    } catch {
      // Gracefully ignore if browser blocks fullscreen outside gesture
    }
  }

  _renderFsButton() {
    const fs = this.isFullscreen();
    return `<button class="btn btn-sm" data-act="fullscreen" title="Toggle Fullscreen Mode">${fs ? '✕ Exit FS' : '⛶ Fullscreen'}</button>`;
  }

  _renderCreatorSignature(label = 'Made by Mr. Peter') {
    const ghIcon = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 0C3.58 0 0 3.58 0 8a8 8 0 0 0 5.47 7.59c.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82a7.65 7.65 0 0 1 4 0c1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8z"/></svg>';
    return `<a class="signature-pill" href="https://github.com/0PeterAdel" target="_blank" rel="noopener noreferrer" title="GitHub: @0PeterAdel">${ghIcon}<span>✦ ${esc(label)} · @0PeterAdel</span></a>`;
  }

  _updateGraphicsBadge() {
    if (typeof this.engine.getGraphicsStats !== 'function') return;
    const st = this.engine.getGraphicsStats();
    const el = this.root.querySelector('[data-fx-badge]');
    if (el) {
      el.textContent = `${st.activeLayers}-FX · ${st.tier} · ${st.fps} FPS`;
    }
  }

  _renderFxControls() {
    if (typeof this.engine.toggleColorGrade !== 'function') return '';
    const st = this.engine.getGraphicsStats();
    return `
      <span class="badge badge-cyan" data-fx-badge>${st.activeLayers}-FX · ${st.tier} · ${st.fps} FPS</span>
      <button class="btn btn-sm" data-act="grade" title="Toggle ACES Color Grade Before/After [G]">
        🎬 ${st.colorGradeEnabled ? 'Grade: ON' : 'Grade: RAW'} [G]
      </button>
    `;
  }

  toggleColorGrade() {
    if (typeof this.engine.toggleColorGrade !== 'function') return;
    this.engine.toggleColorGrade();
    this.sound.playUiClick();
    this.render();
  }

  _onKeyDown(e) {
    if (e.code === 'Escape' && this.codexOpen) {
      this.codexOpen = false;
      this.render();
      return;
    }
    if (this.codexOpen) return;
    if (e.target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName)) return;

    if (this.view === 'intro' && (e.code === 'Space' || e.code === 'Enter' || e.code === 'Escape')) {
      e.preventDefault();
      this.finishIntro();
      return;
    }

    if (e.key.toLowerCase() === 'g' && typeof this.engine.toggleColorGrade === 'function') {
      e.preventDefault();
      this.toggleColorGrade();
      return;
    }

    if (this.view === 'battle' && e.key.toLowerCase() === 'q') {
      e.preventDefault();
      this.useBasmaga();
      return;
    }

    if (this.view === 'battle' && (e.code === 'KeyF' || e.key.toLowerCase() === 'f')) {
      e.preventDefault();
      this.usePostponeExam();
      return;
    }

    if (this.view === 'battle' && this.phase === 'strike') {
      const enc = this.manager.getCurrentEncounter();
      if (!enc) return;
      const q = enc.question;
      const key = e.key.toLowerCase();

      if (key === 's') {
        this.toggleStar();
        return;
      }
      if ((e.code === 'KeyR' || key === 'r') && !this.lastOutcome) {
        this.useFilter50();
        return;
      }
      if (key === 'h' && !this.lastOutcome) {
        this.useHintScan();
        return;
      }

      if (e.key === 'Enter') {
        e.preventDefault();
        if (this.lastOutcome) {
          this.nextEncounter();
        } else if (q.isMultiSelect && this.selectedOrig.length === q.k.length) {
          this.submitSelection();
        } else if (q.isWritten && !q.isPlayTennis && !this.writtenRevealed) {
          this.revealWritten();
        }
        return;
      }

      if (!this.lastOutcome && !q.isWritten && ['1', '2', '3', '4'].includes(e.key)) {
        const pos = Number(e.key) - 1;
        if (pos < enc.slot.optionOrder.length) {
          const origIdx = enc.slot.optionOrder[pos];
          if (!enc.slot.eliminated.includes(origIdx)) {
            this.pickOption(origIdx);
          }
        }
      }
    }
  }

  enterOverworld() {
    this.sound.playUiClick();
    this.view = 'overworld';
    this.engine.setMode('overworld');
    this.render();
  }

  returnTitle() {
    this.sound.playUiClick();
    this.view = 'title';
    this.engine.setMode('title');
    this.render();
  }

  startMode(modeId, customIds = null) {
    const run = this.manager.startRun(modeId, customIds);
    if (!run) {
      this.enterOverworld();
      return;
    }
    this.sound.playEngage();
    this.view = 'battle';
    this.engine.setProjectileSlow(this.manager.hasRelic('timeAnchor'));
    this.engine.syncPlayerStats({ hp: run.hp, combo: run.combo, overdrive: run.overdrive });
    this._prepareEncounter();
  }

  _prepareEncounter() {
    const enc = this.manager.getCurrentEncounter();
    if (!enc) return;
    this.selectedOrig = [];
    this.lastOutcome = null;
    this.writtenRevealed = false;
    this.writtenDraft = '';
    this.ptDraft = { yes: '', no: '', pct: '', label: '' };
    this.ptError = '';

    const turbo = this.manager.save.paceMode === 'turbo';
    this.phase = turbo ? 'strike' : 'action';
    this.engine.setMode(this.phase);
    this.engine.spawnEnemy({
      archetype: this.manager.activeRun.meta.archetype,
      color: this.manager.activeRun.meta.color,
      isBoss: enc.slot.isBoss,
      isHighYield: enc.question.isHighYield,
      isEcho: enc.slot.isEcho,
      label: enc.question.topicName,
    });
    if (turbo) {
      this.strikeStartedAt = performance.now();
    }
    this.render();
  }

  engageStrike() {
    if (this.view !== 'battle' || this.phase !== 'action') return;
    this.sound.playEngage();
    this.phase = 'strike';
    this.strikeStartedAt = performance.now();
    this.engine.setMode('strike');
    this.render();
  }

  togglePaceMode() {
    const next = this.manager.save.paceMode === 'action' ? 'turbo' : 'action';
    this.manager.setPaceMode(next);
    this.sound.playUiClick();
    if (this.view === 'battle' && this.phase === 'action' && next === 'turbo') {
      this.engageStrike();
      return;
    }
    this.render();
  }

  toggleMute() {
    this.sound.toggleMute();
    this.render();
  }

  toggleMusic() {
    this.sound.toggleMusic();
    this.render();
  }

  toggleStar() {
    const enc = this.manager.getCurrentEncounter();
    if (!enc) return;
    this.manager.toggleStar(enc.question.id);
    this.sound.playUiClick();
    this.render();
  }

  useFilter50() {
    const removed = this.manager.useFilter50();
    if (removed.length) {
      this.sound.playRelicPick();
      this.selectedOrig = this.selectedOrig.filter((id) => !removed.includes(id));
      this.render();
    }
  }

  useHintScan() {
    if (this.manager.useHintScan()) {
      this.sound.playRelicPick();
      this.render();
    }
  }

  useBasmaga() {
    if (!this.manager.activeRun?.powerups) return;
    if (this.manager.armBasmaga()) {
      this.sound.playRelicPick();
      if (typeof this.engine.setBasmagaArmed === 'function') this.engine.setBasmagaArmed(true);
      this.render();
    }
  }

  usePostponeExam() {
    if (!this.manager.activeRun?.powerups) return;
    const dur = this.manager.triggerPostponeExam();
    if (dur > 0) {
      this.sound.playEngage();
      if (typeof this.engine.triggerPostponeFX === 'function') this.engine.triggerPostponeFX(dur);
      this.render();
    }
  }

  useParentsDuaManual() {
    if (!this.manager.activeRun?.powerups) return;
    if (this.manager.tryParentsDuaRescue()) {
      this.sound.playVictory();
      this.engine.syncPlayerStats({ hp: this.manager.activeRun.hp });
      if (typeof this.engine.triggerParentsDuaFX === 'function') this.engine.triggerParentsDuaFX();
      this.render();
    }
  }

  refreshHudBar() {
    if (this.view === 'battle') this.render();
  }

  triggerDefeatScreen() {
    const step = this.manager.advanceEncounter();
    if (step.done) {
      this.debriefData = step;
      this.view = 'debrief';
      this.engine.setMode('overworld');
      this.sound.playDefeat();
      this.render();
    }
  }

  borrowShieldsAndContinue() {
    const res = this.manager.borrowShields(3);
    if (!res) return;
    this.sound.playRelicPick();
    this.debriefData = null;
    this.view = 'battle';
    this.engine.syncPlayerStats({
      hp: res.hp,
      combo: this.manager.activeRun.combo,
      overdrive: this.manager.activeRun.overdrive,
    });
    this._prepareEncounter();
    if (typeof this.engine.triggerBorrowFX === 'function') {
      this.engine.triggerBorrowFX(res.borrowedCount);
    }
  }

  pickOption(origIdx) {
    if (this.lastOutcome) return;
    const enc = this.manager.getCurrentEncounter();
    if (!enc) return;
    const q = enc.question;
    if (q.isMultiSelect) {
      if (this.selectedOrig.includes(origIdx)) {
        this.selectedOrig = this.selectedOrig.filter((id) => id !== origIdx);
      } else if (this.selectedOrig.length < q.k.length) {
        this.selectedOrig = [...this.selectedOrig, origIdx];
      }
      this.sound.playUiClick();
      this.render();
      return;
    }

    this.selectedOrig = [origIdx];
    this.submitSelection();
  }

  submitSelection() {
    if (this.lastOutcome) return;
    const elapsed = performance.now() - this.strikeStartedAt;
    const outcome = this.manager.gradeSelection(this.selectedOrig, elapsed);
    this._applyOutcome(outcome);
  }

  revealWritten() {
    this.writtenRevealed = true;
    this.sound.playUiClick();
    this.render();
  }

  submitWrittenSelf(understood) {
    if (this.lastOutcome) return;
    const elapsed = performance.now() - this.strikeStartedAt;
    const outcome = this.manager.gradeWrittenSelf(understood, elapsed);
    this._applyOutcome(outcome);
  }

  submitPlayTennis() {
    if (this.lastOutcome) return;
    const elapsed = performance.now() - this.strikeStartedAt;
    const res = this.manager.gradePlayTennis(this.ptDraft, elapsed);
    if (!res) return;
    if (!res.valid) {
      this.ptError = res.error;
      this.render();
      return;
    }
    this.ptError = '';
    this._applyOutcome(res);
  }

  surrenderQuestion() {
    if (this.lastOutcome) return;
    const outcome = this.manager.surrenderQuestion();
    if (!outcome) return;
    this.lastOutcome = outcome;
    this.writtenRevealed = true;
    this.engine.syncPlayerStats({
      hp: outcome.hp,
      combo: outcome.combo,
      overdrive: outcome.overdrive,
    });
    if (typeof this.sound.playPowerDown === 'function') this.sound.playPowerDown();
    else this.sound.playShieldHit();

    if (typeof this.engine.triggerPlayerSurrender === 'function') {
      this.engine.triggerPlayerSurrender({ echoInjected: outcome.echoInjected });
    }
    this.render();
  }

  _applyOutcome(outcome) {
    if (!outcome) return;
    this.lastOutcome = outcome;
    this.engine.syncPlayerStats({
      hp: outcome.hp,
      combo: outcome.combo,
      overdrive: outcome.overdrive,
    });
    if (outcome.ok) {
      if (outcome.isBoss) this.sound.playBossKill();
      else this.sound.playPlasmaHit(outcome.combo);
      this.engine.triggerPlayerAttack({
        combo: outcome.combo,
        isCrit: outcome.isCrit,
        xp: outcome.points,
        damage: outcome.damage,
        killed: true,
      });
    } else if (outcome.basmaga && outcome.basmaga.blocked) {
      this.sound.playRelicPick();
      if (typeof this.engine.triggerBasmagaFX === 'function') this.engine.triggerBasmagaFX(true);
    } else {
      if (outcome.basmaga && outcome.basmaga.triggered && typeof this.engine.triggerBasmagaFX === 'function') {
        this.engine.triggerBasmagaFX(false);
      }
      if (outcome.duaRescued && typeof this.engine.triggerParentsDuaFX === 'function') {
        this.sound.playVictory();
        this.engine.triggerParentsDuaFX();
      } else {
        this.sound.playShieldHit();
      }
      this.engine.triggerEnemyCounter({ echoInjected: outcome.echoInjected });
    }
    this.render();
  }

  nextEncounter() {
    const step = this.manager.advanceEncounter();
    if (step.done) {
      this.debriefData = step;
      this.view = 'debrief';
      this.engine.setMode('overworld');
      if (step.victory) this.sound.playVictory();
      else this.sound.playDefeat();
      this.render();
      return;
    }
    this._prepareEncounter();
  }

  pickRelicReward(relicId) {
    this.manager.unlockRelic(relicId);
    this.sound.playRelicPick();
    if (this.debriefData) {
      this.debriefData.draftChoices = [];
      this.debriefData.pickedRelic = relicId;
    }
    this.render();
  }

  onShardPickup() {
    const od = this.manager.collectShard(12);
    this.sound.playShardPickup();
    this.engine.syncPlayerStats({ overdrive: od });
    const odEl = this.root.querySelector('[data-od-fill]');
    const odPct = this.root.querySelector('[data-od-pct]');
    if (odEl) odEl.style.width = `${Math.round(od)}%`;
    if (odPct) odPct.textContent = `${Math.round(od)}%`;
  }

  onGrazeHit() {
    this.sound.playShieldHit();
  }

  openCodex() {
    this.sound.playUiClick();
    this.codexOpen = true;
    this.render();
  }

  closeCodex() {
    this.codexOpen = false;
    this.render();
  }

  resetAll() {
    if (!window.confirm('Reset all XP, stars, relics, and mastery progress?')) return;
    this.manager.resetProgress();
    this.enterOverworld();
  }

  render() {
    let html = '';
    if (this.view === 'intro') html = this._renderIntro();
    else if (this.view === 'title') html = this._renderTitle();
    else if (this.view === 'overworld') html = this._renderOverworld();
    else if (this.view === 'battle') html = this._renderBattle();
    else if (this.view === 'debrief') html = this._renderDebrief();

    if (this.codexOpen) html += this._renderCodexModal();
    this.root.innerHTML = html;
    this._bindDomEvents();
  }

  _renderIntro() {
    return `
      <div class="intro-screen" data-act="skip-intro">
        <div class="intro-content">
          <div class="intro-kicker">✦ MR. PETER PRESENTS · @0PETERADEL ✦</div>
          <h1 class="intro-title">NEURAL VANGUARD</h1>
          <p class="intro-sub ar-text">١١٣ سؤال Machine Learning · تجربة قتال سينمائية بـ 12 طبقة جرافيكس</p>
          <div class="intro-bar"><span></span></div>
          <button class="btn btn-sm btn-ghost" data-act="skip-intro" style="margin-top:8px;">Skip Intro →</button>
        </div>
      </div>
    `;
  }

  _renderTitle() {
    const counts = this.manager.getMasteryCounts();
    const pct = Math.round((counts.mastered / counts.total) * 100);
    return `
      <div class="screen title-screen">
        <div class="title-card interactive">
          <div class="emblem-row">
            <span class="badge badge-cyan">⚡ ML ACTION-ROGUELITE</span>
            <span class="badge badge-gold">RANK ${this.manager.getRank()} · ${this.manager.save.xp} XP</span>
            <span class="badge badge-emerald">${counts.mastered}/${counts.total} MASTERED (${pct}%)</span>
          </div>
          <h1>NEURAL VANGUARD</h1>
          <p class="title-sub">
            Dodge corruption pulses, gather Synapse Shards, trigger bullet-time strikes, and conquer all 113 Machine Learning exam questions with Revenge Echoes &amp; Arabic intuition.
          </p>
          <p class="title-ar ar-text">
            ١١٣ سؤال Machine Learning جوه لعبة حقيقية: راوغ ضربات الخصم، اجمع الشظايا، اضرب في وقت الإبطاء، وكل غلطة ترجعلك كـ Echo علشان تثبت في المخ.
          </p>
          <div class="title-cta-row">
            <button class="btn btn-primary" data-act="overworld">▶ ENTER CITADEL</button>
            <button class="btn" data-act="start:${this.manager.getRecommendedSectorId()}">⚔ Quick Play Next Sector</button>
            <button class="btn btn-ghost" data-act="codex">📖 Neural Codex (113)</button>
          </div>
          <div class="quick-modes">
            <button class="mode-tile" data-act="start:survival">
              <span class="tile-icon">🔥</span>
              <strong>Survival Raid</strong>
              <small>3 shields · Best ${this.manager.save.survivalBest}</small>
            </button>
            <button class="mode-tile" data-act="start:forge">
              <span class="tile-icon">👻</span>
              <strong>Memory Forge</strong>
              <small>${counts.fractured} fractured to repair</small>
            </button>
            <button class="mode-tile" data-act="start:formula">
              <span class="tile-icon">∑</span>
              <strong>Formula Lab</strong>
              <small>9 numeric + PlayTennis</small>
            </button>
            <button class="mode-tile" data-act="start:exam">
              <span class="tile-icon">🏆</span>
              <strong>Exam Gauntlet</strong>
              <small>15-Q mixed mock run</small>
            </button>
          </div>
          <div class="title-stats">
            <span>🔥 Best Combo: <b>${this.manager.save.bestCombo}</b></span>
            <span>💎 Shards Collected: <b>${this.manager.save.totalShards}</b></span>
            <span>⭐ Saved: <b>${Object.keys(this.manager.save.stars).length}</b></span>
            <span>${this.manager.save.paceMode === 'turbo' ? '⚡ Turbo Pace' : '🎮 Action Pace'}</span>
            ${this._renderFxControls()}
            ${this._renderFsButton()}
            ${this._renderCreatorSignature('Made by Mr. Peter')}
          </div>
        </div>
      </div>
    `;
  }

  _renderOverworld() {
    const counts = this.manager.getMasteryCounts();
    const recId = this.manager.getRecommendedSectorId();
    const focusSectors = SECTORS.filter((s) => s.campaign === 'focus');
    const pastSectors = SECTORS.filter((s) => s.campaign === 'past');

    const renderCard = (sec) => {
      const p = this.manager.getSectorProgress(sec.id);
      const pct = Math.round((p.mastered / Math.max(1, p.total)) * 100);
      const starsStr = [1, 2, 3].map((n) => (p.stars >= n ? '★' : '☆')).join('');
      const isRec = sec.id === recId;
      return `
        <button class="sector-card ${isRec ? 'recommended' : ''}" data-act="start:${sec.id}">
          <div class="sector-top">
            <span class="sector-code">SECTOR ${sec.code} ${isRec ? '· RECOMMENDED' : ''}</span>
            <span class="sector-stars" aria-label="${p.stars} out of 3 stars">${starsStr}</span>
          </div>
          <h3>${esc(sec.name)} <span class="ar-text" style="font-size:13px;color:var(--muted);font-weight:500;">· ${esc(sec.ar)}</span></h3>
          <p>${esc(sec.desc)}</p>
          <div class="meter"><span style="width:${pct}%"></span></div>
          <div class="sector-foot">
            <span>${p.mastered}/${p.total} Mastered</span>
            <span style="color:var(--cyan);font-weight:700;">PLAY →</span>
          </div>
        </button>
      `;
    };

    const relicHtml = RELICS.map((r) => {
      const unlocked = this.manager.save.availableRelics.includes(r.id);
      const eq = this.manager.save.relics.includes(r.id);
      return `
        <button
          class="relic-chip ${eq ? 'equipped' : ''} ${unlocked ? '' : 'locked'}"
          data-act="toggle-relic:${r.id}"
          title="${esc(r.short)} — ${esc(r.ar)}"
          ${unlocked ? '' : 'disabled'}
        >
          <span>${r.icon}</span>
          <span>${esc(r.name)}</span>
          ${unlocked ? `<span>${eq ? '✓' : '+'}</span>` : '<span>🔒</span>'}
        </button>
      `;
    }).join('');

    return `
      <div class="screen interactive">
        <div class="overworld-shell">
          <div class="top-strip">
            <div class="top-strip-left">
              <button class="btn btn-sm" data-act="title">← Title</button>
              <strong style="font-size:18px;">CITADEL SECTOR MAP</strong>
              <span class="badge badge-gold">RANK ${this.manager.getRank()} · ${this.manager.save.xp} XP</span>
              <span class="badge badge-emerald">${counts.mastered}/113 Mastered</span>
              ${counts.fractured ? `<span class="badge badge-crimson">${counts.fractured} Fractured</span>` : ''}
            </div>
            <div class="top-strip-right">
              ${this._renderFxControls()}
              ${this._renderFsButton()}
              <button class="btn btn-sm" data-act="pace">${this.manager.save.paceMode === 'turbo' ? '⚡ Turbo' : '🎮 Action'}</button>
              <button class="btn btn-sm" data-act="mute">${this.sound.muted ? '🔇 Muted' : '🔊 SFX'}</button>
              <button class="btn btn-sm" data-act="music">${this.sound.musicEnabled ? '🎵 Synth On' : '🎵 Synth Off'}</button>
              <button class="btn btn-sm" data-act="codex">📖 Codex</button>
              <button class="btn btn-sm btn-danger" data-act="reset">Reset</button>
            </div>
          </div>

          <div class="relic-bar">
            <span class="badge badge-gold">RELIC LOADOUT (${this.manager.save.relics.length}/4)</span>
            ${relicHtml}
          </div>

          <section class="campaign-section">
            <div class="campaign-head">
              <h2>Focus Core Campaign · 53 Questions</h2>
              <span class="badge badge-cyan">HIGH PRIORITY PDF + WRITTEN BOSS</span>
            </div>
            <div class="sector-grid">${focusSectors.map(renderCard).join('')}</div>
          </section>

          <section class="campaign-section">
            <div class="campaign-head">
              <h2>Past Exam Citadel · 60 Questions</h2>
              <span class="badge badge-violet">REPEATED EXAMS &amp; CALCULATIONS</span>
            </div>
            <div class="sector-grid">${pastSectors.map(renderCard).join('')}</div>
          </section>

          <div style="text-align:center;margin-top:4px;">
            ${this._renderCreatorSignature('Crafted by Mr. Peter · NEURAL VANGUARD')}
          </div>
        </div>
      </div>
    `;
  }

  _renderBattle() {
    const run = this.manager.activeRun;
    const enc = this.manager.getCurrentEncounter();
    if (!run || !enc) return '';

    const shieldStr = Array.from({ length: Math.max(run.maxHp, run.hp) })
      .map((_, i) => (i < run.hp ? '◆' : '◇'))
      .join('');

    const topHud = `
      <div class="battle-hud-top interactive">
        <div class="hud-group">
          <button class="btn btn-sm btn-ghost" data-act="overworld">⏸ Map</button>
          <strong style="font-size:15px;">${esc(run.meta.title)}</strong>
          <span class="badge badge-cyan">Q ${enc.index + 1}/${enc.total}</span>
          ${enc.slot.isEcho ? '<span class="badge badge-violet">👻 ECHO</span>' : ''}
          ${enc.slot.isBoss ? '<span class="badge badge-gold">👑 BOSS</span>' : ''}
        </div>
        <div class="hud-group">
          ${run.meta.isExam ? '<span class="badge badge-gold">EXAM MODE</span>' : `<span class="shields" title="Shields">${shieldStr}</span>`}
          ${run.combo >= 2 ? `<span class="badge badge-gold">🔥 x${run.combo} ${run.combo >= 3 ? 'OVERDRIVE' : ''}</span>` : ''}
          <div class="overdrive-wrap">
            <span>⚡</span>
            <div class="overdrive-bar"><span data-od-fill style="width:${Math.round(run.overdrive)}%"></span></div>
            <span data-od-pct>${Math.round(run.overdrive)}%</span>
          </div>
          <button class="btn btn-sm" data-act="pace">${this.manager.save.paceMode === 'turbo' ? '⚡ Turbo' : '🎮 Action'}</button>
          ${this._renderFxControls()}
          ${this._renderFsButton()}
          <button class="btn btn-sm" data-act="mute">${this.sound.muted ? '🔇' : '🔊'}</button>
        </div>
      </div>
    `;

    const pwr = run.powerups || { basmagaCharges: 0, basmagaArmed: false, postponeCharges: 0, duaCharges: 0 };
    const st = typeof this.engine.getActiveStatus === 'function' ? this.engine.getActiveStatus() : { freezeTimer: 0, debuffs: {} };
    const activeDebuffs = [];
    if (st.freezeTimer > 0) activeDebuffs.push(`<span class="badge badge-cyan ar-text">❄ الوقت متجمّد ${st.freezeTimer.toFixed(1)}s</span>`);
    if (st.debuffs?.coursework > 0) activeDebuffs.push(`<span class="badge badge-gold ar-text">📝 أعمال السنة</span>`);
    if (st.debuffs?.morning10am > 0) activeDebuffs.push(`<span class="badge badge-cyan ar-text">🕙 الامتحان 10 الصبح</span>`);
    if (st.debuffs?.surpriseQuiz > 0) activeDebuffs.push(`<span class="badge badge-crimson ar-text">⚡ كويز مفاجئ</span>`);

    const actionPowerupRow = `
      <div class="powerup-strip">
        <button class="btn btn-sm" data-act="postpone" title="تجميد الوقت والأمواج (غير محدود)">
          ❄ <span class="ar-text">تأجيل الامتحان</span> [F]
        </button>
        ${activeDebuffs.join('')}
      </div>
    `;

    if (this.phase === 'action') {
      return `
        <div class="screen battle-screen">
          ${topHud}
          <div class="action-dock interactive">
            ${actionPowerupRow}
            <div class="mobile-controls">
              <button class="btn btn-sm" data-act="dash">💨 Dash</button>
              <button class="btn btn-sm btn-primary" data-act="engage">⚡ Strike</button>
            </div>
            <div class="action-pill">
              <span class="action-hint"><b>WASD / Drag</b> Dodge · <b>Space</b> Dash · <b>Click Enemy or [E]</b> Strike</span>
              <button class="btn btn-primary" data-act="engage">⚡ SYNAPSE STRIKE [E]</button>
            </div>
          </div>
        </div>
      `;
    }

    return `
      <div class="screen battle-screen">
        ${topHud}
        <div class="strike-wrap interactive">
          ${this._renderStrikeDeck(enc, run)}
        </div>
      </div>
    `;
  }

  _renderStrikeDeck(enc, run) {
    const q = enc.question;
    const isStarred = this.manager.isStarred(q.id);
    const typeLabel = q.isPlayTennis
      ? 'PlayTennis Final Boss'
      : q.isWritten
        ? 'Written Recall'
        : q.isMultiSelect
          ? `Select ${q.k.length}`
          : q.o.length === 2
            ? 'True / False'
            : q.kind === 'calc'
              ? 'Calculation'
              : 'MCQ';

    const pwr = run.powerups || { duaCharges: 0 };
    const showFilterBtn = !this.lastOutcome && !q.isWritten && !q.isMultiSelect && q.o.length === 4 && run.charges.filter50 > 0;
    const showHintBtn = !this.lastOutcome && !enc.slot.hintUsed && run.charges.hintScan > 0 && q.ex;

    let bodyHtml = '';
    if (q.isPlayTennis) {
      bodyHtml = this._renderPlayTennisBody();
    } else if (q.isWritten) {
      bodyHtml = this._renderWrittenBody(q);
    } else {
      bodyHtml = this._renderOptionsBody(enc);
    }

    const feedbackHtml = this.lastOutcome ? this._renderAnchor(q, this.lastOutcome, run) : '';

    return `
      <div class="strike-deck ${enc.slot.isEcho ? 'echo-mode' : ''}">
        <div class="strike-meta">
          <div class="hud-group">
            <span class="badge badge-cyan">${esc(q.topicName)}</span>
            <span class="badge">${esc(typeLabel)}</span>
            ${q.isHighYield ? `<span class="badge badge-gold">🔥 ${q.papers} EXAMS</span>` : ''}
            ${enc.slot.isEcho ? '<span class="badge badge-violet">👻 REVENGE ECHO · REDEMPTION</span>' : ''}
          </div>
          <div class="strike-tools">
            ${showFilterBtn ? `<button class="btn btn-sm" data-act="filter50" title="حادي بادي: يحذف اختيارين غلط">⚡ <span class="ar-text">حادي بادي</span> (${run.charges.filter50}) [R]</button>` : ''}
            <button class="btn btn-sm" data-act="postpone" title="تجميد الوقت والأمواج (غير محدود)">❄ <span class="ar-text">تأجيل الامتحان</span> [F]</button>
            ${showHintBtn ? `<button class="btn btn-sm btn-gold" data-act="hint" title="Hint via البصمجة">🎲 <span class="ar-text">البصمجة · تلميح</span> (${run.charges.hintScan}) [H]</button>` : ''}
            ${!this.lastOutcome ? `<button class="btn btn-sm btn-surrender" data-act="dua" ${pwr.duaCharges <= 0 ? 'disabled' : ''} title="Auto-rescues on lethal hit or click for shield restore">🤲 <span class="ar-text">دعاء الوالدين</span> (${pwr.duaCharges})</button>` : ''}
            ${!this.lastOutcome ? `<button class="btn btn-sm btn-surrender ${enc.slot.hintUsed ? 'highlighted' : ''}" data-act="surrender" title="Give up on this question (0 XP) and reveal the answer">🏳 Reveal (0 XP)</button>` : ''}
            <button class="btn btn-sm" data-act="star">${isStarred ? '★ Saved' : '☆ Save'} [S]</button>
          </div>
        </div>
        <h2 class="q-stem">${esc(q.q)}</h2>
        ${enc.slot.hintUsed && !this.lastOutcome ? `<div class="hint-box ar-text">🎲 تلميح البصمجة: ${esc(q.ex)}</div>` : ''}
        ${bodyHtml}
        ${feedbackHtml}
      </div>
    `;
  }

  _renderOptionsBody(enc) {
    const q = enc.question;
    const locked = Boolean(this.lastOutcome);
    const colsClass = q.o.length === 2 ? 'options-grid' : 'options-grid';

    const opts = enc.slot.optionOrder
      .map((origIdx, displayIdx) => {
        const isElim = enc.slot.eliminated.includes(origIdx);
        const isSel = this.selectedOrig.includes(origIdx);
        const isRight = q.k.includes(origIdx);
        let cls = 'opt-btn';
        if (locked) {
          if (isRight) cls += ' correct';
          else if (isSel) cls += ' incorrect';
        } else if (isSel) {
          cls += ' selected';
        }
        if (isElim) cls += ' eliminated';

        return `
          <button
            class="${cls}"
            data-act="opt:${origIdx}"
            ${locked || isElim ? 'disabled' : ''}
          >
            <span class="opt-key">${displayIdx + 1}</span>
            <span class="opt-label">${esc(q.o[origIdx])}</span>
            ${locked && isRight ? '<span aria-hidden="true">✓</span>' : ''}
            ${locked && !isRight && isSel ? '<span aria-hidden="true">✕</span>' : ''}
          </button>
        `;
      })
      .join('');

    const confirmRow =
      q.isMultiSelect && !locked
        ? `
          <div class="multi-confirm-row">
            <span class="badge">${this.selectedOrig.length} / ${q.k.length} selected</span>
            <button class="btn btn-primary" data-act="submit-multi" ${this.selectedOrig.length === q.k.length ? '' : 'disabled'}>
              ⚡ FIRE STRIKE [Enter]
            </button>
          </div>
        `
        : '';

    return `<div class="${colsClass}">${opts}</div>${confirmRow}`;
  }

  _renderWrittenBody(q) {
    const rev = this.writtenRevealed || Boolean(this.lastOutcome);
    return `
      <textarea
        class="input"
        id="written-input"
        rows="3"
        placeholder="Write your recall answer here, or explain it aloud first..."
        ${rev ? 'disabled' : ''}
      >${esc(this.writtenDraft)}</textarea>
      ${
        !rev
          ? `<div class="multi-confirm-row"><button class="btn btn-primary" data-act="reveal-written">👁 Reveal Model Answer [Enter]</button></div>`
          : !this.lastOutcome
            ? `
              <div class="anchor-panel" style="border-color:rgba(56,232,255,0.5);background:rgba(14,28,58,0.92);">
                <p class="anchor-steps">${esc(q.steps)}</p>
                <p class="anchor-ar ar-text">${esc(q.ex)}</p>
                <div class="anchor-actions">
                  <button class="btn btn-danger" data-act="written-grade:0">✕ Need Review (Spawn Echo)</button>
                  <button class="btn btn-primary" data-act="written-grade:1">✓ Got It Right (Strike!)</button>
                </div>
              </div>
            `
            : ''
      }
    `;
  }

  _renderPlayTennisBody() {
    const locked = Boolean(this.lastOutcome);
    const rows = PLAY_TENNIS_TABLE.map(
      (r) => `<tr><td>${esc(r.feature)}</td><td>${r.yes}</td><td>${r.no}</td></tr>`
    ).join('');

    return `
      <table class="pt-table">
        <thead><tr><th>Feature Count</th><th>Yes</th><th>No</th></tr></thead>
        <tbody>${rows}</tbody>
      </table>
      <div class="pt-grid">
        <div class="field">
          <label for="pt-yes">Score (Yes)</label>
          <input class="input" id="pt-yes" inputmode="decimal" placeholder="0.0053" value="${esc(this.ptDraft.yes)}" ${locked ? 'disabled' : ''} />
        </div>
        <div class="field">
          <label for="pt-no">Score (No)</label>
          <input class="input" id="pt-no" inputmode="decimal" placeholder="0.0206" value="${esc(this.ptDraft.no)}" ${locked ? 'disabled' : ''} />
        </div>
        <div class="field">
          <label for="pt-pct">P(No | X) %</label>
          <input class="input" id="pt-pct" inputmode="decimal" placeholder="79.5" value="${esc(this.ptDraft.pct)}" ${locked ? 'disabled' : ''} />
        </div>
        <div class="field">
          <label for="pt-label">Prediction</label>
          <select class="input" id="pt-label" ${locked ? 'disabled' : ''}>
            <option value="">—</option>
            <option value="Yes" ${this.ptDraft.label === 'Yes' ? 'selected' : ''}>Yes</option>
            <option value="No" ${this.ptDraft.label === 'No' ? 'selected' : ''}>No</option>
          </select>
        </div>
      </div>
      ${this.ptError ? `<div class="text-error ar-text">${esc(this.ptError)}</div>` : ''}
      ${!locked ? `<div class="multi-confirm-row"><button class="btn btn-gold" data-act="submit-pt">⚔ UNLEASH FINAL STRIKE</button></div>` : ''}
    `;
  }

  _renderAnchor(q, outcome, run) {
    const correctText = q.isWritten
      ? ''
      : q.k.map((idx) => esc(q.o[idx])).join(' + ');

    const isExamHidden = run.meta.isExam && !outcome.ok && false; // show instant learning feedback in anchor
    const headline = outcome.surrendered
      ? `SURRENDERED · 0 XP${outcome.echoInjected ? ' · REVENGE ECHO QUEUED' : ''}`
      : outcome.basmaga?.blocked
        ? `🎲 البصمجة أنقذتك! SHIELD SAVED · +10 XP`
        : outcome.duaRescued
          ? `🤲 دعاء الوالدين أنقذك! SHIELDS RESTORED`
          : outcome.ok
            ? `${outcome.isEcho ? 'ECHO BANISHED!' : outcome.isBoss ? 'BOSS SHATTERED!' : 'DIRECT HIT!'} · +${outcome.points} XP${outcome.isCrit ? ' · CRIT!' : ''}${outcome.shieldGained ? ' · +1 SHIELD!' : ''}`
            : `SHIELD DAMAGED${outcome.basmaga?.triggered ? ' (البصمجة فرقعت!)' : ''}${outcome.echoInjected ? ' · REVENGE ECHO QUEUED!' : ''}`;

    return `
      <div class="anchor-panel ${outcome.ok ? '' : 'miss'}" aria-live="polite">
        <div class="anchor-head">
          <strong>${headline}</strong>
          ${outcome.parts !== null && outcome.parts !== undefined ? `<span class="badge badge-gold">${outcome.parts} / 4 parts accurate</span>` : ''}
        </div>
        ${!isExamHidden && correctText ? `<p style="margin:0 0 6px;font-size:13.5px;color:#d6f5ff;"><b>Answer:</b> ${correctText}</p>` : ''}
        ${q.steps ? `<p class="anchor-steps">${esc(q.steps)}</p>` : ''}
        ${q.ex ? `<p class="anchor-ar ar-text">🧠 ${esc(q.ex)}</p>` : ''}
        <div class="anchor-actions">
          <button class="btn btn-primary" data-act="next">
            ${run.pos + 1 >= run.queue.length || (!run.meta.isExam && run.hp <= 0) ? '🏁 View Mission Report [Enter]' : 'NEXT ENCOUNTER [Enter] →'}
          </button>
        </div>
      </div>
    `;
  }

  _renderDebrief() {
    const d = this.debriefData;
    const run = this.manager.activeRun;
    if (!d || !run) return '';
    const accPct = Math.round((d.acc || 0) * 100);
    const starsStr = [1, 2, 3].map((n) => (d.stars >= n ? '★' : '☆')).join(' ');
    const recNext = this.manager.getRecommendedSectorId();

    const draftHtml =
      d.draftChoices && d.draftChoices.length
        ? `
          <h3 style="margin:18px 0 6px;color:var(--gold);">🎁 Choose a New Relic</h3>
          <div class="relic-draft-grid">
            ${d.draftChoices
              .map(
                (r) => `
                <button class="relic-card" data-act="pick-relic:${r.id}">
                  <span class="big-icon">${r.icon}</span>
                  <strong>${esc(r.name)}</strong>
                  <small style="color:var(--muted);">${esc(r.short)}</small>
                  <small class="ar-text" style="color:#ffeab3;">${esc(r.ar)}</small>
                </button>
              `
              )
              .join('')}
          </div>
        `
        : d.pickedRelic
          ? `<div class="badge badge-gold" style="margin:12px 0;">✓ Relic equipped and saved!</div>`
          : '';

    return `
      <div class="modal-overlay">
        <div class="modal-card">
          <div class="modal-head">
            <div>
              <span class="badge ${d.victory ? 'badge-emerald' : 'badge-crimson'}">${d.victory ? 'SECTOR CLEARED' : 'SHIELDS DEPLETED'}</span>
              <h2 style="margin-top:8px;">${esc(run.meta.title)} — ${d.victory ? 'Victory!' : 'Regroup & Retry'}</h2>
            </div>
            <div style="font-size:28px;color:var(--gold);letter-spacing:3px;">${starsStr}</div>
          </div>

          <div class="summary-grid">
            <div class="summary-stat"><strong>${accPct}%</strong><span>Accuracy (${d.correct}/${d.total})</span></div>
            <div class="summary-stat"><strong style="color:var(--emerald);">+${d.xpEarned}</strong><span>XP Earned</span></div>
            <div class="summary-stat"><strong style="color:var(--gold);">x${d.bestCombo}</strong><span>Best Combo</span></div>
            <div class="summary-stat"><strong style="color:var(--violet);">${d.shards}</strong><span>Shards Collected</span></div>
          </div>

          ${
            !d.victory
              ? `
                <div style="margin:14px 0;padding:14px 16px;border-radius:14px;border:1px solid rgba(255,209,102,0.55);background:rgba(56,40,14,0.45);display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;">
                  <div class="ar-text" style="color:#fff2cc;font-size:15px;">
                    <strong>خلصت المحاولات؟</strong> تقدر تستلف دروع من غير حد وتكمّل من مكانك، أو تعيد الجولة من الأول.
                    ${run.borrowedCount > 0 ? `<br><small style="color:#ffe299;">تم الاستلاف ${run.borrowedCount} مرة — كمّل المذاكرة!</small>` : ''}
                  </div>
                  <button class="btn btn-gold" data-act="borrow-shields">📱 <span class="ar-text">سلفني شكراً (+3 دروع وكمّل)</span></button>
                </div>
              `
              : ''
          }

          ${draftHtml}

          <div class="anchor-actions" style="justify-content:space-between;margin-top:20px;">
            <button class="btn" data-act="overworld">← Sector Map</button>
            ${this._renderCreatorSignature('Made by Mr. Peter')}
            <div class="hud-group">
              ${!d.victory ? `<button class="btn" data-act="restart-run">↻ <span class="ar-text">إعادة من الأول</span></button>` : ''}
              ${d.missedIds.length ? `<button class="btn btn-danger" data-act="retry-missed">↻ Retry ${d.missedIds.length} Missed</button>` : ''}
              <button class="btn btn-primary" data-act="start:${recNext}">▶ Next Sector</button>
            </div>
          </div>
        </div>
      </div>
    `;
  }

  _renderCodexModal() {
    const qStr = this.codexQuery.trim().toLowerCase();
    const filtered = this.manager.questions.filter((q) => {
      if (this.codexTopic !== 'all' && String(q.ch) !== String(this.codexTopic)) return false;
      const st = this.manager.getMasteryState(q.id);
      if (this.codexFilter === 'fractured' && st !== 'fractured') return false;
      if (this.codexFilter === 'starred' && !this.manager.isStarred(q.id)) return false;
      if (this.codexFilter === 'high' && !q.isHighYield) return false;
      if (!qStr) return true;
      return (
        q.q.toLowerCase().includes(qStr) ||
        q.topicName.toLowerCase().includes(qStr) ||
        q.ex.toLowerCase().includes(qStr)
      );
    });

    const topicOpts = ['<option value="all">All Topics (113)</option>']
      .concat(
        '<option value="0">Focus Core PDF</option>',
        TOPICS.map((t, i) => `<option value="${i + 2}" ${String(this.codexTopic) === String(i + 2) ? 'selected' : ''}>${esc(t)}</option>`)
      )
      .join('');

    const items = filtered
      .slice(0, 120)
      .map((q) => {
        const st = this.manager.getMasteryState(q.id);
        const stColor = st === 'mastered' ? 'badge-emerald' : st === 'fractured' ? 'badge-crimson' : st === 'learning' ? 'badge-gold' : '';
        const ansText = q.isWritten ? q.steps : q.k.map((i) => q.o[i]).join(' + ');
        return `
          <details class="codex-item">
            <summary>
              <span class="badge ${stColor}">#${q.id + 1}</span>
              <span style="flex:1;">${esc(q.q)}</span>
              ${q.isHighYield ? `<span class="badge badge-gold">${q.papers}x</span>` : ''}
            </summary>
            <div class="codex-body">
              <p style="margin:10px 0 6px;"><b>Answer:</b> ${esc(ansText)}</p>
              ${q.ex ? `<p class="ar-text" style="margin:0 0 8px;color:#fff2cc;">🧠 ${esc(q.ex)}</p>` : ''}
              <button class="btn btn-sm btn-primary" data-act="duel:${q.id}">⚔ Duel This Question</button>
            </div>
          </details>
        `;
      })
      .join('');

    return `
      <div class="modal-overlay" data-act="codex-backdrop">
        <div class="modal-card wide" onclick="event.stopPropagation()">
          <div class="modal-head">
            <h2>📖 Neural Codex (${filtered.length} / 113)</h2>
            <button class="btn btn-sm" data-act="close-codex">✕ Close [Esc]</button>
          </div>
          <div class="codex-controls">
            <input class="input" id="codex-search" placeholder="Search questions, topics, sigmoid, Bayes..." value="${esc(this.codexQuery)}" />
            <select class="input" id="codex-topic" style="max-width:220px;">${topicOpts}</select>
            <select class="input" id="codex-filter" style="max-width:170px;">
              <option value="all" ${this.codexFilter === 'all' ? 'selected' : ''}>All Status</option>
              <option value="high" ${this.codexFilter === 'high' ? 'selected' : ''}>High Yield (3+)</option>
              <option value="fractured" ${this.codexFilter === 'fractured' ? 'selected' : ''}>Fractured</option>
              <option value="starred" ${this.codexFilter === 'starred' ? 'selected' : ''}>Saved ★</option>
            </select>
          </div>
          <div class="codex-list">${items || '<p style="color:var(--muted);">No matching questions.</p>'}</div>
        </div>
      </div>
    `;
  }

  _bindDomEvents() {
    this.root.querySelectorAll('[data-act]').forEach((el) => {
      el.addEventListener('click', () => {
        const act = el.getAttribute('data-act') || '';
        if (act === 'skip-intro') this.finishIntro();
        else if (act === 'title') this.returnTitle();
        else if (act === 'overworld') this.enterOverworld();
        else if (act === 'fullscreen') this.toggleFullscreen();
        else if (act === 'codex') this.openCodex();
        else if (act === 'close-codex' || act === 'codex-backdrop') this.closeCodex();
        else if (act === 'pace') this.togglePaceMode();
        else if (act === 'grade') this.toggleColorGrade();
        else if (act === 'mute') this.toggleMute();
        else if (act === 'music') this.toggleMusic();
        else if (act === 'reset') this.resetAll();
        else if (act === 'dash') this.engine.triggerDash();
        else if (act === 'engage') this.engageStrike();
        else if (act === 'filter50') this.useFilter50();
        else if (act === 'hint') this.useHintScan();
        else if (act === 'basmaga') this.useBasmaga();
        else if (act === 'postpone') this.usePostponeExam();
        else if (act === 'dua') this.useParentsDuaManual();
        else if (act === 'surrender') this.surrenderQuestion();
        else if (act === 'star') this.toggleStar();
        else if (act === 'submit-multi') this.submitSelection();
        else if (act === 'reveal-written') this.revealWritten();
        else if (act === 'submit-pt') this.submitPlayTennis();
        else if (act === 'next') this.nextEncounter();
        else if (act === 'borrow-shields') this.borrowShieldsAndContinue();
        else if (act === 'restart-run' && this.manager.activeRun) this.startMode(this.manager.activeRun.modeId);
        else if (act === 'retry-missed' && this.debriefData) this.startMode('retry', this.debriefData.missedIds);
        else if (act.startsWith('start:')) this.startMode(act.slice(6));
        else if (act.startsWith('duel:')) {
          this.codexOpen = false;
          this.startMode(`duel:${act.slice(5)}`);
        } else if (act.startsWith('opt:')) this.pickOption(Number(act.slice(4)));
        else if (act.startsWith('written-grade:')) this.submitWrittenSelf(act.endsWith(':1'));
        else if (act.startsWith('toggle-relic:')) {
          this.manager.toggleRelicEquip(act.slice(13));
          this.sound.playUiClick();
          this.render();
        } else if (act.startsWith('pick-relic:')) {
          this.pickRelicReward(act.slice(11));
        }
      });
    });

    const writtenEl = this.root.querySelector('#written-input');
    if (writtenEl) {
      writtenEl.addEventListener('input', (e) => {
        this.writtenDraft = e.target.value;
      });
    }

    ['yes', 'no', 'pct'].forEach((k) => {
      const el = this.root.querySelector(`#pt-${k}`);
      if (el) el.addEventListener('input', (e) => { this.ptDraft[k] = e.target.value; });
    });
    const ptLabel = this.root.querySelector('#pt-label');
    if (ptLabel) ptLabel.addEventListener('change', (e) => { this.ptDraft.label = e.target.value; });

    const search = this.root.querySelector('#codex-search');
    if (search) {
      search.addEventListener('input', (e) => {
        this.codexQuery = e.target.value;
        const pos = e.target.selectionStart;
        this.render();
        const next = this.root.querySelector('#codex-search');
        if (next) {
          next.focus();
          next.setSelectionRange(pos, pos);
        }
      });
    }
    const topicSel = this.root.querySelector('#codex-topic');
    if (topicSel) {
      topicSel.addEventListener('change', (e) => {
        this.codexTopic = e.target.value;
        this.render();
      });
    }
    const filterSel = this.root.querySelector('#codex-filter');
    if (filterSel) {
      filterSel.addEventListener('change', (e) => {
        this.codexFilter = e.target.value;
        this.render();
      });
    }
  }
}
