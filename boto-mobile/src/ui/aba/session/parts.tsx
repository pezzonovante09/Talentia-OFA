/**
 * Детали экрана рабочей сессии ABA (раздел 5–7 направления, Ц2.2, Ц2.6): полоса с выходом и карточкой «перерыв»,
 * доска в полосе, поле `match`, панель взрослого, плашка подкрепления. Логика — модели `model/*` и домен; здесь вид.
 */
import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Animated, Easing, Platform, Pressable, useColorScheme, View, type Insets } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { useChildT } from '../../../i18n';
import { abaAdultPanel, abaAdultPanelColors, abaAdultSheet, abaInstruction, abaBoardCell, abaBreak, abaBreakTrace, abaControls, abaLayout, abaRefusalPause, abaReinforcementOverlay, abaTokenBoard, abaVisiblePraise, ABA_CONTROL_STROKE, ABA_STRIP_SILHOUETTE, ABA_STRIP_SILHOUETTE_GAP, abaTypography } from '../../../design/abaTokens';
import { parentColors, parentPressed, parentTypography } from '../../../design/parentTokens';
import { radii, typography } from '../../../design/tokens';
import { AbaText } from '../AbaText';
import type { PromptVisualPlan } from '../../../domain/abaPrompting';
import type { PanelButton } from '../../../domain/abaScoring';
import { BotoFigure } from '../../BotoFigure';
import { useAbaClock } from '../clock';
import { ChildPressable, ControlLip, ExitHold, HoldButton, PlaceholderGlyph, PressOnly, useAbaColors } from '../parts';
import { ReinforcerArt, TokenCell } from '../reinforcer';
import { StimulusPlate } from '../StimulusPlate';
import { abaSpring } from '../motion';

/**
 * Полоса 68: выход удержанием слева, карточка «перерыв» справа (не прячется, без подтверждения). `caption` — строка
 * взрослого справа от выхода (обучающий перерыв со второго приглашения, Ц3.9): родительский `caption` `textMuted`.
 * Без `onExit` место выхода держится пустым: на экране сессии выход один на все кадры (Ц4, огр. 9).
 * Выход и карточка — детские кнопки «Тихого кабинета» (№203): белые, контур `controlInk`, борт `controlLip` под
 * кнопкой (4, в calm 2) за её габаритом — места и зоны нажатия прежние (№198).
 */
/**
 * Знак «принято» (решение 35, `abaVisiblePraise`): сплошной квадрат `ink` в центре полосы, не кнопка и не для чтения
 * экрана. В обычном режиме — одно нарастание масштаба мягкой пружиной `s1` (перелёт не виден), в calm и
 * «уменьшить движение» — смена кадра.
 */
function PraiseMark({ still }: { still: boolean }) {
  const c = useAbaColors();
  const v = abaVisiblePraise;
  const scale = useRef(new Animated.Value(still ? 1 : v.appearFromScale)).current;
  useEffect(() => {
    if (still) return;
    abaSpring(scale, 1, 's1').start();
  }, [scale, still]);
  return (
    <View
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      testID="aba-praise-mark"
      style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' }}
    >
      <Animated.View
        style={{ width: v.size, height: v.size, borderRadius: v.radius, backgroundColor: c[v.color], transform: [{ scale }] }}
      />
    </View>
  );
}

export function TopBar({
  onExit,
  onPause,
  pausePending = false,
  breakCard,
  caption,
  calm = false,
  praiseMark = false,
  still = false,
}: {
  onExit?: () => void;
  /** Пауза взрослого удержанием (2026-12-08) — справа от выхода; без пропа места нет. */
  onPause?: () => void;
  /** Пауза принята на кадре подкрепления или перерыва — наступит в его конце: строка взрослому у кнопки. */
  pausePending?: boolean;
  /**
   * `null` — карточки на этом экране нет (перерыв, конец). `highlight` — статичный контур 6 (пауза после «Отказ»,
   * принятая просьба). `onHold` — палец лёг / снят: смена кадра на обмен его ждёт (Ц4, огр. 1).
   */
  breakCard: { frameShownAt: number; onTap: (at: number) => void; highlight?: boolean; onHold?: (down: boolean) => void } | null;
  caption?: string;
  /** Calm: борт детских кнопок 2 вместо 4 (`abaControlLip`); без пропа — 4. */
  calm?: boolean;
  /** Знак «принято» у похвалы без жетона (`abaVisiblePraise`, решение 35) — в центре полосы. */
  praiseMark?: boolean;
  /** Calm или «уменьшить движение»: знак появляется сменой кадра. */
  still?: boolean;
}) {
  const { t } = useTranslation();
  const c = useAbaColors();
  const scheme = useColorScheme() === 'dark' ? 'dark' : 'light';
  const w = abaBreak.trainingWait;
  return (
    <View style={{ height: abaLayout.topBar, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
      {praiseMark && <PraiseMark still={still} />}
      {/* выход и пауза — одной группой слева: `space-between` полосы не уводит паузу в середину */}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: abaControls.pauseGap }}>
        {onExit ? (
          <ExitHold onExit={onExit} label={t('abaSession.exit')} hintLabel={t('abaSession.exitHint')} calm={calm} />
        ) : (
          <View style={{ width: abaControls.exitSize, height: abaControls.exitSize }} />
        )}
        {onPause && <HoldButton onDone={onPause} label={t('abaSession.pause')} hintLabel={t('abaSession.pauseHint')} glyph="word" testID="aba-pause" calm={calm} />}
        {onPause && pausePending && !praiseMark && (
          // поверх соседей, как подсказка «держите»: строка не сдвигает подпись взрослому и карточку; пока виден знак
          // «принято», строки нет — она закрыла бы последствие ребёнку (child-ux-specialist 2026-12-11)
          <View
            testID="aba-pause-pending"
            style={{ position: 'absolute', left: 2 * abaControls.exitSize + abaControls.pauseGap + 8, padding: 4, borderRadius: radii.sm, backgroundColor: c.background }}
          >
            <AbaText type={typography.caption} color={c.ink} max={1.2} lines={2}>
              {t('abaSession.pausePending')}
            </AbaText>
          </View>
        )}
      </View>
      {caption !== undefined && (
        <AbaText
          testID="aba-adult-caption"
          type={parentTypography.caption}
          color={parentColors[scheme][w.color]}
          max={w.maxFontSizeMultiplier}
          lines={w.lines}
          style={{ flex: 1, marginLeft: 16, textAlign: 'left' }}
          adjustsFontSizeToFit
          minimumFontScale={abaAdultPanel.minimumFontScale}
        >
          {caption}
        </AbaText>
      )}
      {breakCard && (
        <View style={{ width: abaLayout.breakCard, height: abaLayout.breakCard }}>
          <ControlLip radius={radii.md} calm={calm} testID="aba-break-card-lip" />
          <ChildPressable
            frameShownAt={breakCard.frameShownAt}
            onCommit={breakCard.onTap}
            onDownAt={breakCard.onHold && (() => breakCard.onHold!(true))}
            onUpAt={breakCard.onHold && (() => breakCard.onHold!(false))}
            testID="aba-break-card"
            accessibilityLabel={t('abaSession.breakCard')}
            style={{
              width: abaLayout.breakCard,
              height: abaLayout.breakCard,
              borderRadius: radii.md,
              borderWidth: breakCard.highlight ? abaRefusalPause.cardContour : ABA_CONTROL_STROKE,
              borderColor: c.controlInk,
              backgroundColor: c.controlFill,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <PlaceholderGlyph name="pause_bars" size={32} color={c.controlInk} />
          </ChildPressable>
        </View>
      )}
    </View>
  );
}

/**
 * След принятой просьбы о перерыве (`abaBreakTrace`, Ц4 огр. 3): просьбу приняли на плашке или жетоне за участие, а
 * по процедуре сначала обмен и доступ. Карточка «перерыв» в принятом виде поверх строки 72 справа — до экрана
 * перерыва. Не кнопка: касание — только сжатие, без звука и действия.
 */
export function BreakTrace({ top }: { top: number }) {
  const { t } = useTranslation();
  const c = useAbaColors();
  const b = abaBreakTrace;
  return (
    <View style={{ position: 'absolute', top, right: 16 }} testID="aba-break-trace">
      <PressOnly accessibilityLabel={t('abaSession.breakCard')} selected>
        <View
          style={{
            width: b.size,
            height: b.size,
            borderRadius: radii.md,
            borderWidth: b.stroke,
            borderColor: c.controlInk,
            backgroundColor: c.controlFill,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <PlaceholderGlyph name="pause_bars" size={b.glyphSize} color={c.controlInk} />
        </View>
      </PressOnly>
    </View>
  );
}

/** Доска в полосе пробы: силуэт «работаю за…» и ячейки по рабочему размеру; жетон уже стоит, без анимации. */
export function TokenStrip({
  reinforcerId,
  size,
  earned,
  dropping,
}: {
  reinforcerId: string | null;
  size: number;
  earned: number;
  /** Жетон за участие падает в ячейку `earned` (Ц4.1); calm и reduce motion — не передаётся, жетон появляется. */
  dropping?: { fromPt: number; ms: number };
}) {
  return (
    <View
      testID="aba-token-strip"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{ height: abaLayout.tokenBoard, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: ABA_STRIP_SILHOUETTE_GAP }}
    >
      {reinforcerId && <ReinforcerArt id={reinforcerId} size={ABA_STRIP_SILHOUETTE} silhouette />}
      {Array.from({ length: size }, (_, i) => (
        <View key={i}>
          <TokenCell size={abaTokenBoard.size} filled={i < earned} testID={i < earned ? 'aba-strip-token-filled' : 'aba-strip-token-empty'} />
          {dropping && i === earned && <DroppingToken size={abaTokenBoard.size} fromPt={dropping.fromPt} delayMs={0} ms={dropping.ms} testID="aba-strip-token-dropping" />}
        </View>
      ))}
    </View>
  );
}

/** Метка подсказки L1: шеврон 32 над образцом (полоса 40). */
function Chevron({ color }: { color: string }) {
  return (
    <Svg width={32} height={32} viewBox="0 0 24 24" testID="aba-hint-chevron">
      <Path d="M5 9l7 7 7-7" stroke={color} strokeWidth={3} fill="none" strokeLinecap="round" />
    </Svg>
  );
}

/** Плита `match`: белая, контур 3; касание — контур 6 внутрь; неактивная — штриховка (Ц2.5). */
function Plate({
  stimulusId,
  size,
  selected,
  inactive,
  frameShownAt,
  onTap,
  testID,
  label,
  sample,
  hitSlop,
}: {
  stimulusId: string | null;
  size: number;
  hitSlop?: Insets;
  selected: boolean;
  inactive: boolean;
  frameShownAt: number;
  onTap: (at: number, outside?: boolean) => void;
  testID: string;
  label: string;
  /** Плита образца: касание по правилу `abaSampleTap`, а не выбора. */
  sample?: boolean;
}) {
  const c = useAbaColors();
  return (
    <ChildPressable
      frameShownAt={frameShownAt}
      onCommit={onTap}
      sample={sample}
      hitSlop={hitSlop}
      testID={testID}
      accessibilityLabel={label}
      style={{
        width: size,
        height: size,
        borderRadius: radii.md,
        borderWidth: selected ? 6 : ABA_CONTROL_STROKE,
        borderColor: c.plateOutline,
        backgroundColor: inactive ? c.inactiveHatch : c.plate,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      {stimulusId && <StimulusPlate stimulusId={stimulusId} size={size - 16} />}
    </ChildPressable>
  );
}

/**
 * Поле `match`: полоса подсказки 40 (шеврон над образцом на L1+), образец по центру, 24, варианты в ряд. `empty` —
 * межпробная пауза или обучение карточке: пустые белые плиты (без стимулов), позиции не меняются.
 */
export function MatchField({
  sampleId,
  field,
  visual,
  sampleTouched,
  activeIds,
  chosenId,
  sampleSize,
  choiceSize,
  frameShownAt,
  empty,
  onSample,
  onOption,
  sampleHitSlop,
}: {
  sampleId: string;
  field: readonly string[];
  visual: PromptVisualPlan | null;
  sampleTouched: boolean;
  activeIds: readonly string[];
  chosenId: string | null;
  sampleSize: number;
  choiceSize: number;
  frameShownAt: number;
  empty: boolean;
  /** `nearHand` — касание засчитано в зоне руки за краем плиты (шаг «Коснись», №212). */
  onSample: (at: number, nearHand?: boolean) => void;
  onOption: (id: string, at: number) => void;
  /** Зона касания образца за его краем (шаг «Коснись», рука L3, №212); в пробах `match` её нет. */
  sampleHitSlop?: Insets;
}) {
  const { t } = useTranslation();
  const c = useAbaColors();
  const mark = !empty && visual?.focus?.on === 'sample';
  return (
    <View style={{ alignItems: 'center' }} testID="aba-match-field">
      <View style={{ height: abaLayout.hintBand, justifyContent: 'flex-end', paddingBottom: 2 }}>
        {mark && (
          // касание метки — касание образца (`abaSampleTap.markCounts`): соседней плиты над образцом нет
          <ChildPressable frameShownAt={frameShownAt} onCommit={onSample} sample testID="aba-sample-mark" accessibilityLabel={t('abaSession.sample')}>
            <Chevron color={c.ink} />
          </ChildPressable>
        )}
      </View>
      <Plate
        stimulusId={empty ? null : sampleId}
        size={sampleSize}
        selected={!empty && sampleTouched}
        inactive={false}
        frameShownAt={frameShownAt}
        onTap={onSample}
        sample
        hitSlop={sampleHitSlop}
        testID="aba-sample"
        label={t('abaSession.sample')}
      />
      {/* Android не доставляет касание за пределы родителя: под зоной руки (шаг «Коснись», №212) — место внизу */}
      <View style={{ flexDirection: 'row', gap: 24, marginTop: Math.max(24, sampleHitSlop?.bottom ?? 0) }}>
        {field.map((id, i) => (
          <Plate
            key={`${i}-${id}`}
            stimulusId={empty ? null : id}
            size={choiceSize}
            selected={!empty && chosenId === id}
            inactive={!empty && !activeIds.includes(id)}
            frameShownAt={frameShownAt}
            onTap={(at) => onOption(id, at)}
            testID={`aba-option-${i}`}
            label={t('abaSession.option', { n: i + 1 })}
          />
        ))}
      </View>
    </View>
  );
}

const PANEL_LABEL: Record<PanelButton, string> = {
  correct: 'abaPanel.correct',
  approximation: 'abaPanel.close',
  incorrect: 'abaPanel.incorrect',
  adult_prompted: 'abaPanel.prompted',
  refusal: 'abaPanel.refused',
  l4_done: 'abaPanel.together',
  l4_resisted: 'abaPanel.resisted',
  l4_skipped: 'abaPanel.skip',
  adult_completed: 'abaPanel.stepAlone',
};

/**
 * Панель взрослого (Ц2.2 / №159): места кнопок постоянные — ряд 1 «Верно · Почти · Неверно» (у `match` пуст) или
 * карточка L4; ряд 2 «Была подсказка» · «Отказ» у нижнего края. `caption` — подсказка взрослому вместо ряда 1.
 *
 * Вид — лист «Тихого кабинета» (№203, п. 5): заливка `zone`, скруглённый верх 24 и кромка 2 `edge` по верху; кнопки
 * белые, граница 1.5 `edge`, радиус 14 — без контура 3 и борта детских кнопок. Заголовка «Для взрослого» нет: его
 * заменяют лист и кромка. Подпись — одна строка `abaTypography.sheetCaption` 14/20 500 чернилами `caption` (11.85 к
 * листу), длинная ужимается до `minimumFontScale` 0.86. Кромка входит в верхнее поле (`padding − edge`), поэтому ряды
 * и кнопки стоят там же, где по `abaAdultPanelTier` (№198). Низ: заливка уходит под нижний системный отступ
 * (`insetBottom`), кнопки — над ним.
 */
export function AdultPanel({
  buttons,
  height,
  insetBottom,
  caption,
  pressed,
  onPress,
  onHold,
}: {
  buttons: readonly PanelButton[];
  height: number;
  insetBottom: number;
  caption?: string;
  pressed: PanelButton | null;
  /** `at` — касание вниз (`respondedAt: 'touch_down'`); действие — по отпусканию внутри кнопки. */
  onPress: (b: PanelButton, at: number) => void;
  /** Палец лёг на кнопку / снят — или панель ушла с экрана, пока он лежал (Ц4, огр. 1: смена кадра ждёт «Отказ»). */
  onHold?: (b: PanelButton, down: boolean) => void;
}) {
  const { t } = useTranslation();
  const clock = useAbaClock();
  const downAt = useRef<Partial<Record<PanelButton, number>>>({});
  const holding = useRef<PanelButton | null>(null);
  const onHoldRef = useRef(onHold);
  onHoldRef.current = onHold;
  useEffect(
    () => () => {
      if (holding.current) onHoldRef.current?.(holding.current, false);
    },
    [],
  );
  const scheme = useColorScheme() === 'dark' ? 'dark' : 'light';
  const p = abaAdultPanelColors(scheme);
  const pressedFill = parentPressed[scheme].card;
  const has = (b: PanelButton) => buttons.includes(b);
  const l4 = has('l4_done') || has('l4_resisted');
  const row1: (PanelButton | null)[] = l4 ? ['l4_done', 'l4_resisted'] : has('correct') ? ['correct', 'approximation', 'incorrect'] : [];
  // «Пропустить» без карточки L4 (обучение карточке «перерыв») — на месте «Отказ», справа в ряду 2
  const right: PanelButton | null = has('refusal') ? 'refusal' : !l4 && has('l4_skipped') ? 'l4_skipped' : null;
  const row2: (PanelButton | null)[] = [l4 ? (has('l4_skipped') ? 'l4_skipped' : null) : has('adult_prompted') ? 'adult_prompted' : null, right];
  const pad = abaAdultPanel.padding;
  const edge = abaAdultSheet.edge;
  const button = (b: PanelButton | null, i: number) =>
    b === null ? (
      <View key={i} style={{ flex: 1 }} />
    ) : (
      <Pressable
        key={b}
        // случайное касание ладонью ребёнка не необратимо: срабатывает отпускание, время — касания вниз
        onPressIn={() => {
          downAt.current[b] = clock.now();
          holding.current = b;
          onHold?.(b, true);
        }}
        onPressOut={() => {
          if (holding.current !== b) return;
          holding.current = null;
          onHold?.(b, false);
        }}
        onPress={() => onPress(b, downAt.current[b] ?? clock.now())}
        testID={`aba-panel-${b}`}
        accessibilityRole="button"
        accessibilityState={{ selected: pressed === b }}
        style={{
          flex: 1,
          // во всю высоту ряда: у ряда 1 `alignItems: 'center'` сжимал кнопку до строки текста (22 pt вместо 48;
          // `child-ux-specialist`, этап F)
          alignSelf: 'stretch',
          borderRadius: abaAdultSheet.buttonRadius,
          // «нажата» (и в очереди, `pressed_queued`) — не толщиной: граница 1.5 у обоих видов, подпись не сдвигается
          // и контура 3 в зоне нет; у нажатой граница чернилами и заливка `parentPressed.card`
          borderWidth: abaAdultSheet.buttonBorder,
          borderColor: pressed === b ? p.label : p.border,
          backgroundColor: pressed === b ? pressedFill : p.button,
          alignItems: 'center',
          justifyContent: 'center',
          paddingHorizontal: abaAdultPanel.labelPadX,
        }}
      >
        <AbaText
          type={abaTypography.panelLabel}
          color={p.label}
          max={abaAdultPanel.maxFontSizeMultiplier}
          // одно слово — одна строка: при двух RN переносит слово по буквам вместо ужатия
          lines={t(PANEL_LABEL[b]).includes(' ') ? abaAdultPanel.labelLines : 1}
          style={{ textAlign: 'center' }}
          minimumFontScale={abaAdultPanel.minimumFontScale}
          adjustsFontSizeToFit
        >
          {t(PANEL_LABEL[b])}
        </AbaText>
      </Pressable>
    );
  return (
    <View
      testID="aba-adult-panel"
      style={{
        height: height + Math.max(0, insetBottom - pad),
        backgroundColor: p.band,
        borderTopLeftRadius: abaAdultSheet.radius,
        borderTopRightRadius: abaAdultSheet.radius,
        borderTopWidth: edge,
        borderTopColor: p.edge,
        padding: pad,
        paddingTop: pad - edge,
        paddingBottom: Math.max(pad, insetBottom),
        gap: 12,
      }}
    >
      <View style={{ flex: 1, flexDirection: 'row', gap: 8, alignItems: 'center' }}>
        {caption && row1.length === 0 ? (
          <AbaText
            testID="aba-panel-caption"
            type={abaTypography.sheetCaption}
            color={p.caption}
            max={abaAdultPanel.maxFontSizeMultiplier}
            lines={1}
            style={{ flex: 1 }}
            adjustsFontSizeToFit
            minimumFontScale={abaAdultPanel.minimumFontScale}
          >
            {caption}
          </AbaText>
        ) : (
          row1.map(button)
        )}
      </View>
      <View style={{ flex: 1, flexDirection: 'row', gap: 8 }}>{row2.map(button)}</View>
    </View>
  );
}

const NATIVE_DRIVER = Platform.OS !== 'web';

/**
 * Жетон падает в ячейку с `fromPt` выше за `ms`, начиная через `delayMs` (до этого не виден): на плашке (Ц2.6, Ц4.0
 * п. 1 — падение приводит взгляд к доске) и в полосе (жетон за участие, Ц4.1). Calm и reduce motion его не рисуют.
 * Посадка — первое касание ячейки в конце падения; после неё жетон сплющивается и выпрямляется пружиной `s2`, без
 * отскока вверх (2026-12-03, «анимации живее») — сроки посадки и звука не меняются.
 */
export function DroppingToken({ size, fromPt, delayMs, ms, testID }: { size: number; fromPt: number; delayMs: number; ms: number; testID: string }) {
  const p = useRef(new Animated.Value(0)).current;
  const flat = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    let settle: Animated.CompositeAnimation | null = null;
    const a = Animated.timing(p, { toValue: 1, delay: delayMs, duration: ms, easing: Easing.in(Easing.quad), useNativeDriver: NATIVE_DRIVER });
    a.start(({ finished }) => {
      if (!finished) return;
      flat.setValue(1);
      settle = abaSpring(flat, 0, 's2');
      settle.start();
    });
    return () => {
      a.stop();
      settle?.stop();
    };
  }, [p, flat, delayMs, ms]);
  const squash = abaReinforcementOverlay.tokenSquash;
  return (
    <Animated.View
      style={{
        position: 'absolute',
        opacity: p.interpolate({ inputRange: [0, 0.001, 1], outputRange: [0, 1, 1] }),
        transform: [
          { translateY: p.interpolate({ inputRange: [0, 1], outputRange: [-fromPt, 0] }) },
          { scaleX: flat.interpolate({ inputRange: [0, 1], outputRange: [1, squash.x] }) },
          { scaleY: flat.interpolate({ inputRange: [0, 1], outputRange: [1, squash.y] }) },
        ],
      }}
    >
      <TokenCell size={size} filled testID={testID} />
    </Animated.View>
  );
}

/**
 * Плашка подкрепления (раздел 6, Ц2.6): ложится от доски до низа зоны стимула, Boto `cheer`, крупная доска, подпись.
 * Тап по ней ничего не делает. `landed` — жетон уже в ячейке (до приземления новая ячейка пустая; `moving` — жетон
 * падает в неё 120 → 340, Ц4.0 п. 1). Boto статичен: ни смены позы, ни анимации речи (Ц4, огр. 6).
 */
export function ReinforcementOverlay({
  size,
  earnedBefore,
  landed,
  calm,
  moving,
  height,
}: {
  size: number;
  earnedBefore: number;
  landed: boolean;
  calm: boolean;
  moving: boolean;
  height: number;
}) {
  const { t } = useTranslation();
  const childT = useChildT();
  const c = useAbaColors();
  const o = abaReinforcementOverlay;
  const earned = earnedBefore + (landed ? 1 : 0);
  return (
    <View
      testID="aba-reinforcement"
      pointerEvents="none"
      style={{
        height,
        borderRadius: o.radius,
        borderWidth: o.stroke,
        borderColor: calm ? c.reinforcement : c.controlInk,
        backgroundColor: calm ? c.background : c.reinforcement,
        padding: o.pad,
        alignItems: 'center',
        justifyContent: 'center',
        gap: o.gap,
      }}
    >
      <BotoFigure pose="cheer" size={o.boto} crop accessibilityLabel={t('abaSession.boto')} testID="aba-reinforcement-boto" />
      <View style={{ flexDirection: 'row', gap: abaTokenBoard.gap }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        {Array.from({ length: size }, (_, i) => (
          <View key={i}>
            <TokenCell size={abaBoardCell(311, size)} filled={i < earned} testID={i < earned ? 'aba-overlay-token-filled' : 'aba-overlay-token-empty'} />
            {moving && !landed && i === earnedBefore && (
              <DroppingToken size={abaBoardCell(311, size)} fromPt={o.tokenDropFromPt} delayMs={o.tokenDropAtMs} ms={o.tokenDropMs} testID="aba-overlay-token-dropping" />
            )}
          </View>
        ))}
      </View>
      <AbaText type={typography.subtitle} color={calm ? c.ink : c.onReinforcement} max={abaInstruction.maxFontSizeMultiplier} lines={abaInstruction.lines} style={{ textAlign: 'center', minHeight: o.caption }}>
        {childT('abaReinforcement.token')}
      </AbaText>
    </View>
  );
}
