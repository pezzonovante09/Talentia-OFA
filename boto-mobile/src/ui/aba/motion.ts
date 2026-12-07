/**
 * Пружины ABA (`abaMotionSpring`, `docs/design/aba-motion-2026-12-03.md` §1) на RN `Animated` с нативным драйвером:
 * только transform и opacity. Пружина — только отделка движения: сроки, которые несут смысл (посадка жетона, звук,
 * время доступа), ведут таймеры, а не конец пружины. Calm и «уменьшить движение» пружин не запускают.
 */
import { Animated, Platform } from 'react-native';

import { abaMotionSpring } from '../../design/abaTokens';

const NATIVE = Platform.OS !== 'web';

export type AbaSpringName = keyof typeof abaMotionSpring;

export function abaSpring(value: Animated.Value, toValue: number, name: AbaSpringName): Animated.CompositeAnimation {
  return Animated.spring(value, { toValue, ...abaMotionSpring[name], useNativeDriver: NATIVE, restDisplacementThreshold: 0.001, restSpeedThreshold: 0.01 });
}
