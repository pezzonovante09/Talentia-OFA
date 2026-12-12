/**
 * «Похожее, но не такое же» (№206) открыто 2026-11-26: вторые рисунки (`aba-obj-*-b`) есть в настоящем реестре
 * `ABA_OBJECT_ART`, и цель `match-similar-3` доходит до входа занятия, плана, «Где мы сейчас» и раздела специалиста —
 * в сборке для детей так же, как в разработке. Нет хотя бы одного второго рисунка (`CLOSED`) — цель снова закрыта
 * везде. Путь — настоящие сервисы старта (`abaStart.ts`) на базе в памяти.
 *
 * В Jest `__DEV__` включён, и без явного `art` старт берёт заглушки разработчика (`artFor`). Поэтому выпуск здесь —
 * либо реестр параметром, либо `__DEV__ = false` на время вызова.
 */
import { ABA_OBJECT_ART } from '../../../assets/registry';
import { ABA_TARGETS } from '../../../content/aba';
import { markMastered } from '../../../domain/abaCriterion';
import { initialTargetState } from '../../../domain/abaPrompting';
import { initialSampleTouch } from '../../../domain/abaSampleTouch';
import { startAbaSession } from '../../../domain/abaSession';
import { initialTokenTraining } from '../../../domain/abaTokenTraining';
import type { AbaTargetState } from '../../../types/aba';
import { grantAbaProcessing } from '../abaConsent';
import { loadSpecialistView } from '../abaSpecialist';
import { abaOverview, DEV_PLACEHOLDER_ART, loadPairingStart, previewParentStage, readAbaStartInput, resumePoolFor } from '../abaStart';
import { saveChildState } from '../childState';
import { specialistSummaries } from '../purge';
import type { SqlDb } from '../sql';
import { asAbaWriter, memoryDb } from './nodeSql';

const KID = 'kid';
const NOW = Date.UTC(2026, 10, 19, 9);
const SIMILAR = 'match-similar-3';
/** Реестр без одного второго рисунка: цель закрыта. */
const CLOSED: Readonly<Record<string, unknown>> = { ...ABA_OBJECT_ART, 'aba-obj-hat-b': null };
const LADDER = ['match-same-2', 'match-same-3', 'match-shape', 'match-color-3'];
let n = 0;
const bytes = (len: number) => Uint8Array.from({ length: len }, (_, i) => (i * 13 + (n += 1)) & 0xff);
const OBS = [{ id: 'obs-1', role: 'parent' as const, trained: false }];
const opts = (art?: Readonly<Record<string, unknown>>) => ({
  config: 'with_adult' as const,
  band: '5-6' as const,
  soundOn: true,
  observers: OBS,
  primaryObserverId: 'obs-1',
  now: NOW,
  randomBytes: bytes,
  ...(art ? { art } : {}),
});

const target = (id: string) => ABA_TARGETS.find((t) => t.id === id)!;
const mastered = (id: string): AbaTargetState => markMastered(initialTargetState(target(id)), 1, 'criterion', 'with_adult');
const learning = (id: string): AbaTargetState => ({ ...initialTargetState(target(id)), phase: 'acquisition', startPromptLevel: 0, lastSuccessfulPromptLevel: 0, lastSessionIndex: 1 });

/** Состояния лестницы: открытая пятая цель входит в занятие в двух последних. */
const SCENARIOS: Record<string, () => Record<string, AbaTargetState>> = {
  'занятий не было': () => ({}),
  'форма освоена, цвет в обучении (слот «похожего»)': () => ({
    'match-same-2': mastered('match-same-2'),
    'match-same-3': mastered('match-same-3'),
    'match-shape': mastered('match-shape'),
    'match-color-3': learning('match-color-3'),
  }),
  'лестница освоена целиком, проверка вперемешку пройдена': () => ({
    'match-same-2': mastered('match-same-2'),
    'match-same-3': mastered('match-same-3'),
    'match-shape': { ...mastered('match-shape'), mixedCheck: { days: ['2026-11-17', '2026-11-18'], done: true } },
    'match-color-3': { ...mastered('match-color-3'), mixedCheck: { days: ['2026-11-17', '2026-11-18'], done: true } },
  }),
};

async function child(states: Record<string, AbaTargetState>): Promise<SqlDb> {
  const db = await memoryDb();
  const at = new Date(NOW - 60_000).toISOString();
  await grantAbaProcessing(db, { childId: KID, accountId: 'acc', lang: 'ru', at, randomBytes: bytes });
  await asAbaWriter(db, KID, async (tx) => {
    await saveChildState(tx, KID, 'tokenTraining', { ...initialTokenTraining(), pairingDone: true, stage: 3 }, at);
    await saveChildState(tx, KID, 'sampleTouch', { ...initialSampleTouch(), passed: true }, at);
    await saveChildState(tx, KID, 'abaSessionIndex', 5, at);
    if (Object.keys(states).length) await saveChildState(tx, KID, 'abaTargets', states, at);
  });
  return db;
}

/** Сборка для детей: `__DEV__` выключен на время вызова — `artFor` отдаёт настоящий реестр. */
async function inRelease<T>(fn: () => Promise<T>): Promise<T> {
  const g = globalThis as unknown as { __DEV__: boolean };
  const was = g.__DEV__;
  g.__DEV__ = false;
  try {
    return await fn();
  } finally {
    g.__DEV__ = was;
  }
}

const FRESH = 'занятий не было';
const SLOT = 'форма освоена, цвет в обучении (слот «похожего»)';
const LADDER_DONE = 'лестница освоена целиком, проверка вперемешку пройдена';
const trialsOf = (plan: ReturnType<typeof startAbaSession>) => plan.queue.flatMap((q) => (q.kind === 'trial' ? [q.trial.targetId] : []));

describe('вход и план занятия с настоящим реестром картинок: цель открыта', () => {
  it('предусловие: все пять вторых рисунков в реестре', () => {
    const second = Object.values(target(SIMILAR).samplePairs!);
    expect(second).toHaveLength(5);
    expect(second.filter((id) => !ABA_OBJECT_ART[id])).toEqual([]);
  });

  it.each(Object.keys(SCENARIOS))('%s: во входе пять целей', async (name) => {
    const db = await child(SCENARIOS[name]());
    const r = await readAbaStartInput(db, KID, opts(ABA_OBJECT_ART));
    if (r.kind !== 'ready') throw new Error(r.reason);
    expect(r.input.targets.map((t) => t.id)).toEqual([...LADDER, SIMILAR]);
  });

  it(`${FRESH}: проверка сверху вниз — с формы, «похожего» в очереди нет`, async () => {
    const db = await child(SCENARIOS[FRESH]());
    const r = await readAbaStartInput(db, KID, opts(ABA_OBJECT_ART));
    if (r.kind !== 'ready') throw new Error(r.reason);
    const plan = startAbaSession(r.input);
    expect(plan.placementTargetIds).toEqual(['match-shape']);
    expect(trialsOf(plan)).not.toContain(SIMILAR);
  });

  it(`${SLOT}: «похожего» в плане нет — оно после формы, цвета и смешанного блока (№212)`, async () => {
    const db = await child(SCENARIOS[SLOT]());
    const r = await readAbaStartInput(db, KID, opts(ABA_OBJECT_ART));
    if (r.kind !== 'ready') throw new Error(r.reason);
    const plan = startAbaSession(r.input);
    expect(plan.teachingTargetIds).toEqual(['match-color-3']);
    expect(trialsOf(plan)).not.toContain(SIMILAR);
  });

  it.each([LADDER_DONE])('%s: первые пробы «похожего» в плане', async (name) => {
    const db = await child(SCENARIOS[name]());
    const r = await readAbaStartInput(db, KID, opts(ABA_OBJECT_ART));
    if (r.kind !== 'ready') throw new Error(r.reason);
    const plan = startAbaSession(r.input);
    expect(plan.baselineTargetIds).toEqual([SIMILAR]);
    expect(trialsOf(plan).filter((id) => id === SIMILAR)).toHaveLength(5);
  });

  it('сборка для детей (`__DEV__` выключен, `art` не передан — как зовёт экран): цель открыта', async () => {
    // слот «похожего» с №212 — лестница освоена и смешанный блок пройден
    const db = await child(SCENARIOS[LADDER_DONE]());
    const r = await inRelease(() => readAbaStartInput(db, KID, opts()));
    if (r.kind !== 'ready') throw new Error(r.reason);
    expect(r.input.targets.map((t) => t.id)).toEqual([...LADDER, SIMILAR]);
    expect(trialsOf(startAbaSession(r.input))).toContain(SIMILAR);
    expect((await inRelease(() => abaOverview(db, KID))).readyTargets).toBe(5);
  });

  it('с настоящим реестром пулы подкрепителей (старт, сопряжение, возобновление) не меньше порога — занятие не блокируется `pool_small`', async () => {
    const db = await child(SCENARIOS[SLOT]());
    const r = await readAbaStartInput(db, KID, opts(ABA_OBJECT_ART));
    if (r.kind !== 'ready') throw new Error(r.reason);
    const pairing = await loadPairingStart(db, KID, opts(ABA_OBJECT_ART));
    if ('blocked' in pairing) throw new Error(pairing.blocked);
    const plan = startAbaSession(r.input);
    expect(r.input.reinforcerPool.length).toBeGreaterThanOrEqual(6);
    expect(pairing.pool.length).toBeGreaterThanOrEqual(6);
    expect(resumePoolFor(plan, true, ABA_OBJECT_ART).length).toBeGreaterThanOrEqual(6);
  });
});

describe('нет хотя бы одного второго рисунка — цель закрыта', () => {
  it.each(Object.keys(SCENARIOS))('%s: во входе четыре цели лестницы, в плане «похожего» нет нигде', async (name) => {
    const db = await child(SCENARIOS[name]());
    const r = await readAbaStartInput(db, KID, opts(CLOSED));
    if (r.kind !== 'ready') throw new Error(r.reason);
    expect(r.input.targets.map((t) => t.id)).toEqual(LADDER);
    const plan = startAbaSession(r.input);
    // очередь, списки целей плана, состояния и каталог сессии — ни одного упоминания
    expect(JSON.stringify(plan)).not.toContain(SIMILAR);
    // вторых рисунков нет в очереди (в общей таблице пар «не вместе» у целей они записаны — это не показ)
    expect(JSON.stringify(plan.queue)).not.toMatch(/aba-obj-[a-z]+-b"/);
  });

  it.each(Object.keys(SCENARIOS))('%s: «Где мы сейчас» не называет «похожее»', async (name) => {
    const db = await child(SCENARIOS[name]());
    const view = await previewParentStage(db, KID, opts(CLOSED));
    expect(view.stage.kind).not.toBe('unknown');
    expect(JSON.stringify(view)).not.toContain(SIMILAR);
  });

  it('лестница освоена целиком — «всё освоено», а не ожидание закрытой цели', async () => {
    const db = await child(SCENARIOS[LADDER_DONE]());
    expect((await previewParentStage(db, KID, opts(CLOSED))).stage).toEqual({ kind: 'all_mastered' });
  });

  it('раздел специалиста и сводки отчёта: состояния закрытой цели план не заводит', async () => {
    const states = SCENARIOS[SLOT]();
    const db = await child(states);
    const r = await readAbaStartInput(db, KID, opts(CLOSED));
    if (r.kind !== 'ready') throw new Error(r.reason);
    const plan = startAbaSession(r.input);
    expect(Object.keys(plan.states)).not.toContain(SIMILAR);
    const summaries = specialistSummaries({ sessions: [], trials: [], correctedTrialIds: new Set(), targetStates: { ...states, ...plan.states } });
    expect(summaries.byTarget.map((t) => t.targetId)).not.toContain(SIMILAR);
  });
});

describe('«Где мы сейчас» с настоящим реестром', () => {
  it(`${FRESH}: проверка с формы`, async () => {
    const db = await child(SCENARIOS[FRESH]());
    expect((await previewParentStage(db, KID, opts(ABA_OBJECT_ART))).stage).toEqual({ kind: 'placement', targetId: 'match-shape' });
  });

  it('форма освоена, цвет в обучении — обучение цвету, «похожего» нет (№212)', async () => {
    const db = await child(SCENARIOS[SLOT]());
    const view = await previewParentStage(db, KID, opts(ABA_OBJECT_ART));
    expect(view.stage).toMatchObject({ targetId: 'match-color-3' });
    expect(view.alsoTeaching ?? null).toBeNull();
    expect(view.tokens).toBe(true);
  });

  it('четыре освоены, «похожее» новое — первые пробы «похожего», а не «всё освоено»', async () => {
    const db = await child(SCENARIOS[LADDER_DONE]());
    expect((await previewParentStage(db, KID, opts(ABA_OBJECT_ART))).stage).toEqual({ kind: 'baseline', targetId: SIMILAR });
  });

  it('освоены все пять — «всё освоено»', async () => {
    const db = await child({ ...SCENARIOS[LADDER_DONE](), [SIMILAR]: mastered(SIMILAR) });
    expect((await previewParentStage(db, KID, opts(ABA_OBJECT_ART))).stage).toEqual({ kind: 'all_mastered' });
  });

  it('заглушки разработчика дают тот же этап, что и настоящий реестр', async () => {
    const db = await child(SCENARIOS[LADDER_DONE]());
    expect((await previewParentStage(db, KID, opts(DEV_PLACEHOLDER_ART))).stage).toEqual({ kind: 'baseline', targetId: SIMILAR });
  });
});

describe('раздел и отчёт специалиста', () => {
  it('до первого занятия с «похожим» его в разделе нет; начатое — в разделе и в сводках отчёта, вперемешку не входит', async () => {
    const states = SCENARIOS[SLOT]();
    const before = await loadSpecialistView(await child(states), KID, '5-6');
    expect(before.targets.map((t) => t.id)).toEqual(LADDER);
    const started = { ...states, [SIMILAR]: learning(SIMILAR) };
    const view = await loadSpecialistView(await child(started), KID, '5-6');
    expect(view.targets.map((t) => t.id)).toEqual([...LADDER, SIMILAR]);
    expect(view.mixedHeld.flat()).not.toContain(SIMILAR);
    const summaries = specialistSummaries({ sessions: [], trials: [], correctedTrialIds: new Set(), targetStates: started });
    expect(summaries.byTarget.map((t) => t.targetId)).toContain(SIMILAR);
  });
});
