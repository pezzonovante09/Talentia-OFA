/**
 * Пауза взрослого (владелец 2026-12-08: «кнопка паузы, чтоб не было обратного отсчёта»). Тот же путь, что сворачивание
 * (`session.phase8-resume.test.tsx`), только начатый удержанием «Пауза»: прерванная проба не пишется и повторяется с SD,
 * срока у паузы нет внутри дня, сворачивание на паузе её не снимает, продолжает только удержание «Продолжить».
 */
import { ABA_TARGETS } from '../../../src/content/aba';
import { initialTargetState } from '../../../src/domain/abaPrompting';
import ru from '../../../src/i18n/locales/ru.json';
import { asAbaWriter } from '../../../src/services/local/__tests__/nodeSql';
import { saveChildState } from '../../../src/services/local/childState';
import { useAbaRun } from '../../../src/state/abaRun';
import { fireEvent, screen, waitFor } from '../../../src/test/render';
import { CHILD_BREAK_MS } from '../../../src/types/aba';
import {
  KID,
  HIDDEN,
  router,
  clock,
  db,
  count,
  registerAbaSessionHooks,
  registerPhase8Hooks,
  background,
  foreground,
  iso,
  kill,
  mount,
  restartClock,
  snapshot,
  snapshotAt,
  sessions,
  toTrial,
  acquisitionAtL0,
  answerRight,
  correctOption,
  stepTo,
  border,
  chooseFirst,
  inTrial,
  stimOf,
  tick,
  tickUntil,
} from '../../../src/test/abaSessionHarness';

jest.setTimeout(60_000);

jest.mock('expo-keep-awake', () => ({ useKeepAwake: () => undefined }));
jest.mock('../../../src/assets/registry', () => jest.requireActual<typeof import('../../../src/test/abaScreenMocks')>('../../../src/test/abaScreenMocks').registryWithArtTestIds());
jest.mock('../../../src/services/abaIds', () => jest.requireActual<typeof import('../../../src/test/abaScreenMocks')>('../../../src/test/abaScreenMocks').countingAbaIds());
jest.mock('expo-router', () => jest.requireActual<typeof import('../../../src/test/abaScreenMocks')>('../../../src/test/abaScreenMocks').expoRouterMock());

registerAbaSessionHooks();

async function hold(testID: string) {
  await fireEvent(screen.getByTestId(testID), 'pressIn');
  await tick(1500);
}

describe('пауза взрослого', () => {
  registerPhase8Hooks();

  it('1. короткое касание «Пауза» — не пауза: проба на месте, подсказка «держите»; на кнопке слово, не столбики карточки', async () => {
    await toTrial();
    expect(screen.getByTestId('aba-pause-word').props.children).toBe(ru.abaSession.pause);
    await fireEvent(screen.getByTestId('aba-pause'), 'pressIn');
    await tick(200);
    await fireEvent(screen.getByTestId('aba-pause'), 'pressOut');
    expect(screen.getByTestId('aba-pause-hint')).toBeTruthy();
    expect(screen.queryByTestId('aba-held')).toBeNull();
    expect(screen.getByTestId('aba-sample')).toBeTruthy();
  });

  it('2. удержание «Пауза» → кадр паузы без таймера; 90 с → «Продолжить»: та же проба, проб не прибавилось, pausedMs +90 с', async () => {
    await toTrial();
    const sample = stimOf('aba-sample');
    const before = (await snapshot())!;
    await hold('aba-pause');
    const heldAt = clock.now();
    await waitFor(() => expect(screen.getByTestId('aba-held')).toBeTruthy());
    expect(screen.getByText(ru.abaSession.held.title)).toBeTruthy();
    expect(screen.getByText(ru.abaSession.held.refusalHint)).toBeTruthy();
    expect(screen.queryByTestId('aba-sample')).toBeNull();
    // ни кольца перерыва, ни счёта: на кадре только строка, кнопка и подпись
    expect(screen.queryByTestId('aba-break-ring')).toBeNull();
    const saved = (await snapshot())!;
    expect(saved.adultPause).toBe(true);
    expect(await snapshotAt()).toBe(iso(heldAt));
    await tick(90_000);
    // занятие стоит само: ничего не записано, кадр тот же
    expect(screen.getByTestId('aba-held')).toBeTruthy();
    expect(await count('aba_trials')).toBe(0);
    await hold('aba-resume');
    await waitFor(() => expect(screen.getByTestId('aba-sample')).toBeTruthy());
    expect(stimOf('aba-sample')).toBe(sample);
    const after = (await snapshot())!;
    expect(after.sessionId).toBe(before.sessionId);
    expect(after.adultPause).toBeUndefined();
    expect(after.pausedMs).toBe(before.pausedMs + 90_000 + 1500);
    await answerRight();
    await waitFor(async () => expect(await count('aba_trials')).toBe(1));
  });

  it('3. пауза 45 мин (дольше срока сворачивания) → «Продолжить»: занятие не закрыто — новый выбор награды, затем проба', async () => {
    await toTrial();
    const before = (await snapshot())!;
    await hold('aba-pause');
    await waitFor(() => expect(screen.getByTestId('aba-held')).toBeTruthy());
    await tick(45 * 60_000);
    expect(screen.getByTestId('aba-held')).toBeTruthy();
    await hold('aba-resume');
    await waitFor(() => expect(screen.getByTestId('aba-choice')).toBeTruthy());
    await chooseFirst();
    await waitFor(() => expect(screen.getByTestId('aba-sample')).toBeTruthy());
    expect((await snapshot())!.sessionId).toBe(before.sessionId);
    expect(await count('aba_sessions')).toBe(0);
    expect(router.dismissTo).not.toHaveBeenCalled();
  });

  it('4. свернули на паузе и вернули — пауза остаётся, занятие само не продолжается', async () => {
    await toTrial();
    await hold('aba-pause');
    await waitFor(() => expect(screen.getByTestId('aba-held')).toBeTruthy());
    await background();
    await tick(40 * 60_000);
    await foreground();
    await tick(1000);
    expect(screen.getByTestId('aba-held')).toBeTruthy();
    expect(await count('aba_sessions')).toBe(0);
    await hold('aba-resume');
    await waitFor(() => expect(screen.getByTestId('aba-choice')).toBeTruthy());
  });

  it('5. выход на паузе — конец adult_stopped моментом паузы', async () => {
    await toTrial();
    await hold('aba-pause');
    const heldAt = clock.now();
    await waitFor(() => expect(screen.getByTestId('aba-held')).toBeTruthy());
    await tick(10 * 60_000);
    await fireEvent(screen.getByTestId('aba-exit'), 'pressIn');
    await tick(1500);
    await waitFor(() => expect(router.dismissTo).toHaveBeenCalledWith('/map'));
    const rows = await sessions();
    expect(rows).toHaveLength(1);
    expect([rows[0].endReason, rows[0].endedAt]).toEqual(['adult_stopped', iso(heldAt)]);
  });

  it('6. пауза на последствии — не обрывает его: строка «после этого экрана», проба записана, пауза перед следующим SD', async () => {
    await toTrial();
    await answerRight();
    await waitFor(async () => expect(await count('aba_trials')).toBe(1));
    expect(inTrial()).toBe(false);
    await hold('aba-pause');
    expect(screen.getByTestId('aba-pause-pending')).toBeTruthy();
    expect(screen.queryByTestId('aba-held')).toBeNull();
    await tickUntil(() => screen.queryByTestId('aba-held') !== null);
    // следующий SD не начат: на возврате — проба с SD, записанных по-прежнему одна
    expect(screen.queryByTestId('aba-sample')).toBeNull();
    expect((await snapshot())!.adultPause).toBe(true);
    await hold('aba-resume');
    await waitFor(() => expect(screen.getByTestId('aba-sample')).toBeTruthy());
    expect(await count('aba_trials')).toBe(1);
    expect(screen.queryByTestId('aba-pause-pending')).toBeNull();
  });

  it('7. ответ во время удержания «Пауза» засчитан: проба записана с последствием, пауза — перед следующим SD', async () => {
    await toTrial();
    await fireEvent(screen.getByTestId('aba-pause'), 'pressIn');
    await tick(500);
    await answerRight();
    await tick(1000);
    await waitFor(async () => expect(await count('aba_trials')).toBe(1));
    const trials = await db.all<{ body: string }>('SELECT body FROM aba_trials WHERE child_id = ?', [KID]);
    expect(JSON.parse(trials[0].body)).toMatchObject({ response: 'independent', promptLevelUsed: 0 });
    // удержание кончилось уже на последствии — пауза отложена до следующего SD
    expect(screen.getByTestId('aba-pause-pending')).toBeTruthy();
    await tickUntil(() => screen.queryByTestId('aba-held') !== null);
    expect(screen.queryByTestId('aba-sample')).toBeNull();
    expect(await count('aba_trials')).toBe(1);
  });

  it('8. перерыв ребёнка: пауза принята, кольцо идёт до конца; в конце — пауза вместо приглашения', async () => {
    await toTrial();
    await tick(500);
    await fireEvent.press(screen.getByTestId('aba-break-card'));
    await waitFor(() => expect(screen.getByTestId('aba-break')).toBeTruthy());
    const startedAt = clock.now();
    const maxMs = CHILD_BREAK_MS[(await snapshot())!.band];
    await hold('aba-pause');
    expect(screen.getByTestId('aba-pause-pending')).toBeTruthy();
    await tick(startedAt + maxMs - 1000 - clock.now());
    expect(screen.getByTestId('aba-break')).toBeTruthy();
    await tickUntil(() => screen.queryByTestId('aba-held') !== null);
    expect(clock.now()).toBeGreaterThanOrEqual(startedAt + maxMs);
    expect(await count('aba_sessions')).toBe(0);
    await hold('aba-resume');
    await waitFor(() => expect(screen.getByTestId('aba-break')).toBeTruthy());
  });

  it('8а. перерыв ребёнка: пауза на приглашении вернуться — сразу, «не вернулся» не записан; после паузы приглашение заново', async () => {
    await toTrial();
    await tick(500);
    await fireEvent.press(screen.getByTestId('aba-break-card'));
    await waitFor(() => expect(screen.getByTestId('aba-break')).toBeTruthy());
    const startedAt = clock.now();
    const maxMs = CHILD_BREAK_MS[(await snapshot())!.band];
    // кольцо кончилось без паузы — первое приглашение «Вернуться» (контур 6 у кнопки)
    await tickUntil(() => border() === 6);
    expect(clock.now()).toBeGreaterThanOrEqual(startedAt + maxMs);
    // кольцо уже выдано — пауза сразу: без взрослого два приглашения кончились бы `noReturn` → `device_inactivity`
    await hold('aba-pause');
    await waitFor(() => expect(screen.getByTestId('aba-held')).toBeTruthy());
    expect(screen.queryByTestId('aba-pause-pending')).toBeNull();
    await tick(90_000);
    expect(screen.getByTestId('aba-held')).toBeTruthy();
    expect((await sessions()).map((r) => r.endReason)).toEqual([]);
    const snap = (await snapshot())!;
    // в событиях только просьба ребёнка карточкой; ухода от занятия («не вернулся») нет
    expect([snap.endReason, snap.events.filter((e) => e.kind === 'assent').map((e) => ('action' in e ? e.action : null))]).toEqual([null, ['break']]);
    // взрослый вернулся — приглашение заново, при нём
    await hold('aba-resume');
    await waitFor(() => expect(screen.getByTestId('aba-break')).toBeTruthy());
  });

  it('9а. пауза на обучении карточке «перерыв»; процесс убит — холодный старт на паузе, после «Продолжить» обучение не повторяется', async () => {
    await mount();
    await waitFor(() => expect(screen.getByTestId('aba-card-training')).toBeTruthy());
    await hold('aba-pause');
    await waitFor(() => expect(screen.getByTestId('aba-held')).toBeTruthy());
    await waitFor(async () => expect((await snapshot())!.adultPause).toBe(true));
    await kill(60_000);
    await mount();
    await waitFor(() => expect(screen.getByTestId('aba-held')).toBeTruthy());
    await hold('aba-resume');
    await waitFor(() => expect(screen.queryByTestId('aba-held')).toBeNull());
    await tick(0);
    expect(screen.queryByTestId('aba-card-training')).toBeNull();
    expect(await count('aba_sessions')).toBe(0);
  });

  it('9б. «тихая пауза после Отказ»: пауза отложена до её конца и наступает перед следующим SD, занятие не закрыто', async () => {
    await toTrial();
    await fireEvent.press(screen.getByTestId('aba-panel-refusal'));
    await waitFor(() => expect(screen.getByTestId('aba-refusal-pause')).toBeTruthy());
    await hold('aba-pause');
    expect(screen.getByTestId('aba-pause-pending')).toBeTruthy();
    await tickUntil(() => screen.queryByTestId('aba-held') !== null || screen.queryByTestId('aba-refusal-pause') === null);
    await tick(0);
    expect((await sessions()).map((r) => r.endReason)).toEqual([]);
    expect(screen.getByTestId('aba-held')).toBeTruthy();
    expect(screen.queryByTestId('aba-sample')).toBeNull();
  });

  it('9. процесс убит на паузе — холодный старт снова на кадре паузы; «Продолжить» — та же проба', async () => {
    await toTrial();
    const sample = stimOf('aba-sample');
    await hold('aba-pause');
    await waitFor(() => expect(screen.getByTestId('aba-held')).toBeTruthy());
    await waitFor(async () => expect((await snapshot())!.adultPause).toBe(true));
    await kill(60_000);
    await mount();
    await waitFor(() => expect(screen.getByTestId('aba-held')).toBeTruthy());
    expect(screen.queryByTestId('aba-card-training')).toBeNull();
    expect((await snapshot())!.adultPause).toBe(true);
    await hold('aba-resume');
    await waitFor(() => expect(screen.getByTestId('aba-sample')).toBeTruthy());
    expect(stimOf('aba-sample')).toBe(sample);
    expect(await count('aba_sessions')).toBe(0);
    expect(await count('aba_trials')).toBe(0);
  });

  it('10. пауза до другого дня — конец adult_stopped моментом паузы, на карту', async () => {
    restartClock(new Date(2026, 10, 6, 23, 58).getTime());
    await toTrial();
    await hold('aba-pause');
    const heldAt = clock.now();
    await waitFor(() => expect(screen.getByTestId('aba-held')).toBeTruthy());
    await tick(5 * 60_000);
    expect(new Date(clock.now()).getDate()).not.toBe(new Date(heldAt).getDate()); // предпосылка: полночь между
    await hold('aba-resume');
    await waitFor(() => expect(router.dismissTo).toHaveBeenCalledWith('/map'));
    const rows = await sessions();
    expect(rows).toHaveLength(1);
    expect([rows[0].endReason, rows[0].endedAt]).toEqual(['adult_stopped', iso(heldAt)]);
    expect(await snapshot()).toBeNull();
  });

  it('12. пауза принята на знаке «принято» — строки нет, пока виден знак; знак ушёл — строка; следующий SD — кадр паузы', async () => {
    const mark = () => screen.queryByTestId('aba-praise-mark', HIDDEN) !== null;
    const wrongOption = () => {
      const right = correctOption();
      for (let i = 0; i < 3; i += 1) if (screen.queryByTestId(`aba-option-${i}`) && `aba-option-${i}` !== right) return `aba-option-${i}`;
      throw new Error('неверный вариант не найден');
    };
    await acquisitionAtL0(1);
    await toTrial();
    // неверно на L0 — нейтрально; следом проба коррекции, верный ответ в ней — `praise` со знаком «принято» 0…1000
    await fireEvent.press(screen.getByTestId('aba-sample'));
    await fireEvent.press(screen.getByTestId(wrongOption()));
    await waitFor(async () => expect(await count('aba_trials')).toBe(1));
    await tick(5000);
    await tickUntil(inTrial, 1000, 12);
    // удержание «Пауза» начато в пробе, ответ — через 700: удержание (1500) кончится на знаке, в M + 800
    await fireEvent(screen.getByTestId('aba-pause'), 'pressIn');
    await tick(700);
    await answerRight();
    await waitFor(async () => expect(await count('aba_trials')).toBe(2));
    const trials = await db.all<{ body: string }>('SELECT body FROM aba_trials WHERE child_id = ? ORDER BY rowid', [KID]);
    expect(JSON.parse(trials[1].body)).toMatchObject({ kind: 'correction', response: 'prompted', tokens: 0 });
    const M = clock.now();
    await tick(0);
    expect(mark()).toBe(true);
    await stepTo(M + 900);
    // пауза уже принята (удержание кончилось), знак ещё виден — строки взрослому нет, кадра паузы тоже
    expect(mark()).toBe(true);
    expect(screen.queryByTestId('aba-pause-pending')).toBeNull();
    expect(screen.queryByTestId('aba-held')).toBeNull();
    await stepTo(M + 1000);
    expect(mark()).toBe(false);
    expect(screen.getByTestId('aba-pause-pending')).toBeTruthy();
    await tickUntil(() => screen.queryByTestId('aba-held') !== null);
    expect(screen.queryByTestId('aba-sample')).toBeNull();
    expect(screen.queryByTestId('aba-pause-pending')).toBeNull();
    expect(await count('aba_trials')).toBe(2);
    expect((await snapshot())!.adultPause).toBe(true);
  });

  it('13. короткое касание выхода, затем удержание «Пауза», пока видна подсказка выхода — пауза срабатывает; подсказка касаний не ловит', async () => {
    await toTrial();
    await fireEvent(screen.getByTestId('aba-exit'), 'pressIn');
    await tick(200);
    await fireEvent(screen.getByTestId('aba-exit'), 'pressOut');
    // подсказка выхода лежит поверх кнопки «Пауза» (слева exitSize + 8, пауза — с exitSize + pauseGap) — сквозная
    expect(screen.getByTestId('aba-exit-hint').props.pointerEvents).toBe('none');
    await fireEvent(screen.getByTestId('aba-pause'), 'pressIn');
    await tick(1000);
    // подсказка (1200 мс) ещё на экране — удержание паузы идёт под ней
    expect(screen.getByTestId('aba-exit-hint')).toBeTruthy();
    await tick(500);
    await waitFor(() => expect(screen.getByTestId('aba-held')).toBeTruthy());
    expect((await snapshot())!.adultPause).toBe(true);
    expect(router.dismissTo).not.toHaveBeenCalled();
    expect(await count('aba_sessions')).toBe(0);
  });

  it('11. «Сам» — кнопки паузы нет', async () => {
    const two = ABA_TARGETS.find((t) => t.id === 'match-same-2')!;
    const three = ABA_TARGETS.find((t) => t.id === 'match-same-3')!;
    const states = {
      [two.id]: { ...initialTargetState(two), phase: 'mastered' as const, startPromptLevel: 0 as const, lastSuccessfulPromptLevel: 0 as const, masteredConfig: 'with_adult' as const, masteredBy: 'criterion' as const, lastMaintenanceSessionIndex: 0 },
      [three.id]: { ...initialTargetState(three), phase: 'acquisition' as const, startPromptLevel: 0 as const, lastSuccessfulPromptLevel: 0 as const },
    };
    await asAbaWriter(db, KID, (tx) => saveChildState(tx, KID, 'abaTargets', states, new Date(clock.now()).toISOString()));
    useAbaRun.getState().set({ config: 'alone', observers: [], primaryObserverId: null });
    await mount();
    await chooseFirst();
    await waitFor(() => expect(screen.getByTestId('aba-sample')).toBeTruthy());
    expect(screen.queryByTestId('aba-pause')).toBeNull();
    expect(screen.getByTestId('aba-exit')).toBeTruthy();
  });
});
