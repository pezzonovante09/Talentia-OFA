/**
 * Решение владельца №211 (методист 2026-11-26), два правила:
 * 1) гарантия подкрепления (`participationAward(…, guarantee)`, `payParticipation`): обучающий блок с хотя бы одним
 *    верным ответом любого уровня получает жетон за участие, если в занятии ещё не выдано ни одного жетона, — на любой
 *    ступени, сверх `nonContingentRoom`, не на полной доске (№173); участие в измерении помечено `measuring: true`;
 *    для ступени нейтральны только бесплатные обмены за участие в измерении (`neutralFreeExchanges`);
 * 2) ветка 5 закрывающей (`ensureSuccessfulEnd`): последняя проба измерительная и провалена, ветки 1–4 пусты.
 * Источник — прогоны домена 2026-11-25 (K3 «ждёт метку»: 289 занятий без жетона и доступа; зерно 5091 занятие 8 —
 * конец на провале поддержания). Харнесс — модель экрана `matchTrialRun`, настоящие цели полосы 5–6, «Со взрослым»,
 * день на занятие, зерна 5000 + 13·k (как в прогонах).
 */
import { ABA_TARGETS, readyAbaTargets } from '../../content/aba';
import { DEV_PLACEHOLDER_ART } from '../../services/local/abaStart';
import type { AbaTrial } from '../../types/aba';
import { matchDueAt, matchTrialInput, optionActive, startMatchTrial, stepMatchTrial, type MatchTrialRun } from '../../ui/aba/model/matchTrialRun';
import { sampleTouchInput, startSampleTouch, stepSampleTouch } from '../../ui/aba/model/sampleTouchRun';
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
  stopSession,
  type AbaSessionResult,
  type AbaSessionState,
  type StartInput,
  type TrialStep,
} from '../abaSession';
import { initialSampleTouch } from '../abaSampleTouch';
import { targetForBand } from '../abaTargetRules';
import { participationAward } from '../abaTokens';
import { applyStageSession, initialTokenTraining, type StageSession, type TokenTrainingState } from '../abaTokenTraining';

const T0 = Date.UTC(2026, 10, 26, 6);
const DAY = 86_400_000;
const POOL = ['puzzle', 'bubbles', 'drum', 'paint_drop', 'kaleidoscope', 'pinwheel'];
const TARGETS = readyAbaTargets(ABA_TARGETS, DEV_PLACEHOLDER_ART).map((t) => targetForBand(t, '5-6'));
const SUCCESS = new Set(['independent', 'prompted', 'approximation']);
const MEASURED = new Set(['teaching', 'baseline', 'verification', 'generalization', 'maintenance', 'transfer']);
const COLOR = 'match-color-3';
const SIMILAR = 'match-similar-3';
const SHAPE = 'match-shape';

/** `ind` — сам через 2 с; `wait` — ждёт метку (касание после окна подсказки); `wrong` — другая карточка, без исправления. */
type Act = 'ind' | 'wait' | 'wrong' | 'wrongThenRight';
type Policy = (step: TrialStep, trials: readonly AbaTrial[], session: number) => Act;

function playTrial(r0: MatchTrialRun, act: Act, shownAt: number): { r: MatchTrialRun; at: number } {
  let r = r0;
  let at = shownAt;
  const runDue = (limit: number) => {
    for (let d = matchDueAt(r); d !== null && d <= limit && !r.awaitingL4; d = matchDueAt(r)) {
      r = stepMatchTrial(r, { type: 'due', at: d });
      at = Math.max(at, d);
    }
  };
  const touchAt = shownAt + 1000;
  runDue(touchAt - 1);
  if (!r.done && r.sampleTouchedAt === null) r = stepMatchTrial(r, { type: 'tap_sample', at: (at = touchAt) });
  let pickAt = touchAt + 2000;
  if (act === 'wait') {
    const due = matchDueAt(r)!;
    runDue(due);
    pickAt = due + 500;
  } else runDue(pickAt - 1);
  const right = r.step.sampleCardId!;
  const id = act === 'wrong' || act === 'wrongThenRight' ? r.step.field!.find((x) => x !== right)! : right;
  if (!r.done && optionActive(r, id)) r = stepMatchTrial(r, { type: 'tap_option', id, at: (at = pickAt) });
  for (let g = 0; !r.done && g < 60; g += 1) {
    if (r.awaitingL4) {
      r = stepMatchTrial(r, { type: 'adult', button: 'l4_skipped', at });
      break;
    }
    if (act !== 'wrong' && r.log.length > 1 && optionActive(r, right)) {
      r = stepMatchTrial(r, { type: 'tap_option', id: right, at: (at += 500) });
      continue;
    }
    const due = matchDueAt(r);
    if (due === null) break;
    at = Math.max(at, due);
    r = stepMatchTrial(r, { type: 'due', at });
  }
  if (!r.done) throw new Error('проба не кончилась');
  return { r, at };
}

type Child = {
  states: StartInput['states'];
  tokenTraining: TokenTrainingState;
  board?: StartInput['board'];
  identifySets: StartInput['identifySets'];
  sampleTouch: StartInput['sampleTouch'];
  history: string[];
  past: Parameters<typeof finishAbaSession>[2];
  index: number;
};

const freshChild = (): Child => ({
  states: {},
  tokenTraining: { ...initialTokenTraining(), pairingDone: true, stage: 1 },
  identifySets: [],
  sampleTouch: initialSampleTouch(),
  history: [],
  past: {},
  index: 0,
});

type PlannedClosing = { targetId: string; exemplarId: string; fixedStart?: number; adultAssist?: true };

type Run = {
  child: Child;
  planned: AbaSessionState;
  st: AbaSessionState;
  result: AbaSessionResult;
  end: Extract<ReturnType<typeof nextStep>['step'], { kind: 'end' }>;
  /** Шаги `nextStep`, на которых экран получил `participation: true`. */
  stepParticipation: number;
  /** Записи проб, на которых экран получил `participation: true` (жетон за участие на последней пробе блока). */
  recordParticipation: number;
  /** Жетоны и обмены к первому перерыву — итог первого блока обучения. */
  atBreak: { tokens: number; exchanges: number } | null;
  /** Закрывающие, как их спланировал домен (с `adultAssist`), в порядке показа. */
  closings: PlannedClosing[];
  log: string[];
};

type PlayOptions = {
  /** После записи проваленной не закрывающей пробы, за которой в плане проб больше нет, — правка состояния (вариант сценария). */
  afterLastFail?: (st: AbaSessionState, now: number) => AbaSessionState;
};

/** Одно занятие, как в драйвере прогонов: политика — на каждую пробу (и закрывающую), `past` и история подкрепителей копятся. */
function play(c: Child, policy: Policy, opts: PlayOptions = {}): Run {
  const startedAt = T0 + c.index * DAY;
  const input: StartInput = {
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
    seed: 5000 + c.index * 13,
    ...(c.board ? { board: c.board } : {}),
    identifySets: c.identifySets,
    physicalPromptAllowed: false,
    autoPlacement: true,
    observers: [{ id: 'o1', role: 'parent', trained: false }],
    primaryObserverId: 'o1',
    sampleTouch: c.sampleTouch,
  };
  let st = startAbaSession(input);
  const planned = st;
  let now = startedAt;
  let seq = 0;
  let stepParticipation = 0;
  let recordParticipation = 0;
  let atBreak: Run['atBreak'] = null;
  const closings: PlannedClosing[] = [];
  const log: string[] = [];
  let end: Run['end'] | null = null;
  for (let g = 0; g < 700 && !end; g += 1) {
    const next = nextStep(st, now);
    st = next.state;
    if (next.participation) stepParticipation += 1;
    const step = next.step;
    if (step.kind === 'choose_reinforcer') st = chooseReinforcer(st, step.options[0], now, 'child');
    else if (step.kind === 'break') {
      atBreak ??= { tokens: st.tokensEarned, exchanges: st.exchangesMade };
      st = finishBreak(st, (now += 60_000)).state;
    } else if (step.kind === 'access') {
      log.push('игра');
      st = accessShown(st);
      st = finishAccess(st, (now += step.durationMs));
      // полная игра перед плановым перерывом — она и есть перерыв (№212, `asBreak`): итог к перерыву — здесь
      const last = st.events.at(-1);
      if (last?.kind === 'access' && 'asBreak' in last && last.asBreak) atBreak ??= { tokens: st.tokensEarned, exchanges: st.exchangesMade };
    } else if (step.kind === 'end') end = step;
    else if (step.kind === 'sample_touch') {
      let r = startSampleTouch(step, now);
      r = stepSampleTouch(r, { type: 'tap_sample', at: (now += 1500) });
      st = recordSampleTouch(st, sampleTouchInput(r), now).state;
      now += 3000;
    } else if (step.kind === 'trial') {
      if (step.trialKind === 'closing') {
        const head = st.queue[0];
        if (head?.kind === 'trial') closings.push(head.trial);
      }
      const shownAt = now + step.pauseBeforeMs;
      const act = policy(step, st.trials, c.index + 1);
      const run = startMatchTrial({ step, target: st.targets[step.targetId], config: st.config, seed: st.seed, trialId: `t${c.index}-${(seq += 1)}`, sessionId: st.sessionId, index: st.trials.length, shownAt });
      const p = playTrial(run, act, shownAt);
      now = p.at + 200;
      const res = recordTrial(st, matchTrialInput(p.r), now);
      if (!res.ok) throw new Error(res.errors.join('; '));
      if (res.participation) recordParticipation += 1;
      st = res.state;
      log.push(`${res.trial.kind}:${res.trial.targetId.replace('match-', '')}@L${res.trial.startPromptLevel}${SUCCESS.has(res.trial.response) ? '+' : '-'}`);
      now += 3000;
      if (opts.afterLastFail && res.trial.kind !== 'closing' && !SUCCESS.has(res.trial.response) && !st.queue.some((q) => q.kind === 'trial')) {
        st = opts.afterLastFail(st, now);
      }
    } else throw new Error(`шаг ${step.kind}`);
  }
  if (!end) throw new Error('занятие не дошло до конца');
  const result = finishAbaSession(st, now, c.past, undefined, undefined, { routineExchangeInWindow: false });
  const past = { ...c.past };
  for (const id of new Set(st.trials.map((t) => t.targetId))) past[id] = [...(past[id] ?? []), { index: c.index, trials: st.trials.filter((t) => t.targetId === id) }];
  const child: Child = {
    states: { ...c.states, ...result.states },
    tokenTraining: result.tokenTraining,
    board: { earned: result.board.earned, nonContingent: result.board.nonContingent, ...(result.board.returned ? { returned: result.board.returned } : {}) },
    identifySets: result.identifySets,
    sampleTouch: result.sampleTouch ?? c.sampleTouch,
    history: st.reinforcerId ? [...c.history, st.reinforcerId] : c.history,
    past,
    index: c.index + 1,
  };
  return { child, planned, st, result, end, stepParticipation, recordParticipation, atBreak, closings, log };
}

/** `n` занятий подряд по одной политике. */
function series(policy: Policy, n: number, from = freshChild()): Run[] {
  const out: Run[] = [];
  let c = from;
  for (let k = 0; k < n; k += 1) {
    const r = play(c, policy);
    out.push(r);
    c = r.child;
  }
  return out;
}

const participations = (r: Run) => r.st.events.filter((e) => e.kind === 'participation');
/** Жетон за участие не в измерении — гарантия подкрепления (№211). */
const guaranteed = (r: Run) => participations(r).filter((e) => 'guarantee' in e && e.guarantee);

/** «Гайд» прогонов: ошибка на первой пробе цвета в занятии 2, дальше всё верно, — занятие 4 — обучение цвета. */
const guide: Policy = (step, trials, no) => (step.targetId === COLOR && no === 2 && !trials.some((t) => t.targetId === COLOR) ? 'wrongThenRight' : 'ind');
const beforeTeaching = series(guide, 3).at(-1)!.child;
/** Занятие 4 «гайда»: пробы обучения цвета — по `act`, высоковероятные — `highP`; ступень и перенесённая доска — по желанию. */
const onTeaching = (act: (i: number) => Act, o: { highP?: Act; stage?: 1 | 2 | 3; board?: { earned: number; nonContingent: number } } = {}): Run => {
  let i = -1;
  const c: Child = {
    ...beforeTeaching,
    ...(o.stage ? { tokenTraining: { ...beforeTeaching.tokenTraining, stage: o.stage } } : {}),
    ...(o.board ? { board: o.board } : {}),
  };
  return play(c, (step) => (step.trialKind === 'teaching' && step.targetId === COLOR ? act((i += 1)) : step.trialKind === 'high_p' ? (o.highP ?? 'ind') : 'ind'));
};

// ---------------------------------------------------------------------------
// participationAward — чистая функция
// ---------------------------------------------------------------------------

describe('participationAward: гарантия подкрепления (№211)', () => {
  it('доска 1, guarantee — 1 жетон', () => {
    expect(participationAward({ size: 1, earned: 0, nonContingent: 0 }, false, true).tokens).toBe(1);
  });

  it('доска 2 без места для жетона без ответа (nonContingent 1), guarantee — 1 жетон: сверх nonContingentRoom', () => {
    expect(participationAward({ size: 2, earned: 1, nonContingent: 1 }, false, true).tokens).toBe(1);
  });

  it('доска 1 без guarantee — по-прежнему 0', () => {
    expect(participationAward({ size: 1, earned: 0, nonContingent: 0 }).tokens).toBe(0);
  });

  it.each([
    [1, 1, 1],
    [2, 2, 1],
    [3, 3, 2],
  ])('полная доска %i (жетонов %i, за участие %i) — 0 и с guarantee (№173)', (size, earned, nonContingent) => {
    expect(participationAward({ size: size as 1 | 2 | 3, earned, nonContingent }, false, true).tokens).toBe(0);
  });

  it.each([
    [2, 0, 0, 1],
    [2, 0, 1, 0],
    [3, 1, 1, 1],
    [3, 2, 2, 0],
  ])('доска %i (жетонов %i, за участие %i): без guarantee — как до №211, %i', (size, earned, nonContingent, tokens) => {
    expect(participationAward({ size: size as 2 | 3, earned, nonContingent }).tokens).toBe(tokens);
  });
});

// ---------------------------------------------------------------------------
// Блок обучения — через сессию (занятие 4 «гайда»)
// ---------------------------------------------------------------------------

describe('доска 1: обучение цвета (занятие 4 «гайда»)', () => {
  const waits = onTeaching(() => 'wait');

  it('предусловие: доска 1, один блок обучения цвета, без базовой линии, после блока — перерыв', () => {
    expect(waits.planned.board.size).toBe(1);
    expect(waits.planned.teachingTargetIds).toEqual([COLOR]);
    expect(waits.planned.baselineTargetIds).toEqual([]);
    expect(waits.atBreak).not.toBeNull();
  });

  it('все пробы обучения «дождался метки» — за блок 1 жетон и 1 обмен', () => {
    expect(waits.st.trials.filter((t) => t.kind === 'teaching').every((t) => t.response === 'prompted')).toBe(true);
    expect(waits.atBreak).toEqual({ tokens: 1, exchanges: 1 });
  });

  it('этот жетон — событие participation без measuring на цвете', () => {
    expect(guaranteed(waits)).toEqual([expect.objectContaining({ targetId: COLOR })]);
    expect(guaranteed(waits)[0]).not.toHaveProperty('measuring');
  });

  it('экран получает его тем же путём, что жетон за участие в измерении: флаг participation записи последней пробы блока', () => {
    expect([waits.recordParticipation, waits.stepParticipation]).toEqual([1, 0]);
  });

  it('все пробы обучения самостоятельно — жетон и обмен за каждую, участия нет', () => {
    const r = onTeaching(() => 'ind');
    expect(r.st.trials.filter((t) => t.kind === 'teaching' && t.response === 'independent')).toHaveLength(5);
    expect(r.atBreak).toEqual({ tokens: 5, exchanges: 5 });
    expect(guaranteed(r)).toEqual([]);
  });

  it('1 самостоятельно + 4 «дождался» — 1 жетон и 1 обмен, участия нет: жетон в занятии уже был', () => {
    const r = onTeaching((i) => (i === 0 ? 'ind' : 'wait'));
    expect(r.atBreak).toEqual({ tokens: 1, exchanges: 1 });
    expect(guaranteed(r)).toEqual([]);
  });

  it('одни ошибки в обучении — жетона за участие нет', () => {
    const r = onTeaching(() => 'wrong');
    expect(r.st.trials.filter((t) => t.kind === 'teaching').some((t) => SUCCESS.has(t.response))).toBe(false);
    expect(guaranteed(r)).toEqual([]);
  });
});

describe('доски 2 и 3: гарантия подкрепления на любой ступени', () => {
  it('доска 2, в занятии 0 жетонов (высоковероятные провалены), блок «дождался» — +1 за участие, без обмена', () => {
    const r = onTeaching(() => 'wait', { stage: 2, board: { earned: 0, nonContingent: 0 }, highP: 'wrong' });
    expect(r.planned.board.size).toBe(2);
    // на пустой доске 2 жетон даёт и прежнее место «не за результат» (`size − 1`) — гарантия не нужна, метки нет
    expect(participations(r).filter((e) => !('measuring' in e && e.measuring))).toEqual([expect.objectContaining({ targetId: COLOR })]);
    expect(guaranteed(r)).toEqual([]);
    expect(r.atBreak).toEqual({ tokens: 1, exchanges: 0 });
  });

  it('доска 2, перед блоком +1 за высоковероятную — участия в обучении нет', () => {
    const r = onTeaching(() => 'wait', { stage: 2, board: { earned: 0, nonContingent: 0 }, highP: 'ind' });
    expect(r.planned.board.size).toBe(2);
    expect(r.atBreak?.tokens).toBe(1);
    expect(guaranteed(r)).toEqual([]);
  });

  it('доска 3, перенос 2/2, блок «дождался» — +1 за участие, доска полна, обмен до перерыва', () => {
    const r = onTeaching(() => 'wait', { stage: 3, board: { earned: 2, nonContingent: 2 }, highP: 'wrong' });
    expect(r.planned.board).toMatchObject({ size: 3, earned: 2, nonContingent: 2 });
    expect(guaranteed(r)).toEqual([expect.objectContaining({ targetId: COLOR })]);
    expect(r.atBreak).toEqual({ tokens: 1, exchanges: 1 });
  });
});

// ---------------------------------------------------------------------------
// Ступень доски: нейтральны только обмены за участие в измерении
// ---------------------------------------------------------------------------

describe('applyStageSession: neutralFreeExchanges (№211)', () => {
  const at1 = { ...initialTokenTraining(), pairingDone: true, stage: 1 } as TokenTrainingState;
  const s = (i: number, extra: Partial<StageSession> = {}): StageSession => ({ sessionIndex: i, endReason: 'completed', config: 'with_adult', exchanges: 1, freeExchanges: 1, neutralFreeExchanges: 0, ...extra });

  it('бесплатный, но не нейтральный обмен — занятие входит в окно ступени', () => {
    expect(applyStageSession(at1, '5-6', s(0)).atStage.map((x) => x.sessionIndex)).toEqual([0]);
  });

  it('два таких занятия подряд — ступень не растёт и встаёт token_training_stalled', () => {
    const t = [s(0), s(1)].reduce((acc, x) => applyStageSession(acc, '5-6', x), at1);
    expect(t.stage).toBe(1);
    expect(t.flags).toContain('token_training_stalled');
  });

  it('все бесплатные обмены нейтральны (участие в измерении) — занятие нейтрально, как до №211', () => {
    expect(applyStageSession(at1, '5-6', s(0, { neutralFreeExchanges: 1 }))).toEqual(at1);
  });
});

// ---------------------------------------------------------------------------
// K3 «ждёт метку», 5 целей, первый ребёнок прогонов (зёрна 5000 + 13·k)
// ---------------------------------------------------------------------------

describe('K3 «ждёт метку», 5 целей: ожидания методиста по занятиям 3–8', () => {
  const k3 = (): Policy => {
    const seen = new Set<string>();
    return (step) => {
      const wrong = step.trialKind === 'baseline' && (step.targetId === COLOR || step.targetId === SIMILAR) && !seen.has(step.targetId);
      if (wrong) {
        seen.add(step.targetId);
        return 'wrongThenRight';
      }
      return step.promptDelayMs != null && step.startPromptLevel === 0 ? 'wait' : 'ind';
    };
  };
  const runs = series(k3(), 14);
  const z = (n: number) => runs[n - 1];
  const tokEx = (r: Run) => [r.result.session.tokensEarned, r.result.session.exchangesMade];

  // №212 (методист 2026-11-27, ожидания подтверждены): «похожее» при цвете в обучении закрыто, схема VR освоенных
  // переходит между занятиями — маршрут K3 с з3 — только обучение цвету, ступень 1 всё время
  it('з3 и з4 — жетонов 2 и 2, обменов 2 и 2; ступень 1', () => {
    expect([tokEx(z(3)), tokEx(z(4))]).toEqual([[2, 2], [2, 2]]);
    expect([z(3).child.tokenTraining.stage, z(4).child.tokenTraining.stage]).toEqual([1, 1]);
  });

  it('з5 — 1 жетон и 1 обмен; жетон — гарантия на цвете', () => {
    expect(tokEx(z(5))).toEqual([1, 1]);
    expect(guaranteed(z(5))).toEqual([expect.objectContaining({ targetId: COLOR })]);
  });

  it('з6–з8 — по 1 жетону и 1 обмену, гарантия в конце блока цвета; «похожего» в плане нет', () => {
    for (const n of [6, 7, 8]) {
      expect(tokEx(z(n))).toEqual([1, 1]);
      expect(guaranteed(z(n))).toEqual([expect.objectContaining({ targetId: COLOR })]);
      expect(z(n).planned.teachingTargetIds).toEqual([COLOR]);
    }
  });

  it('з7 — доска входа 0/0, ступень 1', () => {
    expect(z(7).planned.board).toMatchObject({ size: 1, earned: 0, nonContingent: 0 });
    expect(z(7).child.tokenTraining.stage).toBe(1);
  });

  it('з7 — занятие входит в окно ступени (не нейтрально)', () => {
    expect(z(7).child.tokenTraining.atStage.map((x) => x.sessionIndex)).toContain(6);
  });

  it('ступень 1 во всех 14 занятиях', () => {
    expect(runs.map((r) => r.child.tokenTraining.stage)).toEqual(runs.map(() => 1));
  });

  // правило методиста — по занятиям окна ступени (`atStage`): з1 (шаг «коснись» и измерение, все обмены бесплатные) и з2
  // (первые пробы) в окно не входят — для ступени нейтральны (№211), хотя обменов за ответы в них тоже нет
  it('token_training_stalled встаёт на первом n, где у n−1 и n в окне ступени обменов за ответы (обмены − бесплатные) нет', () => {
    const paidZero = (x: { exchanges: number; freeExchanges?: number }) => x.exchanges - (x.freeExchanges ?? 0) <= 0;
    const first = runs.findIndex((r) => {
      const w = r.child.tokenTraining.atStage;
      return w.length >= 2 && paidZero(w[w.length - 2]) && paidZero(w[w.length - 1]);
    });
    const flagged = runs.findIndex((r) => r.child.tokenTraining.flags.includes('token_training_stalled'));
    expect(first).toBeGreaterThan(1);
    expect(flagged).toBe(first);
    expect(runs.slice(0, 2).every((r) => r.child.tokenTraining.atStage.every((x) => x.sessionIndex >= 2))).toBe(true);
  });

  it('ни одного занятия с 0 жетонов за 14 занятий', () => {
    expect(runs.filter((r) => r.result.session.tokensEarned === 0).map((r) => r.planned.sessionIndex + 1)).toEqual([]);
  });

  it('правило не маскирует зависимость: цвет не освоен, prompt_dependent и no_progress остаются', () => {
    const st = runs.at(-1)!.child.states;
    expect(st[COLOR]?.phase).toBe('acquisition');
    expect(st[COLOR]?.flags).toEqual(expect.arrayContaining(['prompt_dependent', 'no_progress']));
  });

  it('«похожее» при цвете в обучении закрыто (№212): за 14 занятий его проб нет, цель не начата', () => {
    expect(runs.flatMap((r) => r.st.trials).filter((t) => t.targetId === SIMILAR)).toEqual([]);
    expect(runs.at(-1)!.child.states[SIMILAR]?.phase ?? 'baseline').toBe('baseline');
  });
});

// ---------------------------------------------------------------------------
// Ветка 5 закрывающей: «каждая 5-я ошибка», занятие 8 (зерно 5091)
// ---------------------------------------------------------------------------

describe('ветка 5: «каждая 5-я ошибка», занятие 8 (зерно 5091)', () => {
  const every5 = (closing: (n: number) => Act = () => 'ind'): Policy => {
    let k = 0;
    let c = 0;
    return (step) => {
      if (step.trialKind === 'closing') return closing(c++);
      if (!MEASURED.has(step.trialKind) || step.startPromptLevel !== 0) return 'ind';
      k += 1;
      return k % 5 === 0 ? 'wrongThenRight' : 'ind';
    };
  };
  // один ребёнок до занятия 7; политика — с тем же счётчиком, что и в первых 7 занятиях
  const make = () => {
    const policy = every5();
    const runs = series(policy, 7);
    return { runs, policy };
  };
  const { runs } = make();
  const before8 = runs[6].child;
  /** Занятие 8 с политикой, чей счётчик ошибок продолжен с 7 занятий, и с вариантом закрывающей. */
  const s8With = (closing: (n: number) => Act, opts: PlayOptions = {}) => {
    let k = 0;
    let c = 0;
    const counted: Policy = (step) => {
      if (step.trialKind === 'closing') return closing(c++);
      if (!MEASURED.has(step.trialKind) || step.startPromptLevel !== 0) return 'ind';
      k += 1;
      return k % 5 === 0 ? 'wrongThenRight' : 'ind';
    };
    // прогнать счётчик через первые 7 занятий, как в серии
    series(counted, 7);
    return play(before8, counted, opts);
  };
  const s8 = s8With(() => 'ind');
  const closing = s8.st.trials.filter((t) => t.kind === 'closing');
  const beforeClosing = s8.st.trials.filter((t) => t.kind !== 'closing').at(-1)!;
  const failedExemplar = beforeClosing.exemplarId;

  it('предусловие: зерно 5091; перед закрывающей — проваленная измерительная проба; другой освоенной цели нет', () => {
    expect(5000 + s8.planned.sessionIndex * 13).toBe(5091);
    expect(['baseline', 'maintenance', 'verification', 'generalization']).toContain(beforeClosing.kind);
    expect(SUCCESS.has(beforeClosing.response)).toBe(false);
    const mastered = Object.entries(before8.states).filter(([, x]) => x && ['mastered', 'maintenance'].includes(x.phase)).map(([id]) => id);
    expect(mastered).toEqual([beforeClosing.targetId]);
  });

  it('закрывающая одна — на проваленной цели, на другом обучающем экземпляре, со старта L3, успешна', () => {
    expect(closing).toHaveLength(1);
    expect(closing[0].targetId).toBe(beforeClosing.targetId);
    expect(closing[0].exemplarId).not.toBe(failedExemplar);
    expect(s8.st.targets[closing[0].targetId].exemplars.find((e) => e.id === closing[0].exemplarId)?.role).toBe('teaching');
    expect(closing[0].startPromptLevel).toBe(3);
    expect(s8.end).toMatchObject({ reason: 'completed', endedOnSuccess: true });
  });

  it('закрывающая жетона не даёт: жетонов 1 из 3, обменов 0, цикл сопряжения есть', () => {
    expect(s8.planned.board.size).toBe(3);
    expect([s8.result.session.tokensEarned, s8.result.session.exchangesMade]).toEqual([1, 0]);
    expect(s8.end).toMatchObject({ pairingCycle: true });
  });

  it('есть другая освоенная цель — закрывающая на ней, со старта L0, на экземпляре, не показанном сегодня', () => {
    const r = s8With(() => 'ind', {
      afterLastFail: (st) => ({ ...st, states: { ...st.states, [SHAPE]: { ...st.states[SHAPE]!, phase: 'mastered' } } }),
    });
    expect(r.closings).toHaveLength(1);
    expect(r.closings[0]).toMatchObject({ targetId: SHAPE, fixedStart: 0 });
    expect(r.st.trials.filter((t) => t.kind !== 'closing').some((t) => t.targetId === SHAPE && t.exemplarId === r.closings[0].exemplarId)).toBe(false);
  });

  it('первая закрывающая провалена — вторая на том же экземпляре, L3, со взрослым (adultAssist); третьей нет', () => {
    const r = s8With(() => 'wrong');
    expect(r.closings).toHaveLength(2);
    expect(r.closings[0]).toMatchObject({ targetId: beforeClosing.targetId, fixedStart: 3 });
    expect(r.closings[0].adultAssist).toBeUndefined();
    expect(r.closings[1]).toMatchObject({ targetId: r.closings[0].targetId, exemplarId: r.closings[0].exemplarId, fixedStart: 3, adultAssist: true });
    expect(r.end).toMatchObject({ endedOnSuccess: false });
  });

  it('«Сам»: вторая закрывающая без adultAssist', () => {
    const r = s8With(() => 'wrong', { afterLastFail: (st) => ({ ...st, config: 'alone' }) });
    expect(r.closings).toHaveLength(2);
    expect(r.closings[1].adultAssist).toBeUndefined();
  });

  it('остановка взрослым после провала — закрывающей нет', () => {
    const r = s8With(() => 'ind', { afterLastFail: (st, now) => stopSession(st, 'adult_stopped', now) });
    expect(r.closings).toEqual([]);
    expect(r.end).toMatchObject({ reason: 'adult_stopped' });
  });
});
