/**
 * Поле шага «коснись картинки» (решение 1, часть В): только образец, без вариантов (`MatchField` с пустым полем). L1 —
 * метка над образцом (та же, что L1 наблюдения `match`); L3 — модель: рука нажимает в центр образца
 * (`TouchModel`, токены `abaSampleTouch.hand` и `model`).
 */
import { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Platform, View } from 'react-native';

import { ABA_HAND_POINT as Hand } from '../../../assets/registry';
import { abaLayout, abaSampleTouch } from '../../../design/abaTokens';
import type { PromptVisualPlan } from '../../../domain/abaPrompting';
import { useAbaClock } from '../clock';
import { MatchField } from './parts';

const NATIVE = Platform.OS !== 'web';

const rad = (deg: number) => (deg * Math.PI) / 180;

/** Где стоит рука: сдвиг её левого верхнего угла от точки касания и начало хода — чистая геометрия токена. */
export function touchHandGeometry(sampleSize: number) {
  const h = abaSampleTouch.hand;
  const side = h.side * sampleSize;
  // кадр повёрнут вокруг своего центра: подушечка пальца от центра кадра после доворота (по часовой, ось y вниз)
  const vx = (h.tip.x - 0.5) * side;
  const vy = (h.tip.y - 0.5) * side;
  const cos = Math.cos(rad(h.rotateDeg));
  const sin = Math.sin(rad(h.rotateDeg));
  const tip = { x: vx * cos - vy * sin, y: vx * sin + vy * cos };
  // палец смотрит вверх-влево, на `axisDeg − rotateDeg` от вертикали: ход начинается с противоположной стороны
  const axis = rad(h.axisDeg - h.rotateDeg);
  return {
    side,
    left: -tip.x - side / 2,
    top: -tip.y - side / 2,
    from: { x: h.travel * Math.sin(axis), y: h.travel * Math.cos(axis) },
  };
}

/**
 * Зона касания образца за краем, пока показана рука L3 (методист 2026-11-27, №212): ребёнок трогает саму руку, а она
 * выходит за плиту. Вниз до 0,2 стороны, вправо до 0,1 — не больше фактического выхода руки в точке касания.
 */
export function touchHandSlop(sampleSize: number): { bottom: number; right: number } {
  const g = touchHandGeometry(sampleSize);
  const over = (edge: number) => Math.max(0, Math.round(edge - sampleSize / 2));
  return { bottom: Math.min(Math.round(0.2 * sampleSize), over(g.top + g.side)), right: Math.min(Math.round(0.1 * sampleSize), over(g.left + g.side)) };
}

/**
 * Модель L3: рука появляется, идёт вдоль пальца к центру образца, стоит и гаснет — `presses` раза (~1,7 с). `still`
 * (calm, reduce motion) — без движения: один показ кадром в точке касания. Новое предъявление L3 (`startedAt`) — ход
 * заново.
 */
function TouchModel({ top, sampleSize, still, startedAt, delayMs = 0 }: { top: number; sampleSize: number; still: boolean; startedAt: number; delayMs?: number }) {
  const clock = useAbaClock();
  const m = abaSampleTouch.model;
  const g = touchHandGeometry(sampleSize);
  const opacity = useRef(new Animated.Value(0)).current;
  const away = useRef(new Animated.Value(1)).current;
  const [on, setOn] = useState(false);

  useEffect(() => {
    if (still) {
      // показ кадром по часам сессии — без анимации прозрачности и сдвига
      const t0 = clock.now() + delayMs;
      const cancels = [clock.at(t0, () => setOn(true)), clock.at(t0 + m.stillShowMs, () => setOn(false))];
      return () => cancels.forEach((cancel) => cancel());
    }
    const press = () =>
      Animated.sequence([
        Animated.timing(away, { toValue: 1, duration: 0, useNativeDriver: NATIVE }),
        Animated.timing(opacity, { toValue: 1, duration: m.appearMs, useNativeDriver: NATIVE }),
        Animated.timing(away, { toValue: 0, duration: m.pressMs, easing: Easing.in(Easing.quad), useNativeDriver: NATIVE }),
        Animated.delay(m.holdMs),
        Animated.timing(opacity, { toValue: 0, duration: m.fadeMs, useNativeDriver: NATIVE }),
      ]);
    const run = Animated.sequence([Animated.delay(delayMs), ...Array.from({ length: m.presses }, press)]);
    run.start();
    return () => {
      run.stop();
      opacity.setValue(0);
      away.setValue(1);
    };
  }, [still, startedAt, delayMs, opacity, away, m, clock]);

  const shift = (to: number) => away.interpolate({ inputRange: [0, 1], outputRange: [0, to] });
  return (
    <Animated.View
      pointerEvents="none"
      testID="aba-touch-model"
      style={{
        position: 'absolute',
        top: top + g.top,
        left: '50%',
        marginLeft: g.left,
        width: g.side,
        height: g.side,
        opacity: still ? (on ? 1 : 0) : opacity,
        transform: still ? [] : [{ translateX: shift(g.from.x) }, { translateY: shift(g.from.y) }],
      }}
    >
      <View style={{ transform: [{ rotate: `${abaSampleTouch.hand.rotateDeg}deg` }] }}>
        <Hand width={g.side} height={g.side} />
      </View>
    </Animated.View>
  );
}

export function SampleTouchField({
  sampleId,
  level,
  touched,
  sampleSize,
  frameShownAt,
  onSample,
  still = false,
  levelStartedAt = frameShownAt,
  modelDelayMs = 0,
  empty = false,
}: {
  sampleId: string;
  level: 0 | 1 | 3;
  touched: boolean;
  sampleSize: number;
  frameShownAt: number;
  /** `nearHand` — касание в зоне руки за краем плиты (L3, №212). */
  onSample: (at: number, nearHand?: boolean) => void;
  /** calm или reduce motion: модель L3 — одним показом кадром, без движения. */
  still?: boolean;
  /** Начало текущего предъявления: новая L3 — ход модели заново. */
  levelStartedAt?: number;
  /** Модель в одном кадре с новой картинкой — показать её позже (`abaSampleTouch.modelDelayMs`). */
  modelDelayMs?: number;
  /** Пауза после «принято»: пустая белая плита без картинки, метки и контура — как плиты пробы между пробами. */
  empty?: boolean;
}) {
  const visual: PromptVisualPlan = {
    focus: level >= 1 ? { on: 'sample', id: sampleId, pulse: false } : null,
    activeChoiceIds: [],
    highlightCorrect: false,
    adultPhysical: false,
    plateMark: null,
  };
  return (
    <View>
      <MatchField
        sampleId={sampleId}
        field={[]}
        visual={visual}
        sampleTouched={touched}
        activeIds={[]}
        chosenId={null}
        sampleSize={sampleSize}
        choiceSize={0}
        frameShownAt={frameShownAt}
        empty={empty}
        onSample={onSample}
        onOption={() => undefined}
        {...(level === 3 && !touched && !empty ? { sampleHitSlop: touchHandSlop(sampleSize) } : {})}
      />
      {level === 3 && !touched && (
        <TouchModel key={`${levelStartedAt}-${still}`} top={abaLayout.hintBand + sampleSize / 2} sampleSize={sampleSize} still={still} startedAt={levelStartedAt} delayMs={modelDelayMs} />
      )}
    </View>
  );
}
