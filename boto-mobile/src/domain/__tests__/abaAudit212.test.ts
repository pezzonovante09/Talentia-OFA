/**
 * Решение №212 (методист 2026-11-27): тест-случаи методиста по правилам 1.1 (участие после провала блока — в долг),
 * 1.2 (схема VR освоенных переходит между
 * занятиями), 1.3 («похожее» — после формы, цвета и их смешанного блока), 1.4 (разогрев без непроверенных), 1.5 (игра
 * вместо планового перерыва) и досрочное поддержание, когда всё освоено и по графику проверять некого. Цели — настоящий
 * реестр, полоса 5–6, «Со взрослым»; для 1.5 — синтетический план драйвера.
 */
import { ABA_OBJECT_ART } from '../../assets/registry';
import { ABA_TARGETS, readyAbaTargets } from '../../content/aba';
import type { AbaSessionEvent, AbaTargetState, AbaTrial } from '../../types/aba';
import { matchDueAt, matchTrialInput, optionActive, startMatchTrial, stepMatchTrial, type MatchTrialRun } from '../../ui/aba/model/matchTrialRun';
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
  type StartInput,
  type TrialStep,
} from '../abaSession';
import { targetForBand } from '../abaTargetRules';
import { initialTokenTraining } from '../abaTokenTraining';
import { acq, answerNext, BASE_MS, beginSession, masteredState, POOL } from './abaSessionDriver';

const T0 = Date.UTC(2026, 10, 27, 6);
const TODAY = '2026-11-27';
const NOW_INDEX = 8;
const TARGETS = readyAbaTargets(ABA_TARGETS, ABA_OBJECT_ART).map((t) => targetForBand(t, '5-6'));
const TGT = (id: string) => TARGETS.find((t) => t.id === id)!;
const [SAME2, SAME3, SHAPE, COLOR, SIMILAR] = ['match-same-2', 'match-same-3', 'match-shape', 'match-color-3', 'match-similar-3'];
type States = Record<string, AbaTargetState>;
const MIXED_DONE = { days: ['2026-11-24', '2026-11-25'], done: true as const };
/** Освоена, поддержание в этом занятии по графику не нужно. */
const done = (id: string, lastMaintenance = NOW_INDEX): AbaTargetState => ({ ...masteredState(TGT(id), lastMaintenance), masteredBy: 'criterion' });
const doneMixed = (id: string): AbaTargetState => ({ ...done(id), mixedCheck: MIXED_DONE });
const learning = (id: string) => acq(TGT(id), 0);
const ladder = (over: States): States => ({ [SAME2]: done(SAME2), [SAME3]: done(SAME3), ...over });

const inputOf = (states: States, seed: number, over: Partial<StartInput> = {}): StartInput => ({
  sessionId: `s-${seed}`,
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
const plan = (states: States, seed = 5, over: Partial<StartInput> = {}) => startAbaSession(inputOf(states, seed, over));
const trialsOf = (st: AbaSessionState) => st.queue.flatMap((q) => (q.kind === 'trial' ? [q.trial] : []));

describe('1.3 «похожее» — после формы, цвета и их смешанного блока', () => {
  it('свежая лестница — проверка сверху вниз с формы, «похожего» нет', () => {
    const p = plan({});
    expect(p.placementTargetIds).toEqual([SHAPE]);
    expect(trialsOf(p).some((t) => t.targetId === SIMILAR)).toBe(false);
  });

  it('форма освоена, цвет в обучении — «похожего» нет', () => {
    const p = plan(ladder({ [SHAPE]: doneMixed(SHAPE), [COLOR]: learning(COLOR) }));
    expect(p.teachingTargetIds).toEqual([COLOR]);
    expect(trialsOf(p).some((t) => t.targetId === SIMILAR)).toBe(false);
  });

  it('обе освоены без пройденного смешанного блока — «похожего» нет', () => {
    const p = plan(ladder({ [SHAPE]: done(SHAPE), [COLOR]: done(COLOR) }));
    expect(trialsOf(p).some((t) => t.targetId === SIMILAR)).toBe(false);
  });

  it('у обеих mixedCheck.done — «похожее» в первых пробах', () => {
    const p = plan(ladder({ [SHAPE]: doneMixed(SHAPE), [COLOR]: doneMixed(COLOR) }));
    expect(p.baselineTargetIds).toEqual([SIMILAR]);
    expect(trialsOf(p).filter((t) => t.targetId === SIMILAR && t.kind === 'baseline').length).toBeGreaterThan(0);
  });
});

describe('1.4 разогрев без непроверенных', () => {
  // форма освоена по базовой линии и последней пробы поддержания не проходила; другие освоенные — выведены по критерию
  const baselineShape = (): States =>
    ladder({ [SHAPE]: { ...done(SHAPE), masteredBy: 'baseline', phase: 'mastered', mixedCheck: MIXED_DONE }, [COLOR]: doneMixed(COLOR), [SIMILAR]: learning(SIMILAR) });

  it('форма по базовой линии без пройденного поддержания, есть выведенные — за 50 зёрен разогрев ни разу не на форме', () => {
    for (let seed = 1; seed <= 50; seed += 1) {
      const p = plan(baselineShape(), seed);
      expect(p.highPTargetIds).not.toContain(SHAPE);
      expect(trialsOf(p).filter((t) => t.kind === 'high_p' && t.targetId === SHAPE)).toEqual([]);
    }
  });

  it('после пройденного поддержания форма — снова в пуле лёгких', () => {
    const passed = { ...baselineShape(), [SHAPE]: { ...done(SHAPE), masteredBy: 'baseline' as const, phase: 'maintenance' as const, maintenanceGapIndex: 1 as const, mixedCheck: MIXED_DONE } };
    expect(plan(passed).highPTargetIds).toContain(SHAPE);
  });
});

describe('1.2 схема VR освоенных переходит между занятиями', () => {
  const states = () => ladder({ [SHAPE]: doneMixed(SHAPE), [COLOR]: doneMixed(COLOR), [SIMILAR]: learning(SIMILAR) });
  const withVr = (vr: unknown) => inputOf(states(), 11, { tokenTraining: { ...initialTokenTraining(), pairingDone: true, stage: 3, vr } as never });

  it('схема {1,3} в конце занятия — следующее начинается с {1,3}', () => {
    expect(startAbaSession(withVr({ sinceLast: 1, nextAt: 3 })).schedule).toEqual({ sinceLast: 1, nextAt: 3 });
  });

  it('старая запись без vr — новая схема при том же зерне, и очередь та же, что у записи со схемой (генератор не сдвинут)', () => {
    const old = startAbaSession(withVr(undefined));
    const stored = startAbaSession(withVr({ sinceLast: 1, nextAt: 3 }));
    expect(old.schedule.sinceLast).toBe(0);
    expect(old.schedule.nextAt).toBeGreaterThanOrEqual(2);
    expect(old.schedule.nextAt).toBeLessThanOrEqual(4);
    expect(stored.queue).toEqual(old.queue);
    expect(stored.seed).toBe(old.seed);
  });

  it.each([
    ['nextAt вне 2–4', { sinceLast: 0, nextAt: 9 }],
    ['sinceLast ≥ nextAt', { sinceLast: 3, nextAt: 3 }],
    ['отрицательный sinceLast', { sinceLast: -1, nextAt: 3 }],
    ['не число', { sinceLast: 'a', nextAt: 3 }],
  ])('битое поле (%s) — новая схема, как без записи', (_name, vr) => {
    expect(startAbaSession(withVr(vr)).schedule).toEqual(startAbaSession(withVr(undefined)).schedule);
  });
});

describe('всё освоено, по графику поддержание не нужно никому — одна проба поддержания досрочно (методист 2026-11-27)', () => {
  // все пять освоены и прошли смешанный блок; последнее поддержание — в этом же занятии (по графику не нужно), у цвета — раньше всех
  const allDone = (): States => ({
    [SAME2]: done(SAME2),
    [SAME3]: done(SAME3),
    [SHAPE]: { ...doneMixed(SHAPE) },
    [COLOR]: { ...doneMixed(COLOR), lastMaintenanceSessionIndex: NOW_INDEX - 1 },
    [SIMILAR]: { ...done(SIMILAR), phase: 'maintenance', maintenanceGapIndex: 1 },
  });

  it('в плане ровно одна проба maintenance — на цели с самым давним поддержанием — и разогрев', () => {
    const p = plan(allDone());
    const ts = trialsOf(p);
    expect(ts.filter((t) => t.kind === 'maintenance').map((t) => t.targetId)).toEqual([COLOR]);
    expect(ts.some((t) => t.kind === 'high_p')).toBe(true);
  });

  it('за 30 зёрен ни одного плана из одних высоковероятных проб', () => {
    for (let seed = 1; seed <= 30; seed += 1) {
      const ts = trialsOf(plan(allDone(), seed));
      expect(ts.every((t) => t.kind === 'high_p')).toBe(false);
    }
  });
});

describe('1.5 полная игра перед плановым перерывом — она и есть перерыв', () => {
  const T = BASE_MS + 2000;
  /** Полная доска перед плановым перерывом: обмен до него (решение 16), доступ показан в T + 30 с. */
  function inAccess(): AbaSessionState {
    const worked = answerNext(beginSession(), BASE_MS + 1000).state;
    const full = { ...worked, board: { ...worked.board, earned: worked.board.size } };
    const next = nextStep({ ...full, queue: [{ kind: 'break', maxMs: 30_000 }, ...full.queue] }, T + 30_000);
    expect(next.step.kind).toBe('access');
    return next.state;
  }
  const durationOf = (st: AbaSessionState) => (st.queue[0] as { durationMs: number }).durationMs;

  it('игра отыграна полностью — дальше проба; access{asBreak}, события break нет', () => {
    const st = inAccess();
    const end = T + 30_000 + durationOf(st);
    const after = finishAccess(st, end);
    expect(nextStep(after, end).step.kind).toBe('trial');
    expect(after.events.at(-1)).toMatchObject({ kind: 'access', asBreak: true });
    expect(after.events.some((e) => e.kind === 'break')).toBe(false);
  });

  it('игра 8 с (остановлена или свёрнута) — перерыв показан, asBreak нет', () => {
    const st = inAccess();
    const after = finishAccess(st, T + 38_000);
    expect(nextStep(after, T + 38_000).step.kind).toBe('break');
    expect(after.events.at(-1)).not.toHaveProperty('asBreak');
  });

  it('перерыв по карточке между пробами (between) — показан и после полной игры', () => {
    // перерыв по карточке обмена перед собой не даёт (решение 16) — доступ перед ним ставим из обмена по расписанию
    const sched = inAccess();
    const st: AbaSessionState = { ...sched, queue: [sched.queue[0], { kind: 'break', between: true, initiatedBy: 'child_card', maxMs: 90_000 } as never, ...sched.queue.slice(2)] };
    const end = T + 30_000 + durationOf(st);
    const after = finishAccess(st, end);
    expect(after.events.at(-1)).not.toHaveProperty('asBreak');
    expect(after.queue[0]?.kind).toBe('break');
  });
});

// ---------------------------------------------------------------------------
// 1.1 участие после провала блока — в долг
// ---------------------------------------------------------------------------

/** `ok` — верно сам; `wait` — ждёт подсказку, после неё верно; `fail` — неверная карточка, где можно, дальше ничего не нажимает (на L4 — «пропустить»). */
type Act = 'ok' | 'fail' | 'wait';
const SUCCESS = new Set(['independent', 'prompted', 'approximation']);

function playMatch(r0: MatchTrialRun, act: Act, at0: number): { r: MatchTrialRun; at: number } {
  let at = at0 + 1000;
  let r = stepMatchTrial(r0, { type: 'tap_sample', at });
  const right = r.step.sampleCardId!;
  const first = act === 'ok' ? right : r.step.field!.find((x) => x !== right)!;
  if (act !== 'wait' && optionActive(r, first)) r = stepMatchTrial(r, { type: 'tap_option', id: first, at: (at += 1500) });
  for (let g = 0; !r.done && g < 60; g += 1) {
    if (r.awaitingL4) {
      r = stepMatchTrial(r, { type: 'adult', button: 'l4_skipped', at });
      break;
    }
    if ((act === 'ok' || (act === 'wait' && r.log.length > 1)) && optionActive(r, right)) {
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

const owedList = (st: Pick<AbaSessionState, 'participationOwed'>): string[] => {
  const o = st.participationOwed;
  return o == null ? [] : Array.isArray(o) ? o : [o];
};
const short = (id: string) => id.replace('match-', '');
const mark = (t: AbaTrial) => `${t.kind}:${short(t.targetId)}:L${t.startPromptLevel}:${SUCCESS.has(t.response) ? 'ok' : t.response}`;
type Policy = (step: TrialStep, trials: readonly AbaTrial[]) => Act;
type Played = { st: AbaSessionState; log: string[]; owedAtBlockEnd: string[][]; res: ReturnType<typeof finishAbaSession> };

/**
 * Пройти занятие. Лог — пробы и события участия и обмена в порядке появления (`P:` — участие, `P!:` — с гарантией,
 * `X` — обмен, в том числе в конце занятия); `owedAtBlockEnd` — долг сразу после каждой записи, снявшей конец блока.
 */
function playSession(st0: AbaSessionState, act: Policy): Played {
  let st = st0;
  let now = T0 + 1000;
  const log: string[] = [];
  const owedAtBlockEnd: string[][] = [];
  const note = (from: number, events: readonly AbaSessionEvent[]) => {
    for (const e of events.slice(from)) {
      if (e.kind === 'participation') log.push(`${e.guarantee ? 'P!' : 'P'}:${short(e.targetId)}`);
      if (e.kind === 'exchange') log.push('X');
    }
  };
  const blockEnds = (s: AbaSessionState) => s.queue.filter((q) => q.kind === 'block_end').length;
  for (let g = 0; g < 300; g += 1) {
    const n0 = st.events.length;
    const next = nextStep(st, now);
    st = next.state;
    note(n0, st.events);
    const step = next.step;
    if (step.kind === 'end') break;
    const n1 = st.events.length;
    if (step.kind === 'choose_reinforcer') st = chooseReinforcer(st, step.options[0], now, 'child');
    else if (step.kind === 'break') st = finishBreak(st, (now += 60_000)).state;
    else if (step.kind === 'access') st = finishAccess(accessShown(st), (now += step.durationMs));
    else if (step.kind === 'trial') {
      const shownAt = now + step.pauseBeforeMs;
      const run = startMatchTrial({ step, target: st.targets[step.targetId], config: 'with_adult', seed: st.seed, trialId: `t${st.trials.length}`, sessionId: st.sessionId, index: st.trials.length, shownAt });
      const played = playMatch(run, act(step, st.trials), shownAt);
      now = played.at + 200;
      const res = recordTrial(st, matchTrialInput(played.r), now);
      if (!res.ok) throw new Error(res.errors.join('; '));
      log.push(mark(res.trial));
      const ended = blockEnds(res.state) < blockEnds(st);
      st = res.state;
      if (ended) owedAtBlockEnd.push(owedList(st));
      now += 3000;
    } else throw new Error(`шаг ${step.kind}`);
    note(n1, st.events);
  }
  const res = finishAbaSession(st, now, {}, undefined, undefined, { routineExchangeInWindow: false });
  note(st.events.length, res.session.events);
  return { st, log, owedAtBlockEnd, res };
}

/** Обучающая проба цели номер `n` (с единицы) в занятии. */
const teachingNo = (id: string, trials: readonly AbaTrial[]) => trials.filter((t) => t.targetId === id && t.kind === 'teaching').length + 1;
/** Пятая обучающая цели — неверна (1–4 — `first`); перенос после коррекции — `transfer`; закрывающая блока — `closing`; прочее верно. */
const failLastTeaching =
  (id: string, transfer: Act, closing: Act, first: Act = 'ok'): Policy =>
  (step, trials) => {
    if (step.targetId === id && step.trialKind === 'teaching') return teachingNo(id, trials) === 5 ? 'fail' : first;
    if (step.targetId === id && step.trialKind === 'transfer') return transfer;
    if (step.trialKind === 'closing' && step.closes === 'block') return closing;
    return 'ok';
  };
const rewards = (log: readonly string[]) => log.filter((l) => l.startsWith('P') || l === 'X');

describe('1.1 участие после провала блока — в долг (методист 2026-11-27)', () => {
  const board = (stage: 1 | 3) => ({ tokenTraining: { ...initialTokenTraining(), pairingDone: true, stage } });
  /** Доска 1, высоковероятных нет: единственная цель — «одинаковые из 2» в обучении. */
  const noHighP = () => plan({ [SAME2]: learning(SAME2) }, 5, board(1));
  /**
   * Доска 3, «из 2» освоена (высоковероятная — для закрывающей и отвлекающей), «из 3» в обучении; плановые разогрев и
   * вперемешку сняты: их жетоны не за результат заняли бы место участия на доске (`nonContingentRoom`, №173).
   * Участие на доске 1 — только гарантией (там места «не за результат» нет) — случай 5. Обучающие до ошибки в случаях
   * 2, 3, 6 ждут подсказку (без жетона): иначе доска к моменту оплаты полна и участие, по правилу, ждёт.
   */
  const withHighP = (blocks = 1, stage: 1 | 3 = 3): AbaSessionState => {
    const st = plan({ [SAME2]: done(SAME2), [SAME3]: learning(SAME3) }, 5, board(stage));
    const work = st.queue.filter((q) => !(q.kind === 'trial' && q.trial.kind === 'high_p'));
    const block = work.filter((q) => (q.kind === 'trial' && q.trial.kind === 'teaching') || q.kind === 'block_end');
    return { ...st, queue: [...work, ...Array.from({ length: blocks - 1 }, () => block).flat()] };
  };
  /** Первый блок: пятая обучающая и перенос провалены (обучающие 1–4 — `first`); дальше всё верно. */
  const failFirstBlock = (first: Act = 'ok'): Policy => {
    let transferSeen = false;
    return (step, trials) => {
      if (step.trialKind === 'transfer' && !transferSeen) {
        transferSeen = true;
        return 'fail';
      }
      if (transferSeen || step.trialKind !== 'teaching') return 'ok';
      return teachingNo(SAME3, trials) === 5 ? 'fail' : first;
    };
  };

  it('предусловие: без высоковероятных — пять обучающих «из 2»; с ними — высоковероятная «из 2» и пять обучающих «из 3»', () => {
    expect(trialsOf(noHighP()).map((t) => `${t.kind}:${t.targetId}`)).toEqual(Array(5).fill(`teaching:${SAME2}`));
    const st = withHighP();
    expect(st.highPTargetIds).toEqual([SAME2]);
    expect(trialsOf(st).map((t) => `${t.kind}:${t.targetId}`)).toEqual(Array(5).fill(`teaching:${SAME3}`));
  });

  it('случай 1: без высоковероятных — перенос и закрывающая блока (полная модель со взрослым) провалены: ни участия, ни обмена; в долге цель; закрывающей на том же экземпляре в конце нет, долг пуст', () => {
    const r = playSession(noHighP(), failLastTeaching(SAME2, 'fail', 'fail'));
    const failAt = r.log.indexOf('teaching:same-2:L0:incorrect');
    expect(r.log.slice(failAt, failAt + 4)).toEqual(['teaching:same-2:L0:incorrect', 'correction:same-2:L3:ok', 'transfer:same-2:L0:incorrect', 'closing:same-2:L3:no_response']);
    expect(rewards(r.log.slice(failAt))).toEqual([]);
    expect(r.owedAtBlockEnd.at(-1)).toEqual([SAME2]);
    const [blockClosing, ...sessionClosing] = r.st.trials.filter((t) => t.kind === 'closing');
    expect(sessionClosing.filter((t) => t.targetId === blockClosing.targetId && t.exemplarId === blockClosing.exemplarId)).toEqual([]);
    expect(owedList(r.st)).toEqual([]);
  });

  it('случай 2: высоковероятная закрывающая блока успешна — участия нет; первая успешная обучающая следующего блока — участие сразу за ней', () => {
    const r = playSession(withHighP(2), failFirstBlock('wait'));
    const closingAt = r.log.findIndex((l) => l.startsWith('closing:'));
    expect(r.log.slice(closingAt - 1, closingAt + 1)).toEqual(['transfer:same-3:L0:incorrect', 'closing:same-2:L0:ok']);
    expect(r.owedAtBlockEnd[0]).toEqual([SAME3]);
    expect(r.log[closingAt + 1]).toMatch(/^teaching:same-3:L\d:ok$/);
    expect(r.log[closingAt + 2]).toBe('P:same-3');
    expect(rewards(r.log.slice(0, closingAt + 2))).toEqual([]);
  });

  it('случай 3: обучающий блок последний — перенос провален, высоковероятная закрывающая успешна; участие в конце занятия, после неё', () => {
    const r = playSession(withHighP(), failLastTeaching(SAME3, 'fail', 'ok', 'wait'));
    const closingAt = r.log.findIndex((l) => l.startsWith('closing:'));
    expect(r.log.slice(closingAt - 1, closingAt + 2)).toEqual(['transfer:same-3:L0:incorrect', 'closing:same-2:L0:ok', 'P:same-3']);
    expect(r.owedAtBlockEnd[0]).toEqual([SAME3]);
  });

  it('случай 4: без высоковероятных закрывающая блока — полная модель, успешна; участия в конце занятия нет (успех по построению), долг снят', () => {
    // обучающие 1–4 ждут подсказку: жетонов до закрывающей нет — без правила долг заплатила бы гарантия (№211)
    const r = playSession(noHighP(), failLastTeaching(SAME2, 'fail', 'ok', 'wait'));
    const transferAt = r.log.findIndex((l) => l.startsWith('transfer:same-2:') && l.endsWith(':incorrect'));
    expect(r.st.trials.some((t) => t.kind === 'teaching' && t.response === 'prompted')).toBe(true);
    expect(r.st.tokensEarned).toBe(0);
    expect(r.log.slice(transferAt)).toEqual([r.log[transferAt], 'closing:same-2:L3:ok']);
    expect(owedList(r.st)).toEqual([]);
  });

  it('случай 5 (первая половина): жетонов в занятии 0, в блоке подсказанный верный, блок кончился проваленным переносом — гарантии в конце блока нет, цель в долге', () => {
    // доска 1: обучающие 1–4 ждут подсказку — верный подсказанный без жетона
    const r = playSession(withHighP(2, 1), failFirstBlock('wait'));
    const transferAt = r.log.indexOf('transfer:same-3:L0:incorrect');
    const firstBlock = r.st.trials.slice(0, r.st.trials.findIndex((t) => t.kind === 'transfer') + 2);
    expect(firstBlock.some((t) => t.kind === 'teaching' && t.response === 'prompted')).toBe(true);
    expect({ tokens: firstBlock.reduce((a, t) => a + t.tokens, 0), rewards: rewards(r.log.slice(0, transferAt + 2)) }).toEqual({ tokens: 0, rewards: [] });
    expect(r.owedAtBlockEnd[0]).toEqual([SAME3]);
  });

  it('случай 6: блок кончился успешным переносом — участие в конце блока, как прежде', () => {
    const r = playSession(withHighP(), failLastTeaching(SAME3, 'ok', 'ok', 'wait'));
    const transferAt = r.log.indexOf('transfer:same-3:L0:ok');
    expect(transferAt).toBeGreaterThan(0);
    expect(r.log[transferAt + 1]).toBe('P:same-3');
    expect(r.st.trials.some((t) => t.kind === 'closing')).toBe(false);
  });

  it('случай 7 (по снимку): в долге базовая линия цвета и обучение формы — первая успешная обучающая даёт ровно одно участие, без measuring, на форме', () => {
    const st = plan(ladder({ [SHAPE]: learning(SHAPE) }), 5, board(3));
    expect(st.baselineTargetIds).toEqual([COLOR]);
    const teachingOnly = st.queue.filter((q) => q.kind === 'reinforcer' || (q.kind === 'trial' && q.trial.kind === 'teaching') || (q.kind === 'block_end' && q.targetId === SHAPE));
    const restored = JSON.parse(JSON.stringify({ ...st, queue: teachingOnly, participationOwed: [COLOR, SHAPE], owedAfterFailure: [SHAPE] })) as AbaSessionState;
    const r = playSession(restored, () => 'wait');
    const parts = r.st.events.filter((e) => e.kind === 'participation');
    expect(r.log[1]).toBe('P:shape');
    expect(parts[0]).not.toHaveProperty('measuring');
    expect(parts.filter((e) => e.kind === 'participation' && e.targetId === COLOR)).toEqual([]);
  });

  describe('случай 8: смешанный блок формы и цвета', () => {
    // разогрев снят: его жетоны заполнили бы доску 3 к концу блока, и участие ждало бы по правилу полной доски
    const mixed = (): AbaSessionState => {
      const st = plan(ladder({ [SHAPE]: done(SHAPE), [COLOR]: done(COLOR) }), 5, board(3));
      return { ...st, queue: st.queue.filter((q) => !(q.kind === 'trial' && q.trial.kind === 'high_p')) };
    };
    const mixedId = () => (mixed().queue.find((q) => q.kind === 'block_end') as { targetId: string }).targetId;
    /** Десятая (последняя) проверка — `last`, прочие верно. */
    const lastVerification =
      (last: Act): Policy =>
      (step, trials) =>
        step.trialKind === 'verification' && trials.filter((t) => t.kind === 'verification').length === 9 ? last : 'ok';

    it('предусловие: десять проверок вперемешку формы и цвета, один конец блока с участниками', () => {
      const st = mixed();
      expect(st.mixedTargetIds).toEqual([SHAPE, COLOR]);
      expect(trialsOf(st).filter((t) => t.kind === 'verification')).toHaveLength(10);
    });

    it('контроль: последняя проверка верна — в конце блока долга нет (участие не ушло в долг)', () => {
      // на доске 3 к концу блока она полна жетонами проверок — участие по правилу полной доски не платится, обмен в конце
      const r = playSession(mixed(), lastVerification('ok'));
      expect(r.owedAtBlockEnd[0]).toEqual([]);
    });

    it('последняя проверка провалена — в конце блока участия нет, долг на id блока', () => {
      const r = playSession(mixed(), lastVerification('fail'));
      const at = r.log.reduce((k, l, i) => (l.startsWith('verification:') ? i : k), -1);
      expect(r.log[at]).toMatch(/:incorrect$/);
      // за проваленной — закрывающая блока (высоковероятная), за ней участия нет: долг
      expect(r.log[at + 1]).toMatch(/^closing:same-\d:L0:ok$/);
      expect(r.owedAtBlockEnd[0]).toEqual([mixedId()]);
      expect(rewards(r.log.slice(at, at + 2))).toEqual([]);
    });
  });

  it.each([
    ['список', [SAME3]],
    ['старая строка', SAME3],
  ])('случай 10: снимок с долгом (%s) после JSON — первая успешная обучающая гасит его одним участием', (_name, owed) => {
    const restored = JSON.parse(JSON.stringify({ ...withHighP(), participationOwed: owed, owedAfterFailure: [SAME3] })) as AbaSessionState;
    const r = playSession(restored, () => 'ok');
    expect(r.log.slice(0, 2)).toEqual(['teaching:same-3:L0:ok', 'P:same-3']);
    expect(rewards(r.log).filter((l) => l.startsWith('P'))).toEqual(['P:same-3']);
    expect(owedList(r.st)).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// Занятие повторения (№212, методист 2026-11-27): только поддержание — верный ответ на стартовом уровне даёт жетон
// каждый раз, схема VR не используется и не сдвигается
// ---------------------------------------------------------------------------

describe('занятие повторения — жетон за каждый верный ответ поддержания', () => {
  /** Всё освоено и прошло смешанный блок; по графику поддержание не нужно — в плане одна досрочная проба (у цвета). */
  const allDone = (): States => ({
    [SAME2]: done(SAME2),
    [SAME3]: done(SAME3),
    [SHAPE]: doneMixed(SHAPE),
    [COLOR]: { ...doneMixed(COLOR), lastMaintenanceSessionIndex: NOW_INDEX - 1 },
    [SIMILAR]: { ...done(SIMILAR), phase: 'maintenance', maintenanceGapIndex: 1 },
  });
  const VR = { sinceLast: 1, nextAt: 3 };
  const repetition = (stage: 1 | 2 | 3, over: Partial<StartInput> = {}) =>
    plan(allDone(), 5, { tokenTraining: { ...initialTokenTraining(), pairingDone: true, stage, vr: VR }, ...over });
  const kinds = (st: AbaSessionState) => trialsOf(st).map((t) => t.kind).sort();
  const accessCount = (st: AbaSessionState) => st.events.filter((e) => e.kind === 'access').length;
  const allOk: Policy = () => 'ok';
  /** Обмены занятия — события `exchange`, и в конце (`res.exchanged` — число жетонов, а не обменов). */
  const exchangesOf = (r: Played) => r.log.filter((l) => l === 'X').length;

  it('предусловие: занятие повторения — нет обучения, первых проб, смешанного блока и набора; план — досрочная проба и два разогрева', () => {
    const st = repetition(2);
    expect({ teaching: st.teachingTargetIds, baseline: st.baselineTargetIds, mixed: st.mixedTargetIds ?? [], set: st.set ?? null }).toEqual({ teaching: [], baseline: [], mixed: [], set: null });
    expect(kinds(st)).toEqual(['high_p', 'high_p', 'maintenance']);
    expect(st.board).toMatchObject({ size: 2, earned: 0 });
  });

  it('случай 1: ступень 2, доска 2 пуста, всё верно — жетонов 2, обменов 1, доступ 1; схема VR та же, что на старте', () => {
    const st = repetition(2);
    expect(st.schedule).toEqual(VR);
    const r = playSession(st, allOk);
    const maintenance = r.st.trials.find((t) => t.kind === 'maintenance')!;
    expect(maintenance.tokens).toBe(1);
    expect({ tokens: r.st.tokensEarned, exchanges: exchangesOf(r), access: accessCount(r.st) }).toEqual({ tokens: 2, exchanges: 1, access: 1 });
    expect(r.st.schedule).toEqual(VR);
    expect(r.res.tokenTraining.vr).toEqual(VR);
  });

  it('случай 2: финальная доска 3 пустая, два занятия подряд всё верно — з1: 2 жетона и 0 обменов, доска 2 (1 не за результат); з2: 2 и 1, обмен в конце', () => {
    const r1 = playSession(repetition(3), allOk);
    expect({ tokens: r1.st.tokensEarned, exchanges: exchangesOf(r1) }).toEqual({ tokens: 2, exchanges: 0 });
    expect({ earned: r1.res.board.earned, nonContingent: r1.res.board.nonContingent }).toEqual({ earned: 2, nonContingent: 1 });
    const carried = { earned: r1.res.board.earned, nonContingent: r1.res.board.nonContingent };
    const r2 = playSession(repetition(3, { tokenTraining: r1.res.tokenTraining, board: carried }), allOk);
    expect(r2.st.tokensEarned).toBe(2);
    // доска 3 переполняется до 4 (жетоны не срезаются) и обменивается целиком в конце занятия
    expect({ exchanges: exchangesOf(r2), midSession: r2.st.exchangesMade, last: r2.log.at(-1) }).toEqual({ exchanges: 1, midSession: 0, last: 'X' });
  });

  it('случай 3: ступень 1, доска 1 — разогрев без жетона, проба верна — жетон 1, обмен 1', () => {
    const r = playSession(repetition(1), allOk);
    expect(r.st.trials.filter((t) => t.kind === 'high_p').map((t) => t.tokens)).toEqual([0, 0]);
    expect({ tokens: r.st.tokensEarned, exchanges: exchangesOf(r) }).toEqual({ tokens: 1, exchanges: 1 });
  });

  it('случай 4: проба поддержания провалена — жетона за неё нет; жетон и обмен не сразу за ошибкой', () => {
    const r = playSession(repetition(2), (step) => (step.trialKind === 'maintenance' ? 'fail' : 'ok'));
    const failed = r.st.trials.find((t) => t.kind === 'maintenance')!;
    expect(failed.response).not.toMatch(/independent|prompted/);
    expect(failed.tokens).toBe(0);
    const at = r.log.findIndex((l) => l.startsWith('maintenance:') && !l.endsWith(':ok'));
    expect(at).toBeGreaterThanOrEqual(0);
    expect(rewards(r.log.slice(at + 1, at + 2))).toEqual([]);
    // за ошибкой — закрывающая (высоковероятная), без жетона; в занятии только жетон разогрева, доска 2 не полна — обмена нет
    expect(r.st.trials.slice(r.st.trials.indexOf(failed) + 1).map((t) => [t.kind, t.tokens])).toEqual([['closing', 0]]);
    expect({ tokens: r.st.tokensEarned, exchanges: exchangesOf(r) }).toEqual({ tokens: 1, exchanges: 0 });
  });

  it('верный ответ поддержания только после подсказки — жетона нет, схема VR не сдвинута', () => {
    const r = playSession(repetition(2), (step) => (step.trialKind === 'maintenance' ? 'wait' : 'ok'));
    const m = r.st.trials.find((t) => t.kind === 'maintenance')!;
    expect({ response: m.response, tokens: m.tokens }).toEqual({ response: 'prompted', tokens: 0 });
    expect(r.res.tokenTraining.vr).toEqual(VR);
  });

  it('случай 2 дальше: четыре занятия подряд на доске 3 — игра через занятие (нет, есть, нет, есть), окна «три подряд без игры» нет', () => {
    let tokenTraining = repetition(3).tokenTraining;
    let board: StartInput['board'];
    const games: number[] = [];
    for (let i = 0; i < 4; i += 1) {
      const r = playSession(repetition(3, { tokenTraining, ...(board ? { board } : {}) }), allOk);
      games.push(exchangesOf(r));
      tokenTraining = r.res.tokenTraining;
      board = { earned: r.res.board.earned, nonContingent: r.res.board.nonContingent };
    }
    expect(games).toEqual([0, 1, 0, 1]);
  });

  it('случай 2: занятие повторения без обмена для ступени доски нейтрально — запись та же, кроме остатка VR', () => {
    const st = repetition(3);
    const r = playSession(st, allOk);
    expect(exchangesOf(r)).toBe(0);
    expect(r.res.tokenTraining).toEqual({ ...st.tokenTraining, vr: VR });
  });

  describe('случай 5: в занятии есть обучение — поддержание по VR, как прежде', () => {
    // «из 2» освоена давно — поддержание по графику; «из 3» в обучении
    const withTeaching = (vr = { sinceLast: 0, nextAt: 3 }) =>
      plan({ [SAME2]: done(SAME2, 0), [SAME3]: learning(SAME3) }, 5, { tokenTraining: { ...initialTokenTraining(), pairingDone: true, stage: 3, vr } });

    it('предусловие: обучение «из 3» и проба поддержания «из 2»', () => {
      const st = withTeaching();
      expect(st.teachingTargetIds).toEqual([SAME3]);
      expect(trialsOf(st).filter((t) => t.kind === 'maintenance').map((t) => t.targetId)).toEqual([SAME2]);
    });

    it('верный ответ поддержания при {0,3} — без жетона, схема сдвинута на {1,3}', () => {
      const r = playSession(withTeaching(), allOk);
      expect(r.st.trials.filter((t) => t.kind === 'maintenance').map((t) => t.tokens)).toEqual([0]);
      expect(r.res.tokenTraining.vr).toEqual({ sinceLast: 1, nextAt: 3 });
    });

    it('верный ответ поддержания при {2,3} — жетон по схеме, схема новая', () => {
      const r = playSession(withTeaching({ sinceLast: 2, nextAt: 3 }), allOk);
      expect(r.st.trials.filter((t) => t.kind === 'maintenance').map((t) => t.tokens)).toEqual([1]);
      expect(r.res.tokenTraining.vr!.sinceLast).toBe(0);
    });

    it('остаток VR после занятия повторения не изменился — обучающее занятие продолжает его с того же места', () => {
      const rep = playSession(repetition(3), allOk);
      expect(rep.res.tokenTraining.vr).toEqual(VR);
      const next = withTeaching(rep.res.tokenTraining.vr);
      expect(next.schedule).toEqual(VR);
    });
  });
});
