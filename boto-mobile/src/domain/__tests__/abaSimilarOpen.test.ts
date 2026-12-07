/**
 * Открытая цель «похожее» (№206; решения методиста 2026-11-26): вход в занятие (очередь целей), плановый перерыв между
 * первыми пробами и обучением, показанный образец во всех видах проб, исправление на том же образце и стратегии без
 * взгляда на образец. Цели — настоящий реестр, полоса 5–6, «Со взрослым», пробы — через модель экрана.
 */
import { ABA_OBJECT_ART } from '../../assets/registry';
import { ABA_TARGETS, readyAbaTargets } from '../../content/aba';
import type { AbaTarget, AbaTargetState, AbaTrial, AbaTrialKind } from '../../types/aba';
import { matchDueAt, matchTrialInput, optionActive, startMatchTrial, stepMatchTrial, type MatchTrialRun } from '../../ui/aba/model/matchTrialRun';
import { childSchedule } from '../abaBlockSchedule';
import { stageOfPlan } from '../abaParentStage';
import { initialTargetState } from '../abaPrompting';
import { seeded } from '../abaRandom';
import { accessShown, chooseReinforcer, finishAccess, finishBreak, nextStep, recordTrial, startAbaSession, type AbaSessionState, type StartInput, type TrialStep } from '../abaSession';
import { targetForBand } from '../abaTargetRules';
import { initialTokenTraining } from '../abaTokenTraining';
import { acq, masteredState, POOL } from './abaSessionDriver';

const T0 = Date.UTC(2026, 10, 26, 6);
const TODAY = '2026-11-26';
const TARGETS = readyAbaTargets(ABA_TARGETS, ABA_OBJECT_ART).map((t) => targetForBand(t, '5-6'));
const IDS = TARGETS.map((t) => t.id);
const TGT = (id: string) => TARGETS.find((t) => t.id === id)!;
const [SAME2, SAME3, SHAPE, COLOR, SIMILAR] = ['match-same-2', 'match-same-3', 'match-shape', 'match-color-3', 'match-similar-3'];
const PAIRS = TGT(SIMILAR).samplePairs!;

type States = Record<string, AbaTargetState>;
const NOW_INDEX = 6;
const fresh = (id: string) => initialTargetState(TGT(id));
const learning = (id: string) => acq(TGT(id), 0);
/** Освоена, проверка поддержания в этом занятии не нужна. */
const done = (id: string): AbaTargetState => ({ ...masteredState(TGT(id), 0), lastMaintenanceSessionIndex: NOW_INDEX });
/** Освоена, проверка вперемешку пройдена. */
const MIXED_DONE = { days: ['2026-11-24', '2026-11-25'], done: true as const };
const doneMixed = (id: string): AbaTargetState => ({ ...done(id), mixedCheck: MIXED_DONE });
/** Освоена, поддержание просрочено: в этом занятии идёт пробой, а не разогревом. */
const due = (id: string): AbaTargetState => masteredState(TGT(id), 0);
const ladder = (over: States): States => ({ [SAME2]: done(SAME2), [SAME3]: done(SAME3), ...over });
/**
 * Все пять освоены; «похожее» на поддержании, сегодня не нужно; лестнице поддержание нужно (методист 2026-11-27).
 * Проб поддержания в занятии не больше `MAX_PROBES` (2) — их берут «одинаковые»; форма и цвет освоены по базовой
 * линии без пройденного поддержания — в лёгкие не идут (№212, 1.4). Так единственная высоковероятная — «похожее».
 */
const SIM_CLOSING = (): States => ({
  [SAME2]: due(SAME2),
  [SAME3]: due(SAME3),
  [SHAPE]: { ...due(SHAPE), masteredBy: 'baseline', mixedCheck: MIXED_DONE },
  [COLOR]: { ...due(COLOR), masteredBy: 'baseline', mixedCheck: MIXED_DONE },
  [SIMILAR]: { ...done(SIMILAR), phase: 'maintenance', masteredBy: 'criterion', maintenanceGapIndex: 1 },
});

const inputOf = (states: States, seed: number, over: Partial<StartInput> = {}): StartInput => ({
  sessionId: 's6',
  sessionIndex: NOW_INDEX,
  day: TODAY,
  config: 'with_adult',
  band: '5-6',
  targets: TARGETS,
  states,
  reinforcerPool: POOL,
  reinforcerApart: [],
  reinforcerHistory: [],
  tokenTraining: { ...initialTokenTraining(), pairingDone: true, stage: 3 },
  startedAt: T0,
  seed,
  identifySets: [],
  physicalPromptAllowed: false,
  autoPlacement: true,
  observers: [{ id: 'o1', role: 'parent', trained: false }],
  primaryObserverId: 'o1',
  ...over,
});

/** Что жмёт ребёнок: `undefined` — верную. */
type Choose = (step: TrialStep, trials: readonly AbaTrial[]) => string | undefined;

function runTrial(r0: MatchTrialRun, card: string, at0: number): { r: MatchTrialRun; at: number } {
  let at = at0 + 1000;
  let r = stepMatchTrial(r0, { type: 'tap_sample', at });
  if (optionActive(r, card)) r = stepMatchTrial(r, { type: 'tap_option', id: card, at: (at += 700) });
  for (let guard = 0; !r.done && guard < 50; guard += 1) {
    if (r.awaitingL4) {
      r = stepMatchTrial(r, { type: 'adult', button: 'l4_skipped', at });
      break;
    }
    if (optionActive(r, r.step.sampleCardId!)) {
      r = stepMatchTrial(r, { type: 'tap_option', id: r.step.sampleCardId!, at: (at += 500) });
      continue;
    }
    const next = matchDueAt(r);
    if (next === null) break;
    at = Math.max(at, next);
    r = stepMatchTrial(r, { type: 'due', at });
  }
  if (!r.done) throw new Error('проба не закончилась');
  return { r, at };
}

type Session = { plan: AbaSessionState; trials: AbaTrial[]; steps: TrialStep[]; order: string[]; schedules: ReturnType<typeof childSchedule>[]; endedOnSuccess: boolean };

/** Занятие до конца. `order` — что шло: вид пробы с целью, `access`, `break`. */
/** `accessMs` — сколько длится игра (по умолчанию вся): короче шага — плановый перерыв за ней остаётся (№212). */
function runSession(input: StartInput, choose: Choose = () => undefined, seen?: (t: AbaTrial) => void, accessMs?: number): Session {
  const plan = startAbaSession(input);
  let st = plan;
  let now = T0;
  const steps: TrialStep[] = [];
  const order: string[] = [];
  const schedules: Session['schedules'] = [];
  for (let guard = 0; guard < 400; guard += 1) {
    const next = nextStep(st, now);
    st = next.state;
    const step = next.step;
    if (step.kind === 'choose_reinforcer') st = chooseReinforcer(st, step.options[0], now, 'child');
    else if (step.kind === 'break') {
      order.push('break');
      schedules.push(childSchedule(st));
      st = finishBreak(st, (now += 60_000)).state;
    } else if (step.kind === 'access') {
      order.push('access');
      st = finishAccess(accessShown(st), (now += accessMs ?? step.durationMs));
    } else if (step.kind === 'end') return { plan, trials: st.trials, steps, order, schedules, endedOnSuccess: step.endedOnSuccess };
    else if (step.kind !== 'trial') throw new Error(`неожиданный шаг ${step.kind}`);
    else {
      steps.push(step);
      order.push(`${step.trialKind}:${step.targetId}`);
      const shownAt = now + step.pauseBeforeMs;
      const run = startMatchTrial({ step, target: st.targets[step.targetId], config: 'with_adult', seed: st.seed, trialId: `t${steps.length}`, sessionId: st.sessionId, index: st.trials.length, shownAt });
      const played = runTrial(run, choose(step, st.trials) ?? step.sampleCardId!, shownAt);
      now = played.at + 200;
      const res = recordTrial(st, matchTrialInput(played.r), now);
      if (!res.ok) throw new Error(`${step.trialKind} ${step.targetId}: ${res.errors.join('; ')}`);
      st = res.state;
      seen?.(res.trial);
      now += 3000;
    }
  }
  throw new Error('занятие не дошло до конца');
}

const breaksIn = (plan: AbaSessionState) => plan.queue.filter((q) => q.kind === 'break').length;
/** Что стоит в очереди прямо перед и сразу после первого перерыва. */
function aroundBreak(plan: AbaSessionState) {
  const i = plan.queue.findIndex((q) => q.kind === 'break');
  return { before: plan.queue[i - 1], after: plan.queue[i + 1] };
}

describe('вход «похожего» в занятие (решение методиста 2026-11-26)', () => {
  const plan = (states: States) => startAbaSession(inputOf(states, 5));
  const planOf = (states: States) => {
    const p = plan(states);
    return { placement: p.placementTargetIds, baseline: p.baselineTargetIds, teaching: p.teachingTargetIds, mixed: p.mixedTargetIds ?? [] };
  };
  const stage = (states: States) => stageOfPlan(plan(states), states, IDS);

  it('форма освоена, цвет ещё на базовой — базовая цвета, «похожее» ждёт', () => {
    expect(planOf(ladder({ [SHAPE]: done(SHAPE) }))).toEqual({ placement: [], baseline: [COLOR], teaching: [], mixed: [] });
  });

  // «похожее» — только после формы, цвета и их смешанного блока (№212, методист 2026-11-27; раньше — после первой из двух)
  it('форма освоена, цвет в обучении — обучение цвету, «похожего» нет', () => {
    expect(planOf(ladder({ [SHAPE]: done(SHAPE), [COLOR]: learning(COLOR) }))).toEqual({ placement: [], baseline: [], teaching: [COLOR], mixed: [] });
  });

  it('цвет освоен, форма в обучении — обучение форме, «похожего» нет', () => {
    expect(planOf(ladder({ [SHAPE]: learning(SHAPE), [COLOR]: done(COLOR) }))).toEqual({ placement: [], baseline: [], teaching: [SHAPE], mixed: [] });
  });

  it('форма и цвет обе в обучении — «похожее» ждёт', () => {
    expect(planOf(ladder({ [SHAPE]: learning(SHAPE), [COLOR]: learning(COLOR) }))).toEqual({ placement: [], baseline: [], teaching: [SHAPE, COLOR], mixed: [] });
  });

  it('форма и цвет освоены, день смешанного блока — в плане блок, «похожего» нет нигде', () => {
    const p = plan(ladder({ [SHAPE]: done(SHAPE), [COLOR]: done(COLOR) }));
    expect(p.mixedTargetIds).toEqual([SHAPE, COLOR]);
    expect(p.queue.some((q) => q.kind === 'trial' && q.trial.targetId === SIMILAR)).toBe(false);
  });

  it('смешанный блок сегодня уже был, но не пройден — «похожего» нет (№212: нужен mixedCheck.done у обеих)', () => {
    const today = (id: string): AbaTargetState => ({ ...done(id), mixedCheck: { days: [TODAY] } });
    expect(planOf(ladder({ [SHAPE]: today(SHAPE), [COLOR]: today(COLOR) })).baseline).not.toContain(SIMILAR);
  });

  it('форма и цвет прошли смешанный блок — «похожее» в первых пробах', () => {
    expect(planOf(ladder({ [SHAPE]: doneMixed(SHAPE), [COLOR]: doneMixed(COLOR) }))).toEqual({ placement: [], baseline: [SIMILAR], teaching: [], mixed: [] });
  });

  it('четыре освоены, блок пройден, «похожее» новое — этап baseline, а не «всё освоено»', () => {
    expect(stage(ladder({ [SHAPE]: doneMixed(SHAPE), [COLOR]: doneMixed(COLOR) }))).toEqual({ kind: 'baseline', targetId: SIMILAR });
  });

  it('освоены все пять — all_mastered', () => {
    expect(stage(ladder({ [SHAPE]: doneMixed(SHAPE), [COLOR]: doneMixed(COLOR), [SIMILAR]: done(SIMILAR) }))).toEqual({ kind: 'all_mastered' });
  });

  it('свежий ребёнок, пять целей — проверка сверху вниз начинается с формы', () => {
    expect(planOf({})).toEqual({ placement: [SHAPE], baseline: [SHAPE], teaching: [], mixed: [] });
    expect(stage({})).toEqual({ kind: 'placement', targetId: SHAPE });
  });

  it('проверка формы провалена — следующей проверяется «из трёх», а не «похожее»', () => {
    const p = plan({ [SHAPE]: { ...fresh(SHAPE), placementTriedAt: '2026-11-25T06:00:00.000Z' } as unknown as AbaTargetState });
    expect(p.placementTargetIds).toEqual([SAME3]);
    expect(p.baselineTargetIds).not.toContain(SIMILAR);
  });
});

describe('базовая линия и обучение в одном занятии: один плановый перерыв, сразу после блока базовой', () => {
  // пара «похожее на базовой + цвет в обучении» с №212 не бывает (похожее — после цвета); механику проверяет пара
  // «цвет на базовой + форма в обучении»
  const COLOR_SHAPE = ladder({ [SHAPE]: learning(SHAPE) });

  it.each([
    ['цвет на базовой, форма в обучении', COLOR_SHAPE, COLOR, SHAPE],
    ['то же с поддержанием и переносом в конце', { ...COLOR_SHAPE, [SAME2]: due(SAME2), [SHAPE]: { ...learning(SHAPE), recentIndependentRates: [0.8] } }, COLOR, SHAPE],
  ] as [string, States, string, string][])('%s', (_name, states, base, teach) => {
    for (const seed of [1, 77, 901]) {
      const plan = startAbaSession(inputOf(states, seed));
      expect([plan.baselineTargetIds, plan.teachingTargetIds]).toEqual([[base], [teach]]);
      expect(breaksIn(plan)).toBe(1);
      const { before, after } = aroundBreak(plan);
      expect(before).toEqual({ kind: 'block_end', targetId: base, participation: true });
      expect(after).toMatchObject({ kind: 'trial', trial: { kind: 'teaching', targetId: teach } });
    }
  });

  it('без базовой — как было: одна цель в обучении с пробами — перерыв перед ними; без проб — перерыва нет; две цели — между блоками', () => {
    const gen = { ...learning(COLOR), recentIndependentRates: [0.8] };
    const withProbe = startAbaSession(inputOf(ladder({ [SHAPE]: doneMixed(SHAPE), [COLOR]: gen, [SIMILAR]: done(SIMILAR) }), 3));
    expect(breaksIn(withProbe)).toBe(1);
    expect(aroundBreak(withProbe)).toMatchObject({ before: { kind: 'block_end', targetId: COLOR }, after: { kind: 'trial', trial: { kind: 'generalization', targetId: COLOR } } });
    const noProbe = startAbaSession(inputOf(ladder({ [SHAPE]: doneMixed(SHAPE), [COLOR]: learning(COLOR), [SIMILAR]: done(SIMILAR) }), 3));
    expect(breaksIn(noProbe)).toBe(0);
    // две цели в обучении — форма и цвет (с №212 «похожее» при цвете в обучении закрыто)
    const two = startAbaSession(inputOf(ladder({ [SHAPE]: learning(SHAPE), [COLOR]: learning(COLOR) }), 3));
    expect(breaksIn(two)).toBe(1);
    expect(aroundBreak(two)).toMatchObject({ before: { kind: 'block_end', targetId: SHAPE }, after: { kind: 'trial', trial: { kind: 'teaching', targetId: COLOR } } });
  });

  it('только базовая — перерыва нет', () => {
    expect(breaksIn(startAbaSession(inputOf(ladder({ [SHAPE]: doneMixed(SHAPE), [COLOR]: doneMixed(COLOR) }), 3)))).toBe(0);
  });

  it('ступень 1: жетон за участие в базовой → обмен и игра → перерыв → обучение; расписание: работы ещё один отрезок, полоса есть', () => {
    const input = inputOf(COLOR_SHAPE, 21, { tokenTraining: { ...initialTokenTraining(), pairingDone: true, stage: 1 } });
    // игра отыграна полностью — она и есть перерыв (№212): перерыва нет, после игры сразу обучение
    const full = runSession(input);
    const j = full.order.indexOf(`baseline:${COLOR}`, full.order.lastIndexOf(`baseline:${COLOR}`));
    expect(full.order.slice(j, j + 3)).toEqual([`baseline:${COLOR}`, 'access', `teaching:${SHAPE}`]);
    expect(full.order).not.toContain('break');
    // игра оборвана на 8-й секунде — перерыв остаётся, как раньше
    const s = runSession(input, undefined, undefined, 8_000);
    const i = s.order.indexOf('break');
    expect(s.order.slice(i - 2, i + 2)).toEqual([`baseline:${COLOR}`, 'access', 'break', `teaching:${SHAPE}`]);
    expect(s.order.filter((x) => x === 'break')).toHaveLength(1);
    expect(s.schedules).toHaveLength(1);
    expect(s.schedules[0]).toMatchObject({ blocksLeft: 1, isLast: true });
    expect(s.schedules[0].then).not.toBeNull();
    expect(s.schedules[0].reinforcerId).not.toBeNull();
    expect(s.endedOnSuccess).toBe(true);
  });

  it('доска полна перед этим перерывом на ступени 3 — обмен и доступ до перерыва, на перерыве доска пуста', () => {
    const input = inputOf(COLOR_SHAPE, 21);
    const size = startAbaSession(input).board.size;
    // игра оборвана на 8-й секунде — перерыв остаётся (полная игра его сняла бы, №212)
    const s = runSession({ ...input, board: { earned: size - 1, nonContingent: 0 } }, undefined, undefined, 8_000);
    const i = s.order.indexOf('break');
    expect(s.order[i - 1]).toBe('access');
    expect(s.schedules[0].then).toEqual({ size, earned: 0 });
  });
});

describe('показанный образец и исправление', () => {
  const ONLY = [SAME2, SAME3, SIMILAR].map(TGT);
  const wrongCard: Choose = (step) => step.field!.find((c) => c !== step.sampleCardId);
  const kindsOf = (s: Session) => s.trials.filter((t) => t.targetId === SIMILAR);
  const check = (t: AbaTrial) => {
    expect(t.sampleShownId).toBe(PAIRS[t.sampleCardId!]);
    expect(t.field).not.toContain(t.sampleShownId);
  };

  const cases: [AbaTrialKind, () => Session][] = [
    ['baseline', () => runSession(inputOf(ladder({ [SHAPE]: doneMixed(SHAPE), [COLOR]: doneMixed(COLOR) }), 4))],
    ['teaching', () => runSession(inputOf(ladder({ [SHAPE]: doneMixed(SHAPE), [COLOR]: doneMixed(COLOR), [SIMILAR]: learning(SIMILAR) }), 4))],
    ['correction', () => runSession(inputOf(ladder({ [SHAPE]: doneMixed(SHAPE), [COLOR]: doneMixed(COLOR), [SIMILAR]: learning(SIMILAR) }), 4), (st, tr) => (st.trialKind === 'teaching' && st.targetId === SIMILAR && !tr.some((t) => t.targetId === SIMILAR) ? wrongCard(st, tr) : undefined))],
    ['transfer', () => runSession(inputOf(ladder({ [SHAPE]: doneMixed(SHAPE), [COLOR]: doneMixed(COLOR), [SIMILAR]: learning(SIMILAR) }), 4), (st, tr) => (st.trialKind === 'teaching' && st.targetId === SIMILAR && !tr.some((t) => t.targetId === SIMILAR) ? wrongCard(st, tr) : undefined))],
    ['generalization', () => runSession(inputOf(ladder({ [SHAPE]: doneMixed(SHAPE), [COLOR]: doneMixed(COLOR), [SIMILAR]: { ...learning(SIMILAR), recentIndependentRates: [0.8] } }), 4))],
    ['maintenance', () => runSession(inputOf(ladder({ [SHAPE]: doneMixed(SHAPE), [COLOR]: doneMixed(COLOR), [SIMILAR]: due(SIMILAR) }), 4))],
    ['verification', () => runSession(inputOf(ladder({ [SHAPE]: doneMixed(SHAPE), [COLOR]: doneMixed(COLOR), [SIMILAR]: { ...done(SIMILAR), masteredBy: 'home_unverified' } }), 4, { observers: [{ id: 'o1', role: 'specialist', trained: true }] }))],
    // разогрев на «похожем»: остальные освоенные заняты пробами поддержания
    ['high_p', () => runSession(inputOf({ [SAME2]: due(SAME2), [SAME3]: due(SAME3), [SIMILAR]: done(SIMILAR) }, 4, { targets: ONLY }))],
    // закрывающая на «похожем»: освоенные заняты поддержанием, занятие кончилось бы ошибкой
    // методист 2026-11-27: все пять освоены, «похожее» на поддержании и сегодня не нужно — оно единственная
    // высоковероятная; остальным четырём поддержание нужно, пробы поддержания проваливаются — закрывает «похожее»
    ['closing', () => runSession(inputOf(SIM_CLOSING(), 4), (st) => (st.trialKind === 'maintenance' ? wrongCard(st, []) : undefined))],
  ];

  it('сценарий закрывающей: единственная высоковероятная — «похожее»; разогрев на нём, в конце closing на нём', () => {
    const plan = startAbaSession(inputOf(SIM_CLOSING(), 4));
    expect(plan.highPTargetIds).toEqual([SIMILAR]);
    const s = runSession(inputOf(SIM_CLOSING(), 4), (st) => (st.trialKind === 'maintenance' ? wrongCard(st, []) : undefined));
    const own = s.trials.filter((t) => t.targetId === SIMILAR);
    expect(own.slice(0, 2).map((t) => t.kind)).toEqual(['high_p', 'high_p']);
    expect(s.trials.at(-1)).toMatchObject({ kind: 'closing', targetId: SIMILAR });
    own.forEach(check);
  });

  it.each(cases)('%s «похожего» — показан второй рисунок верной карточки', (kind, play) => {
    const own = kindsOf(play());
    const of = own.filter((t) => t.kind === kind);
    expect(of.length).toBeGreaterThan(0);
    own.forEach(check);
  });

  it('исправление и повтор после ошибки — на том же образце, что и ошибка (№208)', () => {
    for (const seed of [4, 91, 300, 777]) {
      const s = runSession(inputOf(ladder({ [SHAPE]: doneMixed(SHAPE), [COLOR]: doneMixed(COLOR), [SIMILAR]: learning(SIMILAR) }), seed), (st, tr) => (st.trialKind === 'teaching' && st.targetId === SIMILAR && !tr.some((t) => t.targetId === SIMILAR) ? wrongCard(st, tr) : undefined));
      const own = s.trials.filter((t) => t.targetId === SIMILAR);
      expect(own.slice(0, 3).map((t) => [t.kind, t.response])).toEqual([['teaching', 'incorrect'], ['correction', 'prompted'], ['transfer', 'independent']]);
      expect(new Set(own.slice(0, 3).map((t) => t.sampleShownId)).size).toBe(1);
    }
  });

  it('задержка до подсказки — всё окно ответа (№209): обучение и повтор «похожего» со старта L0', () => {
    const s = cases.find(([k]) => k === 'transfer')![1]();
    const own = s.steps.filter((st) => st.targetId === SIMILAR && (st.trialKind === 'teaching' || st.trialKind === 'transfer'));
    expect(own.length).toBeGreaterThan(5);
    for (const st of own) expect(st.promptDelayMs).toBe(5000);
  });

  it('освоенное вперемешку: «похожее» в обучении перебивается знакомым, освоенное «похожее» — само бывает знакомым', () => {
    const teach = runSession(inputOf(ladder({ [SHAPE]: doneMixed(SHAPE), [COLOR]: doneMixed(COLOR), [SIMILAR]: learning(SIMILAR) }), 8));
    const inBlock = teach.plan.queue.flatMap((q) => (q.kind === 'trial' && q.trial.inBlockOf ? [q.trial] : []));
    expect(inBlock.length).toBeGreaterThan(0);
    expect(inBlock.every((t) => t.inBlockOf === SIMILAR && t.targetId !== SIMILAR)).toBe(true);
    const mixed = runSession(inputOf({ [SAME2]: due(SAME2), [SAME3]: { ...learning(SAME3) }, [SIMILAR]: done(SIMILAR) }, 8, { targets: ONLY }));
    const similarInBlock = mixed.trials.filter((t) => t.targetId === SIMILAR && t.kind === 'high_p');
    expect(similarInBlock.length).toBeGreaterThan(0);
    similarInBlock.forEach(check);
  });
});

describe('стратегии без взгляда на образец не набирают критерий «похожего»', () => {
  const STATES = ladder({ [SHAPE]: doneMixed(SHAPE), [COLOR]: doneMixed(COLOR), [SIMILAR]: learning(SIMILAR) });

  /** Доля верных в обучающих пробах со старта L0 и доля занятий «4 из 5» за 60 занятий. */
  function rate(strategy: 'longest' | 'rewarded' | 'random'): { correct: number; fourOfFive: number } {
    const { rng } = seeded(20261126);
    const any = <T,>(xs: readonly T[]) => xs[Math.floor(rng() * xs.length)];
    let ok = 0;
    let all = 0;
    let four = 0;
    const n = 60;
    for (let i = 0; i < n; i += 1) {
      const lastCorrect = new Map<string, number>();
      let rewarded: string | undefined;
      let k = 0;
      const choose: Choose = (step) => {
        if (step.targetId !== SIMILAR || (step.trialKind !== 'teaching' && step.trialKind !== 'transfer')) return undefined;
        const paired = step.field!.filter((c) => PAIRS[c]);
        if (strategy === 'rewarded' && rewarded && paired.includes(rewarded)) return rewarded;
        if (strategy === 'longest') {
          const last = (c: string) => lastCorrect.get(c) ?? -1;
          const min = Math.min(...paired.map(last));
          return any(paired.filter((c) => last(c) === min));
        }
        return any(paired);
      };
      const s = runSession(inputOf(STATES, 31 + i * 101), choose, (t) => {
        if (t.targetId !== SIMILAR) return;
        lastCorrect.set(t.sampleCardId!, (k += 1));
        if (t.response === 'independent') rewarded = t.sampleCardId;
      });
      const teach = s.trials.filter((t) => t.targetId === SIMILAR && t.kind === 'teaching' && t.startPromptLevel === 0);
      const right = teach.filter((t) => t.response === 'independent').length;
      ok += right;
      all += teach.length;
      if (right >= 4) four += 1;
    }
    expect(all).toBeGreaterThan(100);
    return { correct: ok / all, fourOfFive: four / n };
  }

  it.each(['longest', 'rewarded', 'random'] as const)('%s: доля верных ≤ 0,65, «4 из 5» — не больше четверти занятий', (strategy) => {
    const r = rate(strategy);
    expect(r.correct).toBeLessThanOrEqual(0.65);
    expect(r.fourOfFive).toBeLessThanOrEqual(0.25);
  });
});

// предусловие файла: состояния собраны по настоящим целям
it('цели — все пять, настоящий реестр', () => {
  expect((TARGETS as readonly AbaTarget[]).map((t) => t.id)).toEqual([SAME2, SAME3, SHAPE, COLOR, SIMILAR]);
});
