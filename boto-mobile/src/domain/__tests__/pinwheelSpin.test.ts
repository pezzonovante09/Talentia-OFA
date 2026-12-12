/**
 * Физика вертушки: в обе стороны, потолок скорости, линейная остановка, calm (тест владельца 2026-12-02,
 * `docs/design/aba-motion-2026-12-03.md` §3).
 */
import { abaRewardScene } from '../../design/abaTokens';
import { capSpin, fingerRevS, spinCoast, spinFollow, spinRelease, spinTap, type SpinTune } from '../pinwheelSpin';

const K = abaRewardScene.pinwheel;
const base = { dragAccelRevS2: K.dragAccelRevS2, minReleaseRevS: K.minReleaseRevS, radiusFloor: K.radiusFloor, deadZone: K.deadZone };
const NORMAL: SpinTune = { ...base, maxRevS: K.maxRevS, tapRevS: K.tapRevS, frictionRevS2: K.frictionRevS2, endFrictionRevS2: K.endFrictionRevS2 };
const CALM: SpinTune = { ...base, ...K.calm };
const SIDE = 200;

/** Выбег до остановки шагами по 1/60 с: время и путь в оборотах. */
function coast(omega: number, friction: number) {
  let w = omega;
  let t = 0;
  let turns = 0;
  while (w !== 0 && t < 30) {
    const dt = 1 / 60;
    w = spinCoast(w, dt, friction);
    turns += w * dt;
    t += dt;
  }
  return { t, turns };
}

describe('потолок Ц2.9', () => {
  it('обычный режим — не быстрее 1 об/с, calm — 0.5', () => {
    expect(K.maxRevS).toBeLessThanOrEqual(1);
    expect(K.calm.maxRevS).toBeLessThanOrEqual(0.5);
  });

  it('тапы не разгоняют выше потолка', () => {
    let w = 0;
    for (let i = 0; i < 10; i++) w = spinTap(w, 1, NORMAL);
    expect(w).toBe(NORMAL.maxRevS);
    w = 0;
    for (let i = 0; i < 10; i++) w = spinTap(w, 1, CALM);
    expect(w).toBe(CALM.maxRevS);
  });

  it('палец не разгоняет выше потолка ни в одну сторону', () => {
    let w = 0;
    for (let i = 0; i < 120; i++) w = spinFollow(w, 50, 1 / 60, NORMAL);
    expect(w).toBe(NORMAL.maxRevS);
    for (let i = 0; i < 120; i++) w = spinFollow(w, -50, 1 / 60, NORMAL);
    expect(w).toBe(-NORMAL.maxRevS);
    expect(spinRelease(50, NORMAL)).toBe(NORMAL.maxRevS);
    expect(spinRelease(-50, CALM)).toBe(-CALM.maxRevS);
    expect(capSpin(-9, NORMAL)).toBe(-NORMAL.maxRevS);
  });
});

describe('тап', () => {
  it('первый толчок — по часовой', () => {
    expect(spinTap(0, 1, NORMAL)).toBe(NORMAL.tapRevS);
  });

  it('в покое толкает в сторону последнего вращения', () => {
    expect(spinTap(0, -1, NORMAL)).toBe(-NORMAL.tapRevS);
  });

  it('на ходу толкает в сторону текущего вращения', () => {
    expect(spinTap(-0.3, 1, NORMAL)).toBe(-Math.min(NORMAL.maxRevS, 0.3 + NORMAL.tapRevS));
  });

  it('calm: тап до потолка, без накопления', () => {
    expect(spinTap(0, 1, CALM)).toBe(0.5);
    expect(spinTap(0.4, 1, CALM)).toBe(0.5);
  });
});

describe('выбег', () => {
  it('трение постоянное: с потолка встаёт за max / friction секунд', () => {
    const { t } = coast(NORMAL.maxRevS, NORMAL.frictionRevS2);
    expect(t).toBeCloseTo(NORMAL.maxRevS / NORMAL.frictionRevS2, 1);
    expect(t).toBeLessThanOrEqual(2.5);
  });

  it('в обе стороны одинаково и через ноль не переходит', () => {
    const cw = coast(0.8, NORMAL.frictionRevS2);
    const ccw = coast(-0.8, NORMAL.frictionRevS2);
    expect(ccw.t).toBeCloseTo(cw.t, 5);
    expect(ccw.turns).toBeCloseTo(-cw.turns, 5);
    expect(spinCoast(0.001, 1, 0.6)).toBe(0);
    expect(spinCoast(-0.001, 1, 0.6)).toBe(0);
  });

  it('calm: тап с покоя встаёт меньше чем за 2 с', () => {
    const { t, turns } = coast(spinTap(0, 1, CALM), CALM.frictionRevS2);
    expect(t).toBeLessThan(2);
    expect(turns).toBeLessThan(0.5);
  });

  it('после конца сцены тормозит не дольше 2 с', () => {
    expect(coast(NORMAL.maxRevS, NORMAL.endFrictionRevS2).t).toBeLessThanOrEqual(2);
    expect(coast(CALM.maxRevS, CALM.endFrictionRevS2).t).toBeLessThanOrEqual(2);
  });
});

describe('палец', () => {
  it('справа от оси вниз — по часовой (плюс), вверх — против (минус)', () => {
    expect(fingerRevS(80, 0, 0, 300, SIDE, NORMAL)).toBeGreaterThan(0);
    expect(fingerRevS(80, 0, 0, -300, SIDE, NORMAL)).toBeLessThan(0);
  });

  it('над осью вправо — по часовой, влево — против', () => {
    expect(fingerRevS(0, -80, 300, 0, SIDE, NORMAL)).toBeGreaterThan(0);
    expect(fingerRevS(0, -80, -300, 0, SIDE, NORMAL)).toBeLessThan(0);
  });

  it('движение к оси и от неё не крутит', () => {
    expect(fingerRevS(80, 0, 300, 0, SIDE, NORMAL)).toBeCloseTo(0, 10);
  });

  it('у самой оси палец ничего не задаёт', () => {
    expect(fingerRevS(SIDE * NORMAL.deadZone * 0.9, 0, 0, 900, SIDE, NORMAL)).toBe(0);
  });

  it('близко к оси знаменатель не меньше radiusFloor стороны', () => {
    const r = SIDE * 0.2; // вне мёртвой зоны, но ближе radiusFloor
    const floor = SIDE * NORMAL.radiusFloor;
    expect(fingerRevS(r, 0, 0, 300, SIDE, NORMAL)).toBeCloseTo((r * 300) / (floor * floor) / (2 * Math.PI), 10);
  });

  it('смена стороны под пальцем — через ноль, с ограниченным ускорением', () => {
    let w = NORMAL.maxRevS;
    let t = 0;
    while (w > -NORMAL.maxRevS) {
      const next = spinFollow(w, -NORMAL.maxRevS, 1 / 60, NORMAL);
      expect(Math.abs(next - w)).toBeLessThanOrEqual(NORMAL.dragAccelRevS2 / 60 + 1e-9);
      w = next;
      t += 1 / 60;
    }
    expect(t).toBeCloseTo((2 * NORMAL.maxRevS) / NORMAL.dragAccelRevS2, 1);
  });

  it('медленный отпуск — вертушка стоит', () => {
    expect(spinRelease(NORMAL.minReleaseRevS / 2, NORMAL)).toBe(0);
    expect(spinRelease(-NORMAL.minReleaseRevS / 2, NORMAL)).toBe(0);
  });
});
