/**
 * Общие детали детских экранов ABA (этап 11, направление `docs/design/aba-screens-2026-10-25.md`): цвета режима,
 * глифы-заглушки для недостающих иконок, выход удержанием, детская кнопка с правилом касания (`abaTouchCommits`).
 * Цвета и размеры — только токены `design/abaTokens.ts`.
 */
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { Pressable, useColorScheme, View, type GestureResponderEvent, type Insets, type LayoutChangeEvent, type StyleProp, type ViewStyle } from 'react-native';
import Svg, { Circle, Path, Rect } from 'react-native-svg';

import { abaColors, abaControlLip, abaControls, abaNonTrialRow, ABA_CONTROL_STROKE, abaSampleTap, abaTouchCommits, inactiveChoice, type AbaColors } from '../../design/abaTokens';
import { useDesign } from '../../design';
import { radii, typography } from '../../design/tokens';
import { AbaText } from './AbaText';
import { useAbaClock } from './clock';
import { Icon } from '../Icon';

export function useAbaColors(): AbaColors {
  return abaColors[useColorScheme() === 'dark' ? 'dark' : 'light'];
}

/** Системное «уменьшить движение»: вместе с calm — только смены кадра (полёт жетонов, раскрытие и сворачивание сцены). */
/** Системное «уменьшить движение» — общий хук темы (этап B аудита 2026-11-09); здесь — для прежних импортов. */
export { useReduceMotion } from '../../design/useReduceMotion';

/**
 * Глифы, которых ещё нет в `ICONS` (`ui-replay`), рисунок которых не годится (`pause_bars` — «перерыв»: у сплошного и
 * контурного svg разный внешний габарит, на втором приглашении прыгнет — ждёт перерисовки, `design-lead`, этап F) или
 * есть только с контуром набора (`map` — геометрия `ui-map.svg` одним цветом для «Готово», Ц3.8): простая геометрия
 * кодом до ассета (скилл `asset-pipeline`). Одноцветные, как иконки направления. `stroke` — штрих контурного глифа в
 * pt на его размере (планки 120 второго приглашения — 6, Ц3.1).
 */
export function PlaceholderGlyph({
  name,
  size,
  color,
  stroke,
  cut,
}: {
  name: 'pause_bars' | 'pause_bars_outline' | 'ui-replay' | 'map' | 'check';
  size: number;
  color: string;
  stroke?: number;
  /** Цвет выреза сгибов у `map` — заливка кнопки под глифом. */
  cut?: string;
}) {
  const s = size;
  const sw = stroke === undefined ? 2 : (stroke * 24) / size;
  // явный `stroke` (планки 120) — штрих внутрь, габарит как у сплошных; по умолчанию (32 на «Вернуться») — по центру
  // линии: внутрь штрих 2 закрасил бы планку шириной 4 целиком, и «опустевшие» планки читались бы сплошными (V-4б)
  const inset = stroke === undefined ? 0 : sw / 2;
  return (
    <Svg width={s} height={s} viewBox="0 0 24 24" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {name === 'pause_bars' && (
        <>
          <Rect x={6} y={4} width={4} height={16} rx={1} fill={color} />
          <Rect x={14} y={4} width={4} height={16} rx={1} fill={color} />
        </>
      )}
      {name === 'pause_bars_outline' && (
        <>
          {/* штрих внутрь: внешний габарит совпадает со сплошными планками — смена кадра без прыжка */}
          <Rect x={6 + inset} y={4 + inset} width={4 - 2 * inset} height={16 - 2 * inset} rx={1} stroke={color} strokeWidth={sw} fill="none" />
          <Rect x={14 + inset} y={4 + inset} width={4 - 2 * inset} height={16 - 2 * inset} rx={1} stroke={color} strokeWidth={sw} fill="none" />
        </>
      )}
      {/* силуэт `ui-map.svg` (сложенная карта) одним цветом: заливка, сгибы — вырезом цвета `cut` (Ц3.8, огр. 8) */}
      {name === 'map' && (
        <>
          <Path d="M1.9 6.4l6.8-2.6 6.8 2.6 6.8-2.6v13.9l-6.8 2.6-6.8-2.6-6.8 2.6z" fill={color} />
          <Path d="M8.6 3.8v13.9M15.4 6.4v13.9" stroke={cut ?? 'none'} strokeWidth={1.5} strokeLinecap="round" />
        </>
      )}
      {/* галочка «Готово» в сборке «только ABA»: карты там нет (правка 6), геометрия `ui-check.svg` одним цветом */}
      {name === 'check' && <Path d="M4.5 12.5l5 5L19.5 7" stroke={color} strokeWidth={3.2} fill="none" strokeLinecap="round" strokeLinejoin="round" />}
      {name === 'ui-replay' && <Path d="M12 5a7 7 0 1 1-6.6 4.7M5 4v5h5" stroke={color} strokeWidth={2} fill="none" strokeLinecap="round" />}
    </Svg>
  );
}

/**
 * Детская кнопка ABA: касание засчитывается по правилу `abaTouchCommits` (пункт 4 проверки цикла 2) — начато не
 * раньше показа кадра (`frameShownAt`), только первый палец, отпущено внутри цели со сдвигом < 10 pt.
 */
export function ChildPressable({
  frameShownAt,
  onCommit,
  onDownAt,
  onUpAt,
  sample,
  disabled,
  children,
  style,
  testID,
  accessibilityLabel,
  hitSlop,
}: {
  frameShownAt: number;
  /** `outside` — касание засчитано за краем элемента, в зоне `hitSlop` (касание у руки, №212). */
  onCommit: (at: number, outside?: boolean) => void;
  /** Зона касания за краем — только у образца шага «Коснись», пока показана рука L3 (№212). */
  hitSlop?: Insets;
  /** Момент касания (для очереди панели взрослого и «активности» пробы) — даже если касание не засчитается. */
  onDownAt?: (at: number) => void;
  /** Палец снят — или цель ушла с экрана, пока он лежал (смена кадра ждёт касание, Ц4 огр. 1). */
  onUpAt?: (at: number) => void;
  /** Касание образца, а не выбор (`abaSampleTap`): без порога сдвига и любым пальцем. */
  sample?: boolean;
  disabled?: boolean;
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  testID?: string;
  accessibilityLabel?: string;
}) {
  const clock = useAbaClock();
  const down = useRef<{ at: number; x: number; y: number; id: number } | null>(null);
  const box = useRef<{ w: number; h: number } | null>(null);
  const pressing = useRef(false);
  const lastUp = useRef(-Infinity);
  const onUpRef = useRef(onUpAt);
  onUpRef.current = onUpAt;
  useEffect(
    () => () => {
      if (pressing.current) onUpRef.current?.(clock.now());
    },
    [clock],
  );
  // Номер физического касания: растёт, когда палец лёг, а ни один путь (`Pressable`, нативный жест) не держит касание
  // и другой путь не закончил касание в эту же миллисекунду (поток JS подвис — события обоих путей пришли пачкой).
  // Оба пути одного касания видят один номер, даже при одинаковых часах (`qa-engineer` 2026-12-03).
  const touchSeq = useRef(0);
  const nativeDown = useRef<number | null>(null);
  const pressEndAt = useRef(-Infinity);
  const nativeEndAt = useRef(-Infinity);
  const onPressIn = (e: GestureResponderEvent) => {
    const at = clock.now();
    if (!pressing.current && nativeDown.current === null && at > nativeEndAt.current) touchSeq.current += 1;
    down.current = { at, x: e.nativeEvent?.pageX ?? 0, y: e.nativeEvent?.pageY ?? 0, id: Number(e.nativeEvent?.identifier ?? 0) };
    pressing.current = true;
    onDownAt?.(at);
  };
  const onPressOut = () => {
    if (!pressing.current) return;
    pressing.current = false;
    const at = clock.now();
    pressEndAt.current = at;
    // «снят» мог уже сказать нативный жест образца — во время этого же касания
    if (sample && down.current && lastUp.current > down.current.at) return;
    lastUp.current = at;
    onUpAt?.(at);
  };
  // Образец: одно касание может прийти и от `Pressable`, и от нативного жеста — засчитываем первое (`abaSampleTap`):
  // второй путь того же касания не засчитывает.
  const committedSeq = useRef(-1);
  const commit = (at: number, outside: boolean) => {
    if (sample) {
      if (committedSeq.current === touchSeq.current) return;
      committedSeq.current = touchSeq.current;
    }
    if (outside) onCommit(at, true);
    else onCommit(at);
  };
  const isOutside = (lx: unknown, ly: unknown) => {
    // за краем — только когда у элемента есть зона `hitSlop` и известен его размер
    const b = box.current;
    return Boolean(hitSlop && b && typeof lx === 'number' && typeof ly === 'number' && (lx < 0 || ly < 0 || lx > b.w || ly > b.h));
  };
  const onPress = (e: GestureResponderEvent) => {
    // нажатие без «лёг» (экранный чтец) — отдельное касание
    if (!down.current && nativeDown.current === null) touchSeq.current += 1;
    const d = down.current ?? { at: clock.now(), x: 0, y: 0, id: 0 };
    down.current = null;
    const slop = Math.hypot((e.nativeEvent?.pageX ?? d.x) - d.x, (e.nativeEvent?.pageY ?? d.y) - d.y);
    if (abaTouchCommits({ startedAt: d.at, frameShownAt, pointerIndex: d.id, endedInside: true, slopPt: slop }, sample ? 'sample' : 'choice')) {
      commit(clock.now(), isOutside(e.nativeEvent?.locationX, e.nativeEvent?.locationY));
    }
  };
  // Нативный жест образца: второй палец и сдвиг, которые `Pressable` на Android не получает (тест 2026-12-02).
  // Обработчики жеста читают актуальное через `latest`: жест создаётся один раз на образец.
  // вид нажатия и у касания, дошедшего только до жеста (второй палец): иначе ребёнок жмёт ещё раз (`child-ux` 2026-12-03)
  const [nativePressed, setNativePressed] = useState(false);
  // отпущено за краем — как у `Pressable`: та же удерживающая зона (`pressRetentionOffset`), иначе смазанное касание
  // вторым пальцем в 5 pt за краем не засчиталось бы, а первым — засчиталось
  const endedInside = (x: number, y: number) => {
    const b = box.current;
    if (!b) return true;
    const r = hitSlop ?? abaSampleTap.retentionPt;
    return x >= -(r.left ?? 0) && y >= -(r.top ?? 0) && x <= b.w + (r.right ?? 0) && y <= b.h + (r.bottom ?? 0);
  };
  const latest = useRef({ commit, isOutside, endedInside, frameShownAt, onDownAt });
  latest.current = { commit, isOutside, endedInside, frameShownAt, onDownAt };
  const tap = useMemo(() => {
    const g = Gesture.Tap()
      .runOnJS(true)
      .enabled(Boolean(sample) && !disabled)
      .maxDuration(abaSampleTap.maxHoldMs)
      .shouldCancelWhenOutside(false)
      .onBegin(() => {
        const at = clock.now();
        if (!pressing.current && nativeDown.current === null && at > pressEndAt.current) touchSeq.current += 1;
        nativeDown.current = at;
        setNativePressed(true);
        latest.current.onDownAt?.(at);
      })
      .onEnd((e, success) => {
        const started = nativeDown.current;
        const l = latest.current;
        if (!success || started === null) return;
        if (abaTouchCommits({ startedAt: started, frameShownAt: l.frameShownAt, pointerIndex: 0, endedInside: l.endedInside(e.x, e.y), slopPt: 0 }, 'sample')) {
          l.commit(clock.now(), l.isOutside(e.x, e.y));
        }
      })
      .onFinalize(() => {
        const at = clock.now();
        const started = nativeDown.current ?? at;
        nativeDown.current = null;
        nativeEndAt.current = at;
        setNativePressed(false);
        // «палец снят» — один раз: его же говорит `Pressable`, если касание пришло и к нему
        if (pressing.current || lastUp.current > started) return;
        lastUp.current = at;
        onUpRef.current?.(at);
      });
    const tagged = testID ? g.withTestId(`${testID}-native`) : g;
    return hitSlop ? tagged.hitSlop(hitSlop) : tagged;
  }, [sample, disabled, hitSlop, clock, testID]);
  const pressable = (
    // отклик на касание — сжатие 0.94 до отпускания у любой детской цели, и у неактивной (`inactiveChoice.tapPress`)
    <Pressable
      onPressIn={onPressIn}
      onPressOut={onPressOut}
      onPress={onPress}
      disabled={disabled}
      // размер — у образца всегда: зона руки появляется на L3 у уже стоящей плиты, нового `onLayout` тогда не будет
      {...(sample || hitSlop ? { onLayout: (ev: LayoutChangeEvent) => (box.current = { w: ev.nativeEvent.layout.width, h: ev.nativeEvent.layout.height }) } : {})}
      {...(hitSlop ? { hitSlop, pressRetentionOffset: hitSlop } : {})}
      style={({ pressed }) => [style, pressed || nativePressed ? { transform: [{ scale: inactiveChoice.tapPress.scale }] } : null]}
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
    >
      {children}
    </Pressable>
  );
  if (!sample) return pressable;
  return <GestureDetector gesture={tap}>{pressable}</GestureDetector>;
}

/**
 * Борт детской кнопки ABA («Тихий кабинет», №203): серый уступ `controlLip` под белой кнопкой — 4 pt, в calm 2
 * (`abaControlLip`). Рисуется за габаритом кнопки (сдвиг вниз, `overflow` видим), поэтому раскладка, слоты и зона
 * нажатия не меняются (№198). Родитель — `View` размером с кнопку; борт ставится первым ребёнком, кнопка — поверх.
 * Границу кнопки несёт контур `controlInk`, борт — только «это можно нажать». Спокойный режим берётся из темы
 * (`useDesign().calmMode`, корень оборачивает экраны настройками ребёнка) — вызывающим не нужно его протаскивать.
 */
export function ControlLip({ radius, calm = false, testID }: { radius: number; calm?: boolean; testID?: string }) {
  const c = useAbaColors();
  const calmTheme = useDesign().calmMode;
  const h = calm || calmTheme ? abaControlLip.calm : abaControlLip.height;
  return (
    <View
      testID={testID}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{ position: 'absolute', left: 0, right: 0, top: h, bottom: -h, borderRadius: radius, backgroundColor: c.controlLip, pointerEvents: 'none' }}
    />
  );
}

/**
 * Выход удержанием (`abaControls.exitHoldMs` 1500, первые 300 — без отклика): ребёнок до конца не удержит, взрослый
 * выйдет. Короткий тап — тихая подсказка «держите» на 1200 мс (`exitTapHint`), не выход. Для скринридера —
 * `accessibilityAction` без удержания. Белая кнопка с контуром `controlInk` и бортом `controlLip` (№203).
 */
export function ExitHold({ onExit, label, hintLabel, calm = false }: { onExit: () => void; label: string; hintLabel: string; /** Calm: борт 2 вместо 4. */ calm?: boolean }) {
  return <HoldButton onDone={onExit} label={label} hintLabel={hintLabel} calm={calm} glyph="back" testID="aba-exit" />;
}

/**
 * Кнопка взрослого с удержанием — та же, что выход (`ExitHold`): 1500 мс, первые 300 без отклика, короткий тап —
 * подсказка «держите». Пауза и «Продолжить» (2026-12-08): ребёнок до конца не удержит, поэтому пауза не становится
 * способом уйти от задания. `testID` — у кнопки; у борта и подсказки — с суффиксами `-lip`, `-hint`.
 */
export function HoldButton({
  onDone,
  label,
  hintLabel,
  glyph,
  testID,
  calm = false,
}: {
  onDone: () => void;
  label: string;
  hintLabel: string;
  /** `word` — подпись `label` вместо значка (пауза взрослого). */
  glyph: 'back' | 'play' | 'word';
  testID: string;
  /** Calm: борт 2 вместо 4. */
  calm?: boolean;
}) {
  const c = useAbaColors();
  const clock = useAbaClock();
  const [holding, setHolding] = useState(false);
  const [hint, setHint] = useState(false);
  const cancel = useRef<(() => void) | null>(null);
  const hintCancel = useRef<(() => void) | null>(null);
  // действие в конце удержания видит экран на этот момент, а не на момент касания: за 1500 мс доступ мог дойти до T, и
  // время сцены в журнале (№171) кончается в T, а не в момент выхода
  const onExitRef = useRef(onDone);
  onExitRef.current = onDone;
  useEffect(
    () => () => {
      cancel.current?.();
      hintCancel.current?.();
    },
    [],
  );
  const start = () => {
    const t0 = clock.now();
    const idle = clock.at(t0 + abaControls.exitHoldIdleMs, () => setHolding(true));
    const done = clock.at(t0 + abaControls.exitHoldMs, () => {
      setHolding(false);
      cancel.current = null;
      onExitRef.current();
    });
    cancel.current = () => {
      idle();
      done();
    };
  };
  const stop = () => {
    if (!cancel.current) return;
    cancel.current();
    cancel.current = null;
    setHolding(false);
    setHint(true);
    hintCancel.current?.();
    hintCancel.current = clock.at(clock.now() + abaControls.exitTapHint.durationMs, () => setHint(false));
  };
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center' }}>
      <View style={{ width: abaControls.exitSize, height: abaControls.exitSize }}>
        <ControlLip radius={radii.md} calm={calm} testID={`${testID}-lip`} />
        <Pressable
          onPressIn={start}
          onPressOut={stop}
          accessibilityRole="button"
          accessibilityLabel={label}
          accessibilityActions={[{ name: 'activate', label }]}
          onAccessibilityAction={onDone}
          testID={testID}
          style={{
            width: abaControls.exitSize,
            height: abaControls.exitSize,
            borderRadius: radii.md,
            // у слова кольца удержания нет — удержание видно утолщением контура
            borderWidth: glyph === 'word' && holding ? ABA_CONTROL_STROKE * 2 : ABA_CONTROL_STROKE,
            borderColor: c.controlInk,
            backgroundColor: c.controlFill,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          {glyph === 'word' ? (
            // пауза взрослого — словом, не двумя столбиками: столбики — карточка «перерыв» ребёнка (`pause_bars`)
            <AbaText testID={`${testID}-word`} type={typography.caption} color={c.controlInk} max={1} lines={1} adjustsFontSizeToFit>
              {label}
            </AbaText>
          ) : (
            <Svg width={28} height={28} viewBox="0 0 24 24">
              {glyph === 'back' && <Path d="M15 5l-7 7 7 7" stroke={c.controlInk} strokeWidth={3} fill="none" strokeLinecap="round" />}
              {glyph === 'play' && <Path d="M9 6.5l8 5.5-8 5.5z" stroke={c.controlInk} strokeWidth={3} fill="none" strokeLinejoin="round" />}
              {holding && <Circle cx={12} cy={12} r={11} stroke={c.controlInk} strokeWidth={2} fill="none" />}
            </Svg>
          )}
        </Pressable>
      </View>
      {hint && (
        // поверх соседей, а не в ряду: подсказка не сдвигает заголовок, кольцо и подпись взрослому
        <View
          testID={`${testID}-hint`}
          accessibilityLabel={hintLabel}
          // подсказка не глушит соседнюю кнопку (выход рядом с паузой, child-ux-specialist 2026-12-11)
          pointerEvents="none"
          style={{ position: 'absolute', left: abaControls.exitSize + 8, padding: 4, borderRadius: radii.sm, backgroundColor: c.background }}
        >
          <Icon name="fingerRing" size={32} color="text" tint={c.ink} outline={c.ink} />
        </View>
      )}
    </View>
  );
}

/**
 * Строка 72 вне пробы (`abaNonTrialRow`, Ц3.0 п. 3, Ц3.6): выход удержанием на y 6–66 слева, центр (кольцо доступа,
 * заголовок), справа пустой слот 60. Одна для выбора, сопряжения, обмена, доступа и ожидания цикла — выход не прыгает.
 */
export function NonTrialRow({ onExit, exitLabel, exitHint, children }: { onExit?: () => void; exitLabel: string; exitHint: string; children?: ReactNode }) {
  const r = abaNonTrialRow;
  return (
    <View style={{ height: r.height, flexDirection: 'row', alignItems: 'flex-start', paddingTop: r.exitTopInset }} testID="aba-row-72">
      {/* левый слот выше центра: подсказка «держите» на подложке закрывает заголовок, а не уходит под него */}
      <View style={{ width: r.rightSlot, zIndex: 1 }}>{onExit && <ExitHold onExit={onExit} label={exitLabel} hintLabel={exitHint} />}</View>
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', height: abaControls.exitSize }}>{children}</View>
      <View style={{ width: r.rightSlot }} />
    </View>
  );
}

/**
 * Не цель, но касание не молчит (I-6, `inactiveChoice.tapPress`): сжатие до отпускания, без звука, записи и действия.
 * Для Boto и значков, которые ребёнок трогает на экранах ожидания и обмена.
 */
export function PressOnly({
  children,
  accessibilityLabel,
  selected,
  testID,
}: {
  children: ReactNode;
  accessibilityLabel: string;
  /** Принятая просьба (след карточки «перерыв», Ц4 огр. 3). */
  selected?: boolean;
  testID?: string;
}) {
  return (
    <Pressable
      accessibilityRole="image"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={selected ? { selected: true } : undefined}
      testID={testID}
      style={({ pressed }) => ({ transform: [{ scale: pressed ? inactiveChoice.tapPress.scale : 1 }] })}
    >
      {children}
    </Pressable>
  );
}
