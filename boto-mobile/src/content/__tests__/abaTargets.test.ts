/**
 * Гард контента целей ABA (ступень 1, `match`): правила домена (`targetErrors`, `programErrors`), стимулы и цвет
 * (ABA.md «Визуальный язык», №162), пул подкрепителей по классам стимулов программы (№149).
 */
import { ABA_OBJECT_ART } from '../../assets/registry';
import { abaColors } from '../../design/abaTokens';
import { reinforcerPoolFor } from '../../domain/abaReinforcerCatalog';
import { FORMATS_NOT_IN_V1, programErrors, targetErrors, targetForBand, versionErrors } from '../../domain/abaTargetRules';
import { EXCHANGE_ACCESS_MS } from '../../domain/abaTokenTraining';
import { MIN_REINFORCER_POOL } from '../../domain/abaTokens';
import ru from '../../i18n/locales/ru.json';
import en from '../../i18n/locales/en.json';
import { MATCH_COLOR_3, MATCH_LEVEL1, MATCH_SAME_2, MATCH_SAME_3, MATCH_SHAPE } from '../aba/match-level1';
import { REINFORCERS } from '../aba/reinforcers';
import { ABA_COLOR_NOT_TOGETHER, ABA_SHAPE_FILL, ABA_SHAPE_NOT_TOGETHER, ABA_STIMULI } from '../aba/stimuli';
import { abaTargetReady, ABA_TARGETS, readyAbaTargets } from '../aba';

const byId = new Map(ABA_STIMULI.map((s) => [s.id, s]));
const cardsOf = (t: (typeof MATCH_LEVEL1)[number]) => t.exemplars.flatMap((e) => e.cards ?? []);
const get = (o: unknown, k: string) => k.split('.').reduce<unknown>((x, p) => (x as Record<string, unknown> | undefined)?.[p], o);

describe('цели ABA ступени 1 (match)', () => {
  it.each(MATCH_LEVEL1.map((t) => [t.id, t] as const))('%s: правила цели домена', (_, t) => {
    expect(targetErrors(t)).toEqual([]);
  });

  it('программа: связи между целями', () => {
    expect(programErrors(MATCH_LEVEL1)).toEqual([]);
  });

  it('касательный формат: modelKey — повтор SD, частичных моделей нет; SD и варианты есть на ru и en', () => {
    for (const t of MATCH_LEVEL1) {
      for (const e of t.exemplars) {
        expect(e.modelKey).toBe(t.sdKey);
        expect(e.partialModelKeys).toEqual([]);
      }
      for (const k of [t.sdKey, ...(t.sdVariantKeys ?? [])]) {
        expect(typeof get(ru, k)).toBe('string');
        expect(typeof get(en, k)).toBe('string');
      }
    }
  });

  it('у переноса голос взрослого — другой, чем у обучения', () => {
    for (const t of MATCH_LEVEL1) {
      for (const e of t.exemplars.filter((x) => x.role === 'generalization')) expect(['adult_f', 'adult_m']).toContain(e.voice);
    }
  });
});

describe('стимулы', () => {
  it('каждая карточка — стимул; у предмета — запись в реестре картинок; лишних записей нет', () => {
    for (const t of MATCH_LEVEL1) for (const id of cardsOf(t)) expect(byId.has(id)).toBe(true);
    const objects = ABA_STIMULI.filter((s) => s.kind === 'object').map((s) => s.id).sort();
    expect(Object.keys(ABA_OBJECT_ART).sort()).toEqual(objects);
  });

  it('в одной цели — один вид стимула (предметы, формы или цвета)', () => {
    for (const t of MATCH_LEVEL1) expect(new Set(cardsOf(t).map((id) => byId.get(id)!.kind)).size).toBe(1);
  });

  it('цвета стимулов не совпадают с цветами интерфейса и не жёлтые/оранжевые, как жетон', () => {
    const ui = new Set(Object.values(abaColors).flatMap((sch) => Object.values(sch as Record<string, unknown>)).filter((v): v is string => typeof v === 'string').map((v) => v.toUpperCase()));
    for (const s of ABA_STIMULI) {
      if (s.kind !== 'color') continue;
      expect(ui.has(s.hex.toUpperCase())).toBe(false);
      expect(['#E69F00', '#F0E442', '#FFC42E', '#D5B258']).not.toContain(s.hex.toUpperCase());
    }
  });

  it('цвет из 3: первое поле — с синим и киноварью; зелёный с пурпурным и синий с голубым в одно поле не ставятся', () => {
    expect(MATCH_COLOR_3.exemplars[0].cards).toEqual(expect.arrayContaining(['aba-color-blue', 'aba-color-vermilion']));
    for (const e of MATCH_COLOR_3.exemplars) {
      for (const [a, b] of ABA_COLOR_NOT_TOGETHER) expect(e.cards!.includes(a) && e.cards!.includes(b)).toBe(false);
    }
  });

  it('цвет из 3 (решение методиста 40): три разных обучающих поля из пяти цветов, перенос — два поля на квадрате', () => {
    const teaching = MATCH_COLOR_3.exemplars.filter((e) => e.role === 'teaching');
    const general = MATCH_COLOR_3.exemplars.filter((e) => e.role === 'generalization');
    expect(teaching).toHaveLength(3);
    expect(general).toHaveLength(2);
    expect(new Set(teaching.map((e) => [...e.cards!].sort().join())).size).toBe(3);
    const colors = new Set(teaching.flatMap((e) => e.cards!));
    expect(colors.size).toBe(5);
    for (const id of colors) expect(byId.get(id)).toMatchObject({ kind: 'color', carrier: 'circle' });
    for (const id of general.flatMap((e) => e.cards!)) expect(byId.get(id)).toMatchObject({ kind: 'color', carrier: 'square' });
  });
});

describe('перенос и различимость (aba-pedagogy-specialist 2026-10-26)', () => {
  it('в переносе — только стимулы, которых не было ни в одном обучении лестницы', () => {
    const taught = new Set(MATCH_LEVEL1.flatMap((t) => t.exemplars.filter((e) => e.role === 'teaching').flatMap((e) => e.cards ?? [])));
    for (const t of MATCH_LEVEL1) {
      for (const e of t.exemplars.filter((x) => x.role === 'generalization')) expect(e.cards!.filter((id) => taught.has(id))).toEqual([]);
    }
  });

  it('формы: квадрат с ромбом и круг с кольцом — не в одном поле; заливка одна на поле', () => {
    for (const e of MATCH_SHAPE.exemplars) {
      const items = e.cards!.map((id) => byId.get(id)!);
      const shapes = items.map((x) => (x.kind === 'shape' ? x.shape : ''));
      for (const [a, b] of ABA_SHAPE_NOT_TOGETHER) expect(shapes.includes(a) && shapes.includes(b)).toBe(false);
      expect(new Set(items.map((x) => (x.kind === 'shape' ? x.fill : ''))).size).toBe(1);
    }
  });

  it('заливка форм — не из цветов-целей', () => {
    const targetHex = new Set(ABA_STIMULI.flatMap((x) => (x.kind === 'color' ? [x.hex.toUpperCase()] : [])));
    for (const f of Object.values(ABA_SHAPE_FILL)) expect(targetHex.has(f.toUpperCase())).toBe(false);
  });
});

describe('пул подкрепителей для программы', () => {
  // худший случай — классы стимулов всех целей ABA-контента (у ребёнка программа — смесь целей)
  const classes = [...new Set(ABA_TARGETS.flatMap(cardsOf).map((id) => byId.get(id)!.class))];
  const ACCESS = [...new Set(Object.values(EXCHANGE_ACCESS_MS))];

  it('классы стимулов не пересекаются с классами каталога', () => {
    const catalog = new Set(REINFORCERS.flatMap((r) => r.classes));
    expect(classes.filter((c) => catalog.has(c))).toEqual([]);
  });

  it.each((['alone', 'with_adult'] as const).flatMap((config) => [true, false].flatMap((soundOn) => ACCESS.map((accessMs) => ({ config, soundOn, accessMs })))))(
    'пул ≥ MIN_REINFORCER_POOL с классами программы: %o',
    (f) => {
      expect(reinforcerPoolFor(REINFORCERS, { ...f, stimulusClasses: classes }).length).toBeGreaterThanOrEqual(MIN_REINFORCER_POOL);
    },
  );
});

describe('объём первой версии (versionErrors, вопрос 65) и допуск к сессии', () => {
  const allArt = Object.fromEntries(ABA_STIMULI.map((x) => [x.id, {}]));
  /** Цель голосового формата с теми же стимулами, что у «одинаковых из 2»: картинки есть — закрыта только версией. */
  const voiceTarget = { ...MATCH_SAME_2, id: 'voice-x', format: 'voice_volume' as const };

  it.each(MATCH_LEVEL1.map((t) => [t.id, t] as const))('%s: входит в первую версию', (_, t) => {
    expect(versionErrors(t)).toEqual([]);
  });

  it('voice_volume — единственный закрытый формат, ошибка называет цель и причину', () => {
    expect(FORMATS_NOT_IN_V1).toEqual(['voice_volume']);
    expect(versionErrors(voiceTarget)).toEqual(['voice-x: формат voice_volume не входит в первую версию: микрофон закрыт, голосовые форматы — после живого методиста']);
  });

  it('цель voice_volume не попадает в readyAbaTargets даже с полным набором картинок', () => {
    expect(abaTargetReady(voiceTarget, allArt)).toBe(true);
    expect(readyAbaTargets([MATCH_SAME_2, voiceTarget], allArt).map((t) => t.id)).toEqual(['match-same-2']);
  });

  it('цель, чья предпосылка закрыта версией, тоже закрыта (лестница)', () => {
    const dependent = { ...MATCH_SAME_3, id: 'after-voice', prerequisiteTargetIds: ['voice-x'], includesTargetIds: [] };
    expect(readyAbaTargets([voiceTarget, dependent], allArt)).toEqual([]);
  });
});

describe('связи лестницы match (решение методиста 40: цвет из 3 — от «из 3»; форма включает обе «одинаковые»)', () => {
  /** Картинки только у предметов «одинаковых из 2»: «из 3» не готовы, формы и цвета рисует код. */
  const artSame2Only = Object.fromEntries(MATCH_SAME_2.exemplars.flatMap((e) => e.cards ?? []).map((id) => [id, {}]));

  it('после «одинаковых из 2» открыта только она: и форма, и цвет ждут «из 3»', () => {
    expect(readyAbaTargets(MATCH_LEVEL1, artSame2Only).map((t) => t.id)).toEqual(['match-same-2']);
  });

  it('предпосылки: цвет и форма — от «из 3»; проверка сверху вниз на форме выводит обе «одинаковые»; цвет ничего не включает', () => {
    expect(MATCH_COLOR_3.prerequisiteTargetIds).toEqual(['match-same-3']);
    expect(MATCH_COLOR_3.fieldSize).toBe(3);
    expect(MATCH_COLOR_3.includesTargetIds).toBeUndefined();
    expect(MATCH_LEVEL1.map((t) => t.id)).not.toContain('match-color');
    expect(MATCH_SHAPE.prerequisiteTargetIds).toEqual(['match-same-3']);
    expect(MATCH_SHAPE.includesTargetIds).toEqual(['match-same-3', 'match-same-2']);
  });

  it('правила программы после изменения связей по-прежнему выполнены', () => {
    expect(programErrors(MATCH_LEVEL1)).toEqual([]);
  });
});

describe('допуск цели к сессии и полоса', () => {
  it('предметы без картинки — цель не допускается; формы и цвета рисует код', () => {
    expect(abaTargetReady(MATCH_SHAPE)).toBe(true);
    expect(abaTargetReady(MATCH_LEVEL1[0], {})).toBe(false);
    // с 2026-11-06 все 24 предмета нарисованы (ABA_OBJECT_ART без null) — цель допускается и с реестром по умолчанию
    expect(abaTargetReady(MATCH_LEVEL1[0])).toBe(true);
    const allArt = Object.fromEntries(ABA_STIMULI.map((x) => [x.id, x.kind === 'object' ? {} : null]));
    expect(MATCH_LEVEL1.every((t) => abaTargetReady(t, allArt))).toBe(true);
  });

  it('лестница: пока не готовы «одинаковые из 2», форма и цвет тоже закрыты (предпосылка)', () => {
    expect(readyAbaTargets(ABA_TARGETS, {}).map((t) => t.id)).toEqual([]);
    const allArt = Object.fromEntries(ABA_STIMULI.map((x) => [x.id, {}]));
    expect(readyAbaTargets(ABA_TARGETS, allArt).map((t) => t.id)).toEqual(ABA_TARGETS.map((t) => t.id));
  });

  it.each(['7', '8', '9-10'] as const)('полоса %s: выбор из двух — блоком 10, поле 3 — как было; правила цели соблюдены', (band) => {
    for (const t of ABA_TARGETS) {
      const b = targetForBand(t, band);
      expect(b.blockSize).toBe(t.fieldSize === 2 ? 10 : t.blockSize);
      expect(targetErrors(b)).toEqual([]);
    }
  });
});
