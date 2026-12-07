/**
 * Вертушка: конец доступа приходит посреди вращения от пальца (проверка `qa-engineer` 2026-12-03). Отдельный файл —
 * обвязка та же, что в `pinwheelScene.test.tsx`: кадр Reanimated в Jest не идёт сам, колбэк кадра крутим вручную.
 */
import { State } from 'react-native-gesture-handler';
import { fireGestureHandler, getByGestureTestId } from 'react-native-gesture-handler/jest-utils';

import { abaRewardScene } from '../../../design/abaTokens';
import { act, fireEvent, renderWithProviders, screen } from '../../../test/render';
import { PinwheelScene } from '../access/PinwheelScene';

type FrameFn = (f: { timeSincePreviousFrame: number | null }) => void;
let onFrame: FrameFn | null = null;
/** Стиль головки — единственный анимированный стиль сцены; считаем его заново на каждом чтении угла. */
let headStyle: (() => { transform: { rotate: string }[] }) | null = null;
jest.mock('react-native-reanimated', () => {
  const real = jest.requireActual('react-native-reanimated');
  return {
    ...real,
    __esModule: true,
    default: real.default,
    useFrameCallback: (cb: FrameFn) => {
      onFrame = cb;
      return { setActive: () => {}, isActive: true, callbackId: 1 };
    },
    useAnimatedStyle: (fn: () => { transform: { rotate: string }[] }) => {
      headStyle = fn;
      return fn();
    },
  };
});

const K = abaRewardScene.pinwheel;
const W = 300;
const H = 400;
const SIDE = Math.min(W, H) * K.share;
const AXIS = { x: W / 2, y: (H - SIDE * 1.45) / 2 + SIDE / 2 };

async function frames(n: number) {
  await act(async () => {
    for (let i = 0; i < n; i++) onFrame?.({ timeSincePreviousFrame: 1000 / 60 });
  });
}

/** Угол головки в градусах — из анимированного стиля на текущих значениях. */
function angle(): number {
  return parseFloat(headStyle?.().transform[0].rotate ?? '0deg');
}

async function mount(props: { ended?: boolean; still?: boolean } = {}) {
  const view = await renderWithProviders(<PinwheelScene ended={props.ended ?? false} still={props.still ?? false} />);
  await act(async () => {
    fireEvent(screen.getByTestId('aba-access-scene'), 'layout', { nativeEvent: { layout: { x: 0, y: 0, width: W, height: H } } });
  });
  return view;
}

/** Палец справа от оси ведёт вниз (`dy` > 0 — по часовой) или вверх. */
async function drag(vy: number) {
  const x = AXIS.x + SIDE * 0.4;
  await act(async () => {
    fireGestureHandler(getByGestureTestId('aba-pinwheel-pan'), [
      { state: State.BEGAN, x, y: AXIS.y, velocityX: 0, velocityY: 0 },
      { state: State.ACTIVE, x, y: AXIS.y, velocityX: 0, velocityY: vy },
      { state: State.ACTIVE, x, y: AXIS.y + Math.sign(vy) * 20, velocityX: 0, velocityY: vy },
      { state: State.END, x, y: AXIS.y + Math.sign(vy) * 30, velocityX: 0, velocityY: vy },
    ]);
  });
}

beforeEach(() => {
  onFrame = null;
  headStyle = null;
});


// Не бежит дальше доступа: тормозит `endFrictionRevS2` и встаёт за `maxRevS / endFrictionRevS2` с запасом;
// тап и палец после конца её не трогают.
describe('вертушка — конец посреди вращения', () => {
  it('крутилась от пальца, пришёл конец — встаёт сама, тап и палец после конца не трогают', async () => {
    const view = await mount();
    await drag(800);
    await frames(5);
    const spinning = angle();
    await frames(1);
    expect(angle()).not.toBe(spinning);
    await act(async () => {
      view.rerender(<PinwheelScene ended still={false} />);
    });
    await frames(Math.ceil((K.maxRevS / K.endFrictionRevS2) * 60) + 10);
    const rest = angle();
    await frames(30);
    expect(angle()).toBe(rest);
    await act(async () => {
      fireEvent(screen.getByTestId('aba-access-scene'), 'pressIn', { nativeEvent: { locationX: 10, locationY: 10 } });
    });
    await drag(800);
    await frames(30);
    expect(angle()).toBe(rest);
  });
});
