/**
 * Занятие без подкрепления с концом на ошибке (аудит заданий 2026-11-22, дефект 1). Цепочка занятий 1–3 ребёнка
 * «Со взрослым» на настоящем реестре картинок; ошибки только в пробах 1-5, 3-5 и 3-7 (занятие-проба). До правки
 * занятие 3 — базовая линия формы 4 из 5 (последняя неверна), поддержание «одинаковых из 2» верно, «из 3» неверно —
 * кончалось на неверной пробе: 0 жетонов, обмена и цикла сопряжения нет. Жетон за участие блока измерения ждал
 * успешной пробы (`participationOwed`), а закрыть было нечем: обе освоенные цели заняты пробами поддержания,
 * успешных не измерительных проб в занятии не было.
 *
 * Ожидание: после последней ошибки — закрывающая проба (`closing`) с полной подсказкой на цели, которой должны жетон
 * за участие; после её успеха жетон выдан, занятие кончается успехом. И по 200 цепочкам на двух маршрутах с ошибками:
 * занятий с причиной конца `completed`, которые кончились неуспехом и без единого жетона, нет.
 *
 * Харнесс — как в `abaMerged6.test.ts`: пробы через модель экрана (`matchTrialRun`); наблюдатель — родитель без
 * обучения, шаг «коснись картинки» пройден, доска со ступени 1 — как у семьи после знакомства.
 *
 * Инвариант 11 (№212, методист 2026-11-27): перед каждым жетоном за участие и каждым обменом ближайшая непрерванная
 * проба успешна, а долг обучающего блока, кончившегося неуспехом, не оплачивает успех «по построению» (коррекция или
 * закрывающая с полной моделью). Цепочек — 30; полный прогон по 200 — `ABA_SOAK=1`.
 */
import { ABA_OBJECT_ART } from '../../assets/registry';
import { ABA_TARGETS, readyAbaTargets } from '../../content/aba';
import type { AbaSessionEvent, AbaTargetState, AbaTrial } from '../../types/aba';
import { matchDueAt, matchTrialInput, optionActive, startMatchTrial, stepMatchTrial, type MatchTrialRun } from '../../ui/aba/model/matchTrialRun';
import { stageOfPlan } from '../abaParentStage';
import type { SessionTrials } from '../abaPrompting';
import { seeded } from '../abaRandom';
import { initialSampleTouch, type SampleTouchState } from '../abaSampleTouch';
import {
  accessShown,
  chooseReinforcer,
  finishAbaSession,
  finishAccess,
  finishBreak,
  nextStep,
  recordTrial,
  startAbaSession,
  type AbaSessionState,
  type AbaStep,
  type StartInput,
  type TrialStep,
} from '../abaSession';
import { targetForBand } from '../abaTargetRules';
import { initialTokenTraining, type TokenTrainingState } from '../abaTokenTraining';
import { POOL } from './abaSessionDriver';

type Act = 'correct' | 'incorrect';

const T0 = Date.UTC(2026, 10, 23, 6);
const DAY_MS = 86_400_000;
const TARGETS = readyAbaTargets(ABA_TARGETS, ABA_OBJECT_ART).map((t) => targetForBand(t, '5-6'));
const IDS = TARGETS.map((t) => t.id);
const [SAME2, SAME3, SHAPE] = ['match-same-2', 'match-same-3', 'match-shape'];
const SUCCESS = new Set(['independent', 'prompted', 'approximation']);

type Child = {
  states: Record<string, AbaTargetState>;
  tokenTraining: TokenTrainingState;
  board?: StartInput['board'];
  identifySets: StartInput['identifySets'];
  index: number;
  sampleTouch: SampleTouchState;
  history: string[];
  past: Record<string, SessionTrials[]>;
};

const freshChild = (): Child => ({
  states: {},
  tokenTraining: { ...initialTokenTraining(), pairingDone: true, stage: 1 },
  identifySets: [],
  index: 0,
  sampleTouch: { ...initialSampleTouch(), passed: true },
  history: [],
  past: {},
});

const inputOf = (c: Child, seed: number, startedAt: number, physicalPromptAllowed: boolean): StartInput => ({
  sessionId: `s${c.index}`,
  sessionIndex: c.index,
  day: new Date(startedAt).toISOString().slice(0, 10),
  config: 'with_adult',
  band: '5-6',
  targets: TARGETS,
  states: c.states,
  reinforcerPool: POOL,
  reinforcerApart: [],
  reinforcerHistory: c.history,
  tokenTraining: c.tokenTraining,
  startedAt,
  seed,
  ...(c.board ? { board: c.board } : {}),
  identifySets: c.identifySets,
  physicalPromptAllowed,
  autoPlacement: true,
  observers: [{ id: 'o1', role: 'parent', trained: false }],
  primaryObserverId: 'o1',
  sampleTouch: c.sampleTouch,
});

/** Образца ребёнок касается всегда. «Неверно» — другая карточка; на подсказке (коррекция, закрывающая) отвечает верно. */
function runTrial(r0: MatchTrialRun, act: Act, at0: number): { r: MatchTrialRun; at: number } {
  let r = r0;
  let at = at0;
  r = stepMatchTrial(r, { type: 'tap_sample', at: (at += 1000) });
  const first = act === 'correct' ? r.step.sampleCardId! : r.step.field!.find((x) => x !== r.step.sampleCardId)!;
  if (optionActive(r, first)) r = stepMatchTrial(r, { type: 'tap_option', id: first, at: (at += 500) });
  for (let guard = 0; !r.done && guard < 50; guard += 1) {
    if (r.awaitingL4) {
      r = stepMatchTrial(r, { type: 'adult', button: 'l4_skipped', at });
      break;
    }
    if (optionActive(r, r.step.sampleCardId!)) {
      r = stepMatchTrial(r, { type: 'tap_option', id: r.step.sampleCardId!, at: (at += 500) });
      continue;
    }
    const due = matchDueAt(r);
    if (due === null) break;
    at = Math.max(at, due);
    r = stepMatchTrial(r, { type: 'due', at });
  }
  if (!r.done) throw new Error('проба не закончилась');
  return { r, at };
}

type End = Extract<AbaStep, { kind: 'end' }>;

/** Успех «по построению»: коррекция или закрывающая со старта полной модели (L3) и выше. */
const byConstruction = (t: AbaTrial) => (t.kind === 'correction' || t.kind === 'closing') && t.startPromptLevel >= 3;

type RewardCheck = { checked: number; bad: string[] };

/**
 * Инвариант 11: новые события участия и обмена между `prev` и `next` (`events` — у `next`: в конце занятия — события
 * результата). Ближайшая непрерванная проба успешна; участие на цели долга обучающего блока, кончившегося неуспехом, —
 * не за успех по построению.
 */
function checkRewards(prev: Pick<AbaSessionState, 'events' | 'owedAfterFailure'>, trials: readonly AbaTrial[], events: readonly AbaSessionEvent[], acc: RewardCheck, where: string): void {
  const fresh = events.slice(prev.events.length).filter((e) => e.kind === 'participation' || e.kind === 'exchange');
  if (fresh.length === 0) return;
  const last = [...trials].reverse().find((t) => t.response !== 'interrupted');
  const failedTeaching = new Set(prev.owedAfterFailure ?? []);
  for (const e of fresh) {
    acc.checked += 1;
    const tag = `${where}: ${e.kind}${e.kind === 'participation' ? `:${e.targetId}` : ''} после ${last ? `${last.kind}:${last.targetId}:L${last.startPromptLevel}:${last.response}` : 'нет пробы'}`;
    if (!last || !SUCCESS.has(last.response)) acc.bad.push(tag);
    else if (e.kind === 'participation' && !e.measuring && failedTeaching.has(e.targetId) && byConstruction(last)) acc.bad.push(`${tag} (по построению)`);
  }
}

/** Проверки инварианта 11 по всем цепочкам набора. */
const REWARDS: RewardCheck = { checked: 0, bad: [] };
type Session = {
  /** Номер занятия с единицы. */
  no: number;
  seed: number;
  trials: AbaTrial[];
  /** Шаги проб, как их выдала сессия, — по порядку проб. */
  steps: TrialStep[];
  end: End;
  tokens: number;
  events: AbaSessionEvent[];
};

/** Что делает ребёнок в пробе: шаг, номер занятия и номер пробы в занятии (оба с единицы). */
type Policy = (step: TrialStep, sessionNo: number, trialNo: number) => Act;

function runSession(c: Child, policy: Policy, seed: number, startedAt: number, physicalPromptAllowed = false): { child: Child; session: Session } | { allMastered: true } {
  const input = inputOf(c, seed, startedAt, physicalPromptAllowed);
  let st = startAbaSession(input);
  // «всё освоено» — как у карточки «Где мы сейчас»: занятий больше не нужно
  if (stageOfPlan(st, input.states, IDS).kind === 'all_mastered') return { allMastered: true };
  let now = startedAt;
  const steps: TrialStep[] = [];
  let end: End | null = null;
  const where = () => `seed ${seed}, занятие ${c.index + 1}, проба ${st.trials.length}`;
  const check = (prev: AbaSessionState) => checkRewards(prev, st.trials, st.events, REWARDS, where());
  for (let guard = 0; guard < 600 && !end; guard += 1) {
    const next = nextStep(st, now);
    const prev = st;
    st = next.state;
    check(prev);
    const before = st;
    const step = next.step;
    if (step.kind === 'choose_reinforcer') st = chooseReinforcer(st, step.options[0], now, 'child');
    else if (step.kind === 'break') st = finishBreak(st, (now += 60_000)).state;
    else if (step.kind === 'access') {
      st = accessShown(st);
      st = finishAccess(st, (now += step.durationMs));
    } else if (step.kind === 'end') end = step;
    else if (step.kind !== 'trial') throw new Error(`неожиданный шаг ${step.kind}`);
    else {
      steps.push(step);
      const shownAt = now + step.pauseBeforeMs;
      const run = startMatchTrial({ step, target: st.targets[step.targetId], config: 'with_adult', seed: st.seed, trialId: `t${c.index}-${steps.length}`, sessionId: st.sessionId, index: st.trials.length, shownAt });
      const done = runTrial(run, policy(step, c.index + 1, steps.length), shownAt);
      now = done.at + 200;
      const res = recordTrial(st, matchTrialInput(done.r), now);
      if (!res.ok) throw new Error(res.errors.join('; '));
      st = res.state;
      now += 5000;
    }
    check(before);
  }
  if (!end) throw new Error(`занятие ${c.index + 1} не дошло до конца (seed ${seed})`);
  const result = finishAbaSession(st, now, c.past, undefined, undefined, { routineExchangeInWindow: false });
  checkRewards(st, st.trials, result.session.events, REWARDS, `${where()}, конец`);
  const past = { ...c.past };
  for (const id of new Set(st.trials.map((t) => t.targetId))) {
    past[id] = [...(past[id] ?? []), { index: c.index, trials: st.trials.filter((t) => t.targetId === id) }];
  }
  const child: Child = {
    states: { ...c.states, ...result.states },
    tokenTraining: result.tokenTraining,
    board: { earned: result.board.earned, nonContingent: result.board.nonContingent, ...(result.board.returned ? { returned: result.board.returned } : {}) },
    identifySets: result.identifySets,
    index: c.index + 1,
    sampleTouch: result.sampleTouch ?? c.sampleTouch,
    history: st.reinforcerId ? [...c.history, st.reinforcerId] : c.history,
    past,
  };
  return { child, session: { no: c.index + 1, seed, trials: st.trials, steps, end, tokens: st.tokensEarned, events: result.session.events } };
}

/** Цепочка занятий одного ребёнка, по одному в день, до «всё освоено» или `cap` занятий. */
function runChain(chainSeed: number, policy: Policy, cap: number, physicalPromptAllowed = false): Session[] {
  let c = freshChild();
  const out: Session[] = [];
  for (let i = 0; i < cap; i += 1) {
    const r = runSession(c, policy, chainSeed * 1000 + i, T0 + i * DAY_MS, physicalPromptAllowed);
    if ('allMastered' in r) break;
    out.push(r.session);
    c = r.child;
  }
  return out;
}

const short = (id: string) => id.replace('match-', '');
const line = (s: Session) => s.trials.map((t) => `${t.kind}:${short(t.targetId)}:L${t.startPromptLevel}:${t.response}`).join(' | ');

// ---------------------------------------------------------------------------
// Воспроизведение: ошибки в пробах 1-5, 3-5, 3-7
// ---------------------------------------------------------------------------

const WRONG_AT = new Set(['1-5', '3-5', '3-7']);
const scripted: Policy = (_step, sessionNo, trialNo) => (WRONG_AT.has(`${sessionNo}-${trialNo}`) ? 'incorrect' : 'correct');

describe('занятие 3 после ошибок в пробах 1-5, 3-5, 3-7 — не кончается на неверной пробе', () => {
  it('цели — все пять целей (настоящий реестр): до «похожего» эти занятия не доходят', () => {
    expect(IDS).toEqual([SAME2, SAME3, SHAPE, 'match-color-3', 'match-similar-3']);
  });

  describe.each([1, 2, 3, 77])('цепочка %i', (chainSeed) => {
    const [, , third] = runChain(chainSeed, scripted, 3);

    it('предусловие: первые семь проб — базовая линия формы 4 из 5 (последняя неверна), поддержание «из 2» верно, «из 3» неверно', () => {
      expect(third.trials.slice(0, 7).map((t) => `${t.kind}:${short(t.targetId)}:${t.response}`)).toEqual([
        'baseline:shape:independent',
        'baseline:shape:independent',
        'baseline:shape:independent',
        'baseline:shape:independent',
        'baseline:shape:incorrect',
        'maintenance:same-2:independent',
        'maintenance:same-3:incorrect',
      ]);
    });

    it('после последней ошибки — закрывающая проба с полной подсказкой на цели, которой должны жетон за участие', () => {
      const step = third.steps[7];
      expect(step === undefined ? line(third) : [step.trialKind, step.targetId, step.startPromptLevel]).toEqual(['closing', SHAPE, 3]);
    });

    it('после успеха закрывающей — жетон за участие блока формы выдан', () => {
      const closing = third.trials[7];
      expect(closing && SUCCESS.has(closing.response) ? 'успех' : line(third)).toBe('успех');
      expect(third.events.filter((e) => e.kind === 'participation').map((e) => (e as { targetId: string }).targetId)).toContain(SHAPE);
    });

    it('занятие кончается успехом, в занятии не меньше одного жетона', () => {
      expect({ reason: third.end.reason, endedOnSuccess: third.end.endedOnSuccess, last: SUCCESS.has(third.trials[third.trials.length - 1].response) }).toEqual({
        reason: 'completed',
        endedOnSuccess: true,
        last: true,
      });
      expect(third.tokens).toBeGreaterThanOrEqual(1);
    });
  });

  it('физическая подсказка разрешена — закрывающая просит помощь взрослого (L4)', () => {
    const [, , third] = runChain(1, scripted, 3, true);
    const step = third.steps[7];
    expect(step === undefined ? line(third) : [step.trialKind, step.targetId, step.startPromptLevel, step.askAdultForL4]).toEqual(['closing', SHAPE, 3, true]);
  });
});

// ---------------------------------------------------------------------------
// 200 цепочек: маршруты с ошибками
// ---------------------------------------------------------------------------

/** Виды проб, в которых ребёнок маршрута ошибается (со старта L0); разогрев, коррекция и закрывающие — верно. */
const MEASURED = new Set(['teaching', 'baseline', 'verification', 'generalization', 'maintenance', 'transfer']);
/** 30 цепочек — в обычном прогоне; 200 — `ABA_SOAK=1`. */
const CHAINS = Array.from({ length: process.env.ABA_SOAK === '1' ? 200 : 30 }, (_, i) => 9000 + i);
/** Занятий в цепочке — не больше: дефект проявлялся в первых занятиях, пока освоенных целей для закрывающей пробы нет. */
const CAP = 12;

/** Каждая шестая проба со старта L0 неверна (счёт — через всю цепочку). */
function everySixth(): Policy {
  let k = 0;
  return (step) => {
    if (!MEASURED.has(step.trialKind) || step.startPromptLevel !== 0) return 'correct';
    k += 1;
    return k % 6 === 0 ? 'incorrect' : 'correct';
  };
}

/** Каждая проба со старта L0 неверна с вероятностью 15 %. */
function random15(chainSeed: number): Policy {
  const { rng } = seeded(chainSeed * 7919 + 13);
  return (step) => (MEASURED.has(step.trialKind) && step.startPromptLevel === 0 && rng() < 0.15 ? 'incorrect' : 'correct');
}

/** Занятия, которые кончились неуспехом при причине `completed` и без единого жетона. */
function unrewardedFailedEnds(policyOf: (chainSeed: number) => Policy): { sessions: number; bad: string[] } {
  let sessions = 0;
  const bad: string[] = [];
  for (const chainSeed of CHAINS) {
    for (const s of runChain(chainSeed, policyOf(chainSeed), CAP)) {
      sessions += 1;
      if (s.end.reason === 'completed' && !s.end.endedOnSuccess && s.tokens === 0) bad.push(`цепочка ${chainSeed}, занятие ${s.no} (seed ${s.seed}): ${line(s)}`);
    }
  }
  return { sessions, bad };
}

describe(`${CHAINS.length} цепочек с ошибками: занятий без жетона с концом на неуспехе нет`, () => {
  it('маршрут «каждая 6-я проба неверна»', () => {
    const r = unrewardedFailedEnds(() => everySixth());
    expect(r.sessions).toBeGreaterThan(CHAINS.length * 4);
    expect(r.bad).toEqual([]);
  }, 180_000);

  it('маршрут «15 % случайных ошибок»', () => {
    const r = unrewardedFailedEnds(random15);
    expect(r.sessions).toBeGreaterThan(CHAINS.length * 4);
    expect(r.bad).toEqual([]);
  }, 180_000);
});

describe('инвариант 11: перед участием и обменом — успешная проба, не успех по построению для обучающего долга', () => {
  const trial = (over: Partial<AbaTrial>): AbaTrial => ({ kind: 'teaching', targetId: SHAPE, startPromptLevel: 0, response: 'independent', ...over }) as AbaTrial;
  const prev = { events: [] as AbaSessionEvent[], owedAfterFailure: [SHAPE] };
  const part = { kind: 'participation', at: '2026-11-23T06:00:00Z', targetId: SHAPE } as AbaSessionEvent;
  const exch = { kind: 'exchange', at: '2026-11-23T06:00:00Z', tokens: 1 } as AbaSessionEvent;
  const run = (trials: AbaTrial[], events: AbaSessionEvent[]) => {
    const acc: RewardCheck = { checked: 0, bad: [] };
    checkRewards(prev, trials, events, acc, 'т');
    return acc.bad.length;
  };

  it('проверка не пустая: обмен за неверной пробой и участие долга за коррекцией L3 — пойманы, за обучающей верной — нет', () => {
    expect(run([trial({ response: 'incorrect' })], [exch])).toBe(1);
    expect(run([trial({ kind: 'correction', startPromptLevel: 3, response: 'prompted' })], [part])).toBe(1);
    expect(run([trial({ kind: 'closing', startPromptLevel: 3, response: 'prompted' }), trial({ response: 'interrupted' })], [part])).toBe(1);
    expect(run([trial({})], [part, exch])).toBe(0);
  });

  it(`по всем цепочкам набора (${CHAINS.length} × 2 маршрута, «скрипт» × 4) — нарушений нет, проверено событий больше нуля`, () => {
    // наборы выше уже прогнаны: describe.each и маршруты пишут в REWARDS
    expect(REWARDS.checked).toBeGreaterThan(CHAINS.length);
    expect(REWARDS.bad).toEqual([]);
  });
});
