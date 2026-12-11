/**
 * Визуальный язык ABA-режима. Спецификация — «Визуальный язык» в `ABA.md`.
 *
 * Режим получается из «Живой гуаши» **вычитанием**: тот же язык без
 * цвета-украшения. Правило одной строкой: **в ABA цвет не бывает
 * дискриминативным стимулом.** Он кодирует только две вещи — где предмет, на
 * который смотреть (белая плита против песка), и накопленное подкрепление (жёлтый
 * жетон против пустого слота). Правильность ответа, цель и уровень подсказки,
 * позицию верного варианта — никогда.
 *
 * Запрещены целиком: цвета регионов, secondary, error, success, растр, градиенты,
 * эмодзи. Проверяет `__tests__/abaTokens.test.ts`.
 *
 * Светлая схема с №203 — «Тихий кабинет» (`docs/design/aba-direction-b-spec-2026-11-16.md`): холодный фон,
 * чернила `#1E2A2F`, белые детские кнопки с серым бортом, лист взрослого `zone` с кромкой, Golos Text
 * (`abaTypography`). Плита и её контур — прежние (№198); жетон и фиолетовый награды приглушены (№213).
 */
import type { PanelButton } from '../domain/abaScoring';
import type { RoutineRunKind } from '../types/aba';
import { parentColors } from './parentTokens';
import { illustrationInk, motion, palettes, radii, selectedRepeatPress, stroke, touch, typography, type Scheme, type TypeStyle } from './tokens';

export type AbaColors = {
  /** Фон экрана пробы. */
  background: string;
  /**
   * Плита стимула. Единственная поверхность, которая в тёмной теме **не
   * становится тёмной**: ребёнок учит этот конкретный стимул, и изображение на
   * тёмном фоне вечером и на светлом днём — по построению разные стимулы.
   * Поэтому в тёмной схеме только минус 20% яркости, рисунок не перекрашивается.
   */
  plate: string;
  /**
   * Контур плиты — **всегда тёмный**, в обеих схемах. Системное правило «в
   * тёмной теме контур светлеет» здесь ломается: светлый контур на светлой плите
   * даёт 1.12:1 — линия исчезает, а вместе с ней подсказка, построенная на ней.
   */
  plateOutline: string;
  /** Текст инструкции и метки подсказки — на фоне экрана. */
  ink: string;
  /** Пустой слот доски жетонов. Утоплен цветом заливки, не смещением — доска плоская. */
  tokenSlot: string;
  /** Контур пустого слота — пунктир. */
  tokenSlotOutline: string;
  /** Жёлтый существует только здесь — на заработанном жетоне. */
  tokenEarned: string;
  /** Контур жетона — контрастен к жёлтой заливке, а не к фону. */
  tokenOutline: string;
  /** Фиолетовый — только между пробами, на экране подкрепления, никогда рядом со стимулом. */
  reinforcement: string;
  onReinforcement: string;
  /**
   * Детские кнопки управления (выход, повтор, «перерыв»): заливка и контур. В зоне стимула
   * они не добавляют цветов — это те же `plate`/`ink`-тона: светлая — белая кнопка с
   * почти-чёрным контуром и глифом, тёмная — `surface` со светлым контуром и глифом (правило
   * «контур инвертируется»; плиты стимула оно не касается).
   */
  controlFill: string;
  controlInk: string;
  /**
   * Борт детской кнопки (№203): мягкий серый уступ под кнопкой вместо чернильной подушки — высота
   * `abaControlLip` (4, в calm 2). Не граница: границу несёт контур `controlInk`.
   */
  controlLip: string;
  /** Окно сцены награды (выбор подкрепителя, доступ): лаванда — только награда, как и фиолетовый. */
  rewardWindow: string;
  /**
   * Штриховка неактивной плиты (Ц2.5, UX «важно» 7) — новый hex под уже существующую роль «неактивно»,
   * а не новая роль: тёплый серо-коричневый из семейства песка и `ink`, один в обеих схемах. К плите
   * 2.51 / 2.04 — **намеренно ≤ 3:1** (условие UX): прежний `plateOutline` (16.73 / 13.60) с шагом 8 давал
   * частую высококонтрастную решётку — риск pattern glare у детей с РАС, и картинка под ней терялась.
   * Контур плиты и предмета `#2A1A12` к штриховке — 6.67. Больше нигде не встречается.
   */
  inactiveHatch: string;
};

/**
 * Детские палитры обычного режима — только для тёмной схемы (заморожена, №197). Светлая ABA — «Тихий кабинет»
 * (№203): свои литералы, без ссылок на детскую палитру, чтобы правка обычного режима не перекрашивала ABA и
 * наоборот (`tokens.ts` не меняется, №196). Тест ловит возвращение ссылок.
 */
const D = palettes.dark.normal;

export const abaColors: Record<Scheme, AbaColors> = {
  light: {
    background: '#F4F6F5', // тот же фон, что у раздела взрослого: холодная нейтраль вместо тёплой бумаги
    plate: '#FFFFFF', // не меняется (№198); к фону 1.09:1 — границу несёт только контур
    plateOutline: '#2A1A12', // не меняется (№198): к плите 16.73:1, к фону 15.41:1
    ink: '#1E2A2F', // 13.55:1 к фону; к plateOutline 1.14:1 — оба почти-чёрные, цвета-сигнала нет
    tokenSlot: '#E6EBEA', // пустой слот: утоплен заливкой; пунктир на нём 5.04:1
    tokenSlotOutline: '#55656B', // пунктир 3: 5.59:1 к фону
    // Жёлтый и фиолетовый приглушены до спокойных тонов (№213, `docs/design/color-autism-research-2026-12-01.md`):
    // руководства просят неяркие цвета, слабые сигналы против насыщенного и жёлтого; детей на прежних сборках не было.
    tokenEarned: '#D5B258', // приглушённый жёлтый (= calm accent); к фону 1.87:1 — только с контуром
    tokenOutline: '#2A1A12', // к жетону 8.24:1
    reinforcement: '#6851A7', // приглушённый фиолетовый (= calm primary) — только награда; к фону 5.82:1
    onReinforcement: '#FFFFFF', // 6.32:1
    rewardWindow: '#ECE6F8', // ink на нём 12.08:1
    controlFill: '#FFFFFF',
    controlInk: '#1E2A2F', // 14.71:1 к заливке, 13.55:1 к фону
    controlLip: '#C7D0CD', // борт 4 / calm 2 под белой кнопкой; не граница
    inactiveHatch: '#B5A08C', // не меняется: к плите 2.51:1 (≤ 3 по условию UX), контур рисунка к ней 6.67:1
  },
  dark: {
    background: D.background,
    plate: D.picturePlate, // к фону 14.79:1 — плита сама отделилась от фона
    plateOutline: illustrationInk, // к плите 13.60:1; светлый дал бы 1.12:1
    ink: D.text,
    tokenSlot: D.surfaceSunken,
    tokenSlotOutline: D.outline,
    tokenEarned: '#D5B258', // тот же жетон, что днём (№213): жетон — тот же объект вечером и днём
    tokenOutline: illustrationInk,
    reinforcement: D.primary,
    onReinforcement: D.onPrimary, // 5.82:1; белое дало бы ≈3:1 (правило перевода, tokens.ts)
    controlFill: D.surface,
    controlInk: D.outline, // 14.40:1
    // новые роли №203 в тёмной схеме — временно из её же тонов (тёмная тема заморожена, №197; сборка ABA — светлая)
    controlLip: D.surfaceSunken,
    rewardWindow: D.surface,
    inactiveHatch: '#B5A08C', // тот же hex: к плите #EDE7DC 2.04:1 (Ц2.16 п. 5 — проверить на устройстве вечером)
  },
};

/**
 * Лист взрослого (Р6, «Тихий кабинет» №203): полоса — `zone` с кромкой `edge` по верху (`abaAdultSheet.edge` 2;
 * 3.39 к листу, 3.87 к фону пробы), кнопка — белая `card` с границей `edge` 1.5 и подписью `text`; недоступная в
 * этом окне кнопка — без заливки и **без границы** (`borderDisabled` = цвет листа: габарит и место те же, линии
 * нет), подпись `textMuted` (4.89 к листу). Кнопка не исчезает — её держит подпись на том же месте. Недоступность
 * не рисуется прозрачностью и пунктиром: пунктир в ABA значит «здесь пусто» (слот жетона). Подпись в пустом ряду
 * (`waitQuiet`) — `caption` = чернила `text`, 11.85 к листу (условие UX ≥ 7). Контура 3 и борта в зоне нет.
 */
export const abaAdultPanelColors = (scheme: Scheme) => {
  const p = parentColors[scheme];
  return {
    band: p.zone,
    edge: p.edge,
    button: p.card,
    border: p.edge,
    borderDisabled: p.zone,
    label: p.text,
    labelDisabled: p.textMuted,
    caption: p.text,
  };
};

/**
 * Геометрия листа взрослого (№203): скругление верха 24, кромка 2, кнопки — радиус 14 и граница 1.5. Высоты, слоты
 * и зазоры — по-прежнему `abaAdultPanelTier` (№198 не трогает).
 */
export const abaAdultSheet = { radius: 24, edge: 2, buttonRadius: 14, buttonBorder: 1.5 } as const;

/** Борт детской кнопки ABA (`controlLip`): 4 pt, в calm 2 (№203). Зона нажатия и габарит кнопки не меняются. */
export const abaControlLip = { height: 4, calm: 2 } as const;

/**
 * Первый экран сборки «только ABA» (№203, `app/index.tsx`, ветка `ABA_ONLY`): «+ Для взрослых» — взрослый тон `zone`
 * с кромкой `edge` 2 (как верх листа, 3.87 к фону), без борта, замок 36; за Boto — круг `blockExplain`, шире фигуры
 * на `botoHalo` с каждой стороны (входит в отступы 16 над и под Boto — бюджет высоты `firstRunHeight` тот же; в calm
 * круга нет). Подпись «Для взрослых» в карточке — одна строка, не вошла при ×1.2 — ужатие до `addLabelMinScale`.
 * Размер карточки и Boto — прежние (`profileCard.addSize`, `botoSize.hero`).
 */
export const abaFirstRun = { addEdge: abaAdultSheet.edge, addLock: 36, addLabelMinScale: 0.86, botoHalo: 16, pressedOpacity: 0.55 } as const;

/** Стиль текста ABA: кегль, интерлиньяж, вес, семейство (`AbaText`). */
export type AbaTypeStyle = Pick<TypeStyle, 'size' | 'lineHeight' | 'weight' | 'family'>;

/**
 * Набор ABA на Golos Text (№203). Кегли и интерлиньяжи детских ролей прежние — слот инструкции 72 и строки
 * 56 рассчитаны под них (`abaInstruction`); меняются семейство и вес: заголовок 700, инструкция и кнопки 600,
 * подпись на листе 500. Взрослые роли ABA берутся из `parentTypography` (они уже на Golos).
 */
export const abaTypography = {
  /** Экран конца, первый экран. Кегль Title 28/36. */
  title: { size: typography.title.size, lineHeight: typography.title.lineHeight, weight: '700', family: 'Golos Text' },
  /** Инструкция пробы, плашка, детские кнопки с подписью, кадр «свёрнуто». Кегль Subtitle 22/30. */
  subtitle: { size: typography.subtitle.size, lineHeight: typography.subtitle.lineHeight, weight: '600', family: 'Golos Text' },
  /** Подпись на листе взрослого (`waitQuiet`): одна строка 14/20. */
  sheetCaption: { size: 14, lineHeight: 20, weight: '500', family: 'Golos Text' },
  /**
   * Названия кнопок панели взрослого: Golos 500 13/18. «Сопротивляется» в Golos шире Nunito: при 14 pt и ×1.2×0.86 не
   * входит в слот 126 − 2 × 4 даже в весе 500 (117.9 > 115.1) — кегль 13 (109.5), вес 500 (№203, риск ж(2) спецификации).
   */
  panelLabel: { size: 13, lineHeight: 18, weight: '500', family: 'Golos Text' },
} as const satisfies Record<string, AbaTypeStyle>;

/** Вес детской роли (Nunito) → вес Golos в ABA: 800 → 700 (заголовок), 700 → 600 (инструкция, кнопки). */
const ABA_GOLOS_WEIGHT: Record<TypeStyle['weight'], TypeStyle['weight']> = { '400': '400', '500': '500', '600': '600', '700': '600', '800': '700' };

/**
 * Стиль текста ABA для любой роли: роль Golos — как есть; детская роль Nunito (`typography.subtitle` / `title` в
 * разметке экранов) — тот же кегль и интерлиньяж на Golos с весом по `ABA_GOLOS_WEIGHT`. Так экраны ABA получают
 * новый шрифт через `AbaText`, без правок разметки; урок и `glyphFit` остаются на Nunito.
 */
export function abaTypeFor(type: AbaTypeStyle): AbaTypeStyle {
  if (type.family === 'Golos Text') return type;
  return { size: type.size, lineHeight: type.lineHeight, weight: ABA_GOLOS_WEIGHT[type.weight], family: 'Golos Text' };
}

/**
 * Контур плиты стимула. Спокойный режим понижает `stroke.base` 3 → 2, но у плиты
 * контур — единственная граница с фоном (1.09:1 по заливке), поэтому он не
 * понижается никогда.
 */
export const ABA_STIMULUS_STROKE = 3;

/**
 * Штрих метки подсказки — открытого шеврона L1 (и контура треугольника L2–L3), 32 pt (раунд 5, М7).
 * **3 во всех режимах**: calm понижает `stroke.base` 3 → 2, но открытый шеврон — линия без заливки, и
 * при 2 pt на 32 он тает до «галочки» и теряет вес рядом с контуром плиты 3; уровень подсказки не
 * должен зависеть от режима (ABA.md, таблица уровней: «штрих 3 pt»).
 */
export const ABA_PROMPT_MARK_STROKE = 3;

/**
 * Экран пробы сверху вниз, pt. Полоса подсказки резервируется **всегда**, даже
 * когда подсказки нет: если стимул при подсказке смещается, ребёнок выучивает
 * смещение, а не стимул.
 */
export const abaLayout = {
  /**
   * Полоса 68: слева выход 60 (+ подушка 4), справа детская карточка «перерыв» 64 (+ подушка
   * 4 = 68) — постоянное место (Р7). **Счётчика проб ребёнку нет** (I-3, В7 методиста: «Проба 3
   * из 10» превращается в срок, и к концу блока растёт протест; о длине блока говорит доска
   * жетонов). Центр полосы в сессии пуст; в прогоне рутины там точки звеньев (`abaRoutine.run`).
   */
  topBar: 68,
  tokenBoard: 48,
  gapAfterBoard: 32,
  /** Две строки инструкции зарезервированы всегда. */
  instruction: 72,
  hintBand: 40,
  /** Плита стимула 240×240 — без подушки: стимул не кнопка. */
  stimulus: 240,
  /** Панель взрослого крупного тира: 8 + 56 + 12 + 56 + 8 (Р6, У3), см. `abaAdultPanelTier`. */
  adultPanel: 140,
  /** Зазор между плитами, если их несколько. */
  plateGap: 24,
  /** Карточка «перерыв» 64×64: ≥ 60 и с запасом под подушку в полосе 68. */
  breakCard: 64,
} as const;

export type AbaLayoutSpec = { readonly [K in keyof typeof abaLayout]: number };

/**
 * Средний тир (iPhone SE, 667; окно ≥ 592 без запаса): зазор после доски 16, плита 200,
 * панель 124 (кнопки 48, зазор рядов 12). Плита постоянна на сессии — тир выбирается один
 * раз (`abaWindowPolicy`), а не от пробы к пробе: ребёнок выучил бы размер, а не стимул.
 */
export const abaLayoutCompact = { ...abaLayout, gapAfterBoard: 16, stimulus: 200, adultPanel: 124 } as const;

/**
 * Малый тир (360×640 с трёхкнопочной навигацией, доступно 568): зазор 8, плита 176, панель та же
 * 124, что в среднем (зазор рядов 12: «Сопротивляется» над «Отказ» не путаются тапом). Полосу
 * подсказки 40 и цели 60 pt не трогаем: стимул не смещается, ребёнку по-прежнему попасть.
 * Высота 536; 568 − 536 = 32 ≥ 24.
 */
export const abaLayoutTight = { ...abaLayoutCompact, gapAfterBoard: 8, stimulus: 176 } as const;

export type AbaTier = 'roomy' | 'compact' | 'tight';

/** Раскладки тиров от крупного к малому. */
export const abaLayoutByTier: Record<AbaTier, AbaLayoutSpec> = {
  roomy: abaLayout,
  compact: abaLayoutCompact,
  tight: abaLayoutTight,
};

/** Мёртвая зона между плитой и панелью взрослого: свободное поле, без `hitSlop` вверх у панели. */
export const ABA_DEAD_ZONE_MIN = 24;
/**
 * Мёртвая зона крупного тира: промах ребёнка 4–6 лет ≈ 60 pt, поэтому где тир позволяет —
 * 32 (В1). Средний и малый держат минимум 24 и компенсируют блокировкой панели после тапа
 * ребёнка (`abaAdultPanel.childTapLockMs`).
 */
export const ABA_DEAD_ZONE_ROOMY = 32;
/** Мёртвая зона, ниже которой тир не выбирается, по тирам. */
export const abaDeadZoneMin: Record<AbaTier, number> = {
  roomy: ABA_DEAD_ZONE_ROOMY,
  compact: ABA_DEAD_ZONE_MIN,
  tight: ABA_DEAD_ZONE_MIN,
};
/**
 * Запас под то, что `abaLayoutHeight` не знает (жестовая полоса, вырезы, поля экрана).
 * Плавный, без скачка на границе: `max(0, 24 − insetBottom × 1.5)` — 24 при нижней safe area 0,
 * 12 при 8, 1.5 при 15, 0 с 16. Нижняя safe area уже вычтена из доступной высоты, поэтому
 * запас убывает вместе с ней, а не считается дважды.
 */
export const ABA_SAFE_RESERVE = 24;
export const ABA_RESERVE_INSET_BOTTOM = 16;
export const ABA_RESERVE_SLOPE = ABA_SAFE_RESERVE / ABA_RESERVE_INSET_BOTTOM; // 1.5

/** Высота блоков экрана пробы сверху вниз (без свободного поля). */
export function abaLayoutHeight(l: AbaLayoutSpec): number {
  return l.topBar + l.tokenBoard + l.gapAfterBoard + l.instruction + l.hintBand + l.stimulus + l.adultPanel;
}

/** Запас, который нужно вычесть из доступной высоты при данной нижней safe area. */
export function abaReserve(insetBottom: number): number {
  return Math.max(0, ABA_SAFE_RESERVE - insetBottom * ABA_RESERVE_SLOPE);
}

/**
 * Доступная высота = высота **корневого контейнера экрана внутри safe area**, снятая `onLayout`
 * (В-4). Не `useWindowDimensions().height − insets`: на Android edge-to-edge (SDK 54) окно уже
 * включает системные панели, а в прежнем режиме — не включает, и вычитание insets задваивается
 * (360×640: 544 вместо 568). `onLayout` даёт то, что реально осталось, в обоих режимах.
 * Дробные значения округляются вниз.
 */
export function abaAvailableHeight(rootLayoutHeight: number): number {
  return Math.floor(rootLayoutHeight);
}

/**
 * Минимальная доступная высота (окно минус верхняя и нижняя safe area), при которой ABA включается.
 *
 * ИЗВЕСТНЫЙ РИСК (V-5): 360×640 с тремя кнопками навигации даёт 568 при пороге 560 — запас
 * **8 pt**. Любая потеря ≥ 9 pt (более высокая строка состояния, режим с крупной системной
 * шапкой, обрезанный вырез) переводит такое устройство с малого тира на экран «слишком мал».
 * Запас не увеличен намеренно: плита 176 и полоса подсказки 40 уже минимальны, дальше стимул
 * перестаёт читаться. Страховка — не размер, а проверка на корне 2.6 (отказ до выбора ребёнка)
 * и пауза при сжатии в сессии.
 */
export function abaMinAvailableHeight(insetBottom: number): number {
  return abaLayoutHeight(abaLayoutTight) + ABA_DEAD_ZONE_MIN + abaReserve(insetBottom);
}
/** Без запаса (нижняя safe area ≥ 16): 560. Без нижней safe area (полный запас 24): 584. */
export const ABA_MIN_AVAILABLE_HEIGHT = abaMinAvailableHeight(ABA_RESERVE_INSET_BOTTOM);

/**
 * Тир по доступной высоте (`abaAvailableHeight`: корневой контейнер внутри safe area) и нижней safe
 * area. Берётся самый крупный тир, у которого остаётся мёртвая зона не меньше своей нормы
 * сверх запаса; ни один не подходит — `null`: режим на этом окне не включается.
 */
export function abaTierFor(availableHeight: number, insetBottom: number): AbaTier | null {
  const room = availableHeight - abaReserve(insetBottom);
  for (const tier of ['roomy', 'compact', 'tight'] as const) {
    if (room - abaLayoutHeight(abaLayoutByTier[tier]) >= abaDeadZoneMin[tier]) return tier;
  }
  return null;
}

export function abaLayoutFor(availableHeight: number, insetBottom: number): AbaLayoutSpec | null {
  const tier = abaTierFor(availableHeight, insetBottom);
  return tier ? abaLayoutByTier[tier] : null;
}

/** Фактическая мёртвая зона между плитой и панелью (без вычета запаса). */
export function abaDeadZone(tier: AbaTier, availableHeight: number): number {
  return availableHeight - abaLayoutHeight(abaLayoutByTier[tier]);
}

/**
 * Политика окна — **запрет с причиной** (решение №100, Г9; пересмотр №97 «только
 * предупреждение»: при нём `abaTierFor` давал `null` и показывать пробу было нечем). Тир
 * выбирается **один раз на сессию**, плиты на лету не пересчитываются. Три шага:
 *
 * 1. Родительский экран при включении режима — мягкая **оценка** «возможно, экрану мало места»,
 *    кнопка включения НЕ блокируется (`parentScreenBlocks: false`): оценка по размеру окна на
 *    родительском экране — не приговор.
 * 2. Окончательная проверка — **на корне первого экрана ABA** (2.6, выбор «со взрослым / сам»;
 *    V-5, Г9) по `onLayout`: `abaTierFor` даёт `null` → дальше экрана 2.6 ребёнок не идёт,
 *    взрослому — экран «слишком мал для режима» с двумя кнопками высотой 56: «Обычные уроки» и
 *    «Назад». Прежняя проверка «при старте пробы» срабатывала, когда ребёнок уже выбрал
 *    подкрепитель и нажал «Начать», — отказ после его выбора. Текст причины — без чисел.
 *    `onLayout` слушает и дальше: окно выросло — экран сам пропускает дальше, без кнопки.
 *    «Обычные уроки» — разовый переход, режим в профиле не меняется и не записывается.
 * 3. Сжатие окна в сессии (мультиоконность, поворот, складной экран) — **пауза**: плита и доска
 *    скрыты, проба в работе **не пишется и предъявляется заново с SD** (№155: домен исхода
 *    `interruptedBy: 'app'` не даёт), взрослому — карточка «верните размер окна», панель закреплена
 *    внизу над системной полосой; перестройки нет. В коде фазы 8 исполняется только `tierChosen`
 *    (тир фиксируется один раз на старте и при возобновлении); сама пауза при сжатии — открытый
 *    пункт REBUILD.md, решение владельца 2026-11-06.
 */
export const abaWindowPolicy = {
  tierChosen: 'once_per_session',
  parentScreen: 'soft_estimate',
  parentScreenBlocks: false,
  finalCheck: 'on_first_aba_screen',
  /** Корень первого экрана ABA (2.6), а не старт пробы: ребёнок ещё ничего не выбрал. */
  finalCheckScreen: 'config_choice',
  /** `onLayout` не отписывается после первого срабатывания: окно выросло — экран пропускает сам. */
  keepListening: true,
  passesOnGrow: 'auto',
  belowMin: 'block_with_reason',
  belowMinReason: 'screen_too_small',
  /** Причина без чисел: «Закройте второе окно или уменьшите размер экрана в настройках телефона». */
  belowMinReasonHasNumbers: false,
  belowMinButtons: ['regular_lessons', 'back'],
  /** «Обычные уроки» — разовый переход: режим профиля не меняется и не пишется. */
  regularLessons: { oneShot: true, writesMode: false },
  /** Кнопки экрана «слишком мал» — взрослые, но крупные: рука может быть с ребёнком на коленях. */
  belowMinButtonHeight: 56,
  /** Зазор между двумя кнопками: промах мимо «Назад» не должен попасть в «Обычные уроки». */
  belowMinButtonGap: 16,
  childSeesTrial: false,
  onWindowChange: 'pause',
  pause: {
    stimulusHidden: true,
    /** Свёрнутая или скрытая проба не пишется (№155): ни исхода, ни жетона. */
    trialRecorded: false,
    /** Та же проба предъявляется заново с SD — голова очереди не сдвигается. */
    requeue: 'same_trial',
    adultCard: 'restore_window_size',
    panelPinnedBottom: true,
    relayout: false,
  },
} as const;

/** Экран пробы — только портрет: в ландшафте телефон даёт ≈ 360 pt высоты, это ни один тир. */
export const ABA_ORIENTATION = 'portrait' as const;

/**
 * Зона стимула при выборе (`match`, сортировка): образец + зазор + ряд плит. Сумма равна
 * высоте плиты, поэтому экран с выбором не выше экрана с одной плитой. Три плиты в ряд:
 * 3 × 96 + 2 × 24 = 336, 3 × 88 + 2 × 24 = 312 и 3 × 72 + 2 × 24 = 264 — все ≤ 343 (SE).
 * Плиты ≥ 60 (`touch.min`) в каждом тире.
 */
export const abaChoiceZone = {
  regular: { sample: 120, choice: 96 },
  compact: { sample: 88, choice: 88 },
  tight: { sample: 80, choice: 72 },
} as const;

/**
 * Плиты `identify` (I-8, раунд 3; Д6, раунд 4): до трёх — один ряд плит `abaChoiceZone.*.choice` с зазором
 * `abaLayout.plateGap` 24; **четыре — сетка 2×2**, а не ряд из четырёх (4 × 96 + 3 × 24 = 456 > 343 на SE,
 * а 4 × 72 + 3 × 24 = 360 > 328 на 360×640 — в ряд не помещаются).
 *
 * Сетка 2×2 (Д6). Прежний зазор 24 не вмещал метку подсказки 32 (L1–L3) над нижним рядом. Теперь:
 * - зазор **40 по обеим осям** (`rowGapForFour`, `colGapForFour`; условие `child-ux-specialist`: по
 *   горизонтали 24 — промах пальца 5–6 лет попадает в соседнюю плиту);
 * - плита `plateForFour` 96 / 80 / 68 по тирам 640 / 568 / 536 (все ≥ `touch.min` 60): два ряда
 *   2 × 96 + 40 = 232 ≤ 240, 2 × 80 + 40 = 200 ≤ 200, 2 × 68 + 40 = 176 ≤ 176 — блок не выше плиты стимула
 *   своего тира, остальные блоки экрана не сдвигаются; по ширине 232 / 200 / 176 ≤ 328 (контент экрана 360).
 *   Плита четырёх мельче плиты трёх в среднем и малом тире — размер постоянен в пределах цели (набор
 *   вариантов у цели один), поэтому размер не становится признаком пробы;
 * - метка подсказки **асимметрична**: `markGapToOwn` 2 до своей плиты, `markGapToOther` 6 до чужой —
 *   2 + 32 + 6 = 40 ровно в зазор между рядами; у верхнего ряда та же геометрия в полосе подсказки 40
 *   (6 до инструкции, 32 метка, 2 до плиты). Близость к своей плите (2 против 6) и центровка по её
 *   ширине говорят, к какой плите метка относится;
 * - **касание метки = касание её плиты** (`markTap: 'own_plate'`): ответ записывается как выбор этой
 *   плиты. Принято владельцем 2026-10-19 по рекомендации `child-ux-specialist`;
 *   **подтвердить у методиста (вопрос 8)** — вместе с обрезкой зоны ниже.
 * - **зона нажатия метки обрезана сверху** (второй цикл UX): рисунок 2 / 32 / 6 не меняется, но в зону
 *   плиты входят только `markGapToOwn` 2 + `markHitHeight` 22 = 24 pt над плитой (по ширине плиты);
 *   верхние 10 pt метки и 6 pt до чужой плиты — **мёртвая полоса** `markDeadBand` 16 = `touch.gap`,
 *   касание в ней ничего не выбирает. Иначе зона нижней плиты с меткой подходила бы к верхней плите на
 *   6 pt, и промах пальца 5–6 лет засчитывался бы как выбор соседней (нижней) плиты. При показанной
 *   метке зазор между зонами нажатия в 2×2 — 16 по вертикали и 40 по горизонтали.
 * - **верхние 10 pt метки не молчат** (раунд 5, UX ВАЖНО 2; `markDeadBandTap`): касание рисунка метки
 *   в мёртвой полосе ничего не выбирает, но метка сжимается 0.94 до отпускания (как неактивная плита) —
 *   без звука, без записи, без влияния на окно ответа. **Переспросить у методиста (вопрос 8)** вместе с
 *   обрезкой. Касание в 6 pt между меткой и чужой плитой — обычное касание мимо.
 *   Запасной вариант «четыре плиты только в крупном тире» отклонён UX и не используется.
 * Порядок плит перемешан, как в ряду; верная не выделена цветом (L1–L3 — по `promptVisual.identify`).
 */
export const abaIdentifyGrid = {
  maxInRow: 3,
  fourLayout: 'grid_2x2',
  columnsForFour: 2,
  plateForFour: { roomy: 96, compact: 80, tight: 68 } as Readonly<Record<AbaTier, number>>,
  rowGapForFour: 40,
  colGapForFour: 40,
  markGapToOwn: 2,
  markGapToOther: 6,
  markTap: 'own_plate',
  /** Часть метки, входящая в зону нажатия своей плиты (от низа метки вверх), pt. */
  markHitHeight: 22,
  /** Мёртвая полоса между зоной метки и чужой плитой, pt (= `touch.gap`). */
  markDeadBand: 16,
  /** Верх рисунка метки, попадающий в мёртвую полосу: 32 − `markHitHeight` 22 = 10 pt. */
  markDeadTop: 10,
  /** Отклик касания верха метки в мёртвой полосе: сжатие самой метки, не выбор (раунд 5, UX 2). */
  markDeadBandTap: {
    target: 'mark',
    scale: 0.94,
    durationMs: motion.press,
    heldUntil: 'touch_up',
    sound: false,
    records: false,
    affectsResponseWindow: false,
  },
  /** Ширина контента самого узкого экрана: 360 − 2 × 16 (`abaControls.edgeInset`). */
  minContentWidth: 328,
} as const;

const IDENTIFY_PLATE: Record<AbaTier, number> = {
  roomy: abaChoiceZone.regular.choice,
  compact: abaChoiceZone.compact.choice,
  tight: abaChoiceZone.tight.choice,
};

/** Сторона плиты `identify` при `count` плитах (2–4) в тире, pt. */
export function abaIdentifyPlate(tier: AbaTier, count: number): number {
  return count > abaIdentifyGrid.maxInRow ? abaIdentifyGrid.plateForFour[tier] : IDENTIFY_PLATE[tier];
}

/** Высота блока плит `identify` для `count` плит (2–4) в тире, pt. */
export function abaIdentifyHeight(tier: AbaTier, count: number): number {
  if (count > abaIdentifyGrid.maxInRow) {
    const rows = Math.ceil(count / abaIdentifyGrid.columnsForFour);
    return rows * abaIdentifyGrid.plateForFour[tier] + (rows - 1) * abaIdentifyGrid.rowGapForFour;
  }
  return IDENTIFY_PLATE[tier];
}

/** Управление: выход с удержанием, повтор, карточка «перерыв». */
export const abaControls = {
  exitSize: 60,
  /**
   * Удержание выхода. Первые `exitHoldIdleMs` — без отклика (случайное касание ничего не
   * показывает), затем кольцо; отпустил — отмена. 800 мс было слишком мало для взрослого,
   * 1500 — ребёнок до конца не удержит (`child-ux-specialist`, Р6).
   */
  exitHoldMs: 1500,
  exitHoldIdleMs: 300,
  /** Пауза взрослого (2026-12-08) — та же кнопка удержанием, справа от выхода через этот зазор. */
  pauseGap: 24,
  /**
   * Один выход на экран сессии (Ц4, итог проверок, огр. 9): удержание идёт от первого касания через смены кадра
   * «проба → плашка → обмен → доступ», 1500 — от исходного касания; на кадре без выхода (конец) снимается молча.
   */
  exitPersistsAcrossFrames: true,
  replaySize: 60,
  /**
   * Кнопка повтора инструкции (Ц2.1, Ц2.14 п. 9): в зарезервированном месте строки инструкции справа,
   * белая, контур `ABA_CONTROL_STROKE` `controlInk`, подушка как у детской кнопки; глиф `ui-replay` 32 `ink`.
   * Рисуется, **только если у шага есть файл голоса** и звук включён; иначе место пустое, раскладка та же.
   * Что делает тап во время фразы и как повтор пишется — пункт 3 проверки цикла 2, к экрану и домену.
   */
  replayGlyph: 'ui-replay',
  replayIconSize: 32,
  replayOnlyWithVoiceFile: true,
  adultButton: 48,
  /** Детская карточка «перерыв» (assent, ABA.md, «Согласие ребёнка»): правый край верхней полосы. */
  breakSize: 64,
  /** От плит стимула и вариантов не ближе. */
  breakMinGapToPlate: 48,
  /** От кнопки повтора не ближе. */
  breakMinGapToReplay: 24,
  /**
   * Поле справа от карточки «перерыв»: жест «назад» Android забирает край экрана. Тот же
   * отступ слева у выхода — полоса симметрична. «Перерыв» — `accessibilityLabel`
   * (через `t()`); карточку обучают настоящим перерывом 15–20 с (`abaBreak`, SCREENS.md 8.1).
   */
  edgeInset: 16,
  /**
   * Короткий тап по выходу (отпустил раньше `exitHoldMs`) — тихая подсказка «держите»: статичная
   * иконка «палец + кольцо» рядом с кнопкой на `exitHintMs`, без движения и звука (так же в
   * calm и reduce motion). Тап по выходу не выходит. Для скринридера и переключателей выход
   * доступен как `accessibilityAction` — удержание им не нужно.
   */
  exitTapHint: { icon: 'fingerRing', durationMs: 1200, animated: false },
  exitAccessibilityAction: true,
} as const;

/** Инструкция экрана пробы: кегль Subtitle (30 межстрочный) ×1.2 × 2 строки = 72 — ровно её слот. */
export const abaInstruction = { maxFontSizeMultiplier: 1.2, lines: 2, lineHeight: typography.subtitle.lineHeight } as const;

/** Контур детской кнопки в ABA не понижается в calm: на плите и рядом с ней он несёт границу. */
export const ABA_CONTROL_STROKE = 3;

/**
 * Размеры панели по тирам (Р6, В3, У3): `padding + button + rowGap + button + padding`.
 * Зазор рядов 12 во всех трёх тирах: «Сопротивляется» (ряд 1) стоит над «Отказ» (ряд 2) —
 * при 8 их можно было спутать тапом. Кнопка крупного тира 56, зазор колонок 12 — там хватает
 * высоты и ширины.
 */
export const abaAdultPanelTier: Record<
  AbaTier,
  { height: number; rowGap: number; colGap: number; buttonHeight: number }
> = {
  roomy: { height: 140, rowGap: 12, colGap: 12, buttonHeight: 56 },
  compact: { height: 124, rowGap: 12, colGap: 8, buttonHeight: 48 },
  tight: { height: 124, rowGap: 12, colGap: 8, buttonHeight: 48 },
};

/**
 * Панель взрослого (Р6). Два ряда внутри панели (`abaAdultPanelTier`). Ряд 1 — три слота с
 * весами `colWeights` (средняя шире: в ней «Почти» и «Сопротивляется»), ряд 2 — два равных
 * широких. Позиции **фиксированы**: скрытая «Почти» (цель оценивает устройство) — пустой слот;
 * вне окна ответа кнопки недоступны, но не исчезают; «Отказ» всегда в ряду 2 справа. Кнопки
 * окна ответа и карточки L4 делят слоты — на экране одновременно одна из групп.
 * `hitSlop` вверх — 0: между плитой и панелью мёртвая зона.
 */
export const abaAdultPanel = {
  padding: 8,
  slotsPerRow: [3, 2],
  colWeights: [1, 1.25, 1],
  hitSlopUp: 0,
  /** Подпись — родительский `caption` 14/20 (Golos Text 600, №203), до двух строк. */
  labelLines: 2,
  /**
   * Горизонтальное поле внутри кнопки (было 8): «Сопротивляется» в слоте 126 — ширина по TTF шрифта роли `caption`
   * (тест «подписи (ru) на экране шириной 360»; Nunito 700 давал 111 pt при 14, Golos 600 меряется там же); при ×1.2
   * iOS ужимает до `minimumFontScale`, Android — `adjustsFontSizeToFit` без нижней границы (проверить на устройстве, К2).
   */
  labelPadX: 4,
  /** Потолок системного шрифта: 2 строки × 20 × 1.2 = 48 — ровно кнопка, вертикальных полей нет. */
  maxFontSizeMultiplier: 1.2,
  /** Ужатие длинной подписи вместо третьей строки. */
  minimumFontScale: 0.86,
  /**
   * Тап ребёнка (по плите или мимо) ставит нажатия панели «в очередь» на это время. Честно о
   * границах (В-2): окно защищает только **вторую** часть цепочки «плита → панель» (ребёнок
   * тапнул, а следом рука взрослого попадает в панель). **Первую** — промах ладонью сразу по
   * кнопке панели — закрывают мёртвая зона и «взрослый вид» панели, не окно.
   */
  childTapLockMs: 400,
  /**
   * Правила окна (Г2, методист Б3, UX B-1). Окно открывается первым тапом ребёнка и **не
   * продлевается** серией; следующий тап после снятия открывает новое окно. Прежняя редакция
   * («тапы взрослого в окне гасятся без отклика», потолок серии 1000 мс) теряла «Отказ» и
   * «Сопротивляется» без следа: при протесте 4–6 тапов/с панель была закрыта почти непрерывно, а
   * взрослый не знал, что записи нет, и жал повторно. Теперь нажатие НЕ теряется:
   * - кнопка показывает «нажата» не позже `pressedStateMaxMs` (`adultTapFeedback: 'pressed_queued'`);
   * - действие применяется по снятии окна, не позже `applyAfterWindowMaxMs` после тапа ребёнка;
   * - `respondedAt` = момент касания взрослого (`touch_down`), а не момент применения;
   * - две кнопки в одном окне — применяется первая (`first_wins`), вторая гасится — **но не
   *   молча** (V-1): пока первая в состоянии «нажата», вторая НЕ показывает «нажата» и не
   *   вдавливается (`secondButtonPressed: false`), а первая остаётся видимо вдавленной до
   *   применения (`firstStaysPressedUntil: 'applied'`). Кнопки рядом через 8 pt, поэтому взрослый
   *   видит, какая из двух принята; ошибку поправляет «Исправить отметку»;
   * - `neverBlocked` — «Отказ» и «Сопротивляется» применяются сразу, как выход и «перерыв»;
   * - ошибочную кнопку страхует «Исправить отметку» (`undo`, 5 с).
   * После первой отметки обе группы кнопок недоступны до следующего окна ответа (двойное
   * нажатие).
   */
  childTapLock: {
    extendedBySeries: false,
    adultTapFeedback: 'pressed_queued',
    pressedStateMaxMs: 100,
    applyAfterWindowMaxMs: 400,
    respondedAt: 'touch_down',
    twoButtonsInWindow: 'first_wins',
    /** V-1: вторая кнопка окна ничего не показывает, но и не «съедает» вид первой. */
    secondButtonPressed: false,
    firstStaysPressedUntil: 'applied',
    neverBlocked: ['refusal', 'l4_resisted'] as readonly PanelButton[],
    lockAfterMark: true,
    triggeredByBreakOrExit: false,
    /**
     * V-2: «Отказ» и «Сопротивляется» против отложенной (стоящей в очереди) отметки. Они
     * **отменяют** её и показывают её снятой — кнопка отложенной отметки возвращается из «нажата»
     * в обычный вид, отметка не применяется и в журнал не пишется (применённой она не была).
     * Очередь привязана к `trialId` на момент касания вниз и сбрасывается при ЛЮБОМ переходе
     * фазы (следующая проба, обмен, конец сессии): отложенная отметка не переживает пробу и не
     * применяется к следующей.
     */
    pendingMark: {
      cancelledByNeverBlocked: true,
      cancelledShownAs: 'released',
      boundTo: 'trialId_at_touch_down',
      resetOnPhaseChange: true,
    },
  },
  /**
   * «Отказ» доступен всегда (V-3), и в окне защиты, и в фазе подкрепления, и пока висит «Исправить
   * отметку». В окне ответа — отказ пробы; вне пробы (подкрепление, переход, перерыв) —
   * `withdrawAssent` (ABA.md, «Согласие ребёнка»). Слот не меняется никогда: ряд 2, правый.
   * Вытеснить «Отказ» может только то, что стоит в его слоте, а в его слоте не стоит ничего.
   */
  refusal: {
    alwaysAvailable: true,
    inAnswerWindow: 'trial_refusal',
    outsideTrial: 'withdraw_assent',
    slot: { row: 1, col: 1 },
    displacedByUndo: false,
  },
  /**
   * «Исправить последнюю отметку» (В-1). Живёт не дольше 5 с **и не дольше фазы подкрепления**:
   * открытие следующего окна ответа немедленно возвращает ряд 2 («Была подсказка» + «Отказ»),
   * отмена исчезает, а не вытесняет. Кнопка — в **левом слоте** ряда 2 (место «Была подсказка»),
   * не на всю ширину; правый слот («Отказ») остаётся в своём слоте и **доступным** (V-3: прежняя
   * редакция делала его недоступным до следующего окна, и протест после отметки нельзя было
   * записать), поэтому позиция «Отказ» с позицией отмены не пересекается. Один уровень: после тапа
   * кнопка исчезает, повтор ничего не стирает. Процедура отмены — ABA.md «Отмена отметки и
   * карточка «перерыв»» (№99): журнал только дописывается, жетон не отнимается, окно закрывается
   * с началом следующего SD.
   *
   * Цикл 2 (Ц2.6.3, Ц2.14 п. 4; правило 1 методиста): окно домена `windowMs` = `UNDO_WINDOW_MS` 5000, но
   * **кнопка видна только t 0–4000 от `markedAt`** (`visibleUntilMs` = уход плашки) — в межпробной паузе её
   * нет, и отмена, добавляющая жетон, в паузу не попадает. Нажали — кнопка исчезает сразу, слот пуст до
   * следующего SD, соседи не сдвигаются; кадр не перерисовывается (`redrawFrame: false`): плашка доигрывает,
   * снятый отменой жетон (`tokenKept`) остаётся на доске. Жетон, добавленный отменой (`tokenAdded`), — короткое
   * падение в ячейку **полосы** (`motion.quick`, в calm появление на месте) со звуком `token` при
   * приземлении, плашка задним числом не рисуется; следующий SD — `abaNextSdAt`.
   * Где оценивает касание (`scoredBy: 'device_tap'`, `match` — №159) отмены нет вовсе (`canUndo` → false):
   * кнопка не рисуется (`shownFor: 'adult_scored'`).
   */
  undo: {
    windowMs: 5000,
    row: 1,
    col: 0,
    span: 'slot',
    levels: 1,
    endsWith: 'reinforcement_phase',
    visibleUntilMs: 4000,
    hideOnPress: true,
    slotAfterPress: 'empty_until_next_sd',
    redrawFrame: false,
    shownFor: 'adult_scored',
    tokenAddedDrop: {
      target: 'strip_cell',
      durationMs: motion.quick,
      calm: 'appear_in_place',
      sound: 'token_on_landing',
      gapToNextSdMs: 1000,
      overlay: false,
    },
  },
  /**
   * Панель цели, которую оценивает касание ребёнка (`scoredBy: 'device_tap'`, `match`; №159, методист по
   * Ц2.16 п. 4). В окне ответа — только «Была подсказка» и «Отказ» **на своих местах ряда 2**; ряд 1 пуст
   * (фон полосы, кнопки не перекладываются наверх — позиции постоянны для всех целей). «Сопротивляется» —
   * только на карточке L4 (`l4_resisted`), в окне ответа её слот пуст; «Исправить отметку» нет. Таблица Ц2.2
   * цикла 2 в этой части устарела.
   */
  deviceTap: {
    answerWindow: ['adult_prompted', 'refusal'] as readonly PanelButton[],
    firstRow: 'empty',
    resistedInAnswerWindow: false,
    undo: false,
  },
} as const;

/** Слот кнопки: ряд 0 или 1, колонка в ряду. `undo` — не кнопка окна ответа, но делит слот ряда 2. */
export const abaAdultPanelSlot: Record<PanelButton | 'undo', { row: 0 | 1; col: 0 | 1 | 2 }> = {
  undo: { row: 1, col: 0 },
  correct: { row: 0, col: 0 },
  approximation: { row: 0, col: 1 },
  incorrect: { row: 0, col: 2 },
  adult_prompted: { row: 1, col: 0 },
  refusal: { row: 1, col: 1 },
  // карточка L4 (после провала на модели): L4 в первом ряду, «звено сам» на месте «Была подсказка»
  l4_done: { row: 0, col: 0 },
  l4_resisted: { row: 0, col: 1 },
  l4_skipped: { row: 0, col: 2 },
  adult_completed: { row: 1, col: 0 },
};

/** Группы кнопок, которые бывают на панели вместе: слоты внутри группы не пересекаются. */
export const abaAdultPanelStages = {
  answerWindow: ['correct', 'approximation', 'incorrect', 'adult_prompted', 'refusal'],
  l4Card: ['l4_done', 'l4_resisted', 'l4_skipped', 'adult_completed', 'refusal'],
} as const satisfies Record<string, readonly PanelButton[]>;

/**
 * Фаза подкрепления: на панели только отмена, во времени не пересекается с окном ответа
 * (делит с «Была подсказка» слот, но не существует одновременно с ним).
 */
export const abaAdultPanelUndoStage = ['undo'] as const;

/**
 * Доска жетонов. **Жетоны не интерактивны**, поэтому правило `touch.min` 60 pt к
 * ним не применяется — это зафиксировано здесь, чтобы размер не отметили как дефект.
 *
 * **Жетоны плоские** (решения №10, №69; `cushionByRole.abaToken` в `tokens.ts`): подушка
 * значит «нажми меня», а жетон не нажимается — с подушкой ребёнок тыкал бы в доску
 * вместо стимула. Calm понижает общий контур 3 → 2, но контур жетона остаётся 3:
 * у пустого слота он — пунктир, и тоньше 3 pt пунктир на 32 pt перестаёт читаться.
 */
export const abaTokenBoard = {
  interactive: false,
  /** Рекомендуемый размер в полосе пробы: на 390 pt помещается пять. */
  size: 48,
  /** Предел ряда — восемь по 32 pt. */
  minSize: 32,
  maxPerRow: 8,
  /** Зазор между ячейками. */
  gap: 8,
  /** Крупная доска (экран подкрепления): ячейка не больше. */
  largeMax: 64,
  stroke: 3,
} as const;

/** Силуэт подкрепителя «работаю за…» слева от доски в полосе пробы и зазор до доски. */
export const ABA_STRIP_SILHOUETTE = 40;
export const ABA_STRIP_SILHOUETTE_GAP = 8;

/**
 * Ячейка доски в полосе пробы (У-1). Для пяти ячеек и меньше — всегда 48: силуэт 40 + зазор 8 +
 * 5 × 48 + 4 × 8 = 320 ≤ 328 (ширина контента на 360); с полями 2 × 16 — 352 ≤ 360 (прежнее сужение
 * до 44 при ≤ 360 было лишним: 320 из 328 уже помещаются). Сужение включается только при `n > 5`: ячейка
 * `floor((W − 40 − 8 − (n − 1)·8)/n)`, `W` — ширина контента (экран − 2×16), не меньше
 * `minSize`. Восемь ячеек вместе с силуэтом на экране 360 не помещаются (8 × 32 + 56 + 48 = 360 >
 * 328) — вопрос раскладке, пока досок на 8 в полосе нет.
 */
export function abaStripCell(screenWidth: number, n = 5): number {
  if (n <= 5) return abaTokenBoard.size;
  const contentW = screenWidth - abaControls.edgeInset * 2;
  const fit = Math.floor(
    (contentW - ABA_STRIP_SILHOUETTE - ABA_STRIP_SILHOUETTE_GAP - (n - 1) * abaTokenBoard.gap) / n,
  );
  return Math.max(abaTokenBoard.minSize, Math.min(abaTokenBoard.size, fit));
}

/**
 * Ячейка крупной доски (экран подкрепления, перерыв, выбор подкрепителя) для `n` ячеек в ряд
 * (Г8): `min(64, 4·floor((inner − (n − 1)·8)/(4n)))`, где `inner` — ширина контента (экран
 * минус 2×16), кратно 4. Для пяти ячеек это `min(64, 4·floor((inner − 32)/20))`: 64 на 390, 60 на
 * 375, 56 на 360. Прежние 5 × 64 + 4 × 8 = 352 не помещались в 328 (экран 360).
 */
export function abaBoardCell(inner: number, n = 5): number {
  const gaps = (n - 1) * abaTokenBoard.gap;
  return Math.min(abaTokenBoard.largeMax, 4 * Math.floor((inner - gaps) / (4 * n)));
}

/**
 * Карточка выбора подкрепителя (экран 2.3, Г8): три карточки — две в ряд, одна под ними.
 * Сторона квадрата — `min(160, floor((W − 16)/2), floor((H − 72 − 48 − 88 − 64 − 16 − 8)/2))`,
 * где `W` — ширина контента (экран минус 2×16), `H` — доступная высота экрана; 72 инструкция, 48
 * доска, 88 кнопка, 64 — четыре зазора по 16, 16 — зазор между рядами карточек, 8 — запас (У-7:
 * на 360×640 с тремя кнопками без запаса 2 × 140 + 288 = 568 = H, ноль; теперь 136 и запас 8).
 * Прежние 160×160 давали 2 × 160 + 16 = 336 > 328 и не помещались на экране 360.
 */
export const abaReinforcerCard = {
  max: 160,
  gap: 16,
  /** Запас по высоте: экран не должен упираться в нижний край ровно. */
  heightReserve: 8,
  /** Вертикальные блоки экрана, pt: инструкция + доска + кнопка + четыре зазора + зазор между рядами + запас. */
  reservedHeight: 72 + 48 + 88 + 64 + 16 + 8,
} as const;

export function abaReinforcerCardSize(contentWidth: number, availableHeight: number): number {
  return Math.min(
    abaReinforcerCard.max,
    Math.floor((contentWidth - abaReinforcerCard.gap) / 2),
    Math.floor((availableHeight - abaReinforcerCard.reservedHeight) / 2),
  );
}

/**
 * Лицо карточки награды («Тихий кабинет» №203, шаг 8; размер — по-прежнему `abaReinforcerCardSize`). Белая карточка
 * с контуром 3 и бортом `controlLip`, внутри — окно сцены `rewardWindow` и подпись названием **в одну строку**
 * (не входит — ужатие до 0.86, второй строки нет). Поля считаются от контура «выбрано» `stroke.bold`: контур 3 → 6
 * растёт внутрь, а окно и подпись стоят по центру и не сдвигаются. Радиус окна — вложенный: `radii.lg` − 6 − 4 = 18.
 * Выбранная — три признака без цвета: контур 6, борта нет и карточка опущена на высоту борта («нажата»), галочка в
 * кружке 32 чернилами в правом верхнем углу (белая галочка на `controlInk` — 14.71:1). Соседи без прозрачности.
 */
export const abaReinforcerCardFace = {
  /** Поле от контура 6 до окна и подписи. */
  inset: 4,
  windowRadius: radii.lg - stroke.bold - 4,
  /** Строка подписи 20 × потолок масштаба 1.2. */
  labelSlot: 24,
  labelMax: 1.2,
  labelMinScale: 0.86,
  /** Поле картинки внутри окна: картинка = меньшая сторона окна − 2 × 8. */
  artPad: 8,
  check: { size: 32, ring: 2, glyph: 18, inset: 4 },
  /** Сдвиг выбранной вниз — на высоту борта, который у неё пропадает. */
  selectedDrop: abaControlLip.height,
  selectedDropCalm: abaControlLip.calm,
} as const;

/** Окно сцены карточки награды по размеру карточки: ширина, высота и сторона картинки (`abaReinforcerCardFace`). */
export function abaReinforcerCardWindow(size: number): { width: number; height: number; art: number } {
  const f = abaReinforcerCardFace;
  const inner = size - 2 * stroke.bold - 2 * f.inset;
  const width = inner;
  const height = inner - f.labelSlot;
  return { width, height, art: Math.min(width, height) - 2 * f.artPad };
}

/**
 * Состояние ячейки доски. Пустой и заработанный различаются **тремя** признаками —
 * заливкой, контуром (пунктир / сплошной) и звездой; ни прозрачностью, ни рельефом: доска
 * плоская во всех состояниях (подушки нет ни у пустой, ни у заработанной; пустая «утоплена»
 * только цветом заливки). «Сам» и «с подсказкой» различает одна звезда — сплошная или
 * контурная. Обесцветьте доску — останутся контур и звезда.
 */
export type TokenCellStyle = {
  fill: 'slot' | 'earned';
  outline: 'dashed' | 'solid';
  star: 'none' | 'solid' | 'outline';
};

export const tokenCell: Record<'empty' | 'earnedIndependent' | 'earnedPrompted', TokenCellStyle> = {
  empty: { fill: 'slot', outline: 'dashed', star: 'none' },
  earnedIndependent: { fill: 'earned', outline: 'solid', star: 'solid' },
  earnedPrompted: { fill: 'earned', outline: 'solid', star: 'outline' },
};

/**
 * Уровни подсказки без цвета — по формату экрана выбора (Р5; домен — `promptVisualFor` в
 * `abaPrompting.ts`, токены обязаны ему соответствовать, это проверяет `abaTokens.test.ts`).
 * Каналы: форма метки и то, над чем она стоит, толщина контура верной плиты, какие плиты
 * активны, направляющая. Обесцветьте экран — уровни останутся различимы. **Движение уровень
 * не несёт**: пульс образца — только дополнение к метке, в calm и reduce motion его нет.
 *
 * Метка ставится **над** плитой: слева от крайней она уходит за край, а в зазор 24 pt
 * легибельную стрелку не поставить. В сетке 2×2 `identify` метка нижнего ряда стоит в зазоре
 * между рядами 40: 2 pt до своей плиты, 6 до чужой (`abaIdentifyGrid`); касание метки — касание
 * её плиты (подтвердить у методиста, вопрос 8).
 *
 * - `identify` — жест к верной плите и есть ответ (`highlightCorrect`): метка над верной с L1,
 *   контур 6 с L2, на L3 активна только она. Пунктирной направляющей нет (Г5): в полосе
 *   подсказки 40 от метки 32 до плиты остаётся ≈ 8 pt, на таком отрезке пунктир нечитаем, а L2
 *   и L3 различает число активных плит.
 * - `match` и сортировка — L1–L2 ответа не раскрывают: L1 — метка и пульс над образцом (над
 *   предметом у сортировки), верная не выделена; L2 — активны верная и один случайный
 *   дистрактор (у выбора из двух L2 нет), остальные неактивны; L3 — активна только верная,
 *   метки нет. Выделения верной плиты нет ни на каком уровне.
 * - `single` — одна плита (эхоика, подражание, действие, громкость; Г5): L0, L1 (открытый
 *   шеврон 32 над плитой), L3 (сплошной треугольник и контур 6). У эхоики и подражания L2 нет
 *   вообще (лестница L0 → L1 → L3, ABA.md); у действия и громкости экран L2 = экран L3, а L2 от
 *   L3 различают звук или анимация модели и панель взрослого (`promptVisualSingleLevel`).
 * - L4 на экране как L3 (`adultPhysical` меняет только панель взрослого).
 */
export type PromptVisual = {
  mark: 'none' | 'chevron_open' | 'triangle_solid';
  /** Над чем метка: над верной плитой (`identify`), образцом / предметом (`match`), единственной плитой (`single`). */
  markOn: 'none' | 'correct_choice' | 'source' | 'plate';
  markSize: number;
  /** Однократный пульс 1 → `PROMPT_PULSE.scale` → 1 при появлении метки; только `match`, L1. */
  pulse: boolean;
  /** Контур верной плиты; утолщается внутрь — габарит и зона нажатия не меняются. */
  plateStroke: number;
  /** Какие плиты выбора принимают нажатие; остальные — `inactiveChoice`. */
  activeChoices: 'all' | 'correct_and_one' | 'correct_only';
  /** Направляющей нет нигде (Г5): тип оставлен, чтобы тест ловил её возвращение. */
  guide: 'none';
};

const NO_PROMPT: PromptVisual = {
  mark: 'none',
  markOn: 'none',
  markSize: 0,
  pulse: false,
  plateStroke: ABA_STIMULUS_STROKE,
  activeChoices: 'all',
  guide: 'none',
};

export const promptVisual: {
  identify: Record<0 | 1 | 2 | 3, PromptVisual>;
  match: Record<0 | 1 | 2 | 3, PromptVisual>;
  /** Одна плита: уровня 2 в таблице нет (см. `promptVisualSingleLevel`). */
  single: Record<0 | 1 | 3, PromptVisual>;
} = {
  identify: {
    0: NO_PROMPT,
    1: { ...NO_PROMPT, mark: 'chevron_open', markOn: 'correct_choice', markSize: 32 },
    2: { ...NO_PROMPT, mark: 'triangle_solid', markOn: 'correct_choice', markSize: 32, plateStroke: 6 },
    3: {
      ...NO_PROMPT,
      mark: 'triangle_solid',
      markOn: 'correct_choice',
      markSize: 32,
      plateStroke: 6,
      activeChoices: 'correct_only',
    },
  },
  match: {
    0: NO_PROMPT,
    1: { ...NO_PROMPT, mark: 'chevron_open', markOn: 'source', markSize: 32, pulse: true },
    // №163: метка и пульс над образцом держатся и на L2–L3, пока образца не коснулись (подсказки накапливаются)
    2: { ...NO_PROMPT, mark: 'chevron_open', markOn: 'source', markSize: 32, pulse: true, activeChoices: 'correct_and_one' },
    3: { ...NO_PROMPT, mark: 'chevron_open', markOn: 'source', markSize: 32, pulse: true, activeChoices: 'correct_only' },
  },
  single: {
    0: NO_PROMPT,
    1: { ...NO_PROMPT, mark: 'chevron_open', markOn: 'plate', markSize: 32 },
    3: { ...NO_PROMPT, mark: 'triangle_solid', markOn: 'plate', markSize: 32, plateStroke: 6 },
  },
};

/**
 * Какой из трёх экранов одной плиты показывать на данном уровне подсказки. L2 (есть только у
 * стандартной лестницы: действие и громкость с инструкцией) выглядит как L3 — отличает его звук
 * или анимация модели и панель взрослого, не рисунок плиты; L4 на экране тоже как L3
 * (`adultPhysical` меняет панель). У эхоики и подражания L2 не бывает (лестница `imitative`).
 */
export function promptVisualSingleLevel(level: 0 | 1 | 2 | 3 | 4): 0 | 1 | 3 {
  if (level === 0) return 0;
  if (level === 1) return 1;
  return 3;
}

/**
 * Неактивная плита выбора: **приглушена, не скрыта** — позиции не меняются (перестройка сетки
 * сама была бы подсказкой местом). Тот же отклик у плит расписания рутины (2.8, V-10): они не
 * нажимаются, но ребёнок будет их трогать. Штриховка 45° цветом **`inactiveHatch`** `#B5A08C` (Ц2.5,
 * UX «важно» 7): к плите **2.51 / 2.04** — видна, но не «звенит»; контур плиты и предмета `#2A1A12` к ней
 * 6.67. Цикл 1 брал `plateOutline` (Г6: 16.73 / 13.60) с шагом 8 — частая высококонтрастная решётка, риск
 * pattern glare у детей с РАС, картинка под ней терялась. `ink` не годится по-прежнему: в тёмной схеме он
 * светлый `#FFF3E3`, к плите `#EDE7DC` ≈ 1.2:1. Слои (`layer`): плита → штриховка → **картинка поверх
 * целиком, без прозрачности** → контур 3; предмет штриховкой не перечёркивается, ответ не раскрыт (заштрихованы
 * все неактивные одинаково). Подушки нет, контур сплошной 3 (пунктир значит «пусто»), прозрачности нет.
 * Нажатие по ней ничего не делает (`reactsToTap`) и не пишется; экранному чтецу она не доступна. Но касание
 * не остаётся молчаливым (I-6): плита сжимается `tapPress` и возвращается — без звука и без записи.
 * Карточка «перерыв» в фазе последствия **не** штрихуется (№160, `abaConsequence.breakCard`).
 */
export const inactiveChoice = {
  pattern: 'hatched_45',
  hatchStroke: 2,
  /** Шаг 16 (Ц2.5; в цикле 1 — 8): реже решётка — меньше мелькания, картинка под ней читается. */
  hatchStep: 16,
  /** Calm: ещё реже — 24 (цикл 1 — 12); толщина штриха 2 остаётся. */
  hatchStepCalm: 24,
  /** Цвет штриховки — поле `AbaColors`, одно и то же в обеих схемах (`inactiveHatchColor`). */
  hatchColor: 'inactiveHatch',
  /** Штриховка лежит под картинкой (Ц2.5): плита → штриховка → картинка → контур. */
  layer: 'under_picture',
  cushion: false,
  /** Действия нет: ответ не принимается и не пишется. */
  reactsToTap: false,
  /**
   * Видимый отклик на касание, в calm тот же (V-9). Отдельный токен, а не `pressScale.wide`
   * 0.98: на плитах ≤ 100 pt 0.98 даёт ход края 1 pt (на 72 — 0.7 pt) — незаметно. 0.94 даёт
   * ≈ 2.9 pt на 96, 2.6 на 88, 2.2 на 72 (`inactiveTapTravel`), и ребёнок видит «услышано».
   * Сжатие держится **до отпускания** (раунд 5, как `selectedRepeatPress` урока): палец лежит на плите,
   * и сжатие на 90 мс с возвратом под пальцем не видно; возврат — за `durationMs` после отпускания.
   */
  tapPress: { scale: 0.94, durationMs: motion.press, heldUntil: 'touch_up', sound: false, records: false },
  hiddenFromScreenReader: true,
} as const;

/** Ход края плиты стороной `size` pt при отклике `inactiveChoice.tapPress`, pt. */
export function inactiveTapTravel(size: number): number {
  return (size * (1 - inactiveChoice.tapPress.scale)) / 2;
}

/** Цвет штриховки неактивной плиты в данной схеме — `inactiveHatch` (Ц2.5), один hex в обеих. */
export function inactiveHatchColor(scheme: Scheme): string {
  return abaColors[scheme][inactiveChoice.hatchColor];
}

/**
 * Пульс образца на L1 `match`: один раз, `motion.slow`. Масштабируется **образец** (120 / 88 / 80),
 * не плита зоны: 1.04 — до 2.4 pt за край образца, внутри зоны стимула, соседей и полосы подсказки
 * пульс не задевает.
 */
export const PROMPT_PULSE = { scale: 1.04, durationMs: motion.slow, count: 1 } as const;

/** Контур утолщается внутрь плиты: внешний габарит стимула не зависит от уровня. */
export const PLATE_STROKE_INSET = true;

/* ───────────────── перерыв: один экран для трёх инициаторов (Г3) ───────────────── */

/**
 * Экран перерыва (DESIGN_PROMPTS.md 2.4, 2.4а; SCREENS.md 8.1; ABA.md «Отмена отметки и карточка
 * «перерыв»»). Один экран на трёх инициаторов — карточка ребёнка, расписание, предложение
 * устройства. Обучение карточке — **настоящий перерыв** 15–20 с (№99), а не «касание без
 * награды»: касание без последствия гасит просьбу.
 *
 * Для карточки: без Boto, жетонов, доски, похвалы и выбора подкрепителя; иконка «две планки»
 * 120 в кольце-таймере 160 без чисел (в calm — шагами по 1 с), внизу кнопка «Вернуться» 88.
 * Приглашение вернуться — по окончании таймера и через 30 с: один тихий сигнал и статичный
 * контур 6, без пульса и эскалации; при выключенном звуке сигнал не слышен, поэтому к концу
 * таймера **убирается кольцо** (V-4а) — экран упрощается до иконки и кнопки; после второго приглашения и ещё 30 с без касания — конец
 * сессии нейтральным экраном (без Boto-прощания и «молодец»). Вне пробы и её последствия (доступ, обмен,
 * сам перерыв) карточка как просьба не принимается (№106); в фазе последствия — принимается и даёт перерыв
 * вместо следующего SD (№160, `abaConsequence.breakCard`).
 */
export const abaBreak = {
  initiators: ['child_card', 'adult', 'schedule', 'device_offer'],
  /** Обучающий перерыв по карточке (№99). */
  trainingSeconds: { min: 15, max: 20 },
  /** Касание карточки → экран перерыва. */
  reactionMaxMs: 300,
  /** Иконка «две планки» внутри кольца. */
  icon: 120,
  timerRing: 160,
  timerNumbers: false,
  /** Calm и reduce motion: заполнение шагами по 1 с, не плавной развёрткой. */
  timerCalmStepMs: 1000,
  returnButton: 88,
  /**
   * Значок «Вернуться» (V-4б). Стрелка нечитающему ребёнку не знакома (она значит «Дальше» на
   * других экранах и ни с чем в перерыве не связана) — снята. Вместо неё те же «две планки», что
   * в кольце и на карточке, но **контурные** 32: «перерыв» закончился — планки опустели. Взрослый
   * учит значок жестом на обучающем перерыве (возможности 1–3 карточки, ABA.md): показывает на
   * кнопку и сам касается. Значок «карта» не взят намеренно: на этом же экране у взрослого выход,
   * и две «карты» с разным смыслом спутались бы.
   */
  returnIcon: { glyph: 'pause_bars_outline', size: 32, replacesArrow: true },
  /**
   * К концу таймера кольцо убирается (V-4а): остаются иконка 120 и кнопка 88 с контуром 6. Место
   * кольца 160 зарезервировано — иконка и кнопка не сдвигаются; исчезает кольцо мгновенно, без
   * анимации, в calm и reduce motion так же. Ничто на экране не движется.
   */
  atTimerEnd: { ringHidden: true, iconStays: 120, buttonStays: 88, ringSlotReserved: true, animated: false },
  /**
   * Выход взрослого с экрана перерыва (V-4в): слева сверху, на привычном месте, как на пробе —
   * 60×60, удержание 1500 мс, первые 300 мс без отклика, короткий тап — тихая подсказка «держите».
   * Справа в полосе пусто: карточки «перерыв» здесь нет (№106).
   */
  adultExit: { size: 60, position: 'top_left', holdMs: 1500, idleMs: 300, sameAsTrial: true },
  /** Boto на экране перерыва: у карточки ребёнка слот пуст (место не занято). */
  botoSlot: { child_card: false, schedule: true, device_offer: true },
  childCardShows: { boto: false, tokens: false, praise: false, choice: false },
  invite: {
    atTimerEnd: true,
    repeatAfterMs: 30_000,
    signalsPerInvite: 1,
    /** Статичный контур вокруг «Вернуться»: толщина = `stroke.bold`. */
    contour: 6,
    pulse: false,
    escalation: false,
    invitesBeforeEnd: 2,
    endAfterLastInviteMs: 30_000,
    /**
     * Второе приглашение (Ц3.1): новое устойчивое состояние экрана без мигания — «две планки» 120 в центре из
     * сплошных становятся контурными (тот же значок, что на «Вернуться»), штрих 6 внутрь, габарит не меняется.
     * Контур 6 у «Вернуться» не снимается ни на миг: смена кадра, а не движение (calm и reduce motion — так же).
     */
    second: { change: 'icon_outline', iconGlyph: 'pause_bars_outline', iconStroke: stroke.bold, contourStays: true, blink: false },
  },
  /**
   * Касание значка 120 в центре (Ц3.1; ограничение 1 итога проверок): сжатие `tapPress` без звука и записи — с
   * начала перерыва, не только в контурном виде; зона — слот 160, роль `image`, рамки вокруг слота нет.
   */
  centerIconTap: { from: 'break_start', role: 'image', frame: false },
  /**
   * Обучающий перерыв ждёт взрослого бесконечно (№169) — подпись взрослому со второго приглашения (Ц3.9): в
   * полосе 68 справа от выхода, родительский `caption` `textMuted`, 2 строки, ×1.2; статично до «Вернуться». Смысл
   * — «подождите → покажите жестом без слов → нажмите сами» (физическая подсказка — только при `physicalPromptAllowed`).
   * Предел знаков — под две строки при ×1.2 (`localization-qa`): кириллица шире. Поле — 252 pt (328 − выход 60 − 16), шрифт —
   * Nunito 700 (этап F): ru 57 знаков на грани (вторая строка ≈ 251 из 252, `child-ux-specialist`); третья строка ужимается
   * без многоточия — проверить на устройстве (К2).
   */
  trainingWait: { adultCaption: true, from: 'second_invite', place: 'top_bar_right_of_exit', color: 'textMuted', lines: 2, maxFontSizeMultiplier: 1.2, maxChars: { ru: 57, en: 70 } },
  endScreen: { boto: false, farewell: false, praise: false },
  /** «Boto предлагает перерыв» между пробами (две пробы без активности в «Сам»). */
  offer: {
    boto: 88,
    card: 120,
    cardIcon: 64,
    nextButton: 88,
    minGapCardToNext: 48,
    gapBotoToCard: 24,
    /**
     * Нет касания 60 с (У-3): нейтральный конец сессии — тот же экран «Закончили на сегодня», что
     * после перерыва (`endScreen`), без Boto-прощания и «молодец». Автоперерыв не выбран: перерыв,
     * выданный за молчание, подкреплял бы молчание. Решение согласуется с ABA.md («Сам»: две пробы
     * без активности — предложение, три — конец); подтвердить должен методист.
     */
    idleEndMs: 60_000,
    idleEnd: 'neutral_end',
  },
  /**
   * Решение №106: вне пробы (переход, доступ, обмен, перерыв) карточка просьбой не принимается. Фаза
   * последствия пробы (плашка и остальные исходы) — исключение по №160: там просьба запоминается
   * (`abaConsequence.breakCard`).
   */
  outsideTrialCardAccepted: false,
  /**
   * Обмен у перерыва по инициатору (№161). По расписанию — **до** перерыва (методист, решение 16, 2026-11-18): полная
   * доска — обмен и доступ сразу, затем перерыв по плану (`exchangeBefore`). По просьбе ребёнка (карточка в пробе, между пробами, после
   * отказа) обмена нет: полная доска **ждёт** ближайшего перерыва по расписанию или конца сессии — на экране
   * перерыва доски нет (`childCardShows.tokens`), а по возвращении полоса показывает полную доску как есть,
   * статично, без намёка на обмен (ни пульса, ни контура, ни звука). Тихая пауза после «Отказ» (`adult`) и
   * перерыв, предложенный приложением после тихих проб (`device_offer`), — тоже без обмена (№170). Домен —
   * `breakExchanges` и `exchangeBeforeBreak` (`abaSession.ts`).
   */
  exchangeAfter: { child_card: false, adult: false, schedule: true, device_offer: false },
  /** Обмен по расписанию — до перерыва, а не после (решение 16). */
  exchangeBefore: true,
  fullBoardWaiting: { animated: false, cue: false, sound: false },
} as const;

/* ───────────────── calm в ABA (V10, I-4) ───────────────── */

/**
 * Calm на экране подкрепления: жетон появляется НА СВОЁМ МЕСТЕ без падения; плашка подкрепления
 * контурная (заливка фона, контур 3 цветом `reinforcement`, текст `ink`), а не залитая
 * фиолетовым — самая насыщенная площадь режима. Залитая площадь цвета подкрепления — не более
 * `maxFilledShare` экрана.
 */
export const abaCalm = {
  tokenArrival: 'in_place',
  reinforcementPanel: 'outline_only',
  panelStroke: 3,
  maxFilledShare: 0.25,
} as const;

/* ───────────────── последствие пробы, плашка, пауза (Ц2.6, №160) ───────────────── */

/**
 * Фаза последствия пробы (Ц2.6.1, UX «важно» 8). **Всё время — от `markedAt`** (запись пробы, после
 * `recordAbaTrial`), а не от `respondedAt`: ничего не рисуется до записи — показанный и не записанный жетон
 * — отъём. Цель `markedAt − respondedAt` ≤ 1 с. Одна фаза на все исходы (`token_praise`, `participation`,
 * `praise`, `neutral`, `listened`) — от `markedAt` до следующего SD.
 *
 * Карточка «перерыв» в фазе последствия **активна, без штриховки** (№160, пересматривает №106; штриховка
 * Ц2.6.2 и правило 4 методиста в этой части отменены): касание — просьба запоминается, перерыв даётся
 * вместо следующего SD (домен `requestBreakBetweenTrials`); плашка при этом доигрывает, ничего не обрывается.
 * `praise` / `listened` без жетона: плашки нет; видимая похвала — квадрат «принято» в центре полосы 68 (`abaVisiblePraise`,
 * решение 35), голос — в `praiseOnlyAtMs` (в calm голоса нет).
 */
export const abaConsequence = {
  timedFrom: 'markedAt',
  markedAfterRespondedTargetMs: 1000,
  drawnBeforeRecord: false,
  breakCard: { active: true, hatched: false, onTap: 'defer_break_to_next_sd', interruptsOverlay: false },
  praiseOnlyAtMs: 300,
} as const;

/**
 * Видимая похвала без жетона (решение 35 методиста, 2026-11-18, ред. 3; `docs/design/aba-visible-praise-2026-11-18.md`):
 * `praise` (подсказанный верный, коррекция, приближение) и `listened` (внимание на проверке) — один и тот же знак;
 * `neutral` — ничего. Смысл знака — «принято», не «верно»: `listened` идёт и после ошибки на проверке.
 *
 * Знак — **сплошной квадрат 48 со скруглением 6 цвета `ink`** (примитив, не ассет) в **центре полосы 68** между
 * выходом и карточкой «перерыв»: в сессии центр пуст. Форма — по решению методиста 2026-11-18: круг над круглыми
 * ячейками доски ребёнок принял бы за «жетон, который не упал»; кольцо — тот же класс «круг», черта — «минус» из
 * «Мира чисел». Размер 48 — нижняя граница заметности `child-ux-specialist` (сторона ≥ 48, сплошная заливка, без
 * тонких линий); методист предлагал 40 ради зазора до доски, зазор при 48 — 10 pt, риск путаницы снимает форма.
 * К фону `background` 13.55:1. Не похож на кнопку (кнопки ABA — белая заливка с контуром) и на жетон (круг с
 * контуром и звездой). Без Boto (в пробе Boto бывает только на плашке жетона и предсказывает жетон на 100%), без
 * галочки, жёлтого, фиолетового и лаванды, без цветов `success`/`error`, без звука `token`. Не в полосе подсказки 40,
 * не на выбранной плите и не у образца. За t 0…1000 на экране больше ничего не меняется.
 *
 * Время от `markedAt`: 0 — диск появляется; в обычном режиме одно нарастание масштаба `appearFromScale` → 1 за
 * `motion.quick` (только масштаб от центра, никогда не вертикальное движение — падение означает жетон); в calm и
 * `still` — смена кадра без движения (в calm и сам жетон появляется без движения, `abaCalm.tokenArrival`: знак слабее
 * жетона не может быть подвижнее его). `holdMs` 1000 — уходит сменой кадра во всех режимах, **даже если голос ещё
 * звучит** (решение методиста; отменяет условие `child-ux-specialist` о ≥ 1400). Пустых плит (4000) и SD (5000) не
 * застаёт. Голос `praise` / `listened` — в `praiseOnlyAtMs`; **в calm голоса у этих двух исходов нет** (`voiceCalm:
 * false`, решение 35 «без звука в спокойном режиме», подтверждено методистом 2026-11-18; голос `token_praise` в
 * calm не меняется). Пока записей нет, знак беззвучен везде. Не кнопка: без отклика на тап, скрыт от чтения экрана.
 * Слой — над полосой 68, под `ReinforcementOverlay` (у `praise` плашки нет — пересечения не бывает).
 */
export const abaVisiblePraise = {
  for: ['praise', 'listened'] as const,
  place: 'top_bar_center',
  shape: 'rounded_square',
  size: 48,
  radius: 6,
  color: 'ink',
  appearsAtMs: 0,
  appearFromScale: 0.6,
  appearMs: motion.quick,
  appearCalm: 'cut',
  appearStill: 'cut',
  /** Поле до краёв полосы 68: (68 − 48) / 2. */
  gapToBoardPt: 10,
  holdMs: 1000,
  holdIgnoresVoice: true,
  disappears: 'cut',
  loop: false,
  voice: true,
  voiceCalm: false,
  sound: false,
  zLayer: 'above_top_bar_below_overlay',
  reactsToTap: false,
  a11yHidden: true,
} as const;

/**
 * Плашка подкрепления (раздел 6, Ц2.6; Ц2.14 п. 2) — состояние экрана пробы, не отдельный экран. Ложится от
 * верха доски до низа зоны стимула (`abaReinforcementOverlayHeight`): фиолетовый и стимул в одном кадре не
 * встречаются. Полоса 68 и панель взрослого остаются. Внутри: поле 16 · Boto 88 (`cheer`, статично) · 16 ·
 * крупная доска без силуэта (`abaBoardCell`, ≤ 64) · 16 · подпись `title` на 2 строки 72 · 16 = 288.
 *
 * Время от `markedAt` (Ц2.6.1; в цикле 1 было `respondedAt + 4000`): t 0 — плашка **сменой кадра**, новая
 * ячейка пустая · 120 → 340 — жетон падает (`motion.base`), звук `token` в момент приземления · 700 — похвала
 * `voice` (≤ 800 мс, Ц4.2) · 4000 — плашка уходит сменой кадра; если доску заполнил жетон пробы — смена кадра на
 * обмен в «посадка + 700» (`abaExchange.fromFullBoard`, №172). Calm и reduce motion: жетон **появляется** в ячейке в
 * t 120 без падения (короткий `token` в тот же кадр), похвала в t 500.
 * Без подушки и **без отклика на тап** — ни сжатия, ни звука: сжатие обещало бы, что она нажимается.
 * Кнопки «Дальше» нет: фаза кончается сама, ребёнку не нужен лишний тап на каждый жетон.
 */
export const abaReinforcementOverlay = {
  from: 'tokenBoard',
  to: 'stimulusBottom',
  radius: radii.lg,
  stroke: ABA_CONTROL_STROKE,
  pad: 16,
  boto: 88,
  gap: 16,
  /** Две строки `subtitle` при ×1.2: 2 × 30 × 1.2 = 72 (подпись плашки, `AbaText`). */
  caption: Math.round(2 * typography.subtitle.lineHeight * 1.2),
  appears: 'cut',
  holdFromMarkedMs: 4000,
  tokenDropAtMs: 120,
  tokenDropMs: motion.base,
  /** Откуда падает жетон — та же короткая высота, что у жетона за участие в полосе (Ц4.1). */
  tokenDropFromPt: 24,
  /** Посадка (обычный режим): жетон сплющивается `tokenSquash` и возвращается пружиной `s2`, без отскока вверх. */
  tokenSquash: { x: 1.06, y: 0.92 },
  tokenSound: 'on_landing',
  tokenAppearsAtMsCalm: 120,
  praiseAtMs: 700,
  praiseAtMsCalm: 500,
  praiseMaxMs: 800,
  nextButton: false,
  panelStays: true,
  topBarStays: true,
  cushion: false,
  reactsToTap: false,
  tapPress: false,
} as const;

/** Высота содержимого плашки: поля, Boto, крупная доска (ячейка ≤ `largeMax`), подпись. */
export const ABA_OVERLAY_CONTENT_HEIGHT =
  abaReinforcementOverlay.pad * 2 +
  abaReinforcementOverlay.boto +
  abaReinforcementOverlay.gap * 2 +
  abaTokenBoard.largeMax +
  abaReinforcementOverlay.caption;

/** Высота плашки в тире: от верха доски до низа зоны стимула. */
export function abaReinforcementOverlayHeight(l: AbaLayoutSpec): number {
  return l.tokenBoard + l.gapAfterBoard + l.instruction + l.hintBand + l.stimulus;
}

/** Момент приземления жетона на плашке от `markedAt` (звук `token`), мс: 120 + 220 = 340. */
export function abaTokenLandingMs(): number {
  return abaReinforcementOverlay.tokenDropAtMs + abaReinforcementOverlay.tokenDropMs;
}

/**
 * Межпробная пауза (Ц2.14 п. 3): плашка ушла в 4000 → пустые белые плиты (рисунки возвращаются все сразу со
 * следующим SD) → **следующий SD в `markedAt + 5000`** = `UNDO_WINDOW_MS` домена: окно отмены используется
 * целиком, отмена не попадает в чужую пробу.
 *
 * Без жетона (`praise`, `listened`, `neutral`) там, где отмены нет, — оценивает касание (`device_tap`, `match`) —
 * следующий SD в `markedAt + noTokenNextSdAtMs` (решение владельца 2026-11-19, пересматривает решение методиста 31):
 * знак «принято» уходит в 1000, дальше экран пустовал 4 с без подкрепления. Плашку жетона и пробы с оценкой взрослого
 * (окно отмены) это не трогает; специалист возвращает 5 с параметром `longInterTrial`. Не короче 1000: похвала
 * голосом должна договорить.
 */
export const abaInterTrial = { ms: 1000, plates: 'empty_frames', nextSdAtMs: 5000, noTokenNextSdAtMs: 2000 } as const;

/**
 * Момент следующего SD. Жетон, добавленный отменой (`tokenAdded`), отодвигает SD: не раньше чем через
 * `gapToNextSdMs` после приземления в полосе (Ц2.6.3) — `max(markedAt + 5000, приземление + 1000)`. Просьба
 * «перерыв» в фазе последствия ставит перерыв на место этого SD (№160). `delayMs` — срок без отмены:
 * по умолчанию `nextSdAtMs`, у быстрого темпа без жетона — `noTokenNextSdAtMs`.
 */
export function abaNextSdAt(markedAt: number, tokenAddedLandedAt?: number, delayMs: number = abaInterTrial.nextSdAtMs): number {
  const base = markedAt + delayMs;
  if (tokenAddedLandedAt === undefined) return base;
  return Math.max(base, tokenAddedLandedAt + abaAdultPanel.undo.tokenAddedDrop.gapToNextSdMs);
}

/* ───────────────── звук (Ц2.1, №158) ───────────────── */

/**
 * Звук — второй канал того же события, а не украшение (Ц2.1, Ц2.14 п. 5). Только файлы из сборки
 * (`expo-audio`), `playsInSilentMode`: беззвучный переключатель iPhone занятие не глушит, иначе подкрепление
 * различалось бы не по процедуре. Громкость — доля системной, задаётся каналом, а не файлом; calm — × 0.5
 * (`song` в calm — тихая музыка 0.25, `token` — короткий вариант файла).
 *
 * Приглушение сцены (`sceneDuck`): под фразой `voice` **и** под сигналом конца доступа (пункт 2 проверки
 * цикла 2; 600 мс, `abaAccessScene.endCue`) сцена опускается до 0.3, в calm до 0.15 — сигнал «закругляемся»
 * не тонет в барабане. Новый звук `token` / `cue` не стартует поверх незаконченного того же канала.
 * `token` — **только** в момент приземления жетона в ячейку. «Звук выкл.» у родителя: звуковые позиции
 * каталога не предлагаются, визуально ничего не дублируется (правило 7).
 */
export const abaSound = {
  playsInSilentMode: true,
  channels: { voice: 1, token: 0.7, scene: 0.6, cue: 0.5 },
  calmFactor: 0.5,
  songCalm: 0.25,
  drumMax: 0.5,
  drumMinIntervalMs: 250,
  sceneDuck: { level: 0.3, levelCalm: 0.15, under: ['voice', 'access_end_cue'] },
  sameChannelOverlap: false,
  tokenOnlyOnLanding: true,
  tokenCalmVariant: 'short',
  offHidesSoundReinforcers: true,
  offDuplicatesVisually: false,
} as const;

export type AbaSoundChannel = keyof typeof abaSound.channels;

/** Громкость канала (доля системной) в режиме. */
export function abaChannelVolume(channel: AbaSoundChannel, calm: boolean): number {
  const v = abaSound.channels[channel];
  return calm ? v * abaSound.calmFactor : v;
}

/* ───────────────── касание детских экранов ABA (пункт 4 проверки цикла 2) ───────────────── */

/**
 * Общее правило касания **выбора** на детских экранах ABA (плиты пробы, карточки подкрепителя, карточка
 * «перерыв», «Вернуться»): выбор фиксируется **при отпускании внутри цели** со сдвигом пальца < 10 pt от
 * точки касания; учитывается **только первый палец** (второй и следующие, пока первый лежит, — ничего, в
 * том числе отклика); касание, **начатое до показа кадра** (палец лёг на прошлый кадр), не учитывается вовсе
 * — ни выбора, ни отклика. Вид нажатия (сжатие, подушка) показывается с касания вниз и держится до
 * отпускания, как раньше. Сцены доступа — не выбор: у них свой отклик (`abaAccessScene`), но правило
 * первого пальца то же.
 */
export const abaChildTouch = {
  scope: 'choice',
  commitOn: 'touch_up_inside',
  /** Сдвиг строго меньше: 10 pt и больше — не выбор. */
  maxSlopPt: 10,
  firstPointerOnly: true,
  ignoreStartedBeforeFrame: true,
  pressShownFrom: 'touch_down',
} as const;

/**
 * Касание **образца** — не выбор (`child-ux-specialist` и методист 2026-11-19): выбирать не из чего, а тихо
 * отклонённое «смазанное» касание писалось как «нет ответа», поднимало подсказку и вело к флагу. Засчитывается
 * касание, начатое после показа кадра и отпущенное внутри образца, — без порога сдвига и любым пальцем: палец
 * взрослого, который держит телефон, не должен гасить касание ребёнка. Одно правило для шага «коснись картинки» и
 * для образца пробы `match` — иначе ребёнок прошёл бы шаг, а в пробе получил «не коснулся образца». У вариантов
 * ответа — прежнее правило выбора.
 */
export const abaSampleTap = {
  scope: 'sample',
  commitOn: 'touch_up_inside',
  maxSlopPt: null,
  firstPointerOnly: false,
  ignoreStartedBeforeFrame: true,
  /** Метка-подсказка над образцом входит в его зону: на L1 это единственный новый объект, ребёнок жмёт и её. */
  markCounts: true,
  /**
   * Касание образца слушает ещё и нативный жест (Gesture Handler, тест на телефоне 2026-12-02): на Android RN отдаёт
   * второй палец цели первого, а смазанное касание гасит — `Pressable` их не получает. Нативный жест и `Pressable`
   * могут сработать на одно касание — засчитывается первое (`ChildPressable`). Удержание не ограничено
   * (`maxHoldMs` — только предел жеста), сдвиг — в пределах образца (отпущено снаружи — не засчитано).
   */
  maxHoldMs: 60_000,
  /** Удерживающая зона нативного жеста за краем образца — как `pressRetentionOffset` RN по умолчанию у `Pressable`. */
  retentionPt: { top: 20, left: 20, right: 20, bottom: 30 },
} as const;

/** Засчитывается ли касание: как выбор (пункт 4 проверки цикла 2) или как касание образца (`abaSampleTap`). */
export function abaTouchCommits(
  t: {
    startedAt: number;
    frameShownAt: number;
    pointerIndex: number;
    endedInside: boolean;
    slopPt: number;
  },
  scope: 'choice' | 'sample' = 'choice',
): boolean {
  if (t.startedAt < t.frameShownAt) return false;
  if (scope === 'sample') return t.endedInside;
  if (abaChildTouch.firstPointerOnly && t.pointerIndex !== 0) return false;
  return t.endedInside && t.slopPt < abaChildTouch.maxSlopPt;
}

/* ───────────────── выбор подкрепителя 2.3 и лист «Кто ведёт» (Ц2.3, Ц2.4) ───────────────── */

/**
 * Выбор подкрепителя — одно правило на 2.3, `reinforcerStale` и `choose` сопряжения (Ц2.4, Ц2.14 п. 6): **тап
 * по карточке = выбор**, «Начать» и «Дальше» убраны. Тап — карточка вдавлена (подушка 0), контур 6 внутрь
 * `controlInk` (16.73 / 14.40 к `controlFill`), силуэт у доски сменяется сразу; удержание 800 мс беззвучно;
 * тап по другой за 800 мс — выбор переходит, удержание с начала; тап по выбранной — `selectedRepeatPress`,
 * удержание **не** перезапускается; в конце — смена кадра на пробу (`motion.quick`, calm — без перехода).
 *
 * «Сам», 30 с без выбора: один повтор инструкции голосом и **один** одинаковый пульс трёх карточек сразу
 * (1.04, `motion.base`; calm и reduce motion — без пульса; звук выкл. — только пульс); ещё 30 с — спокойный
 * конец. Полосы взрослого в «Сам» нет. «Со взрослым», 30 с без выбора: полоса взрослого 88 на месте
 * «Начать», первые 500 мс после появления без нажатий (вид обычный); пульса и голоса нет.
 */
export const abaReinforcerChoice = {
  choiceOnTap: true,
  startButton: false,
  holdMs: 800,
  holdSound: false,
  selected: { cushion: 0, stroke: stroke.bold, strokeColor: 'controlInk', inset: true },
  silhouetteSwap: 'immediate',
  otherTapDuringHold: 'moves_choice_restarts_hold',
  repeatTap: { scale: selectedRepeatPress.scale, restartsHold: false },
  transitionMs: motion.quick,
  transitionCalm: 'cut',
  sameRuleOn: ['reinforcer_choice', 'reinforcer_stale', 'pairing_choose'],
  aloneNoChoiceMs: [30_000, 60_000],
  aloneRepeat: { voice: 1, pulse: { scale: 1.04, durationMs: motion.base, count: 1, together: true }, pulseCalm: false },
  aloneAdultStrip: false,
  adultStripHeight: 88,
  adultStripLockMs: 500,
  adultStripLockLooksDisabled: false,
} as const;

/**
 * Лист «Кто ведёт» (Ц2.3, блокер UX 2; Ц2.14 п. 7): «Начать» — в шапке листа, ≥ 112×48, далеко от «Начать»
 * 2.6 (обе привязаны к низу, разрыв не зависит от устройства). Высота 402 из блоков `blocks`; слот подписи
 * «Как в прошлый раз» зарезервирован и без предвыбора — шапка не прыгает от сессии к сессии.
 *
 * **500 мс без нажатий — от последнего отпускания пальца** в любом месте листа и скрима (пункт 1 проверки
 * цикла 2), а не от открытия: от открытия быстрые тапы после ~720 мс переставляли роль и «обучен». Каждое
 * отпускание, засчитанное или нет, перезапускает отсчёт; первый отсчёт — не раньше, чем лист встал на место
 * (открытие `motion.base` 220 не входит) — отпускание «Начать» 2.6 случилось до этого. Вид в блокировке
 * обычный — мигание «недоступна → доступна» взрослому ничего не говорит. Скрим лист не закрывает.
 */
export const abaWhoLeadsSheet = {
  startPlacement: 'header',
  blocks: { pad: 16, header: 48, gapAfterHeader: 16, heading: 30, gapCaption: 8, caption: 20, gapRows: 16, rows: 3 * 56, toggle: 56, bottom: 24 },
  height: 402,
  startMinWidth: 112,
  captionSlotReserved: true,
  lockMs: 500,
  lockFrom: 'last_touch_up',
  lockScope: 'sheet_and_scrim',
  lockNotBefore: 'sheet_settled',
  lockLooksDisabled: false,
  scrimDismiss: false,
} as const;

/**
 * Принимает ли лист касание, начатое в `touchDownAt` (пункт 1 проверки цикла 2): с момента, как лист встал, и
 * с последнего отпускания пальца до него прошло не меньше `lockMs`.
 */
export function abaWhoLeadsAccepts(touchDownAt: number, settledAt: number, prevTouchUpAt: number | null): boolean {
  const from = Math.max(settledAt, prevTouchUpAt ?? settledAt);
  return touchDownAt - from >= abaWhoLeadsSheet.lockMs;
}

/**
 * Сопряжение (раздел 3, предложение 8): карточка выбранного 160 · 24 · ряд «Boto 88 · 16 · ячейка 64». Выбор тапом
 * (`abaReinforcerChoice`), обмен без кнопки «Получить!» — по `abaExchange` (одна ячейка — удержание 600 мс).
 */
export const abaPairingLayout = {
  cardSize: 160,
  boto: 88,
  cell: abaTokenBoard.largeMax,
  gapCardRow: 24,
  gapBotoCell: 16,
  choiceOnTap: true,
  exchangeButton: false,
} as const;

/* ───────────────── доступ к подкрепителю: сцена и конец (Ц2.8) ───────────────── */

/**
 * Сцена доступа (Ц2.8, блокер UX 1; Ц2.14 п. 8). Вся сцена — зона касания: любой одиночный тап даёт
 * видимый отклик ≤ 300 мс (первый кадр движения ≤ 100 мс); объекты — зона ≥ 60 даже при меньшем рисунке;
 * жест только дополняет тап; мультитач — первый палец (`abaChildTouch`).
 *
 * Конец: за 5 с — `cue` «закругляемся» 600 мс, сцена под ним приглушена (`abaSound.sceneDuck`, пункт 2
 * проверки цикла 2); при выключенном звуке — ничего, конец несёт кольцо. В T сцена больше не начинает
 * новое на тап. **Доигрывание ≤ 3 с** (пункт 5 проверки цикла 2): `song` дозвучивает такт, затухая в
 * последние 500 мс; остальные звуки затухают за 500 мс от T; деталь `puzzle4` под пальцем в момент T уходит
 * на место. Время ребёнка (`durationMs`) не урезается.
 *
 * Кадр конца (Ц3.5, ограничение 5 итога проверок): кольцо и силуэт 24 исчезают **в T** сменой кадра, метки
 * заглушки снимаются (кадр покоя); доигрывание для кадра конца — не дольше `settleMaxMs` 2000; затем сцена
 * сворачивается в карточку 160 по центру за `motion.slow` (calm и reduce motion — смена кадра), карточка стоит
 * `endSettleMs` с контуром 3 — и следующий шаг сменой кадра.
 */
export const abaAccessScene = {
  tapResponseMs: 300,
  firstFrameMs: 100,
  minTarget: touch.min,
  gesture: 'adds_to_tap',
  endCue: { beforeEndMs: 5000, ms: 600, channel: 'cue', duckScene: true },
  newOnTapAfterEnd: false,
  settleMaxMs: 2000,
  settle: {
    song: { finishBar: true, fadeLastMs: 500 },
    others: { fadeMs: 500 },
    puzzle4HeldPiece: 'goes_home',
  },
  endSettleMs: 1000,
  endFrame: { ringHiddenAt: 'T', placeholderRest: 'marks_clear', foldIntoCard: true, foldMs: motion.slow, foldCalm: 'cut', cardStroke: ABA_CONTROL_STROKE },
  durationTrimmed: false,
} as const;

/* ───────────────── фаза 7: обмен, кольцо, конец (цикл 3, №171) ───────────────── */

/**
 * Строка 72 вне пробы (Ц3.0 п. 3, Ц3.6): одна для выбора, сопряжения, обмена, доступа, ожидания цикла и конца —
 * выход 60 на y 6–66, центр (кольцо доступа, заголовок), справа пустой слот 60. Выход между экранами не прыгает.
 */
export const abaNonTrialRow = { height: 72, exitTopInset: 6, rightSlot: 60 } as const;

/**
 * Кольцо доступа (Ц3.6): в центре строки 72 и в сессии, и в сопряжении; внутри — силуэт позиции 24 `ink`
 * (`ReinforcerArt silhouette`). Не нажимается. Исчезает в T вместе с силуэтом (`abaAccessScene.endFrame`).
 */
export const abaAccessRing = { place: 'non_trial_row_center', size: 56, stroke: stroke.bold, track: 'tokenSlot', fill: 'reinforcement', silhouette: 24, interactive: false } as const;

/**
 * Поверхность картинки подкрепителя (Ц3.4, Ц3.0 п. 2): карточка обмена, ожидания и сопряжения и рамка сцены —
 * заливка `plate`, контур `plateOutline` (всегда тёмный). В тёмной `controlInk` на `plate` дал бы 1.12:1 —
 * утолщение 3 → 6 не было бы видно.
 */
export const abaPictureSurface = { fill: 'plate', outline: 'plateOutline' } as const;

/**
 * Обмен без кнопки «Получить!» на всех путях (Ц3.4, №171): сразу, перед перерывом по расписанию, в конце, жетон цикла
 * сопряжения. От кадра обмена: полная доска стоит `holdMs` (одна ячейка — 600, две и больше — 1000) · жетоны летят
 * в центр карточки по `fly` (сдвиг старта `staggerMs` слева направо; ячейка пустеет в момент вылета своего жетона)
 * · последний долетел — контур карточки 3 → 6 «получено», `receivedHoldMs` · ряд исчезает, контур 6 → 3, рамка
 * карточки растёт в рамку сцены за `openMs` · доступ (время доступа считается отсюда). Calm и reduce motion: в конце
 * удержания одна смена кадра (все ячейки пусты, контур 6), `calm.receivedHoldMs`, смена кадра на доступ. Перед
 * жетоном сопряжения — въезд в ячейку `landMs` (calm — появляется). Звука у обмена нет.
 */
export const abaExchange = {
  cardSize: 160,
  rowHeight: 88,
  holdMs: { one: 600, many: 1000 },
  landMs: motion.base,
  /** Полёт жетона в карточку — по дуге: вершина на `arcPt` выше прямой. */
  fly: { ms: motion.slow, staggerMs: 60, scaleTo: 0.4, easing: 'in', arcPt: 24 },
  /** «Получено» (обычный режим): карточка 1 → `receivedScale` за `receivedUpMs`, назад пружиной `s1`; смысл несёт контур. */
  receivedScale: 1.04,
  receivedUpMs: 60,
  receivedStroke: stroke.bold,
  receivedHoldMs: 300,
  openMs: motion.slow,
  button: false,
  calm: { receivedHoldMs: 500, open: 'cut' },
  /**
   * Обмен сразу из полной доски (цикл 4, №172–173): доску заполнил жетон пробы (плашка) или жетон за участие (полоса)
   * — смена кадра на обмен через `afterLandingMs` после посадки жетона (calm и reduce motion — после появления), без
   * межпробной паузы. Палец на карточке «перерыв» или на «Отказ» в этот момент откладывает смену до отпускания +
   * `heldTouch.acceptedShowMs` (отклик «принято»), но не дальше посадки + `ceilingMs`; лежит и в потолке — касание
   * засчитывается. Доска на экране обмена переехала, поэтому стоит `holdMs` при любом числе ячеек (№173); в
   * сопряжении — `abaExchangeHoldMs` (№171). Голос, который ещё звучит в начале доступа, затухает за
   * `voiceAtAccessFadeMs`.
   */
  fromFullBoard: {
    afterLandingMs: 700,
    ceilingMs: 920,
    holdMs: 1000,
    enter: 'cut',
    heldTouch: { on: ['break_card', 'adult_refusal'], acceptedShowMs: 300, atCeiling: 'commit_if_inside' },
    voiceAtAccessFadeMs: motion.base,
  },
} as const;

/** Удержание полной доски перед полётом (№171): 600 мс при одной ячейке, 1000 — при двух и больше. */
export const abaExchangeHoldMs = (cells: number) => (cells > 1 ? abaExchange.holdMs.many : abaExchange.holdMs.one);

/**
 * Хвост конца (Ц3.2, №171): шаг ожидания перед циклом сопряжения — раскладка ожидания сопряжения с **пустым слотом
 * карточки** (Boto `idle`, пустая ячейка 64; карточка подкрепителя появляется сменой кадра вместе с жетоном);
 * «Закончили» — один раз, после цикла; неактивной «Готово» нет.
 */
export const abaEndTail = { waitLayout: 'pairing_wait', emptyCardSlot: true, endScreenOnce: true, doneDisabledState: false } as const;

/**
 * Тихая пауза после «Отказ» (Ц3.7, №171): карточка «перерыв» с контуром 6 все 30 с — без снижения посреди паузы
 * (смена — повторная подсказка); жест и подпись взрослому — `offerCardMs`.
 */
export const abaRefusalPause = { cardContour: stroke.bold, cardContourUntil: 'pause_end', adultCaptionMs: 'offerCardMs', fade: false } as const;

/**
 * «Готово» на экране конца (Ц3.8): `W`×88, заливка `reinforcement`, контур 3 `controlInk`; глиф карты 32 слева от
 * подписи, зазор 12, глиф и подпись одним цветом `onReinforcement` (контур набора иконок на фиолетовом — 2.65).
 * Детская кнопка: касание, начатое раньше `lockMs` от показа кадра, не засчитывается; вид обычный. Выхода
 * удержанием на этом кадре нет.
 */
export const abaEndDone = { height: touch.primary, glyph: 'ui-map', glyphSize: 32, gap: 12, glyphMono: true, press: 'child', lockMs: 1000, lockLooksDisabled: false } as const;

/**
 * Метка касания на заглушке сцены (Ц3.5, ограничение 5): сплошная точка r 16 фиолетовым палитры иллюстраций — не
 * жёлтым (жёлтый — только заработанный жетон) и не кольцом (путается с кольцом доступа). Плита сцены не
 * перекрашивается, поэтому цвет один в обеих схемах: к плите 6.32 / 5.13.
 */
export const abaAccessPlaceholderMark = { r: 16, fill: abaColors.light.reinforcement, max: 6 } as const;

/* ───────────────── сцены наград (правка 2, 2026-11-12; Ц2.9) ───────────────── */

/**
 * Сцены наград, которые рисует код: пузыри, калейдоскоп, танец Boto, капля краски, «Поём вместе»; вертушка и горка —
 * с ассетами партии 1 (`docs/assets/aba-rewards-batch1.md`). Цвета — «фиолетовая семья» наград: без цветов целей
 * (синий, красно-оранжевый, зелёный, пурпурный) и жетона (жёлтый), иначе награда похожа на стимул (аудит контента
 * 2026-11-12, `aba-pedagogy-specialist`); в calm — calm-палитра. Сроки и размеры — Ц2.9.
 */
const rewardInks = () => {
  // №213: сцены наград — в приглушённых тонах всегда (calm-палитра); тот же набор в SVG наград
  // (`assets/images/aba/rewards/`). В спокойном режиме сцена отличается движением, не цветом.
  const p = palettes.light.calm;
  return { violet: p.primary, lavender: p.regions.workshop, cream: p.surfaceAlt, white: p.surface, ink: illustrationInk };
};
/**
 * Пружины движения ABA (`docs/design/aba-motion-2026-12-03.md` §1, тест владельца 2026-12-02 «анимации сыровато»):
 * mass / stiffness / damping явно, ζ ≥ 0.6 — один перелёт без второго отскока. `s1` мягкая (перелёт не виден,
 * успокоение 0.24 с), `s2` живая (4.6 %, 0.29 с), `s3` упругая (9.1 %, 0.38 с). Только в обычном режиме: calm и
 * «уменьшить движение» ветвятся по `still` и пружин не запускают. Сроки (посадка жетона, звук, доступ) ведут таймеры,
 * не конец пружины.
 */
export const abaMotionSpring = {
  s1: { mass: 1, stiffness: 400, damping: 34 },
  s2: { mass: 1, stiffness: 400, damping: 28 },
  s3: { mass: 1, stiffness: 300, damping: 21 },
} as const;

export const abaRewardScene = {
  colors: rewardInks(),
  calmColors: rewardInks(),
  /**
   * Зона касания пузыря ≥ 72, рисунок 56; лопается кольцом 220 мс; потолок 6 (calm — 3, лопается сжатием). Появление
   * (обычный режим) — масштаб от `appearFrom` пружиной `s2`, по высоте `s3` (одно «желе»); на подъёме один изгиб в
   * сторону на `driftPt` (полсинуса), дальше стоит.
   */
  bubbles: { hit: 72, size: 56, popMs: 220, max: 6, calmMax: 3, start: 3, rise: 48, riseMs: 1800, calmRiseMs: 3600, tailStepMs: 300, appearFrom: 0.6, driftPt: 6 },
  /** 8 симметричных раскладок, смена 220 мс (calm — сменой кадра); ничего не вращается. Новый узор — от `growFrom` пружиной `s2`. */
  kaleidoscope: { layouts: 8, swapMs: 220, growFrom: 0.94 },
  /** Движение держится 600 мс, затем `idle`; calm — 1200 мс и две позы без движения. `share` — доля меньшей стороны сцены. */
  /** Обычный режим: прыжок вверх `upMs` ease-out, посадка `s3` со сплющиванием `landSquash`; поворот и «пружинка» — `s2`, назад — `s3`. */
  botoDance: { holdMs: 600, calmHoldMs: 1200, hop: 16, swayDeg: 8, bounce: 1.08, share: 0.6, upMs: 160, landSquash: 0.95 },
  /**
   * Капля появляется в 72 pt над пальцем, падает 300 мс и растекается пятном 220 мс; на поле не больше 14 пятен.
   * Обычный режим: в полёте вытягивается до `fallStretch`, пятно растекается пружиной `s2` и сплющивается `squash`.
   */
  paintDrop: { fallMs: 300, spreadMs: 220, max: 14, size: 72, dropFrom: 72, fallStretch: 1.12, squash: { x: 1.08, y: 0.9 } },
  /** Поёт взрослый: тап — Boto одно покачивание 1200 мс (calm — сжатие 0.94), ноты — статичные значки. */
  /** Обычный режим: наклон до `swayDeg` за `upMs`, назад пружиной `s3`. */
  singTogether: { swayMs: 1200, swayDeg: 6, calmScale: 0.94, share: 0.55, note: 44, upMs: 200 },
  /**
   * «Награда от взрослого» (решение 14): награду даёт взрослый вне приложения — в сцене только значок-подарок (примитив
   * кодом, не ассет) на `share` меньшей стороны, подсказка взрослому сверху и его «Готово» внизу поверх сцены: кнопка
   * листа взрослого высотой `doneHeight` (не меньше `touch.min`), поля `doneInset`. Касание сцены ничего не делает.
   */
  fromAdult: { share: 0.4, doneHeight: touch.min, doneInset: 16 },
  /**
   * Вертушка (тест владельца 2026-12-02: «крутить в обе стороны и разгонять пальцем»; направление
   * `docs/design/aba-motion-2026-12-03.md` §3, вариант A — Ц2.9 не меняется). Скорость ω в об/с, знак — направление
   * (плюс — по часовой). Трение постоянное: время остановки пропорционально скорости, без хвоста.
   * - Тап — толчок `tapRevS` в сторону последнего вращения (первый — по часовой), до потолка `maxRevS`.
   * - Палец сдвинулся на `panMinPt` — головка идёт за пальцем: ω пальца = (r × v) / |r|², r от оси, в знаменателе не
   *   меньше `radiusFloor` стороны головки; ближе `deadZone` к оси палец ничего не задаёт. Скорость меняется не быстрее
   *   `dragAccelRevS2`; палец стоит дольше `releaseWindowMs` — головка тормозит до нуля. Отпустили — ω пальца, ниже
   *   `minReleaseRevS` — стоит. Тап того же касания отменяется: направление задаёт палец.
   * - Отпустили — скорость ещё `releaseFollowMs` идёт к скорости пальца с тем же ограничением ускорения (смена стороны
   *   не прыгает за кадр). Смазанный тап (короче `tapRestoreMs` и `tapRestorePt` пути) без поворота пальцем — снова
   *   толчок тапа: отклик на тап есть всегда (Ц2.8; `child-ux-specialist` 2026-12-03).
   * - После конца сцены — только торможение `endFrictionRevS2`, касания ничего не делают.
   * - `calm` (и «уменьшить движение») — потолок 0.5 об/с, тап до потолка без накопления.
   * `share` — доля меньшей стороны сцены.
   */
  pinwheel: {
    share: 0.62,
    stick: 0.06,
    maxRevS: 1,
    tapRevS: 1,
    frictionRevS2: 0.6,
    endFrictionRevS2: 0.6,
    calm: { maxRevS: 0.5, tapRevS: 0.5, frictionRevS2: 0.3, endFrictionRevS2: 0.5 },
    dragAccelRevS2: 6,
    releaseWindowMs: 80,
    minReleaseRevS: 0.1,
    radiusFloor: 0.3,
    deadZone: 0.15,
    panMinPt: 10,
    releaseFollowMs: 150,
    tapRestoreMs: 300,
    tapRestorePt: 30,
  },
  /**
   * Горка: тап — шарик трогается от верхнего упора и катится ~3 с в ведёрко; тап на ходу — упор качнулся (220 мс), шарик
   * в очередь, не больше 2. Calm — один шарик без очереди, медленнее (4.8 с, полтора оборота шарика), упор качается
   * меньше. Путь — по середине жёлоба картинки `aba-reward-marble-track.svg` в её координатах 512 (`qa-engineer`:
   * прежний шёл по краю); `queue` — где ждут шарики очереди, `gate` — упор на краю площадки старта; шарик — 48 из 512.
   */
  marbleRun: {
    rollMs: 3000,
    calmRollMs: 4800,
    spinDeg: 1440,
    calmSpinDeg: 540,
    gateMs: 220,
    gateDeg: 14,
    calmGateDeg: 6,
    queueMax: 2,
    marble: 48,
    path: [
      [160, 118],
      [205, 152],
      [340, 208],
      [350, 232],
      [150, 300],
      [152, 340],
      [300, 400],
      [348, 388],
    ],
    queue: [
      [160, 118],
      [212, 154],
    ],
    gate: { x: 186, y: 100, w: 12, h: 36 },
  },
} as const;

/* ───────────────── переход «плашка → обмен» (цикл 4, №172–173) ───────────────── */

/**
 * Жетон за участие (ABA.md «Подкрепление», Ц4.1): коротко падает в ячейку полосы с `drop.fromPt` выше за
 * `drop.ms` (calm и reduce motion — появляется), при посадке — звук `token`, похвалы нет. Затем полоса стоит
 * `holdMs`; если он заполнил доску — `abaExchange.fromFullBoard.afterLandingMs` до смены кадра на обмен.
 */
export const abaParticipation = { holdMs: 1000, drop: { fromPt: 24, ms: motion.quick } } as const;

/**
 * Шаг «коснись картинки» (решение 1, часть В). Модель L3 — рука касается образца (`ABA_HAND_POINT`).
 * Знак «принято» у касания на L1–L3 — по общим правилам `abaVisiblePraise` и `abaInterTrial` (решение 35, №206):
 * отдельной длительности у шага нет (было 1500 мс и голос сразу — приведено к обычной пробе, методист 2026-11-19).
 *
 * `hand` (`design-lead`, `docs/design/aba-touch-screen-review-2026-11-19.md`, раздел 2): сторона — доля плиты образца;
 * `tip` — подушечка пальца в долях кадра (измерено по файлу: центр закругления (98, 98) из 512); `axisDeg` — наклон пальца
 * в файле от вертикали влево, `rotateDeg` — доворот по часовой. Подушечка стоит в центре плиты.
 *
 * `model` — `presses` нажатия: появилась → прошла `travel` pt вдоль пальца снизу справа к центру → стоит `holdMs` →
 * погасла; ~1,7 с на предъявление L3 (окно касания — `SAMPLE_TOUCH_WINDOW_MS`, 5 с). Никогда сверху вниз: падение значит
 * жетон. В calm / reduce motion — без движения: один показ `stillShowMs` сразу в точке касания (методист 2026-11-19).
 */
export const abaSampleTouch = {
  hand: { side: 0.8, tip: { x: 98 / 512, y: 98 / 512 }, axisDeg: 58, rotateDeg: 15, travel: 16 },
  /**
   * Модель L3 в том же кадре, что и новая картинка (старт с L3, закрывающая проба): сначала ребёнок видит картинку,
   * модель — через `modelDelayMs`; окно ответа считается от начала модели (методист 2026-11-19, не больше 700).
   */
  modelDelayMs: 600,
  model: { presses: 2, appearMs: 150, pressMs: 300, holdMs: 250, fadeMs: 150, stillShowMs: 900 },
} as const;

/**
 * Расписание ребёнку (решение методиста 34): полоса «сначала задание → потом жетоны и награда» и под ней «ещё N»
 * отрезков работы мини-плитами. Только на экране перерыва под кольцом (`BreakView`), не на экране пробы: между
 * инструкцией и ответом его не бывает. Без таймера и без движения, кроме отклика на касание.
 *
 * Ревью методиста (блокер): «потом» — то, что последует наверняка, — доска жетонов (ряд ячеек текущей доски:
 * заработанные и пустые, `TokenCell` уменьшенный до `boardCell`) с картинкой награды при ней («жетоны → награда»).
 * Варианта «одна награда» нет (финальная рецензия): на перерыве, который кончится запасным обменом
 * (`breakEndsWithExchange`), полосы нет вовсе. Счёт — по отрезкам между перерывами, не по блокам (`blockSchedule`).
 *
 * `child-ux-specialist` 2026-11-18: точки 12 → мини-плиты 20 с контуром 2, повтор ячейки «задание» — по одной на
 * отрезок; на последнем отрезке — одна такая плита, флажка нет. Награда — самый притягательный предмет экрана, а
 * значок перерыва на этом экране сжимается на касание, — вся полоса сжимается так же (`inactiveChoice.tapPress`
 * 0.94, без звука и записи, в любом режиме, как значок 120); для чтения экрана — по-прежнему одна подпись,
 * роль `image`, не кнопка. Стрелка остаётся.
 *
 * Цвета — роли `AbaColors`: «задание» и мини-плиты — плита с контуром плиты (язык стимула), глиф «две плиты»
 * чернилами; жёлтый — только в ячейках доски (`TokenCell`), у ряда доски своей подложки нет; лаванда
 * (`rewardWindow`) — только окно награды. Стрелка — `ink`. Глифы — примитивы кодом до ассетов.
 * Ширина на 5 ячейках: 64 + 12 + 32 + 12 + (5 × 24 + 4 × 6 + 8 + 48) = 320 ≤ 328 (контент на 360). Ячейка доски 24
 * меньше `abaTokenBoard.minSize` 32 (предел полосы пробы) — это значок доски, не доска; ждёт design-lead.
 *
 * design-lead 2026-11-18 (`docs/design/aba-decisions-34-40-14-review-2026-11-18.md`): контур ячейки «задание» — 3, как
 * у плиты стимула (`ABA_STIMULUS_STROKE`), а не 6: контур 6 в ABA значит «выбрано / принято». Стрелка 32.
 */
export const abaSchedule = {
  place: 'break_below_ring',
  /** Ячейка «задание». */
  cell: 64,
  cellRadius: radii.sm,
  /** Язык плиты стимула (3, не понижается в calm), не «выбрано» (`stroke.bold` 6). */
  cellStroke: ABA_STIMULUS_STROKE,
  taskGlyph: 40,
  arrow: 32,
  /** Зазор между ячейками и стрелкой, и между полосой и рядом мини-плит. */
  gap: 12,
  /** «Потом»: ячейка доски (уменьшенный `TokenCell`), зазор между ними, зазор до окна награды и окно награды при доске. */
  boardCell: 24,
  boardGap: 6,
  boardRewardGap: 8,
  boardReward: 48,
  boardRewardArt: 40,
  /** Мини-плита отрезка работы: повтор ячейки «задание». */
  segment: 20,
  segmentStroke: 2,
  segmentGap: 8,
  /** Больше мини-плит не рисуется: план длиннее — редкость, и ряд не должен читаться доской. */
  maxSegments: 6,
  color: { task: 'plate', taskOutline: 'plateOutline', taskGlyph: 'ink', reward: 'rewardWindow', arrow: 'ink', segment: 'plate', segmentOutline: 'plateOutline' },
  motion: 'none',
  timer: false,
  /** Касание — сжатие всей полосы, как у значка перерыва; не кнопка. */
  role: 'image',
  tap: inactiveChoice.tapPress,
} as const satisfies { color: Record<string, keyof AbaColors> } & Record<string, unknown>;

/**
 * След принятой просьбы о перерыве (Ц4, итог проверок, огр. 3): просьбу приняли на плашке или на жетоне за участие,
 * а по процедуре сначала обмен и доступ. Карточка «перерыв» в принятом виде — 64, контур 6 `controlInk`, глиф
 * `pause_bars` 32, без подушки — поверх строки 72 справа (y 4–68: та же точка, что карточка в полосе 68). Стоит на
 * обмене и доступе до смены кадра на следующий шаг; движения нет; касание — только сжатие (роль `image`).
 */
export const abaBreakTrace = {
  size: abaLayout.breakCard,
  place: 'non_trial_row_right_overlay',
  top: 4,
  stroke: stroke.bold,
  cushion: 0,
  glyph: 'pause_bars',
  glyphSize: 32,
  role: 'image',
  tap: inactiveChoice.tapPress,
  on: ['exchange', 'access'],
  until: 'next_step_frame',
  motion: false,
} as const;

/* ───────────────── рутины самообслуживания (Г8) ───────────────── */

/** Ключи подписей вида прогона (`t()`; русские слова — «Базовая линия» · «Обучение» · «Поддержание» · «Проверка дома»). */
export const abaRoutineKindLabelKey: Record<RoutineRunKind, string> = {
  baseline: 'abaRoutine.kind.baseline',
  teaching: 'abaRoutine.kind.teaching',
  maintenance: 'abaRoutine.kind.maintenance',
  verification: 'abaRoutine.kind.verification',
};

/**
 * Экраны рутины (DESIGN_PROMPTS.md 2.7–2.10). Список «ждут прогона» — взрослая тональность
 * (строка 64 ≥ `touchAdult`); расписание до старта — ребёнок смотрит картинки звеньев, плиты не
 * нажимаются (60 pt к ним не применяется); прогон — экран пробы, где плита = картинка текущего
 * звена, а центр верхней полосы занимает прогресс звеньев точками (счётчика проб нет).
 * Жетон рутины ребёнку: цель ≤ 1 с после последнего звена, потолок 3 с (У-5); запись и PIN — после.
 */
export const abaRoutine = {
  dueList: { rowHeight: 64, picture: 40, doneTodayPosition: 'bottom', doneTodayActive: false },
  schedule: {
    interactive: false,
    gap: 8,
    /**
     * 5–6 лет: один ряд до 5 плит; сторона — `abaBoardCell(W, 5)` (У-2): 64 на 390, 60 на 375,
     * 56 на 360 (5 × 56 + 4 × 8 = 312 ≤ 328 — нижняя граница `tileMin`). Фиксированные 56 оставляли
     * на широком экране пустые поля, на которых картинка звена мельче, чем могла бы быть.
     */
    band56: { tile: 'abaBoardCell', tileMin: 56, maxSteps: 5, perRow: 5 },
    /**
     * Плиты расписания не нажимаются, но их будут трогать (V-10): отклик — тот же
     * `inactiveChoice.tapPress` (сжатие 0.94 за 90 мс, без звука и записи), в любом режиме.
     */
    tilePress: 'inactiveChoice.tapPress',
    /** С 7 лет: две строки по 4 плиты 72: 4 × 72 + 3 × 8 = 312. */
    band7: { tile: 72, maxSteps: 8, perRow: 4 },
  },
  run: {
    /** Плита стимула — картинка текущего звена (`AbaChainStep.image`). */
    plate: 'step_picture',
    trialCounterForChild: false,
    /**
     * Точки звеньев в центре верхней полосы: пройдено — сплошной диск 14; текущее — кольцо 16 с
     * контуром 3 и точкой 6; впереди — пустое кольцо 14 с контуром 2. Три состояния различаются
     * формой, цвет один.
     */
    dots: { done: 14, upcoming: 14, current: 16, gap: 8, currentStroke: 3, upcomingStroke: 2, centerDot: 6, max: 8 },
  },
  reward: {
    /** Жетон ребёнку — ПОТОЛОК: не позже, чем через столько после отметки последнего звена. */
    childSeesTokenWithinMs: 3000,
    /** Цель: ≤ 1 с. Три секунды ребёнок 5–6 лет уже считает ожиданием и тянется к экрану. */
    childSeesTokenTargetMs: 1000,
    /** Видимая реакция на отметку звена взрослым (точка → сплошной, плита → следующее звено), не позже. */
    linkMarkResponseMaxMs: 300,
    commitAfter: 'adult_form',
    /** PIN после каждого прогона не спрашивается: «взрослый режим рутины» на 5 минут. */
    pinAfterEveryRun: false,
    biometrics: false,
    /**
     * V-7: один срок — 5 минут, как окно свежести PIN в PARENT.md («Уровень 2»); скользящий — отсчёт
     * заново от последнего действия на экранах рутин. Текст на экране один: «Открыто на 5 минут»
     * (десять минут и «Открыты только рутины» не вводятся: два срока и две подписи ребёнок-
     * наблюдатель и родитель путают). Закрывается по таймеру, при уходе в фон и кнопкой «Готово».
     */
    adultModeMinutes: 5,
    adultModeSliding: true,
    adultModeScope: 'routines_only',
    formRowHeight: 56,
    /**
     * V-6: «Продолжить» на экране передачи — кнопка с удержанием, как выход: первые 300 мс без
     * отклика, затем кольцо 1500 мс; короткий тап — тихая подсказка «держите» (`abaControls.
     * exitTapHint`), скринридеру — отдельное действие. Выбран этот вариант, а не «не считать ошибки
     * до первой полной серии»: ошибка PIN — безопасность (лимит 1 → 5 → 15 мин), её счёт не трогаем.
     * Ребёнок, ткнувший кнопку, до клавиатуры PIN не доходит и лимит не эскалирует.
     * Удержание нужно и при уже открытом режиме: форма открывается только после него.
     */
    handoverContinue: { kind: 'hold', height: 56, idleMs: 300, holdMs: 1500, tapHint: true, requiredWhenModeOpen: true },
    /**
     * Защита формы «Где прошёл прогон?» от ложной записи двумя тапами (V-7): (1) к форме ведёт только
     * удержание выше; (2) ни одна строка не выбрана заранее, порядок строк постоянен; (3) «Сохранить»
     * недоступна без выбранной строки. Что с формой, когда режим закрылся до сохранения, — вопрос
     * домену и методисту (прогон терять нельзя).
     */
    form: { reachableOnlyViaHold: true, preselected: false, saveNeedsSelection: true },
  },
  /** Новый выбор после обмена рутины (`reinforcerStale`) — экран 2.3 без вступления. */
  reinforcerRepick: { screen: 'reinforcer_choice', intro: false },
} as const;
