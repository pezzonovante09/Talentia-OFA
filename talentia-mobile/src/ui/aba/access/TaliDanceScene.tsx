/**
 * Танец Tali (Ц2.9): тап — следующее из трёх движений, держится 600 мс, затем `idle`; тап во время движения — сразу
 * следующее; без тапов Tali стоит. Конец — Tali в `idle`. Calm — 1200 мс, только две позы, без движения.
 * Обычный режим (2026-12-03, «анимации живее»): прыжок вверх ease-out и посадка пружиной со сплющиванием, поворот и
 * «пружинка» — пружиной; через `holdMs` всё возвращается пружиной `s3`. Новое движение подхватывает текущее, без скачка.
 */
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Animated, Easing, Platform, StyleSheet } from 'react-native';

import type { TaliPose } from '../../../assets/registry';
import { abaRewardScene } from '../../../design/abaTokens';
import { abaSpring } from '../motion';
import { TaliFigure } from '../../TaliFigure';
import { SceneFrame, type SceneProps, type SceneSize } from './SceneFrame';

const K = abaRewardScene.taliDance;
const NATIVE = Platform.OS !== 'web';

type Move = { pose: TaliPose; kind: 'hop' | 'sway' | 'bounce' | 'none' };
const MOVES: readonly Move[] = [
  { pose: 'cheer', kind: 'hop' },
  { pose: 'hello', kind: 'sway' },
  { pose: 'found', kind: 'bounce' },
];
const CALM_MOVES: readonly Move[] = [
  { pose: 'cheer', kind: 'none' },
  { pose: 'hello', kind: 'none' },
];

export function TaliDanceScene({ ended, still }: SceneProps) {
  const { t } = useTranslation();
  const moves = still ? CALM_MOVES : MOVES;
  const hold = still ? K.calmHoldMs : K.holdMs;
  const [size, setSize] = useState<SceneSize | null>(null);
  const [move, setMove] = useState(-1);
  const next = useRef(0);
  // прыжок (pt вверх), поворот (доля `swayDeg`), «пружинка» (масштаб), сплющивание при посадке (scaleY)
  const hop = useRef(new Animated.Value(0)).current;
  const sway = useRef(new Animated.Value(0)).current;
  const bounce = useRef(new Animated.Value(1)).current;
  const squash = useRef(new Animated.Value(1)).current;
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const swayBack = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
      if (swayBack.current) clearTimeout(swayBack.current);
    },
    [],
  );
  // конец — Tali в `idle`
  useEffect(() => {
    if (!ended) return;
    if (timer.current) clearTimeout(timer.current);
    if (swayBack.current) clearTimeout(swayBack.current);
    setMove(-1);
    if (still) return;
    abaSpring(hop, 0, 's3').start();
    abaSpring(sway, 0, 's3').start();
    abaSpring(bounce, 1, 's3').start();
  }, [ended, still, hop, sway, bounce]);

  const onTap = () => {
    const i = next.current % moves.length;
    next.current += 1;
    setMove(i);
    if (swayBack.current) clearTimeout(swayBack.current);
    if (!still) start(moves[i].kind);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      setMove(-1);
      if (!still) settle();
    }, hold);
  };
  const start = (kind: Move['kind']) => {
    // частые тапы: каналы прежнего движения возвращаются к покою, а не копятся поверх нового (`child-ux-specialist`)
    if (kind !== 'hop') abaSpring(hop, 0, 's3').start();
    if (kind !== 'sway') abaSpring(sway, 0, 's3').start();
    if (kind !== 'bounce') abaSpring(bounce, 1, 's3').start();
    if (kind === 'hop') {
      Animated.timing(hop, { toValue: -K.hop, duration: K.upMs, easing: Easing.out(Easing.quad), useNativeDriver: NATIVE }).start(({ finished }) => {
        if (!finished) return;
        abaSpring(hop, 0, 's3').start();
        squash.setValue(K.landSquash);
        abaSpring(squash, 1, 's3').start();
      });
    } else if (kind === 'sway') {
      abaSpring(sway, 1, 's2').start();
      swayBack.current = setTimeout(() => abaSpring(sway, -1, 's2').start(), hold / 2);
    } else if (kind === 'bounce') {
      abaSpring(bounce, K.bounce, 's2').start();
    }
  };
  const settle = () => {
    abaSpring(hop, 0, 's3').start();
    abaSpring(sway, 0, 's3').start();
    abaSpring(bounce, 1, 's3').start();
  };

  const m = move >= 0 ? moves[move] : null;
  const transform = still
    ? []
    : [
        { translateY: hop },
        { rotate: sway.interpolate({ inputRange: [-1, 1], outputRange: [`${-K.swayDeg}deg`, `${K.swayDeg}deg`] }) },
        { scale: bounce },
        { scaleY: squash },
      ];
  const side = size ? Math.min(size.w, size.h) * K.share : 0;
  return (
    <SceneFrame ended={ended} onTap={onTap} onSize={setSize}>
      {side > 0 && (
        <Animated.View style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center' }]}>
          <Animated.View style={{ transform }}>
            <TaliFigure pose={m?.pose ?? 'idle'} size={side} accessibilityLabel={t('a11y.tali')} testID="aba-tali-dance" />
          </Animated.View>
        </Animated.View>
      )}
    </SceneFrame>
  );
}
