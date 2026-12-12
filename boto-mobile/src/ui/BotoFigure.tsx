/**
 * Boto: одна из семи поз (`BOTO_POSES`). Два вида:
 * - `crop` — «по пояс» в слот 88 (`botoCrop`): кадр масштабируется так, чтобы доля `w` кадра стала
 *   размером слота, и сдвигается на `x`/`y`; обрезка — `overflow: hidden`, не viewBox, чтобы web и
 *   устройство показывали одно и то же;
 * - полный рост (карта 96, первый запуск 120).
 * Тап — сжатие `pressScale.boto` (`botoIdleTap` без пузыря повторяет реплику — за это отвечает экран).
 * Сумка и поза не различаются касанием (`botoSatchelRule`): вся фигура — одна цель.
 */
import { useRef } from 'react';
import { Animated, Platform, Pressable, View } from 'react-native';

import { BOTO_POSES, type BotoPose } from '../assets/registry';
import { useDesign } from '../design';
import { pressScale, botoCrop } from '../design/tokens';

/** На web нативного драйвера анимаций нет — RN предупреждает на каждом касании. */
const NATIVE_DRIVER = Platform.OS !== 'web';

export type BotoFigureProps = {
  pose: BotoPose;
  size: number;
  crop?: boolean;
  onPress?: () => void;
  accessibilityLabel: string;
  testID?: string;
};

export function BotoFigure({ pose, size, crop = false, onPress, accessibilityLabel, testID = 'boto' }: BotoFigureProps) {
  const theme = useDesign();
  const Svg = BOTO_POSES[pose];
  const squeeze = useRef(new Animated.Value(1)).current;
  const frame = crop ? size / botoCrop.w : size;
  const offsetX = crop ? -botoCrop.x * frame : 0;
  const offsetY = crop ? -botoCrop.y * frame : 0;

  const figure = (
    <Animated.View style={{ width: size, height: size, overflow: 'hidden', transform: [{ scale: squeeze }] }} testID={testID}>
      <View style={{ position: 'absolute', left: offsetX, top: offsetY, width: frame, height: frame }}>
        <Svg width={frame} height={frame} testID={`${testID}-svg`} />
      </View>
    </Animated.View>
  );

  if (!onPress) return figure;
  const to = (v: number) => Animated.timing(squeeze, { toValue: v, duration: theme.motion.press, useNativeDriver: NATIVE_DRIVER }).start();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      onPressIn={() => to(pressScale.boto)}
      onPressOut={() => to(1)}
      onPress={onPress}
      testID={`${testID}-press`}
    >
      {figure}
    </Pressable>
  );
}
