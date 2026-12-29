import test from 'node:test';
import assert from 'node:assert/strict';
import { QUESTIONS, TOPICS } from '../src/data/questions.js';
import { CampaignManager, SECTORS, RELICS, SAVE_KEY } from '../src/game/CampaignManager.js';
import { UNI_MISSILES, UNI_POWERUPS, resolveBasmaga, pickWeightedMissile } from '../src/game/UniArsenal.js';

function createMemoryStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
  };
}

test('Dataset has all 113 ML questions with clean metadata', () => {
  assert.equal(QUESTIONS.length, 113);
  assert.equal(TOPICS.length, 11);
  QUESTIONS.forEach((q, idx) => {
    assert.equal(q.id, idx);
    assert.ok(q.q.length > 0, `Empty question text at ${idx}`);
    assert.ok(q.ex.length > 0, `Empty Arabic explanation at ${idx}`);
    assert.ok(q.topicName.length > 0, `Missing topicName at ${idx}`);
  });
});

test('12 sectors cover 100% of the 113 questions with no gaps or overlaps', () => {
  const covered = new Set();
  for (const sec of SECTORS) {
    const [start, end] = sec.range;
    for (let i = start; i < end; i += 1) {
      assert.ok(!covered.has(i), `Duplicate question index ${i} in sector ${sec.id}`);
      covered.add(i);
    }
  }
  assert.equal(covered.size, 113);
});

test('MCQ grading, streak combo, and mastery progression work', () => {
  const store = createMemoryStorage();
  const cm = new CampaignManager(QUESTIONS, store, () => 0.25);
  cm.startRun('p0');
  const enc = cm.getCurrentEncounter();
  const res = cm.gradeSelection(enc.question.k, 3500);
  assert.equal(res.ok, true);
  assert.equal(res.combo, 1);
  assert.ok(res.points > 0);
  assert.equal(cm.getMasteryState(enc.question.id), 'mastered');
});

test('Multi-select (Select TWO) requires exact set match', () => {
  const cm = new CampaignManager(QUESTIONS, createMemoryStorage(), () => 0.5);
  const multiQ = QUESTIONS.find((q) => q.isMultiSelect);
  assert.ok(multiQ);
  cm.startRun(`duel:${multiQ.id}`);
  const wrong = cm.gradeSelection([multiQ.k[0]], 4000);
  assert.equal(wrong.ok, false);

  cm.startRun(`duel:${multiQ.id}`);
  const right = cm.gradeSelection(multiQ.k.slice().reverse(), 4000);
  assert.equal(right.ok, true);
});

test('Wrong answer injects exactly ONE Revenge Echo ahead and upgrades mastery on redemption', () => {
  const cm = new CampaignManager(QUESTIONS, createMemoryStorage(), () => 0.3);
  cm.startRun('p0');
  const firstId = cm.getCurrentEncounter().question.id;
  const wrongIdx = QUESTIONS[firstId].o.findIndex((_, i) => !QUESTIONS[firstId].k.includes(i));
  const out = cm.gradeSelection([wrongIdx], 5000);
  assert.equal(out.ok, false);
  assert.equal(out.echoInjected, true);
  assert.equal(cm.getMasteryState(firstId), 'fractured');
  assert.equal(cm.activeRun.queue.length, 11);

  const echoSlot = cm.activeRun.queue.find((s) => s.isEcho && s.qId === firstId);
  assert.ok(echoSlot, 'Revenge Echo should be queued');
  const echoPos = cm.activeRun.queue.indexOf(echoSlot);
  assert.ok(echoPos >= 2 && echoPos <= 3);

  // Move to echo and answer correctly
  cm.activeRun.pos = echoPos;
  const redeemed = cm.gradeSelection(QUESTIONS[firstId].k, 3000);
  assert.equal(redeemed.ok, true);
  assert.equal(redeemed.isEcho, true);
  assert.equal(cm.getMasteryState(firstId), 'learning');
});

test('PlayTennis Boss Q[112] validates numeric tolerances accurately', () => {
  const cm = new CampaignManager(QUESTIONS, createMemoryStorage());
  cm.startRun('duel:112');

  const missing = cm.gradePlayTennis({ yes: '', no: '0.0206', pct: '79.5', label: 'No' });
  assert.equal(missing.valid, false);

  const partial = cm.gradePlayTennis({ yes: '0.0053', no: '0.999', pct: '79.5', label: 'No' });
  assert.equal(partial.valid, true);
  assert.equal(partial.ok, false);
  assert.equal(partial.parts, 3);

  cm.startRun('duel:112');
  const exact = cm.gradePlayTennis({ yes: '0.00529', no: '0.02057', pct: '79.54', label: 'No' }, 8000);
  assert.equal(exact.valid, true);
  assert.equal(exact.ok, true);
  assert.equal(exact.parts, 4);
});

test('Relics filter50, aegisRegen, overclock, and persistence round-trip', () => {
  const store = createMemoryStorage();
  const cm = new CampaignManager(QUESTIONS, store, () => 0.4);
  cm.unlockRelic('aegisRegen');
  cm.unlockRelic('overclock');

  cm.startRun('r0');
  // Q[0] is T/F, advance to a 4-option single MCQ
  const mcqIdx = cm.activeRun.queue.findIndex((s) => QUESTIONS[s.qId].o.length === 4 && !QUESTIONS[s.qId].isMultiSelect);
  cm.activeRun.pos = mcqIdx;
  const eliminated = cm.useFilter50();
  assert.equal(eliminated.length, 2);
  assert.equal(cm.activeRun.charges.filter50, 0);
  for (const idx of eliminated) {
    assert.ok(!QUESTIONS[cm.getCurrentEncounter().question.id].k.includes(idx));
  }

  // Drop HP to 2 and reach 4-combo to trigger Aegis regen
  cm.activeRun.hp = 2;
  let gained = false;
  for (let i = 0; i < 4; i += 1) {
    const enc = cm.getCurrentEncounter();
    const res = cm.gradeSelection(enc.question.k, 3000);
    if (res.shieldGained) gained = true;
    cm.advanceEncounter();
  }
  assert.equal(gained, true);
  assert.equal(cm.activeRun.hp, 3);

  // Confirm save round-trip
  assert.ok(store.getItem(SAVE_KEY));
  const cm2 = new CampaignManager(QUESTIONS, store);
  assert.equal(cm2.save.xp, cm.save.xp);
  assert.ok(cm2.hasRelic('overclock'));
});

test('surrenderQuestion reveals answer with 0 XP, queues Revenge Echo, and keeps >=1 Shield in sectors', () => {
  const cm = new CampaignManager(QUESTIONS, createMemoryStorage(), () => 0.3);
  cm.startRun('p0');
  cm.activeRun.hp = 1;
  cm.activeRun.combo = 3;
  const qId = cm.getCurrentEncounter().question.id;
  const res = cm.surrenderQuestion();
  assert.equal(res.surrendered, true);
  assert.equal(res.ok, false);
  assert.equal(res.points, 0);
  assert.equal(res.combo, 0);
  assert.equal(res.hp, 1, 'Study sectors must keep at least 1 Shield on surrender');
  assert.equal(res.echoInjected, true);
  assert.equal(cm.getMasteryState(qId), 'fractured');

  // Survival drains shields normally on surrender
  cm.startRun('survival');
  cm.activeRun.hp = 1;
  const surv = cm.surrenderQuestion();
  assert.equal(surv.hp, 0);
});

test('All 9 respectful academic missiles and 3 special power-ups behave deterministically', () => {
  assert.equal(UNI_MISSILES.length, 9);
  assert.equal(UNI_POWERUPS.length, 3);
  const banned = ['المعيد', 'الدكتور', 'غدر', '8 الصبح'];
  for (const entry of [...UNI_MISSILES, ...UNI_POWERUPS]) {
    const combined = `${entry.ar} ${entry.desc}`;
    for (const word of banned) {
      assert.ok(!combined.includes(word), `Disrespectful or outdated term "${word}" found in ${combined}`);
    }
  }
  assert.ok(UNI_MISSILES.some((m) => m.id === 'morning10am' && m.ar === 'الامتحان 10 الصبح'));
  assert.equal(resolveBasmaga(() => 0.2).blocked, true);
  assert.equal(resolveBasmaga(() => 0.9).blocked, false);
  assert.ok(pickWeightedMissile(true, () => 0.5).id);

  // البصمجة block & backfire
  const cmBlock = new CampaignManager(QUESTIONS, createMemoryStorage(), () => 0.2);
  cmBlock.startRun('p0');
  assert.equal(cmBlock.armBasmaga(), true);
  const blocked = cmBlock.applyArenaMissileEffect('midterm', () => 0.2);
  assert.equal(blocked.effect, 'blocked');
  assert.equal(cmBlock.activeRun.hp, 3);

  // مصاريف السمر كورس drains shards & overdrive; ميدتيرم halves overdrive
  cmBlock.collectShard(20);
  cmBlock.collectShard(20);
  assert.ok(cmBlock.activeRun.shards >= 2 && cmBlock.activeRun.overdrive > 0);
  cmBlock.applyArenaMissileEffect('summerFees');
  assert.equal(cmBlock.activeRun.shards, 0);
  assert.equal(cmBlock.activeRun.overdrive, 0);

  // تأجيل الامتحان is unlimited even when charges start at 0
  assert.ok(RELICS.some((r) => r.id === 'filter50' && r.name === 'حادي بادي'));
  cmBlock.activeRun.powerups.postponeCharges = 0;
  assert.equal(cmBlock.triggerPostponeExam(), 4.5);
  assert.equal(cmBlock.triggerPostponeExam(), 4.5);
  assert.equal(cmBlock.triggerPostponeExam(), 4.5);

  // دعاء الوالدين auto-rescues from lethal الـ F!
  cmBlock.activeRun.hp = 1;
  const saved = cmBlock.applyArenaMissileEffect('gradeF');
  assert.equal(saved.duaRescued, true);
  assert.equal(cmBlock.activeRun.hp, 2);
});

test('borrowShields (سلفني شكراً) grants unlimited continues and resumes from current spot', () => {
  const cm = new CampaignManager(QUESTIONS, createMemoryStorage(), () => 0.4);
  cm.startRun('p0');
  cm.activeRun.powerups.duaCharges = 0; // disable auto-rescue so defeat triggers

  for (let cycle = 1; cycle <= 3; cycle += 1) {
    cm.activeRun.hp = 1;
    const enc = cm.getCurrentEncounter();
    const wrongIdx = enc.question.o.findIndex((_, i) => !enc.question.k.includes(i));
    cm.gradeSelection([wrongIdx], 2000);
    assert.equal(cm.activeRun.hp, 0);

    const endState = cm.advanceEncounter();
    assert.equal(endState.done, true);
    assert.equal(endState.victory, false);

    const prevPos = cm.activeRun.pos;
    const borrowed = cm.borrowShields(3);
    assert.equal(borrowed.ok, true);
    assert.equal(borrowed.hp, 3);
    assert.equal(borrowed.borrowedCount, cycle);
    assert.equal(cm.activeRun.finished, false);
    assert.equal(cm.activeRun.pos, prevPos + 1);
  }
});
