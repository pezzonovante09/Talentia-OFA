/**
 * Пружины сцен наград (2026-12-03, «анимации живее», `docs/design/aba-motion-2026-12-03.md`): в обычном режиме тап
 * запускает пружины, в calm и «уменьшить движение» (`still`) — ни одной (В2).
 */
import type { ComponentType } from 'react';
import { Animated } from 'react-native';

import { act, fireEvent, renderWithProviders, screen } from '../../../test/render';
import { BubblesScene } from '../access/BubblesScene';
import { KaleidoscopeScene } from '../access/KaleidoscopeScene';
import { PaintDropScene } from '../access/PaintDropScene';
import type { SceneProps } from '../access/SceneFrame';
import { SingTogetherScene } from '../access/SingTogetherScene';
import { TaliDanceScene } from '../access/TaliDanceScene';

const SCENES: [string, ComponentType<SceneProps>][] = [
  ['пузыри', BubblesScene],
  ['калейдоскоп', KaleidoscopeScene],
  ['капля', PaintDropScene],
  ['«Поём вместе»', SingTogetherScene],
  ['танец Tali', TaliDanceScene],
];

let spring: jest.SpyInstance;
beforeEach(() => {
  jest.useFakeTimers();
  spring = jest.spyOn(Animated, 'spring');
});
afterEach(() => {
  spring.mockRestore();
  jest.useRealTimers();
});

async function play(Scene: ComponentType<SceneProps>, still: boolean) {
  await renderWithProviders(<Scene ended={false} still={still} />);
  const scene = screen.getByTestId('aba-access-scene');
  await act(async () => {
    fireEvent(scene, 'layout', { nativeEvent: { layout: { x: 0, y: 0, width: 300, height: 400 } } });
  });
  for (let i = 0; i < 3; i++) {
    await act(async () => {
      fireEvent(scene, 'pressIn', { nativeEvent: { locationX: 150, locationY: 300 } });
    });
    await act(async () => {
      jest.advanceTimersByTime(700);
    });
  }
}

describe.each(SCENES)('%s', (_name, Scene) => {
  it('обычный режим — тап запускает пружину', async () => {
    await play(Scene, false);
    expect(spring).toHaveBeenCalled();
  });

  it('calm и «уменьшить движение» — ни одной пружины', async () => {
    await play(Scene, true);
    expect(spring).not.toHaveBeenCalled();
  });
});
