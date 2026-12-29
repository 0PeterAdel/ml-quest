/**
 * Campaign, Spaced-Repetition (Revenge Echoes), Roguelite Relics, Grading & Persistence.
 * Pure ES module with zero DOM dependencies so it is directly unit-testable in Node.
 */

import { resolveBasmaga } from './UniArsenal.js';

export const SAVE_KEY = 'neural-vanguard-ml-v1';

export const PLAY_TENNIS_TARGETS = {
  scoreYes: 0.00529100529,
  scoreNo: 0.02057142857,
  probNoPct: 79.541735,
  scoreTol: 0.00005,
  pctTol: 0.05,
  prediction: 'No',
};

export const RELICS = [
  {
    id: 'filter50',
    name: 'حادي بادي',
    icon: '⚡',
    short: 'حادي بادي: يحذف اختيارين غلط (1/run)',
    ar: 'يحذف اختيارين غلط مرة واحدة في الجولة',
  },
  {
    id: 'hintScan',
    name: 'Oracle Scanner',
    icon: '👁',
    short: 'Preview Arabic hint before answering (2/run)',
    ar: 'يعرض تلميح عربي قبل ما تجاوب مرتين',
  },
  {
    id: 'aegisRegen',
    name: 'Aegis Capacitor',
    icon: '🛡',
    short: '+1 Shield every 4-combo (max 4)',
    ar: 'يرجعلك درع كل ٤ إجابات صح متتالية',
  },
  {
    id: 'overclock',
    name: 'Overclock Core',
    icon: '🔥',
    short: '+50% XP & faster Overdrive gain',
    ar: 'خبرة +٥٠٪ وشحن أسرع للـOverdrive',
  },
  {
    id: 'timeAnchor',
    name: 'Time Anchor',
    icon: '⏱',
    short: 'Slows enemy projectiles by 40%',
    ar: 'يبطئ ضربات الخصم ٤٠٪ في الساحة',
  },
  {
    id: 'critMatrix',
    name: 'Crit Matrix',
    icon: '💎',
    short: '+40% Boss damage on answers under 12s',
    ar: 'ضرر +٤٠٪ لو جاوبت في أقل من ١٢ ثانية',
  },
];

export const SECTORS = [
  { id: 'p0', campaign: 'focus', index: 0, code: '01', name: 'Signal Breach', ar: 'خرق الإشارة', archetype: 'sentinel', color: '#38e8ff', range: [60, 70], desc: 'Core definitions & learning paradigms (PDF 1–10)' },
  { id: 'p1', campaign: 'focus', index: 1, code: '02', name: 'Gradient Forge', ar: 'مصهر التدرج', archetype: 'colossus', color: '#ff9d42', range: [70, 80], desc: 'Linear regression, cost & gradient descent (PDF 11–20)' },
  { id: 'p2', campaign: 'focus', index: 2, code: '03', name: 'Sigmoid Spire', ar: 'برج السيجمويد', archetype: 'weaver', color: '#c47dff', range: [80, 90], desc: 'Classification, probability & boundaries (PDF 21–30)' },
  { id: 'p3', campaign: 'focus', index: 3, code: '04', name: 'Truth Protocol', ar: 'بروتوكول الحقيقة', archetype: 'hydra', color: '#ff6e9c', range: [90, 100], desc: 'Generalization, overfitting & validation (PDF 31–40)' },
  { id: 'p4', campaign: 'focus', index: 4, code: '05', name: 'Model Reactor', ar: 'مفاعل النماذج', archetype: 'oracle', color: '#53f2b6', range: [100, 110], desc: 'KNN, Bayes, evaluation & clustering (PDF 41–50)' },
  { id: 'p5', campaign: 'focus', index: 5, code: '06', name: 'Final Singularity', ar: 'نقطة التفرد الأخيرة', archetype: 'leviathan', color: '#ffd166', range: [110, 113], desc: 'Written recalls & PlayTennis Final Boss (PDF 51–53)' },

  { id: 'r0', campaign: 'past', index: 6, code: '07', name: 'Most Repeated', ar: 'الأكثر تكراراً', archetype: 'sentinel', color: '#38e8ff', range: [0, 10], desc: 'Highest-frequency past exam questions' },
  { id: 'r1', campaign: 'past', index: 7, code: '08', name: 'Core Patterns', ar: 'الأنماط الأساسية', archetype: 'colossus', color: '#ff9d42', range: [10, 20], desc: 'Repeated linear & logistic regression patterns' },
  { id: 'r2', campaign: 'past', index: 8, code: '09', name: 'Tree & Model Mix', ar: 'مزيج الأشجار والنماذج', archetype: 'hydra', color: '#ff6e9c', range: [20, 30], desc: 'Decision trees, KNN & model comparison' },
  { id: 'r3', campaign: 'past', index: 9, code: '10', name: 'Metrics & Methods', ar: 'المقاييس والطرق', archetype: 'oracle', color: '#53f2b6', range: [30, 40], desc: 'Evaluation metrics, precision, recall & tuning' },
  { id: 'r4', campaign: 'past', index: 10, code: '11', name: 'Applied Review', ar: 'المراجعة التطبيقية', archetype: 'weaver', color: '#c47dff', range: [40, 50], desc: 'Applied calculations & data science scenarios' },
  { id: 'r5', campaign: 'past', index: 11, code: '12', name: 'Final Check', ar: 'الفحص النهائي', archetype: 'leviathan', color: '#ffd166', range: [50, 60], desc: 'Past exam final mix & numeric boss checks' },
];

export function shuffle(arr, rng = Math.random) {
  const copy = arr.slice();
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function getSectorById(id) {
  return SECTORS.find((s) => s.id === id) || null;
}

export function createDefaultSave() {
  return {
    version: 1,
    xp: 0,
    bestCombo: 0,
    survivalBest: 0,
    totalShards: 0,
    paceMode: 'action', // 'action' | 'turbo'
    mastery: {}, // { [qId]: 'unseen' | 'fractured' | 'learning' | 'mastered' }
    sectorStats: {}, // { [sectorId]: { bestAcc, stars, clears, bestScore } }
    stars: {}, // bookmarked question IDs: { [qId]: true }
    relics: ['filter50', 'hintScan'],
    availableRelics: ['filter50', 'hintScan'],
  };
}

function getDefaultStorage() {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    return null;
  }
  return null;
}

export class CampaignManager {
  constructor(questions, storage = getDefaultStorage(), rng = Math.random) {
    this.questions = questions;
    this.storage = storage;
    this.rng = rng;
    this.save = this.load();
    this.activeRun = null;
  }

  load() {
    const fallback = createDefaultSave();
    if (!this.storage) return fallback;
    try {
      const raw = this.storage.getItem(SAVE_KEY);
      if (!raw) return fallback;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object') return fallback;
      return {
        ...fallback,
        ...parsed,
        mastery: parsed.mastery && typeof parsed.mastery === 'object' ? parsed.mastery : {},
        sectorStats: parsed.sectorStats && typeof parsed.sectorStats === 'object' ? parsed.sectorStats : {},
        stars: parsed.stars && typeof parsed.stars === 'object' ? parsed.stars : {},
        relics: Array.isArray(parsed.relics) && parsed.relics.length ? parsed.relics : fallback.relics.slice(),
        availableRelics:
          Array.isArray(parsed.availableRelics) && parsed.availableRelics.length
            ? parsed.availableRelics
            : fallback.availableRelics.slice(),
      };
    } catch {
      return fallback;
    }
  }

  persist() {
    if (!this.storage) return false;
    try {
      this.storage.setItem(SAVE_KEY, JSON.stringify(this.save));
      return true;
    } catch {
      return false;
    }
  }

  resetProgress() {
    this.save = createDefaultSave();
    this.activeRun = null;
    this.persist();
  }

  getRank() {
    return 1 + Math.floor(this.save.xp / 250);
  }

  getRankProgress() {
    return (this.save.xp % 250) / 250;
  }

  getMasteryState(qId) {
    return this.save.mastery[qId] || 'unseen';
  }

  getMasteryCounts() {
    let mastered = 0;
    let learning = 0;
    let fractured = 0;
    for (const q of this.questions) {
      const st = this.getMasteryState(q.id);
      if (st === 'mastered') mastered += 1;
      else if (st === 'learning') learning += 1;
      else if (st === 'fractured') fractured += 1;
    }
    return {
      mastered,
      learning,
      fractured,
      unseen: this.questions.length - mastered - learning - fractured,
      total: this.questions.length,
    };
  }

  getRecommendedSectorId() {
    const firstUnclearedFocus = SECTORS.find(
      (s) => s.campaign === 'focus' && !(this.save.sectorStats[s.id]?.clears > 0)
    );
    if (firstUnclearedFocus) return firstUnclearedFocus.id;
    const firstUnclearedPast = SECTORS.find(
      (s) => s.campaign === 'past' && !(this.save.sectorStats[s.id]?.clears > 0)
    );
    return firstUnclearedPast ? firstUnclearedPast.id : 'p0';
  }

  getSectorProgress(sectorId) {
    const sec = getSectorById(sectorId);
    if (!sec) return { mastered: 0, total: 0, stars: 0, clears: 0 };
    const [start, end] = sec.range;
    let mastered = 0;
    for (let i = start; i < end; i += 1) {
      if (this.getMasteryState(i) === 'mastered') mastered += 1;
    }
    const stat = this.save.sectorStats[sectorId] || { stars: 0, clears: 0, bestAcc: 0 };
    return {
      mastered,
      total: end - start,
      stars: stat.stars || 0,
      clears: stat.clears || 0,
      bestAcc: stat.bestAcc || 0,
    };
  }

  toggleStar(qId) {
    if (this.save.stars[qId]) {
      delete this.save.stars[qId];
    } else {
      this.save.stars[qId] = true;
    }
    this.persist();
    return Boolean(this.save.stars[qId]);
  }

  isStarred(qId) {
    return Boolean(this.save.stars[qId]);
  }

  setPaceMode(mode) {
    this.save.paceMode = mode === 'turbo' ? 'turbo' : 'action';
    this.persist();
    return this.save.paceMode;
  }

  hasRelic(relicId) {
    return this.save.relics.includes(relicId);
  }

  toggleRelicEquip(relicId) {
    if (!this.save.availableRelics.includes(relicId)) return false;
    if (this.save.relics.includes(relicId)) {
      this.save.relics = this.save.relics.filter((id) => id !== relicId);
    } else {
      if (this.save.relics.length >= 4) {
        this.save.relics.shift();
      }
      this.save.relics.push(relicId);
    }
    this.persist();
    return true;
  }

  unlockRelic(relicId) {
    if (!RELICS.some((r) => r.id === relicId)) return false;
    if (!this.save.availableRelics.includes(relicId)) {
      this.save.availableRelics.push(relicId);
    }
    if (!this.save.relics.includes(relicId) && this.save.relics.length < 4) {
      this.save.relics.push(relicId);
    }
    this.persist();
    return true;
  }

  getRelicDraftChoices(count = 3) {
    const locked = RELICS.filter((r) => !this.save.availableRelics.includes(r.id));
    if (locked.length === 0) return [];
    return shuffle(locked, this.rng).slice(0, count);
  }

  buildEncounterIds(modeId) {
    const sector = getSectorById(modeId);
    if (sector) {
      const [start, end] = sector.range;
      const list = [];
      for (let i = start; i < end; i += 1) list.push(i);
      return list;
    }

    if (modeId === 'survival') {
      const high = this.questions.filter((q) => q.isHighYield && !q.isWritten).map((q) => q.id);
      const rest = this.questions.filter((q) => !q.isHighYield && !q.isWritten).map((q) => q.id);
      return [...shuffle(high, this.rng), ...shuffle(rest, this.rng)];
    }

    if (modeId === 'forge') {
      const fractured = this.questions.filter((q) => this.getMasteryState(q.id) === 'fractured').map((q) => q.id);
      const learning = this.questions.filter((q) => this.getMasteryState(q.id) === 'learning').map((q) => q.id);
      const unseen = this.questions.filter((q) => this.getMasteryState(q.id) === 'unseen').map((q) => q.id);
      const combined = [...shuffle(fractured, this.rng), ...shuffle(learning, this.rng), ...shuffle(unseen, this.rng)];
      return (combined.length ? combined : shuffle(this.questions.map((q) => q.id), this.rng)).slice(0, 12);
    }

    if (modeId === 'formula') {
      const calcIds = this.questions.filter((q) => q.kind === 'calc').map((q) => q.id);
      if (!calcIds.includes(112)) calcIds.push(112);
      return calcIds;
    }

    if (modeId === 'exam') {
      const testIds = this.questions.slice(60, 110).map((q) => q.id);
      const oldIds = this.questions.slice(0, 60).map((q) => q.id);
      const oldCalc = this.questions.filter((q) => q.kind === 'calc' && q.id < 60).map((q) => q.id);
      return shuffle(
        [
          ...shuffle(testIds.slice(0, 30), this.rng).slice(0, 5),
          ...shuffle(testIds.slice(30), this.rng).slice(0, 4),
          ...shuffle(oldIds.slice(0, 18), this.rng).slice(0, 3),
          ...shuffle(oldCalc, this.rng).slice(0, 3),
        ],
        this.rng
      );
    }

    if (modeId === 'retry') {
      const fractured = this.questions.filter((q) => this.getMasteryState(q.id) === 'fractured').map((q) => q.id);
      return shuffle(fractured, this.rng);
    }

    if (modeId === 'saved') {
      return this.questions.filter((q) => this.save.stars[q.id]).map((q) => q.id);
    }

    if (modeId.startsWith('topic:')) {
      const ch = Number(modeId.slice(6));
      return this.questions.filter((q) => q.ch === ch).map((q) => q.id);
    }

    if (modeId.startsWith('duel:')) {
      const qId = Number(modeId.slice(5));
      if (this.questions[qId]) return [qId];
    }

    return [60];
  }

  getModeMeta(modeId) {
    const sector = getSectorById(modeId);
    if (sector) return { id: sector.id, title: sector.name, ar: sector.ar, archetype: sector.archetype, color: sector.color, isSector: true, isExam: false, isSurvival: false };
    if (modeId === 'survival') return { id: 'survival', title: 'Survival Raid', ar: 'غارة البقاء', archetype: 'hydra', color: '#ff5c8a', isSector: false, isExam: false, isSurvival: true };
    if (modeId === 'forge') return { id: 'forge', title: 'Memory Forge', ar: 'مصهر الذاكرة', archetype: 'oracle', color: '#c47dff', isSector: false, isExam: false, isSurvival: false };
    if (modeId === 'formula') return { id: 'formula', title: 'Formula Lab', ar: 'مختبر المسائل', archetype: 'colossus', color: '#ff9d42', isSector: false, isExam: false, isSurvival: false };
    if (modeId === 'exam') return { id: 'exam', title: 'Exam Gauntlet', ar: 'امتحان تجريبي', archetype: 'leviathan', color: '#ffd166', isSector: false, isExam: true, isSurvival: false };
    if (modeId === 'retry') return { id: 'retry', title: 'Fracture Repair', ar: 'إصلاح الأخطاء', archetype: 'weaver', color: '#ff6e9c', isSector: false, isExam: false, isSurvival: false };
    if (modeId === 'saved') return { id: 'saved', title: 'Saved Arsenal', ar: 'الأسئلة المحفوظة', archetype: 'sentinel', color: '#53f2b6', isSector: false, isExam: false, isSurvival: false };
    if (modeId.startsWith('topic:')) {
      const ch = Number(modeId.slice(6));
      const q = this.questions.find((item) => item.ch === ch);
      return { id: modeId, title: q ? q.topicName : 'Topic Raid', ar: 'تدريب فصل', archetype: 'sentinel', color: '#38e8ff', isSector: false, isExam: false, isSurvival: false };
    }
    if (modeId.startsWith('duel:')) {
      return { id: modeId, title: 'Codex Duel', ar: 'مواجهة فردية', archetype: 'oracle', color: '#38e8ff', isSector: false, isExam: false, isSurvival: false };
    }
    return { id: modeId, title: 'Neural Arena', ar: 'الساحة العصبية', archetype: 'sentinel', color: '#38e8ff', isSector: false, isExam: false, isSurvival: false };
  }

  startRun(modeId, customIds = null) {
    const ids = customIds ? customIds.slice() : this.buildEncounterIds(modeId);
    if (!ids.length) return null;
    const meta = this.getModeMeta(modeId);
    const maxHp = meta.isSurvival ? 3 : 3;
    const queue = ids.map((qId, i) => ({
      qId,
      isEcho: false,
      isBoss: i === ids.length - 1 && !meta.isSurvival,
      optionOrder: this._makeOptionOrder(this.questions[qId]),
      eliminated: [],
      hintUsed: false,
    }));

    this.activeRun = {
      modeId,
      meta,
      queue,
      pos: 0,
      hp: maxHp,
      maxHp,
      combo: 0,
      bestCombo: 0,
      overdrive: 0, // 0..100
      shards: 0,
      xpEarned: 0,
      correctCount: 0,
      answeredCount: 0,
      echoedIds: {}, // ensure at most 1 echo injected per original question
      results: [], // { qId, isEcho, ok, selected, points, parts }
      charges: {
        filter50: this.hasRelic('filter50') ? 1 : 0,
        hintScan: this.hasRelic('hintScan') ? 2 : 0,
      },
      powerups: {
        basmagaCharges: 2,
        basmagaArmed: false,
        duaCharges: 1,
        postponeCharges: 1,
        shardCounter: 0,
      },
      borrowedCount: 0,
      finished: false,
      victory: false,
      startedAt: Date.now(),
    };
    return this.activeRun;
  }

  _makeOptionOrder(q) {
    if (!q || q.isWritten || !q.o.length) return [];
    const base = q.o.map((_, idx) => idx);
    // Keep True/False in canonical order so muscle memory works reliably.
    if (q.o.length === 2) return base;
    return shuffle(base, this.rng);
  }

  getCurrentEncounter() {
    if (!this.activeRun || this.activeRun.finished) return null;
    const slot = this.activeRun.queue[this.activeRun.pos];
    if (!slot) return null;
    return {
      slot,
      question: this.questions[slot.qId],
      index: this.activeRun.pos,
      total: this.activeRun.queue.length,
    };
  }

  collectShard(value = 10) {
    if (!this.activeRun) return 0;
    const mult = this.hasRelic('overclock') ? 1.5 : 1;
    this.activeRun.shards += 1;
    this.activeRun.overdrive = Math.min(100, this.activeRun.overdrive + value * mult);
    this.save.totalShards += 1;
    if (this.activeRun.powerups) {
      this.activeRun.powerups.shardCounter += 1;
      if (this.activeRun.powerups.shardCounter >= 5) {
        this.activeRun.powerups.shardCounter = 0;
        this.activeRun.powerups.postponeCharges += 1;
      }
    }
    return this.activeRun.overdrive;
  }

  /** Arm البصمجة lucky shield (60% block / 40% backfire). */
  armBasmaga() {
    const p = this.activeRun?.powerups;
    if (!p || p.basmagaArmed || p.basmagaCharges <= 0) return false;
    p.basmagaCharges -= 1;
    p.basmagaArmed = true;
    return true;
  }

  consumeBasmagaOnHit(rng = this.rng) {
    const p = this.activeRun?.powerups;
    if (!p || !p.basmagaArmed) return { triggered: false, blocked: false };
    p.basmagaArmed = false;
    const { blocked } = resolveBasmaga(rng);
    if (blocked) {
      this.activeRun.xpEarned += 10;
      this.save.xp += 10;
    }
    return { triggered: true, blocked };
  }

  /** Activate تأجيل الامتحان chrono-smoke freeze (4.5s, unlimited!). */
  triggerPostponeExam() {
    if (!this.activeRun) return 0;
    return 4.5;
  }

  /** Trigger دعاء الوالدين rescue shield (restores HP to >=2). */
  tryParentsDuaRescue() {
    const p = this.activeRun?.powerups;
    if (!p || p.duaCharges <= 0) return false;
    p.duaCharges -= 1;
    this.activeRun.hp = Math.max(2, this.activeRun.hp);
    this.persist();
    return true;
  }

  /**
   * Unlimited "سلفني شكراً" continue option when shields run out.
   * Restores shields and resumes the active run right where the player left off.
   */
  borrowShields(amount = 3) {
    const run = this.activeRun;
    if (!run || run.victory) return null;

    run.finished = false;
    run.hp = Math.max(amount, run.maxHp);
    run.borrowedCount = (run.borrowedCount || 0) + 1;

    const currentSlot = run.queue[run.pos];
    const lastRes = run.results[run.results.length - 1];
    const currentAlreadyAnswered = Boolean(
      currentSlot && lastRes && lastRes.qId === currentSlot.qId && lastRes.isEcho === currentSlot.isEcho
    );
    if (currentAlreadyAnswered && run.pos + 1 < run.queue.length) {
      run.pos += 1;
    }

    this.persist();
    return { ok: true, hp: run.hp, borrowedCount: run.borrowedCount };
  }

  /** Apply arena effects for the 9 Egyptian University missiles cleanly. */
  applyArenaMissileEffect(missileId, rng = this.rng) {
    const run = this.activeRun;
    if (!run) return { effect: 'none', duaRescued: false, basmaga: null };

    // Check البصمجة shield first on damaging impacts
    const harmful = ['midterm', 'gradeF', 'summerFees', 'surpriseQuiz', 'morning10am', 'coursework'].includes(missileId);
    if (harmful && run.powerups?.basmagaArmed) {
      const b = this.consumeBasmagaOnHit(rng);
      if (b.blocked) return { effect: 'blocked', duaRescued: false, basmaga: b };
      // Backfire still lets the missile land with extra flair
      if (missileId === 'summerFees') {
        run.shards = 0;
        run.overdrive = 0;
      } else if (missileId === 'midterm') {
        run.overdrive = Math.round(run.overdrive * 0.5);
        run.hp = Math.max(0, run.hp - 1);
      } else if (missileId === 'gradeF') {
        run.hp = 0;
      }
      const rescued = run.hp <= 0 ? this.tryParentsDuaRescue() : false;
      this.persist();
      return { effect: missileId, duaRescued: rescued, basmaga: b };
    }

    let duaRescued = false;
    if (missileId === 'summerFees') {
      run.shards = 0;
      run.overdrive = 0;
    } else if (missileId === 'midterm') {
      run.overdrive = Math.round(run.overdrive * 0.5);
      if (!run.meta.isExam) run.hp = Math.max(0, run.hp - 1);
    } else if (missileId === 'gradeF') {
      if (!run.meta.isExam) run.hp = 0;
    }

    if (!run.meta.isExam && run.hp <= 0) {
      duaRescued = this.tryParentsDuaRescue();
    }
    this.persist();
    return { effect: missileId, duaRescued, basmaga: null };
  }

  useFilter50() {
    const enc = this.getCurrentEncounter();
    if (!enc || this.activeRun.charges.filter50 <= 0) return [];
    const q = enc.question;
    if (q.isWritten || q.o.length < 4 || q.isMultiSelect) return [];
    const wrongIndices = q.o
      .map((_, i) => i)
      .filter((i) => !q.k.includes(i) && !enc.slot.eliminated.includes(i));
    if (wrongIndices.length < 2) return [];
    const picked = shuffle(wrongIndices, this.rng).slice(0, 2);
    enc.slot.eliminated = picked;
    this.activeRun.charges.filter50 -= 1;
    return picked;
  }

  useHintScan() {
    const enc = this.getCurrentEncounter();
    if (!enc || this.activeRun.charges.hintScan <= 0 || enc.slot.hintUsed) return false;
    enc.slot.hintUsed = true;
    this.activeRun.charges.hintScan -= 1;
    return true;
  }

  /**
   * Grade an MCQ / T/F / Multi-select answer. `selectedOrigIndices` holds indices into `q.o`.
   */
  gradeSelection(selectedOrigIndices, elapsedMs = 0) {
    const enc = this.getCurrentEncounter();
    if (!enc) return null;
    const q = enc.question;
    const chosen = Array.from(new Set(selectedOrigIndices)).sort((a, b) => a - b);
    const expected = q.k.slice().sort((a, b) => a - b);
    const ok = chosen.length === expected.length && chosen.every((v, i) => v === expected[i]);
    return this._recordOutcome(enc, ok, chosen, elapsedMs, null);
  }

  /**
   * Grade Written Active Recall (`Q[110]`, `Q[111]`).
   */
  gradeWrittenSelf(understood, elapsedMs = 0) {
    const enc = this.getCurrentEncounter();
    if (!enc) return null;
    return this._recordOutcome(enc, Boolean(understood), [], elapsedMs, null);
  }

  /**
   * Surrender / Reveal Answer (0 XP): powers down player without an enemy shot,
   * marks question fractured, queues one Revenge Echo, and preserves >=1 Shield in study modes.
   */
  surrenderQuestion() {
    const enc = this.getCurrentEncounter();
    if (!enc) return null;
    const run = this.activeRun;
    const qId = enc.question.id;
    const isEcho = enc.slot.isEcho;

    run.answeredCount += 1;
    run.combo = 0;
    run.overdrive = Math.max(0, run.overdrive - 10);
    if (run.meta.isSurvival) {
      run.hp = Math.max(0, run.hp - 1);
    } else if (!run.meta.isExam) {
      run.hp = Math.max(1, run.hp - 1);
    }
    this.save.mastery[qId] = 'fractured';

    let echoInjected = false;
    if (!isEcho && !run.meta.isExam && !run.meta.isSurvival && !run.echoedIds[qId]) {
      run.echoedIds[qId] = true;
      const insertAt = Math.min(run.queue.length, run.pos + 2 + (run.queue.length - run.pos > 3 ? 1 : 0));
      run.queue.splice(insertAt, 0, {
        qId,
        isEcho: true,
        isBoss: false,
        optionOrder: this._makeOptionOrder(enc.question),
        eliminated: [],
        hintUsed: false,
      });
      echoInjected = true;
    }

    run.results.push({ qId, isEcho, ok: false, surrendered: true, selected: [], points: 0, parts: null, damage: 0, isCrit: false });
    this.persist();

    return {
      ok: false,
      surrendered: true,
      isEcho,
      isBoss: enc.slot.isBoss,
      isCrit: false,
      damage: 0,
      points: 0,
      parts: null,
      combo: 0,
      hp: run.hp,
      overdrive: run.overdrive,
      shieldGained: false,
      echoInjected,
      killed: false,
    };
  }

  /**
   * Grade PlayTennis Naive Bayes Boss (`Q[112]`).
   */
  gradePlayTennis({ yes, no, pct, label }, elapsedMs = 0) {
    const enc = this.getCurrentEncounter();
    if (!enc) return null;
    const parseNum = (v) => Number(String(v ?? '').trim().replace(',', '.').replace('%', ''));
    const rawValues = [yes, no, pct];
    if (!rawValues.every((v) => String(v ?? '').trim().length > 0)) {
      return { valid: false, error: 'اكتب الأرقام الثلاثة واختار التوقع الأول.' };
    }
    const [valYes, valNo, valPct] = rawValues.map(parseNum);
    if (![valYes, valNo, valPct].every(Number.isFinite) || !['Yes', 'No'].includes(label)) {
      return { valid: false, error: 'تأكد من كتابة أرقام صحيحة واختيار Yes أو No.' };
    }
    const parts = [
      Math.abs(valYes - PLAY_TENNIS_TARGETS.scoreYes) < PLAY_TENNIS_TARGETS.scoreTol,
      Math.abs(valNo - PLAY_TENNIS_TARGETS.scoreNo) < PLAY_TENNIS_TARGETS.scoreTol,
      Math.abs(valPct - PLAY_TENNIS_TARGETS.probNoPct) < PLAY_TENNIS_TARGETS.pctTol,
      label === PLAY_TENNIS_TARGETS.prediction,
    ].filter(Boolean).length;

    return {
      valid: true,
      ...this._recordOutcome(enc, parts === 4, [], elapsedMs, parts),
    };
  }

  _recordOutcome(enc, ok, chosen, elapsedMs, parts) {
    const run = this.activeRun;
    const qId = enc.question.id;
    const isEcho = enc.slot.isEcho;
    const isCrit = ok && elapsedMs > 0 && elapsedMs < 12000;
    const prevMastery = this.getMasteryState(qId);

    run.answeredCount += 1;
    let damage = 0;
    let points = 0;
    let shieldGained = false;
    let echoInjected = false;
    let basmagaResult = null;
    let duaRescued = false;

    if (ok) {
      run.correctCount += 1;
      run.combo += 1;
      run.bestCombo = Math.max(run.bestCombo, run.combo);
      this.save.bestCombo = Math.max(this.save.bestCombo, run.combo);

      const baseXp = isEcho ? 25 : enc.question.isPlayTennis ? 60 : enc.question.isHighYield ? 22 : 16;
      const comboBonus = Math.min(20, (run.combo - 1) * 4);
      const overclockMult = this.hasRelic('overclock') ? 1.5 : 1;
      points = Math.round((baseXp + comboBonus) * overclockMult);

      const baseDmg = enc.slot.isBoss ? 120 : 100;
      const critMult = isCrit && this.hasRelic('critMatrix') ? 1.4 : isCrit ? 1.15 : 1;
      damage = Math.round(baseDmg * critMult);

      run.xpEarned += points;
      this.save.xp += points;
      run.overdrive = Math.min(100, run.overdrive + (this.hasRelic('overclock') ? 28 : 20));

      if (this.hasRelic('aegisRegen') && run.combo > 0 && run.combo % 4 === 0 && run.hp < 4) {
        run.hp += 1;
        shieldGained = true;
      }

      if (isEcho) {
        this.save.mastery[qId] = 'learning';
      } else if (prevMastery === 'fractured') {
        this.save.mastery[qId] = 'learning';
      } else {
        this.save.mastery[qId] = 'mastered';
      }
    } else {
      run.combo = 0;
      run.overdrive = Math.max(0, run.overdrive - 15);
      if (!run.meta.isExam && run.powerups?.basmagaArmed) {
        basmagaResult = this.consumeBasmagaOnHit(this.rng);
      }
      if (!run.meta.isExam && !(basmagaResult && basmagaResult.blocked)) {
        run.hp = Math.max(0, run.hp - 1);
        if (run.hp <= 0) {
          duaRescued = this.tryParentsDuaRescue();
        }
      }
      this.save.mastery[qId] = 'fractured';

      // Inject ONE ghostly Revenge Echo 2-3 encounters ahead for active retention.
      if (!isEcho && !run.meta.isExam && !run.meta.isSurvival && !run.echoedIds[qId]) {
        run.echoedIds[qId] = true;
        const insertAt = Math.min(run.queue.length, run.pos + 2 + (run.queue.length - run.pos > 3 ? 1 : 0));
        run.queue.splice(insertAt, 0, {
          qId,
          isEcho: true,
          isBoss: false,
          optionOrder: this._makeOptionOrder(enc.question),
          eliminated: [],
          hintUsed: false,
        });
        echoInjected = true;
      }
    }

    run.results.push({ qId, isEcho, ok, selected: chosen, points, parts, damage, isCrit });
    this.persist();

    return {
      ok,
      isEcho,
      isBoss: enc.slot.isBoss,
      isCrit,
      damage,
      points,
      parts,
      combo: run.combo,
      hp: run.hp,
      overdrive: run.overdrive,
      shieldGained,
      echoInjected,
      killed: ok,
      basmaga: basmagaResult,
      duaRescued,
    };
  }

  advanceEncounter() {
    const run = this.activeRun;
    if (!run || run.finished) return { done: true, victory: Boolean(run?.victory) };

    if (!run.meta.isExam && run.hp <= 0) {
      return this._finalizeRun(false);
    }

    if (run.pos + 1 >= run.queue.length) {
      return this._finalizeRun(true);
    }

    run.pos += 1;
    return { done: false, victory: false };
  }

  _finalizeRun(victory) {
    const run = this.activeRun;
    run.finished = true;
    run.victory = victory;

    const total = Math.max(1, run.results.length);
    const acc = run.correctCount / total;
    const stars = !victory ? 0 : acc >= 0.9 ? 3 : acc >= 0.7 ? 2 : 1;

    if (run.meta.isSurvival) {
      this.save.survivalBest = Math.max(this.save.survivalBest, run.correctCount);
    }

    if (run.meta.isSector && victory) {
      const prev = this.save.sectorStats[run.modeId] || { bestAcc: 0, stars: 0, clears: 0 };
      this.save.sectorStats[run.modeId] = {
        bestAcc: Math.max(prev.bestAcc || 0, acc),
        stars: Math.max(prev.stars || 0, stars),
        clears: (prev.clears || 0) + 1,
      };
    }

    this.persist();
    const draftChoices = victory && run.meta.isSector ? this.getRelicDraftChoices(3) : [];
    const missedIds = Array.from(new Set(run.results.filter((r) => !r.ok).map((r) => r.qId)));

    return {
      done: true,
      victory,
      acc,
      stars,
      correct: run.correctCount,
      total: run.results.length,
      xpEarned: run.xpEarned,
      bestCombo: run.bestCombo,
      shards: run.shards,
      missedIds,
      draftChoices,
    };
  }
}
