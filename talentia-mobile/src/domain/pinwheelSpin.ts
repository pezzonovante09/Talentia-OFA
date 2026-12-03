/**
 * Физика вертушки награды (токены `abaRewardScene.pinwheel`, направление `docs/design/aba-motion-2026-12-03.md` §3).
 * Чистые функции над числами: ω в об/с (плюс — по часовой на экране, ось y вниз), время в секундах. Все функции —
 * worklet: сцена зовёт их из кадра и жеста на UI-потоке Reanimated, тесты — как обычные функции.
 */

export type SpinTune = {
  maxRevS: number;
  tapRevS: number;
  frictionRevS2: number;
  endFrictionRevS2: number;
  dragAccelRevS2: number;
  minReleaseRevS: number;
  radiusFloor: number;
  deadZone: number;
};

/** Скорость не выше потолка в обе стороны. */
export function capSpin(omega: number, tune: SpinTune): number {
  'worklet';
  return Math.max(-tune.maxRevS, Math.min(tune.maxRevS, omega));
}

/** Тап: толчок в сторону текущего вращения, а в покое — в сторону последнего (`dir`), до потолка. */
export function spinTap(omega: number, dir: number, tune: SpinTune): number {
  'worklet';
  const d = omega !== 0 ? Math.sign(omega) : dir < 0 ? -1 : 1;
  return d * Math.min(tune.maxRevS, Math.abs(omega) + tune.tapRevS);
}

/** Выбег: постоянное трение тянет ω к нулю, через ноль не переходит. */
export function spinCoast(omega: number, dtS: number, frictionRevS2: number): number {
  'worklet';
  const left = Math.abs(omega) - frictionRevS2 * dtS;
  return left > 0 ? Math.sign(omega) * left : 0;
}

/** Под пальцем: ω идёт к скорости пальца (в пределах потолка) с ускорением не больше `dragAccelRevS2`. */
export function spinFollow(omega: number, target: number, dtS: number, tune: SpinTune): number {
  'worklet';
  const goal = capSpin(target, tune);
  const step = tune.dragAccelRevS2 * dtS;
  if (Math.abs(goal - omega) <= step) return goal;
  return omega + Math.sign(goal - omega) * step;
}

/**
 * Угловая скорость пальца в об/с: (r × v) / |r|², r — от оси, v — скорость пальца (pt/с), `side` — сторона головки.
 * У самой оси (ближе `deadZone`) палец ничего не задаёт; знаменатель не меньше `radiusFloor` стороны.
 */
export function fingerRevS(rx: number, ry: number, vx: number, vy: number, side: number, tune: SpinTune): number {
  'worklet';
  const r = Math.hypot(rx, ry);
  if (side <= 0 || r < tune.deadZone * side) return 0;
  const floor = Math.max(r, tune.radiusFloor * side);
  const radS = (rx * vy - ry * vx) / (floor * floor);
  return radS / (2 * Math.PI);
}

/** Отпускание: скорость пальца до потолка; слишком медленно — вертушка стоит, где отпустили. */
export function spinRelease(fingerOmega: number, tune: SpinTune): number {
  'worklet';
  const w = capSpin(fingerOmega, tune);
  return Math.abs(w) < tune.minReleaseRevS ? 0 : w;
}
