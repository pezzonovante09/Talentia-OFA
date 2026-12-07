/**
 * №209: у `match` на старте L0 (обучение, перенос) задержка до подсказки — всё окно ответа. Ребёнок, который сам верно
 * выбирает за 2–4.9 с, отвечает самостоятельно и получает жетон.
 *
 * Харнесс — как в `abaMerged6.test.ts`: настоящие цели, полоса 5–6, «Со взрослым», пробы через модель экрана. Срок
 * модели (`matchDueAt`) обрабатывается **до** касания: иначе ребёнок «успевает» раньше подсказки, чего не бывает.
 */
import { readyAbaTargets } from '../../content/aba';
import { MATCH_LEVEL1 } from '../../content/aba/match-level1';
import { DEV_PLACEHOLDER_ART } from '../../services/local/abaStart';
import type { AbaTarget, AbaTargetState, AbaTrial, PromptLevel } from '../../types/aba';
import { matchDueAt, matchTrialInput, optionActive, startMatchTrial, stepMatchTrial, type MatchTrialRun } from '../../ui/aba/model/matchTrialRun';
import { sampleTouchInput, startSampleTouch, stepSampleTouch } from '../../ui/aba/model/sampleTouchRun';
import { initialTargetState, promptDelayMs, type SessionTrials } from '../abaPrompting';
import { initialSampleTouch } from '../abaSampleTouch';
import type { AbaSessionParams } from '../abaSessionParams';
import {
  accessShown,
  chooseReinforcer,
  finishAbaSession,
  finishAccess,
  finishBreak,
  nextStep,
  recordSampleTouch,
  recordTrial,
  startAbaSession,
  type AbaSessionState,
  type StartInput,
  type TrialStep,
} from '../abaSession';
import { targetForBand } from '../abaTargetRules';
import { initialTokenTraining, type TokenTrainingState } from '../abaTokenTraining';
import { tgt } from './abaSessionDriver';

const DAY0 = Date.UTC(2026, 10, 15, 6);
const DAY_MS = 86_400_000;
const POOL = ['puzzle', 'bubbles', 'drum', 'paint_drop', 'kaleidoscope', 'pinwheel'];
const TARGETS = readyAbaTargets(MATCH_LEVEL1, DEV_PLACEHOLDER_ART).map((t) => targetForBand(t, '5-6'));
const target = (id: string) => TARGETS.find((t) => t.id === id)!;
const [SAME2, COLOR] = ['match-same-2', 'match-color-3'];
const SEEDS = [1000, 1097, 1194];
const SPEEDS = [700, 2000, 3000, 4000, 4200, 4900];
/** Через столько от показа ребёнок касается образца. */
const TOUCH_MS = 1000;

/** Одна проба: касание образца, затем выбор через `pickMs` от образца. `pickMs = null` — дождался метки и ответил. */
type Plan = { wrong: boolean; pickMs: number | null };

function playTrial(r0: MatchTrialRun, plan: Plan, shownAt: number): { run: MatchTrialRun; at: number } {
  let r = r0;
  let at = shownAt;
  const runDue = (limit: number) => {
    for (let due = matchDueAt(r); due !== null && due <= limit; due = matchDueAt(r)) {
      r = stepMatchTrial(r, { type: 'due', at: due });
      at = due;
    }
  };
  const touchAt = shownAt + TOUCH_MS;
  runDue(touchAt - 1);
  r = stepMatchTrial(r, { type: 'tap_sample', at: touchAt });
  at = touchAt;
  let pickAt: number;
  if (plan.pickMs === null) {
    const due = matchDueAt(r)!;
    runDue(due);
    pickAt = due + 500;
  } else {
    pickAt = touchAt + plan.pickMs;
    runDue(pickAt - 1);
  }
  const id = plan.wrong ? r.step.field!.find((x) => x !== r.step.sampleCardId)! : r.step.sampleCardId!;
  if (!r.done && optionActive(r, id)) {
    r = stepMatchTrial(r, { type: 'tap_option', id, at: pickAt });
    at = pickAt;
  }
  runDue(Infinity);
  if (r.awaitingL4) r = stepMatchTrial(r, { type: 'adult', button: 'l4_skipped', at });
  return { run: r, at };
}

type Child = {
  states: Record<string, AbaTargetState>;
  tokenTraining: TokenTrainingState;
  board?: StartInput['board'];
  sampleTouch: StartInput['sampleTouch'];
  past: Record<string, SessionTrials[]>;
  index: number;
};

const freshChild = (): Child => ({
  states: {},
  tokenTraining: { ...initialTokenTraining(), pairingDone: true, stage: 1 },
  sampleTouch: initialSampleTouch(),
  past: {},
  index: 0,
});

const acquiring = (id: string, start: PromptLevel): AbaTargetState => ({
  ...initialTargetState(target(id)),
  phase: 'acquisition',
  startPromptLevel: start,
  lastSuccessfulPromptLevel: start,
});

/** «b3»: «одинаковые из 2» уже в обучении со старта L3, шаг «коснись» пройден. */
const b3Child = (): Child => ({ ...freshChild(), sampleTouch: { ...initialSampleTouch(), passed: true }, states: { [SAME2]: acquiring(SAME2, 3) } });

type Act = (step: TrialStep, trials: readonly AbaTrial[], session: number) => Plan;
type Session = { child: Child; trials: AbaTrial[]; state: AbaSessionState; tokens: number; teaching: AbaTrial[] };

function playSession(c: Child, act: Act, seed: number, params?: AbaSessionParams): Session {
  let now = DAY0 + c.index * DAY_MS;
  let st = startAbaSession({
    sessionId: `s${c.index}`,
    sessionIndex: c.index,
    day: new Date(now).toISOString().slice(0, 10),
    config: 'with_adult',
    band: '5-6',
    targets: TARGETS,
    states: c.states,
    reinforcerPool: POOL,
    reinforcerApart: [],
    reinforcerHistory: [],
    tokenTraining: c.tokenTraining,
    startedAt: now,
    seed,
    ...(c.board ? { board: c.board } : {}),
    identifySets: [],
    physicalPromptAllowed: false,
    autoPlacement: true,
    observers: [{ id: 'o1', role: 'parent', trained: false }],
    primaryObserverId: 'o1',
    sampleTouch: c.sampleTouch,
    ...(params ? { params } : {}),
  });
  for (let guard = 0; guard < 300; guard += 1) {
    const next = nextStep(st, now);
    st = next.state;
    const step = next.step;
    if (step.kind === 'end') return closeSession(c, st, now);
    if (step.kind === 'choose_reinforcer') st = chooseReinforcer(st, step.options[0], now, 'child');
    else if (step.kind === 'break') {
      now += 60_000;
      st = finishBreak(st, now).state;
    } else if (step.kind === 'access') {
      st = accessShown(st);
      now += step.durationMs;
      st = finishAccess(st, now);
    } else if (step.kind === 'sample_touch') {
      now += 1500;
      st = recordSampleTouch(st, sampleTouchInput(stepSampleTouch(startSampleTouch(step, now - 1500), { type: 'tap_sample', at: now })), now).state;
      now += 2000;
    } else if (step.kind === 'trial') {
      const run = startMatchTrial({ step, target: st.targets[step.targetId], config: 'with_adult', seed: st.seed, trialId: `t${c.index}-${st.trials.length}`, sessionId: st.sessionId, index: st.trials.length, shownAt: now });
      const played = playTrial(run, act(step, st.trials, c.index), now);
      now = played.at + 200;
      const res = recordTrial(st, matchTrialInput(played.run), now);
      if (!res.ok) throw new Error(res.errors.join('; '));
      st = res.state;
      now += 5000;
    } else throw new Error(`неожиданный шаг ${step.kind}`);
  }
  throw new Error('занятие не дошло до конца');
}

function closeSession(c: Child, state: AbaSessionState, now: number): Session {
  const result = finishAbaSession(state, now, c.past, undefined, undefined, { routineExchangeInWindow: false });
  const past = { ...c.past };
  for (const id of new Set(state.trials.map((t) => t.targetId))) {
    past[id] = [...(past[id] ?? []), { index: c.index, trials: state.trials.filter((t) => t.targetId === id) }];
  }
  return {
    trials: state.trials,
    state,
    tokens: state.tokensEarned,
    teaching: state.trials.filter((t) => t.kind === 'teaching'),
    child: {
      states: { ...c.states, ...result.states },
      tokenTraining: result.tokenTraining,
      board: { earned: result.board.earned, nonContingent: result.board.nonContingent },
      sampleTouch: result.sampleTouch ?? c.sampleTouch,
      past,
      index: c.index + 1,
    },
  };
}

type Route = { name: string; child: () => Child; wrong: (step: TrialStep, trials: readonly AbaTrial[], session: number) => boolean; targetId: string };
const ROUTES: Record<'b2' | 'b3' | 'v', Route> = {
  b3: { name: 'b3: «одинаковые из 2» в обучении со старта L3', child: b3Child, wrong: () => false, targetId: SAME2 },
  b2: { name: 'b2: проверки занятий 1 и 2 провалены', child: freshChild, wrong: (step, _t, i) => i <= 1 && step.trialKind === 'baseline', targetId: SAME2 },
  v: {
    name: 'в: ошибка на первом круге занятия 2',
    child: freshChild,
    wrong: (step, trials, i) => i === 1 && step.targetId === COLOR && !trials.some((t) => t.targetId === COLOR),
    targetId: COLOR,
  },
};

/** Прогон маршрута: занятие освоения цели, занятия обучения без жетона, флаги цели. */
function playRoute(route: Route, seed: number, plan: (step: TrialStep) => number | null, sessions: number) {
  let c = route.child();
  let masteredAt: number | null = null;
  let flaggedAt: number | null = null;
  const flags = new Set<string>();
  const noToken: number[] = [];
  for (let i = 0; i < sessions; i += 1) {
    const s = playSession(c, (step, trials) => ({ wrong: route.wrong(step, trials, i), pickMs: plan(step) }), seed + i * 13);
    const st = s.child.states[route.targetId];
    if (masteredAt === null && (st?.phase === 'mastered' || st?.phase === 'maintenance')) masteredAt = i + 1;
    st?.flags.forEach((f) => flags.add(f));
    if (flaggedAt === null && st?.flags.includes('prompt_dependent')) flaggedAt = i + 1;
    if (s.teaching.length && s.tokens === 0) noToken.push(i + 1);
    c = s.child;
  }
  return { masteredAt, flaggedAt, flags: [...flags], noToken };
}

describe('задержка до подсказки у match — всё окно ответа', () => {
  const delay = (t: AbaTarget, s: AbaTargetState, kind: AbaTrial['kind'], start: PromptLevel, windowMs: number) => promptDelayMs(s, t, kind, start, windowMs);
  const m = target(SAME2);
  const s0 = acquiring(SAME2, 0);

  it.each(['teaching', 'transfer'] as const)('%s со старта L0: окно 5000 → 5000, окно специалиста 10000 → 10000', (kind) => {
    expect(delay(m, s0, kind, 0, 5000)).toBe(5000);
    expect(delay(m, s0, kind, 0, 10_000)).toBe(10_000);
  });

  it('старт L1 и выше — без задержки', () => {
    for (const start of [1, 2, 3] as const) expect(delay(m, acquiring(SAME2, start), 'teaching', start, 5000)).toBeNull();
  });

  it.each(['baseline', 'maintenance', 'generalization', 'verification', 'high_p'] as const)('%s — без задержки', (kind) => {
    expect(delay(m, s0, kind, 0, 5000)).toBeNull();
  });

  it('старый профиль с сохранённой задержкой 1000 мс — всё равно окно', () => {
    expect(delay(m, { ...s0, currentDelayMs: 1000 }, 'teaching', 0, 5000)).toBe(5000);
    expect(delay(m, { ...s0, currentDelayMs: 4000 }, 'transfer', 0, 5000)).toBe(5000);
  });

  it('другие форматы — как было: repeat_word с прогрессивной задержкой ждёт currentDelayMs', () => {
    const word = tgt('w', { format: 'repeat_word', delayMode: 'progressive', delayMs: 3000 });
    expect(delay(word, { ...initialTargetState(word), currentDelayMs: 1000 }, 'teaching', 0, 5000)).toBe(1000);
  });

  it('шаг занятия и первое предъявление: окно 5000, со специалистом 10000', () => {
    const child = { ...b3Child(), states: { [SAME2]: s0 } };
    for (const params of [undefined, { responseWindowMs: { match: 10_000 } }] as const) {
      const first = playSession(child, () => ({ wrong: false, pickMs: 500 }), 1, params).teaching[0];
      expect(first.promptDelayMs).toBe(params ? 10_000 : 5000);
      expect(first.presentationLog[0].windowMs).toBe(params ? 10_000 : 5000);
    }
  });
});

describe('граница окна на экране: выбор сам и подсказка', () => {
  const child = { ...b3Child(), states: { [SAME2]: acquiring(SAME2, 0) } };
  const first = (pickMs: number, params?: AbaSessionParams) => playSession(child, () => ({ wrong: false, pickMs }), 77, params).teaching[0];

  it.each([700, 1001, 2000, 4999, 5000])('%d мс от образца — independent и жетон', (ms) => {
    expect(first(ms)).toMatchObject({ response: 'independent', promptLevelUsed: 0, tokens: 1 });
  });

  it.each([5001, 5500])('%d мс от образца — prompted на L1, жетона нет', (ms) => {
    expect(first(ms)).toMatchObject({ response: 'prompted', promptLevelUsed: 1, tokens: 0 });
  });

  it('окно специалиста 10000: 9999 мс — independent, 10001 — prompted', () => {
    const params: AbaSessionParams = { responseWindowMs: { match: 10_000 } };
    expect(first(9999, params)).toMatchObject({ response: 'independent', tokens: 1 });
    expect(first(10_001, params)).toMatchObject({ response: 'prompted', tokens: 0 });
  });
});

describe('маршруты «всегда верно, выбор через T»: от T ≤ 4.9 с ничего не зависит', () => {
  // прежде (задержка 1 с → 4 с) при T = 2 терялось до двух занятий жетонов, при T = 4.2 цель не осваивалась
  const MASTERED = { b3: 4, b2: 6, v: 6 } as const;
  describe.each(['b3', 'b2', 'v'] as const)('%s', (key) => {
    it.each(SPEEDS)('T = %d мс: освоено в занятии как у быстрого, без флагов, в каждом занятии обучения есть жетон', (T) => {
      for (const seed of SEEDS) {
        const r = playRoute(ROUTES[key], seed, () => T, 8);
        expect(r).toEqual({ masteredAt: MASTERED[key], flaggedAt: null, flags: [], noToken: [] });
      }
    });
  });
});

describe('зависимость от подсказки', () => {
  // ждёт метку и отвечает после неё, но только там, где метка бывает: обучение и перенос со старта L0
  const waits = (step: TrialStep) => (step.promptDelayMs !== null ? null : 500);

  it.each([
    ['b3', 3],
    ['b2', 6],
    ['v', 5],
  ] as const)('%s: ждёт метку — флаг после трёх занятий с обучающими пробами со старта L0 (занятие %d)', (key, at) => {
    for (const seed of SEEDS) expect(playRoute(ROUTES[key], seed, waits, 8).flaggedAt).toBe(at);
  });

  it('два занятия с такими пробами — флага ещё нет, даже если третьим в журнале идёт проверка', () => {
    const c0 = freshChild();
    expect(playRoute({ ...ROUTES.v, child: () => c0 }, SEEDS[0], waits, 4).flaggedAt).toBeNull();
  });
});

describe('ошибки на L0', () => {
  it('две ошибки подряд (обучение и перенос) поднимают старт сразу до L3', () => {
    const child = { ...b3Child(), states: { [SAME2]: acquiring(SAME2, 0) } };
    const s = playSession(child, (step, trials) => ({ wrong: (step.trialKind === 'teaching' && trials.length === 0) || (step.trialKind === 'transfer' && !trials.some((t) => t.kind === 'transfer')), pickMs: 1500 }), 77);
    expect(s.trials.slice(0, 3).map((t) => `${t.kind}:${t.response}`)).toEqual(['teaching:incorrect', 'correction:prompted', 'transfer:incorrect']);
    const next = s.teaching.find((t) => t !== s.teaching[0])!;
    expect(next.startPromptLevel).toBe(3);
  });

  it('одна ошибка — задержка переноса тоже окно', () => {
    const child = { ...b3Child(), states: { [SAME2]: acquiring(SAME2, 0) } };
    const s = playSession(child, (step, trials) => ({ wrong: step.trialKind === 'teaching' && trials.length === 0, pickMs: 1500 }), 77);
    expect(s.trials.find((t) => t.kind === 'transfer')).toMatchObject({ startPromptLevel: 0, promptDelayMs: 5000, response: 'independent' });
  });
});

describe('нажатие на нижнюю до образца (`bottom_tap`) в обучении со старта L0', () => {
  /** Нажал нижнюю → метка → образец → верно за 0.5 с; `l3` — верно после полной модели. */
  function bottomTap(windowMs: number, l3: boolean) {
    const child = { ...b3Child(), states: { [SAME2]: acquiring(SAME2, 0) } };
    const now = DAY0;
    let st = startAbaSession({
      sessionId: 'bt', sessionIndex: 1, day: '2026-11-15', config: 'with_adult', band: '5-6', targets: TARGETS, states: child.states,
      reinforcerPool: POOL, reinforcerApart: [], reinforcerHistory: [], tokenTraining: child.tokenTraining, startedAt: now, seed: 5,
      identifySets: [], physicalPromptAllowed: false, autoPlacement: true, observers: [{ id: 'o1', role: 'parent', trained: false }], primaryObserverId: 'o1',
      sampleTouch: child.sampleTouch,
      ...(windowMs !== 5000 ? { params: { responseWindowMs: { match: windowMs } } } : {}),
    });
    const first = nextStep(st, now);
    st = chooseReinforcer(first.state, (first.step as { options: string[] }).options[0], now, 'child');
    const next = nextStep(st, now);
    st = next.state;
    const step = next.step as TrialStep;
    expect(step).toMatchObject({ trialKind: 'teaching', startPromptLevel: 0, promptDelayMs: windowMs });
    let r = startMatchTrial({ step, target: st.targets[step.targetId], config: 'with_adult', seed: st.seed, trialId: 'bt', sessionId: 's', index: 0, shownAt: now });
    r = { ...r, sessionId: st.sessionId };
    r = stepMatchTrial(r, { type: 'tap_option', id: step.field![0], at: now + 300 });
    expect(r.observingCue).toBe('bottom_tap');
    r = stepMatchTrial(r, { type: 'tap_sample', at: now + 800 });
    if (l3) {
      r = stepMatchTrial(r, { type: 'due', at: matchDueAt(r)! });
      expect(r.log[r.log.length - 1].level).toBe(3);
    }
    const at = (l3 ? r.log[r.log.length - 1].startedAt : now + 800) + 500;
    r = stepMatchTrial(r, { type: 'tap_option', id: step.sampleCardId!, at });
    expect(r.done).toBe(true);
    return recordTrial(st, matchTrialInput(r), at + 200);
  }

  it.each([5000, 10_000])('окно %d мс: верный через 0.5 с после образца записывается', (windowMs) => {
    const res = bottomTap(windowMs, false);
    expect(res).toMatchObject({ ok: true, trial: { response: 'prompted', promptLevelUsed: 1, observingCue: 'bottom_tap', tokens: 0 } });
  });

  it.each([5000, 10_000])('окно %d мс: верный после полной модели записывается', (windowMs) => {
    const res = bottomTap(windowMs, true);
    expect(res).toMatchObject({ ok: true, trial: { response: 'prompted', promptLevelUsed: 3, observingCue: 'bottom_tap' } });
  });
});
