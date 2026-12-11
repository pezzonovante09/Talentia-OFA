/**
 * Ход ABA-сессии. Спецификация — «Единица работы», «Исправление ошибки»,
 * «Генерализация», «Поддержание» и «Разбор оркестратора сессии» в `ABA.md`.
 *
 * Здесь порядок, а не правила отдельной пробы: правила лежат в `abaPrompting`
 * (подсказки, затухание, остановка), `abaCriterion` (критерий, базовая линия,
 * поддержание), `abaTokens` (жетоны) и `abaTargetRules` (что годится в цель). Сессия их
 * связывает.
 *
 * Экран работает с сессией так: `nextStep` — что показать, `chooseReinforcer`,
 * `recordTrial`, `finishBreak`, `stopSession` — что произошло, `finishAbaSession` — итог.
 * Состояние — обычный объект, включая генератор случайных чисел (`seed`): сессию можно
 * сохранить посреди и продолжить после сворачивания, и она пойдёт так же.
 *
 * Порядок всегда один — предсказуемость структуры сама снижает проблемное поведение:
 * выбор подкрепителя → разогрев → базовая линия новых целей → блок A → перерыв → блок B
 * → перенос и поддержание → завершение на успешной пробе.
 */
import {
  ALONE_SILENT_TO_END,
  ALONE_SILENT_TO_OFFER_BREAK,
  INTERRUPTIONS_FOR_CONCERN,
  APP_MAX_PROMPT,
  CHILD_BREAKS_TO_END,
  CHILD_BREAK_MS,
  COUNTS_TOWARD_MASTERY,
  MAINTENANCE_GAP,
  MASTERY,
  MIXED_BLOCK,
  MIXED_NO_VERDICT_COUNTED,
  REFUSALS_TO_END,
  IOA_AFTER_FAILED_VERIFICATION,
  VERIFICATION_CHAIN_RUNS,
  VERIFICATION_TRIALS,
  REFUSAL_CARD_OFFER_MS,
  REFUSAL_QUIET_MS,
  UNRELIABLE_AFTER,
  type AbaConfig,
  type AbaExemplar,
  type AbaFormat,
  type AbaIoaRecord,
  type AbaObserver,
  type AbaResponse,
  type AbaSession,
  type AbaSessionEndReason,
  type AbaSessionEvent,
  type AbaTarget,
  type AbaTargetState,
  type AbaTrial,
  type AbaTrialKind,
  type MixedNoVerdictReason,
  type PromptLevel,
  type ScoringSource,
} from '../types/aba';
import type { AgeBand } from '../types/task';
import {
  applyBlockToDelay,
  applyPromptDependence,
  applyTrialToFading,
  clampToApp,
  clearDependenceOnMastery,
  correctionLevel,
  answerLevel,
  initialTargetState,
  isBreakdown,
  isObservingMiss,
  isPromptDependent,
  promptStateOf,
  trialInvariantErrors,
  type SessionTrials,
} from './abaPrompting';
import { applyChoiceBias, sessionSignals, type SessionSignal, type SignalSession } from './abaBarriers';
import {
  applyPlacementProbe,
  aloneFormatKey,
  formatUnlockedAlone,
  ladderBelow,
  ladderOf,
  passedMaintenance,
  placementCandidates,
  placementPassed,
} from './abaPlacement';
import { sessionParamsErrors, type AbaSessionParams } from './abaSessionParams';
import { ioaPasses, isVerified, masteryVerdict } from './abaIoa';
import {
  applyBaseline,
  applyGeneralizationProbe,
  applyMaintenanceProbe,
  applySession,
  BASELINE_CHAIN_RUNS,
  BASELINE_TRIALS,
  chainRuns,
  MATCH_BASELINE,
  generalizationPasses,
  isMaintenanceDue,
  isMasteryMet,
  isRoutine,
  markMastered,
  MAX_BASELINE_TARGETS,
  needsGeneralizationProbe,
  summarizeSession,
  startAfterObservingMisses,
} from './abaCriterion';
import {
  addTokens,
  awardForTrial,
  isBoardFull,
  nonContingentRoom,
  newSchedule,
  participationAward,
  reinforcerChoices,
  tryExchange,
  VARIABLE_RATIO,
  type Rng,
  type TokenAward,
  type TokenBoard,
  type TokenSchedule,
  withReturned,
} from './abaTokens';
import { matchNeighbourSets, programErrors, targetErrors, targetForBand } from './abaTargetRules';
import { pick, seeded, shuffle } from './abaRandom';
import {
  buildTrialStep,
  MEASURING_KINDS,
  scoreAgainst,
  type AbaTrialInput,
  type PlannedTrial,
  type TrialStep,
} from './abaTrialStep';

import {
  BREAK_CARD_MAX_OPPORTUNITIES,
  BREAK_CARD_TRAINING_SECONDS,
  type BreakCardStep,
} from './abaBreakCard';
import {
  closeSampleTouchSession,
  endsStepToday,
  fadeSampleTouch,
  isIndependentTouch,
  isTouchSuccess,
  markPassed,
  matchAllowedAlone,
  passesWith,
  SAMPLE_TOUCH_CLOSING_MAX,
  SAMPLE_TOUCH_DELAY_MS,
  SAMPLE_TOUCH_MAX_TRIALS,
  SAMPLE_TOUCH_WINDOW_MS,
  sampleTouchDue,
  touchConsequence,
  touchEventsOf,
  type SampleTouchInput,
  type SampleTouchLevel,
  type SampleTouchState,
} from './abaSampleTouch';
import { arrange, baselineMembers, poolErrors, setHalves, updateSets, type IdentifySet } from './abaIdentifySet';
import { mixedBlockId, mixedBlockTrials, mixedGroupDue, mixedVerdict, mixGroups, replacementSlot } from './abaMixedBlock';
import {
  applyStageSession,
  EXCHANGE_ACCESS_MS,
  immediateExchange,
  PAIRING,
  workingBoardSize,
  type TokenTrainingState,
} from './abaTokenTraining';

export type { AbaTrialInput, PlannedTrial, TrialStep } from './abaTrialStep';

// ---------------------------------------------------------------------------
// Константы сессии
// ---------------------------------------------------------------------------

/** Проб разогрева: сессия начинается с успеха. */
export const WARMUP_TRIALS = 2;

/** Обучаемых целей за сессию — не больше. */
export const MAX_TEACHING_TARGETS = 2;

/** Проб переноса и поддержания в конце сессии вместе. Переноса — не больше одной. */
export const MAX_PROBES = 2;

/**
 * Прогонов цепочки в блоке. Минимум для зачёта сессии у цепочки — в прогонах, и блок
 * ровно его и даёт: пять полных «помыть руки» в сессию не помещаются.
 */
export const CHAIN_RUNS_PER_BLOCK = MASTERY.minChainRunsPerSession;

/**
 * Лимит рабочего времени — предохранитель, а не план: запланированная сессия около 8
 * минут на полосе 5–6 и 12 дальше, коррекции добавляют пробы. Перерывы и обмен не
 * считаются. По лимиту сессия не обрывается, а закрывается успешной пробой. Взрослый
 * может уменьшить лимит (`StartInput.timeLimitMs`); точные минуты — с
 * `child-ux-specialist`.
 */
export const SESSION_TIME_LIMIT_MS: Record<AgeBand, number> = {
  '5-6': 10 * 60_000,
  '7': 15 * 60_000,
  '8': 15 * 60_000,
  '9-10': 15 * 60_000,
};

/** Сколько ребёнок выбирает подкрепитель, прежде чем выбрать предложат взрослому. */
export const REINFORCER_CHOICE_TIMEOUT_MS = 30_000;

/**
 * Нейтральная пауза между пробой коррекции и пробой переноса, когда отвлекающей пробы
 * нет (освоенных целей ещё нет): иначе перенос — эхо только что прозвучавшей модели.
 */
export const NEUTRAL_PAUSE_MS = 5000;

/**
 * Закрывающих проб подряд, после которых сессия кончается как есть — спокойно, без
 * требования. Завершать на неудаче нельзя, но и добиваться успеха без конца от
 * ребёнка, который сегодня не может, — тот же аверсивный сеанс.
 */
export const MAX_CLOSING_ATTEMPTS = 2;

/** Верная карточка `identify` — не больше двух раз подряд на одном месте. */
export const MAX_SAME_POSITION = 2;

/**
 * Место верной карточки при выборе из двух (решение методиста 39, 2026-11-18; приём рядов Геллермана): случайно, не
 * больше 3 раз подряд на одной стороне и не больше 4 мест подряд с чередованием (Л-П-Л-П), без выравнивания счёта
 * сторон. Выравнивание «реже занятое место» при двух местах давало почти строгое чередование — стратегия «жми на
 * другую сторону» брала ≈ 75 % проб.
 */
export const TWO_CHOICE_SIDE = { maxSameInRow: 3, maxAlternatingRun: 4 } as const;

/** Место верной при выборе из двух по прошлым местам цели в сессии (свежие в конце). */
export function twoChoicePosition(positions: readonly number[], rng: Rng): number {
  const ban = new Set<number>();
  const same = positions.slice(-TWO_CHOICE_SIDE.maxSameInRow);
  if (same.length === TWO_CHOICE_SIDE.maxSameInRow && same.every((p) => p === same[0])) ban.add(same[0]);
  const alt = positions.slice(-TWO_CHOICE_SIDE.maxAlternatingRun);
  if (alt.length === TWO_CHOICE_SIDE.maxAlternatingRun && alt.every((p, i) => i === 0 || p !== alt[i - 1])) {
    // ещё одно чередование продлило бы ряд: место — то же, что в прошлой пробе
    ban.add(1 - alt[alt.length - 1]);
  }
  const allowed = [0, 1].filter((p) => !ban.has(p));
  return allowed.length === 1 ? allowed[0] : pick(allowed.length ? allowed : [0, 1], rng);
}

/**
 * Сессий обучения без снижения стартового уровня и без роста доли самостоятельных, после
 * которых цель считается застрявшей: флаг `no_progress` специалисту, и цель уступает
 * слот следующей по программе. Иначе две застрявшие цели навсегда занимают оба слота, а
 * на полосе 5–6 — ещё и базовую линию всех следующих.
 */
export const NO_PROGRESS_SESSIONS = 5;

// ---------------------------------------------------------------------------
// Типы
// ---------------------------------------------------------------------------

/** Проба в плане сессии. Уровень подсказки и поле определяются, когда до неё дошла очередь. */
type QueueItem =
  | { kind: 'reinforcer' }
  /**
   * Проба шага «коснись картинки» (`abaSampleTouch.ts`): стоит в голове очереди, пока шаг идёт; `sampleId` выкладывает
   * `nextStep`; `closes` — закрывающая проба на модели, когда после шага в сессии ничего нет.
   */
  | { kind: 'sample_touch'; sampleId?: string; closes?: true }
  | { kind: 'trial'; trial: PlannedTrial }
  /**
   * Конец блока цели. `participation` — жетон за участие: у обучения и у измерения (базовая линия, проверка сверху
   * вниз; решение методиста 2) — у измерения только если в блоке был хоть один выбор.
   */
  | {
      kind: 'block_end';
      /** Цель блока; у набора — id набора, участники — в `members`. */
      targetId: string;
      participation: boolean;
      bridged?: true;
      members?: string[];
    }
  /** Перерыв: по расписанию, по детской карточке или по отказу (тогда с потолком длительности). */
  | {
      kind: 'break';
      initiatedBy?: 'child_card' | 'adult' | 'device_offer';
      maxMs?: number;
      offerCardMs?: number;
      cardTaken?: true;
      /** Обучающий перерыв по карточке: в `childBreaks` не идёт. */
      training?: true;
      /** Просьба во время последствия прошлой пробы — перерыв вместо следующего SD (№160). */
      between?: true;
    }
  /** Доступ к подкрепителю после обмена при обучении доске. */
  | { kind: 'access'; durationMs: number }
  /** Взрослый доводит прогон цепочки до конца без записи проб (снятая проверка сверху вниз). */
  | { kind: 'adult_finish_chain'; targetId: string; stepIds: string[] };

/** Что показать сейчас. */
export type AbaStep =
  | { kind: 'choose_reinforcer'; options: string[]; adultChoosesAfterMs: number }
  /**
   * Шаг «коснись картинки»: на экране только образец `sampleId`. Старт `startLevel`; L0 ждёт `delayMs`, метка и
   * модель — `windowMs`; `l4Available` — после модели просьба к взрослому (карточка L4); `index` — номер пробы шага.
   */
  | {
      kind: 'sample_touch';
      sampleId: string;
      startLevel: SampleTouchLevel;
      delayMs: number;
      windowMs: number;
      l4Available: boolean;
      index: number;
      closes: boolean;
      pauseBeforeMs: number;
    }
  | TrialStep
  /** Перерыв по расписанию. Обмен — только при полной доске. */
  | {
      kind: 'break';
      canExchange: boolean;
      pauseBeforeMs: number;
      /** Не по расписанию: по детской карточке или по отказу. Возврат — по действию ребёнка. */
      initiatedBy?: 'child_card' | 'adult' | 'device_offer';
      /** Потолок перерыва; ребёнок может закончить раньше. */
      maxMs?: number;
      /**
       * После отказа: столько подсвечена карточка «перерыв» (взрослый показывает на неё жестом).
       * Коснулся — `takeBreakCard`, полный перерыв; нет — тихая пауза до `maxMs`.
       */
      offerCardMs?: number;
    }
  /** Доступ к подкрепителю после обмена: экран показывает его и зовёт `finishAccess`. */
  | { kind: 'access'; durationMs: number }
  /**
   * Проверка сверху вниз снята посреди цепочки: рутина не обрывается (руки не остаются в мыле) —
   * экран просит взрослого довести оставшиеся звенья вместе с ребёнком. Проб не пишется; дальше —
   * `finishChainByAdult`.
   */
  | { kind: 'adult_finish_chain'; targetId: string; stepIds: string[] }
  /** `endedOnSuccess: false` — спокойный экран «закончили» без оценки и до обмена. */
  | {
      kind: 'end';
      /** Конец по бездействию: кадр конца нейтрален при любой причине, за пропущенным приглашением нет ничего приятного. */
      byInactivity: boolean;
      reason: AbaSessionEndReason;
      endedOnSuccess: boolean;
      /**
       * Цикл сопряжения на экране перехода: в сессии не было ни учебной, ни освоенной
       * цели (одна базовая линия), и без него ребёнок ушёл бы ни с чем. Жетон на доску из
       * одной ячейки и сразу обмен, доступ 20 с; в доску не идёт.
       */
      pairingCycle: boolean;
      /** Цикл сопряжения — через столько после экрана «закончили», как в сессии сопряжения. */
      pairingCycleAfterMs: number;
      pauseBeforeMs: number;
    };

export type AbaSessionState = {
  sessionId: string;
  sessionIndex: number;
  /** Локальный день сессии из `StartInput.day` — один источник дня для итога (В5). */
  day: string;
  config: AbaConfig;
  physicalPromptAllowed: boolean;
  observers: AbaObserver[];
  primaryObserverId: string | null;
  /** Ребёнок сопротивлялся физическому ведению: до конца сессии L4 нет ни у одной цели. */
  l4Stopped: boolean;
  /** Просьбы о перерыве по детской карточке (перерывы по расписанию не в счёт). */
  childBreaks: number;
  /** «Отказ» от взрослого за сессию. */
  refusals: number;
  /** «Сам»: пробы подряд без активности устройства. */
  aloneSilentRun: number;
  /** «Сам»: по целям — пробы подряд с активностью, но без засчитанной реакции. */
  unreliableRun: Record<string, number>;
  /** Цели, снятые до конца сессии: измерение ненадёжно. Для них сессия нейтральна. */
  unreliableTargetIds: string[];
  band: AgeBand;
  /** Окно ответа по формату, удлинённое специалистом (`AbaSessionParams.responseWindowMs`). */
  windowOverrideMs?: Partial<Record<AbaFormat, number>>;
  /** Специалист вернул паузу 5 с после ответа без жетона (`AbaSessionParams.longInterTrial`); читает экран. */
  longInterTrial?: true;
  startedAt: number;
  /** Начало работы — выбор подкрепителя сделан. От него считается лимит. */
  workStartedAt: number | null;
  timeLimitMs: number;
  pausedMs: number;
  /**
   * Взрослый поставил занятие на паузу (кнопка «Пауза», владелец 2026-12-08): снимок паузы. Пока флаг стоит, возврат
   * не закрывает занятие по `AWAY_ABANDON_MS` (`awayOutcome`, `held`); `resumeAbaSession` его снимает.
   */
  adultPause?: true;
  breakStartedAt: number | null;
  accessStartedAt: number | null;
  /** Остановка после решённого конца (отказ): причина остаётся, но ребёнка нет — обмена в конце и цикла сопряжения не будет. */
  stoppedAfterEnd?: boolean;
  /** Остановка сняла обмен, которому конец и полная доска давали ход: сессия с нулём обменов не решает ступень доски. */
  exchangeDropped?: boolean;
  /** Обмен прошёл, сцена доступа ещё не началась (№181): остановка в это окно вернёт жетоны этого обмена на доску. */
  pendingExchange?: { at: number; tokens: number; nonContingent: number } | null;
  /** Возврат, решённый остановкой: доска итога — доска плюс эти жетоны (и после повтора по живой доске). */
  returnedOnStop?: { at: number; tokens: number; nonContingent: number } | null;
  /** Нейтральная пауза перед следующим шагом: мост не нашёл, чем закрыть блок успехом. */
  pendingPauseMs: number;
  targets: Record<string, AbaTarget>;
  states: Record<string, AbaTargetState>;
  baselineTargetIds: string[];
  /** Цели базовой линии на проверке сверху вниз — взятые планом из `placementCandidates`. */
  placementTargetIds: string[];
  /** Цели блоков A и B. */
  teachingTargetIds: string[];
  /** Цели с пробой поддержания в этой сессии: практикой их не загрязняем. */
  maintenanceTargetIds: string[];
  /** Участники смешанного блока этой сессии (решение методиста 43): их пробы `verification` судит `mixedVerdict`. */
  mixedTargetIds?: string[];
  /** Освоенные цели для разогрева, отвлекающих и закрывающих проб: не цепочки, не на поддержании. */
  highPTargetIds: string[];
  /** Наборы `identify` ребёнка на эту сессию. */
  identifySets: IdentifySet[];
  /** Набор, который обучается в этой сессии: он занимает оба слота обучения. */
  set: IdentifySet | null;
  reinforcerOptions: string[];
  reinforcerId: string | null;
  reinforcerChosenBy: 'child' | 'adult' | null;
  /** Когда сделан последний выбор подкрепителя (мс); от него считается «обмен рутины, пока сессия свёрнута». */
  reinforcerChosenAt: number | null;
  /**
   * Пока сессия была свёрнута, рутина обменяла жетоны: «работаю за X» потеряло основание. До нового
   * выбора из трёх (по живой истории) обмен в сессии не выдаётся; старый `reinforcerId` остаётся
   * фактом утреннего выбора (методист, 2026-10-12).
   */
  reinforcerStale?: boolean;
  /**
   * Возврат после долгого сворачивания (2–30 мин, `awayOutcome`): выбор из трёх — сразу, в ближайшем шаге,
   * а не в точке обмена, как при `reinforcerStale` от рутины (`aba-pedagogy-specialist` 2026-10-25, п. 6).
   */
  rechooseNow?: boolean;
  queue: QueueItem[];
  trials: AbaTrial[];
  board: TokenBoard;
  /**
   * Версия `abaBoard`, с которой сессия последний раз сверялась. Запись доски при другой версии —
   * `AbaBoardConflictError`: доску изменила рутина; экран возобновляет сессию (`resumeAbaSession`)
   * и повторяет шаг.
   */
  boardRev: number;
  tokenTraining: TokenTrainingState;
  /** Обучение доске: обмен сразу, как доска полна, а не на перерыве. */
  immediateExchange: boolean;
  tokensEarned: number;
  exchangesMade: number;
  schedule: TokenSchedule;
  highPTokenPaid: boolean;
  /** Обучающий блок, начатый и ещё не оплаченный жетоном за участие. */
  openBlockTargetId: string | null;
  /**
   * Участие в долг: остановка или лимит оборвали начатый блок, или блок кончился неуспехом — жетон после успешной пробы.
   * Список целей и блоков (№212); у снимков до №212 — строка (`owedOf`).
   */
  participationOwed: string | string[] | null;
  /** Из долга — блоки, кончившиеся неуспехом обучения: успех «по построению» в конце занятия их не оплачивает (№212). */
  owedAfterFailure?: string[];
  /** Цели, чью проверку сверху вниз в этой сессии оборвала настоящая ошибка: их участие — в долг. */
  placementStopped?: string[];
  endReason: AbaSessionEndReason | null;
  brokenTargetId: string | null;
  closingAttempts: number;
  /** Ветка 5 закрывающей (№211): на чём была первая попытка — вторая идёт там же с полной моделью и взрослым. */
  closingRetry?: { targetId: string; exemplarId: string };
  events: AbaSessionEvent[];
  seed: number;
  /** Шаг «коснись картинки» на ребёнке, как он идёт в сессии (прохождение, затухание); нет — шаг не применяется. */
  sampleTouch?: SampleTouchState;
};

export type StartInput = {
  sessionId: string;
  sessionIndex: number;
  /**
   * Календарный день сессии — **локальная** дата устройства (`YYYY-MM-DD`), её считает вызывающий
   * код по часовому поясу устройства (ABA.md, В5): домен день из меток времени не выводит —
   * UTC сдвигал бы день вечерних сессий. По нему — дни критерия.
   */
  day: string;
  config: AbaConfig;
  band: AgeBand;
  /** Цели программ в порядке программы: обучаемые берутся первыми по этому порядку. */
  targets: readonly AbaTarget[];
  /** Состояния целей. Нет состояния — цель новая. */
  states: Readonly<Record<string, AbaTargetState>>;
  reinforcerPool: string[];
  /** Пары каталога, которые не ставятся в одну тройку (`apartPairs`, №164). Обязательно: новый вызов без пар молча потерял бы правило. */
  reinforcerApart: readonly [string, string][];
  /** Выборы прошлых сессий, свежие в конце. */
  reinforcerHistory: string[];
  /** Доска с прошлой сессии: жетоны не сгорают. Размер — по ступени обучения доске. */
  board?: Pick<TokenBoard, 'earned' | 'nonContingent' | 'returned'>;
  /** Версия `abaBoard`, из которой взята доска (`BoardRecord.rev`; нет записи — 0). */
  boardRev?: number;
  /** Сопряжение и обучение доске — на ребёнке. Без сопряжения рабочая сессия не начинается. */
  tokenTraining: TokenTrainingState;
  /** Наборы `identify` ребёнка. */
  identifySets?: IdentifySet[];
  /** Взрослый может уменьшить лимит, но не увеличить. */
  timeLimitMs?: number;
  /** Параметры специалиста (решение №61, `abaSessionParams.ts`). */
  params?: AbaSessionParams;
  /**
   * Автоподбор старта без специалиста (решение №56): на свежих лестницах — проверка сверху вниз
   * (`abaPlacement.ts`). Со специалистом — выключен: стартовые цели выбирает он.
   */
  autoPlacement?: boolean;
  /**
   * Разрешена ли физическая подсказка (L4) — из ABA-состояния ребёнка, по умолчанию нет.
   * Включает специалист или родитель за PIN после правила «мягко направлять, прекращать при
   * сопротивлении» (ABA.md, «Условия приватности для блоков 4 и 5»).
   */
  physicalPromptAllowed?: boolean;
  /** Наблюдатели ребёнка (ABA-состояние, без имён). Есть обученный — освоение подтверждается. */
  observers?: AbaObserver[];
  /** Кто ведёт сессию; `null` в «Сам». */
  primaryObserverId?: string | null;
  /**
   * Шаг «коснись картинки» (`abaSampleTouch.ts`). Нет — шаг не применяется (домен без него — как раньше); у ребёнка без
   * записи чтение входа (`abaStart.ts`) передаёт `initialSampleTouch()`: шаг не пройден.
   */
  sampleTouch?: SampleTouchState;
  startedAt: number;
  seed: number;
};

// ---------------------------------------------------------------------------
// План
// ---------------------------------------------------------------------------

export const MASTERED_PHASES: ReadonlySet<string> = new Set(['mastered', 'maintenance']);
export const TEACHING_PHASES: ReadonlySet<string> = new Set(['acquisition', 'generalization_check']);
const SUCCESS: ReadonlySet<AbaResponse> = new Set(['independent', 'prompted', 'approximation']);
/**
 * Причины, по которым в конце сессии бывает обмен. Уход и остановка взрослым — нет; свёрнутое приложение
 * (`app_backgrounded`) и программная ошибка (`app_error`) — тоже нет: жетоны остаются на живой доске (фаза 8).
 */
// отказ не отнимает заработанное: обмен — как при лимите
const EXCHANGE_AT_END: ReadonlySet<AbaSessionEndReason> = new Set(['completed', 'time_limit', 'breakdown', 'assent_withdrawn']);

/**
 * Кто засчитывает пробу в этой конфигурации. «Со взрослым» — источник цели. «Сам» —
 * устройство: громкость для `voice_volume`, касание для `identify`, остальное — детектор
 * начала звука без права на критерий.
 */
export function sessionScoring(target: AbaTarget, config: AbaConfig): ScoringSource {
  if (config === 'with_adult') return target.scoredBy;
  if (target.format === 'voice_volume') return 'device_loudness';
  if (target.format === 'identify' || target.format === 'match') return 'device_tap';
  return 'device_onset';
}

/** Проба этой цели в этой конфигурации может двигать критерий. */
function counts(target: AbaTarget, config: AbaConfig): boolean {
  return COUNTS_TOWARD_MASTERY[sessionScoring(target, config)];
}

const teachingExemplars = (t: AbaTarget): AbaExemplar[] => t.exemplars.filter((e) => e.role === 'teaching');

/**
 * Экземпляры по кругу в случайном порядке: критерий требует минимум двух разных. У цели с `samplePairs` круга нет
 * (методист 2026-11-26): у экземпляра один образец, и круг X, Y, Z, X, Y позволял бы набрать критерий по очереди, без
 * взгляда на образец, — на `n` проб порядок случайный, экземпляров поровну (±1, лишние — случайно), не больше
 * `MAX_SAME_POSITION` одинаковых подряд.
 */
function rotation(target: AbaTarget, rng: Rng, n?: number): (i: number) => string {
  const exemplars = shuffle(teachingExemplars(target), rng);
  const byCircle = (i: number) => exemplars[i % exemplars.length].id;
  if (!target.samplePairs || n === undefined) return byCircle;
  const ids = Array.from({ length: n }, (_, i) => byCircle(i));
  const runs = (xs: readonly string[]) => xs.some((x, i) => i >= MAX_SAME_POSITION && xs.slice(i - MAX_SAME_POSITION, i).every((y) => y === x));
  let order = shuffle(ids, rng);
  for (let guard = 0; runs(order) && guard < 50; guard += 1) order = shuffle(ids, rng);
  return (i) => order[i % order.length];
}

/** Прогон цепочки: каждое звено — отдельной строкой, в естественном порядке. */
function chainRun(target: AbaTarget, base: PlannedTrial, runIndex: number): PlannedTrial[] {
  return [...(target.steps ?? [])]
    .sort((a, b) => a.order - b.order)
    .map((step) => ({ ...base, stepId: step.id, runIndex }));
}

/** Проба цели — у цепочки целый прогон. Перенос и поддержание цепочки тоже прогоном. */
function unit(target: AbaTarget, base: PlannedTrial, runIndex = 0): PlannedTrial[] {
  return target.steps?.length ? chainRun(target, base, runIndex) : [base];
}

/**
 * Освоенное вперемешку в обучающем блоке (решение владельца 2026-11-19, условия методиста): перед каждой третьей и
 * пятой пробой цели — одна высоковероятная проба освоенной цели на других картинках. Это разнообразие, а не ускорение:
 * обучающие пробы блока остаются все, освоенные добавляются сверху, не больше двух на пять и не две подряд; первые
 * две пробы цели идут подряд. Только когда цель стартует без подсказки или с меткой над образцом (до
 * `maxStartLevel`) — не в безошибочной сессии — и когда доска выросла до трёх ячеек (ступень доски
 * `minBoardStage`): на ступенях доски 1–2 жетон за каждый ответ важнее. В блоке 10 — четыре пробы вперемешку. Подкрепление — как у любой высоковероятной: похвала, жетон один на сессию
 * (`awardForTrial`); щедрое подкрепление освоенного ухудшает новое (Volkert 2008, Charlop 1992). В критерий и в
 * расписание поддержания не идёт (`high_p`). Выключает специалист (`AbaSessionParams.noInterspersal`).
 */
export const INTERSPERSAL = { everyTeaching: 2, maxStartLevel: 1, minBoardStage: 3 } as const;

/**
 * Пробы обучающего блока. `generalization` в обучении не используется никогда. `highP` — освоенные цели для проб
 * вперемешку (`INTERSPERSAL`); пусто — блок только из проб цели. У цепочек и сортировки вперемешку нет.
 */
function teachingBlock(target: AbaTarget, rng: Rng, highP: AbaTarget[] = []): PlannedTrial[] {
  const at = rotation(target, rng, target.blockSize);
  if (target.steps?.length) {
    return Array.from({ length: CHAIN_RUNS_PER_BLOCK }, (_, run) =>
      chainRun(target, { kind: 'teaching', targetId: target.id, exemplarId: at(run) }, run),
    ).flat();
  }
  if (target.matchMode === 'sort') return sortBlock(target, rng).map((exemplarId) => ({ kind: 'teaching' as const, targetId: target.id, exemplarId }));
  const out: PlannedTrial[] = [];
  for (let i = 0; i < target.blockSize; i += 1) {
    if (highP.length && i > 0 && i % INTERSPERSAL.everyTeaching === 0) out.push({ ...highPTrial(pick(highP, rng), rng), inBlockOf: target.id });
    out.push({ kind: 'teaching', targetId: target.id, exemplarId: at(i) });
  }
  return out;
}

/**
 * Блок сортировки: категории поровну (в блоке 5 — 3/2, какой три — случайно; в 10 — 5/5), одна
 * категория не больше двух раз подряд; предметы категории — по кругу.
 */
function sortBlock(target: AbaTarget, rng: Rng): string[] {
  const [a, b] = shuffle([...target.sortCategories!], rng);
  const n = target.blockSize;
  const left: Record<string, number> = { [a]: Math.ceil(n / 2), [b]: Math.floor(n / 2) };
  const items = (c: string) => shuffle(teachingExemplars(target).filter((e) => e.category === c), rng);
  const queue: Record<string, AbaExemplar[]> = { [a]: items(a), [b]: items(b) };
  const out: string[] = [];
  const cats: string[] = [];
  for (let i = 0; i < n; i += 1) {
    const run = cats.length >= MAX_SAME_POSITION && cats.slice(-MAX_SAME_POSITION).every((c) => c === cats[cats.length - 1]);
    const options = [a, b].filter((c) => left[c] > 0 && !(run && c === cats[cats.length - 1]));
    // больше осталось — тот и первый: иначе в конце блока выпадет серия
    const c = (options.length ? options : [a, b].filter((x) => left[x] > 0)).sort((x, y) => left[y] - left[x])[0];
    const list = queue[c];
    const e = list[cats.filter((x) => x === c).length % list.length];
    left[c] -= 1;
    cats.push(c);
    out.push(e.id);
  }
  return out;
}

/**
 * Базовая линия: три пробы без подсказки минимум на двух обучающих экземплярах, между
 * ними — высоковероятные пробы, если есть освоенные. У цепочки — два прогона без
 * подсказок; проваленное звено выполняет взрослый, и прогон идёт дальше.
 */
function baselineBlock(target: AbaTarget, highP: AbaTarget[], rng: Rng): PlannedTrial[] {
  const n = target.format === 'match' ? MATCH_BASELINE.trials : BASELINE_TRIALS;
  const at = rotation(target, rng, n);
  if (target.steps?.length) {
    return Array.from({ length: BASELINE_CHAIN_RUNS }, (_, run) =>
      chainRun(target, { kind: 'baseline', targetId: target.id, exemplarId: at(run) }, run),
    ).flat();
  }
  const out: PlannedTrial[] = [];
  for (let i = 0; i < n; i += 1) {
    if (i > 0 && highP.length) out.push(highPTrial(pick(highP, rng), rng));
    out.push({ kind: 'baseline', targetId: target.id, exemplarId: at(i) });
  }
  return out;
}

function highPTrial(target: AbaTarget, rng: Rng, kind: 'high_p' | 'closing' = 'high_p'): PlannedTrial {
  return { kind, targetId: target.id, exemplarId: pick(teachingExemplars(target), rng).id };
}

/**
 * Проба переноса: экземпляр `generalization`, перефразированный SD. Сначала пары
 * «экземпляр × формулировка», ещё не взятые самостоятельно: повтор взятой второй раз
 * не засчитывается.
 */
function generalizationProbe(target: AbaTarget, s: AbaTargetState, rng: Rng): PlannedTrial {
  const exemplars = target.exemplars.filter((e) => e.role === 'generalization');
  const variants: (string | undefined)[] = target.sdVariantKeys?.length ? target.sdVariantKeys : [undefined];
  const all = exemplars.flatMap((e) => variants.map((v) => ({ exemplarId: e.id, sdVariantKey: v })));
  const passed = new Set(
    s.generalizationProbes
      .filter((p) => p.response === 'independent')
      .map((p) => `${p.exemplarId}|${p.sdVariantKey ?? ''}`),
  );
  const fresh = all.filter((c) => !passed.has(`${c.exemplarId}|${c.sdVariantKey ?? ''}`));
  const chosen = pick(fresh.length ? fresh : all, rng);
  return {
    kind: 'generalization',
    targetId: target.id,
    exemplarId: chosen.exemplarId,
    ...(chosen.sdVariantKey ? { sdVariantKey: chosen.sdVariantKey } : {}),
  };
}

/** На сколько сессий просрочена проба поддержания. */
function overdue(s: AbaTargetState, sessionIndex: number): number {
  return sessionIndex - s.lastMaintenanceSessionIndex - MAINTENANCE_GAP[s.maintenanceGapIndex];
}

/**
 * Начать сессию: проверить цели, выбрать и разложить план.
 *
 * - Цель с ошибкой в описании (`abaTargetRules`) сессию не начинает: иначе процедура
 *   молча расходится с данными.
 * - «Сам»: `do_action` не предлагается вовсе — некому увидеть, поднял ли ребёнок руки.
 *   Обучаются, проходят базовую линию, перенос и поддержание только цели, чьи пробы
 *   здесь двигают критерий (`voice_volume`, `identify`); остальные освоенные — только
 *   отработка, с реакцией «Boto послушал».
 * - Базовая линия — первые по порядку программы новые цели, не больше двух.
 * - Обучаемые — первые по порядку цели в обучении с освоенными предпосылками, не
 *   больше двух.
 * - Перенос — одна проба за сессию, цели, которая держится на 60%, по кругу: той, у
 *   которой перенос был давнее всех, при равенстве — у которой зачётов меньше.
 * - Поддержание — сначала перепроверки после провала, потом самые просроченные. Вместе
 *   с переносом не больше двух.
 * - Цель с поддержанием в этой сессии не попадает ни в разогрев, ни в отвлекающие, ни в
 *   закрывающие пробы: иначе поддержание измеряет только что отработанное. Цепочки
 *   туда тоже не попадают: высоковероятная проба короткая, а прогон — нет.
 */
/** Полоса параметров специалиста — полоса сессии и каждой цели (решение №61). */
function withParamsBand(input: StartInput): StartInput {
  const band = input.params?.paramsBand;
  if (!band || band === input.band) return input;
  return { ...input, band, targets: input.targets.map((t) => targetForBand(t, band)) };
}

/** Форма ответа: касанием, голосом или телом. */
const RESPONSE_FORM: Record<AbaFormat, 'tap' | 'voice' | 'body'> = {
  identify: 'tap',
  match: 'tap',
  imitate_sound: 'voice',
  repeat_word: 'voice',
  voice_volume: 'voice',
  say: 'voice',
  do_action: 'body',
};

/**
 * Цели на базовую линию: без повторов, не больше `room`; две — из разных областей и с разной формой
 * ответа (методист, 2026-10-02), иначе вторая ждёт следующей сессии.
 */
function baselineChoice(candidates: readonly AbaTarget[], room: number): AbaTarget[] {
  const out: AbaTarget[] = [];
  for (const t of candidates) {
    if (out.length >= room) break;
    if (out.some((x) => x.id === t.id || x.area === t.area || RESPONSE_FORM[x.format] === RESPONSE_FORM[t.format])) continue;
    out.push(t);
  }
  return out;
}

export function startAbaSession(raw: StartInput): AbaSessionState {
  const paramErrors = sessionParamsErrors(raw.params, raw.band);
  if (paramErrors.length) throw new Error(paramErrors.join('; '));
  // полоса параметров специалиста заменяет полосу профиля во всех параметрах сразу (№61)
  const input = withParamsBand(raw);
  const { config, band, sessionIndex } = input;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.day)) throw new Error('День сессии — локальная дата YYYY-MM-DD');
  const r = seeded(input.seed);
  const rng = r.rng;

  for (const t of input.targets) {
    const errors = targetErrors(t);
    if (errors.length) throw new Error(`Цель ${t.id}: ${errors.join('; ')}`);
  }
  const pools = [...poolErrors(input.targets), ...programErrors(input.targets)];
  if (pools.length) throw new Error(pools.join('; '));

  if (!input.tokenTraining.pairingDone) {
    throw new Error('Сопряжение не закончено: сначала сессия сопряжения, а не рабочая');
  }

  const states: Record<string, AbaTargetState> = {};
  for (const t of input.targets) states[t.id] = input.states[t.id] ?? initialTargetState(t);

  // В «сам» нет do_action и say: неверное слово получило бы то же последствие, что и верное.
  // Рутины самообслуживания в сессию не входят вовсе: у них свой естественный момент —
  // прогон рутины (`abaRoutineRun.ts`, раунд 2, Р3). Их состояния здесь только для чтения —
  // чтобы предпосылка на освоенную рутину открывала цель.
  // «Сам»: цели `match` — только после пройденного шага «коснись картинки» (решение 1, часть В)
  const offered = input.targets.filter(
    (t) =>
      !isRoutine(t) &&
      !(config === 'alone' && (t.format === 'do_action' || t.format === 'say')) &&
      !(config === 'alone' && t.format === 'match' && !matchAllowedAlone(input.sampleTouch)),
  );
  const isMastered = (id: string) => states[id] !== undefined && MASTERED_PHASES.has(states[id].phase);
  // цель группы смешанного блока как предпосылка — освоена только после блока (решение 43): флаг
  // `mixed_not_established` следующую цель не открывает (методист 2026-11-27, №212)
  const inMixGroup = new Set(mixGroups(input.targets).flat().map((t) => t.id));
  const prerequisiteMet = (id: string) =>
    isMastered(id) && (!inMixGroup.has(id) || (states[id].mixedCheck?.done === true && !states[id].flags.includes('mixed_not_established')));
  const ready = (t: AbaTarget) => counts(t, config) && (t.prerequisiteTargetIds ?? []).every(prerequisiteMet);
  // «Сам»: обучать новому — только в формате, освоенном со взрослым (№60); до этого — поддержание
  const teachableHere = (t: AbaTarget) => config !== 'alone' || formatUnlockedAlone(aloneFormatKey(t), input.targets, states);
  const maxTeaching = input.params?.maxTeachingTargets ?? MAX_TEACHING_TARGETS;

  const single = offered.filter((t) => t.format !== 'identify');
  // застрявшая цель уступает слот следующей по программе; сама — если больше некому
  const stuck = (t: AbaTarget) => Number(states[t.id].flags.includes('no_progress'));
  const regular = single
    .filter((t) => TEACHING_PHASES.has(states[t.id].phase) && ready(t) && teachableHere(t))
    .sort((a, b) => stuck(a) - stuck(b))
    .slice(0, maxTeaching);

  // identify — только набором. Набор занимает оба слота обучения; готовы и набор, и
  // обычные цели — сессии чередуются
  const identifySets = updateSets(input.identifySets ?? [], offered, states, sessionIndex, ready);
  // наборов несколько (пулов несколько) — давнее обучавшийся первым
  const candidate = teachableHere({ format: 'identify' } as AbaTarget)
    ? ([...identifySets].sort((a, b) => a.lastSetSessionIndex - b.lastSetSessionIndex)[0] ?? null)
    : null;
  const regularLast = Math.max(-1, ...regular.map((t) => states[t.id].lastSessionIndex));
  const set = candidate && (regular.length === 0 || candidate.lastSetSessionIndex <= regularLast) ? candidate : null;
  const setMembers = set ? set.memberIds.map((id) => input.targets.find((t) => t.id === id)!) : [];
  // смешанный блок (решение методиста 43): цели, освоенные по отдельности, вперемешку; 10 проб — оба слота обучения,
  // как у набора
  const mixedDue = set ? null : mixedGroupDue(mixGroups(offered), states, input.day, (t) => counts(t, config));
  // потолок нейтральных «без итога» (методист 2026-11-18): после двух подряд эта сессия идёт без блока — оба слота
  // обучению; другая группа блок не подхватывает. Номер сессии в `yieldAt` сам истекает
  const mixed = mixedDue?.some((t) => states[t.id].mixedCheck?.yieldAt === sessionIndex) ? null : mixedDue;
  const mixedIds = mixed?.map((t) => t.id) ?? [];
  const teaching = set ? setMembers.filter((t) => TEACHING_PHASES.has(states[t.id].phase)) : mixed ? [] : regular;
  // 5–6: базовая линия занимает слоты обучения — иначе сессия малыша вдвое длиннее нормы
  const baselineRoom = Math.min(
    band === '5-6' ? (mixed ? 0 : maxTeaching - teaching.length) : MAX_BASELINE_TARGETS,
    // на ступенях 1–2 обучения доске — не больше одной новой цели
    input.tokenTraining.stage <= 2 ? 1 : MAX_BASELINE_TARGETS,
  );
  const setBaselineLimit = input.tokenTraining.stage <= 2 ? 1 : MAX_BASELINE_TARGETS;
  // проверка сверху вниз — только цели из `placementCandidates`: цель специалиста поверх
  // неосвоенных предпосылок идёт обычной базовой линией (А21)
  const placement =
    set || !(input.autoPlacement && config === 'with_adult') ? [] : placementCandidates(single, states).filter((t) => counts(t, config));
  const baseline = set
    ? baselineMembers(set, states, setBaselineLimit).map((id) => setMembers.find((t) => t.id === id)!)
    : baselineChoice(
        [
          // проверка сверху вниз — первой: она может снять с лестницы сразу несколько целей
          ...placement,
          ...single.filter((t) => states[t.id].phase === 'baseline' && ready(t) && teachableHere(t)),
        ],
        Math.max(0, baselineRoom),
      );
  const placementTargetIds = baseline.filter((t) => placement.some((p) => p.id === t.id)).map((t) => t.id);
  const mastered = offered.filter((t) => isMastered(t.id));

  // освоено «дома, без проверки», а сессию ведёт обученный наблюдатель — проверочная проба
  // одной такой цели (давнее встречавшейся первой): 5 проб или у цепочки один полный прогон
  const primaryTrained =
    config === 'with_adult' && (input.observers ?? []).some((o) => o.id === input.primaryObserverId && o.trained);
  const toVerify = primaryTrained
    ? mastered
        .filter((t) => states[t.id].masteredBy === 'home_unverified' && counts(t, config))
        .sort((a, b) => states[a.id].lastSessionIndex - states[b.id].lastSessionIndex)[0]
    : undefined;

  const dueByPlan = mastered
    .filter(
      (t) =>
        t.id !== toVerify?.id &&
        !mixedIds.includes(t.id) &&
        counts(t, config) &&
        isMaintenanceDue(states[t.id], sessionIndex),
    )
    .sort((a, b) => {
      const retest = Number(states[b.id].maintenanceFailsInRow > 0) - Number(states[a.id].maintenanceFailsInRow > 0);
      const late = (t: AbaTarget) => overdue(states[t.id], sessionIndex);
      return retest || late(b) - late(a);
    });
  // рабочего занятия только из разогрева не бывает (методист 2026-11-27, №212): всё освоено, а по графику поддержание не
  // нужно ни одной цели — одна проба поддержания досрочно, давнее всех проверявшейся цели. Иначе с «всё освоено» шли
  // занятия из двух проб разогрева без жетона, а перенесённая доска застревала навсегда. Цели идут по кругу — каждая не
  // чаще раза за N занятий, интервальное повторение сохраняется
  const early =
    teaching.length === 0 && baseline.length === 0 && !mixed && !set && !toVerify && dueByPlan.length === 0
      ? mastered
          .filter((t) => !t.steps?.length && !mixedIds.includes(t.id) && counts(t, config))
          .sort((a, b) => states[a.id].lastMaintenanceSessionIndex - states[b.id].lastMaintenanceSessionIndex)
          .slice(0, 1)
      : [];
  const due = dueByPlan.length ? dueByPlan : early;

  // поддержание участника набора — внутри блока набора, первой его пробой
  const setDue = set ? due.filter((t) => set.memberIds.includes(t.id)).map((t) => t.id) : [];
  const probes: PlannedTrial[][] = [];
  const genTarget = teaching
    .filter((t) => needsGeneralizationProbe(states[t.id]))
    .sort(
      (a, b) =>
        states[a.id].lastGeneralizationSessionIndex - states[b.id].lastGeneralizationSessionIndex ||
        generalizationPasses(states[a.id]) - generalizationPasses(states[b.id]),
    )[0];
  if (genTarget) probes.push(unit(genTarget, generalizationProbe(genTarget, states[genTarget.id], rng)));
  for (const t of due.filter((x) => !setDue.includes(x.id))) {
    if (probes.length >= MAX_PROBES) break;
    probes.push(unit(t, { kind: 'maintenance', targetId: t.id, exemplarId: pick(teachingExemplars(t), rng).id }));
  }

  if (toVerify) {
    const at = rotation(toVerify, rng, VERIFICATION_TRIALS);
    probes.unshift(
      toVerify.steps?.length
        ? unit(toVerify, { kind: 'verification', targetId: toVerify.id, exemplarId: at(0) })
        : Array.from({ length: VERIFICATION_TRIALS }, (_, i): PlannedTrial => ({ kind: 'verification', targetId: toVerify.id, exemplarId: at(i) })),
    );
  }

  const maintenanceIds = [
    ...setDue,
    ...probes.filter((p) => p[0].kind === 'maintenance').map((p) => p[0].targetId),
    ...(toVerify ? [toVerify.id] : []),
    // смешанный блок сам измеряет освоенное: ни разогрева, ни отвлекающих на его целях
    ...mixedIds,
  ];
  // для разогрева и отвлекающих — проверенные навыки, если они есть: непроверенный ненадёжен
  const highPAll = mastered.filter((t) => !t.steps?.length && !maintenanceIds.includes(t.id));
  // непроверенные: «дома, без проверки» и освоенные по базовой линии без пройденной последней пробы поддержания —
  // не лёгкое задание по истории ответов (методист 2026-11-27, №212); берутся, только если других нет
  const unproven = (s: AbaTargetState) => s.masteredBy === 'home_unverified' || (s.masteredBy === 'baseline' && !passedMaintenance(s));
  const highPChecked = highPAll.filter((t) => !unproven(states[t.id]));
  const highP = highPChecked.length ? highPChecked : highPAll;

  const queue: QueueItem[] = [{ kind: 'reinforcer' }];
  if (highP.length) {
    const warm = pick(highP, rng);
    for (let i = 0; i < WARMUP_TRIALS; i += 1) queue.push({ kind: 'trial', trial: highPTrial(warm, rng) });
  }
  if (mixed) {
    // сразу после разогрева: в конце сессии лимит времени обрывал бы его, и блок ничего не решал бы
    for (const trial of mixedBlockTrials(mixed, (t) => rotation(t, rng), rng)) queue.push({ kind: 'trial', trial });
    queue.push({ kind: 'block_end', targetId: mixedBlockId(mixed), participation: true, members: mixedIds });
    if (baseline.length || probes.length) queue.push({ kind: 'break' });
  }
  if (set) {
    // набор: две половины вокруг перерыва, инструкции вперемешку
    const rot = new Map(setMembers.map((t) => [t.id, rotation(t, rng)]));
    const seen = new Map<string, number>();
    const members = set.memberIds;
    const hasTeaching = teaching.length > 0;
    const halves = setHalves(set, states, rng, { baselineLimit: setBaselineLimit, maintenanceIds: setDue });
    halves.forEach((half, i) => {
      if (i > 0) queue.push({ kind: 'break' });
      let baselineRun = 0;
      for (const item of half) {
        const n = seen.get(item.targetId) ?? 0;
        seen.set(item.targetId, n + 1);
        queue.push({ kind: 'trial', trial: { kind: item.kind, targetId: item.targetId, exemplarId: rot.get(item.targetId)!(n) } });
        // между пробами базовой линии — через каждые две высоковероятная другой освоенной цели
        const others = highP.filter((t) => !set.memberIds.includes(t.id));
        if (item.kind === 'baseline' && ++baselineRun % 2 === 0 && others.length) {
          queue.push({ kind: 'trial', trial: highPTrial(pick(others, rng), rng) });
        }
      }
      queue.push({ kind: 'block_end', targetId: set.id, participation: hasTeaching, members });
    });
  } else {
    for (const t of baseline) {
      for (const trial of baselineBlock(t, highP, rng)) queue.push({ kind: 'trial', trial });
      queue.push({ kind: 'block_end', targetId: t.id, participation: true });
    }
    // первые пробы одной цели и обучение другой в одном занятии: плановый перерыв — между ними, а не перед переносом
    // (методист 2026-11-26): иначе 16–18 проб шли бы без перерыва. Он один на занятие
    const breakAfterBaseline = !mixed && baseline.length > 0 && teaching.length === 1;
    if (breakAfterBaseline) queue.push({ kind: 'break' });
    // освоенное вперемешку — условия в `INTERSPERSAL`
    const interspersed = (t: AbaTarget) =>
      !input.params?.noInterspersal &&
      input.tokenTraining.stage >= INTERSPERSAL.minBoardStage &&
      states[t.id].startPromptLevel <= INTERSPERSAL.maxStartLevel
        ? highP.filter((h) => h.id !== t.id)
        : [];
    teaching.forEach((t, i) => {
      if (i > 0) queue.push({ kind: 'break' });
      for (const trial of teachingBlock(t, rng, interspersed(t))) queue.push({ kind: 'trial', trial });
      queue.push({ kind: 'block_end', targetId: t.id, participation: true });
    });
    if (teaching.length === 1 && probes.length > 0 && !breakAfterBaseline) queue.push({ kind: 'break' });
  }
  for (const trial of probes.flat()) queue.push({ kind: 'trial', trial });
  // шаг «коснись картинки» — сразу после выбора подкрепителя, до первой пробы `match`
  const hasMatch = queue.some((q) => q.kind === 'trial' && input.targets.find((t) => t.id === q.trial.targetId)?.format === 'match');
  if (sampleTouchDue(input.sampleTouch, config) && hasMatch) queue.splice(1, 0, { kind: 'sample_touch' });

  const reinforcerOptions = reinforcerChoices(input.reinforcerPool, input.reinforcerHistory, rng, input.reinforcerApart);
  // прерывистая схема освоенных идёт по ответам, а не по занятиям: остаток переходит в следующее занятие (методист
  // 2026-11-27, №212). `newSchedule` зовётся всегда — потребление генератора не меняется
  const fresh = newSchedule(rng);
  const stored = input.tokenTraining.vr;
  const schedule =
    stored &&
    Number.isInteger(stored.nextAt) &&
    Number.isInteger(stored.sinceLast) &&
    stored.nextAt >= VARIABLE_RATIO.min &&
    stored.nextAt <= VARIABLE_RATIO.max &&
    stored.sinceLast >= 0 &&
    stored.sinceLast < stored.nextAt
      ? { sinceLast: stored.sinceLast, nextAt: stored.nextAt }
      : fresh;

  return {
    sessionId: input.sessionId,
    sessionIndex,
    day: input.day,
    config,
    physicalPromptAllowed: input.physicalPromptAllowed === true,
    observers: input.observers ?? [],
    primaryObserverId: config === 'alone' ? null : (input.primaryObserverId ?? null),
    l4Stopped: false,
    childBreaks: 0,
    refusals: 0,
    aloneSilentRun: 0,
    unreliableRun: {},
    unreliableTargetIds: [],
    band,
    ...(input.params?.responseWindowMs ? { windowOverrideMs: input.params.responseWindowMs } : {}),
    ...(input.params?.longInterTrial ? { longInterTrial: true as const } : {}),
    startedAt: input.startedAt,
    workStartedAt: null,
    timeLimitMs: Math.min(input.timeLimitMs ?? Infinity, input.params?.timeLimitMs ?? SESSION_TIME_LIMIT_MS[band]),
    pausedMs: 0,
    breakStartedAt: null,
    accessStartedAt: null,
    pendingPauseMs: 0,
    targets: Object.fromEntries(input.targets.map((t) => [t.id, t])),
    states,
    baselineTargetIds: baseline.map((t) => t.id),
    placementTargetIds,
    teachingTargetIds: teaching.map((t) => t.id),
    maintenanceTargetIds: maintenanceIds,
    ...(mixed ? { mixedTargetIds: mixedIds } : {}),
    highPTargetIds: highP.map((t) => t.id),
    identifySets,
    set,
    reinforcerOptions,
    reinforcerId: null,
    reinforcerChosenBy: null,
    reinforcerChosenAt: null,
    queue,
    trials: [],
    board: {
      size: workingBoardSize(input.tokenTraining, band),
      earned: input.board?.earned ?? 0,
      nonContingent: input.board?.nonContingent ?? 0,
      ...(input.board?.returned ? { returned: input.board.returned } : {}),
    },
    boardRev: input.boardRev ?? 0,
    tokenTraining: input.tokenTraining,
    immediateExchange: immediateExchange(input.tokenTraining, band),
    tokensEarned: 0,
    exchangesMade: 0,
    schedule,
    highPTokenPaid: false,
    openBlockTargetId: null,
    participationOwed: null,
    placementStopped: [],
    endReason: null,
    brokenTargetId: null,
    closingAttempts: 0,
    events: [],
    seed: r.seed(),
    ...(input.sampleTouch ? { sampleTouch: input.sampleTouch } : {}),
  };
}

// ---------------------------------------------------------------------------
// Ход
// ---------------------------------------------------------------------------

const iso = (ms: number) => new Date(ms).toISOString();

/** Можно ли сейчас просить взрослого о физической подсказке. */
function l4Available(state: AbaSessionState): boolean {
  return state.config === 'with_adult' && state.physicalPromptAllowed && !state.l4Stopped;
}

function trialStep(state: AbaSessionState, p: PlannedTrial): TrialStep {
  const target = state.targets[p.targetId];
  return buildTrialStep(target, state.states[p.targetId], p, {
    withAdult: state.config === 'with_adult',
    l4Available: l4Available(state),
    scoredBy: sessionScoring(target, state.config),
    windowOverrideMs: state.windowOverrideMs,
    pendingPauseMs: state.pendingPauseMs,
  });
}

/**
 * Поле `identify` для текущей пробы: верная карточка и карточки других целей набора в
 * случайном порядке, но верная — не больше двух раз подряд на одном месте по всем пробам
 * сессии: иначе ребёнок учит место, а не стимул.
 */
function withField(state: AbaSessionState): AbaSessionState {
  const head = state.queue[0];
  if (head?.kind !== 'trial' || head.trial.field) return state;
  const target = state.targets[head.trial.targetId];
  if (target.format === 'match') return withMatchField(state, head.trial, target);
  if (target.format !== 'identify') return state;

  const r = seeded(state.seed);
  // карточки поля — учебные экземпляры других целей набора; вне набора (перенос и
  // поддержание распавшегося набора) — других целей пула
  const inSet = state.set?.memberIds.includes(target.id) ?? false;
  const size = state.states[target.id].lastFieldSize ?? 3;
  const others = inSet
    ? state.set!.memberIds.filter((id) => id !== target.id)
    : shuffle(
        Object.values(state.targets)
          .filter((t) => t.format === 'identify' && t.identifyPoolKey === target.identifyPoolKey && t.id !== target.id)
          .map((t) => t.id),
        r.rng,
      ).slice(0, size - 1);
  const cards = others.map((id) => pick(teachingExemplars(state.targets[id]), r.rng).id);
  const field = shuffle([head.trial.exemplarId, ...cards], r.rng);

  // позиция верной — по всему блоку, а не по цели: иначе ребёнок учит место
  const recent = state.trials
    .filter((t) => t.field && state.targets[t.targetId]?.format === 'identify')
    .slice(-MAX_SAME_POSITION)
    .map((t) => t.field!.indexOf(t.exemplarId));
  const at = field.indexOf(head.trial.exemplarId);
  if (recent.length === MAX_SAME_POSITION && recent.every((p) => p === at)) {
    const others = field.map((_, i) => i).filter((i) => i !== at);
    const to = pick(others, r.rng);
    [field[at], field[to]] = [field[to], field[at]];
  }
  const trial = { ...head.trial, field };
  return { ...state, queue: [{ kind: 'trial', trial }, ...state.queue.slice(1)], seed: r.seed() };
}

/** Устойчивый хеш строки (djb2): одинаковый на всех устройствах. */
function stableHash(s: string): number {
  let h = 5381;
  for (let i = 0; i < s.length; i += 1) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0;
  return h;
}

/** Наименее использованное из `options`, кроме `avoid` (если есть другие); равные — случайно. */
function leastUsed<T>(options: readonly T[], used: readonly T[], rng: Rng, avoid: readonly T[] = []): T {
  const allowed = options.filter((o) => !avoid.includes(o));
  const pool = allowed.length ? allowed : options;
  const count = (o: T) => used.filter((u) => u === o).length;
  const min = Math.min(...pool.map(count));
  return pick(pool.filter((o) => count(o) === min), rng);
}

/**
 * Соседи образца `match` (решение методиста 41, 2026-11-18). У обучающего экземпляра — новые на каждой пробе: любые
 * обучающие карточки цели (не переноса), без пар `notTogether` и не тем же набором поля, что в прошлой пробе цели;
 * иначе при постоянных соседях ребёнок учит «эта пара — ответ вот этот», а не правило «такой же». У переноса поле
 * написано целиком — новый набор показывается как есть; исключение — цель с `samplePairs` (методист 2026-11-26): соседи
 * переноса собираются так же, из карточек переноса, и среди них всегда вторая парная — поле одно и то же для двух
 * ответов, верный задаёт только образец. Если правила не выполнимы — снимается запрет повтора, затем
 * берутся написанные карточки экземпляра.
 */
function matchDistractors(
  target: AbaTarget,
  exemplar: AbaExemplar,
  sample: string,
  previous: readonly string[] | undefined,
  rng: Rng,
  shown?: string,
): string[] {
  const authored = exemplar.cards!.filter((c) => c !== sample);
  const pairs = target.samplePairs;
  if (exemplar.role !== 'teaching' && !pairs) return authored;
  const from = target.exemplars.filter((e) => e.role === exemplar.role);
  const repeats = (set: readonly string[]) => previous !== undefined && previous.length === set.length && set.every((c) => previous.includes(c));
  // неидентичное сопоставление (методист 2026-11-19): верными бывают только карточки с парой, и без такой карточки
  // среди соседей ребёнок, который жмёт «ту, за которую давали жетон», не глядя на образец, набирал бы около 77 % при
  // критерии 80 %. Поэтому в каждом поле — не меньше одной чужой парной карточки (тогда около 49 %)
  const withLure = matchNeighbourSets(target, from, authored.length, sample, shown);
  const allowed = withLure.length ? withLure : matchNeighbourSets(target, from, authored.length, sample, shown, false);
  const fresh = allowed.filter((d) => !repeats([sample, ...d]));
  const options = fresh.length ? fresh : allowed;
  return options.length ? pick(options, rng) : authored;
}

/**
 * Поле `match` (ABA.md, «Спецификация первой версии»). Сопоставление: образец — карточка экземпляра,
 * реже других бывшая образцом в этой сессии и не та же, что в прошлый раз (контрбалансировка: иначе
 * учится любимая карточка); его место в поле — реже других занятое верной у этой цели и не третий
 * раз подряд (из двух — ряды `twoChoicePosition`); соседи — `matchDistractors`. Сортировка: поле — две
 * карточки категорий, их порядок неизменен в сессии; верная — категория предмета.
 */
function withMatchField(state: AbaSessionState, planned: PlannedTrial, target: AbaTarget): AbaSessionState {
  const r = seeded(state.seed);
  const before = state.trials.filter((t) => t.targetId === target.id && t.field);
  const exemplar = target.exemplars.find((e) => e.id === planned.exemplarId)!;
  let field: string[];
  let sample: string;
  let shown: string | undefined;
  if (target.matchMode === 'sort') {
    // порядок неизменен в сессии и меняется местами между сессиями **этой цели**: иначе позиция
    // совпадала бы с категорией, и смещение по позиции не отличить от предпочтения карточки.
    // Номер сессии не годится — обычные цели и наборы чередуются, и сортировка попадала бы всегда
    // на одну чётность (проверка методиста). Стартовый порядок — от id цели.
    const [a, b] = target.sortCategories!;
    const flip = (state.states[target.id].sortFlipped ? 1 : 0) ^ (stableHash(target.id) % 2);
    field = flip ? [b, a] : [a, b];
    sample = exemplar.category!;
  } else {
    const cards = exemplar.cards!;
    const samples = before.filter((t) => t.exemplarId === exemplar.id).map((t) => t.sampleCardId!);
    // неидентичное сопоставление: верной бывает только карточка с парой — у экземпляра она одна
    const paired = target.samplePairs ? cards.filter((c) => target.samplePairs![c]) : [];
    const eligible = paired.length ? paired : cards;
    // исправление ошибки — на том же образце, на котором ошиблись (`correctionFor`; аудит 2026-11-22): образец — часть
    // SD, и «тот же SD» значит ту же карточку сверху. Соседей по-прежнему собирает `matchDistractors`
    const kept = planned.sampleCardId !== undefined && eligible.includes(planned.sampleCardId) ? planned.sampleCardId : null;
    sample = kept ?? leastUsed(eligible, samples, r.rng, samples.slice(-1));
    shown = target.samplePairs?.[sample];
    const positions = before.map((t) => t.field!.indexOf(t.sampleCardId!));
    let at: number;
    if (cards.length === 2) {
      at = twoChoicePosition(positions, r.rng);
    } else {
      const last2 = positions.slice(-MAX_SAME_POSITION);
      const ban = last2.length === MAX_SAME_POSITION && last2.every((p) => p === last2[0]) ? [last2[0]] : [];
      at = leastUsed(cards.map((_, i) => i), positions, r.rng, ban);
    }
    const rest = shuffle(matchDistractors(target, exemplar, sample, before[before.length - 1]?.field, r.rng, shown), r.rng);
    field = [...rest.slice(0, at), sample, ...rest.slice(at)];
  }
  const trial = { ...planned, field, sampleCardId: sample, ...(shown ? { sampleShownId: shown } : {}) };
  return { ...state, queue: [{ kind: 'trial', trial }, ...state.queue.slice(1)], seed: r.seed() };
}

/**
 * Проверка сверху вниз требует 100%: после первой ошибки остаток её проб — провалы без пользы для
 * измерения и риск избегания. Остаток снимается; вместо него — высоковероятные пробы освоенных
 * целей, если они есть (методист, 2026-10-02).
 */
function stopPlacementOnFailure(state: AbaSessionState, trial: AbaTrial, r: { rng: Rng }): AbaSessionState {
  if (trial.kind !== 'baseline' || trial.response === 'independent' || trial.response === 'interrupted') return state;
  const target = state.targets[trial.targetId];
  // промах наблюдения — не провал (решение методиста 1, 2026-11-18): первый заменяется новой пробой, второй
  // закрывает измерение цели без итога — и проверку сверху вниз, и обычную базовую линию
  let observingClose = false;
  if (isObservingMiss(trial)) {
    // сессия уже кончается или цель снята как ненадёжная — заменять нечего и некому
    if (state.endReason !== null || state.unreliableTargetIds.includes(trial.targetId)) return state;
    if (observingMisses(state.trials, trial.targetId) <= OBSERVING_MISS_REPLACED) {
      return { ...state, queue: withObservingReplacement(state, trial, r) };
    }
    observingClose = true;
  }
  if (!observingClose && !state.placementTargetIds.includes(target.id)) return state;
  // настоящая ошибка на проверке: жетон за участие её блока — в долг (решение методиста 2)
  if (!observingClose) state = { ...state, placementStopped: [...(state.placementStopped ?? []), target.id] };
  // снимается весь остаток, у цепочки — и остаток прогона: его доводит взрослый, без записи
  const isRest = (q: QueueItem) => q.kind === 'trial' && q.trial.targetId === trial.targetId && q.trial.kind === 'baseline';
  const removedAt = state.queue.findIndex(isRest);
  if (removedAt < 0) return state;
  // вместе с остатком — высоковероятные, вставленные между его пробами (`baselineBlock`), и та, что
  // стоит сразу после проваленной: всё это один блок
  let lastRest = removedAt;
  state.queue.forEach((q, i) => {
    if (isRest(q)) lastRest = i;
  });
  const inBlock = (q: QueueItem, i: number) => i < lastRest && q.kind === 'trial' && q.trial.kind === 'high_p';
  const before = state.queue.slice(0, removedAt).filter((q, i) => !inBlock(q, i)).length;
  // у цепочки оставшиеся звенья текущего прогона доводит взрослый — без записи проб
  const runRest = trial.stepId
    ? state.queue.flatMap((q) => (isRest(q) && q.kind === 'trial' && q.trial.runIndex === trial.runIndex && q.trial.stepId ? [q.trial.stepId] : []))
    : [];
  let queue: QueueItem[] = state.queue.filter((q, i) => !(isRest(q) || inBlock(q, i)));
  if (runRest.length) queue = [...queue.slice(0, before), { kind: 'adult_finish_chain', targetId: trial.targetId, stepIds: runRest }, ...queue.slice(before)];
  const at = before + (runRest.length ? 1 : 0);
  // взамен — не больше двух высоковероятных проб освоенных целей
  const highP = state.highPTargetIds.map((id) => state.targets[id]);
  const fill: QueueItem[] = highP.length
    ? Array.from({ length: PLACEMENT_FILL_MAX }, () => ({ kind: 'trial' as const, trial: highPTrial(pick(highP, r.rng), r.rng) }))
    : [];
  // освоенных нет, а дальше снова измерение — сначала обучающая проба на её стартовом уровне
  const next = queue.slice(at).find((q) => q.kind === 'trial');
  const teach = state.teachingTargetIds.map((id) => state.targets[id]).find((t) => !t.steps?.length);
  if (!fill.length && next?.kind === 'trial' && MEASURING_KINDS.has(next.trial.kind) && teach) {
    fill.push({ kind: 'trial', trial: { kind: 'teaching', targetId: teach.id, exemplarId: pick(teachingExemplars(teach), r.rng).id } });
  }
  queue = [...queue.slice(0, at), ...fill, ...queue.slice(at)];
  return { ...state, queue };
}

/** Высоковероятных проб взамен снятой проверки сверху вниз — не больше. */
export const PLACEMENT_FILL_MAX = 2;

/** Сколько промахов наблюдения на цель за сессию заменяются новой пробой базовой линии. */
export const OBSERVING_MISS_REPLACED = 1;

/**
 * Сессий подряд, где измерение цели закрыл второй промах наблюдения: проверка сверху вниз снимается с лестницы,
 * обычная базовая линия переходит в обучение со старта L1.
 */
export const OBSERVING_MISS_SESSIONS = 2;

function withoutObservingMissSessions(s: AbaTargetState): AbaTargetState {
  if (s.observingMissSessions === undefined) return s;
  const { observingMissSessions: _, ...rest } = s;
  return rest;
}

/**
 * Замена пробы базовой линии с промахом наблюдения: та же цель, по возможности другой экземпляр, — место
 * перед остатком её проб (или в начале очереди, если остатка нет). Позицию верной карточки выбирает поле.
 */
function withObservingReplacement(state: AbaSessionState, trial: AbaTrial, r: { rng: Rng }): QueueItem[] {
  const target = state.targets[trial.targetId];
  const pool = teachingExemplars(target);
  const others = pool.filter((e) => e.id !== trial.exemplarId);
  const exemplarId = pick(others.length ? others : pool, r.rng).id;
  const isRest = (q: QueueItem) => q.kind === 'trial' && q.trial.targetId === target.id && q.trial.kind === 'baseline';
  let last = -1;
  state.queue.forEach((q, i) => {
    if (isRest(q)) last = i;
  });
  if (last >= 0) {
    // в конец блока цели, через высоковероятную — как чередует `baselineBlock`
    const highP = state.highPTargetIds.map((id) => state.targets[id]);
    const replacement: QueueItem = { kind: 'trial', trial: { kind: 'baseline', targetId: target.id, exemplarId, replacesTrialId: trial.id } };
    const items: QueueItem[] = highP.length ? [{ kind: 'trial', trial: highPTrial(pick(highP, r.rng), r.rng) }, replacement] : [replacement];
    return [...state.queue.slice(0, last + 1), ...items, ...state.queue.slice(last + 1)];
  }
  // остатка нет — перед следующей пробой, не обгоняя перерыв и доступ, с нейтральной паузой
  const replacement: QueueItem = {
    kind: 'trial',
    trial: { kind: 'baseline', targetId: target.id, exemplarId, replacesTrialId: trial.id, pauseBeforeMs: NEUTRAL_PAUSE_MS },
  };
  // и перед концом блока цели: иначе жетон за участие и обмен пришли бы до замены
  const blockEnd = state.queue.findIndex((q) => q.kind === 'block_end' && q.targetId === target.id);
  const next = state.queue.findIndex((q) => q.kind === 'trial');
  const at = blockEnd >= 0 ? blockEnd : next < 0 ? state.queue.length : next;
  return [...state.queue.slice(0, at), replacement, ...state.queue.slice(at)];
}

/**
 * Промах наблюдения в смешанном блоке (ревью решения 43, 2026-11-18): первый по цели за сессию заменяется пробой той же
 * цели с другим экземпляром — как можно ближе к концу блока, но так, чтобы цель не шла больше двух раз подряд
 * (`replacementSlot`, финальная рецензия): перед последними пробами или после пробы другой цели. Места нет — замены
 * нет. Второй промах не заменяется; у цели меньше 5 проб — блок без итога (`finishAbaSession` считает такие сессии).
 */
function replaceMixedObservingMiss(state: AbaSessionState, trial: AbaTrial, r: { rng: Rng }): AbaSessionState {
  const ids = state.mixedTargetIds;
  if (trial.kind !== 'verification' || !ids?.includes(trial.targetId) || !isObservingMiss(trial)) return state;
  if (state.endReason !== null || state.unreliableTargetIds.includes(trial.targetId)) return state;
  const misses = state.trials.filter((t) => t.targetId === trial.targetId && t.kind === 'verification' && isObservingMiss(t)).length;
  if (misses > OBSERVING_MISS_REPLACED) return state;
  const blockId = mixedBlockId(ids.map((id) => ({ id })));
  const end = state.queue.findIndex((q) => q.kind === 'block_end' && q.targetId === blockId);
  if (end < 0) return state;
  // показанное с начала блока (промах — последним) и оставшееся до его конца: все пробы, и чужие тоже рвут серию
  const first = state.trials.findIndex((t) => t.kind === 'verification' && ids.includes(t.targetId));
  const shown = state.trials.slice(first).map((t) => t.targetId);
  const aheadAt = state.queue.slice(0, end).flatMap((q, i) => (q.kind === 'trial' ? [i] : []));
  const slot = replacementSlot(
    shown,
    aheadAt.map((i) => (state.queue[i] as Extract<QueueItem, { kind: 'trial' }>).trial.targetId),
    trial.targetId,
  );
  if (slot === null) return state;
  const at = slot < aheadAt.length ? aheadAt[slot] : end;
  const pool = teachingExemplars(state.targets[trial.targetId]);
  const others = pool.filter((e) => e.id !== trial.exemplarId);
  const exemplarId = pick(others.length ? others : pool, r.rng).id;
  const replacement: QueueItem = {
    kind: 'trial',
    trial: {
      kind: 'verification',
      targetId: trial.targetId,
      exemplarId,
      replacesTrialId: trial.id,
      // замена идёт сразу за промахом — после нейтральной паузы
      ...(at === 0 ? { pauseBeforeMs: NEUTRAL_PAUSE_MS } : {}),
    },
  };
  return { ...state, queue: [...state.queue.slice(0, at), replacement, ...state.queue.slice(at)] };
}

/** Промахи наблюдения в базовой линии цели за сессию. */
function observingMisses(trials: readonly AbaTrial[], targetId: string): number {
  return trials.filter((t) => t.targetId === targetId && t.kind === 'baseline' && isObservingMiss(t)).length;
}

function workedMs(state: AbaSessionState, now: number): number {
  if (state.workStartedAt === null) return 0;
  const inBreak = state.breakStartedAt === null ? 0 : now - state.breakStartedAt;
  const inAccess = state.accessStartedAt === null ? 0 : now - state.accessStartedAt;
  return now - state.workStartedAt - state.pausedMs - inBreak - inAccess;
}

/**
 * Что показать сейчас. Проверяет лимит рабочего времени: исчерпан — сессия переходит к
 * закрытию. Пока подкрепитель не выбран, лимит не идёт; через
 * `REINFORCER_CHOICE_TIMEOUT_MS` экран предлагает выбрать взрослому.
 */
export function nextStep(
  state: AbaSessionState,
  now: number,
): { state: AbaSessionState; step: AbaStep; participation: boolean; exchanged: number } {
  const before = state.tokensEarned;
  const done = (st: AbaSessionState, step: AbaStep) => ({
    state: st,
    step,
    participation: st.tokensEarned > before,
    exchanged: exchangedSince(st, state),
  });
  let st = state;
  const paused = st.breakStartedAt !== null || st.accessStartedAt !== null;
  if (st.endReason === null && !paused && workedMs(st, now) >= st.timeLimitMs) {
    st = closeOut(st, 'time_limit', now);
  }
  while (st.queue[0]?.kind === 'block_end') st = endBlock(st, now).state;
  if (st.queue.length === 0 && st.endReason === null) st = closeOut(st, 'completed', now);
  // доступ к подкрепителю отложил закрытие — сессия всё равно кончается успехом
  // ребёнка нет (остановка после конца, бездействие): требования ему не предъявляются
  if (st.queue.length === 0 && st.endReason !== null && CLOSABLE.has(st.endReason) && !st.stoppedAfterEnd && !endedByInactivity(st)) st = ensureSuccessfulEnd(st, now);
  // полная доска перед перерывом по расписанию — обмен и доступ до него (методист, решение 16); после концов блоков:
  // доску мог заполнить жетон за участие
  st = exchangeBeforeBreak(st, now);

  const pause = st.pendingPauseMs;
  const head = st.queue[0];
  // подкрепитель устарел после обмена рутины, а доска полна: выбор из трёх — в ближайшей точке,
  // где обмен возможен (сразу при обучении доске, перед перерывом, перед концом); иначе токен
  // остался бы без обмена (методист, 2026-10-12)
  if (st.rechooseNow && st.reinforcerStale && head?.kind !== 'access' && head?.kind !== 'reinforcer' && st.endReason === null) {
    return done(st, { kind: 'choose_reinforcer', options: st.reinforcerOptions, adultChoosesAfterMs: REINFORCER_CHOICE_TIMEOUT_MS });
  }
  // конец решён так, что обмена в нём не будет (бездействие, остановка, причина вне `EXCHANGE_AT_END`): выбор остался бы без последствия
  const exchangeImpossible = st.endReason !== null && (!EXCHANGE_AT_END.has(st.endReason) || st.stoppedAfterEnd === true || endedByInactivity(st));
  if (
    st.reinforcerStale &&
    isBoardFull(st.board) &&
    !exchangeImpossible &&
    head?.kind !== 'access' &&
    head?.kind !== 'reinforcer' &&
    (st.immediateExchange || !head || head.kind === 'break')
  ) {
    return done(st, { kind: 'choose_reinforcer', options: st.reinforcerOptions, adultChoosesAfterMs: REINFORCER_CHOICE_TIMEOUT_MS });
  }
  if (!head) {
    const pairingCycle = needsPairingCycle(st);
    return done(
      { ...st, pendingPauseMs: 0 },
      {
        kind: 'end',
        byInactivity: endedByInactivity(st),
        reason: st.endReason ?? 'completed',
        endedOnSuccess: endsOnSuccess(st),
        pairingCycle,
        pairingCycleAfterMs: pairingCycle ? PAIRING.tokenAfterMs : 0,
        pauseBeforeMs: pause,
      },
    );
  }
  switch (head.kind) {
    case 'reinforcer':
      return done(st, {
        kind: 'choose_reinforcer',
        options: st.reinforcerOptions,
        adultChoosesAfterMs: REINFORCER_CHOICE_TIMEOUT_MS,
      });
    case 'break':
      if (st.breakStartedAt === null) st = { ...st, breakStartedAt: now };
      return done(
        { ...st, pendingPauseMs: 0 },
        {
          kind: 'break',
          canExchange: isBoardFull(st.board) && breakExchanges(st, head),
          pauseBeforeMs: pause,
          ...(head.initiatedBy ? { initiatedBy: head.initiatedBy } : {}),
          ...(head.maxMs ? { maxMs: head.maxMs } : {}),
          ...(head.offerCardMs && !head.cardTaken ? { offerCardMs: head.offerCardMs } : {}),
        },
      );
    case 'access':
      if (st.accessStartedAt === null) st = { ...st, accessStartedAt: now };
      return done(st, { kind: 'access', durationMs: head.durationMs });
    case 'adult_finish_chain':
      return done({ ...st, pendingPauseMs: 0 }, { kind: 'adult_finish_chain', targetId: head.targetId, stepIds: head.stepIds });
    case 'trial': {
      st = withField(st);
      const step = trialStep(st, (st.queue[0] as { trial: PlannedTrial }).trial);
      return done({ ...st, pendingPauseMs: 0 }, step);
    }
    case 'sample_touch': {
      st = withTouchSample(st);
      const item = st.queue[0] as Extract<QueueItem, { kind: 'sample_touch' }>;
      return done({ ...st, pendingPauseMs: 0 }, {
        kind: 'sample_touch',
        sampleId: item.sampleId!,
        // закрывающая — на модели: конец сессии на успешной пробе
        startLevel: item.closes ? 3 : (st.sampleTouch?.startLevel ?? 0),
        delayMs: SAMPLE_TOUCH_DELAY_MS[st.band],
        windowMs: SAMPLE_TOUCH_WINDOW_MS,
        l4Available: l4Available(st),
        index: touchEventsOf(st.events).length,
        closes: item.closes === true,
        pauseBeforeMs: pause,
      });
    }
    case 'block_end':
      throw new Error('недостижимо: концы блоков сняты выше');
  }
}

/**
 * Ребёнок (или взрослый по таймауту) выбрал, за что работает сегодня. С этого момента
 * идёт время. Кто выбрал, пишется: выбор взрослого — не данные о предпочтениях ребёнка.
 */
export function chooseReinforcer(
  state: AbaSessionState,
  id: string,
  now: number,
  by: 'child' | 'adult' = 'child',
): AbaSessionState {
  if (state.reinforcerStale && state.reinforcerId !== null) {
    // повторный выбор после обмена рутины: время работы не сбрасывается, очередь не трогается
    if (!state.reinforcerOptions.includes(id)) throw new Error(`Подкрепитель ${id} не предлагался`);
    const chosen: AbaSessionState = { ...state, reinforcerId: id, reinforcerChosenBy: by, reinforcerChosenAt: now };
    delete chosen.reinforcerStale;
    delete chosen.rechooseNow;
    // полная доска, ждавшая выбора, обменивается сейчас (обучение доске)
    return settleBoard(chosen, now).state;
  }
  if (state.queue[0]?.kind !== 'reinforcer') throw new Error('Сейчас не выбор подкрепителя');
  if (!state.reinforcerOptions.includes(id)) throw new Error(`Подкрепитель ${id} не предлагался`);
  return { ...state, reinforcerId: id, reinforcerChosenBy: by, reinforcerChosenAt: now, workStartedAt: now, queue: state.queue.slice(1) };
}

/** Доска на устройстве, как её видит сессия при возобновлении. */
export type LiveBoard = Pick<TokenBoard, 'earned' | 'nonContingent' | 'returned'> & { rev: number };

/**
 * Возобновить свёрнутую сессию по живой доске (`abaBoard`) — единственный путь продолжить (Р3,
 * «живая доска»). Размер доски — из снимка; `earned`, `nonContingent` и версия — с устройства;
 * собственные счётчики сессии (`tokensEarned`, `exchangesMade`) не трогаются.
 *
 * Если пока сессия была свёрнута, рутина обменяла жетоны (`routineExchanged`), «работаю за X»
 * потеряло основание: у сессии, уже выбравшей подкрепитель, он помечается устаревшим (до нового
 * выбора из `options` обмена в сессии нет); у ещё не выбравшей — просто обновляются варианты.
 * `options` — три подкрепителя по живой истории; нужны, когда `routineExchanged`.
 *
 * Возврат через 2–30 мин (`rechoose`, фаза 8, методист 2026-11-06): после нового выбора — одна высоковероятная
 * проба другой освоенной цели перед первой пробой очереди, как после перерыва по карточке (`handleInterruption`):
 * поведенческий момент при возврате к требованию. Не ставится, если других освоенных нет, если первая проба
 * очереди уже высоковероятная, и при повторе после конфликта доски (`awayMs = 0`). Без `requeuedFromTrialId` —
 * защитное окно не открывается.
 */
export function resumeAbaSession(
  state: AbaSessionState,
  live: LiveBoard,
  ctx: { routineExchanged: boolean; options?: string[]; awayMs?: number },
): AbaSessionState {
  const away = Math.max(0, ctx.awayMs ?? 0);
  // свёрнутое время — не рабочее; в перерыве и доступе его и так не считают (`workedMs`)
  const pausedMs = state.breakStartedAt === null && state.accessStartedAt === null ? state.pausedMs + away : state.pausedMs;
  // возврат снимает паузу взрослого: следующее сворачивание — снова обычное, с пределом
  const { adultPause: _held, ...rest } = state;
  const next: AbaSessionState = {
    ...rest,
    board: { size: state.board.size, earned: live.earned, nonContingent: live.nonContingent, ...(live.returned ? { returned: live.returned } : {}) },
    boardRev: live.rev,
    pausedMs,
  };
  const rechoose = awayOutcome(away, true, state.adultPause === true) === 'rechoose' && state.reinforcerId !== null;
  if (!ctx.routineExchanged && !rechoose) return next;
  if (!ctx.options?.length) throw new Error('Нужны варианты подкрепителя для нового выбора');
  return {
    ...next,
    queue: rechoose ? withHighPAfterAway(next) : next.queue,
    reinforcerOptions: ctx.options,
    ...(state.reinforcerId !== null ? { reinforcerStale: true } : {}),
    ...(rechoose ? { rechooseNow: true } : {}),
  };
}

/** Очередь с высоковероятной пробой другой цели перед первой пробой — после долгого сворачивания (фаза 8). */
function withHighPAfterAway(state: AbaSessionState): QueueItem[] {
  const i = state.queue.findIndex((q) => q.kind === 'trial');
  if (i < 0) return state.queue;
  const first = state.queue[i] as Extract<QueueItem, { kind: 'trial' }>;
  if (first.trial.kind === 'high_p') return state.queue;
  const others = state.highPTargetIds.filter((id) => id !== first.trial.targetId);
  if (!others.length) return state.queue;
  const r = seeded(state.seed + state.trials.length);
  const highP: QueueItem = { kind: 'trial', trial: highPTrial(state.targets[pick(others, r.rng)], r.rng) };
  return [...state.queue.slice(0, i), highP, ...state.queue.slice(i)];
}

/** Свёрнуто дольше — новый выбор подкрепителя при возврате; ещё дольше — сессия брошена. */
export const AWAY_RECHOOSE_MS = 2 * 60_000;
export const AWAY_ABANDON_MS = 30 * 60_000;

/**
 * Что делать при возврате после сворачивания (`aba-pedagogy-specialist` 2026-10-25, п. 6): до 2 мин — та же
 * проба с SD (№155); 2–30 мин — новый выбор из трёх (и одна высоковероятная проба другой цели, `resumeAbaSession`),
 * затем та же проба; дольше или другой локальный день — экран зовёт `stopSession(…, 'app_backgrounded', момент ухода)`
 * без экрана конца (фаза 8; до неё — `'abandoned'`). `sameDay` считает вызывающий: `state.day === abaLocalDay(now)`.
 */
export function awayOutcome(awayMs: number, sameDay = true, held = false): 'same_trial' | 'rechoose' | 'abandon' {
  // пауза взрослого (2026-12-08): без предела внутри дня — обратного отсчёта у неё нет; другой день закрывает и её
  if (!sameDay || (!held && awayMs > AWAY_ABANDON_MS)) return 'abandon';
  return awayMs >= AWAY_RECHOOSE_MS ? 'rechoose' : 'same_trial';
}

/**
 * Обмен у перерыва (№161, №169, №170): только по расписанию — и до него (методист, решение 16: `exchangeBeforeBreak`),
 * а не после. По просьбе ребёнка (карточка — в пробе, между
 * пробами, после отказа), в тихой паузе после «Отказ» (`adult`: «без жетонов, подкрепителей и внимания») и на
 * перерыве, предложенном приложением после тихих проб (`device_offer`: иначе «молчание → перерыв → подкрепитель»),
 * обмена нет — полная доска ждёт перерыва по расписанию или конца. Пока подкрепитель устарел (обмен рутины) — тоже.
 */
function breakExchanges(state: Pick<AbaSessionState, 'reinforcerStale'>, head: Extract<QueueItem, { kind: 'break' }>): boolean {
  if (state.reinforcerStale || head.cardTaken === true) return false;
  return head.initiatedBy === undefined;
}

/**
 * Перерыв в голове очереди кончится обменом (запасной обмен `finishBreak`): доска уже полна, перерыв по расписанию,
 * подкрепитель не устарел. Порядок здесь «перерыв → награда → задание» — расписание ребёнку на таком перерыве не
 * показывается (`childSchedule`, финальная рецензия решения 34).
 */
export function breakEndsWithExchange(state: Pick<AbaSessionState, 'queue' | 'board' | 'reinforcerStale'>): boolean {
  const head = state.queue[0];
  return head?.kind === 'break' && isBoardFull(state.board) && breakExchanges(state, head);
}

/**
 * Перерыв, оборванный концом сессии (`withdrawAssent`, `stopSession`), тоже пишется (№169): без него в журнале
 * пропадали `initiatedBy`, `between`, `cardTaken`, `training` и длительность. Обмена нет — он уходит в конец.
 */
function interruptedBreak(state: AbaSessionState, now: number): AbaSessionEvent[] {
  const head = state.queue[0];
  if (state.breakStartedAt === null || head?.kind !== 'break') return [];
  return [
    {
      kind: 'break',
      startedAt: iso(state.breakStartedAt),
      endedAt: iso(now),
      initiatedBy: head.initiatedBy ?? 'schedule',
      ...(head.between ? { between: true as const } : {}),
      ...(head.cardTaken ? { cardTaken: true as const } : {}),
      ...(head.training ? { training: true as const } : {}),
    },
  ];
}

/**
 * Перерыв кончился. Полная доска перед перерывом по расписанию уже обменяна до него (`nextStep`, методист,
 * решение 16), так что обычно обмена здесь нет; неполная доска переходит на следующий блок как есть, жетоны не
 * сгорают. Обмен здесь — только запасной путь: доска полна в конце перерыва по расписанию, начатого до обмена
 * (снимок прежней версии, живая доска при возврате). Перерыв в рабочее время не идёт.
 *
 * `endedAt` — когда перерыв кончился для процедуры, если это раньше `now` (фаза 8: срок истёк, пока приложение было
 * свёрнуто). Событие пишется до `endedAt`, а из рабочего времени уходит всё до `now`: фон — не перерыв и не работа.
 */
export function finishBreak(state: AbaSessionState, now: number, endedAt: number = now): { state: AbaSessionState; exchanged: number } {
  if (state.queue[0]?.kind !== 'break') throw new Error('Сейчас не перерыв');
  const startedAt = state.breakStartedAt ?? now;
  const head = state.queue[0];
  // запасной обмен — только на перерыве по расписанию (`breakExchanges`, одно правило с `canExchange` шага); жетоны не сгорают
  const { board, exchanged } = breakExchanges(state, head) ? tryExchange(state.board) : { board: state.board, exchanged: 0 };
  const events: AbaSessionEvent[] = [
    ...state.events,
    {
      kind: 'break',
      startedAt: iso(startedAt),
      endedAt: iso(Math.min(endedAt, now)),
      initiatedBy: head.initiatedBy ?? 'schedule',
      ...(head.between ? { between: true as const } : {}),
      ...(head.cardTaken ? { cardTaken: true as const } : {}),
      ...(head.training ? { training: true as const } : {}),
    },
  ];
  if (exchanged > 0) events.push(exchangeEvent(state.board, now, exchanged));
  // обмен без доступа — жетон, который ничего не покупает (№169): доступ по ступени, как при обмене сразу
  const access: QueueItem[] = exchanged > 0 ? [{ kind: 'access', durationMs: EXCHANGE_ACCESS_MS[state.board.size] }] : [];
  return {
    state: {
      ...state,
      board,
      exchangesMade: state.exchangesMade + (exchanged > 0 ? 1 : 0),
      ...(exchanged > 0 ? { pendingExchange: { at: now, tokens: exchanged, nonContingent: state.board.nonContingent } } : {}),
      pausedMs: state.pausedMs + (now - startedAt),
      breakStartedAt: null,
      events,
      queue: [...access, ...state.queue.slice(1)],
    },
    exchanged,
  };
}

/** Взрослый довёл прогон цепочки до конца — данных нет, сессия идёт дальше. */
export function finishChainByAdult(state: AbaSessionState): AbaSessionState {
  if (state.queue[0]?.kind !== 'adult_finish_chain') throw new Error('Сейчас не доведение прогона взрослым');
  return { ...state, queue: state.queue.slice(1) };
}

/**
 * Доступ кончился. `scene` — время самой сцены (№171): от кадра, когда она отвечает, до T — без экрана обмена,
 * доигрывания и сворачивания; без него событие пишет весь шаг доступа. Рабочее время (`pausedMs`) теряет весь шаг:
 * обмен и кадр конца — тоже не работа.
 *
 * Массив отрезков (фаза 8): доступ, разрезанный сворачиванием, — по событию `access` на каждый реально выданный
 * отрезок (вернулись до T — два: до ухода и от возврата до T; после T — один, до ухода); пустой массив — сцена
 * не выдавалась, события нет. «Сделано, а не назначено» (№171 п. 3, №172 п. 2).
 */
type AccessScenePart = { startedAt: number; endedAt: number; endUnknown?: true };

const accessEvent = (startedAt: number, endedAt: number, endUnknown?: true): AbaSessionEvent => ({
  kind: 'access',
  startedAt: iso(startedAt),
  endedAt: iso(endedAt),
  ...(endUnknown ? { endUnknown: true as const } : {}),
});

/** Событие обмена: сколько жетонов и сколько из них не за результат; вернувшиеся с прошлого раза помечены — в ступень не идут. */
function exchangeEvent(board: TokenBoard, at: number, tokens: number): AbaSessionEvent {
  return {
    kind: 'exchange',
    at: iso(at),
    tokens,
    nonContingent: board.nonContingent,
    ...(board.returned ? { includesReturned: true as const, returnedTokens: board.returned.tokens, fromSessionId: board.returned.fromSessionId } : {}),
  };
}

/** Сцена доступа началась (первый кадр, на который она отвечает, №171): обмен выдан, возвращать нечего (№181). */
export function accessShown(state: AbaSessionState): AbaSessionState {
  return state.pendingExchange ? { ...state, pendingExchange: null } : state;
}

/** Допуск на неточность часов экрана: игра короче назначенной на столько — всё ещё «отыграна полностью». */
const ACCESS_AS_BREAK_SLACK_MS = 1000;

export function finishAccess(
  state: AbaSessionState,
  now: number,
  scene?: AccessScenePart | AccessScenePart[],
): AbaSessionState {
  const head = state.queue[0];
  if (head?.kind !== 'access') throw new Error('Сейчас не доступ к подкрепителю');
  const startedAt = state.accessStartedAt ?? now;
  const scenes = scene === undefined ? [{ startedAt, endedAt: now }] : Array.isArray(scene) ? scene : [scene];
  // игра засчитывается плановым перерывом, если он стоит следом, а игра отыграна полностью и не оборвана (решение
  // владельца №212, методист 2026-11-27): иначе ~80 с без заданий двумя экранами подряд. Перерыв по просьбе ребёнка,
  // обучающий и после короткой игры — остаются
  const next = state.queue[1];
  const played = scenes.reduce((n, s) => n + (s.endedAt - s.startedAt), 0);
  const asBreak =
    next?.kind === 'break' &&
    next.initiatedBy === undefined &&
    !next.between &&
    !next.cardTaken &&
    !next.training &&
    scenes.length > 0 &&
    scenes.every((s) => !s.endUnknown) &&
    played >= head.durationMs - ACCESS_AS_BREAK_SLACK_MS;
  const events = scenes.map((s) => accessEvent(s.startedAt, s.endedAt, s.endUnknown));
  if (asBreak) events[events.length - 1] = { ...events[events.length - 1], asBreak: true } as AbaSessionEvent;
  return {
    ...state,
    pausedMs: state.pausedMs + (now - startedAt),
    accessStartedAt: null,
    pendingExchange: null,
    events: [...state.events, ...events],
    queue: state.queue.slice(asBreak ? 2 : 1),
  };
}

/**
 * Взрослый остановил или ребёнок ушёл. Ни закрывающей пробы, ни жетона за участие:
 * решение принял человек, и подкреплять уход нельзя. Фаза 8: `app_backgrounded` (свёрнуто дольше
 * `AWAY_ABANDON_MS` или до другого дня) и `app_error` (программная ошибка) — те же правила; `now` тогда — момент
 * ухода, а не текущее время, чтобы прерванные перерыв и доступ не растягивались в журнале до часов.
 */
type AccessStopScene = { startedAt: number; endedAt?: number; endUnknown?: true };

/** Плановый конец: пока итог не записан, остановка его перекрывает (исключение — `noChoiceAtEnd`). */
const PLANNED_ENDS: ReadonlySet<AbaSessionEndReason> = new Set(['completed', 'time_limit', 'breakdown']);
/** Остановка: первая и действует. */
const STOP_REASONS: ReadonlySet<AbaSessionEndReason> = new Set(['adult_stopped', 'abandoned', 'app_backgrounded', 'app_error']);

export function stopSession(
  state: AbaSessionState,
  reason: 'adult_stopped' | 'abandoned' | 'app_backgrounded' | 'app_error',
  now?: number,
  /**
   * Сцена доступа (№171): `null` — остановили на экране обмена, сцена не началась, доступа в журнале нет; отрезки — по
   * событию на отрезок, без конца — до остановки (фаза 8: сворачивание режет сцену); без аргумента — весь шаг доступа.
   */
  accessScene?: AccessStopScene | AccessStopScene[] | null,
): AbaSessionState {
  // обмен прошёл, а сцена доступа не началась (№181): жетоны этого обмена вернутся на доску в итоге, доступа в журнале нет
  const giveBack = state.queue[0]?.kind === 'access' && state.pendingExchange ? state.pendingExchange : null;
  // доступ и перерыв, прерванные остановкой, остаются в журнале
  const scenes = accessScene === null ? [] : accessScene === undefined ? null : Array.isArray(accessScene) ? accessScene : [accessScene];
  const access =
    now === undefined || state.accessStartedAt === null || giveBack
      ? []
      : (scenes ?? [{ startedAt: state.accessStartedAt }]).map((s) => accessEvent(s.startedAt, s.endedAt ?? now, s.endUnknown));
  const back: AbaSessionEvent[] = giveBack
    ? [{ kind: 'exchange_returned', at: iso(now ?? giveBack.at), tokens: giveBack.tokens, nonContingent: giveBack.nonContingent, exchangeAt: iso(giveBack.at), reason }]
    : [];
  // плановый конец перекрывается: ребёнка нет, обмен прошёл бы в пустоту и жетоны сгорели бы. Отказ — решение ребёнка, он
  // остаётся причиной (критерий, `endedOnSuccess`), а остановка пишется событием и снимает обмен (методист 2026-11-06)
  const kept = state.endReason !== null && (state.stoppedAfterEnd || !PLANNED_ENDS.has(state.endReason)) ? state.endReason : null;
  const afterEnd = kept !== null && !STOP_REASONS.has(kept);
  const stopped = afterEnd && !state.stoppedAfterEnd && now !== undefined ? [{ kind: 'stopped' as const, at: iso(now), reason }] : [];
  const events = now === undefined ? [...state.events, ...back] : [...state.events, ...interruptedBreak(state, now), ...access, ...back, ...stopped];
  return {
    ...state,
    events,
    endReason: kept ?? reason,
    ...(afterEnd ? { stoppedAfterEnd: true } : {}),
    ...(exchangeWasDue(state) ? { exchangeDropped: true } : {}),
    // возврат и есть снятый обмен: обмены считают выданное, ступень его не видит
    ...(giveBack ? { exchangesMade: state.exchangesMade - 1, returnedOnStop: giveBack, exchangeDropped: true } : {}),
    pendingExchange: null,
    queue: [],
    participationOwed: null,
    breakStartedAt: null,
    accessStartedAt: null,
  };
}

/**
 * «Сам», 60 с без выбора, когда конец уже наступил (фаза 8, методист 2026-11-06): план выполнен, это не уход ребёнка —
 * причина остаётся. Выбора нет, поэтому обмена и цикла сопряжения нет, жетоны остаются на доске; журнал объясняет почему.
 */
export function noChoiceAtEnd(state: AbaSessionState, now: number): AbaSessionState {
  return {
    ...state,
    events: [...state.events, ...interruptedBreak(state, now), { kind: 'stopped', at: iso(now), reason: 'no_choice' }],
    queue: [],
    participationOwed: null,
    breakStartedAt: null,
    accessStartedAt: null,
    stoppedAfterEnd: true,
    ...(exchangeWasDue(state) ? { exchangeDropped: true } : {}),
  };
}

/**
 * Сессия кончается по отказу ребёнка (блок 4, ABA.md): без закрывающей пробы-требования,
 * только сопряжение без жетона в доску; жетоны не сгорают и обмениваются в конце, как при
 * лимите. Экран зовёт её, когда после перерыва нет возврата (`RETURN_INVITE_AFTER_MS`,
 * повторное приглашение — тоже нет) или ребёнок отказывается вне пробы; внутри пробы отказ
 * приходит исходом журнала и разбирается в `recordTrial`.
 */
export function withdrawAssent(
  state: AbaSessionState,
  now: number,
  by: 'child_card' | 'adult_observed' | 'device_inactivity',
  where: { targetId?: string; trialId?: string; step?: 'sample_touch' } = {},
): AbaSessionState {
  // конец уже решён (лимит), а перерыв по просьбе не кончился: без возврата ребёнка нет, приглашения не идут по кругу
  if (state.endReason !== null && by !== 'device_inactivity') return state;
  const pausedMs = state.breakStartedAt !== null ? state.pausedMs + (now - state.breakStartedAt) : state.pausedMs;
  return {
    ...state,
    endReason: state.endReason ?? 'assent_withdrawn',
    queue: state.queue.filter((q) => q.kind === 'access'),
    participationOwed: null,
    openBlockTargetId: null,
    breakStartedAt: null,
    pausedMs,
    events: [
      ...state.events,
      ...interruptedBreak(state, now),
      { kind: 'assent', at: iso(now), by, action: state.workStartedAt === null ? 'not_started' : 'end', ...where },
    ],
  };
}

/**
 * Обучающая возможность карточки «перерыв» (`abaBreakCard.ts`, методист 2026-10-12): событие
 * `break_card_training`; если ребёнок коснулся — настоящий перерыв `BREAK_CARD_TRAINING_SECONDS`
 * (без жетона, Boto и похвалы). В `childBreaks` не идёт и сессию не кончает. Только со взрослым,
 * не больше `BREAK_CARD_MAX_OPPORTUNITIES` за сессию, до начала работы или между пробами.
 */
export function recordBreakCardTraining(
  state: AbaSessionState,
  input: { step: BreakCardStep; touched: boolean; gestureGiven: boolean; latencyMs: number | null },
  now: number,
): AbaSessionState {
  if (state.config === 'alone') throw new Error('Карточке обучают со взрослым: в «Сам» обучения нет');
  if (state.endReason !== null) throw new Error('Сессия кончилась: обучать карточке поздно');
  const done = state.events.filter((e) => e.kind === 'break_card_training').length;
  if (done >= BREAK_CARD_MAX_OPPORTUNITIES) throw new Error('Обучающих возможностей за сессию не больше трёх');
  if (input.step === 'model' && input.gestureGiven) throw new Error('На модели касается взрослый, жеста нет');
  const events: AbaSessionEvent[] = [
    ...state.events,
    {
      kind: 'break_card_training',
      at: iso(now),
      step: input.step,
      touched: input.touched,
      gestureGiven: input.gestureGiven,
      latencyMs: input.latencyMs,
    },
  ];
  if (!input.touched) return { ...state, events };
  const pause: QueueItem = {
    kind: 'break',
    initiatedBy: 'child_card',
    training: true,
    maxMs: BREAK_CARD_TRAINING_SECONDS[state.band] * 1000,
  };
  return { ...state, events, queue: [pause, ...state.queue] };
}

/**
 * Образец пробы шага «коснись картинки»: карточки образцов учебных экземпляров целей `match` по кругу, в порядке,
 * перемешанном от id сессии, — при восстановлении сессии тот же образец, соседние пробы — разные.
 */
function withTouchSample(state: AbaSessionState): AbaSessionState {
  const head = state.queue[0];
  if (head?.kind !== 'sample_touch' || head.sampleId) return state;
  const matches = Object.values(state.targets).filter((t) => t.format === 'match' && t.matchMode !== 'sort');
  // карточки, похожие на руку-модель L3, образцом шага не бывают (`AbaTarget.notForSampleTouch`)
  const excluded = new Set(matches.flatMap((t) => t.notForSampleTouch ?? []));
  const cards = [...new Set(matches.flatMap((t) => teachingExemplars(t).flatMap((e) => e.cards ?? [])))].filter((c) => !excluded.has(c));
  if (!cards.length) throw new Error('Шаг «коснись картинки» без карточек match');
  const order = shuffle(cards, seeded(stableHash(state.sessionId)).rng);
  const sampleId = order[touchEventsOf(state.events).length % order.length];
  return { ...state, queue: [{ ...head, sampleId }, ...state.queue.slice(1)] };
}

/**
 * Шаг не пройден — `match` в этой сессии не идёт (решение 1, часть В): из очереди снимаются все пробы `match` (и
 * разогрев, и поддержание, и смешанный блок с участником `match`), их концы блоков и перерывы, за которыми или перед
 * которыми проб больше нет; цели — из списков сессии, чтобы итог их не трогал. Остальное идёт.
 */
function withoutMatch(state: AbaSessionState): AbaSessionState {
  const isMatch = (id: string) => state.targets[id]?.format === 'match';
  const mixed = state.mixedTargetIds ?? [];
  const mixedDropped = mixed.some(isMatch);
  const mixedId = mixedDropped ? mixedBlockId(mixed.map((id) => ({ id }))) : null;
  // вместе с блоком `match` — и освоенные другого формата, подмешанные в него (`INTERSPERSAL`)
  const dropTrial = (p: PlannedTrial) =>
    isMatch(p.targetId) || (p.inBlockOf !== undefined && isMatch(p.inBlockOf)) || (mixedDropped && mixed.includes(p.targetId) && p.kind === 'verification');
  const kept = state.queue.filter(
    (q) => !(q.kind === 'trial' && dropTrial(q.trial)) && !(q.kind === 'block_end' && (isMatch(q.targetId) || q.targetId === mixedId)),
  );
  const done = state.trials.length > 0;
  const queue = kept.filter((q, i) => {
    if (q.kind !== 'break' || q.initiatedBy !== undefined) return true;
    const before = done || kept.slice(0, i).some((x) => x.kind === 'trial');
    const after = kept.slice(i + 1).some((x) => x.kind === 'trial');
    return before && after && kept[i - 1]?.kind !== 'break';
  });
  const keep = (ids: readonly string[]) => ids.filter((id) => !isMatch(id) && !(mixedDropped && mixed.includes(id)));
  const { mixedTargetIds: _m, ...rest } = state;
  return {
    ...(mixedDropped ? rest : state),
    queue,
    teachingTargetIds: keep(state.teachingTargetIds),
    baselineTargetIds: keep(state.baselineTargetIds),
    placementTargetIds: keep(state.placementTargetIds),
    maintenanceTargetIds: keep(state.maintenanceTargetIds),
    highPTargetIds: keep(state.highPTargetIds),
  };
}

export type SampleTouchRecord = {
  state: AbaSessionState;
  /** Последствие: L0 сам — жетон (`observing`, не за результат); L1–L3 и «Была подсказка» — «принято»; иначе ничего. */
  consequence: 'token' | 'praise' | 'none';
  /** Доска заполнилась и обменялась сразу (обучение доске): экран даёт обмен и доступ. */
  exchanged: number;
};

/**
 * Записать пробу шага «коснись картинки» (решение 1, часть В): событие `sample_touch`, жетон или «принято», затухание
 * стартового уровня шага. Шаг кончается: пять самостоятельных подряд (пройден) — дальше план как есть; десять проб,
 * «Сопротивляется» или «Отказ» — шаг на сегодня кончен, и не пройденный снимает `match` из сессии (`withoutMatch`).
 * Больше в сессии ничего — до двух закрывающих проб на модели, чтобы конец был на успешной пробе. Обмен доски от
 * жетонов шага помечается «бесплатным» (`exchange.sampleTouch`): ступень доски он не растит. На полной доске жетон
 * не начисляется — «принято».
 *
 * «Отказ» и «Сопротивляется» на шаге пишут ход согласия `assent` с отметкой `step: 'sample_touch'` (финальная рецензия
 * методиста 2026-11-18): «Отказ» идёт в счёт `refusals` — второй в сессии кончает её по отказу, иначе тихая пауза с
 * подсвеченной карточкой «перерыв», как после отказа на пробе.
 */
export function recordSampleTouch(state: AbaSessionState, input: SampleTouchInput, now: number): SampleTouchRecord {
  const head = state.queue[0];
  if (head?.kind !== 'sample_touch' || !state.sampleTouch) throw new Error('Сессия сейчас не ждёт пробу шага «коснись картинки»');
  if (state.config === 'alone') throw new Error('Шаг «коснись картинки» — только со взрослым');
  const expectedStart = head.closes ? 3 : state.sampleTouch.startLevel;
  if (input.startLevel !== expectedStart) throw new Error('Стартовый уровень пробы шага не тот, что ждала сессия');
  if ((input.levelUsed === 4) !== (input.outcome === 'l4_done')) throw new Error('L4 — только «Сделали вместе»');

  const passedNow = !head.closes && passesWith(state.events, input);
  const consequence = touchConsequence(input);
  const token = consequence === 'token' && !isBoardFull(state.board);
  const event: AbaSessionEvent = {
    kind: 'sample_touch',
    at: iso(now),
    startLevel: input.startLevel,
    levelUsed: input.levelUsed,
    outcome: input.outcome,
    adultPrompted: input.adultPrompted,
    latencyMs: input.latencyMs,
    independent: isIndependentTouch(input),
    tokens: token ? 1 : 0,
    ...(token ? { tokenReason: 'observing' as const } : {}),
    ...(head.closes ? { closes: true as const } : {}),
    ...(input.nearHand && input.levelUsed === 3 ? { nearHand: true as const } : {}),
  };
  let touch = head.closes ? state.sampleTouch : fadeSampleTouch(state.sampleTouch, input);
  if (passedNow) touch = markPassed(touch, state.day);
  let st: AbaSessionState = {
    ...state,
    sampleTouch: touch,
    events: [...state.events, event],
    board: token ? addTokens(state.board, 1, true) : state.board,
    tokensEarned: state.tokensEarned + (token ? 1 : 0),
    l4Stopped: state.l4Stopped || input.outcome === 'l4_resisted',
  };
  // «Отказ» и «Сопротивляется» на шаге — ход согласия, как у проб (`handleInterruption`), с отметкой места `step`
  const onStep = { step: 'sample_touch' as const };
  if (input.outcome === 'l4_resisted') {
    st = { ...st, events: [...st.events, { kind: 'assent', at: iso(now), by: 'adult_observed', action: 'l4_stopped', ...onStep }] };
  }
  const refused = input.outcome === 'refusal';
  const refusals = state.refusals + (refused ? 1 : 0);
  const counted = touchEventsOf(st.events).filter((e) => !e.closes).length;
  const over = passedNow || endsStepToday(input) || head.closes === true || counted >= SAMPLE_TOUCH_MAX_TRIALS;
  if (!over) {
    st = { ...st, queue: [{ kind: 'sample_touch' }, ...st.queue.slice(1)] };
  } else {
    st = { ...st, queue: st.queue.slice(1) };
    if (!touch.passed) {
      st = withoutMatch(st);
      const closings = touchEventsOf(st.events).filter((e) => e.closes).length;
      const nothingElse = !st.queue.some((q) => q.kind === 'trial');
      if (nothingElse && !endsStepToday(input) && !isTouchSuccess(input) && closings < SAMPLE_TOUCH_CLOSING_MAX) {
        st = { ...st, queue: [{ kind: 'sample_touch', closes: true }, ...st.queue] };
      }
    }
  }
  if (refused) {
    // второй «Отказ» в сессии — конец по отказу, как у проб; иначе тихая пауза с подсвеченной карточкой «перерыв»
    // (`REFUSAL_CARD_OFFER_MS`): коснулся — полный перерыв; дальше — план без шага
    if (refusals >= REFUSALS_TO_END) {
      st = withdrawAssent({ ...st, refusals }, now, 'adult_observed', onStep);
    } else {
      const pause: QueueItem = { kind: 'break', initiatedBy: 'adult', maxMs: REFUSAL_QUIET_MS, offerCardMs: REFUSAL_CARD_OFFER_MS };
      st = {
        ...st,
        refusals,
        queue: [pause, ...st.queue],
        events: [...st.events, { kind: 'assent', at: iso(now), by: 'adult_observed', action: 'break', ...onStep }],
      };
    }
  }
  const before = st.exchangesMade;
  st = settleBoard(st, now).state;
  if (st.exchangesMade > before) {
    // обмен доски на шаге — «бесплатный» (как `freeExchanges`): ступень доски он не растит
    const i = st.events.length - 1;
    const ex = st.events[i];
    if (ex.kind === 'exchange') st = { ...st, events: [...st.events.slice(0, i), { ...ex, sampleTouch: true }] };
  }
  return {
    state: st,
    consequence: consequence === 'token' && !token ? 'praise' : consequence,
    exchanged: st.exchangesMade > before ? exchangedSince(st, state) : 0,
  };
}

/** Конец на успехе: последняя проба сессии успешна; в сессии только шаг — последняя проба шага. */
function endsOnSuccess(state: AbaSessionState): boolean {
  if (state.endReason === 'assent_withdrawn') return false;
  const last = lastTrial(state);
  if (last) return SUCCESS.has(last.response);
  const touch = touchEventsOf(state.events).at(-1);
  return !touch || isTouchSuccess(touch);
}

/**
 * «Boto предлагает перерыв» (две пробы без активности в «Сам», методист 2026-10-12): «да» — перерыв
 * `device_offer`. В `childBreaks` и в просьбы карточки не идёт: это ответ «да» на вопрос, а не
 * просьба. «Нет» — идём дальше без изменений; нет касания 60 с — `withdrawAssent(…,
 * 'device_inactivity')`, нейтральный конец (автоперерыв подкрепил бы молчание).
 */
export function acceptBreakOffer(state: AbaSessionState): AbaSessionState {
  if (state.endReason !== null) throw new Error('Сессия кончилась: предлагать перерыв поздно');
  const pause: QueueItem = { kind: 'break', initiatedBy: 'device_offer', maxMs: CHILD_BREAK_MS[state.band] };
  return { ...state, queue: [pause, ...state.queue] };
}

/** Тишина на предложении перерыва (`BREAK_OFFER_IDLE_END_MS`): нейтральный конец, не автоперерыв. */
export const BREAK_OFFER_IDLE_END_MS = 60_000;

/**
 * Защитное окно после возврата с перерыва (решение методиста): открыто, пока в очереди ждёт
 * повтор снятой пробы, — в него входят и высоковероятная, и сам повтор. Карточка в окне
 * кончает сессию.
 */
function inGuardWindow(state: AbaSessionState): boolean {
  return state.queue.some((q) => q.kind === 'trial' && q.trial.requeuedFromTrialId !== undefined);
}

/**
 * Проба снята перерывом ребёнка или отказом (блок 4 и решения методиста после его проверки):
 * - карточка — полный перерыв, высоковероятная, та же проба снова; третья просьба или
 *   просьба в защитном окне — конец;
 * - отказ — требование снимается, карточка подсвечивается на `REFUSAL_CARD_OFFER_MS`:
 *   коснулся — полный перерыв (в счётчик карточек не идёт), нет — тихая пауза до
 *   `REFUSAL_QUIET_MS`; дальше тот же возврат; второй отказ — конец;
 * - сопротивление L4 — проба не возвращается, L4 выключается до конца сессии.
 */
function handleInterruption(state: AbaSessionState, trial: AbaTrial, planned: PlannedTrial, now: number): AbaSessionState {
  const where = { targetId: trial.targetId, trialId: trial.id };
  if (trial.interruptedBy === 'l4_resisted') {
    return {
      ...state,
      events: [...state.events, { kind: 'assent', at: iso(now), by: 'adult_observed', action: 'l4_stopped', ...where }],
    };
  }
  const child = trial.interruptedBy === 'child_break';
  if (!child && trial.interruptedBy !== 'assent') return state;

  const childBreaks = state.childBreaks + (child ? 1 : 0);
  const refusals = state.refusals + (child ? 0 : 1);
  const by = child ? ('child_card' as const) : ('adult_observed' as const);
  // в защитном окне любое прерывание — второй уход от того же требования (решение методиста)
  const ends = inGuardWindow(state) || (child ? childBreaks >= CHILD_BREAKS_TO_END : refusals >= REFUSALS_TO_END);
  if (ends) return withdrawAssent({ ...state, childBreaks, refusals }, now, by, where);

  const r = seeded(state.seed);
  const others = state.highPTargetIds.filter((id) => id !== trial.targetId);
  // повторяется исходная проба: повтор, снятый снова, ссылается на исходную
  const origin = planned.requeuedFromTrialId ?? trial.id;
  // высоковероятной нет — перед повтором нейтральная пауза, как в коррекции
  const again: QueueItem = {
    kind: 'trial',
    trial: { ...planned, requeuedFromTrialId: origin, ...(others.length ? {} : { pauseBeforeMs: NEUTRAL_PAUSE_MS }) },
  };
  const pause: QueueItem = child
    ? { kind: 'break', initiatedBy: 'child_card', maxMs: CHILD_BREAK_MS[state.band] }
    : { kind: 'break', initiatedBy: 'adult', maxMs: REFUSAL_QUIET_MS, offerCardMs: REFUSAL_CARD_OFFER_MS };
  const queue: QueueItem[] = [
    pause,
    ...(others.length ? [{ kind: 'trial' as const, trial: highPTrial(state.targets[pick(others, r.rng)], r.rng) }] : []),
    again,
    ...state.queue,
  ];
  return {
    ...state,
    childBreaks,
    refusals,
    queue,
    seed: r.seed(),
    events: [...state.events, { kind: 'assent', at: iso(now), by, action: 'break', ...where }],
  };
}

/**
 * После отказа ребёнок коснулся подсвеченной карточки (сам или после жеста взрослого) в
 * течение `REFUSAL_CARD_OFFER_MS`: тихая пауза становится полным перерывом. Пишется как ход
 * отказа, в счётчик карточек не идёт.
 */
export function takeBreakCard(state: AbaSessionState, now: number): AbaSessionState {
  const head = state.queue[0];
  if (head?.kind !== 'break' || !head.offerCardMs || head.cardTaken) throw new Error('Сейчас карточку не предлагали');
  // просьба карточкой принимается всю тихую паузу (`maxMs`): `offerCardMs` — только время подсветки и жеста
  // взрослого; иначе поздняя просьба — заменяющее поведение — оставалась бы без ответа (№170)
  return {
    ...state,
    queue: [{ ...head, cardTaken: true, maxMs: CHILD_BREAK_MS[state.band] }, ...state.queue.slice(1)],
  };
}

/**
 * Просьба карточкой «перерыв» во время последствия прошлой пробы (№160, пересматривает №106): не теряется
 * ни при какой голове очереди — экран условий не проверяет (`aba-pedagogy-specialist` 2026-10-25, Б1).
 * Проба уже записана и не повторяется; просьба идёт в счёт `childBreaks`, третья или в защитном окне —
 * конец по отказу. Что дальше:
 * - следом проба — перерыв ребёнка вместо её SD;
 * - следом коррекция ошибки — как перерыв внутри пробы (В2): перерыв, высоковероятная, коррекция с открытым
 *   защитным окном; иначе пара «ошибка → карточка» уводила бы от коррекции бесплатно;
 * - следом перерыв по расписанию — просьба им и удовлетворена, он помечается просьбой;
 * - следом доступ к подкрепителю — перерыв сразу после доступа; за доступом перерыв по расписанию (обмен перед ним,
 *   решение 16) — просьба им и удовлетворена;
 * - следом выбор подкрепителя — перерыв до выбора;
 * - сессия кончается (очередь пуста, `endReason` выставлен) — требований больше нет: закрывающая проба
 *   снимается, просьба записывается.
 * Перерыв после ошибки обмена не даёт (`finishBreak` — В5, вопрос владельцу) — как и перерыв внутри пробы.
 */
export function requestBreakBetweenTrials(state: AbaSessionState, now: number): AbaSessionState {
  if (state.queue.some((q) => q.kind === 'break' && q.between)) return state;
  const last = lastTrial(state);
  // посреди пробы шага «коснись картинки» — отметка места: тревожность шага считается по ней (`touchStepConcerning`)
  const onTouch = state.queue[0]?.kind === 'sample_touch' ? { step: 'sample_touch' as const } : {};
  const where = { ...(last ? { targetId: last.targetId, trialId: last.id } : {}), ...onTouch };
  const event: AbaSessionEvent = { kind: 'assent', at: iso(now), by: 'child_card', action: 'break', between: true, ...where };
  const childBreaks = state.childBreaks + 1;
  const pause: QueueItem = { kind: 'break', initiatedBy: 'child_card', maxMs: CHILD_BREAK_MS[state.band], between: true };
  const head = state.queue[0];

  if (state.endReason !== null || !head) {
    // конец: требование больше не предъявляется, доступ (если есть) остаётся
    return { ...state, childBreaks, queue: state.queue.filter((q) => q.kind === 'access'), events: [...state.events, event] };
  }
  if (inGuardWindow(state) || childBreaks >= CHILD_BREAKS_TO_END) {
    return withdrawAssent({ ...state, childBreaks }, now, 'child_card', where);
  }
  const rest = state.queue.slice(1);
  let queue: QueueItem[];
  let seed = state.seed;
  switch (head.kind) {
    case 'break':
      queue = [{ ...head, initiatedBy: 'child_card', between: true, maxMs: Math.max(head.maxMs ?? 0, CHILD_BREAK_MS[state.band]) }, ...rest];
      break;
    case 'access': {
      // доступ за обмен перед перерывом по расписанию (решение 16): просьба удовлетворяется этим перерывом, как
      // при перерыве в голове, — иначе два перерыва подряд
      const after = rest[0];
      queue =
        after?.kind === 'break' && after.initiatedBy === undefined
          ? [head, { ...after, initiatedBy: 'child_card', between: true, maxMs: Math.max(after.maxMs ?? 0, CHILD_BREAK_MS[state.band]) }, ...rest.slice(1)]
          : [head, pause, ...rest];
      break;
    }
    case 'trial':
      if (head.trial.kind === 'correction' && last) {
        const r = seeded(state.seed);
        const others = state.highPTargetIds.filter((id) => id !== last.targetId);
        const again: QueueItem = {
          kind: 'trial',
          trial: { ...head.trial, requeuedFromTrialId: last.id, ...(others.length ? {} : { pauseBeforeMs: NEUTRAL_PAUSE_MS }) },
        };
        queue = [pause, ...(others.length ? [{ kind: 'trial' as const, trial: highPTrial(state.targets[pick(others, r.rng)], r.rng) }] : []), again, ...rest];
        seed = r.seed();
      } else {
        queue = [pause, head, ...rest];
      }
      break;
    default:
      queue = [pause, head, ...rest];
  }
  return { ...state, childBreaks, queue, seed, events: [...state.events, event] };
}

/**
 * «Сам»: у цели три пробы подряд с активностью, но без засчитанной реакции — измерение
 * ненадёжно: цель снимается до конца сессии (сессия для неё нейтральна). Не осталось проб —
 * конец с технической причиной, не отказ.
 */
function trackUnreliable(state: AbaSessionState, trial: AbaTrial, now: number): AbaSessionState {
  if (state.config !== 'alone') return state;
  const active = trial.presentationLog.some((p) => p.activity === true);
  const unscored = trial.response === 'no_response' && active;
  const run = unscored ? (state.unreliableRun[trial.targetId] ?? 0) + 1 : 0;
  const unreliableRun = { ...state.unreliableRun, [trial.targetId]: run };
  if (run < UNRELIABLE_AFTER || state.unreliableTargetIds.includes(trial.targetId)) return { ...state, unreliableRun };
  // вместе с пробами цели — освоенные, подмешанные в её блок (`INTERSPERSAL`)
  const queue = state.queue.filter((q) => !(q.kind === 'trial' && (q.trial.targetId === trial.targetId || q.trial.inBlockOf === trial.targetId)));
  const next: AbaSessionState = {
    ...state,
    unreliableRun,
    unreliableTargetIds: [...state.unreliableTargetIds, trial.targetId],
    queue,
    events: [...state.events, { kind: 'measurement', at: iso(now), targetId: trial.targetId, action: 'unreliable' }],
  };
  if (queue.some((q) => q.kind === 'trial')) return next;
  return {
    ...next,
    endReason: 'unreliable_measurement',
    queue: queue.filter((q) => q.kind === 'access'),
    participationOwed: null,
    openBlockTargetId: null,
  };
}

function payParticipation(state: AbaSessionState, targetId: string, now: number, members?: readonly string[]): { state: AbaSessionState; paid: boolean } {
  const measuring = isMeasuringBlock(state, targetId);
  // у набора и смешанного блока `targetId` — id блока: верный ответ ищется по участникам (методист 2026-11-27)
  const ids = new Set([targetId, ...(members ?? [])]);
  // блок измерения без единого выбора (только промахи наблюдения, прерывания) — без жетона
  if (measuring && !madeChoice(state, targetId)) return { state, paid: false };
  // гарантия подкрепления (№211): в блоке был верный ответ любого уровня, а в занятии ребёнку ещё не выдано ни одного
  // жетона — перенесённые с прошлого занятия не в счёт. Один на занятие: после него `tokensEarned` больше нуля
  const guarantee =
    !measuring &&
    state.tokensEarned === 0 &&
    state.trials.some((t) => ids.has(t.targetId) && t.kind === 'teaching' && SUCCESS.has(t.response));
  const award = participationAward(state.board, measuring, guarantee);
  if (award.tokens === 0) return { state, paid: false };
  // гарантия — только когда без неё жетона не было бы (места «не за результат» нет)
  const byGuarantee = guarantee && !nonContingentRoom(state.board);
  const paid: AbaSessionState = {
    ...state,
    board: addTokens(state.board, award.tokens, true),
    tokensEarned: state.tokensEarned + award.tokens,
    events: [...state.events, { kind: 'participation', at: iso(now), targetId, ...(measuring ? { measuring: true as const } : {}), ...(byGuarantee ? { guarantee: true as const } : {}) }],
  };
  return { state: settleBoard(paid, now).state, paid: true };
}

/**
 * Обучение доске: полная доска обменивается сразу, внутри блока. Доступ к подкрепителю
 * за обмен в рабочее время не идёт.
 */
function settleBoard(state: AbaSessionState, now: number): { state: AbaSessionState; exchanged: number } {
  if (!state.immediateExchange || state.reinforcerStale || !isBoardFull(state.board)) return { state, exchanged: 0 };
  return exchangeWithAccess(state, now);
}

/**
 * Решение методиста 16 (2026-11-18, к №161): доска полна, а следом перерыв по расписанию — обмен и доступ сразу,
 * до перерыва; затем перерыв по плану. Ещё не начатый перерыв (`breakStartedAt`): начатый, в том числе при возврате
 * из фона, доступом не перебивается. Перерыв по просьбе ребёнка, тихая пауза и предложение устройства обмена
 * не дают (`breakExchanges`).
 */
function exchangeBeforeBreak(state: AbaSessionState, now: number): AbaSessionState {
  const head = state.queue[0];
  if (head?.kind !== 'break' || state.breakStartedAt !== null || state.endReason !== null) return state;
  if (!isBoardFull(state.board) || !breakExchanges(state, head)) return state;
  return exchangeWithAccess(state, now).state;
}

/** Обмен полной доски и доступ по ступени первым в очереди — одно правило для обмена сразу и перед перерывом. */
function exchangeWithAccess(state: AbaSessionState, now: number): { state: AbaSessionState; exchanged: number } {
  const { board, exchanged } = tryExchange(state.board);
  const access: QueueItem = { kind: 'access', durationMs: EXCHANGE_ACCESS_MS[state.board.size] };
  return {
    state: {
      ...state,
      board,
      exchangesMade: state.exchangesMade + 1,
      events: [...state.events, exchangeEvent(state.board, now, exchanged)],
      pendingExchange: { at: now, tokens: exchanged, nonContingent: state.board.nonContingent },
      queue: [access, ...state.queue],
    },
    exchanged,
  };
}

/**
 * Конец по бездействию устройства (`device_inactivity`): ребёнка, скорее всего, нет рядом — обмена и сопряжения в
 * пустой комнате нет, доска ждёт следующей сессии, ступень доски не засчитывает обмен, которого не было (№169).
 */
function endedByInactivity(state: AbaSessionState): boolean {
  const last = [...state.events].reverse().find((e) => e.kind === 'assent' && (e.action === 'end' || e.action === 'not_started'));
  return last?.kind === 'assent' && last.by === 'device_inactivity';
}

/** Обмен в конце сессии: полная доска, причина из `EXCHANGE_AT_END`, подкрепитель не устарел, ребёнок рядом. */
function exchangesAtEnd(state: AbaSessionState): boolean {
  return state.endReason !== null && EXCHANGE_AT_END.has(state.endReason) && !state.stoppedAfterEnd && !state.reinforcerStale && !endedByInactivity(state) && isBoardFull(state.board);
}

/** Конец и полная доска давали обмену ход: остановка его снимает, ноль обменов — отсутствие ребёнка, а не результат на ступени. */
function exchangeWasDue(state: AbaSessionState): boolean {
  return state.endReason !== null && EXCHANGE_AT_END.has(state.endReason) && !endedByInactivity(state) && isBoardFull(state.board);
}

/**
 * Сессия без учебной и освоенной цели — одна базовая линия: в конце цикл сопряжения. Только если в конце нет
 * обмена (№169): после обмена ребёнок уже получил доступ, и конец по отказу не подкрепляется сильнее обычного.
 */
function needsPairingCycle(state: AbaSessionState): boolean {
  if (state.stoppedAfterEnd || endedByInactivity(state) || exchangesAtEnd(state)) return false;
  const reason = state.endReason;
  // в «сам» высоковероятные пробы бывают без жетона («Boto послушал») — их не считаем
  const paying = state.highPTargetIds.some((id) => counts(state.targets[id], state.config));
  // и только если за сессию не было обмена и сессия не кончилась неудачной пробой (решение методиста 2): иначе
  // доступ дважды или доступ сразу за ошибкой
  const last = lastTrial(state);
  // сессия только с шагом «коснись картинки» — по последней пробе шага
  const lastTouch = touchEventsOf(state.events).at(-1);
  const endedOnFailure =
    (last !== null && last !== undefined && !SUCCESS.has(last.response) && last.response !== 'interrupted') ||
    (!last && lastTouch !== undefined && !isTouchSuccess(lastTouch));
  const baselineOnly = state.teachingTargetIds.length === 0 && !paying && state.exchangesMade === 0 && !endedOnFailure;
  // конец по отказу — без требования, сопряжение без жетона в доску; но по тому же условию, что обычный конец
  // (№170): иначе уход из учебной сессии приносил бы доступ, а законченная по плану — нет. До начала работы
  // (выбора не было) подкрепителя нет — доступ «за не выбрал» не выдаётся
  if (reason === 'assent_withdrawn') return baselineOnly && state.workStartedAt !== null;
  return baselineOnly && (reason === 'completed' || reason === 'time_limit');
}

/**
 * Занятие повторения (№212): нет обучения, первых проб и проверки сверху вниз, смешанного блока и набора — только
 * поддержание (по графику или досрочное). Жетон за верный ответ поддержания — каждый раз; для ступени доски занятие без
 * обменов нейтрально.
 */
function repetitionSession(state: Pick<AbaSessionState, 'teachingTargetIds' | 'baselineTargetIds' | 'mixedTargetIds' | 'set'>): boolean {
  return state.teachingTargetIds.length === 0 && state.baselineTargetIds.length === 0 && !state.mixedTargetIds?.length && !state.set;
}

/** Снять конец блока; блок обучения и измерения получает жетон за участие. */
function endBlock(state: AbaSessionState, now: number): { state: AbaSessionState; paid: boolean } {
  const head = state.queue[0];
  if (head?.kind !== 'block_end') return { state, paid: false };
  const st = { ...state, queue: state.queue.slice(1), openBlockTargetId: null };
  if (!head.participation) return { state: st, paid: false };
  // блок кончился неуспехом — участие в долг, после успешной пробы: иначе ошибка — кратчайший путь к жетону, а на доске
  // 1 и к обмену. Измерение — решение методиста 2; обучение, набор и смешанный блок — №212 (методист 2026-11-27):
  // решает последняя непрерванная проба блока, кроме закрывающей
  const measuring = isMeasuringBlock(state, head.targetId);
  if (measuring ? lastBlockTrialFailed(state, head.targetId) : lastTeachingTrialFailed(state, head)) {
    const owed = withOwed(st, head.targetId);
    return { state: measuring ? owed : { ...owed, owedAfterFailure: [...new Set([...(st.owedAfterFailure ?? []), head.targetId])] }, paid: false };
  }
  return payParticipation(st, head.targetId, now, head.members);
}

/** Долг участия списком: у снимков до №212 — строка. */
function owedOf(state: Pick<AbaSessionState, 'participationOwed'>): string[] {
  const o = state.participationOwed;
  return o == null ? [] : Array.isArray(o) ? o : [o];
}

function withOwed(state: AbaSessionState, id: string): AbaSessionState {
  return { ...state, participationOwed: [...new Set([...owedOf(state), id])] };
}

/**
 * Оплатить долг одним жетоном (долг — один жетон, не счёт): «за измерение» — только если все в долге измерительные,
 * гарантия — по обучающей цели долга, где был верный ответ (методист 2026-11-27, №212). `only` — какие из долга платить.
 */
function payOwed(state: AbaSessionState, now: number, only?: readonly string[]): { state: AbaSessionState; paid: boolean } {
  const owed = owedOf(state).filter((id) => !only || only.includes(id));
  const cleared = { ...state, participationOwed: null, owedAfterFailure: undefined };
  if (owed.length === 0) return { state: cleared, paid: false };
  const teaching = owed.filter((id) => !isMeasuringBlock(state, id));
  const correct = (id: string) => state.trials.some((t) => t.targetId === id && t.kind === 'teaching' && SUCCESS.has(t.response));
  const id = teaching.find(correct) ?? teaching[0] ?? owed[0];
  const paid = payParticipation(state, id, now);
  return { state: paid.paid ? { ...paid.state, participationOwed: null, owedAfterFailure: undefined } : paid.state, paid: paid.paid };
}

/** Последняя непрерванная проба обучающего блока (цель или участники), кроме закрывающей, неуспешна. */
function lastTeachingTrialFailed(state: AbaSessionState, head: Extract<QueueItem, { kind: 'block_end' }>): boolean {
  const ids = new Set([head.targetId, ...(head.members ?? [])]);
  const last = [...state.trials].reverse().find((t) => ids.has(t.targetId) && t.kind !== 'closing' && t.response !== 'interrupted');
  return last !== undefined && !SUCCESS.has(last.response);
}

/** Блок измерения цели: базовая линия или проверка сверху вниз этой сессии. */
function isMeasuringBlock(state: AbaSessionState, targetId: string): boolean {
  return state.baselineTargetIds.includes(targetId);
}

/** Последняя (не прерванная) проба базовой линии цели в сессии неуспешна. */
function lastBlockTrialFailed(state: AbaSessionState, targetId: string): boolean {
  const last = [...state.trials].reverse().find((t) => t.targetId === targetId && t.kind === 'baseline' && t.response !== 'interrupted');
  return last !== undefined && !SUCCESS.has(last.response);
}

/** В блоке измерения цели был выбор: проба не прервана и не промах наблюдения. */
function madeChoice(state: AbaSessionState, targetId: string): boolean {
  return state.trials.some((t) => t.targetId === targetId && t.kind === 'baseline' && t.response !== 'interrupted' && !isObservingMiss(t));
}

/**
 * Перейти к завершению: план снимается. Если остановка или лимит оборвали начатый
 * обучающий блок, жетон за участие ему положен — после успешной закрывающей пробы.
 */
function closeOut(
  state: AbaSessionState,
  reason: AbaSessionEndReason,
  now: number,
  brokenTargetId?: string,
): AbaSessionState {
  const closed: AbaSessionState = {
    ...state,
    endReason: state.endReason ?? reason,
    brokenTargetId: brokenTargetId ?? state.brokenTargetId,
    participationOwed: state.openBlockTargetId ? [...new Set([...owedOf(state), state.openBlockTargetId])] : state.participationOwed,
    openBlockTargetId: null,
    // доступ к подкрепителю после обмена у ребёнка не отнимается, как и перерыв, о котором он уже попросил (№160)
    queue: state.queue.filter((q) => q.kind === 'access' || (q.kind === 'break' && q.between === true)),
    breakStartedAt: null,
  };
  return ensureSuccessfulEnd(closed, now);
}

/** Причины, при которых сессия закрывается успешной пробой. Уход и остановка взрослым — нет. */
const CLOSABLE: ReadonlySet<AbaSessionEndReason> = new Set(['completed', 'time_limit', 'breakdown']);

const lastTrial = (state: AbaSessionState) => [...state.trials].reverse().find((t) => t.response !== 'interrupted');

/**
 * Последнее событие сеанса ассоциируется с сеансом, поэтому сессия кончается успешной
 * пробой (самостоятельный, подсказанный или приближение). Закрывающая проба (`closing`):
 *
 * 1. со взрослым, после остановки — полная модель той цели на экземпляре провала (у
 *    цепочки — то звено), с просьбой к взрослому помочь (L4): полная модель без L4
 *    после трёх провалов на ней дала бы четвёртый и пятый;
 * 2. иначе — высоковероятная проба освоенной цели (не цепочки, не на поддержании);
 * 3. иначе — повтор последней успешной пробы сессии: та же цель, экземпляр, уровень;
 * 4. иначе, со взрослым, — полная модель цели, которой должны жетон за участие (оборванное измерение), на
 *    экземпляре её провала: без этого занятие кончалось на ошибке и без подкрепления;
 * 5. иначе, если последняя проба — измерительная (поддержание, перенос, базовая линия, проверка), — освоенная цель,
 *    кроме проваленной и цепочек, со старта L0 на обучающем экземпляре, сегодня не показанном; других освоенных нет —
 *    проваленная цель на другом обучающем экземпляре с полной моделью. Вторая попытка — полная модель на том же
 *    экземпляре, со взрослым (L4); в «Сам» — без него (№211, методист 2026-11-26). Счётчики поддержания она не двигает:
 *    у закрывающей свой `kind`.
 *
 * Не больше `MAX_CLOSING_ATTEMPTS`; не удалось — спокойный конец без требования.
 */
function ensureSuccessfulEnd(state: AbaSessionState, now: number): AbaSessionState {
  // отказ, уход, остановка взрослым — без закрывающей пробы
  if (state.endReason !== null && !CLOSABLE.has(state.endReason)) return { ...state, participationOwed: null };
  const last = lastTrial(state);
  if (!last) return { ...state, participationOwed: null };
  if (SUCCESS.has(last.response)) {
    if (owedOf(state).length === 0) return state;
    // успех «по построению» (коррекция или закрывающая с полной моделью или помощью взрослого) долг обучающего блока,
    // кончившегося неуспехом, не оплачивает — только похвала (№212); долг измерения — как прежде
    const byConstruction = (last.kind === 'correction' || last.kind === 'closing') && last.startPromptLevel >= APP_MAX_PROMPT;
    const failedTeaching = new Set(state.owedAfterFailure ?? []);
    const payable = byConstruction ? owedOf(state).filter((id) => !failedTeaching.has(id)) : owedOf(state);
    return { ...payOwed(state, now, payable).state, participationOwed: null, owedAfterFailure: undefined };
  }
  if (state.closingAttempts >= MAX_CLOSING_ATTEMPTS) return { ...state, participationOwed: null };

  const r = seeded(state.seed);
  let trial: PlannedTrial | null = null;
  // срыв обучения — или проверка, оборванная настоящей ошибкой: закрывающая на той же цели и том же экземпляре с
  // полной моделью; она не измерительная, ступень подсказки не двигает (решение методиста 2, 2026-11-18)
  const owedMeasuring = owedOf(state).find((id) => isMeasuringBlock(state, id)) ?? null;
  const failedMeasuring = owedMeasuring ?? (state.placementStopped ?? []).at(-1) ?? null;
  const broken = state.brokenTargetId ?? (failedMeasuring && last.targetId === failedMeasuring ? failedMeasuring : null);
  if (state.closingAttempts === 0 && broken && state.config === 'with_adult') {
    const failed = [...state.trials].reverse().find((t) => t.targetId === broken && !SUCCESS.has(t.response));
    if (failed) {
      trial = {
        kind: 'closing',
        targetId: broken,
        exemplarId: failed.exemplarId,
        ...(failed.stepId ? { stepId: failed.stepId } : {}),
        ...(failed.runIndex !== undefined ? { runIndex: failed.runIndex } : {}),
        fixedStart: APP_MAX_PROMPT,
        adultAssist: true,
      };
    }
  }
  if (!trial && state.highPTargetIds.length) {
    trial = highPTrial(state.targets[pick(state.highPTargetIds, r.rng)], r.rng, 'closing');
  }
  if (!trial) {
    // стимул переноса и поддержания повтором делается знакомым — их не повторяем
    // и не на паре «цель + экземпляр», где в занятии уже провалена полная модель (№212)
    const failedModel = new Set(
      state.trials
        .filter((t) => (t.kind === 'correction' || t.kind === 'closing') && t.startPromptLevel >= APP_MAX_PROMPT && !SUCCESS.has(t.response))
        .map((t) => `${t.targetId}|${t.exemplarId}`),
    );
    const ok = [...state.trials]
      .reverse()
      .find((t) => SUCCESS.has(t.response) && !MEASURING_KINDS.has(t.kind) && !failedModel.has(`${t.targetId}|${t.exemplarId}`));
    if (ok) {
      trial = {
        kind: 'closing',
        targetId: ok.targetId,
        exemplarId: ok.exemplarId,
        ...(ok.stepId ? { stepId: ok.stepId } : {}),
        ...(ok.runIndex !== undefined ? { runIndex: ok.runIndex } : {}),
        fixedStart: clampToApp(ok.promptLevelUsed),
      };
    }
  }
  // закрыть нечем: высоковероятной нет (освоенные — на поддержании), успешных неизмерительных проб в занятии не было,
  // а последняя ошибка — на другой цели, чем оборванное измерение (аудит 2026-11-22: проверка формы с ошибкой, затем
  // провал пробы поддержания). Раньше занятие кончалось на ошибке, а долг участия обнулялся — занятие без единого
  // подкрепления. Теперь закрывающая идёт на цели, которой должны участие, на экземпляре её провала, с полной
  // моделью; после успеха долг платит верхняя ветка (решение методиста 2, необработанный край)
  // Только первой попыткой, как ветка 1: полная модель, которая уже не удалась, второй раз не ставится. Экземпляр
  // переноса не берём — его стимул повтором с моделью стал бы знакомым (рецензия методиста 2026-11-23)
  // только долг измерения: обучающий блок без высоковероятных уже закрывался полной моделью (`bridgeFailedBlock`) —
  // её повтор ставил бы тот же уровень, что только что не удался (№212)
  const owedTarget = owedMeasuring ?? failedMeasuring;
  if (!trial && state.closingAttempts === 0 && owedTarget && state.config === 'with_adult') {
    const failed = [...state.trials]
      .reverse()
      .find((t) => t.targetId === owedTarget && t.kind !== 'generalization' && !SUCCESS.has(t.response) && t.response !== 'interrupted');
    if (failed) {
      trial = {
        kind: 'closing',
        targetId: owedTarget,
        exemplarId: failed.exemplarId,
        ...(failed.stepId ? { stepId: failed.stepId } : {}),
        ...(failed.runIndex !== undefined ? { runIndex: failed.runIndex } : {}),
        fixedStart: APP_MAX_PROMPT,
        adultAssist: true,
      };
    }
  }
  // ветка 5 (№211): занятие кончилось провалом измерительной пробы, долга нет и закрыть нечем
  let retry: AbaSessionState['closingRetry'];
  if (!trial && state.closingAttempts === 0 && MEASURING_KINDS.has(last.kind)) {
    const shown = new Set(state.trials.map((t) => `${t.targetId}|${t.exemplarId}`));
    const fresh = (tg: AbaTarget, not?: string) => {
      const pool = teachingExemplars(tg).filter((e) => e.id !== not);
      const unseen = pool.filter((e) => !shown.has(`${tg.id}|${e.id}`));
      return (unseen.length ? unseen : pool).map((e) => e.id);
    };
    const others = Object.values(state.targets).filter(
      (tg) => tg.id !== last.targetId && !tg.steps?.length && MASTERED_PHASES.has(state.states[tg.id]?.phase ?? '') && fresh(tg).length > 0,
    );
    if (others.length) {
      const tg = pick(others, r.rng);
      trial = { kind: 'closing', targetId: tg.id, exemplarId: pick(fresh(tg), r.rng), fixedStart: 0 };
    } else {
      const failedTarget = state.targets[last.targetId];
      const options = failedTarget && !failedTarget.steps?.length ? fresh(failedTarget, last.exemplarId) : [];
      if (options.length) trial = { kind: 'closing', targetId: last.targetId, exemplarId: pick(options, r.rng), fixedStart: APP_MAX_PROMPT };
    }
    if (trial) retry = { targetId: trial.targetId, exemplarId: trial.exemplarId };
  }
  if (!trial && state.closingAttempts === 1 && state.closingRetry && last.kind === 'closing') {
    trial = {
      kind: 'closing',
      targetId: state.closingRetry.targetId,
      exemplarId: state.closingRetry.exemplarId,
      fixedStart: APP_MAX_PROMPT,
      ...(state.config === 'with_adult' ? { adultAssist: true } : {}),
    };
  }
  if (!trial) return { ...state, participationOwed: null, owedAfterFailure: undefined, seed: r.seed() };
  return {
    ...state,
    ...(retry ? { closingRetry: retry } : {}),
    closingAttempts: state.closingAttempts + 1,
    queue: [...state.queue.filter((q) => q.kind === 'access'), { kind: 'trial', trial: { ...trial, closes: 'session' } }],
    seed: r.seed(),
  };
}

/** Проба, как её записал экран. Жетоны проставляет сессия. */
/**
 * Что присылает экран: всё о пробе, кроме того, что выводится из журнала предъявлений
 * (`ScoredFields`), и жетона — их считает сессия.
 */
export type RecordResult =
  | {
      ok: true;
      state: AbaSessionState;
      trial: AbaTrial;
      award: TokenAward;
      /** Жетон за участие: экран показывает его отдельным событием «за то, что занимался». */
      participation: boolean;
      /** Обучение доске: доска заполнилась и обменялась сразу — экран даёт доступ. */
      exchanged: number;
      /** «Сам»: две пробы подряд без активности — Boto предлагает перерыв (детская карточка). */
      suggestBreak: boolean;
    }
  /** Запись противоречива или не та, что ждала сессия, — в лог она не идёт. */
  | { ok: false; errors: string[] };

/**
 * Записать пробу.
 *
 * Перед записью — проверка: проба та, что ждала сессия, и не противоречит сама себе
 * (`trialInvariantErrors`). Иначе данные о затухании молча портятся.
 *
 * Потом:
 * - жетон по дифференциальной схеме (`awardForTrial`);
 * - проба без права на критерий (устройство без точности) не меняет в состоянии цели
 *   ничего: ни затухания, ни остановки, ни коррекции — иначе затухание, выросшее на
 *   непроверенных ответах, перейдёт в сессии со взрослым;
 * - **остановка** — три провала подряд на полной модели: план снимается, дальше
 *   закрывающая проба;
 * - **коррекция** — провал обучающей пробы: проба на уровне из `correctionLevel` (не L0,
 *   не ниже только что понадобившегося; не ответил и на полной модели — шаг
 *   пропускается) → отвлекающая высоковероятная проба другой, освоенной цели →
 *   проба переноса того же экземпляра на стартовом уровне. Освоенных нет — вместо
 *   отвлекающей нейтральная пауза. У цепочки коррекции нет: следующий прогон и есть
 *   перенос, а звено, проваленное и на полной модели, взрослый выполняет с ребёнком (L4).
 * - дошли до конца обучающего блока — жетон за участие.
 */
export function recordTrial(
  state: AbaSessionState,
  input: AbaTrialInput,
  now: number,
  /**
   * Исправление отметки (`abaUndo.ts`): `tokenKept = 1` — жетон за исходную отметку остался, и
   * замена жетона не даёт и расписание не двигает; `0` — обычная выплата по доске «после».
   */
  opts: { correction?: { tokenKept: 0 | 1 } } = {},
): RecordResult {
  const head = state.queue[0];
  if (head?.kind !== 'trial') return { ok: false, errors: ['сессия сейчас не ждёт пробу'] };
  const headFormat = state.targets[head.trial.targetId].format;
  if ((headFormat === 'identify' || headFormat === 'match') && !head.trial.field) {
    return { ok: false, errors: ['поле карточек ещё не выложено: сначала nextStep'] };
  }
  const expected = trialStep(state, head.trial);
  const target = state.targets[input.targetId] ?? state.targets[expected.targetId];
  const targetState = state.states[target.id];
  const countsHere = COUNTS_TOWARD_MASTERY[input.scoredBy];
  // «Сам»: взрослого нет — его повторов инструкции быть не может (`aba-pedagogy-specialist` 2026-10-26, п. 10в)
  if (state.config === 'alone' && (input.sdRepeats?.adult ?? 0) > 0) return { ok: false, errors: ['в «Сам» повторов взрослого нет'] };
  const checked = scoreAgainst(input, expected, state.sessionId, state.targets[expected.targetId].format);
  if (!checked.ok) return { ok: false, errors: checked.errors };
  const full = checked.full;

  const r = seeded(state.seed);
  const award: TokenAward =
    opts.correction?.tokenKept === 1
      ? { tokens: 0, feedback: 'praise', schedule: state.schedule }
      : awardForTrial(full, {
          phase: targetState.phase,
          schedule: state.schedule,
          board: state.board,
          rng: r.rng,
          highPTokenPaid: state.highPTokenPaid,
          counts: countsHere,
          continuous: repetitionSession(state),
        });
  const trial: AbaTrial = {
    ...full,
    ...(head.trial.requeuedFromTrialId ? { requeuedFromTrialId: head.trial.requeuedFromTrialId } : {}),
    ...(head.trial.replacesTrialId ? { replacesTrialId: head.trial.replacesTrialId } : {}),
    tokens: award.tokens,
    ...(award.reason ? { tokenReason: award.reason } : {}),
  };
  const errors = trialInvariantErrors(trial);
  if (errors.length) return { ok: false, errors };

  let st: AbaSessionState = {
    ...state,
    trials: [...state.trials, trial],
    queue: state.queue.slice(1),
    board: addTokens(state.board, award.tokens, award.nonContingent === true),
    tokensEarned: state.tokensEarned + award.tokens,
    schedule: award.schedule,
    highPTokenPaid: state.highPTokenPaid || (trial.kind === 'high_p' && award.tokens > 0),
    l4Stopped: state.l4Stopped || trial.interruptedBy === 'l4_resisted',
    states: countsHere ? { ...state.states, [trial.targetId]: applyTrialToFading(targetState, trial, state.targets[trial.targetId]) } : state.states,
    // блок набора — один блок: участие пишется на набор, как и в конце половины
    openBlockTargetId:
      trial.kind === 'teaching' || trial.kind === 'baseline'
        ? (state.set?.memberIds.includes(trial.targetId) ? state.set.id : trial.targetId)
        : state.openBlockTargetId,
    seed: r.seed(),
  };
  const exchangesBefore = state.exchangesMade;

  // согласие ребёнка (блок 4): перерыв по карточке, «Отказ», сопротивление L4
  if (trial.response === 'interrupted') st = handleInterruption(st, trial, head.trial, now);
  st = trackUnreliable(st, trial, now);
  // «Сам»: пробы без всякой активности устройства подряд — предложить перерыв, потом конец
  const silent =
    st.config === 'alone' && trial.response === 'no_response' && !trial.presentationLog.some((p) => p.activity === true);
  st = { ...st, aloneSilentRun: silent ? st.aloneSilentRun + 1 : trial.response === 'interrupted' ? st.aloneSilentRun : 0 };
  if (st.endReason === null && st.aloneSilentRun >= ALONE_SILENT_TO_END) {
    st = withdrawAssent(st, now, 'device_inactivity', { targetId: trial.targetId, trialId: trial.id });
  }
  const suggestBreak = st.endReason === null && st.aloneSilentRun === ALONE_SILENT_TO_OFFER_BREAK;

  const failed = trial.response === 'incorrect' || trial.response === 'no_response';
  // цель только что снята как ненадёжная — сессия для неё нейтральна: ни срыва, ни коррекции
  if (countsHere && st.endReason === null && !st.unreliableTargetIds.includes(trial.targetId)) {
    const counted = st.trials.filter((t) => COUNTS_TOWARD_MASTERY[t.scoredBy]);
    if (isBreakdown(counted, trial.targetId)) {
      st = closeOut(st, 'breakdown', now, trial.targetId);
    } else if (failed && trial.kind === 'teaching' && !trial.stepId) {
      st = st.set?.memberIds.includes(trial.targetId)
        ? { ...st, queue: setCorrection(st, trial) }
        : { ...st, queue: [...correctionFor(st, trial), ...st.queue] };
    }
  }

  st = trimInterspersed(st, trial, failed);
  st = stopPlacementOnFailure(st, trial, r);
  st = replaceMixedObservingMiss(st, trial, r);
  st = bridgeFailedBlock(st, trial);

  let participation = false;
  while (st.queue[0]?.kind === 'block_end') {
    const ended = endBlock(st, now);
    st = ended.state;
    participation ||= ended.paid;
  }
  // долг участия (проверку оборвала ошибка) — после первой успешной пробы, не измерительной
  // коррекция идёт за ошибкой — её успех не гасит долг: платили бы за саму ошибку
  if (
    st.endReason === null &&
    owedOf(st).length > 0 &&
    SUCCESS.has(trial.response) &&
    !MEASURING_KINDS.has(trial.kind) &&
    trial.kind !== 'correction' &&
    trial.kind !== 'closing'
  ) {
    const paid = payOwed(st, now);
    // доска полна (жетон этой пробы её заполнил, обмен — в конце записи) — долг ждёт следующей успешной пробы
    st = paid.paid ? paid.state : st;
    participation ||= paid.paid;
  }
  if (st.endReason !== null && st.queue.length === 0) {
    const before = st.tokensEarned;
    st = ensureSuccessfulEnd(st, now);
    participation ||= st.tokensEarned > before;
  }
  // обмен при обучении доске — после всего: доступ встаёт первым в очереди
  st = settleBoard(st, now).state;

  const exchanged = st.exchangesMade > exchangesBefore ? exchangedSince(st, state) : 0;
  return { ok: true, state: st, trial, award, participation, exchanged, suggestBreak };
}

/**
 * Блок не кончается провалом: за концом блока идут жетон за участие или перерыв, и
 * провал сопрягался бы с уходом — «перерыв за неудачу». Если последняя проба перед таким
 * концом блока провалена (любая, кроме закрывающей), встаёт закрывающая проба блока:
 *
 * - высоковероятная проба освоенной цели;
 * - после провала **базовой линии** — не полная модель той же цели (базовая линия
 *   превратилась бы в обучение), а участник набора в обучении на его стартовом уровне;
 * - иначе — полная модель того же экземпляра (со взрослым — с его помощью);
 * - базовая линия, и закрыть нечем — нейтральная пауза перед концом блока.
 *
 * Одна на блок.
 */
function bridgeFailedBlock(state: AbaSessionState, last: AbaTrial): AbaSessionState {
  const head = state.queue[0];
  if (head?.kind !== 'block_end' || head.bridged) return state;
  if (head.targetId !== last.targetId && !head.members?.includes(last.targetId)) return state;
  if (!head.participation && state.queue[1]?.kind !== 'break') return state;
  if (last.kind === 'closing' || (last.response !== 'incorrect' && last.response !== 'no_response')) return state;

  const r = seeded(state.seed);
  const mark = (q: QueueItem[]) => ({ ...state, queue: [...q, { ...head, bridged: true as const }, ...state.queue.slice(1)], seed: r.seed() });
  const others = state.highPTargetIds.filter((id) => id !== last.targetId);
  if (others.length) {
    return mark([{ kind: 'trial', trial: { ...highPTrial(state.targets[pick(others, r.rng)], r.rng, 'closing'), closes: 'block' } }]);
  }
  if (last.kind === 'baseline') {
    const learner = (state.set?.memberIds ?? []).find((id) => TEACHING_PHASES.has(state.states[id].phase));
    if (!learner) return { ...mark([]), pendingPauseMs: NEUTRAL_PAUSE_MS };
    const t = state.targets[learner];
    return mark([
      {
        kind: 'trial',
        trial: {
          kind: 'closing',
          targetId: learner,
          exemplarId: pick(teachingExemplars(t), r.rng).id,
          fixedStart: clampToApp(state.states[learner].startPromptLevel),
          closes: 'block',
        },
      },
    ]);
  }
  return mark([
    {
      kind: 'trial',
      trial: {
        kind: 'closing',
        targetId: last.targetId,
        exemplarId: last.exemplarId,
        ...(last.stepId ? { stepId: last.stepId } : {}),
        ...(last.runIndex !== undefined ? { runIndex: last.runIndex } : {}),
        fixedStart: APP_MAX_PROMPT,
        closes: 'block',
        ...(state.config === 'with_adult' ? { adultAssist: true as const } : {}),
      },
    },
  ]);
}

/**
 * Освоенное вперемешку после обучающей пробы цели (`INTERSPERSAL`; рецензия методиста 2026-11-19). Старт цели
 * поднялся выше `maxStartLevel` — у ребёнка пошли ошибки, блок не растягиваем пробами без жетона: остаток проб
 * вперемешку этого блока снимается. Проба провалена, но старт прежний — снимается ближайшая: отвлекающую
 * высоковероятную уже ставит коррекция, две лёгкие из трёх предъявлений — лишнее.
 */
function trimInterspersed(state: AbaSessionState, trial: AbaTrial, failed: boolean): AbaSessionState {
  // старт меняют обучающая проба и повтор после коррекции (`transfer`) — `applyTrialToFading`
  if ((trial.kind !== 'teaching' && trial.kind !== 'transfer') || state.endReason !== null) return state;
  const mine = (q: QueueItem) => q.kind === 'trial' && q.trial.inBlockOf === trial.targetId;
  const first = state.queue.findIndex(mine);
  if (first < 0) return state;
  if (state.states[trial.targetId].startPromptLevel > INTERSPERSAL.maxStartLevel) return { ...state, queue: state.queue.filter((q) => !mine(q)) };
  return failed && trial.kind === 'teaching' ? { ...state, queue: state.queue.filter((_, i) => i !== first) } : state;
}

/** Сколько жетонов ушло в обмены между двумя состояниями. */
function exchangedSince(after: AbaSessionState, before: AbaSessionState): number {
  return after.events
    .slice(before.events.length)
    .reduce((n, e) => n + (e.kind === 'exchange' ? e.tokens : 0), 0);
}

/**
 * Коррекция в наборе: проба коррекции → следующая плановая проба **другой инструкции**
 * (учебная, считается как обычно; отдельной высоковероятной не вставляется) → перенос
 * того же SD и экземпляра на стартовом уровне. Следующая плановая — той же инструкции:
 * переставляется ближайшая другая. Другой до конца половины нет — нейтральная пауза.
 */
function setCorrection(state: AbaSessionState, failed: AbaTrial): QueueItem[] {
  const [correction] = correctionFor({ ...state, highPTargetIds: [] }, failed).filter(
    (q) => q.kind === 'trial' && q.trial.kind === 'correction',
  );
  const queue = [...state.queue];
  const end = queue.findIndex((q) => q.kind !== 'trial');
  const limit = end < 0 ? queue.length : end;
  const differs = (q: QueueItem, kinds?: AbaTrialKind[]) =>
    q.kind === 'trial' && q.trial.targetId !== failed.targetId && (!kinds || kinds.includes(q.trial.kind));
  // отвлекающей лучше учебная или высоковероятная, чем проба базовой линии
  let j = queue.slice(0, limit).findIndex((q) => differs(q, ['teaching', 'high_p']));
  if (j < 0) j = queue.slice(0, limit).findIndex((q) => differs(q));
  const transfer: QueueItem = {
    kind: 'trial',
    trial: {
      kind: 'transfer',
      targetId: failed.targetId,
      exemplarId: failed.exemplarId,
      ...(j < 0 ? { pauseBeforeMs: NEUTRAL_PAUSE_MS } : {}),
    },
  };
  const head: QueueItem[] = correction ? [correction] : [];
  if (j < 0) return [...head, transfer, ...queue];
  const [distractor] = queue.splice(j, 1);
  // остаток половины — заново, чтобы после вставки не вышло трёх одинаковых инструкций подряд
  const cut = queue.findIndex((q) => q.kind !== 'trial');
  const rest = (cut < 0 ? queue : queue.slice(0, cut)) as Extract<QueueItem, { kind: 'trial' }>[];
  const tail = cut < 0 ? [] : queue.slice(cut);
  const before = [...state.trials.slice(-2), ...[...head, distractor, transfer].map((q) => (q as { trial: PlannedTrial }).trial)];
  const r = seeded(state.seed);
  const arranged = arrange(
    rest.map((q) => ({ targetId: q.trial.targetId, q })),
    r.rng,
    before,
  ).map((x) => x.q);
  return [...head, distractor, transfer, ...arranged, ...tail];
}

function correctionFor(state: AbaSessionState, failed: AbaTrial): QueueItem[] {
  const r = seeded(state.seed);
  const failedTarget = state.targets[failed.targetId];
  // `match` с образцом: проба с подсказкой и повтор идут на том же образце, что и ошибка (`ABA.md`, «Исправление
  // ошибки» — «тот же SD»); без этого сессия выбирала образец заново и исключала как раз тот, на котором ошиблись.
  // У сортировки образец — предмет экземпляра, он и так тот же
  const keepSample = failedTarget.format === 'match' && failedTarget.matchMode !== 'sort' && failed.sampleCardId !== undefined;
  const same = { targetId: failed.targetId, exemplarId: failed.exemplarId, ...(keepSample ? { sampleCardId: failed.sampleCardId } : {}) };
  const items: QueueItem[] = [];
  const withAdult = state.config === 'with_adult';
  const level = correctionLevel(state.states[failed.targetId], failed, state.targets[failed.targetId]);
  // молчание и на полной модели: если L4 разрешена — одна полная модель, которую взрослый
  // сразу выполняет вместе с ребёнком (старт 4); иначе шаг пропускается
  const start: PromptLevel | null = level ?? (l4Available(state) ? 4 : null);
  if (start !== null) {
    items.push({
      kind: 'trial',
      trial: {
        ...same,
        kind: 'correction',
        fixedStart: start,
        escalateOnIncorrect: true,
        ...(withAdult ? { adultAssist: true as const } : {}),
      },
    });
  }
  const others = state.highPTargetIds.filter((id) => id !== failed.targetId);
  if (others.length) items.push({ kind: 'trial', trial: highPTrial(state.targets[pick(others, r.rng)], r.rng) });
  items.push({
    kind: 'trial',
    trial: { ...same, kind: 'transfer', ...(others.length ? {} : { pauseBeforeMs: NEUTRAL_PAUSE_MS }) },
  });
  return items;
}

// ---------------------------------------------------------------------------
// Итог
// ---------------------------------------------------------------------------

type PhaseReason = Extract<AbaSessionEvent, { kind: 'phase' }>['reason'];

/**
 * Прогресс цели за последние `NO_PROGRESS_SESSIONS` сессий обучения. Ни снижения
 * стартового уровня (у цепочки — самого низкого из звеньев), ни роста доли
 * самостоятельных — флаг `no_progress` специалисту. Прогресс пошёл — флаг снимается.
 */
function applyProgress(s: AbaTargetState, target: AbaTarget, sessionIndex: number, rate: number): AbaTargetState {
  const start = target.steps?.length
    ? (Math.min(...target.steps.map((st) => promptStateOf(s, st.id).startPromptLevel)) as PromptLevel)
    : s.startPromptLevel;
  const progressWindow = [...(s.progressWindow ?? []), { sessionIndex, startPromptLevel: start, independentRate: rate }].slice(
    -NO_PROGRESS_SESSIONS,
  );
  const [first] = progressWindow;
  const last = progressWindow[progressWindow.length - 1];
  const stuck =
    progressWindow.length >= NO_PROGRESS_SESSIONS &&
    last.startPromptLevel >= first.startPromptLevel &&
    last.independentRate <= first.independentRate;
  const others = s.flags.filter((f) => f !== 'no_progress');
  return { ...s, progressWindow, flags: stuck ? [...others, 'no_progress'] : others };
}

/**
 * Пробы переноса или поддержания цели — по одной на прогон. У цепочки прогон — это все
 * звенья, и зачёт у него, только если все звенья выполнены самостоятельно: иначе
 * перенос «помыть руки» засчитывался бы по первому звену.
 *
 * Прерванная проба пробой не считается: звено, прерванное взрослым или приложением, давало
 * «провал поддержания» освоенной цели из-за сбоя, а не ребёнка (методист, 2026-10-09). Прогоны
 * — через `chainRuns`: по `runIndex`, прогон без какого-то звена неполон и не считается.
 */
/** Экспорт — для тестов (методист, 2026-10-09). */
export function probesOf(target: AbaTarget, own: AbaTrial[], kind: 'generalization' | 'maintenance'): AbaTrial[] {
  const probe = (t: AbaTrial) => t.kind === kind && t.response !== 'interrupted';
  if (!target.steps?.length) return own.filter(probe);
  return chainRuns(target, own, probe)
    .map((run) => {
      const response: AbaResponse = run.every((t) => t.response === 'independent')
        ? 'independent'
        : run.some((t) => t.response === 'incorrect' || t.response === 'no_response')
          ? 'incorrect'
          : 'prompted';
      const used = Math.max(...run.map((t) => t.promptLevelUsed)) as PromptLevel;
      return { ...run[0], stepId: undefined, response, promptLevelUsed: used };
    });
}

/**
 * Навык цепочки распался на поддержании: каждое звено возвращается к уровню своего
 * последнего успеха в пробе поддержания, а не всё сразу к уровню цели.
 */
/** Экспорт — прогон поддержания рутины (`abaRoutineRun.ts`). */
export function rollbackSteps(before: AbaTargetState, after: AbaTargetState, target: AbaTarget, own: AbaTrial[]): AbaTargetState {
  const probe = own.filter((t) => t.kind === 'maintenance');
  const stepPrompts = Object.fromEntries(
    (target.steps ?? []).map((st) => {
      const t = probe.find((x) => x.stepId === st.id);
      const prev = promptStateOf(before, st.id);
      const level: PromptLevel =
        t?.response === 'independent'
          ? 0
          : t?.response === 'prompted'
            ? clampToApp(t.promptLevelUsed)
            : clampToApp(prev.lastSuccessfulPromptLevel);
      return [
        st.id,
        {
          currentDelayMs: prev.currentDelayMs,
          startPromptLevel: level,
          lastSuccessfulPromptLevel: level,
          consecutiveIndependentAtStart: 0,
          consecutiveAboveStart: 0,
          consecutiveFailures: 0,
        },
      ];
    }),
  );
  return { ...after, stepPrompts };
}

export type AbaSessionResult = {
  session: AbaSession;
  /**
   * Состояния только **затронутых** сессией целей (пробы, выведенные размещением предпосылки):
   * `commitAbaSession` сливает их с текущей картой по ключам, а не пишет снимок со старта. **Без рутин**: их меняет
   * только прогон рутины, и свёрнутая на время прогона сессия не должна затереть его итог
   * (методист, раунд 2, Р3) — `commitAbaSession` сливает с текущей картой.
   */
  states: Record<string, AbaTargetState>;
  trials: AbaTrial[];
  /** Доска на следующую сессию: жетоны не сгорают. */
  board: TokenBoard;
  /** Версия `abaBoard`, с которой сессия сверялась: `commitAbaSession` пишет доску только при совпадении. */
  boardRev: number;
  /**
   * Что передал экран о обмене рутины в окне сессии (`finishAbaSession`, `extra`). Не передано
   * (`undefined`) — `commitAbaSession` сам проверит журнал и откажет, если без учёта признака
   * ступень доски решилась бы ложно.
   */
  routineExchangeInWindow?: boolean;
  /** Шаг «коснись картинки» после сессии (`closeSampleTouchSession`); нет — у сессии шага не было (старый снимок). */
  sampleTouch?: SampleTouchState;
  /** Сколько жетонов ушло в обмен в конце. 0 — доска неполная или обмена по этой причине нет. */
  exchanged: number;
  /** Обучение доске после этой сессии. */
  tokenTraining: TokenTrainingState;
  /** Наборы `identify` после этой сессии. */
  identifySets: IdentifySet[];
  /**
   * Сигналы сессии (перебор, слабая мотивация) — если передана история сессий ребёнка
   * (`abaBarriers.sessionSignals`). Только сигнал специалисту и родителю.
   */
  signals?: SessionSignal[];
};

/**
 * Итог сессии. В расчёт идут только пробы с правом на критерий.
 *
 * - Базовая линия — с чего начинать обучение (`applyBaseline`).
 * - Обучаемая цель — задержка по блоку, итог сессии для серии критерия (остановка рвёт
 *   серию только той цели, на которой сработала), проверка зависимости от подсказки.
 *   Выполнила критерий — в поддержание.
 * - Перенос и поддержание — их отдельные правила.
 * - Обмен в конце — только при полной доске и если сессия кончилась по плану, лимиту или
 *   остановке; после ухода или остановки взрослым подкрепитель сразу не приходит —
 *   доска ждёт первого перерыва следующей сессии.
 *
 * `pastSessions` — прошлые сессии цели для проверки зависимости, свежие в конце. `ioa` —
 * запись второго наблюдателя, если её внесли до итога; внесённую позже учитывает
 * `abaIoa.applyLateIoa`.
 *
 * Освоение цели, которую оценивает взрослый, — только с подтверждённой сессией в серии
 * (`masteryVerdict`, блок 5).
 */
/**
 * Итог проверочной пробы цели `home_unverified` (обученный наблюдатель):
 * - дискретная — 5 проб с L0; ≥ 80% самостоятельных — освоено по критерию и засчитано как
 *   пройденная проба поддержания; меньше — обучение: при 0–2 из 5 со старта первого уровня,
 *   несущего ответ, при 3 — с последнего успешного;
 * - цепочка — по одному полному прогону в сессию; решают два: каждый ≥ 80% звеньев сам и ни
 *   одно звено не провалено в обоих; иначе в обучение возвращаются только проваленные звенья
 *   (решения методиста 2026-10-01).
 * Прерванная или неполная проверка не решает ничего. После провала — `ioaDueSessions`.
 */
/** Экспорт — для тестов проверки (А26); в сессии вызывается из `finishAbaSession`. */
export function verificationVerdict(
  s: AbaTargetState,
  target: AbaTarget,
  own: AbaTrial[],
  idx: number,
): { state: AbaTargetState; reason: PhaseReason | null } | null {
  const v = own.filter((t) => t.kind === 'verification' && t.response !== 'interrupted');
  const passed = (st: AbaTargetState): { state: AbaTargetState; reason: PhaseReason } => ({
    state: {
      ...st,
      masteredBy: 'criterion',
      chainVerificationRuns: [],
      lastMaintenanceSessionIndex: idx,
      maintenanceGapIndex: Math.min(st.maintenanceGapIndex + 1, MAINTENANCE_GAP.length - 1) as AbaTargetState['maintenanceGapIndex'],
      maintenanceFailsInRow: 0,
    },
    reason: 'verification_passed',
  });
  const backToTeaching = (st: AbaTargetState): AbaTargetState => ({
    ...st,
    phase: 'acquisition',
    masteredBy: undefined,
    sessionsAtCriterion: 0,
    criterionDays: [],
    exemplarsAtCriterion: [],
    criterionSessions: [],
    chainVerificationRuns: [],
    ioaDueSessions: IOA_AFTER_FAILED_VERIFICATION,
  });

  const steps = target.steps ?? [];
  if (!steps.length) {
    if (v.length < VERIFICATION_TRIALS) return null;
    const independent = v.filter((t) => t.response === 'independent').length;
    if (independent / v.length >= MASTERY.minIndependentRate) return passed(s);
    const start = independent <= 2 ? answerLevel(target) : s.lastSuccessfulPromptLevel;
    return { state: { ...backToTeaching(s), startPromptLevel: start }, reason: 'verification_failed' };
  }

  // цепочка: прогон в зачёт, только если в нём есть все звенья
  if (!steps.every((st) => v.some((t) => t.stepId === st.id))) return null;
  const failedStepIds = steps.filter((st) => v.find((t) => t.stepId === st.id)!.response !== 'independent').map((st) => st.id);
  const runs = [
    ...(s.chainVerificationRuns ?? []),
    { sessionIndex: idx, failedStepIds, independentRate: (steps.length - failedStepIds.length) / steps.length },
  ];
  // первый прогон ещё ничего не решает: цепочка остаётся «получается дома»
  if (runs.length < VERIFICATION_CHAIN_RUNS) return { state: { ...s, chainVerificationRuns: runs }, reason: null };
  const [r1, r2] = runs.slice(-VERIFICATION_CHAIN_RUNS);
  const failedBoth = r1.failedStepIds.filter((id) => r2.failedStepIds.includes(id));
  if (runs.slice(-VERIFICATION_CHAIN_RUNS).every((r) => r.independentRate >= MASTERY.minIndependentRate) && !failedBoth.length) {
    return passed(s);
  }
  // в обучение — только звенья, проваленные хоть в одном прогоне; остальные — с L0
  const failedAny = new Set([...r1.failedStepIds, ...r2.failedStepIds]);
  const stepPrompts = Object.fromEntries(
    steps.map((st) => {
      const prev = promptStateOf(s, st.id);
      const level: PromptLevel = failedAny.has(st.id) ? answerLevel(target) : 0;
      return [
        st.id,
        { ...prev, startPromptLevel: level, lastSuccessfulPromptLevel: level, consecutiveIndependentAtStart: 0, consecutiveAboveStart: 0, consecutiveFailures: 0 },
      ];
    }),
  );
  return { state: { ...backToTeaching(s), stepPrompts }, reason: 'verification_failed' };
}

/** Проба цели снята (перерыв, отказ, сопротивление L4) и в этой сессии не предъявлена снова. */
function hasUnpresentedDrop(trials: readonly AbaTrial[], targetId: string): boolean {
  // повтор ссылается на исходную пробу; снятая проба (исходная или повтор, снятый снова)
  // предъявлена, если её исходную потом предъявили без прерывания
  const presented = new Set(trials.filter((t) => t.response !== 'interrupted').map((t) => t.requeuedFromTrialId));
  return trials.some(
    (t) =>
      t.targetId === targetId &&
      t.response === 'interrupted' &&
      t.interruptedBy !== undefined &&
      !presented.has(t.requeuedFromTrialId ?? t.id),
  );
}

/**
 * Тревожна ли сессия для цели: на её пробе было «Сопротивляется» или хотя бы два прерывания
 * пришлись на её пробы. Конец по тишине, отказ вне пробы и разбросанные по целям прерывания
 * цели не приписываются (решение методиста).
 */
/** Экспорт — для тестов (А26). */
export function isConcerning(own: readonly AbaTrial[]): boolean {
  const interrupted = own.filter(
    (t) => t.interruptedBy === 'child_break' || t.interruptedBy === 'assent' || t.interruptedBy === 'l4_resisted',
  );
  return interrupted.some((t) => t.interruptedBy === 'l4_resisted') || interrupted.length >= INTERRUPTIONS_FOR_CONCERN;
}

/**
 * Две тревожные сессии подряд (среди сессий, где цель предъявлялась) — флаг специалисту.
 * Спокойная обнуляет счётчик. Сам флаг не снимается — только `reviewAssentConcern`.
 */
export function withAssentConcern(s: AbaTargetState, concern: boolean): AbaTargetState {
  const inRow = concern ? (s.assentSessionsInRow ?? 0) + 1 : 0;
  const flags = inRow >= 2 && !s.flags.includes('assent_concern') ? [...s.flags, 'assent_concern' as const] : s.flags;
  return { ...s, assentSessionsInRow: inRow, flags };
}

/**
 * Взрослый за PIN отметил «цель пересмотрена»: `assent_concern` снимается, счётчик
 * обнуляется, пишется роль снявшего (без имени).
 */
export function reviewAssentConcern(
  s: AbaTargetState,
  role: 'owner' | 'guardian' | 'specialist',
  at: string,
): AbaTargetState {
  return {
    ...s,
    flags: s.flags.filter((f) => f !== 'assent_concern'),
    assentSessionsInRow: 0,
    assentConcernReviewed: { role, at },
  };
}

export function finishAbaSession(
  state: AbaSessionState,
  endedAt: number,
  /**
   * Прошлые сессии целей (`pastSessionsOfTarget`). **Обязателен** (раунд 4, В4): забытый список молча
   * отключал детектор зависимости; истории нет — вызывающий явно передаёт `{}`.
   */
  pastSessions: Readonly<Record<string, SessionTrials[]>>,
  ioa: AbaIoaRecord | undefined,
  /** История сессий ребёнка (свежие в конце) и сигналы после прошлой — для сигналов сессии. */
  signalHistory: { sessions: readonly SignalSession[]; previous: readonly SessionSignal[] } | undefined,
  /**
   * В окне сессии (старт → фиксация) был обмен рутины — `routineExchangedSince` (`abaLog.ts`). Сессия
   * с нулём обменов при этом ступень доски не решает (`applyStageSession`). **Обязателен** (аудит
   * раунда 3, В-2): забытый признак молча опустил бы ступень доски; экран берёт его из
   * `routineExchangeInSessionWindow`.
   */
  extra: { routineExchangeInWindow: boolean },
): AbaSessionResult {
  if (state.endReason === null) throw new Error('Сессия ещё идёт');
  if (!pastSessions) throw new Error('Итог сессии без истории целей: передайте pastSessions (нет истории — {})');
  const past = pastSessions;
  if (ioa && ioa.sessionId !== state.sessionId) throw new Error('IOA другой сессии');
  const observer = (id: string | null | undefined) => state.observers.find((o) => o.id === id) ?? null;
  const primary = observer(state.primaryObserverId);
  const secondary = ioa ? observer(ioa.secondaryObserverId) : null;
  const hasTrainedObserver = state.observers.some((o) => o.trained);
  const idx = state.sessionIndex;
  const day = state.day;
  const states = { ...state.states };
  const touched = [
    ...new Set(state.trials.map((t) => t.targetId)),
  ];
  // что сессия действительно изменила: затронутые цели и выведенные размещением предпосылки
  const changedIds = new Set(touched);

  const phaseEvents: AbaSessionEvent[] = [];
  /** Участники смешанного блока, по которым он дал итог (зачёт дня или провал). */
  const mixedJudged = new Set<string>();
  /** Измерение `match` закрыто вторым промахом наблюдения (срез А): ребёнок снова на шаге «коснись картинки». */
  let touchReturn = false;

  for (const id of touched) {
    const target = state.targets[id];
    // промахи наблюдения в измерительных пробах ничего не измеряют (решение методиста 1, 2026-11-18)
    const counted = state.trials.filter((t) => t.targetId === id && COUNTS_TOWARD_MASTERY[t.scoredBy]);
    const own = counted.filter((t) => !(MEASURING_KINDS.has(t.kind) && isObservingMiss(t)));
    // измерение закрыл второй промах наблюдения (первый заменяется) — сессия «без итога из-за промахов»
    const closedByMisses = observingMisses(counted, id) > OBSERVING_MISS_REPLACED;
    const from = states[id].phase;
    let s: AbaTargetState = { ...states[id], lastSessionIndex: idx };
    let reason: PhaseReason | null = null;

    // измерение ненадёжно — сессия для цели нейтральна в любой фазе
    const unreliable = state.unreliableTargetIds.includes(id);
    if (state.baselineTargetIds.includes(id) && !unreliable) {
      if (state.placementTargetIds.includes(id)) {
        // проверка сверху вниз: прошла — освоена, предпосылки по лестнице выведены
        const placed = applyPlacementProbe({ ...states, [id]: s }, Object.values(state.targets), target, own, idx, state.config);
        const passed = placementPassed(target, own);
        if (passed !== null) phaseEvents.push({ kind: 'placement', at: iso(endedAt), targetId: id, passed });
        for (const p of ladderBelow(target, Object.values(state.targets))) {
          if (placed[p.id] && states[p.id] && placed[p.id].phase !== states[p.id].phase) {
            phaseEvents.push({ kind: 'phase', at: iso(endedAt), targetId: p.id, from: states[p.id].phase, to: placed[p.id].phase, reason: 'inferred' });
          }
        }
        for (const [k, v] of Object.entries(placed)) {
          if (k === id) continue;
          states[k] = v;
          changedIds.add(k);
        }
        s = placed[id];
        if (passed === null && closedByMisses) {
          const n = (s.observingMissSessions ?? 0) + 1;
          s = { ...s, observingMissSessions: n };
          if (n < OBSERVING_MISS_SESSIONS && target.format === 'match') touchReturn = true;
          // внимание к образцу не установлено — проверка сверху вниз снимается со всей лестницы
          if (n >= OBSERVING_MISS_SESSIONS) {
            const dropped: string[] = [];
            for (const x of ladderOf(target, Object.values(state.targets))) {
              if (x.id === id) {
                s = { ...s, placementTriedAt: idx };
                dropped.push(x.id);
              } else if (states[x.id] && states[x.id].placementTriedAt === undefined) {
                states[x.id] = { ...states[x.id], placementTriedAt: idx };
                changedIds.add(x.id);
                dropped.push(x.id);
              }
            }
            s = withoutObservingMissSessions(s);
            phaseEvents.push({
              kind: 'measurement',
              at: iso(endedAt),
              targetId: id,
              action: 'observing_not_established',
              then: 'placement_dropped',
              targetIds: dropped,
            });
          }
        } else if (passed !== null) {
          s = withoutObservingMissSessions(s);
        }
      } else {
        s = applyBaseline(s, own, idx, target, state.config);
        if (s.phase === 'baseline' && closedByMisses) {
          const n = (s.observingMissSessions ?? 0) + 1;
          s = { ...s, observingMissSessions: n };
          if (n < OBSERVING_MISS_SESSIONS && target.format === 'match') touchReturn = true;
          if (n >= OBSERVING_MISS_SESSIONS) {
            s = withoutObservingMissSessions(startAfterObservingMisses(s));
            phaseEvents.push({
              kind: 'measurement',
              at: iso(endedAt),
              targetId: id,
              action: 'observing_not_established',
              then: 'teaching_from_l1',
              targetIds: [id],
            });
          }
        } else if (s.phase !== 'baseline') {
          s = withoutObservingMissSessions(s);
        }
      }
      reason = 'baseline';
    }
    if (state.teachingTargetIds.includes(id)) {
      s = applyBlockToDelay(s, target, own.filter((t) => t.kind === 'teaching'));
      const endReason = state.brokenTargetId === id ? 'breakdown' : null;
      const raw = summarizeSession(target, own, endReason);
      // сессия, кончившаяся по отказу или со снятой и не предъявленной снова пробой, серию
      // не продлевает; «рвёт» по-прежнему рвёт
      const neutral =
        state.endReason === 'assent_withdrawn' || hasUnpresentedDrop(state.trials, id) || state.unreliableTargetIds.includes(id);
      const summary = neutral && raw.outcome === 'meets' ? { ...raw, outcome: 'neutral' as const } : raw;
      const result = ioa?.byTarget[id];
      const verified = isVerified({ primary, ...(secondary ? { ioa: { secondary, result } } : {}) });
      s = applySession(s, summary, idx, day, verified);
      // оба обучены, а согласие ниже порога — определение цели допускает толкование
      if (primary?.trained && secondary?.trained && result && !ioaPasses(result) && !s.flags.includes('ioa_low')) {
        s = { ...s, flags: [...s.flags, 'ioa_low'] };
      }
      if (summary.counted) s = applyProgress(s, target, idx, summary.independentRate);
    }
    if (state.set?.memberIds.includes(id)) s = { ...s, lastFieldSize: state.set.memberIds.length };
    for (const t of unreliable ? [] : probesOf(target, own, 'generalization')) {
      s = { ...applyGeneralizationProbe(s, t), lastGeneralizationSessionIndex: idx };
    }
    for (const t of unreliable ? [] : probesOf(target, own, 'maintenance')) {
      const before = s;
      s = applyMaintenanceProbe(s, t, idx);
      reason =
        before.masteredBy === 'inferred' && s.phase === 'baseline'
          ? 'inferred_not_confirmed'
          : t.response === 'independent'
            ? 'maintenance_passed'
            : 'maintenance_failed';
      if (target.steps?.length && s.phase === 'acquisition') s = rollbackSteps(before, s, target, own);
    }
    // смешанный блок: его пробы `verification` судит своё правило, а не проверка «дома, без проверки»
    const mixedHere = state.mixedTargetIds?.includes(id) === true;
    // отказ после того, как пробы блока пройдены, итог не отменяет: `mixedVerdict` судит только по полным пробам цели,
    // оборванный отказом блок итога и так не даёт (рецензия методиста, 2026-11-18)
    if (mixedHere && !unreliable && !state.states[id].mixedCheck?.done) {
      const verdict = mixedVerdict(s, target, own, idx, day);
      if (verdict) {
        s = verdict.state;
        mixedJudged.add(id);
        if (verdict.reason) reason = verdict.reason;
      }
    }
    if (primary?.trained && !unreliable && !mixedHere) {
      const verdict = verificationVerdict(s, target, own, idx);
      if (verdict) {
        s = verdict.state;
        if (verdict.reason) reason = verdict.reason;
      }
    }
    // после проваленной проверки — проверка IOA, пока сессии с целью не подтверждены
    if ((s.ioaDueSessions ?? 0) > 0 && reason !== 'verification_failed') {
      const result = ioa?.byTarget[id];
      if (isVerified({ primary, ...(secondary ? { ioa: { secondary, result } } : {}) }) && secondary) {
        s = { ...s, ioaDueSessions: (s.ioaDueSessions ?? 0) - 1 };
      }
    }
    if (TEACHING_PHASES.has(s.phase) && state.teachingTargetIds.includes(id)) {
      if (isMasteryMet(s)) {
        const verdict = masteryVerdict(target, s, hasTrainedObserver);
        if (verdict === 'needs_verification') {
          s = s.flags.includes('needs_verification') ? s : { ...s, flags: [...s.flags, 'needs_verification'] };
        } else {
          s = markMastered(s, idx, verdict, state.config);
          reason = 'criterion';
        }
      } else if (isPromptDependent(s, [...(past[id] ?? []), { index: idx, trials: own }])) {
        s = applyPromptDependence(s, target, idx, [...(past[id] ?? []), { index: idx, trials: own }]);
      }
    }
    s = withAssentConcern(s, isConcerning(state.trials.filter((t) => t.targetId === id)));
    s = clearDependenceOnMastery(from, s, idx);
    if (!unreliable) s = applyChoiceBias(s, biasWindow(state, id, past), target.format);
    // сортировка: в следующей сессии с целью карточки категорий меняются местами
    if (target.matchMode === 'sort' && own.some((t) => t.field)) s = { ...s, sortFlipped: !s.sortFlipped };
    if (reason && (s.phase !== from || reason === 'verification_passed' || reason === 'mixed_passed')) {
      phaseEvents.push({ kind: 'phase', at: iso(endedAt), targetId: id, from, to: s.phase, reason });
    }
    states[id] = s;
  }

  const mixedEvent = mixedNoVerdict(state, states, changedIds, mixedJudged, iso(endedAt));

  // возврат, решённый остановкой (№181), — от доски этого итога, в том числе живой после повтора по конфликту
  const base = state.returnedOnStop ? withReturned(state.board, { ...state.returnedOnStop, fromSessionId: state.sessionId }) : state.board;
  const { board, exchanged } = exchangesAtEnd(state) ? tryExchange(base) : { board: base, exchanged: 0 };
  const exchangesMade = state.exchangesMade + (exchanged > 0 ? 1 : 0);
  // в ступень идут выданные обмены своих жетонов: снятый остановкой (`exchange_returned`) не выдан, а обмен вернувшихся
  // жетонов засчитывается, только если своих в нём на целую доску — одно заполнение доски не считается дважды
  const returnedAt = new Set(state.events.flatMap((e) => (e.kind === 'exchange_returned' ? [e.exchangeAt] : [])));
  const own = (tokens: number, returned = 0) => tokens - returned >= state.board.size;
  // снятый остановкой обмен уже вычтен из `exchangesMade` (`stopSession`): второй раз он не вычитается
  const notOwn =
    state.events.filter((e) => e.kind === 'exchange' && e.includesReturned && !returnedAt.has(e.at) && !own(e.tokens, e.returnedTokens)).length +
    (exchanged > 0 && base.returned && !own(exchanged, base.returned.tokens) ? 1 : 0);
  const stageExchanges = Math.max(0, exchangesMade - notOwn);
  // доска, заполненная целиком не за ответы (участие в измерении), ступень не растит (решение методиста 2)
  const free = (tokens: number, nonContingent: number | undefined) => (nonContingent ?? 0) >= tokens;
  const freeExchanges =
    state.events.filter((e) => e.kind === 'exchange' && (free(e.tokens, e.nonContingent) || e.sampleTouch === true)).length +
    (exchanged > 0 && free(exchanged, base.nonContingent) ? 1 : 0);
  // нейтральный бесплатный обмен — доска, заполненная только жетонами за участие в измерении этого цикла доски (или шаг
  // «коснись»); перенесённые с прошлого занятия, за высоковероятную пробу и за участие в обучении — не нейтральны
  // (методист 2026-11-26, №211): такое занятие для ступени — «ноль», и `token_training_stalled` встаёт
  let measured = 0;
  let neutralFree = 0;
  for (const e of state.events) {
    // старые события без `measuring` (занятие начато до обновления) — по цели первых проб
    if (e.kind === 'participation' && (e.measuring || state.baselineTargetIds.includes(e.targetId))) measured += 1;
    if (e.kind !== 'exchange') continue;
    if (e.sampleTouch === true || (free(e.tokens, e.nonContingent) && measured >= e.tokens)) neutralFree += 1;
    measured = 0;
  }
  if (exchanged > 0 && free(exchanged, base.nonContingent) && measured >= exchanged) neutralFree += 1;
  // конец по бездействию — отсутствие ребёнка, а не результат на ступени: ступень доски не решает (№170)
  // сессия только с шагом «коснись картинки» для ступени доски нейтральна (решение 1, часть В)
  const touchOnly = state.trials.length === 0 && touchEventsOf(state.events).length > 0;
  // занятие только с поддержанием и без обменов — для ступени нейтрально: жетону негде было появиться (методист
  // 2026-11-27, №212); с обменом засчитывается как обычно
  const maintenanceOnly = repetitionSession(state);
  const neutralForStage = touchOnly || endedByInactivity(state) || (state.exchangeDropped && stageExchanges === 0) || (maintenanceOnly && stageExchanges === 0);
  const staged = neutralForStage ? state.tokenTraining : applyStageSession(state.tokenTraining, state.band, {
    sessionIndex: idx,
    exchanges: stageExchanges,
    ...(freeExchanges > 0 ? { freeExchanges: Math.min(freeExchanges, stageExchanges) } : {}),
    // из бесплатных — нейтральные для ступени: доска заполнена только участием в измерении или шагом «коснись» (№211)
    ...(freeExchanges > 0 ? { neutralFreeExchanges: Math.min(neutralFree, stageExchanges) } : {}),
    endReason: state.endReason,
    config: state.config,
    ...(extra.routineExchangeInWindow ? { routineExchangeInWindow: true as const } : {}),
  });
  // остаток прерывистой схемы — на всех выходах, и когда ступень не решалась (№212)
  const tokenTraining = { ...staged, vr: { sinceLast: state.schedule.sinceLast, nextAt: state.schedule.nextAt } };
  const at = iso(endedAt);
  const events: AbaSessionEvent[] = [
    ...state.events,
    ...(exchanged > 0 ? [exchangeEvent(base, endedAt, exchanged)] : []),
    ...(needsPairingCycle(state) ? [{ kind: 'pairing' as const, at }] : []),
    ...phaseEvents,
    ...(mixedEvent ? [mixedEvent] : []),
    ...(tokenTraining.stage !== state.tokenTraining.stage
      ? [{ kind: 'board_stage' as const, at, from: state.tokenTraining.stage, to: tokenTraining.stage }]
      : []),
  ];
  const sampleTouch = state.sampleTouch
    ? closeSampleTouchSession(state.sampleTouch, state.events, {
        day,
        sessionIndex: idx,
        endReason: state.endReason,
        returnToStep: touchReturn,
        observingNotEstablished: phaseEvents.some((e) => e.kind === 'measurement' && e.action === 'observing_not_established'),
      })
    : undefined;

  return {
    ...(sampleTouch ? { sampleTouch } : {}),
    session: {
      id: state.sessionId,
      index: idx,
      startedAt: iso(state.startedAt),
      endedAt: iso(endedAt),
      config: state.config,
      day: state.day,
      targetIds: [...new Set([...state.baselineTargetIds, ...state.teachingTargetIds])],
      reinforcerId: state.reinforcerId ?? '',
      reinforcerChosenBy: state.reinforcerChosenBy,
      tokensEarned: state.tokensEarned,
      exchangesMade,
      endReason: state.endReason,
      brokenTargetId: state.brokenTargetId,
      boardSize: state.board.size,
      endedOnSuccess: endsOnSuccess(state),
      events,
      primaryObserverId: state.primaryObserverId,
    },
    states: Object.fromEntries(
      Object.entries(states).filter(([id]) => changedIds.has(id) && !isRoutine(state.targets[id] ?? { area: 'matching' })),
    ),
    routineExchangeInWindow: extra.routineExchangeInWindow,
    trials: state.trials,
    board,
    boardRev: state.boardRev,
    exchanged,
    tokenTraining,
    identifySets: state.identifySets.map((x) => (x.id === state.set?.id ? { ...x, lastSetSessionIndex: idx } : x)),
    ...(signalHistory
      ? {
          signals: sessionSignals(
            [...signalHistory.sessions, { index: idx, trials: state.trials, formatOf: (id: string) => state.targets[id].format }],
            signalHistory.previous,
          ),
        }
      : {}),
  };
}

/**
 * Почему у участника смешанного блока нет итога (финальная рецензия решения 43). Второй промах наблюдения закрывает
 * пробы цели сразу — это причина, даже если потом сессию остановил взрослый; дальше — причина конца сессии (конец по
 * бездействию устройства — `device_inactivity`, а не отказ); сессия кончилась плановым порядком — промах без места
 * для замены или прерванные пробы.
 */
function mixedNoVerdictReason(state: AbaSessionState, id: string): MixedNoVerdictReason {
  if (state.unreliableTargetIds.includes(id)) return 'unreliable_measurement';
  const own = state.trials.filter((t) => t.targetId === id && t.kind === 'verification');
  const misses = own.filter((t) => isObservingMiss(t)).length;
  if (misses > OBSERVING_MISS_REPLACED) return 'observing_miss';
  if (endedByInactivity(state)) return 'device_inactivity';
  const end = state.endReason ?? 'completed';
  if (end !== 'completed') return end;
  // промах, которому не нашлось места для замены (не больше двух подряд), — шум, как первый промах решения 1: нейтрально
  if (misses > 0) return own.some((t) => t.replacesTrialId !== undefined) ? 'observing_miss' : 'observing_miss_unreplaced';
  if (own.some((t) => t.response === 'interrupted')) return 'interrupted';
  return 'completed';
}

/**
 * Смешанный блок без итога (ревью решения 43, 2026-11-18; финальная рецензия): блок начался, а по участнику, которого
 * он должен был судить (не пройден, сегодня не засчитан и не провален), итога нет. Причина пишется событием
 * `measurement / mixed_no_verdict`. В счёт идут только причины со стороны ребёнка (`MIXED_NO_VERDICT_COUNTED`: отказ,
 * лимит времени, прерывания, промахи наблюдения): две такие сессии подряд — блок группы снимается с плана, всем
 * участникам флаг `mixed_not_established`, решает специалист; обучение и поддержание идут как обычно. Нейтральная
 * причина (остановка взрослым, бездействие, сворачивание, ошибка) не считается и счёт не сбрасывает. Сессия с итогом
 * по всем — счётчик снимается. Блок не начался — сессия нейтральна, события нет.
 *
 * Потолок нейтральных (методист 2026-11-18): нейтральные сессии без итога считаются отдельно (`neutralNoVerdict`); две
 * подряд — следующая сессия идёт без блока (`yieldAt`, оба слота — обучению), счётчик снят, флага нет, событие —
 * `yielded: true`. Сессия с итогом по кому-то из участников или засчитанная «без итога» счёт снимает.
 */
function mixedNoVerdict(
  state: AbaSessionState,
  states: Record<string, AbaTargetState>,
  changedIds: Set<string>,
  judged: ReadonlySet<string>,
  at: string,
): AbaSessionEvent | null {
  const ids = state.mixedTargetIds ?? [];
  if (!ids.length || !state.trials.some((t) => t.kind === 'verification' && ids.includes(t.targetId))) return null;
  const due = ids.filter((id) => {
    const check = state.states[id].mixedCheck;
    return !check?.done && !(check?.days ?? []).includes(state.day) && check?.failedDay !== state.day;
  });
  const missing = due.filter((id) => !judged.has(id));
  const reasons = missing.map((id) => mixedNoVerdictReason(state, id));
  const reason = reasons.find((x) => MIXED_NO_VERDICT_COUNTED.has(x)) ?? reasons[0];
  const counted = reason !== undefined && MIXED_NO_VERDICT_COUNTED.has(reason);
  const n = Math.max(0, ...ids.map((id) => state.states[id].mixedCheck?.noVerdict ?? 0)) + 1;
  const dropped = counted && n >= MIXED_BLOCK.noVerdictSessions;
  // потолок нейтральных (методист 2026-11-18): своя серия, отдельно от `noVerdict`; итог по кому-то из участников или
  // засчитанная «без итога» её снимает; вторая подряд — следующая сессия без блока, счётчик снят, флага нет
  const judgedAny = due.some((id) => judged.has(id));
  const neutral = Math.max(0, ...ids.map((id) => state.states[id].mixedCheck?.neutralNoVerdict ?? 0)) + 1;
  const yielded = missing.length > 0 && !counted && !judgedAny && neutral >= MIXED_BLOCK.neutralNoVerdictSessions;
  for (const id of ids) {
    const s = states[id];
    // провал вернул цель в обучение — её блок кончился, счётчика нет
    if (!s || !MASTERED_PHASES.has(s.phase)) continue;
    const { noVerdict: _n, neutralNoVerdict: _nn, yieldAt: _y, ...check } = s.mixedCheck ?? { days: [] };
    const m = s.mixedCheck;
    if (!missing.length) {
      if (m?.noVerdict !== undefined || m?.neutralNoVerdict !== undefined || m?.yieldAt !== undefined) states[id] = { ...s, mixedCheck: check };
    } else if (!counted) {
      // нейтрально: счёт `noVerdict` как до сессии (зачёт или провал участника его не снимают)
      const before = state.states[id].mixedCheck?.noVerdict;
      const base: NonNullable<AbaTargetState['mixedCheck']> = before === undefined ? check : { ...check, noVerdict: before };
      const next: NonNullable<AbaTargetState['mixedCheck']> = judgedAny ? base : yielded ? { ...base, yieldAt: state.sessionIndex + 1 } : { ...base, neutralNoVerdict: neutral };
      if (m?.noVerdict === next.noVerdict && m?.neutralNoVerdict === next.neutralNoVerdict && m?.yieldAt === next.yieldAt) continue;
      states[id] = { ...s, mixedCheck: next };
    } else if (dropped) {
      states[id] = {
        ...s,
        mixedCheck: check,
        flags: s.flags.includes('mixed_not_established') ? s.flags : [...s.flags, 'mixed_not_established'],
      };
    } else {
      states[id] = { ...s, mixedCheck: { ...check, noVerdict: n } };
    }
    changedIds.add(id);
  }
  if (!missing.length || reason === undefined) return null;
  return {
    kind: 'measurement',
    at,
    targetId: missing[0],
    action: 'mixed_no_verdict',
    reason,
    counted,
    targetIds: missing,
    ...(dropped ? { dropped: true as const } : {}),
    ...(yielded ? { yielded: true as const } : {}),
  };
}

/**
 * Окно флагов смещения: у участника набора `identify` — пробы всего набора по сессиям (любимую
 * карточку видно на пробах других целей, а проб на L0 одной цели набора за три сессии мало); у
 * остальных — пробы цели.
 */
function biasWindow(state: AbaSessionState, id: string, pastSessions: Readonly<Record<string, SessionTrials[]>>): SessionTrials[] {
  const members = state.set?.memberIds.includes(id) ? state.set.memberIds : [id];
  const byIndex = new Map<number, AbaTrial[]>();
  for (const m of members) for (const x of pastSessions[m] ?? []) byIndex.set(x.index, [...(byIndex.get(x.index) ?? []), ...x.trials]);
  const past = [...byIndex].sort((a, b) => a[0] - b[0]).map(([index, trials]) => ({ index, trials }));
  const now = state.trials.filter((t) => members.includes(t.targetId) && COUNTS_TOWARD_MASTERY[t.scoredBy]);
  return [...past, { index: state.sessionIndex, trials: now }];
}
