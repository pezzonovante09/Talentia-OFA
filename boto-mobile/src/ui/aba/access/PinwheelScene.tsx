/**
 * Вертушка (Ц2.9; ассеты партии 1, 2026-11-13; тест владельца 2026-12-02 — «в обе стороны и разгонять пальцем»).
 * Тап — толчок в сторону последнего вращения; палец на сцене ведёт головку в любую сторону, отпустил — она
 * выбегает и встаёт сама. Конец — только торможение, касания ничего не делают. Calm — потолок 0.5 об/с.
 * Физика — `domain/pinwheelSpin.ts`, числа — `abaRewardScene.pinwheel`. Всё движение — на UI-потоке Reanimated:
 * тап сцены (JS) только ставит толчок в очередь, кадр его забирает. Головка — `REWARD_PARTS.pinwheelHead`
 * (ось в центре кадра), палочка — кодом.
 */
import { useEffect, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Gesture } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useFrameCallback, useSharedValue } from 'react-native-reanimated';

import { REWARD_PARTS } from '../../../assets/registry';
import { abaRewardScene } from '../../../design/abaTokens';
import { capSpin, fingerRevS, spinCoast, spinFollow, spinRelease, spinTap, type SpinTune } from '../../../domain/pinwheelSpin';
import { SceneFrame, sceneColors, type SceneProps, type SceneSize } from './SceneFrame';

const K = abaRewardScene.pinwheel;
const Head = REWARD_PARTS.pinwheelHead;
/** Высота блока «головка + палочка» в сторонах головки; ось — в центре головки, блок — по центру сцены. */
const BLOCK = 1.45;
/** Кадр после паузы не прыгает: шаг физики не длиннее 50 мс. */
const MAX_DT_S = 0.05;

const tuneOf = (still: boolean): SpinTune => {
  const base = { dragAccelRevS2: K.dragAccelRevS2, minReleaseRevS: K.minReleaseRevS, radiusFloor: K.radiusFloor, deadZone: K.deadZone };
  return still ? { ...base, ...K.calm } : { ...base, maxRevS: K.maxRevS, tapRevS: K.tapRevS, frictionRevS2: K.frictionRevS2, endFrictionRevS2: K.endFrictionRevS2 };
};

export function PinwheelScene({ ended, still }: SceneProps) {
  const ink = sceneColors(still);
  const [size, setSize] = useState<SceneSize | null>(null);
  const side = size ? Math.min(size.w, size.h) * K.share : 0;

  const turns = useSharedValue(0);
  const omega = useSharedValue(0);
  const dir = useSharedValue(1);
  const taps = useSharedValue(0);
  const preTap = useSharedValue(0);
  const tapAt = useSharedValue(0);
  const downAt = useSharedValue(0);
  const downPt = useSharedValue({ x: 0, y: 0 });
  // после отпускания ω ещё ведём к скорости пальца с ограниченным ускорением
  const releaseTo = useSharedValue(0);
  // сколько секунд кадров ещё вести (по времени кадров, не по часам)
  const releaseLeft = useSharedValue(0);
  const dragging = useSharedValue(false);
  const finger = useSharedValue(0);
  const fingerAt = useSharedValue(0);
  const over = useSharedValue(ended);
  const tune = useSharedValue(tuneOf(still));
  const axis = useSharedValue({ x: 0, y: 0, side: 0 });

  useEffect(() => {
    over.value = ended;
  }, [ended, over]);
  useEffect(() => {
    tune.value = tuneOf(still);
  }, [still, tune]);
  useEffect(() => {
    if (size) axis.value = { x: size.w / 2, y: (size.h - side * BLOCK) / 2 + side / 2, side };
  }, [size, side, axis]);

  useFrameCallback((frame) => {
    'worklet';
    const p = tune.value;
    if (taps.value > 0) {
      if (!over.value && !dragging.value) {
        preTap.value = omega.value;
        tapAt.value = Date.now();
        for (let i = 0; i < taps.value; i++) omega.value = spinTap(omega.value, dir.value, p);
      }
      taps.value = 0;
    }
    if (omega.value === 0 && !dragging.value && releaseLeft.value <= 0) return;
    const dt = Math.min((frame.timeSincePreviousFrame ?? 16) / 1000, MAX_DT_S);
    if (over.value) {
      dragging.value = false;
      omega.value = spinCoast(omega.value, dt, p.endFrictionRevS2);
    } else if (dragging.value) {
      const target = Date.now() - fingerAt.value > K.releaseWindowMs ? 0 : finger.value;
      omega.value = spinFollow(omega.value, target, dt, p);
    } else if (releaseLeft.value > 0) {
      releaseLeft.value -= dt;
      omega.value = spinFollow(omega.value, releaseTo.value, dt, p);
    } else {
      omega.value = spinCoast(capSpin(omega.value, p), dt, p.frictionRevS2);
    }
    if (omega.value !== 0) dir.value = Math.sign(omega.value);
    turns.value = (turns.value + omega.value * dt) % 1;
  });

  const pan = useMemo(
    () =>
      Gesture.Pan()
        .minDistance(K.panMinPt)
        .maxPointers(1)
        .withTestId('aba-pinwheel-pan')
        .onBegin((e) => {
          'worklet';
          downAt.value = Date.now();
          downPt.value = { x: e.x, y: e.y };
        })
        .onStart((e) => {
          'worklet';
          if (over.value) return;
          // палец снова на головке — догон прошлого отпускания больше не нужен
          releaseLeft.value = 0;
          // тап этого же касания уже толкнул — направление теперь задаёт палец, толчок снимаем
          if (tapAt.value >= downAt.value - 100) omega.value = preTap.value;
          const a = axis.value;
          finger.value = fingerRevS(e.x - a.x, e.y - a.y, e.velocityX, e.velocityY, a.side, tune.value);
          fingerAt.value = Date.now();
          dragging.value = true;
        })
        .onUpdate((e) => {
          'worklet';
          if (!dragging.value) return;
          const a = axis.value;
          finger.value = fingerRevS(e.x - a.x, e.y - a.y, e.velocityX, e.velocityY, a.side, tune.value);
          fingerAt.value = Date.now();
        })
        .onEnd((e, success) => {
          'worklet';
          // отменённый жест (второй палец, конец сцены) не бросает — вертушка выбегает с той скоростью, что есть
          if (!success || !dragging.value || over.value) return;
          const a = axis.value;
          const now = Date.now();
          const fresh = now - fingerAt.value <= K.releaseWindowMs;
          let to = fresh ? spinRelease(fingerRevS(e.x - a.x, e.y - a.y, e.velocityX, e.velocityY, a.side, tune.value), tune.value) : 0;
          // смазанный тап без поворота: возвращаем толчок тапа, иначе головка дёрнулась бы и встала
          const tapped = tapAt.value >= downAt.value - 100;
          const short = now - downAt.value < K.tapRestoreMs && Math.hypot(e.x - downPt.value.x, e.y - downPt.value.y) < K.tapRestorePt;
          if (to === 0 && tapped && short) to = spinTap(preTap.value, dir.value, tune.value);
          releaseTo.value = to;
          releaseLeft.value = K.releaseFollowMs / 1000;
          if (to !== 0) dir.value = Math.sign(to);
        })
        .onFinalize(() => {
          'worklet';
          dragging.value = false;
        }),
    [axis, dir, downAt, downPt, dragging, finger, fingerAt, omega, over, preTap, releaseLeft, releaseTo, tapAt, tune],
  );

  const headStyle = useAnimatedStyle(() => ({ transform: [{ rotate: `${turns.value * 360}deg` }] }));
  const onTap = () => {
    taps.value = taps.value + 1;
  };
  const stickW = side * K.stick;
  return (
    <SceneFrame ended={ended} onTap={onTap} onSize={setSize} gesture={pan}>
      {side > 0 && (
        <View style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center' }]}>
          <View style={{ width: side, height: side * BLOCK }}>
            {/* палочка от оси вниз */}
            <View style={{ position: 'absolute', left: side / 2 - stickW / 2, top: side / 2, width: stickW, height: side * 0.95, backgroundColor: ink.cream, borderColor: ink.ink, borderWidth: 2, borderRadius: stickW / 2 }} />
            <Animated.View style={[{ position: 'absolute', left: 0, top: 0, width: side, height: side }, headStyle]} testID="aba-pinwheel-head">
              <Head width={side} height={side} />
            </Animated.View>
          </View>
        </View>
      )}
    </SceneFrame>
  );
}
