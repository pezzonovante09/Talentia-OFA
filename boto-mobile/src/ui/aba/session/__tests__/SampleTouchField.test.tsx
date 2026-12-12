/**
 * Модель L3 шага «коснись картинки»: рука нажимает в центр образца дважды (~1,7 с, остановка в точке касания); в
 * calm / reduce motion — один показ кадром по часам сессии, без движения (методист 2026-11-18 и 2026-11-19).
 */
import { Animated, StyleSheet } from 'react-native';

import { abaSampleTouch } from '../../../../design/abaTokens';
import { act, fireEvent, renderWithProviders, screen } from '../../../../test/render';
import { AbaClockProvider, manualClock } from '../../clock';
import { SampleTouchField, touchHandGeometry, touchHandSlop } from '../SampleTouchField';

const m = abaSampleTouch.model;

async function mount(props: Partial<Parameters<typeof SampleTouchField>[0]> = {}) {
  const clock = manualClock();
  await renderWithProviders(
    <AbaClockProvider clock={clock}>
      <SampleTouchField sampleId="apple" level={3} touched={false} sampleSize={160} frameShownAt={0} onSample={jest.fn()} {...props} />
    </AbaClockProvider>,
  );
  return clock;
}

const style = () => StyleSheet.flatten(screen.getByTestId('aba-touch-model').props.style) as { opacity: number; transform?: unknown[] };

describe('модель L3 шага «коснись картинки»', () => {
  it('ход ~1,7 с: два нажатия (появилась → дошла → стоит → погасла), остановка 200–300 мс, в окне касания', () => {
    expect(m.presses).toBe(2);
    expect(m.presses * (m.appearMs + m.pressMs + m.holdMs + m.fadeMs)).toBe(1700);
    expect(m.holdMs).toBeGreaterThanOrEqual(200);
    expect(m.holdMs).toBeLessThanOrEqual(300);
  });

  it.each([160, 120, 88, 80])('плита %i: подушечка пальца в центре плиты, ход — снизу справа вдоль пальца', (size) => {
    const h = abaSampleTouch.hand;
    const g = touchHandGeometry(size);
    expect(g.side).toBeCloseTo(h.side * size);
    // подушечка после доворота вокруг центра кадра — ровно в точке касания (0, 0)
    const a = (h.rotateDeg * Math.PI) / 180;
    const v = { x: (h.tip.x - 0.5) * g.side, y: (h.tip.y - 0.5) * g.side };
    expect(g.left + g.side / 2 + v.x * Math.cos(a) - v.y * Math.sin(a)).toBeCloseTo(0);
    expect(g.top + g.side / 2 + v.x * Math.sin(a) + v.y * Math.cos(a)).toBeCloseTo(0);
    // никогда сверху вниз: падение значит жетон
    expect(g.from.x).toBeGreaterThan(0);
    expect(g.from.y).toBeGreaterThan(0);
    expect(Math.hypot(g.from.x, g.from.y)).toBeCloseTo(h.travel);
  });

  it('с движением: рука со сдвигом, касаний не перехватывает, довёрнута', async () => {
    await mount();
    const model = screen.getByTestId('aba-touch-model');
    expect(model.props.pointerEvents).toBe('none');
    expect(style().transform).toHaveLength(2);
    expect(StyleSheet.flatten((model.children[0] as unknown as { props: { style: object } }).props.style)).toEqual({
      transform: [{ rotate: `${abaSampleTouch.hand.rotateDeg}deg` }],
    });
  });

  it('still: один показ кадром по часам сессии, без сдвига; потом руки не видно', async () => {
    const clock = await mount({ still: true });
    expect(style().transform).toEqual([]);
    const seen: number[] = [];
    await act(async () => clock.advance(0));
    seen.push(style().opacity);
    for (const ms of [m.stillShowMs - 1, 1, 2000]) {
      await act(async () => clock.advance(ms));
      seen.push(style().opacity);
    }
    expect(m.stillShowMs).toBe(900);
    expect(seen).toEqual([1, 1, 0, 0]);
    expect(clock.pending()).toBe(0);
  });

  it('новое предъявление L3 — ход заново; касание или не L3 — метки нет', async () => {
    const clock = await mount({ still: true, levelStartedAt: 1 });
    await act(async () => clock.advance(m.stillShowMs));
    expect(style().opacity).toBe(0);
    await screen.rerender(
      <AbaClockProvider clock={clock}>
        <SampleTouchField sampleId="apple" level={3} touched={false} sampleSize={160} frameShownAt={0} onSample={jest.fn()} still levelStartedAt={2} />
      </AbaClockProvider>,
    );
    await act(async () => clock.advance(0));
    expect(style().opacity).toBe(1);
    await screen.rerender(
      <AbaClockProvider clock={clock}>
        <SampleTouchField sampleId="apple" level={3} touched sampleSize={160} frameShownAt={0} onSample={jest.fn()} still levelStartedAt={2} />
      </AbaClockProvider>,
    );
    expect(screen.queryByTestId('aba-touch-model')).toBeNull();
    expect(clock.pending()).toBe(0);
  });

  it('L1 — метки модели нет', async () => {
    await mount({ level: 1 });
    expect(screen.queryByTestId('aba-touch-model')).toBeNull();
  });
});

// методист 2026-11-19: модель в одном кадре с новой картинкой (первое предъявление — сразу L3) идёт через `modelDelayMs`
describe('задержка модели L3 (`modelDelayMs`)', () => {
  const D = abaSampleTouch.modelDelayMs;

  it('still: до задержки метки не видно, в задержку — показ, дальше как без задержки', async () => {
    const clock = await mount({ still: true, modelDelayMs: D });
    await act(async () => clock.advance(0));
    expect(style().opacity).toBe(0);
    await act(async () => clock.advance(D - 1));
    expect(style().opacity).toBe(0);
    await act(async () => clock.advance(1));
    expect(style().opacity).toBe(1);
    await act(async () => clock.advance(m.stillShowMs));
    expect(style().opacity).toBe(0);
    expect(clock.pending()).toBe(0);
  });

  it('still, без задержки (эскалация до L3): показ сразу', async () => {
    const clock = await mount({ still: true });
    await act(async () => clock.advance(0));
    expect(style().opacity).toBe(1);
  });

  it('still: касание до начала модели снимает её — отложенного показа не остаётся', async () => {
    const clock = await mount({ still: true, modelDelayMs: D });
    await act(async () => clock.advance(D - 100));
    await screen.rerender(
      <AbaClockProvider clock={clock}>
        <SampleTouchField sampleId="apple" level={3} touched sampleSize={160} frameShownAt={0} onSample={jest.fn()} still modelDelayMs={D} />
      </AbaClockProvider>,
    );
    expect(screen.queryByTestId('aba-touch-model')).toBeNull();
    expect(clock.pending()).toBe(0);
  });
});

// QA 2026-11-24: рука не остаётся на экране после касания, смены `still` и ожидания L4
describe('рука снимается и не повторяется', () => {
  afterEach(() => jest.restoreAllMocks());

  const D = abaSampleTouch.modelDelayMs;
  const field = (clock: ReturnType<typeof manualClock>, props: Partial<Parameters<typeof SampleTouchField>[0]>) => (
    <AbaClockProvider clock={clock}>
      <SampleTouchField sampleId="apple" level={3} touched={false} sampleSize={160} frameShownAt={0} onSample={jest.fn()} {...props} />
    </AbaClockProvider>
  );
  const plateBorder = () => (StyleSheet.flatten(screen.getByTestId('aba-sample').props.style) as { borderWidth: number }).borderWidth;

  it('still: касание посреди показа (500 мс) — руки нет, контур «тронут» есть, отложенных вызовов нет', async () => {
    const clock = await mount({ still: true });
    await act(async () => clock.advance(500));
    expect(style().opacity).toBe(1);
    expect(plateBorder()).toBe(3);
    await screen.rerender(field(clock, { still: true, touched: true }));
    expect(screen.queryByTestId('aba-touch-model')).toBeNull();
    expect(plateBorder()).toBe(6);
    expect(clock.pending()).toBe(0);
  });

  it('с движением: касание посреди хода останавливает ход и снимает руку', async () => {
    const sequence = jest.spyOn(Animated, 'sequence');
    const clock = await mount();
    const run = sequence.mock.results.map((r) => r.value as Animated.CompositeAnimation).pop()!;
    const stop = jest.spyOn(run, 'stop');
    await screen.rerender(field(clock, { touched: true }));
    expect(screen.queryByTestId('aba-touch-model')).toBeNull();
    expect(plateBorder()).toBe(6);
    expect(stop).toHaveBeenCalledTimes(1);
    expect(clock.pending()).toBe(0);
  });

  it('still → движение посреди показа: рука не остаётся, отложенных вызовов нет', async () => {
    const clock = await mount({ still: true });
    await act(async () => clock.advance(500));
    expect(style().opacity).toBe(1);
    await screen.rerender(field(clock, { still: false }));
    expect(style().opacity).toBe(0);
    expect(clock.pending()).toBe(0);
    await act(async () => clock.advance(5000));
    expect(clock.pending()).toBe(0);
  });

  it('движение → still: до задержки руки нет, потом один показ кадром без сдвига', async () => {
    const clock = await mount({ modelDelayMs: D });
    await screen.rerender(field(clock, { still: true, modelDelayMs: D }));
    expect(style()).toMatchObject({ opacity: 0, transform: [] });
    await act(async () => clock.advance(D));
    expect(style().opacity).toBe(1);
    await act(async () => clock.advance(m.stillShowMs));
    expect(style().opacity).toBe(0);
    expect(clock.pending()).toBe(0);
  });

  it('ожидание L4 (`levelStartedAt` прежний): still — показ не повторяется', async () => {
    const clock = await mount({ still: true, levelStartedAt: 7 });
    await act(async () => clock.advance(m.stillShowMs));
    await screen.rerender(field(clock, { still: true, levelStartedAt: 7 }));
    expect(clock.pending()).toBe(0);
    await act(async () => clock.advance(10_000));
    expect(style().opacity).toBe(0);
  });

  it('ожидание L4 (`levelStartedAt` прежний): с движением — ход не начинается заново; новый L3 — начинается', async () => {
    const sequence = jest.spyOn(Animated, 'sequence');
    const clock = await mount({ levelStartedAt: 7 });
    const once = sequence.mock.calls.length;
    expect(once).toBe(m.presses + 1);
    await screen.rerender(field(clock, { levelStartedAt: 7 }));
    expect(sequence).toHaveBeenCalledTimes(once);
    await screen.rerender(field(clock, { levelStartedAt: 8 }));
    expect(sequence).toHaveBeenCalledTimes(once * 2);
  });
});

// `abaSampleTap` (2026-11-19): касание образца — не выбор; метка L1 над образцом — та же зона касания
describe('касание образца и метки на шаге', () => {
  /** Касание со сдвигом `dx` пальцем `finger`: `ChildPressable` читает `pageX/pageY/identifier`. */
  async function touch(testID: string, { dx = 0, finger = 0 }: { dx?: number; finger?: number } = {}) {
    const el = screen.getByTestId(testID);
    await fireEvent(el, 'pressIn', { nativeEvent: { pageX: 100, pageY: 100, identifier: finger } });
    await fireEvent(el, 'press', { nativeEvent: { pageX: 100 + dx, pageY: 100, identifier: finger } });
    await fireEvent(el, 'pressOut', { nativeEvent: { pageX: 100 + dx, pageY: 100, identifier: finger } });
  }

  it('L0: метки над образцом нет — нажимать нечего', async () => {
    await mount({ level: 0 });
    expect(screen.getByTestId('aba-sample')).toBeTruthy();
    expect(screen.queryByTestId('aba-sample-mark')).toBeNull();
    expect(screen.queryByTestId('aba-hint-chevron')).toBeNull();
  });

  it.each([1, 3] as const)('L%i: метка есть, касание метки — касание образца', async (level) => {
    const onSample = jest.fn();
    await mount({ level, onSample });
    expect(screen.getByTestId('aba-sample-mark')).toBeTruthy();
    await touch('aba-sample-mark');
    expect(onSample).toHaveBeenCalledTimes(1);
  });

  it.each(['aba-sample', 'aba-sample-mark'])('%s: сдвиг 10 pt и больше засчитывается', async (id) => {
    const onSample = jest.fn();
    await mount({ level: 1, onSample });
    await touch(id, { dx: 10 });
    await touch(id, { dx: 50 });
    expect(onSample).toHaveBeenCalledTimes(2);
  });

  it.each(['aba-sample', 'aba-sample-mark'])('%s: второй палец засчитывается', async (id) => {
    const onSample = jest.fn();
    await mount({ level: 1, onSample });
    await touch(id, { finger: 1 });
    expect(onSample).toHaveBeenCalledTimes(1);
  });

  it.each(['aba-sample', 'aba-sample-mark'])('%s: касание, начатое до показа кадра, не засчитывается', async (id) => {
    const onSample = jest.fn();
    // часы теста стоят на своём старте: кадр «показан» секундой позже
    const clock = await mount({ level: 1, onSample, frameShownAt: manualClock().now() + 1000 });
    await touch(id);
    expect(onSample).not.toHaveBeenCalled();
    await act(async () => clock.advance(1000));
    await touch(id);
    expect(onSample).toHaveBeenCalledTimes(1);
  });

  it('время касания образца — по часам сессии в момент отпускания', async () => {
    const onSample = jest.fn();
    const clock = await mount({ level: 0, onSample });
    await act(async () => clock.advance(700));
    await touch('aba-sample', { dx: 30 });
    expect(onSample).toHaveBeenCalledWith(clock.now());
  });
});

// №212, раздел 2 (методист 2026-11-27): на L3, пока показана рука, касание у руки засчитывается и за краем плиты —
// вниз до 0,2·S, вправо до 0,1·S и не дальше выхода руки; на L1, L0 и после касания — нет
describe('касание у руки (`touchHandSlop`)', () => {
  const S = 160;
  const slopOf = () => screen.getByTestId('aba-sample').props.hitSlop as { bottom?: number; right?: number; top?: number; left?: number } | undefined;

  it('L3: у плиты образца hitSlop вниз и вправо — в пределах 0,2·S и 0,1·S и не дальше выхода руки', async () => {
    await mount({ level: 3 });
    const slop = slopOf();
    const g = touchHandGeometry(S);
    expect(slop).toEqual(touchHandSlop(S));
    expect(slop!.bottom).toBeGreaterThan(0);
    expect(slop!.bottom).toBeLessThanOrEqual(Math.round(0.2 * S));
    expect(slop!.right).toBeLessThanOrEqual(Math.round(0.1 * S));
    expect(slop!.bottom).toBeLessThanOrEqual(Math.max(0, Math.round(g.top + g.side - S / 2)));
    expect(slop!.right).toBeLessThanOrEqual(Math.max(0, Math.round(g.left + g.side - S / 2)));
    expect(slop!.top ?? 0).toBe(0);
    expect(slop!.left ?? 0).toBe(0);
  });

  it.each([1, 0] as const)('L%i: зоны за краем плиты нет', async (level) => {
    await mount({ level });
    expect(slopOf()).toBeUndefined();
  });

  it('после касания (руки нет) — зоны за краем плиты нет', async () => {
    await mount({ level: 3, touched: true });
    expect(slopOf()).toBeUndefined();
  });

  /** Плита получила размер (`onLayout`), затем касание с отпусканием в точке (`locationX/Y` от угла плиты). */
  async function tapAt(where: { locationX: number; locationY: number }) {
    const el = screen.getByTestId('aba-sample');
    await fireEvent(el, 'layout', { nativeEvent: { layout: { x: 0, y: 0, width: S, height: S } } });
    await fireEvent(el, 'pressIn', { nativeEvent: { pageX: 100, pageY: 100, identifier: 0, ...where } });
    await fireEvent(el, 'press', { nativeEvent: { pageX: 100, pageY: 100, identifier: 0, ...where } });
    await fireEvent(el, 'pressOut', { nativeEvent: { pageX: 100, pageY: 100, identifier: 0, ...where } });
  }

  it('L3: касание внутри плиты — касание образца без признака руки', async () => {
    const onSample = jest.fn();
    const clock = await mount({ level: 3, onSample });
    await tapAt({ locationX: S / 2, locationY: S - 1 });
    expect(onSample).toHaveBeenCalledTimes(1);
    expect(onSample.mock.calls[0]).toEqual([clock.now()]);
  });

  it('L3: касание в зоне руки (locationY больше высоты плиты) — касание образца с признаком руки', async () => {
    const onSample = jest.fn();
    const clock = await mount({ level: 3, onSample });
    await tapAt({ locationX: S / 2, locationY: S + touchHandSlop(S).bottom - 1 });
    expect(onSample.mock.calls).toEqual([[clock.now(), true]]);
  });

  it('L3: касание за правым краем (locationX больше ширины) — тоже признак руки', async () => {
    const onSample = jest.fn();
    await mount({ level: 3, onSample });
    await tapAt({ locationX: S + 2, locationY: S / 2 });
    expect(onSample.mock.calls[0][1]).toBe(true);
  });

  it.each([1, 0] as const)('L%i: зоны нет — та же точка за краем признака руки не даёт', async (level) => {
    const onSample = jest.fn();
    const clock = await mount({ level, onSample });
    await tapAt({ locationX: S / 2, locationY: S + 10 });
    expect(onSample.mock.calls).toEqual([[clock.now()]]);
  });

  it('L3 без известного размера плиты (onLayout ещё не пришёл) — признака нет', async () => {
    const onSample = jest.fn();
    await mount({ level: 3, onSample });
    const el = screen.getByTestId('aba-sample');
    await fireEvent(el, 'pressIn', { nativeEvent: { pageX: 100, pageY: 100, identifier: 0 } });
    await fireEvent(el, 'press', { nativeEvent: { pageX: 100, pageY: 100, identifier: 0, locationX: 80, locationY: S + 10 } });
    expect(onSample.mock.calls).toHaveLength(1);
    expect(onSample.mock.calls[0]).toHaveLength(1);
  });
});
