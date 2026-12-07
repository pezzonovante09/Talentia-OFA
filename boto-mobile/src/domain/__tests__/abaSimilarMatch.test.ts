/**
 * «Похожее, но не такое же» — неидентичное сопоставление (решение владельца №206, условия методиста 2026-11-19):
 * `AbaTarget.samplePairs` — верная карточка поля → стимул, показанный образцом сверху. Правила цели (`targetErrors`),
 * допуск к сессии без вторых рисунков (`abaTargetReady`), сборка поля (`withMatchField`) и проба на модели экрана
 * (`matchTrialRun`). Харнесс — как в `abaMatchDistractors41.test.ts`: настоящие цели, полоса 5–6, «Со взрослым».
 */
import { ABA_OBJECT_ART } from '../../assets/registry';
import { ABA_TARGETS, abaTargetReady, readyAbaTargets } from '../../content/aba';
import { MATCH_SIMILAR_3 } from '../../content/aba/match-level1';
import { DEV_PLACEHOLDER_ART } from '../../services/local/abaStart';
import type { AbaTarget, AbaTargetState, AbaTrial } from '../../types/aba';
import { matchDueAt, matchTrialInput, matchVisual, optionActive, startMatchTrial, stepMatchTrial, type MatchTrialRun } from '../../ui/aba/model/matchTrialRun';
import { accessShown, chooseReinforcer, finishAccess, finishBreak, nextStep, recordTrial, startAbaSession, type StartInput } from '../abaSession';
import { targetErrors, targetForBand } from '../abaTargetRules';
import { initialTokenTraining } from '../abaTokenTraining';
import { acq, masteredState } from './abaSessionDriver';

const T0 = Date.UTC(2026, 10, 19, 6);
const TARGETS = readyAbaTargets(ABA_TARGETS, DEV_PLACEHOLDER_ART).map((t) => targetForBand(t, '5-6'));
const TGT = (id: string) => TARGETS.find((t) => t.id === id)!;
const SIMILAR = TGT('match-similar-3');
const PAIRS = SIMILAR.samplePairs!;
const SEEDS = Array.from({ length: 10 }, (_, i) => 211 + i * 41);

describe('правила цели с парами «карточка → образец»', () => {
  const broken = (over: Partial<AbaTarget>) => targetErrors({ ...MATCH_SIMILAR_3, ...over });
  const withCards = (id: string, cards: string[]) => MATCH_SIMILAR_3.exemplars.map((e) => (e.id === id ? { ...e, cards } : e));

  it('формулировка переноса одна: при двух перенос засчитывался бы двумя пробами на одном предмете (методист 2026-11-26)', () => {
    expect(MATCH_SIMILAR_3.sdVariantKeys).toHaveLength(1);
  });

  it('цель контента правила проходит; стоит в общем списке целей после лестницы', () => {
    expect(targetErrors(MATCH_SIMILAR_3)).toEqual([]);
    expect(ABA_TARGETS.map((t) => t.id)).toEqual(['match-same-2', 'match-same-3', 'match-shape', 'match-color-3', 'match-similar-3']);
    // «похожее» — после формы и цвета (№212, методист 2026-11-27)
    expect(MATCH_SIMILAR_3.prerequisiteTargetIds).toEqual(['match-shape', 'match-color-3']);
    expect(MATCH_SIMILAR_3.mixWith).toBeUndefined();
    expect(MATCH_SIMILAR_3.includesTargetIds).toBeUndefined();
  });

  it('у экземпляра две карточки с парой — ошибка: «два экземпляра» критерия прошли бы на одном предмете', () => {
    expect(broken({ exemplars: withCards('e1', ['aba-obj-car', 'aba-obj-book', 'aba-obj-house']) }).join(' ')).toMatch(/карточек с парой 2/);
  });

  it('у экземпляра нет карточки с парой — ошибка', () => {
    expect(broken({ exemplars: withCards('e1', ['aba-obj-spoon', 'aba-obj-house', 'aba-obj-plane']) }).join(' ')).toMatch(/карточек с парой 0/);
  });

  it('образец стоит в поле цели — ошибка: в поле был бы идентичный вариант', () => {
    expect(broken({ exemplars: withCards('e1', ['aba-obj-car', 'aba-obj-car-b', 'aba-obj-house']) }).join(' ')).toMatch(/стоит в поле/);
  });

  it('образец — не другой рисунок того же предмета — ошибка', () => {
    expect(broken({ samplePairs: { ...MATCH_SIMILAR_3.samplePairs, 'aba-obj-car': 'aba-obj-cup-b' } }).join(' ')).toMatch(/не другой рисунок/);
    expect(broken({ samplePairs: { ...MATCH_SIMILAR_3.samplePairs, 'aba-obj-car': 'aba-obj-car' } }).join(' ')).toMatch(/не другой рисунок/);
  });

  it('перенос на предмете из обучения цели — ошибка', () => {
    expect(broken({ exemplars: withCards('g1', ['aba-obj-cup', 'aba-obj-spoon', 'aba-obj-tree']) }).join(' ')).toMatch(/перенос g1 на предметах обучения/);
  });

  it('один экземпляр переноса (и лишней пары нет) — ошибка', () => {
    const { 'aba-obj-chair': _chair, ...pairs } = MATCH_SIMILAR_3.samplePairs!;
    const errors = broken({ samplePairs: pairs, exemplars: MATCH_SIMILAR_3.exemplars.filter((e) => e.id !== 'g2') });
    expect(errors).toContain('у цели с парами экземпляров переноса 1, нужно не меньше двух');
    expect(errors.join(' ')).not.toMatch(/нет экземпляра/);
  });

  it('парные карточки переноса нельзя показать вместе — ошибка у обоих экземпляров: поля с чужой парной нет', () => {
    const errors = broken({ notTogether: [...(MATCH_SIMILAR_3.notTogether ?? []), ['aba-obj-cup', 'aba-obj-chair']] });
    expect(errors).toEqual(expect.arrayContaining(['у экземпляра g1 нет поля с чужой парной карточкой', 'у экземпляра g2 нет поля с чужой парной карточкой']));
  });

  it('несовместим показанный рисунок пары с чужой парной — тоже ошибка: он на экране', () => {
    const errors = broken({ notTogether: [...(MATCH_SIMILAR_3.notTogether ?? []), ['aba-obj-cup-b', 'aba-obj-chair']] });
    expect(errors).toContain('у экземпляра g1 нет поля с чужой парной карточкой');
  });

  it('парные карточки обучения несовместимы все между собой — ошибка у каждого обучающего экземпляра', () => {
    const errors = broken({ notTogether: [['aba-obj-car', 'aba-obj-book'], ['aba-obj-car', 'aba-obj-hat'], ['aba-obj-book', 'aba-obj-hat']] });
    for (const id of ['e1', 'e2', 'e3']) expect(errors).toContain(`у экземпляра ${id} нет поля с чужой парной карточкой`);
  });

  it('пара без экземпляра — ошибка', () => {
    expect(broken({ samplePairs: { ...MATCH_SIMILAR_3.samplePairs, 'aba-obj-apple': 'aba-obj-apple-b' } }).join(' ')).toMatch(/нет экземпляра/);
  });
});

describe('допуск к сессии: без вторых рисунков цель закрыта', () => {
  it('в настоящем реестре есть все вторые рисунки — допущены пять целей', () => {
    expect(Object.values(PAIRS).filter((id) => !ABA_OBJECT_ART[id])).toEqual([]);
    expect(abaTargetReady(MATCH_SIMILAR_3)).toBe(true);
    expect(readyAbaTargets().map((t) => t.id)).toEqual(['match-same-2', 'match-same-3', 'match-shape', 'match-color-3', 'match-similar-3']);
  });

  it.each(Object.values(PAIRS))('в настоящем реестре нет %s — цель закрыта, лестница из четырёх допущена', (id) => {
    const art = { ...ABA_OBJECT_ART, [id]: null };
    expect(abaTargetReady(MATCH_SIMILAR_3, art)).toBe(false);
    expect(readyAbaTargets(ABA_TARGETS, art).map((t) => t.id)).toEqual(['match-same-2', 'match-same-3', 'match-shape', 'match-color-3']);
  });

  it('нет хотя бы одного второго рисунка — закрыта; есть все — открыта', () => {
    const { 'aba-obj-hat-b': _hat, ...withoutHat } = DEV_PLACEHOLDER_ART as Record<string, unknown>;
    expect(abaTargetReady(MATCH_SIMILAR_3, withoutHat)).toBe(false);
    expect(abaTargetReady(MATCH_SIMILAR_3, DEV_PLACEHOLDER_ART)).toBe(true);
  });
});

// --- сессия

function runTrial(r0: MatchTrialRun, at0: number): { r: MatchTrialRun; at: number } {
  let r = r0;
  let at = at0;
  if (r.sampleTouchedAt === null) r = stepMatchTrial(r, { type: 'tap_sample', at: (at += 1000) });
  const id = r.step.sampleCardId!;
  if (optionActive(r, id)) r = stepMatchTrial(r, { type: 'tap_option', id, at: (at += 500) });
  for (let guard = 0; !r.done && guard < 50; guard += 1) {
    const due = matchDueAt(r);
    if (due === null) break;
    at = Math.max(at, due);
    r = stepMatchTrial(r, { type: 'due', at });
  }
  return { r, at };
}

const inputOf = (states: Record<string, AbaTargetState>, seed: number): StartInput => ({
  sessionId: 's0',
  sessionIndex: 0,
  day: '2026-11-19',
  config: 'with_adult',
  band: '5-6',
  targets: TARGETS,
  states,
  reinforcerPool: ['puzzle', 'bubbles', 'drum', 'paint_drop', 'kaleidoscope', 'pinwheel'],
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
});

/**
 * Форма и цвет освоены и обе прошли смешанный блок — «похожее» открыто (№212, методист 2026-11-27: раньше — когда
 * освоена первая из формы и цвета).
 */
const MIXED_DONE = { days: ['2026-11-17', '2026-11-18'], done: true as const };
const STATES = (): Record<string, AbaTargetState> => ({
  'match-same-2': masteredState(TGT('match-same-2'), 0),
  'match-same-3': masteredState(TGT('match-same-3'), 0),
  'match-shape': { ...masteredState(TGT('match-shape'), 0), mixedCheck: MIXED_DONE },
  'match-color-3': { ...masteredState(TGT('match-color-3'), 0), mixedCheck: MIXED_DONE },
  'match-similar-3': acq(SIMILAR, 0),
});

/** То же, но «похожее» держится на 80 % — в занятии есть проба переноса. */
const STATES_GEN = (): Record<string, AbaTargetState> => ({ ...STATES(), 'match-similar-3': { ...acq(SIMILAR, 0), recentIndependentRates: [0.8] } });

type Seen = { trial: AbaTrial; run: MatchTrialRun };

/** Одно занятие до конца, все ответы верные; возвращает пробы «похожего» с прогоном модели экрана. */
function runSession(seed: number, states = STATES()): Seen[] {
  let now = T0;
  let st = startAbaSession(inputOf(states, seed));
  const seen: Seen[] = [];
  let seq = 0;
  for (let guard = 0; guard < 300; guard += 1) {
    const { state, step } = nextStep(st, now);
    st = state;
    if (step.kind === 'choose_reinforcer') st = chooseReinforcer(st, step.options[0], now, 'child');
    else if (step.kind === 'break') st = finishBreak(st, (now += 60_000)).state;
    else if (step.kind === 'access') {
      st = accessShown(st);
      st = finishAccess(st, (now += step.durationMs));
    } else if (step.kind === 'end') break;
    else if (step.kind !== 'trial') throw new Error(`неожиданный шаг ${step.kind}`);
    else {
      const run = startMatchTrial({ step, target: st.targets[step.targetId], config: 'with_adult', seed: st.seed, trialId: `t${(seq += 1)}`, sessionId: st.sessionId, index: st.trials.length, shownAt: now });
      const done = runTrial(run, now);
      now = done.at + 200;
      const res = recordTrial(st, matchTrialInput(done.r), now);
      if (!res.ok) throw new Error(res.errors.join('; '));
      st = res.state;
      if (step.targetId === SIMILAR.id) seen.push({ trial: res.trial, run: done.r });
      now += 5000;
    }
  }
  return seen;
}

describe('поле и проба «похожего» в сессии', () => {
  const sessions = SEEDS.map((seed) => runSession(seed));
  const all = sessions.flat();

  it('цель идёт в обучении: в каждой сессии её пробы есть', () => {
    for (const s of sessions) expect(s.filter((x) => x.trial.kind === 'teaching')).toHaveLength(5);
  });

  it('сверху — второй рисунок верной карточки; верная — карточка с парой своего экземпляра; образца в поле нет', () => {
    for (const { trial } of all) {
      const exemplar = SIMILAR.exemplars.find((e) => e.id === trial.exemplarId)!;
      const paired = exemplar.cards!.filter((c) => PAIRS[c]);
      expect(paired).toHaveLength(1);
      expect(trial.sampleCardId).toBe(paired[0]);
      expect(trial.sampleShownId).toBe(PAIRS[trial.sampleCardId!]);
      expect(trial.field).toHaveLength(3);
      expect(trial.field).toContain(trial.sampleCardId);
      expect(trial.field).not.toContain(trial.sampleShownId);
      // в поле нет второй карточки того же предмета и вторых рисунков вообще
      expect(trial.field!.filter((c) => c.endsWith('-b'))).toEqual([]);
    }
  });

  it('соседи в обучении — из обучающих карточек цели; пары «не вместе» держатся и с показанным образцом', () => {
    const teaching = new Set(SIMILAR.exemplars.filter((e) => e.role === 'teaching').flatMap((e) => e.cards!));
    for (const { trial } of all.filter((x) => x.trial.kind === 'teaching')) {
      for (const c of trial.field!) expect(teaching.has(c)).toBe(true);
      const onScreen = [...trial.field!, trial.sampleShownId!];
      for (const [a, b] of SIMILAR.notTogether ?? []) expect(onScreen.includes(a) && onScreen.includes(b)).toBe(false);
    }
  });

  it('в каждом обучающем поле рядом с верной — хотя бы одна чужая карточка с парой: «жать ту, за которую давали жетон» не проходит', () => {
    const teaching = all.filter((x) => x.trial.kind === 'teaching');
    for (const { trial } of teaching) {
      const lures = trial.field!.filter((c) => c !== trial.sampleCardId && PAIRS[c] !== undefined);
      expect(lures.length).toBeGreaterThanOrEqual(1);
    }
    // стратегия без взгляда на образец: случайно из «когда-либо верных» карточек поля — заметно ниже критерия 80 %
    const expected = teaching.reduce((sum, { trial }) => sum + 1 / trial.field!.filter((c) => PAIRS[c] !== undefined).length, 0) / teaching.length;
    expect(expected).toBeLessThanOrEqual(0.5);
  });

  it('за блок образцом бывают минимум два разных предмета — критерий «два экземпляра» не проходит на одном', () => {
    for (const s of sessions) expect(new Set(s.filter((x) => x.trial.kind === 'teaching').map((x) => x.trial.sampleCardId)).size).toBeGreaterThanOrEqual(2);
  });

  it('в блоке 5 проб: у трёх экземпляров 2 + 2 + 1, трёх подряд нет, порядок — не круг (4-я проба не всегда та же, что 1-я)', () => {
    const orders = sessions.map((s) => s.filter((x) => x.trial.kind === 'teaching').map((x) => x.trial.exemplarId));
    for (const o of orders) {
      expect(['e1', 'e2', 'e3'].map((e) => o.filter((x) => x === e).length).sort()).toEqual([1, 2, 2]);
      expect(o.some((x, i) => i >= 2 && o[i - 1] === x && o[i - 2] === x)).toBe(false);
    }
    expect(orders.some((o) => o[3] !== o[0])).toBe(true);
    expect(new Set(orders.map((o) => o.join())).size).toBeGreaterThan(SEEDS.length / 2);
  });

  it('касание верной карточки (не такой же, как образец) засчитано как самостоятельный ответ', () => {
    for (const { trial } of all.filter((x) => x.trial.kind === 'teaching')) {
      expect(trial.chosenCardId).toBe(trial.sampleCardId);
      expect(trial.response).toBe('independent');
    }
  });

  it('метка-подсказка над образцом указывает на показанный рисунок', () => {
    const { run } = all[0];
    const step = { ...run.step, startPromptLevel: 1 as const, promptDelayMs: null };
    const r = startMatchTrial({ step, target: SIMILAR, config: 'with_adult', seed: 1, trialId: 'x', sessionId: 's0', index: 0, shownAt: T0 });
    expect(matchVisual(r).focus).toMatchObject({ on: 'sample', id: step.sampleShownId });
  });

  it('запись без показанного образца или с другим — не та проба', () => {
    let st = startAbaSession(inputOf(STATES(), SEEDS[0]));
    let now = T0;
    for (let guard = 0; guard < 100; guard += 1) {
      const { state, step } = nextStep(st, now);
      st = state;
      if (step.kind === 'choose_reinforcer') st = chooseReinforcer(st, step.options[0], now, 'child');
      else if (step.kind === 'break') st = finishBreak(st, (now += 60_000)).state;
      else if (step.kind === 'access') {
        st = accessShown(st);
        st = finishAccess(st, (now += step.durationMs));
      } else if (step.kind !== 'trial') throw new Error(`неожиданный шаг ${step.kind}`);
      else {
        const run = startMatchTrial({ step, target: st.targets[step.targetId], config: 'with_adult', seed: st.seed, trialId: `m${guard}`, sessionId: st.sessionId, index: st.trials.length, shownAt: now });
        const done = runTrial(run, now);
        now = done.at + 200;
        const input = matchTrialInput(done.r);
        if (step.targetId === SIMILAR.id) {
          const { sampleShownId: _s, ...without } = input;
          expect(recordTrial(st, without, now)).toMatchObject({ ok: false, errors: ['не тот показанный образец'] });
          expect(recordTrial(st, { ...input, sampleShownId: 'aba-obj-apple' }, now)).toMatchObject({ ok: false });
          expect(recordTrial(st, input, now).ok).toBe(true);
          return;
        }
        const res = recordTrial(st, input, now);
        if (!res.ok) throw new Error(res.errors.join('; '));
        st = res.state;
        now += 5000;
      }
    }
    throw new Error('проба «похожего» не встретилась');
  });

  it('у целей без пар показанного образца в записи нет', () => {
    let st = startAbaSession(inputOf(STATES(), SEEDS[1]));
    const { state, step } = nextStep(st, T0);
    st = chooseReinforcer(state, (step as { options: string[] }).options[0], T0, 'child');
    const first = nextStep(st, T0 + 1).step;
    if (first.kind !== 'trial') throw new Error('ждали пробу разогрева');
    expect(first.targetId).not.toBe(SIMILAR.id);
    expect(first.sampleShownId).toBeUndefined();
  });
});

describe('перенос «похожего»: поле из карточек переноса со второй парной (методист 2026-11-26)', () => {
  const GEN_CARDS = ['cup', 'flower', 'tree', 'chair', 'bell', 'key'].map((n) => `aba-obj-${n}`);
  const probes = Array.from({ length: 40 }, (_, i) => 5 + i * 97).flatMap((seed) => runSession(seed, STATES_GEN()).filter((x) => x.trial.kind === 'generalization'));
  const samples = probes.map((p) => p.trial.sampleCardId);

  it('предусловие: проба переноса есть в каждом из 40 занятий', () => {
    expect(probes).toHaveLength(40);
  });

  it('в поле ровно две парные — чашка и стул — и третья из карточек переноса; карточек обучения и вторых рисунков нет', () => {
    for (const { trial } of probes) {
      expect(trial.field).toHaveLength(3);
      expect(new Set(trial.field).size).toBe(3);
      expect(trial.field!.filter((c) => PAIRS[c]).sort()).toEqual(['aba-obj-chair', 'aba-obj-cup']);
      for (const c of trial.field!) expect(GEN_CARDS).toContain(c);
      expect(trial.sampleShownId).toBe(PAIRS[trial.sampleCardId!]);
      expect(trial.field!.filter((c) => c.endsWith('-b'))).toEqual([]);
      expect(trial.response).toBe('independent');
    }
  });

  it('чашка бывает и верной, и соседом; стул тоже', () => {
    for (const c of ['aba-obj-cup', 'aba-obj-chair']) {
      const right = samples.filter((x) => x === c).length;
      expect(right).toBeGreaterThan(8);
      expect(right).toBeLessThan(32);
    }
  });

  it('третья карточка по зёрнам разная — и у чашки, и у стула', () => {
    for (const c of ['aba-obj-cup', 'aba-obj-chair']) {
      const third = probes.filter((p) => p.trial.sampleCardId === c).map((p) => p.trial.field!.find((x) => !PAIRS[x]));
      expect(new Set(third).size).toBeGreaterThanOrEqual(3);
    }
  });

  it('место верной — не одно и то же', () => {
    expect(new Set(probes.map((p) => p.trial.field!.indexOf(p.trial.sampleCardId!))).size).toBe(3);
  });
});

describe('перенос четырёх прежних целей не изменился: поле — карточки экземпляра как написаны', () => {
  it.each(['match-same-2', 'match-same-3', 'match-shape', 'match-color-3'])('%s', (id) => {
    const seen = new Set<string>();
    for (let i = 0; i < 8; i += 1) {
      const states: Record<string, AbaTargetState> = Object.fromEntries(TARGETS.map((t) => [t.id, { ...masteredState(t, 0), mixedCheck: { days: ['2026-11-17', '2026-11-18'], done: true } }]));
      states[id] = { ...acq(TGT(id), 0), recentIndependentRates: [0.8] };
      // предпосылки и остальное освоено; «похожее» в этом занятии не учится
      let now = T0;
      let st = startAbaSession(inputOf(states, 17 + i * 59));
      let seq = 0;
      for (let guard = 0; guard < 300; guard += 1) {
        const { state, step } = nextStep(st, now);
        st = state;
        if (step.kind === 'choose_reinforcer') st = chooseReinforcer(st, step.options[0], now, 'child');
        else if (step.kind === 'break') st = finishBreak(st, (now += 60_000)).state;
        else if (step.kind === 'access') st = finishAccess(accessShown(st), (now += step.durationMs));
        else if (step.kind === 'end') break;
        else if (step.kind !== 'trial') throw new Error(`неожиданный шаг ${step.kind}`);
        else {
          const run = startMatchTrial({ step, target: st.targets[step.targetId], config: 'with_adult', seed: st.seed, trialId: `t${(seq += 1)}`, sessionId: st.sessionId, index: st.trials.length, shownAt: now });
          const done = runTrial(run, now);
          const res = recordTrial(st, matchTrialInput(done.r), (now = done.at + 200));
          if (!res.ok) throw new Error(res.errors.join('; '));
          st = res.state;
          now += 5000;
          if (res.trial.kind === 'generalization') {
            seen.add(res.trial.exemplarId);
            expect([...res.trial.field!].sort()).toEqual([...TGT(id).exemplars.find((e) => e.id === res.trial.exemplarId)!.cards!].sort());
            expect(res.trial.sampleShownId).toBeUndefined();
          }
        }
      }
    }
    expect([...seen].sort()).toEqual(['g1', 'g2']);
  });
});
