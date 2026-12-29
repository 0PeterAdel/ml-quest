/**
 * Academic Challenge Arsenal — 9 Student-Life Enemy Missiles & 3 Special Power-Ups.
 * Respectful, fun university humor (zero insults toward TAs or professors).
 * Pure DOM-free module so it is directly unit-testable in Node.
 */

export const UNI_MISSILES = [
  {
    id: 'coursework',
    ar: 'أعمال السنة',
    color: '#ff9d42',
    speed: 175,
    radius: 10,
    weight: 16,
    telegraphSec: 0,
    behavior: 'sticky',
    desc: 'يلتصق بيك ويخصم من الطاقة تدريجياً — اعمل Dash لفكّه',
  },
  {
    id: 'morning10am',
    ar: 'محاضرة 10 الصبح',
    color: '#7cd8ff',
    speed: 185,
    radius: 10,
    weight: 16,
    telegraphSec: 0,
    behavior: 'slow',
    desc: 'حضور المحاضرة 10 الصبح — يبطئ حركتك لمدة ٤.٥ ثانية',
  },
  {
    id: 'surpriseQuiz',
    ar: 'كويز مفاجئ',
    color: '#ff5c8a',
    speed: 255,
    radius: 9,
    weight: 15,
    telegraphSec: 0.35,
    behavior: 'stun',
    desc: 'يسبب توقفاً مؤقتاً لمدة ١.٢٥ ثانية',
  },
  {
    id: 'labSheet',
    ar: 'تسليم الشيت',
    color: '#d19eff',
    speed: 155,
    radius: 11,
    weight: 14,
    telegraphSec: 0,
    behavior: 'homing',
    desc: 'يتتبعك زي موعد التسليم لحد ما تفاديه أو تجمد الوقت',
  },
  {
    id: 'midterm',
    ar: 'ميدتيرم مفاجئ',
    color: '#ff4757',
    speed: 0,
    radius: 42,
    weight: 11,
    telegraphSec: 1.2,
    behavior: 'skydrop',
    desc: 'ينزل من السماء ويمسح نصف الـ Overdrive ويشرخ درع',
  },
  {
    id: 'gradeF',
    ar: 'الـ F (شيل المادة)',
    color: '#ff1f4b',
    speed: 135,
    radius: 13,
    weight: 5,
    telegraphSec: 0.85,
    behavior: 'lethal',
    desc: 'ضربة قاضية! تفاداها أو احمِ نفسك بدعاء الوالدين',
  },
  {
    id: 'outOfSyllabus',
    ar: 'سؤال خارج التوقعات',
    color: '#a3ff66',
    speed: 205,
    radius: 10,
    weight: 12,
    telegraphSec: 0,
    behavior: 'zigzag',
    desc: 'مسار متعرّج غير متوقع وينفجر في البحر',
  },
  {
    id: 'curveShift',
    ar: 'سؤال لفة',
    color: '#ffbe0b',
    speed: 170,
    radius: 12,
    weight: 9,
    telegraphSec: 0.4,
    behavior: 'moody',
    desc: 'يغير اتجاهه فجأة ويطلق موجة دائرية',
  },
  {
    id: 'summerFees',
    ar: 'مصاريف السمر كورس',
    color: '#ffd166',
    speed: 195,
    radius: 11,
    weight: 9,
    telegraphSec: 0,
    behavior: 'drain',
    desc: 'يستنزف كل الشظايا وعداد الـ Overdrive في لحظة',
  },
];

export const UNI_POWERUPS = [
  {
    id: 'basmaga',
    ar: 'البصمجة',
    icon: '🎲',
    key: 'H',
    desc: 'تلميح سريع وقت السؤال (بديل الـ Hint)',
  },
  {
    id: 'parentsDua',
    ar: 'دعاء الوالدين',
    icon: '🤲',
    key: '',
    desc: 'إنقاذ أخير بجانب التلميح يعيدلك درعين ويمسح الساحة',
  },
  {
    id: 'postponeExam',
    ar: 'تأجيل الامتحان',
    icon: '❄',
    key: 'R',
    desc: 'غير محدود — يجمّد الوقت والأمواج ٤.٥ ثانية',
  },
];

export function getMissileById(id) {
  return UNI_MISSILES.find((m) => m.id === id) || UNI_MISSILES[0];
}

export function resolveBasmaga(rng = Math.random) {
  return {
    blocked: rng() < 0.6,
  };
}

export function pickWeightedMissile(isBoss = false, rng = Math.random) {
  const pool = UNI_MISSILES.map((m) => ({
    missile: m,
    w: m.id === 'gradeF' ? (isBoss ? 11 : 4) : m.id === 'midterm' ? (isBoss ? 16 : 9) : m.weight,
  }));
  const total = pool.reduce((sum, item) => sum + item.w, 0);
  let roll = rng() * total;
  for (const item of pool) {
    roll -= item.w;
    if (roll <= 0) return item.missile;
  }
  return pool[0].missile;
}
