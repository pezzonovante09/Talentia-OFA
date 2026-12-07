/**
 * Сцена вертушки: тап толкает, палец крутит в обе стороны, после конца касания ничего не делают
 * (тест владельца 2026-12-02). Кадр Reanimated в Jest не идёт сам — колбэк кадра перехватываем и крутим вручную.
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

/** Поворот от `from` к текущему углу в (−180, 180]: угол хранится по модулю оборота. */
function turnedFrom(from: number): number {
  const d = (((angle() - from) % 360) + 360) % 360;
  return d > 180 ? d - 360 : d;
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

describe('вертушка', () => {
  it('тап крутит по часовой и вертушка встаёт сама', async () => {
    await mount();
    await act(async () => {
      fireEvent(screen.getByTestId('aba-access-scene'), 'pressIn', { nativeEvent: { locationX: 10, locationY: 10 } });
    });
    await frames(2);
    const a1 = angle();
    expect(a1).toBeGreaterThan(0);
    await frames(60 * 3);
    const a2 = angle();
    await frames(30);
    expect(angle()).toBe(a2);
  });

  it('палец крутит в обе стороны', async () => {
    await mount();
    await drag(800);
    await frames(10);
    expect(angle()).toBeGreaterThan(0);
    await frames(60 * 3);
    const rest = angle();
    await drag(-800);
    await frames(10);
    expect(turnedFrom(rest)).toBeLessThan(0);
  });

  it('после пальца против часовой тап толкает тоже против часовой', async () => {
    await mount();
    await drag(-800);
    await frames(60 * 3);
    const rest = angle();
    await act(async () => {
      fireEvent(screen.getByTestId('aba-access-scene'), 'pressIn', { nativeEvent: { locationX: 10, locationY: 10 } });
    });
    await frames(10);
    expect(turnedFrom(rest)).toBeLessThan(0);
  });

  it('за кадр не больше потолка скорости', async () => {
    await mount();
    await drag(100_000);
    let prev = angle();
    for (let i = 0; i < 30; i++) {
      await frames(1);
      const now = angle();
      const step = (((now - prev) % 360) + 360) % 360;
      expect(step).toBeLessThanOrEqual((K.maxRevS * 360) / 60 + 1e-6);
      prev = now;
    }
  });

  it('смазанный тап вдоль радиуса всё равно толкает (Ц2.8)', async () => {
    await mount();
    const x = AXIS.x + SIDE * 0.3;
    await act(async () => {
      fireEvent(screen.getByTestId('aba-access-scene'), 'pressIn', { nativeEvent: { locationX: x, locationY: AXIS.y } });
    });
    await frames(1);
    await act(async () => {
      fireGestureHandler(getByGestureTestId('aba-pinwheel-pan'), [
        { state: State.BEGAN, x, y: AXIS.y, velocityX: 0, velocityY: 0 },
        { state: State.ACTIVE, x: x + 12, y: AXIS.y, velocityX: 300, velocityY: 0 },
        { state: State.END, x: x + 14, y: AXIS.y, velocityX: 300, velocityY: 0 },
      ]);
    });
    const start = angle();
    await frames(30);
    expect(turnedFrom(start)).toBeGreaterThan(30);
  });

  it('быстрый обратный свайп не меняет сторону за один кадр', async () => {
    await mount();
    await drag(100_000);
    await frames(5);
    const x = AXIS.x + SIDE * 0.4;
    await act(async () => {
      fireGestureHandler(getByGestureTestId('aba-pinwheel-pan'), [
        { state: State.BEGAN, x, y: AXIS.y, velocityX: 0, velocityY: 0 },
        { state: State.ACTIVE, x, y: AXIS.y, velocityX: 0, velocityY: 0 },
        { state: State.END, x, y: AXIS.y - 30, velocityX: 0, velocityY: -100_000 },
      ]);
    });
    const before = angle();
    await frames(1);
    // за кадр скорость меняется не больше чем на dragAccelRevS2 / 60 — головка ещё идёт по часовой
    expect(turnedFrom(before)).toBeGreaterThan(0);
  });

  it('отменённый жест не бросает вертушку', async () => {
    await mount();
    const x = AXIS.x + SIDE * 0.4;
    await act(async () => {
      fireGestureHandler(getByGestureTestId('aba-pinwheel-pan'), [
        { state: State.BEGAN, x, y: AXIS.y, velocityX: 0, velocityY: 0 },
        { state: State.ACTIVE, x, y: AXIS.y, velocityX: 0, velocityY: 0 },
        { state: State.CANCELLED, x, y: AXIS.y + 30, velocityX: 0, velocityY: 100_000 },
      ]);
    });
    await frames(30);
    expect(angle()).toBe(0);
  });

  it('после конца касания и палец ничего не делают', async () => {
    await mount({ ended: true });
    await act(async () => {
      fireEvent(screen.getByTestId('aba-access-scene'), 'pressIn', { nativeEvent: { locationX: 10, locationY: 10 } });
    });
    await drag(800);
    await frames(30);
    expect(angle()).toBe(0);
  });
});
