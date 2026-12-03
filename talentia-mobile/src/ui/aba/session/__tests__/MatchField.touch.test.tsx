/**
 * Правило касания на поле `match` (2026-11-19, `abaSampleTap`): образец и метка над ним — без порога сдвига и любым
 * пальцем; у вариантов ответа — прежнее правило выбора (`abaChildTouch`: сдвиг < 10 pt, первый палец). Касание образца
 * зовёт только `onSample` — выбором оно не становится.
 */
import type { PromptVisualPlan } from '../../../../domain/abaPrompting';
import { abaChildTouch } from '../../../../design/abaTokens';
import { State } from 'react-native-gesture-handler';
import { fireGestureHandler, getByGestureTestId } from 'react-native-gesture-handler/jest-utils';

import { act, fireEvent, renderWithProviders, screen } from '../../../../test/render';
import { AbaClockProvider, manualClock } from '../../clock';
import { MatchField } from '../parts';

const FIELD = ['apple', 'pear', 'sock'];
const plan = (mark: boolean): PromptVisualPlan => ({
  focus: mark ? { on: 'sample', id: 'apple', pulse: false } : null,
  activeChoiceIds: FIELD,
  highlightCorrect: false,
  adultPhysical: false,
  plateMark: null,
});

async function mount({
  mark = false,
  frameShownAt = 0,
  empty = false,
  sampleTouched = true,
  sampleHitSlop,
}: { mark?: boolean; frameShownAt?: number; empty?: boolean; sampleTouched?: boolean; sampleHitSlop?: { bottom: number; right: number } } = {}) {
  const clock = manualClock();
  const onSample = jest.fn();
  const onOption = jest.fn();
  await renderWithProviders(
    <AbaClockProvider clock={clock}>
      <MatchField
        sampleId="apple"
        field={FIELD}
        visual={plan(mark)}
        sampleTouched={sampleTouched}
        activeIds={FIELD}
        chosenId={null}
        sampleSize={160}
        choiceSize={96}
        frameShownAt={frameShownAt}
        empty={empty}
        onSample={onSample}
        onOption={onOption}
        {...(sampleHitSlop ? { sampleHitSlop } : {})}
      />
    </AbaClockProvider>,
  );
  return { clock, onSample, onOption };
}

/** Касание со сдвигом `dx` пальцем `finger`: `ChildPressable` читает `pageX/pageY/identifier`. */
async function touch(testID: string, { dx = 0, finger = 0 }: { dx?: number; finger?: number } = {}) {
  const el = screen.getByTestId(testID);
  await fireEvent(el, 'pressIn', { nativeEvent: { pageX: 100, pageY: 100, identifier: finger } });
  await fireEvent(el, 'press', { nativeEvent: { pageX: 100 + dx, pageY: 100, identifier: finger } });
  await fireEvent(el, 'pressOut', { nativeEvent: { pageX: 100 + dx, pageY: 100, identifier: finger } });
}

describe('образец пробы match — касание, не выбор', () => {
  it('сдвиг на пороге выбора (10 pt) и 50 pt — касание образца засчитано', async () => {
    const { onSample } = await mount();
    await touch('aba-sample', { dx: abaChildTouch.maxSlopPt });
    await touch('aba-sample', { dx: 50 });
    expect(onSample).toHaveBeenCalledTimes(2);
  });

  it('второй палец (первый держит телефон) — касание образца засчитано', async () => {
    const { onSample } = await mount();
    await touch('aba-sample', { finger: 1, dx: 12 });
    expect(onSample).toHaveBeenCalledTimes(1);
  });

  it('касание, начатое до показа кадра, — не засчитано', async () => {
    const { clock, onSample } = await mount({ frameShownAt: manualClock().now() + 500 });
    await touch('aba-sample');
    expect(onSample).not.toHaveBeenCalled();
    await act(async () => clock.advance(500));
    await touch('aba-sample');
    expect(onSample).toHaveBeenCalledTimes(1);
  });

  it('касание образца и метки не зовёт выбор варианта', async () => {
    const { onSample, onOption } = await mount({ mark: true });
    await touch('aba-sample', { dx: 50 });
    await touch('aba-sample-mark', { dx: 50 });
    expect(onSample).toHaveBeenCalledTimes(2);
    expect(onOption).not.toHaveBeenCalled();
  });
});

describe('метка над образцом в пробе match', () => {
  it('без метки (L0) элемента нет', async () => {
    await mount({ mark: false });
    expect(screen.queryByTestId('aba-sample-mark')).toBeNull();
  });

  it('с меткой: касание метки — касание образца, одно событие на касание', async () => {
    const { onSample, onOption } = await mount({ mark: true });
    await touch('aba-sample-mark');
    expect(onSample).toHaveBeenCalledTimes(1);
    expect(onOption).not.toHaveBeenCalled();
  });

  it('межпробная пауза (пустые плиты): метки нет', async () => {
    await mount({ mark: true, empty: true });
    expect(screen.queryByTestId('aba-sample-mark')).toBeNull();
  });
});

describe('варианты ответа — прежнее правило выбора', () => {
  it('сдвиг меньше 10 pt — выбор засчитан, с id варианта', async () => {
    const { onOption } = await mount();
    await touch('aba-option-1', { dx: 9 });
    expect(onOption).toHaveBeenCalledTimes(1);
    expect(onOption.mock.calls[0][0]).toBe('pear');
  });

  it.each([10, 12, 50])('сдвиг %i pt — выбор не засчитан', async (dx) => {
    const { onOption, onSample } = await mount();
    await touch('aba-option-0', { dx });
    expect(onOption).not.toHaveBeenCalled();
    expect(onSample).not.toHaveBeenCalled();
  });

  it('второй палец — выбор не засчитан', async () => {
    const { onOption } = await mount();
    await touch('aba-option-0', { finger: 1 });
    expect(onOption).not.toHaveBeenCalled();
  });

  it('касание, начатое до показа кадра, — выбор не засчитан', async () => {
    const { onOption } = await mount({ frameShownAt: manualClock().now() + 500 });
    await touch('aba-option-0');
    expect(onOption).not.toHaveBeenCalled();
  });
});

// №212, раздел 2: зона за краем плиты — только на шаге «Коснись» с рукой L3; проба `match` (TrialFrame не передаёт
// `sampleHitSlop`) её не получает, и с меткой над образцом до касания тоже
describe('касание у руки — не в пробе match', () => {
  it('проба match: метка над образцом, образца не касались — hitSlop у плиты образца нет', async () => {
    await mount({ mark: true, sampleTouched: false });
    expect(screen.getByTestId('aba-sample').props.hitSlop).toBeUndefined();
  });

  it('проверка не пустая: переданный sampleHitSlop доходит до плиты образца', async () => {
    await mount({ mark: true, sampleTouched: false, sampleHitSlop: { bottom: 32, right: 16 } });
    expect(screen.getByTestId('aba-sample').props.hitSlop).toEqual({ bottom: 32, right: 16 });
  });

  it('проба match: касание образца за его краем (locationY больше высоты) — onSample без признака руки', async () => {
    const { clock, onSample } = await mount({ mark: true, sampleTouched: false });
    const el = screen.getByTestId('aba-sample');
    await fireEvent(el, 'layout', { nativeEvent: { layout: { x: 0, y: 0, width: 160, height: 160 } } });
    const where = { pageX: 100, pageY: 100, identifier: 0, locationX: 80, locationY: 190 };
    await fireEvent(el, 'pressIn', { nativeEvent: where });
    await fireEvent(el, 'press', { nativeEvent: where });
    await fireEvent(el, 'pressOut', { nativeEvent: where });
    expect(onSample.mock.calls).toEqual([[clock.now()]]);
  });
});

/**
 * Нативный жест образца (тест на телефоне 2026-12-02): на Android второй палец и смазанное касание до `Pressable`
 * не доходят — их ловит `Gesture.Tap` из Gesture Handler. Одно касание по двум путям засчитывается один раз.
 */
describe('образец — нативный жест (второй палец, сдвиг)', () => {
  const nativeTap = async (x = 80, y = 80) => {
    await act(async () => {
      fireGestureHandler(getByGestureTestId('aba-sample-native'), [{ state: State.BEGAN }, { state: State.ACTIVE }, { state: State.END, x, y }]);
    });
  };

  it('касание только нативным жестом (до Pressable не дошло) — засчитано', async () => {
    const { onSample } = await mount();
    await nativeTap();
    expect(onSample).toHaveBeenCalledTimes(1);
  });

  it('одно касание пришло и к Pressable, и к жесту — засчитано один раз', async () => {
    const { clock, onSample } = await mount();
    const el = screen.getByTestId('aba-sample');
    // палец лёг (Pressable), жест кончился раньше, чем Pressable получил отпускание
    await fireEvent(el, 'pressIn', { nativeEvent: { pageX: 100, pageY: 100, identifier: 0 } });
    await act(async () => clock.advance(120));
    await nativeTap();
    await fireEvent(el, 'press', { nativeEvent: { pageX: 100, pageY: 100, identifier: 0 } });
    await fireEvent(el, 'pressOut', { nativeEvent: { pageX: 100, pageY: 100, identifier: 0 } });
    expect(onSample).toHaveBeenCalledTimes(1);
    // следующее касание — снова засчитывается
    await act(async () => clock.advance(500));
    await nativeTap();
    expect(onSample).toHaveBeenCalledTimes(2);
  });

  it('оба пути одного касания в одну миллисекунду — засчитано один раз, в любом порядке (`qa-engineer`)', async () => {
    const { clock, onSample } = await mount();
    const el = screen.getByTestId('aba-sample');
    await fireEvent(el, 'pressIn', { nativeEvent: { pageX: 100, pageY: 100, identifier: 0 } });
    await nativeTap();
    await fireEvent(el, 'press', { nativeEvent: { pageX: 100, pageY: 100, identifier: 0 } });
    await fireEvent(el, 'pressOut', { nativeEvent: { pageX: 100, pageY: 100, identifier: 0 } });
    expect(onSample).toHaveBeenCalledTimes(1);
    // события пришли пачкой: сначала весь Pressable, потом весь жест — часы те же
    await act(async () => clock.advance(500));
    await touch('aba-sample');
    await nativeTap();
    expect(onSample).toHaveBeenCalledTimes(2);
    await act(async () => clock.advance(500));
    await nativeTap();
    await touch('aba-sample');
    expect(onSample).toHaveBeenCalledTimes(3);
  });

  it('жест, начатый до показа кадра, — не засчитан', async () => {
    const { onSample } = await mount({ frameShownAt: manualClock().now() + 500 });
    await nativeTap();
    expect(onSample).not.toHaveBeenCalled();
  });

  it('жест не дошёл до конца (палец ушёл с образца) — не засчитан', async () => {
    const { onSample } = await mount();
    await act(async () => {
      fireGestureHandler(getByGestureTestId('aba-sample-native'), [{ state: State.BEGAN }, { state: State.FAILED }]);
    });
    expect(onSample).not.toHaveBeenCalled();
  });

  it('у вариантов ответа нативного жеста нет', async () => {
    await mount();
    expect(() => getByGestureTestId('aba-choice-pear-native')).toThrow();
  });
});

describe('образец — нативный жест: край (`child-ux-specialist` 2026-12-03)', () => {
  const layout = async () => {
    await act(async () => {
      fireEvent(screen.getByTestId('aba-sample'), 'layout', { nativeEvent: { layout: { x: 0, y: 0, width: 160, height: 160 } } });
    });
  };
  const nativeTapAt = async (x: number, y: number) => {
    await act(async () => {
      fireGestureHandler(getByGestureTestId('aba-sample-native'), [{ state: State.BEGAN }, { state: State.ACTIVE }, { state: State.END, x, y }]);
    });
  };

  it('отпущено в 10 pt за краем — засчитано (как у Pressable), в 60 pt — нет', async () => {
    const { clock, onSample } = await mount();
    await layout();
    await nativeTapAt(170, 80);
    expect(onSample).toHaveBeenCalledTimes(1);
    await act(async () => clock.advance(500));
    await nativeTapAt(220, 80);
    expect(onSample).toHaveBeenCalledTimes(1);
  });
});

// Обратный порядок путей одного касания (проверка `qa-engineer` 2026-12-03): `Pressable` засчитал отпускание раньше,
// чем нативный жест того же касания дошёл до конца, — второй засчёт был бы лишним касанием образца в журнале ABA.
// Часы — свои: жест в jest-utils приходит одним вызовом (BEGAN…END), поэтому его начало ставится назад во времени,
// к моменту, когда палец лёг (как на телефоне: оба пути видят одно касание).
describe('образец — Pressable первым, жест того же касания следом', () => {
  async function mountAt() {
    let t = 1_000;
    const clock = { now: () => t, at: () => () => undefined };
    const onSample = jest.fn();
    await renderWithProviders(
      <AbaClockProvider clock={clock}>
        <MatchField sampleId="apple" field={FIELD} visual={plan(false)} sampleTouched activeIds={FIELD} chosenId={null} sampleSize={160} choiceSize={96} frameShownAt={0} empty={false} onSample={onSample} onOption={jest.fn()} />
      </AbaClockProvider>,
    );
    return { onSample, setT: (ms: number) => (t = ms) };
  }
  const nativeTap = async () => {
    await act(async () => {
      fireGestureHandler(getByGestureTestId('aba-sample-native'), [{ state: State.BEGAN }, { state: State.ACTIVE }, { state: State.END, x: 80, y: 80 }]);
    });
  };

  it('Pressable засчитал в 1120, жест того же касания (начат в 1000) кончился следом — засчитано один раз', async () => {
    const { onSample, setT } = await mountAt();
    const el = screen.getByTestId('aba-sample');
    await fireEvent(el, 'pressIn', { nativeEvent: { pageX: 100, pageY: 100, identifier: 0 } });
    setT(1_120);
    await fireEvent(el, 'press', { nativeEvent: { pageX: 100, pageY: 100, identifier: 0 } });
    setT(1_000);
    await nativeTap();
    setT(1_121);
    await fireEvent(el, 'pressOut', { nativeEvent: { pageX: 100, pageY: 100, identifier: 0 } });
    expect(onSample).toHaveBeenCalledTimes(1);
  });

  it('отдельное касание жестом после засчитанного Pressable — снова засчитано', async () => {
    const { onSample, setT } = await mountAt();
    await touch('aba-sample');
    setT(1_400);
    await nativeTap();
    expect(onSample).toHaveBeenCalledTimes(2);
  });
});
