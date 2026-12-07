/**
 * Исправление ошибки на том же образце (аудит заданий 2026-11-22, блокер методиста): после неверного ответа или
 * молчания в обучающей пробе `match` пробы `correction` и `transfer` этой цели идут на образце проваленной пробы —
 * ребёнку показывают верный ответ на то, в чём он ошибся, а не на другую карточку экземпляра. Экземпляр тот же; соседи
 * могут быть другими; поле — `fieldSize` разных карточек, образец в поле. Дальше образец снова выбирает ротация.
 *
 * Харнесс — как в `abaMerged6.test.ts`: настоящие цели лестницы, полоса 5–6, «Со взрослым», пробы через модель экрана
 * (`matchTrialRun`). Цель под проверкой — в обучении со старта L0, ступени ниже освоены (разогрев и отвлекающие есть).
 */
import { MATCH_LEVEL1 } from '../../content/aba/match-level1';
import type { AbaTarget, AbaTargetState, AbaTrial } from '../../types/aba';
import { matchDueAt, matchTrialInput, optionActive, startMatchTrial, stepMatchTrial, type MatchTrialRun } from '../../ui/aba/model/matchTrialRun';
import { accessShown, chooseReinforcer, finishAccess, finishBreak, nextStep, recordTrial, startAbaSession, type StartInput, type TrialStep } from '../abaSession';
import { targetForBand } from '../abaTargetRules';
import { acq, masteredState, POOL, trained } from './abaSessionDriver';

type Act = 'correct' | 'incorrect' | 'none';

const T0 = Date.UTC(2026, 10, 23, 6);
const SESSION_INDEX = 10;
const TARGETS = MATCH_LEVEL1.map((t) => targetForBand(t, '5-6'));
const TGT = (id: string) => TARGETS.find((t) => t.id === id)!;
const [SAME2, SAME3, SHAPE, COLOR] = ['match-same-2', 'match-same-3', 'match-shape', 'match-color-3'];
const SEEDS = Array.from({ length: 60 }, (_, i) => 5100 + i * 37);

/** Освоена, проба поддержания не подошла: цель годится в разогрев и в отвлекающие. */
const done = (id: string): AbaTargetState => masteredState(TGT(id), SESSION_INDEX);
const learning = (id: string): AbaTargetState => acq(TGT(id), 0);

/** Состояния лестницы, при которых цель в обучении со старта L0. */
const STATES: Record<string, () => Record<string, AbaTargetState>> = {
  [SAME2]: () => ({ [SAME2]: learning(SAME2) }),
  [SAME3]: () => ({ [SAME2]: done(SAME2), [SAME3]: learning(SAME3) }),
  [SHAPE]: () => ({ [SAME2]: done(SAME2), [SAME3]: done(SAME3), [SHAPE]: learning(SHAPE), [COLOR]: learning(COLOR) }),
  [COLOR]: () => ({ [SAME2]: done(SAME2), [SAME3]: done(SAME3), [SHAPE]: learning(SHAPE), [COLOR]: learning(COLOR) }),
};

const inputOf = (targetId: string, seed: number): StartInput => ({
  sessionId: 's10',
  sessionIndex: SESSION_INDEX,
  day: '2026-11-23',
  config: 'with_adult',
  band: '5-6',
  targets: TARGETS,
  states: STATES[targetId](),
  reinforcerPool: POOL,
  reinforcerApart: [],
  reinforcerHistory: [],
  tokenTraining: trained(3),
  startedAt: T0,
  seed,
  identifySets: [],
  physicalPromptAllowed: false,
  autoPlacement: true,
  observers: [{ id: 'o1', role: 'parent', trained: false }],
  primaryObserverId: 'o1',
});

/**
 * Образца ребёнок касается всегда (промах наблюдения — другая ветка, коррекции у неё нет). «Верно» — такая же карточка;
 * «неверно» — другая; «нет ответа» — выбора нет ни на одном предъявлении, карточка L4 закрывается «Пропустить».
 */
function runTrial(r0: MatchTrialRun, act: Act, at0: number): { r: MatchTrialRun; at: number } {
  let r = r0;
  let at = at0;
  r = stepMatchTrial(r, { type: 'tap_sample', at: (at += 1000) });
  if (act !== 'none') {
    const id = act === 'correct' ? r.step.sampleCardId! : r.step.field!.find((x) => x !== r.step.sampleCardId)!;
    if (optionActive(r, id)) r = stepMatchTrial(r, { type: 'tap_option', id, at: (at += 500) });
  }
  for (let guard = 0; !r.done && guard < 50; guard += 1) {
    if (r.awaitingL4) {
      r = stepMatchTrial(r, { type: 'adult', button: 'l4_skipped', at });
      break;
    }
    // неверный ответ в пробе коррекции поднял уровень — дальше ребёнок отвечает по подсказке
    if (act === 'correct' && optionActive(r, r.step.sampleCardId!)) {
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

/** Одно занятие: `fail` — что делает ребёнок в обучающей пробе цели с номером `failAt` (с нуля); остальное верно. */
function runSession(targetId: string, seed: number, failAt: number, fail: Act): AbaTrial[] {
  let now = T0;
  let st = startAbaSession(inputOf(targetId, seed));
  let seq = 0;
  let teachingSeen = -1;
  for (let guard = 0; guard < 400; guard += 1) {
    const next = nextStep(st, now);
    st = next.state;
    const step = next.step;
    if (step.kind === 'choose_reinforcer') st = chooseReinforcer(st, step.options[0], now, 'child');
    else if (step.kind === 'break') st = finishBreak(st, (now += 60_000)).state;
    else if (step.kind === 'access') {
      st = accessShown(st);
      st = finishAccess(st, (now += step.durationMs));
    } else if (step.kind === 'end') return st.trials;
    else if (step.kind !== 'trial') throw new Error(`неожиданный шаг ${step.kind}`);
    else {
      const trial: TrialStep = step;
      if (trial.targetId === targetId && trial.trialKind === 'teaching') teachingSeen += 1;
      const act: Act = trial.targetId === targetId && trial.trialKind === 'teaching' && teachingSeen === failAt ? fail : 'correct';
      const shownAt = now + trial.pauseBeforeMs;
      const run = startMatchTrial({ step: trial, target: st.targets[trial.targetId], config: 'with_adult', seed: st.seed, trialId: `t${(seq += 1)}`, sessionId: st.sessionId, index: st.trials.length, shownAt });
      const res0 = runTrial(run, act, shownAt);
      now = res0.at + 200;
      const res = recordTrial(st, matchTrialInput(res0.r), now);
      if (!res.ok) throw new Error(res.errors.join('; '));
      st = res.state;
      now += 5000;
    }
  }
  throw new Error(`занятие не дошло до конца (seed ${seed})`);
}

type Case = {
  seed: number;
  failed: AbaTrial;
  /** Пробы этой цели после проваленной, по порядку занятия. */
  after: AbaTrial[];
  correction: AbaTrial | undefined;
  transfer: AbaTrial | undefined;
};

/** Ошибка — в первой, второй или третьей обучающей пробе цели (по зерну): после исправления в блоке остаются плановые. */
function casesOf(targetId: string, fail: Act): Case[] {
  return SEEDS.map((seed, i) => {
    const trials = runSession(targetId, seed, i % 3, fail);
    const own = trials.filter((t) => t.targetId === targetId);
    const at = own.findIndex((t) => t.kind === 'teaching' && t.response !== 'independent' && t.response !== 'prompted');
    if (at < 0) throw new Error(`seed ${seed}: проваленной обучающей пробы нет`);
    const after = own.slice(at + 1);
    return { seed, failed: own[at], after, correction: after.find((t) => t.kind === 'correction'), transfer: after.find((t) => t.kind === 'transfer') };
  });
}

const label = (c: Case, t: AbaTrial | undefined) => `seed ${c.seed}: провал ${c.failed.exemplarId}/${c.failed.sampleCardId} → ${t ? `${t.kind} ${t.exemplarId}/${t.sampleCardId} [${t.field?.join(', ')}]` : 'пробы нет'}`;
const fieldOk = (target: AbaTarget, t: AbaTrial) => {
  const field = t.field ?? [];
  return field.length === target.fieldSize && new Set(field).size === target.fieldSize && field.includes(t.sampleCardId!);
};

describe.each([SAME2, SAME3, SHAPE, COLOR])('%s: исправление ошибки — на том же образце', (targetId) => {
  const target = TGT(targetId);
  const wrong = casesOf(targetId, 'incorrect');
  const silent = casesOf(targetId, 'none');

  it('предусловие: на каждом зерне провал — неверный выбор со старта L0, за ним идут коррекция и повтор', () => {
    expect(wrong.map((c) => [c.failed.response, c.failed.startPromptLevel, c.after[0]?.kind, c.transfer !== undefined])).toEqual(wrong.map(() => ['incorrect', 0, 'correction', true]));
  });

  it('проба коррекции — тот же экземпляр и тот же образец, что в проваленной пробе', () => {
    const bad = wrong.filter((c) => c.correction?.exemplarId !== c.failed.exemplarId || c.correction?.sampleCardId !== c.failed.sampleCardId);
    expect(bad.map((c) => label(c, c.correction))).toEqual([]);
  });

  it('повтор после отвлекающей (`transfer`) — тот же экземпляр и тот же образец', () => {
    const bad = wrong.filter((c) => c.transfer?.exemplarId !== c.failed.exemplarId || c.transfer?.sampleCardId !== c.failed.sampleCardId);
    expect(bad.map((c) => label(c, c.transfer))).toEqual([]);
  });

  it('поле коррекции и повтора — `fieldSize` разных карточек, образец в поле', () => {
    const bad = wrong.flatMap((c) => [c.correction, c.transfer].filter((t): t is AbaTrial => t !== undefined && !fieldOk(target, t)).map((t) => label(c, t)));
    expect(bad).toEqual([]);
  });

  it('нет ответа на обучающей пробе: следующие пробы исправления (коррекция, если она есть, и повтор) — на том же образце', () => {
    expect(silent.map((c) => [c.failed.response, c.failed.startPromptLevel, c.transfer !== undefined])).toEqual(silent.map(() => ['no_response', 0, true]));
    const bad = silent.flatMap((c) =>
      [c.correction, c.transfer]
        .filter((t): t is AbaTrial => t !== undefined && (t.exemplarId !== c.failed.exemplarId || t.sampleCardId !== c.failed.sampleCardId || !fieldOk(target, t)))
        .map((t) => label(c, t)),
    );
    expect(bad).toEqual([]);
  });

  it('после исправления образец снова по ротации: плановые обучающие пробы не залипают на проваленном образце', () => {
    // следующая плановая проба того же экземпляра (у других экземпляров та же карточка может выпасть образцом сама —
    // у формы и цвета карточки общие): образец экземпляра не повторяется подряд, значит, она не на проваленном образце
    const next = wrong.flatMap((c) => {
      const from = c.transfer ? c.after.indexOf(c.transfer) + 1 : 0;
      const same = c.after.slice(from).find((t) => t.kind === 'teaching' && t.exemplarId === c.failed.exemplarId);
      return same ? [{ c, same }] : [];
    });
    // не пустая проверка: такая проба есть не меньше чем на трети зёрен
    expect(next.length).toBeGreaterThanOrEqual(SEEDS.length / 3);
    expect(next.filter(({ c, same }) => same.sampleCardId === c.failed.sampleCardId).map(({ c, same }) => label(c, same))).toEqual([]);
    // и в сумме по зёрнам образцом после исправления бывает больше одной карточки
    const samples = new Set(wrong.flatMap((c) => c.after.filter((t) => t.kind === 'teaching').map((t) => t.sampleCardId)));
    expect(samples.size).toBeGreaterThan(1);
  });
});
